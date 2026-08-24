import { initPageLayout, getLang, getFileUrl } from '../main.js';
import { contentDB, getImgSrc, loadContentDB } from '../core.js';
import { translations } from '../../data/locale.js';
import { AdManager } from '../../managers/adManager.js';
import { logAdEvent, logDownload } from '../../data/logData.js';
import { BadgeManager } from '../../managers/badgeManager.js';
import { auth } from '../firebase/config.js';
import { showRewardPopup } from '../ui/rewardPopup.js';
import monoIcon from '../assets/ic-monorcraft.webp';
import colorIcon from '../assets/ic-colorcraft.webp';
import { buildDownloadUrl } from '../utils/downloadUtils.js';

let currentLang = getLang();

window.addEventListener('DOMContentLoaded', async () => {
    initPageLayout({ header: { showBack: true }, cs: 'share' });

    // Firestore에서 콘텐츠 로드
    await loadContentDB();

    // 다운로드 페이지 방문 뱃지 체크
    if (auth.currentUser) {
        const visitResult = await BadgeManager.logDownloadPageVisit(auth.currentUser.uid);
        if (visitResult.newBadges.length > 0 || visitResult.pointsEarned > 0) {
            showRewardPopup(visitResult);
        }
    }

    // 광고 초기화
    AdManager.initAdSlot('download_top', 'ad_dl_top');
    AdManager.initAdSlot('download_bot', 'ad_dl_bot');

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const idx = parseInt(params.get('idx') || '0');

    if (contentDB[id] && contentDB[id].files && contentDB[id].files[idx]) {
        const item = contentDB[id];
        const file = item.files[idx];

        // ── 제목 ──────────────────────────────────
        const titleEl = document.getElementById('itemTitle');
        titleEl.innerText = item.title[currentLang] || item.title['ko'];
        titleEl.classList.remove('skel');

        // ── 파일명 ────────────────────────────────
        const fName = (file.name && file.name[currentLang]) ? file.name[currentLang] : `File ${idx + 1}`;
        const fileNameEl = document.getElementById('fileName');
        fileNameEl.innerText = fName;
        fileNameEl.classList.remove('skel');

        // ── 썸네일: skel div → img 교체 ──────────
        const thumbSkel = document.getElementById('itemThumbSkel');
        if (item.img) {
            const img = document.createElement('img');
            img.alt = 'thumbnail';
            img.style.cssText = 'width:100%; height:100%; object-fit:cover; border-radius:8px;';
            img.onload = () => thumbSkel.replaceWith(img); // 로드 완료 후 교체 (깜빡임 방지)
            img.src = getImgSrc(item.img);
        } else {
            thumbSkel.remove();
        }

        // ── 아이콘: skel div → img 교체 ──────────
        const isMono = fName.includes('흑백') || fName.toLowerCase().includes('grayscale') || fName.toLowerCase().includes('モノクロ');
        const iconSkel = document.getElementById('craftIconSkel');
        const iconImg = document.createElement('img');
        iconImg.className = 'craft-icon';
        iconImg.alt = 'icon';
        iconImg.onload = () => iconSkel.replaceWith(iconImg);
        iconImg.src = isMono ? monoIcon : colorIcon;

        // ── 태그 ──────────────────────────────────
        const tagEl = document.getElementById('tagMaterial');
        const sheetEl = document.getElementById('tagSheets');

        if (item.tag) {
            let tagName = item.tag[currentLang] || item.tag['ko'];
            if (tagName.startsWith('#')) tagName = tagName.substring(1);
            tagEl.innerText = tagName;
            tagEl.classList.remove('skel');
            tagEl.style.display = 'inline-block';
        } else {
            tagEl.remove();
        }

        if (item.sheetCount) {
            const sheetSuffix = (translations[currentLang] && translations[currentLang].lblSheets)
                ? translations[currentLang].lblSheets : "장";
            sheetEl.innerText = `${item.sheetCount}${sheetSuffix}`;
            sheetEl.classList.remove('skel');
            sheetEl.style.display = 'inline-block';
        } else {
            sheetEl.remove();
        }

        // ── 버튼 활성화 (3초 지연) ────────────────
        const btnDown = document.getElementById('btnRealDownload');
        const btnPwd = document.getElementById('btnPwdCheck');

        if (file.pwd) {
            btnPwd.onclick = () => showPassword(file.pwd);
        }

        setTimeout(() => {
            btnDown.classList.remove('disabled');
            btnDown.disabled = false;
            btnDown.onclick = () => {
                if (typeof logDownload === 'function') {
                    logDownload(id, item.title[currentLang] || item.title['ko']);
                }
                startSecureDownload(getFileUrl(file, currentLang), document.getElementById('fileName').innerText, id);
            };

            if (file.pwd) {
                btnPwd.classList.remove('disabled');
                btnPwd.disabled = false;
            }
        }, 3000);

    } else {
        document.getElementById('statusTitle').innerText = (translations[currentLang] && translations[currentLang].errorDataError) || '데이터 오류';
        document.getElementById('statusDesc').innerText = (translations[currentLang] && translations[currentLang].errorFileInfo) || '파일 정보를 찾을 수 없습니다.';

        // 에러 시 스켈레톤 제거
        ['itemTitle', 'fileName', 'tagMaterial', 'tagSheets'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('skel');
        });
        const thumbSkel = document.getElementById('itemThumbSkel');
        if (thumbSkel) thumbSkel.remove();
        const iconSkel = document.getElementById('craftIconSkel');
        if (iconSkel) iconSkel.remove();
    }

    // 모달 닫기
    document.getElementById('btnClosePwd').onclick = () => {
        document.getElementById('pwdModal').style.display = 'none';
    };

    // 하단 목록 버튼
    const btnBottomBack = document.getElementById('btnBottomBack');
    if (btnBottomBack) {
        btnBottomBack.onclick = () => {
            location.href = 'index.html';
        };
    }
});

