import { initPageLayout, initFooter, applyTranslations, getLang } from '../main.js';
import { translations } from '../../data/locale.js';
import { contentDB, getImgSrc, loadContentDB } from '../core.js';
import { auth, db, getUserRef } from '../firebase/config.js';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { logout } from '../firebase/auth.js';
import { BADGE_DEFINITIONS, BADGE_CATEGORIES, BADGE_EMPTY_IMG, getBadgeMetadata, getBadgeNames, getGrade, getGradeNames, GRADE_DEFINITIONS as GRADE_DEFS } from '../../data/badgeData.js';
import { checkAndShowReactions } from '../ui/reaction.js';
import badgeInfoIcon from '../assets/ic-search.webp';
import badgeCatIcon from '../assets/ic_armii.webp';
import filterPointIcon from '../assets/ic_fillter_point.webp';
import favoriteOnIcon from '../assets/img-favorit-on.webp';
import armiiCoinIcon from '../assets/img_armii_coin.webp';
import armiiCashIcon from '../assets/img_armii_cash.webp';
import acctDeco01 from '../assets/img_account_deco_01.webp';
import acctDeco02 from '../assets/img_account_deco_02.webp';
import icCopy from '../assets/ic_copy.webp';
import attendEmpty from '../assets/attend_empty.webp';
import attendDaily from '../assets/attend_daily.webp';
import attendDay7 from '../assets/attend_day7.webp';

let currentLang = getLang();
let myUid = "";
let userData = null;
let isLoaded = false; // 중복 호출 방지

// ── redDot 처리 ──
const SEEN_KEY = 'mypage_seen';

function getSeenCounts() {
    try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; }
}

function updateRedDots() {
    if (!userData) return;
    const seen = getSeenCounts();

    const collectionCount = (userData.bookmarks?.length || 0)
        + (userData.stats?.pointDownloadIds?.length || 0)
        + (userData.stats?.paidDownloadIds?.length || 0);
    const historyCount = (userData.stats?.pointDownloadIds?.length || 0)
        + (userData.stats?.paidDownloadIds?.length || 0);
    const badgeCount = userData.badges?.length || 0;

    document.getElementById('dot-collection').style.display =
        collectionCount > (seen.collectionCount ?? -1) ? 'inline-block' : 'none';
    document.getElementById('dot-history').style.display =
        historyCount > (seen.historyCount ?? -1) ? 'inline-block' : 'none';
    document.getElementById('dot-badges').style.display =
        badgeCount > (seen.badgeCount ?? -1) ? 'inline-block' : 'none';
}

function markTabSeen(tabName) {
    if (!userData) return;
    const seen = getSeenCounts();
    if (tabName === 'collection') {
        seen.collectionCount = (userData.bookmarks?.length || 0)
            + (userData.stats?.pointDownloadIds?.length || 0)
            + (userData.stats?.paidDownloadIds?.length || 0);
    } else if (tabName === 'history') {
        seen.historyCount = (userData.stats?.pointDownloadIds?.length || 0)
            + (userData.stats?.paidDownloadIds?.length || 0);
    } else if (tabName === 'badges') {
        seen.badgeCount = userData.badges?.length || 0;
    }
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    document.getElementById(`dot-${tabName}`).style.display = 'none';
}

applyTranslations(currentLang);

