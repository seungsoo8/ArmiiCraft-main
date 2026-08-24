import { initPageLayout, initFooter, applyTranslations, getFileUrl, getLang } from '../main.js';
import { translations } from '../../data/locale.js';
import { contentDB, getImgSrc, loadContentDB, loadSingleContent } from '../core.js';
import { gameDB } from '../../games/gameData.js';
import { logAdEvent, logVisit, logDownload } from '../../data/logData.js';
import { AdManager } from '../../managers/adManager.js';
import { PurchaseModal } from '../ui/purchaseModal.js';
import { auth, getUserRef } from '../firebase/config.js';
import { getDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import freeImg from '../assets/img-free.webp';
import giftIcon from '../assets/ic-gift.webp';
import downloadIcon from '../assets/ic-download.webp';
import monoIcon from '../assets/ic-monorcraft.webp';
import colorIcon from '../assets/ic-colorcraft.webp';
import { isOwnedCached, addOwnedCache } from '../utils/cacheUtils.js';
import { escapeHtml, sanitizeRichText, isValidYoutubeId } from '../utils/sanitize.js';
import cashIcon from '../assets/img_armii_cash.webp';

let currentLang = 'ko';
let currentData = null;
let isGame = false;

const FALLBACK_TITLES = {
    ko: '도안 상세보기',
    en: 'Paper Craft Detail',
    ja: 'ペーパークラフト詳細'
};

const FALLBACK_INTROS_WITH_TITLE = {
    ko: (t) => `${t} - 프린트해서 바로 만드는 무료 종이 도안을 Armii Craft에서 다운로드하세요.`,
    en: (t) => `${t} - Download this free printable paper craft template from Armii Craft.`,
    ja: (t) => `${t} - すぐに印刷して作れる無料ペーパークラフトをArmii Craftでダウンロード。`
};

const FALLBACK_INTROS_GENERIC = {
    ko: '프린트해서 바로 만드는 무료 종이 도안을 Armii Craft에서 다운로드하세요.',
    en: 'Download free printable paper craft templates from Armii Craft.',
    ja: 'すぐに印刷して作れる無料ペーパークラフトをArmii Craftでダウンロード。'
};

window.addEventListener('DOMContentLoaded', async () => {
    if (typeof logAdEvent === 'function') logAdEvent('view', 'view_bottom');
    initPageLayout({ header: { showBack: true }, footer: true, bookmark: true, cs: 'share' });

    // 1. 언어 설정
    currentLang = getLang();

    // 2. URL에서 ID 가져오기 (?id=AC001)
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    // 3. 단일 doc 우선 fetch — LCP 블로킹 회피 (전체 컬렉션은 추천용으로 백그라운드 로드)
    if (id) {
        currentData = await loadSingleContent(id);
    }

    // i18n 적용 (공통)
    if (typeof i18n !== 'undefined' && i18n.apply) {
        i18n.apply(currentLang);
    }

    // 가이드 내용 다국어 적용 (개별 데이터 오버라이드 우선, 없으면 글로벌 기본값)
    const langData = translations[currentLang] || translations['ko'];

    // currentData 측 값은 Firestore에서 온 어드민 입력이므로 sanitize. langData는 빌드에 포함된 신뢰 문자열.
    const matContent = currentData?.materials?.[currentLang]
        ? sanitizeRichText(currentData.materials[currentLang])
        : (langData.msgMaterials || "");
    const howToContent = currentData?.howTo?.[currentLang]
        ? sanitizeRichText(currentData.howTo[currentLang])
        : (langData.msgHowToMake || "");
    const tipsContent = currentData?.tips?.[currentLang]
        ? sanitizeRichText(currentData.tips[currentLang])
        : (langData.msgArmiiTips || "");

    if (document.getElementById('materialsContent')) {
        document.getElementById('materialsContent').innerHTML = matContent;
    }
    if (document.getElementById('howToMakeContent')) {
        document.getElementById('howToMakeContent').innerHTML = howToContent;
    }
    if (document.getElementById('armiiTipsContent')) {
        document.getElementById('armiiTipsContent').innerHTML = tipsContent;
    }

    //  광고 로드 (통합 매니저 사용)
    AdManager.initAdSlot('view_bottom', 'ad_view_bottom', 'banner', '', id);

    // 한국어일 경우에만 krMarket 광고를 노출 (고정 배너이므로 DB 조회 스킵하여 속도 최적화)
    if (currentLang === 'ko') {
        const krMarketAd = document.getElementById('ad_view_krMarket');
        if (krMarketAd) {
            krMarketAd.style.display = 'block';
            AdManager.loadSelfAd('view_krMarket', 'ad_view_krMarket', id, true);
        }
    }

    // 4. 화면 그리기
    if (currentData) {
        renderContent();
        if (typeof logVisit === 'function') logVisit();
        // 추천 도안용 전체 컬렉션은 본문 렌더 후 백그라운드 로드 (LCP 블로킹 회피)
        loadContentDB().then(() => renderRecommendations());
    } else {
        document.getElementById('detailTitle').innerText = (translations[currentLang] && translations[currentLang].errorNoData) || '데이터를 찾을 수 없습니다.';
    }

    // --- Set up static event listeners ---
    const btnQuickScroll = document.getElementById('btnQuickScroll');
    if (btnQuickScroll) btnQuickScroll.addEventListener('click', scrollToDownload);

    const adViewKrMarket = document.getElementById('ad_view_krMarket');
    if (adViewKrMarket) adViewKrMarket.addEventListener('click', () => logAdEvent('click', 'view_krMarket'));

    const btnHome = document.getElementById('btnHome');
    if (btnHome) btnHome.addEventListener('click', () => location.href = 'index.html');

    document.getElementById('fileListArea').addEventListener('click', (e) => {
        const btnDown = e.target.closest('.btn-down-sm');
        if (!btnDown) return;

        const params = new URLSearchParams(window.location.search);
        const id = params.get('id');
        const idx = parseInt(btnDown.dataset.idx || 0, 10);
        const priceType = btnDown.dataset.priceType || 'free';

        if (priceType === 'free' || priceType === 'owned') {
            // 무료 또는 이미 보유 → 바로 download.html 이동
            logDownload(id, currentData.title?.[currentLang] || '', priceType);
            location.href = `download.html?id=${id}&idx=${idx}`;
        } else {
            // point 또는 paid → 결제 모달
            PurchaseModal.open(currentData, idx, currentLang);
        }
    });

    const btnBottomBack = document.getElementById('btnBottomBack');
    if (btnBottomBack) {
        btnBottomBack.addEventListener('click', () => location.href = 'index.html');
    }

    // 보유 도안 버튼 스타일 적용 함수 (#13: classList 방식)
    const applyOwnedStyle = () => {
        const t = translations[currentLang] || translations['ko'];
        document.querySelectorAll('#fileListArea .btn-down-sm').forEach(btn => {
            btn.classList.remove('btn-card');
            btn.classList.add('btn-owned');
            btn.dataset.priceType = 'owned';
            const img = btn.querySelector('img');
            if (img) img.src = downloadIcon;
            const span = btn.querySelector('span');
            if (span) span.textContent = t.btnRedownload || '다시 다운로드';
            const badge = btn.parentElement?.querySelector('.btn-free-badge, .btn-gem-badge');
            if (badge) badge.remove();
        });
    };

    // 보유 도안 버튼 업데이트 (캐시 우선 → Firestore 검증)
    if (currentData) {
        const price = currentData.price || { type: 'free' };
        if (price.type === 'point' || price.type === 'paid') {
            const contentId = params.get('id');

            onAuthStateChanged(auth, async (user) => {
                if (!user) return;

                // 1차: localStorage 캐시로 즉시 반영
                if (isOwnedCached(user.uid, contentId)) {
                    applyOwnedStyle();
                }

                // 2차: Firestore 검증 (캐시와 다르면 보정)
                try {
                    const snap = await getDoc(getUserRef(user.uid));
                    const ud = snap.data() || {};
                    const ids = price.type === 'paid'
                        ? (ud.stats?.paidDownloadIds || [])
                        : (ud.stats?.pointDownloadIds || []);
                    if (ids.includes(String(contentId))) {
                        applyOwnedStyle();
                        addOwnedCache(user.uid, contentId);
                    }
                } catch (e) { /* Firestore 조회 실패 시 캐시 결과 유지 */ }
            });
        }
    }

    // 결제 완료 시 즉시 버튼 업데이트 (#8: once 옵션)
    window.addEventListener('purchaseComplete', () => {
        applyOwnedStyle();
    }, { once: true });
});

window.onLanguageChange = function (lang) {
    currentLang = lang;
    if (currentData) {
        renderContent();
        renderRecommendations();

        const langData = translations[currentLang] || translations['ko'];
        const matContent = currentData?.materials?.[currentLang]
            ? sanitizeRichText(currentData.materials[currentLang])
            : (langData.msgMaterials || "");
        const howToContent = currentData?.howTo?.[currentLang]
            ? sanitizeRichText(currentData.howTo[currentLang])
            : (langData.msgHowToMake || "");
        const tipsContent = currentData?.tips?.[currentLang]
            ? sanitizeRichText(currentData.tips[currentLang])
            : (langData.msgArmiiTips || "");
        if (document.getElementById('materialsContent')) document.getElementById('materialsContent').innerHTML = matContent;
        if (document.getElementById('howToMakeContent')) document.getElementById('howToMakeContent').innerHTML = howToContent;
        if (document.getElementById('armiiTipsContent')) document.getElementById('armiiTipsContent').innerHTML = tipsContent;
    }
};

function updatePageMeta(id) {
    const baseUrl = 'https://www.armiicraft.com/';
    const pageUrl = `${baseUrl}view.html?id=${id}`;
    const siteName = 'Armii Craft';

    // title: 데이터 → ko → 언어별 fallback 순
    const rawTitle = currentData.title?.[currentLang] || currentData.title?.['ko'] || '';
    const isFallbackTitle = !rawTitle;
    const title = rawTitle || FALLBACK_TITLES[currentLang] || FALLBACK_TITLES.ko;

    // intro: 데이터 → ko → 언어별 fallback 순. title이 fallback으로 떨어졌을 땐 일반 문구 사용
    let intro = currentData.intro?.[currentLang] || currentData.intro?.['ko'] || '';
    if (!intro) {
        if (isFallbackTitle) {
            intro = FALLBACK_INTROS_GENERIC[currentLang] || FALLBACK_INTROS_GENERIC.ko;
        } else {
            const fn = FALLBACK_INTROS_WITH_TITLE[currentLang] || FALLBACK_INTROS_WITH_TITLE.ko;
            intro = fn(title);
        }
    }

    const ogImage = currentData.img
        ? getImgSrc(currentData.img)
        : 'https://assets.armiicraft.com/armii/og-image.webp';

    // document.title
    document.title = `${title} - ${siteName}`;

    // meta description
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', intro);

    // og tags
    const ogMap = { 'og:title': title, 'og:description': intro, 'og:url': pageUrl, 'og:image': ogImage };
    Object.entries(ogMap).forEach(([prop, val]) => {
        const el = document.querySelector(`meta[property="${prop}"]`);
        if (el) el.setAttribute('content', val);
    });

    // canonical
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', pageUrl);

    // 화면의 #detailIntro도 동일 intro로 갱신 (언어 변경 시 함께 전환)
    const detailIntroEl = document.getElementById('detailIntro');
    if (detailIntroEl) detailIntroEl.textContent = intro;

    // JSON-LD
    let ldScript = document.querySelector('script[type="application/ld+json"]');
    const ldData = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        'name': title,
        'description': intro,
        'url': pageUrl,
        'image': ogImage,
        'publisher': { '@type': 'Organization', 'name': siteName, 'url': baseUrl }
    };
    if (ldScript) {
        ldScript.textContent = JSON.stringify(ldData);
    } else {
        ldScript = document.createElement('script');
        ldScript.type = 'application/ld+json';
        ldScript.textContent = JSON.stringify(ldData);
        document.head.appendChild(ldScript);
    }
}