let lastDownloadTime = 0;
const DOWNLOAD_COOLDOWN = 30 * 1000; // 30초
const DAILY_DL_LIMIT = 3; // 동일 도안 일일 최대
const DL_LIMIT_KEY = 'dl_limit';

function getDailyDownloads() {
    try {
        const raw = localStorage.getItem(DL_LIMIT_KEY);
        if (!raw) return {};
        const data = JSON.parse(raw);
        const today = new Date().toISOString().slice(0, 10);
        if (data.date !== today) return {}; // 날짜 다르면 리셋
        return data;
    } catch { return {}; }
}

function recordDownload(contentId) {
    const today = new Date().toISOString().slice(0, 10);
    const data = getDailyDownloads();
    if (data.date !== today) {
        data.date = today;
        data.ids = {};
    }
    data.ids[contentId] = (data.ids[contentId] || 0) + 1;
    localStorage.setItem(DL_LIMIT_KEY, JSON.stringify(data));
}

function checkDailyLimit(contentId) {
    const data = getDailyDownloads();
    const today = new Date().toISOString().slice(0, 10);
    if (data.date !== today) return true; // 새 날 → OK
    return (data.ids[contentId] || 0) < DAILY_DL_LIMIT;
}

async function startSecureDownload(rawUrl, safeName, contentId) {
    // 1. 동일 도안 일일 제한 체크
    if (contentId && !checkDailyLimit(contentId)) {
        const t = translations[currentLang] || {};
        const msg = t.msgDailyLimitReached || '오늘 이 도안의 다운로드 횟수를 모두 사용했어요!';
        window.showToast(msg);
        return;
    }

    // 2. 쿨다운 체크 (30초)
    const now = Date.now();
    if (now - lastDownloadTime < DOWNLOAD_COOLDOWN) {
        const remaining = Math.ceil((DOWNLOAD_COOLDOWN - (now - lastDownloadTime)) / 1000);
        const t = translations[currentLang] || {};
        const msg = t.msgDownloadCooldown
            ? t.msgDownloadCooldown.replace('{n}', remaining)
            : `${remaining}초 후에 다시 시도해주세요.`;
        window.showToast(msg);
        return;
    }
    lastDownloadTime = now;

    // 3. 다운로드 기록
    if (contentId) recordDownload(contentId);

    const finalUrl = buildDownloadUrl(rawUrl, safeName);
    const a = document.createElement('a');
    a.href = finalUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

function showPassword(pwd) {
    document.getElementById('pwdText').innerText = pwd;
    document.getElementById('copyMsg').innerText = "";
    document.getElementById('pwdModal').style.display = 'flex';
    copyToClipboard(pwd);
}

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        const t = (translations && translations[currentLang]) ? translations[currentLang] : {};
        const msg = t.msgPwdCopied || "Copied!";
        document.getElementById('copyMsg').innerText = msg;
    }).catch(err => {
        console.error('Failed to copy: ', err);
    });
}

window.onLanguageChange = function (lang) {
    currentLang = lang;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const idx = parseInt(params.get('idx') || '0');
    if (contentDB[id] && contentDB[id].files && contentDB[id].files[idx]) {
        const item = contentDB[id];
        const file = item.files[idx];
        const titleEl = document.getElementById('itemTitle');
        if (titleEl) titleEl.innerText = item.title[lang] || item.title['ko'];
        const fileNameEl = document.getElementById('fileName');
        if (fileNameEl) fileNameEl.innerText = (file.name && file.name[lang]) ? file.name[lang] : `File ${idx + 1}`;

        // 태그 / 매수 라벨도 언어 변경 시 갱신 (초기 렌더 후 박혀있던 한글 그대로 남는 문제 해결)
        const tagEl = document.getElementById('tagMaterial');
        if (tagEl && item.tag) {
            let tagName = item.tag[lang] || item.tag['ko'];
            if (tagName.startsWith('#')) tagName = tagName.substring(1);
            tagEl.innerText = tagName;
        }

        const sheetEl = document.getElementById('tagSheets');
        if (sheetEl && item.sheetCount) {
            const sheetSuffix = (translations[lang] && translations[lang].lblSheets) || '장';
            sheetEl.innerText = `${item.sheetCount}${sheetSuffix}`;
        }
    }
};