window.addEventListener('DOMContentLoaded', async () => {
    initPageLayout({ header: { showBack: true } });

    // Firestore에서 콘텐츠 로드
    await loadContentDB();

    // Tab delegation
    document.querySelector('.nav-level-1')?.addEventListener('click', (e) => {
        const tab = e.target.closest('.nav-tab[data-tab]');
        if (tab) changeMyTab(tab.dataset.tab, tab);
    });

    // 데코 이미지 주입
    document.getElementById('profileDeco01').src = acctDeco01;
    document.getElementById('profileDeco02a').src = acctDeco02;
    document.getElementById('profileDeco02b').src = acctDeco02;
    document.getElementById('icCopyImg').style.setProperty('--copy-icon', `url('${icCopy}')`);
    document.getElementById('armiiCoinImg').src = armiiCoinIcon;
    document.getElementById('armiiCashImg').src = armiiCashIcon;

    onAuthStateChanged(auth, async (user) => {
        if (isLoaded) return; // 중복 방지
        isLoaded = true;

        const avatar = document.getElementById('myAvatar');
        const name = document.getElementById('myName');
        const email = document.getElementById('myEmail');
        const uidArea = document.getElementById('uidArea');
        const uidSpan = document.getElementById('myUid');
        const btnLogout = document.getElementById('btnLogout');

        if (user) {
            myUid = user.uid;
            avatar.src = user.photoURL || '';
            avatar.alt = user.displayName || 'profile';
            name.innerText = user.displayName;
            name.classList.remove('stat-loading');
            email.innerText = user.email;
            uidArea.style.display = 'inline-flex';
            uidSpan.innerText = user.uid;
            btnLogout.style.display = 'inline-block';

            // 캐시 우선 렌더 (onSnapshot 첫 응답 전에 즉시 표시)
            const cached = getCachedData();
            if (cached) {
                userData = cached;
                const pt = typeof cached.point === 'number' ? cached.point : 0;
                const pointEl = document.getElementById('myPoint');
                pointEl.innerText = pt.toLocaleString() + " P";
                pointEl.classList.remove('stat-loading');
                updateGemUI(cached);
                renderCollection();
                renderHistory();
                renderBadges();
                updateGradeUI();
                updateRedDots();
            } else {
                updateGemUI(null);
            }

            // Firestore 실시간 구독 시작 (첫 snapshot 수신까지 await)
            await loadUserData();
            markTabSeen('collection');

            // 뒤로가기 진입 시 저장된 탭 + 스크롤 복원 (렌더 완료 후 호출)
            restoreMypageScroll();
        } else {
            // 비로그인 상태 진입 시 방어적 cleanup (isLoaded 로 재진입 차단되지만 안전)
            unsubscribeUserData();

            name.innerText = (translations[currentLang] && translations[currentLang].loginRequired) || '로그인이 필요합니다.';
            name.classList.remove('stat-loading');
            email.innerText = "";
            avatar.removeAttribute('src');
            uidSpan.innerText = "-";
            uidArea.style.display = 'none';
            const pointEl = document.getElementById('myPoint');
            pointEl.innerText = "0 P";
            pointEl.classList.remove('stat-loading');
            updateGemUI(null);
            document.getElementById('myGradeLabel').classList.remove('stat-loading');
            document.getElementById('collectionList').innerHTML = `<div class="empty-msg">로그인 후 이용해주세요.</div>`;
        }
    });

    // 페이지 이탈 시 Firestore 리스너 정리 (MPA 구조라 브라우저가 자동 GC 하지만 명시적 해제)
    window.addEventListener('pagehide', unsubscribeUserData);

    // Gem 행 클릭 → 상점 이동 (키보드 포커스 대응)
    // [Xsolla 추가 계약 대기] 결제 연동 보류로 임시 비활성화. 계약 체결 후 주석 해제.
    // const gemRow = document.getElementById('myGemRow');
    // if (gemRow) {
    //     const goShop = () => { location.href = '/shop.html'; };
    //     gemRow.addEventListener('click', goShop);
    //     gemRow.addEventListener('keydown', (e) => {
    //         if (e.key === 'Enter' || e.key === ' ') {
    //             e.preventDefault();
    //             goShop();
    //         }
    //     });
    // }

    const btnHome = document.getElementById('btnHome');
    if (btnHome) btnHome.addEventListener('click', () => location.href = 'index.html');

    const btnCopyUid = document.getElementById('btnCopyUid');
    if (btnCopyUid) btnCopyUid.addEventListener('click', copyUid);

    const btnChargePoint = document.getElementById('btnChargePoint');
    if (btnChargePoint) {
        btnChargePoint.addEventListener('click', () => {
            const msg = (translations[currentLang] && translations[currentLang].msgChargeReady)
                ? translations[currentLang].msgChargeReady : "준비 중입니다.";
            alert(msg);
        });
    }

    const btnLogoutBtn = document.getElementById('btnLogout');
    if (btnLogoutBtn) btnLogoutBtn.addEventListener('click', logout);

    document.getElementById('collectionList').addEventListener('click', (e) => {
        const card = e.target.closest('.card');
        if (card && card.dataset.href) {
            saveMypageScroll();
            location.href = card.dataset.href;
        }
    });

    // history-item 은 renderHistory 에서 onclick 인라인으로 생성됨. body 위임으로 scrollY 저장만 추가.
    document.body.addEventListener('click', (e) => {
        if (e.target.closest('.history-item')) {
            saveMypageScroll();
        }
    });

    initFooter('footerArea');
});

function saveMypageScroll() {
    sessionStorage.setItem('mypageScrollY', String(window.scrollY));
    const activeTab = document.querySelector('.nav-tab.active')?.dataset.tab || 'collection';
    sessionStorage.setItem('mypageTab', activeTab);
}