function renderContent() {
    // (0) 페이지 메타 동적 갱신
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (id) updatePageMeta(id);

    // (1) 다국어 텍스트 — innerHTML 기반 공통 함수 사용 (번역문 내 <br> 등 태그 보존)
    applyTranslations(currentLang);

    // (2) 제목 및 태그
    if (currentData.title && currentData.title[currentLang]) {
        document.getElementById('detailTitle').textContent = currentData.title[currentLang];
    }
    if (currentData.tag && currentData.tag[currentLang]) {
        document.getElementById('detailTag').innerText = currentData.tag[currentLang];
    }

    // (2-1) 도안 개수 (Sheet Count)
    const sheetEl = document.getElementById('detailSheet');
    if (sheetEl) {
        if (currentData.sheetCount) {
            const lblSheets = (translations[currentLang] && translations[currentLang].lblSheets) || "장";
            sheetEl.innerText = `${currentData.sheetCount}${lblSheets}`;
            sheetEl.style.display = 'inline-block';
        } else {
            sheetEl.style.display = 'none';
        }
    }

    // (3) 상세 이미지 / 영상
    const contentArea = document.getElementById('dynamicContent');
    if (contentArea.dataset.ssrRendered === currentLang) {
        // SSR이 이미 현재 언어로 렌더 → 재구축 스킵하고 load 핸들러만 부착 (LCP 보호)
        contentArea.querySelectorAll('img.detail-img').forEach(img => {
            const wrapper = img.parentElement;
            const onLoad = () => {
                img.classList.add('loaded');
                if (wrapper) wrapper.classList.remove('skeleton-box');
            };
            if (img.complete && img.naturalWidth > 0) onLoad();
            else img.addEventListener('load', onLoad, { once: true });
        });
        contentArea.querySelectorAll('video.detail-img').forEach(video => {
            const wrapper = video.parentElement;
            video.addEventListener('loadeddata', () => {
                video.classList.add('loaded');
                if (wrapper) wrapper.classList.remove('skeleton-box');
            }, { once: true });
        });
        const lazyVideos = contentArea.querySelectorAll('video[data-src]');
        if (lazyVideos.length > 0) {
            const videoObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const v = entry.target;
                        v.src = v.dataset.src;
                        delete v.dataset.src;
                        v.load();
                        videoObserver.unobserve(v);
                    }
                });
            }, { rootMargin: '200px' });
            lazyVideos.forEach(v => videoObserver.observe(v));
        }
        // 다음 호출(언어 변경 등)부터는 일반 클라이언트 렌더 경로 사용
        delete contentArea.dataset.ssrRendered;
    } else {
        contentArea.innerHTML = "";
        if (currentData.details) {
            currentData.details.forEach((section, index) => {
                const isUpsell = !!section.linkedCode;
                const target = isUpsell ? document.createElement('div') : contentArea;
                if (isUpsell) target.className = 'detail-upsell-box';

                if (section.img) {
                    const src = getImgSrc(section.img);
                    const isWebM = src.toLowerCase().endsWith('.webm');
                    const wrapper = document.createElement('div');
                    wrapper.className = 'skeleton-box';
                    wrapper.style.cssText = 'border-radius:10px; margin-bottom:20px; line-height:0;';

                    if (isWebM) {
                        const video = document.createElement('video');
                        video.className = 'detail-img';
                        video.style.marginBottom = '0';
                        video.autoplay = true;
                        video.loop = true;
                        video.muted = true;
                        video.playsInline = true;
                        if (index === 0) {
                            video.preload = 'metadata';
                            video.src = src;
                        } else {
                            video.preload = 'none';
                            video.dataset.src = src;
                        }
                        video.addEventListener('loadeddata', () => {
                            video.classList.add('loaded');
                            wrapper.classList.remove('skeleton-box');
                        });
                        wrapper.appendChild(video);
                    } else {
                        const img = document.createElement('img');
                        img.className = 'detail-img lazy-img';
                        img.style.marginBottom = '0';
                        img.loading = 'lazy';
                        img.src = src;
                        img.addEventListener('load', () => {
                            img.classList.add('loaded');
                            wrapper.classList.remove('skeleton-box');
                        });
                        wrapper.appendChild(img);
                    }
                    target.appendChild(wrapper);
                }
                if (section.desc && section.desc[currentLang]) {
                    const p = document.createElement('p');
                    p.className = 'detail-text';
                    p.innerHTML = sanitizeRichText(section.desc[currentLang]);
                    target.appendChild(p);
                }
                if (isUpsell) {
                    const ctaTexts = { ko: '유료 도안 보러 가기', en: 'View Premium Version', ja: '有料テンプレートを見る' };
                    const ctaText = ctaTexts[currentLang] || ctaTexts.ko;
                    const a = document.createElement('a');
                    a.href = `view.html?id=${encodeURIComponent(section.linkedCode)}`;
                    a.textContent = ctaText;
                    a.className = 'btn-base btn-md detail-upsell-cta';
                    target.appendChild(a);
                    contentArea.appendChild(target);
                }
                if (index < currentData.details.length - 1) {
                    const hr = document.createElement('hr');
                    hr.className = `section-divider ${index % 2 !== 0 ? 'mint-line' : ''}`;
                    contentArea.appendChild(hr);
                }
            });

            // webM lazy: 뷰포트 진입 시 src 주입 + 재생
            const lazyVideos = contentArea.querySelectorAll('video[data-src]');
            if (lazyVideos.length > 0) {
                const videoObserver = new IntersectionObserver((entries) => {
                    entries.forEach(entry => {
                        if (entry.isIntersecting) {
                            const v = entry.target;
                            v.src = v.dataset.src;
                            delete v.dataset.src;
                            v.load();
                            videoObserver.unobserve(v);
                        }
                    });
                }, { rootMargin: '200px' }); // 200px 전에 미리 로드 시작
                lazyVideos.forEach(v => videoObserver.observe(v));
            }
        }
    }

    // (4) 유튜브
    const ytSection = document.getElementById('youtubeSection');
    if (ytSection.dataset.ssrRendered === currentLang) {
        // SSR이 이미 채움 — 재구축 스킵
        delete ytSection.dataset.ssrRendered;
    } else {
        ytSection.innerHTML = "";
        if (currentData.youtube && currentData.youtube[currentLang]) {
            let vId = getYouTubeId(currentData.youtube[currentLang]);
            if (isValidYoutubeId(vId)) {
                ytSection.innerHTML = `
                    <div class="video-container">
                            <iframe
                                src="https://www.youtube.com/embed/${vId}"
                                title="YouTube video player"
                                frameborder="0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                allowfullscreen>
                            </iframe>
                        </div>`;
            }
        }
    }

    // (5) 파일 리스트
    const fileArea = document.getElementById('fileListArea');

    if (fileArea) {
        fileArea.innerHTML = "";
        if (currentData.files && currentData.files.length > 0) {
            const t = translations[currentLang] || translations['ko'];
            const price = currentData.price || { type: 'free' };
            const priceType = price.type;
            const priceValue = price.value || 0;

            let priceBadgeHtml = '';
            let btnLabel = '';
            let btnClass = 'btn-down-sm btn-base btn-md btn-card btn-shiny';

            if (priceType === 'point') {
                priceBadgeHtml = '';
                btnLabel = (t.btnDownPoint || '⭐ {value} 포인트로 다운로드').replace('{value}', priceValue.toLocaleString());
            } else if (priceType === 'paid') {
                btnClass += ' is-paid';        // 핑크 톤 cascade (#ff64a6 / shadow #cd3479)
                const badgeIcon = `<img src="${cashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:18px;height:18px;vertical-align:middle;margin-right:2px;">`;
                priceBadgeHtml = `<span class="btn-gem-badge" style="position:absolute;top:-8px;right:-8px;background:linear-gradient(135deg,#a855f7,#6366f1);color:#fff;font-size:11px;font-weight:700;padding:3px 7px;border-radius:20px;box-shadow:0 2px 6px rgba(0,0,0,0.2);">${badgeIcon}${priceValue} Gem</span>`;
                // 우측 상단 priceBadge 에 이미 cash 아이콘이 있어서 버튼 라벨 안에는 텍스트만.
                btnLabel = (t.btnDownGem || '{value} Gem으로 다운로드').replace('{value}', priceValue.toLocaleString());
            } else {
                priceBadgeHtml = `<img src="${freeImg}" class="btn-free-badge" alt="free">`;
                btnLabel = t.btnRealDown || 'Download';
            }

            currentData.files.forEach((file, idx) => {
                const fileName = (file.name && file.name[currentLang]) ? file.name[currentLang] : `File ${idx + 1}`;
                const safeName = fileName.replace(/'/g, "");
                // 흑백 판정 — 언어별 키워드(ko 흑백 / en grayscale|bw / ja モノクロ) 모두 검사.
                // file.name 의 모든 lang 값을 합쳐 검사 → 현재 표시 언어와 무관하게 동일 결과.
                const allNames = file.name ? Object.values(file.name).filter(v => typeof v === 'string').join(' ') : fileName;
                const isMono = /흑백|grayscale|モノクロ|\bbw\b/i.test(allNames);
                const craftIcon = isMono ? monoIcon : colorIcon;

                // Firestore에서 온 값들은 attribute/텍스트로 들어가기 전 escape.
                // btnLabel/priceBadgeHtml는 빌드 정적 HTML이므로 그대로 사용.
                const safeFileName = escapeHtml(fileName);
                const safeUrl = escapeHtml(getFileUrl(file, currentLang));
                const safeDataName = escapeHtml(safeName);
                const safePriceType = escapeHtml(priceType);

                const div = document.createElement('div');
                div.className = 'file-group';
                div.innerHTML = `
                            <div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 12px; padding-left: 5px;">
                                <img src="${craftIcon}" style="width: 24px; height: 24px; object-fit: contain; margin-top: 2px;" alt="icon">
                                <span class="file-name" style="margin-bottom:0; font-size:1.05rem; color:#444; line-height:1.4; word-break: keep-all;">${safeFileName}</span>
                            </div>
                            <div style="position: relative; margin-top: 15px;">
                                <button class="${btnClass}"
                                    data-url="${safeUrl}"
                                    data-safename="${safeDataName}"
                                    data-idx="${idx}"
                                    data-price-type="${safePriceType}">
                                    <img src="${(priceType === 'point' || priceType === 'paid') ? downloadIcon : giftIcon}" style="width:20px; height:20px;" alt="download">
                                    <span style="position:relative; z-index:2; margin-top:2px;">${btnLabel}</span>
                                </button>
                                ${priceBadgeHtml}
                            </div>
                        `;
                fileArea.appendChild(div);
            });
        } else {
            fileArea.innerHTML = `<p>${t.errorNoFiles || '다운로드 파일이 없습니다.'}</p>`;
        }
    }
}