function restoreMypageScroll() {
    const savedY = sessionStorage.getItem('mypageScrollY');
    const savedTab = sessionStorage.getItem('mypageTab');
    if (!savedY && !savedTab) return;

    const navEntry = performance.getEntriesByType('navigation')[0];
    const isBackNav = navEntry && navEntry.type === 'back_forward';
    if (!isBackNav) {
        sessionStorage.removeItem('mypageScrollY');
        sessionStorage.removeItem('mypageTab');
        return;
    }

    // 저장된 탭으로 전환 (기본 'collection'이면 스킵)
    if (savedTab && savedTab !== 'collection') {
        const btn = document.querySelector(`.nav-tab[data-tab="${savedTab}"]`);
        if (btn) changeMyTab(savedTab, btn);
    }

    if (savedY) {
        requestAnimationFrame(() => {
            window.scrollTo(0, parseInt(savedY, 10));
        });
    }
    sessionStorage.removeItem('mypageScrollY');
    sessionStorage.removeItem('mypageTab');
}

window.onLanguageChange = function (lang) {
    currentLang = lang;
    renderCollection();
    renderHistory();
    renderBadges();
    updateGradeUI();
};

// ── 캐시 유틸 ──
const CACHE_KEY = () => `mypage_cache_${myUid}`;

function getCachedData() {
    try {
        const raw = localStorage.getItem(CACHE_KEY());
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}

function saveCacheData(data) {
    try {
        localStorage.setItem(CACHE_KEY(), JSON.stringify(data));
    } catch { /* quota 초과 무시 */ }
}

// ── DB 실시간 구독 (onSnapshot) ──
// 결제 webhook이 users/{uid}.gem 을 증액하면 여기 콜백이 자동 재발화 →
// gem/point/badges/grade 모두 실시간 반영된다. 첫 snapshot 수신까지 Promise resolve 지연.
let _unsubUser = null;

function unsubscribeUserData() {
    if (_unsubUser) {
        _unsubUser();
        _unsubUser = null;
    }
}

function loadUserData() {
    if (!myUid) return Promise.resolve();

    // 이전 리스너 정리 (방어적 — 중복 구독 차단)
    unsubscribeUserData();

    let resolveFirst;
    const firstSnapPromise = new Promise((r) => { resolveFirst = r; });
    let isFirst = true;

    _unsubUser = onSnapshot(
        getUserRef(myUid),
        (snap) => {
            if (snap.exists()) {
                userData = snap.data();
                saveCacheData(userData);

                const pt = typeof userData.point === 'number' ? userData.point : 0;
                const pointEl = document.getElementById('myPoint');
                if (pointEl) {
                    pointEl.innerText = pt.toLocaleString() + " P";
                    pointEl.classList.remove('stat-loading');
                }
                updateGemUI(userData);

                // 모든 필드 실시간 반영 (gem 증액 / point 차감 / 뱃지 획득 등)
                renderCollection();
                renderHistory();
                renderBadges();
                updateGradeUI();
                updateRedDots();
            }
            if (isFirst) { isFirst = false; resolveFirst(); }
        },
        (err) => {
            console.error('loadUserData onSnapshot 오류:', err);
            if (!userData) {
                const pointEl = document.getElementById('myPoint');
                if (pointEl) {
                    pointEl.innerText = "0 P";
                    pointEl.classList.remove('stat-loading');
                }
                updateGemUI(null);
            }
            if (isFirst) { isFirst = false; resolveFirst(); }
        }
    );

    return firstSnapPromise;
}

// ── Gem 표시 업데이트 (users/{uid}.gem 없으면 0) ──
function updateGemUI(data) {
    const gemEl = document.getElementById('myGem');
    if (!gemEl) return;
    const gem = (data && typeof data.gem === 'number') ? data.gem : 0;
    gemEl.innerText = gem.toLocaleString();
    gemEl.classList.remove('stat-loading');
}

// ── 등급 UI 업데이트 ──
function updateGradeUI() {
    if (!userData) return;
    const earnedBadges = userData.badges || [];
    const totalBadges = earnedBadges.length;
    const def = getGrade(totalBadges);
    const { grade, label } = getGradeNames(def, currentLang);
    const gradeImg = def?.img || '';

    const gradeIconEl = document.getElementById('myGradeIcon');
    const gradeLabelEl = document.getElementById('myGradeLabel');
    const badgeCountEl = document.getElementById('myBadgeCount');

    const t = translations[currentLang] || {};
    const countTpl = t.badgeOwnedCount || "보유 뱃지 : {n}";

    if (gradeIconEl) gradeIconEl.src = gradeImg;
    if (gradeLabelEl) {
        gradeLabelEl.innerText = `${grade} - ${label}`;
        gradeLabelEl.classList.remove('stat-loading');
    }
    if (badgeCountEl) badgeCountEl.innerText = `(${countTpl.replace('{n}', totalBadges)})`;

    renderStreak();
}

function renderStreak() {
    const displayEl = document.getElementById('streakDisplay');
    const labelEl = document.getElementById('streakLabel');
    if (!displayEl) return;

    const streak = (userData && typeof userData.streak === 'number') ? userData.streak : 0;
    const total = 7;

    // 이미지 7칸 (채워진 슬롯에는 숫자 텍스트 포함, 7일차는 day7 이미지)
    let slotsHtml = '';
    for (let i = 0; i < total; i++) {
        const dayNum = i + 1;
        const filled = i < streak;
        const isDay7 = dayNum === total;
        const variantCls = filled ? (isDay7 ? ' day7' : ' filled') : '';
        const imgSrc = filled ? (isDay7 ? attendDay7 : attendDaily) : attendEmpty;
        const numHtml = filled ? `<span class="streak-slot-num">${dayNum}</span>` : '';
        slotsHtml += `<span class="streak-slot${variantCls}"><img class="streak-slot-img" src="${imgSrc}" alt="">${numHtml}</span>`;
    }
    displayEl.innerHTML = slotsHtml;
    displayEl.classList.toggle('streak-complete', streak >= total);

    // 라벨 텍스트 (다국어)
    if (labelEl) {
        const dailyPts = [0, 150, 180, 210, 240, 270, 300, 1000];
        const nextPts = dailyPts[streak < total ? streak + 1 : 1] || 150;
        const coin = `<img class="streak-coin" src="${armiiCoinIcon}" alt="">`;
        const streakTexts = {
            ko: { done: `7일 완주! ${coin}+1,000P`, ing: (n) => `Day ${n} (내일 ${coin}+${nextPts}P)`, zero: `오늘 출석하고 ${coin}+150P 받기!` },
            en: { done: `7-day complete! ${coin}+1,000P`, ing: (n) => `Day ${n} (tomorrow ${coin}+${nextPts}P)`, zero: `Log in today for ${coin}+150P!` },
            ja: { done: `7日完走！${coin}+1,000P`, ing: (n) => `Day ${n} (明日 ${coin}+${nextPts}P)`, zero: `今日ログインして${coin}+150Pもらおう！` },
        };
        const st = streakTexts[currentLang] || streakTexts.ko;
        if (streak >= total) {
            labelEl.innerHTML = st.done;
        } else if (streak > 0) {
            labelEl.innerHTML = st.ing(streak);
        } else {
            labelEl.innerHTML = st.zero;
        }
    }
}

// ── 컬렉션: bookmark + pointDownloadIds + paidDownloadIds 합치기 ──
function renderCollection() {
    const container = document.getElementById('collectionList');
    if (!userData) {
        container.innerHTML = `<div class="empty-msg">${(translations[currentLang] && translations[currentLang].errorLoadData) || '데이터를 불러오지 못했어요.'}</div>`;
        return;
    }

    const bookmarks = userData.bookmarks || [];
    const pointIds = userData.stats?.pointDownloadIds || [];
    const paidIds = userData.stats?.paidDownloadIds || [];
    const allIds = [...new Set([...bookmarks, ...pointIds, ...paidIds])];

    if (allIds.length === 0) {
        container.innerHTML = `<div class="empty-msg">${(translations[currentLang] && translations[currentLang].emptyNoCollections) || '즐겨찾기한 도안이 없어요~'}</div>`;
        return;
    }

    container.innerHTML = '';
    const frag = document.createDocumentFragment();
    allIds.forEach(id => {
        if (typeof contentDB === 'undefined' || !contentDB[id]) return;
        const item = contentDB[id];
        const title = (item.title && item.title[currentLang]) ? item.title[currentLang] : (item.title?.ko || "No Title");
        let rawImg = item.img;
        if (!rawImg && item.details && item.details[0]) rawImg = item.details[0].img;
        const imgUrl = getImgSrc(rawImg);

        const tFav = getText('labelFavorite') || '찜';
        const tPoint = getText('labelPoint') || '포인트';
        const tPaid = getText('labelPaid') || '구매';

        let badges = '';
        if (bookmarks.includes(id)) badges += `<span class="coll-badge badge-bookmark"><img src="${favoriteOnIcon}" alt="${tFav}" class="coll-badge-icon">${tFav}</span>`;
        if (pointIds.includes(id)) badges += `<span class="coll-badge badge-point"><img src="${armiiCoinIcon}" alt="${tPoint}" class="coll-badge-icon">${tPoint}</span>`;
        if (paidIds.includes(id)) badges += `<span class="coll-badge badge-paid"><img src="${armiiCashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:16px;height:16px;vertical-align:middle;margin-right:3px;">${tPaid}</span>`;

        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.href = `view.html?id=${id}`;
        card.innerHTML = `
            <div class="card-thumb skeleton-box">
                <img src="${imgUrl}" alt="thumb" class="lazy-img" loading="lazy"
                    onload="onImgLoaded(this)">
            </div>
            <div class="card-body">
                <div class="coll-badges">${badges}</div>
                <h4 class="card-title">${title}</h4>
            </div>
        `;
        frag.appendChild(card);
    });
    container.appendChild(frag);
}

// ── 히스토리 ──
let currentHistoryTab = 'point'; // 'point' | 'gem'

// ── Gem 충전(결제) 내역 — purchases 컬렉션 (본인 문서만 rules 로 읽기 허용) ──
let _purchases = null;          // null = 미로드, [] = 로드됨(비어있음 포함)
let _purchasesLoading = false;

async function ensurePurchasesLoaded() {
    if (_purchases !== null || _purchasesLoading || !myUid) return;
    _purchasesLoading = true;
    try {
        // orderBy 없이 uid 필터만 → 복합 인덱스 불필요. 정렬은 클라에서.
        const snap = await getDocs(query(collection(db, 'purchases'), where('uid', '==', myUid)));
        _purchases = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(p => p.status === 'completed' || p.status === 'refunded')
            .sort((a, b) => {
                const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
                const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
                return tb - ta;
            });
    } catch (e) {
        console.error('[mypage] purchases 로드 실패:', e);
        _purchases = [];
    } finally {
        _purchasesLoading = false;
    }
    renderHistory();   // 로드 완료 후 1회 재렌더 (_purchases 세팅됐으므로 재귀 안 함)
}

function formatPurchaseDate(ts) {
    if (!ts || typeof ts.toDate !== 'function') return '';
    const d = ts.toDate();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function renderHistory() {
    const container = document.getElementById('historyList');
    if (!userData) {
        container.innerHTML = `<div class="empty-msg">${(translations[currentLang] && translations[currentLang].errorLoadData) || '데이터를 불러오지 못했어요.'}</div>`;
        return;
    }

    const pointIds = userData.stats?.pointDownloadIds || [];
    const paidIds = userData.stats?.paidDownloadIds || [];
    const point = typeof userData.point === 'number' ? userData.point : 0;
    const gem = typeof userData.gem === 'number' ? userData.gem : 0;

    const tHist = translations[currentLang] || {};
    const balanceTxt = tHist.historyBalance || "현재 잔액";
    const pointBuyTxt = tHist.historyPointBuy || "포인트 도안 구매";
    const gemBuyTxt = tHist.historyGemBuy || "Gem 도안 구매";
    const emptyMsg = tHist.emptyNoHistory || '아직 사용 내역이 없어요.';

    // 서브탭
    const subtabsHtml = `
        <div class="history-subtabs">
            <button class="history-subtab ${currentHistoryTab === 'point' ? 'active' : ''}" data-history-tab="point">Point</button>
            <button class="history-subtab ${currentHistoryTab === 'gem' ? 'active' : ''}" data-history-tab="gem">Gem</button>
        </div>
    `;

    // 포인트 패널
    const pointBalance = `<div class="history-balance">
        <span>${balanceTxt}</span>
        <strong><img src="${armiiCoinIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:20px;height:20px;vertical-align:middle;margin-right:4px;">${point.toLocaleString()} P</strong>
    </div>`;
    let pointItems = '';
    if (pointIds.length === 0) {
        pointItems = `<div class="empty-msg">${emptyMsg}</div>`;
    } else {
        pointIds.forEach(id => {
            const item = (typeof contentDB !== 'undefined') ? contentDB[id] : null;
            const title = item ? (item.title?.[currentLang] || item.title?.ko || id) : id;
            const price = item?.price?.value || '-';
            pointItems += `
                <div class="history-item" onclick="location.href='view.html?id=${id}'">
                    <span class="history-icon" style="--history-icon: url('${filterPointIcon}')"></span>
                    <div class="history-info">
                        <span class="history-name">${title}</span>
                        <span class="history-sub">${pointBuyTxt}</span>
                    </div>
                    <span class="history-amount minus">-${price !== '-' ? Number(price).toLocaleString() : '-'} P</span>
                </div>
            `;
        });
    }

    // Gem 패널
    const gemBalance = `<div class="history-balance">
        <span>${balanceTxt}</span>
        <strong><img src="${armiiCashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:20px;height:20px;vertical-align:middle;margin-right:4px;">${gem.toLocaleString()} Gem</strong>
    </div>`;

    // 충전(결제) 내역 — 최초 렌더 시 로드 트리거, 완료되면 재렌더로 채워짐
    ensurePurchasesLoaded();
    const gemChargeTxt = tHist.historyGemCharge || "Gem 충전";
    const refundedTxt = tHist.historyRefunded || "환불됨";
    let chargeItems = '';
    (_purchases || []).forEach(p => {
        const gemAmount = Number(p.gemAmount) || 0;
        const price = Number(p.expectedAmount ?? p.priceKRW) || 0;
        const isRefunded = p.status === 'refunded';
        const dateTxt = formatPurchaseDate(p.createdAt);
        const subTxt = [dateTxt, price ? `₩${price.toLocaleString()}` : '', isRefunded ? refundedTxt : '']
            .filter(Boolean).join(' · ');
        chargeItems += `
            <div class="history-item">
                <img src="${armiiCashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:24px;height:24px;flex-shrink:0;${isRefunded ? 'filter:grayscale(1);opacity:.5;' : ''}">
                <div class="history-info">
                    <span class="history-name">${gemChargeTxt}</span>
                    <span class="history-sub">${subTxt}</span>
                </div>
                <span class="history-amount ${isRefunded ? 'minus' : 'plus'}">${isRefunded ? '-' : '+'}${gemAmount.toLocaleString()} Gem</span>
            </div>
        `;
    });

    let gemItems = '';
    if (paidIds.length === 0) {
        if (!chargeItems) gemItems = `<div class="empty-msg">${emptyMsg}</div>`;
    } else {
        paidIds.forEach(id => {
            const rawId = id.startsWith('paid_item_') ? id.replace('paid_item_', '') : id;
            const item = (typeof contentDB !== 'undefined') ? contentDB[rawId] : null;
            const title = item ? (item.title?.[currentLang] || item.title?.ko || rawId) : rawId;
            const price = item?.price?.value || '-';
            gemItems += `
                <div class="history-item" onclick="location.href='view.html?id=${rawId}'">
                    <img src="${armiiCashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:24px;height:24px;flex-shrink:0;">
                    <div class="history-info">
                        <span class="history-name">${title}</span>
                        <span class="history-sub">${gemBuyTxt}</span>
                    </div>
                    <span class="history-amount minus">-${price !== '-' ? Number(price).toLocaleString() : '-'} Gem</span>
                </div>
            `;
        });
    }

    const isPointActive = currentHistoryTab === 'point';
    container.innerHTML = `
        ${subtabsHtml}
        <div class="history-panel" data-history-panel="point" style="display:${isPointActive ? 'block' : 'none'};">
            ${pointBalance}
            ${pointItems}
        </div>
        <div class="history-panel" data-history-panel="gem" style="display:${isPointActive ? 'none' : 'block'};">
            ${gemBalance}
            ${chargeItems}
            ${gemItems}
        </div>
    `;

    container.querySelectorAll('.history-subtab').forEach(btn => {
        btn.addEventListener('click', () => {
            const next = btn.dataset.historyTab;
            if (next === currentHistoryTab) return;
            currentHistoryTab = next;
            renderHistory();
        });
    });
}

// ── 뱃지 ──
function renderBadges() {
    const container = document.getElementById('badgePanel');
    if (!userData) {
        container.innerHTML = `<div class="empty-msg">${(translations[currentLang] && translations[currentLang].errorLoadData) || '데이터를 불러오지 못했어요.'}</div>`;
        return;
    }

    const earnedBadges = userData.badges || [];
    const totalBadges = earnedBadges.length;
    const currentDef = getGrade(totalBadges);
    const { grade, label } = getGradeNames(currentDef, currentLang);

    // 다음 등급 계산 (badgeData.js에서 import한 GRADE_DEFS 사용)
    const currentGradeIdx = GRADE_DEFS.indexOf(currentDef);
    const nextGradeDef = GRADE_DEFS[currentGradeIdx + 1] || null;
    const nextGradeNames = nextGradeDef ? getGradeNames(nextGradeDef, currentLang) : null;
    const currentMin = currentDef.min;
    const nextMin = nextGradeDef ? nextGradeDef.min : currentMin;
    const isMax = !nextGradeDef;
    const progress = isMax ? 100 : Math.min(100, Math.round(
        ((totalBadges - currentMin) / (nextMin - currentMin)) * 100
    ));

    const tBadge = translations[currentLang] || {};
    const ownedShortTpl = tBadge.badgeOwnedShort || "보유 뱃지 {n}개";
    const gradeNextTxt = tBadge.gradeNextLabel || "다음 등급";
    const gradeMaxTxt = tBadge.gradeMaxLabel || "MAX 🎉";
    const gradeUpTpl = tBadge.gradeUpHint || "{n}개 달성 시 승급!";

    const categoryConfig = [
        { key: BADGE_CATEGORIES.ATTENDANCE, name: tBadge.catAttendance || '성실회원'  },
        { key: BADGE_CATEGORIES.FREE_DL,    name: tBadge.catFreeDL    || '도안수집가' },
        { key: BADGE_CATEGORIES.POINT_DL,   name: tBadge.catPointDL   || '보물사냥꾼' },
        { key: BADGE_CATEGORIES.VISIT_DL,   name: tBadge.catVisitDL   || '사색가'    },
        { key: BADGE_CATEGORIES.EVENT,      name: tBadge.catEvent     || '이벤트'    },
        { key: BADGE_CATEGORIES.PAID,       name: tBadge.catPaid      || '프리미엄'  },
    ];

    const currentGradeImg = currentDef.img;
    const nextGradeImg = nextGradeDef ? nextGradeDef.img : null;

    let html = `
        <div class="badge-grade-box">
            <div class="grade-current">
                <img class="badge-grade-icon" src="${currentGradeImg}" alt="${label}">
                <div class="badge-grade-title">${label}</div>
            </div>
            <div class="grade-gauge-area">
                <div class="grade-gauge-hint">${isMax ? gradeMaxTxt : gradeUpTpl.replace('{n}', nextMin)}</div>
                <div class="grade-gauge-track">
                    <div class="grade-gauge-fill" style="width:${progress}%"></div>
                </div>
                <div class="grade-gauge-labels">
                    <span>${ownedShortTpl.replace('{n}', totalBadges)}</span>
                </div>
            </div>
            ${nextGradeDef ? `
            <div class="grade-next">
                <span class="grade-next-label">${gradeNextTxt}</span>
                <img class="grade-next-icon" src="${nextGradeImg}" alt="${nextGradeNames.label}">
                <span class="grade-next-sublabel">${nextGradeNames.label}</span>
            </div>` : ''}
        </div>
    `;

    categoryConfig.forEach(cat => {
        const catBadges = Object.entries(BADGE_DEFINITIONS)
            .filter(([, def]) => def.category === cat.key);

        const dynamicBadges = cat.key === BADGE_CATEGORIES.PAID
            ? earnedBadges.filter(id => id.startsWith('paid_item_')).map(id => [id, getBadgeMetadata(id, currentLang)])
            : cat.key === BADGE_CATEGORIES.EVENT
            ? earnedBadges.filter(id => id.startsWith('event_')).map(id => [id, getBadgeMetadata(id, currentLang)])
            : [];

        const isDynamic = cat.key === BADGE_CATEGORIES.PAID || cat.key === BADGE_CATEGORIES.EVENT;
        const allCatBadges = isDynamic ? dynamicBadges : catBadges;
        if (allCatBadges.length === 0) {
            // PAID 카테고리는 비구매자에게도 안내문과 함께 노출 (마케팅적 카테고리 인지 유도).
            // EVENT 등 다른 dynamic 카테고리는 기존대로 스킵.
            if (cat.key === BADGE_CATEGORIES.PAID) {
                const emptyPaidMsg = (translations[currentLang] && translations[currentLang].badgeEmptyPaid)
                    || '아직 프리미엄 도안을 구매하지 않았어요';
                html += `
                    <div class="badge-category">
                        <div class="badge-cat-header" onclick="toggleBadgeCat(this)">
                            <span class="badge-cat-title"><img src="${badgeCatIcon}" class="badge-cat-icon" alt="">${cat.name}</span>
                            <div style="display:flex; align-items:center; gap:8px;">
                                <span class="badge-cat-count">0</span>
                                <span class="badge-cat-arrow" aria-hidden="true"></span>
                            </div>
                        </div>
                        <div class="badge-grid">
                            <div class="empty-msg">${emptyPaidMsg}</div>
                        </div>
                    </div>
                `;
            }
            return;
        }

        const earnedCount = allCatBadges.filter(([id]) => earnedBadges.includes(id)).length;

        html += `
            <div class="badge-category">
                <div class="badge-cat-header" onclick="toggleBadgeCat(this)">
                    <span class="badge-cat-title"><img src="${badgeCatIcon}" class="badge-cat-icon" alt="">${cat.name}</span>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="badge-cat-count">${earnedCount} / ${allCatBadges.length}</span>
                        <span class="badge-cat-arrow" aria-hidden="true"></span>
                    </div>
                </div>
                <div class="badge-grid">
        `;

        allCatBadges.forEach(([id, def]) => {
            const earned = earnedBadges.includes(id);
            const { title: bTitle, desc: bDesc } = getBadgeNames(def, currentLang);
            // paid 뱃지는 R2 호스팅 — 자산 누락/지연 시 iconFallback 으로 대체.
            const fallbackSrc = def.iconFallback || BADGE_EMPTY_IMG;
            const onerrAttr = earned && def.iconFallback
                ? ` onerror="this.onerror=null;this.src='${fallbackSrc}'"`
                : '';
            html += `
                <div class="badge-item ${earned ? 'earned' : 'locked'}">
                    <div class="badge-icon"><img src="${earned ? def.icon : BADGE_EMPTY_IMG}" alt="${bTitle}"${onerrAttr}></div>
                    <div class="badge-name">${earned ? bTitle : '???'}</div>
                    ${earned ? `<button type="button" class="badge-info-btn" aria-label="설명 보기" style="--info-icon: url('${badgeInfoIcon}')" onclick="showBadgeInfo(this, '${(bTitle || '').replace(/'/g, "\\'")}', '${(bDesc || '').replace(/'/g, "\\'")}')"></button>` : ''}
                </div>
            `;
        });

        html += `</div></div>`;
    });

    container.innerHTML = html;

    // 터치 영역 확장: earned 카드 어디든 클릭 시 인포 버튼 클릭과 동일 동작
    container.onclick = (e) => {
        if (e.target.closest('.badge-info-btn')) return; // 버튼 직접 클릭은 기존 inline onclick이 처리
        const item = e.target.closest('.badge-item.earned');
        if (!item) return;
        const btn = item.querySelector('.badge-info-btn');
        if (btn) btn.click();
    };
}

// 탭 전환
window.changeMyTab = function(tabName, btn) {
    document.querySelectorAll('.tab-content').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.nav-tab').forEach(el => el.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).style.display = 'block';
    btn.classList.add('active');
    markTabSeen(tabName);
};

// 뱃지 카테고리 펼치기/접기
window.toggleBadgeCat = function(header) {
    const grid = header.nextElementSibling;
    const arrow = header.querySelector('.badge-cat-arrow');
    const isOpen = grid.style.display !== 'none';
    grid.style.display = isOpen ? 'none' : 'grid';
    arrow.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)';
};

// 뱃지 설명 팝업
window.showBadgeInfo = function(btn, title, desc) {
    // 기존 팝업 제거 (다른 뱃지 클릭 시)
    const existing = document.querySelector('.badge-info-popup');
    if (existing) {
        const isSame = existing.dataset.ownerId === btn.dataset.popupId;
        existing.remove();
        if (isSame) return;
    }
    const popupId = 'bp_' + Date.now();
    btn.dataset.popupId = popupId;

    const popup = document.createElement('div');
    popup.className = 'badge-info-popup';
    popup.dataset.ownerId = popupId;
    popup.innerHTML = `
        <div class="badge-info-popup-title">${title}</div>
        <div class="badge-info-popup-desc">${desc}</div>
    `;
    document.body.appendChild(popup);

    const rect = btn.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - popupRect.width / 2 + window.scrollX;
    let top = rect.bottom + 8 + window.scrollY;
    // 화면 밖으로 나가지 않도록 보정
    const margin = 8;
    const maxLeft = window.scrollX + document.documentElement.clientWidth - popupRect.width - margin;
    if (left < window.scrollX + margin) left = window.scrollX + margin;
    if (left > maxLeft) left = maxLeft;
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';

    // 외부 클릭 시 닫기
    const closeOnOutside = (e) => {
        if (!popup.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
            popup.remove();
            document.removeEventListener('click', closeOnOutside);
        }
    };
    setTimeout(() => document.addEventListener('click', closeOnOutside), 0);
};

function copyUid() {
    if (!myUid) return;
    navigator.clipboard.writeText(myUid).then(() => {
        const msg = (translations[currentLang] && translations[currentLang].msgUidCopied)
            ? translations[currentLang].msgUidCopied
            : "회원 코드가 복사되었습니다!";
        alert(msg);
    });
}

// ─────────────────────────────────────────────
//  Dev cheat: 모든 고정 뱃지 일괄 지급 (admin 전용)
//  콘솔에서 grantAllBadges() 호출. paid_item_* 은 제외 (per-content 동적 뱃지).
// ─────────────────────────────────────────────
window.grantAllBadges = async function () {
    if (!myUid) { console.warn('[cheat] 로그인 후 사용하세요'); return; }
    const adminSnap = await getDoc(doc(db, 'admins', myUid));
    if (!adminSnap.exists()) { console.warn('[cheat] admin 권한 필요'); return; }

    const allIds = Object.keys(BADGE_DEFINITIONS);
    const grade = getGrade(allIds.length);
    const gradeStr = `${grade.grade} (${grade.label})`;
    await updateDoc(getUserRef(myUid), { badges: allIds, grade: gradeStr });
    console.log(`[cheat] ${allIds.length}개 뱃지 지급 → ${gradeStr}`);
};