function renderRecommendations() {
    if (typeof contentDB === 'undefined') return;

    const list = document.getElementById('recommendList');
    const box = document.getElementById('recommendBox');
    if (!list || !box) return;

    // 현재 보고있는 아이템과 숨김 처리된 아이템 제외
    const keys = Object.keys(contentDB).filter(k => k !== currentData.id && contentDB[k].hide !== true);

    if (keys.length === 0) return;
    box.style.visibility = 'visible';

    // 배열 셔플 (Fisher-Yates)
    for (let i = keys.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [keys[i], keys[j]] = [keys[j], keys[i]];
    }

    // 3개만 추출
    const selectedKeys = keys.slice(0, 3);

    const lblSheets = (translations[currentLang] && translations[currentLang].lblSheets) || "장";
    let html = '';
    const tagColorMap = {
        '#페이퍼돌': 'paper-doll', '#스퀴시북': 'squishy-book', '#페이퍼토이': 'paper-toy',
        '#포토카드': 'photo-card', '#블라인드백': 'blind-bag', '#종이만들기': 'paper-craft',
    };

    selectedKeys.forEach(k => {
        const item = contentDB[k];
        const title = item.title[currentLang] || item.title['ko'];
        const tag = item.tag ? (item.tag[currentLang] || item.tag['ko']) : '';
        const imgSrc = getImgSrc(item.img);
        const sheetHtml = item.sheetCount
            ? `<span class="card-sheet" style="display:inline-block;">${escapeHtml(item.sheetCount)}${lblSheets}</span>`
            : '';
        const koTag = (item.tag && item.tag.ko) ? item.tag.ko.split(/\s+/)[0] : '';
        const filterAttr = tagColorMap[koTag] || '';

        // 추천 카드는 contentDB에서 오는 데이터라 모두 escape. k는 Firestore docId라 attribute에 박기 전 escape.
        const safeTitle = escapeHtml(title);
        const safeTag = escapeHtml(tag);
        const safeImg = escapeHtml(imgSrc);
        const safeKey = encodeURIComponent(k);

        html += `
                    <div class="card" onclick="location.href='view.html?id=${safeKey}'" data-card-filter="${filterAttr}">
                        <div class="card-thumb">
                            <img src="${safeImg}" loading="lazy" alt="${safeTitle}">
                        </div>
                        <div class="card-body">
                            <div style="margin-bottom:0;">
                                ${tag ? `<span class="card-tag">${safeTag}</span>` : ''}
                                ${sheetHtml}
                            </div>
                            <h3 class="card-title">${safeTitle}</h3>
                        </div>
                    </div>
                `;
    });
    list.innerHTML = html;
}

// 유튜브 ID 추출
function getYouTubeId(url) {
    if (!url) return null;
    url = url.trim();
    let videoId = null;
    try {
        const urlObj = new URL(url);
        videoId = urlObj.searchParams.get("v");
        if (!videoId && urlObj.hostname === 'youtu.be') videoId = urlObj.pathname.slice(1);
    } catch (e) { }
    if (!videoId) {
        const match = url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
        videoId = (match && match[2].length === 11) ? match[2] : null;
    }
    return videoId || null;
}

function scrollToDownload() {
    const target = document.getElementById('downloadSection');
    if (!target) return;

    // 스크롤 중 lazy 이미지 로드로 레이아웃이 밀리며 최종 위치가 어긋나는 문제 방지
    document.querySelectorAll('#dynamicContent img[loading="lazy"]').forEach(img => {
        img.loading = 'eager';
    });

    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // smooth 스크롤 완료 시점에 최종 위치 보정
    setTimeout(() => target.scrollIntoView({ behavior: 'auto', block: 'start' }), 700);
}
