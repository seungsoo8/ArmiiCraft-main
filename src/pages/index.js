import { initHeader, initCS, initBookmark, initFooter, applyTranslations } from '../main.js';
import { translations } from '../../data/locale.js';
import { contentDB, getImgSrc, loadContentDB } from '../core.js';
import { boardDB } from '../../data/boardData.js';
import { logAdEvent, logVisit } from '../../data/logData.js';
import { AdManager } from '../../managers/adManager.js';
import bestTagImg from '../assets/img-tag-best.webp';
import searchIconImg from '../assets/ic-search.webp';
import noticeMoreImg from '../assets/ic-notice-more.webp';
import checkIconImg from '../assets/ic-check.webp';
import coinIcon from '../assets/img_armii_coin.webp';
import cashIcon from '../assets/img_armii_cash.webp';

// === 1. 설정 및 변수 초기화 ===
let currentLang = 'ko';

//  탭 상태 관리 변수
let currentTab = 'Armii';  // 기본값: 아르미 공작소
let currentFilter = 'all'; // 기본값: 전체보기
let currentSearch = '';    // 검색어 상태 관리

// === 무한 스크롤 상태 관리 ===
let globalFilteredKeys = []; // 필터링된 전체 데이터 ID 목록
let currentRenderCount = 0;  // 현재 화면에 그려진 개수
const BATCH_SIZE = 12;       // 한 번에 불러올 개수 (PC 4열 기준 3줄)

// ── DOM 캐싱 (DOMContentLoaded에서 할당) ──
let $siteIntroBoxes, $i18nEls, $i18nPlaceholders;
let $navTabs, $navChips, $chipTexts;
let $cardList, $topSliderTrack, $topSliderWrapper;
let $sliderIndicators, $scrollSentinel, $loadingMsg;

// changeTab, filterCards는 이벤트 위임으로 호출됨 (window 등록 불필요)

// lang.js changeLanguage() → window.onLanguageChange 콜백 연결
window.onLanguageChange = function (lang) {
    changeLanguage(lang);
};

// === 2. 초기 실행 (통합됨) ===
// 필터바: 칩 클릭(필터 선택) + PC 마우스 드래그 가로 스크롤(관성 + 끝 러버밴드 바운스).
// 정적 HTML(.filter-buttons)에만 의존 → contentDB 로딩과 무관하게 즉시 바인딩.
function setupFilterBar() {
    const filterButtonsEl = document.querySelector('.filter-buttons');
    if (!filterButtonsEl) return;

    // 칩들을 안쪽 .filter-track 으로 감싼다. 러버밴드 바운스는 이 track 을 translateX 로 밀어
    // 표현하는데, 스크롤러(.filter-buttons, overflow-x:auto)가 track 을 클리핑하므로 바운스가
    // 필터바 안에 완전히 갇힌다 → 옆 검색창과 겹치거나 페이지가 흔들리지 않음.
    // (HTML/스냅샷은 그대로 두고 런타임에 감싸며, 재호출에도 안전)
    let track = filterButtonsEl.querySelector(':scope > .filter-track');
    if (!track) {
        track = document.createElement('div');
        track.className = 'filter-track';
        track.style.display = 'flex';
        track.style.alignItems = 'center';
        track.style.gap = '16px';                    // 기존 .filter-buttons gap 을 track 으로 이관
        track.style.willChange = 'transform';
        while (filterButtonsEl.firstChild) track.appendChild(filterButtonsEl.firstChild);
        filterButtonsEl.appendChild(track);
    }

    // 드래그 panning과 공존: 드래그가 임계치 넘었으면 click 은 무시 (필터 의도 아님)
    let _filterDragMoved = false;
    filterButtonsEl.addEventListener('click', (e) => {
        if (_filterDragMoved) {
            _filterDragMoved = false;            // 한 번 소비 후 리셋
            return;
        }
        const chip = e.target.closest('.nav-chip[data-filter]');
        if (chip) filterCards(chip.dataset.filter, chip);
    });

    // PC 마우스 + 모바일 터치 모두 동일한 가로 panning(관성+바운스)으로 처리.
    // 터치는 CSS touch-action:pan-y 로 세로 스크롤만 브라우저에 넘기고 가로 제스처는 여기서 받는다.
    // pointerdown 시점에 document 에 move/up 을 일회용으로 부착하는 방식이 자식 <button> quirk 에 견고.
    const THRESHOLD = 5;
    const FRICTION = 0.95;     // 1 에 가까울수록 더 오래 미끄러짐 (관성 글라이드)
    const MAX_V = 3.2;         // px/ms 속도 상한 — 너무 빠른 flick 도 과하지 않게
    const MIN_V = 0.04;        // 이보다 느리게 떼면 관성 없이 멈춤
    const EDGE_PULL = 0.5;     // 끝을 넘겨 당길 때 초기 추종 비율 (작을수록 빡빡)
    const MAX_OVER = 64;       // 고무줄 최대 늘어남(px) — 여기에 점근 수렴
    const RETURN_MS = 300;     // 고무줄 복귀 시간(ms) — ↑ 더 천천히 부드럽게
    const OVERSHOOT = 1.1;     // 복귀 끝에서 살짝 넘었다 들어오는 통통 강도 (0 이면 순수 ease-out, ↑ 더 통통)

    let rafId = null;
    let over = 0;              // 현재 고무줄 변위(px). +면 오른쪽 끝 초과, -면 왼쪽 끝 초과

    const stop = () => { if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; } };
    const setOver = (v) => { over = v; track.style.transform = v ? `translateX(${-v}px)` : ''; };
    // 고무줄 저항: 늘어날수록 빡빡해지며 MAX_OVER 로 점근 수렴
    const rubber = (excess) => MAX_OVER * (1 - Math.exp(-excess * EDGE_PULL / MAX_OVER));

    // over 를 0 으로 복귀시키되 끝에서 살짝 반대로 넘었다 들어온다 (ease-out-back, 은은한 통통)
    const easeOutBack = (t) => {
        const c1 = OVERSHOOT, c3 = OVERSHOOT + 1, p = t - 1;
        return 1 + c3 * p * p * p + c1 * p * p;
    };
    const springBack = () => {
        stop();
        const from = over;
        let start = null;
        const tick = (now) => {
            if (start === null) start = now;
            const t = Math.min(1, (now - start) / RETURN_MS);
            setOver(from * (1 - easeOutBack(t)));
            if (t < 1) rafId = requestAnimationFrame(tick);
            else { setOver(0); rafId = null; }
        };
        rafId = requestAnimationFrame(tick);
    };

    filterButtonsEl.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;  // 마우스는 좌클릭만 (터치/펜은 통과)

        stop();                                      // 진행 중인 관성/스프링 즉시 정지
        setOver(0);

        const startX = e.clientX;
        const startScroll = filterButtonsEl.scrollLeft;
        const maxScroll = filterButtonsEl.scrollWidth - filterButtonsEl.clientWidth;

        // 가로 overflow 가 없으면 스크롤할 게 없음 → 일찍 종료 (콘솔로 진단 단서 남김)
        if (maxScroll <= 0) {
            console.debug('[filter-drag] no horizontal overflow — content fits', {
                scrollWidth: filterButtonsEl.scrollWidth,
                clientWidth: filterButtonsEl.clientWidth,
            });
            return;
        }

        _filterDragMoved = false;
        filterButtonsEl.classList.add('is-dragging');

        // 관성용 속도 추적 (scrollLeft 기준 px/ms — 커서 방향과 반대 부호)
        let lastX = startX;
        let lastT = e.timeStamp;
        let velocity = 0;

        const onMove = (ev) => {
            const dx = ev.clientX - startX;
            if (!_filterDragMoved && Math.abs(dx) > THRESHOLD) _filterDragMoved = true;
            if (_filterDragMoved) {
                const target = startScroll - dx;
                if (target < 0) {                    // 왼쪽 끝 초과 → 고무줄 저항
                    filterButtonsEl.scrollLeft = 0;
                    setOver(-rubber(-target));
                } else if (target > maxScroll) {     // 오른쪽 끝 초과 → 고무줄 저항
                    filterButtonsEl.scrollLeft = maxScroll;
                    setOver(rubber(target - maxScroll));
                } else {
                    filterButtonsEl.scrollLeft = target;
                    if (over) setOver(0);
                }
                const dt = ev.timeStamp - lastT;
                if (dt > 0) velocity = -(ev.clientX - lastX) / dt;
                lastX = ev.clientX;
                lastT = ev.timeStamp;
            }
        };
        const onUp = () => {
            filterButtonsEl.classList.remove('is-dragging');
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);

            // 고무줄을 당긴 채 떼면 관성보다 스프링 복귀 우선
            if (over !== 0) { springBack(); return; }

            // flick 으로 충분히 빠르게 떼면 감속하며 미끄러지고, 끝에 닿으면 바운스
            if (_filterDragMoved && Math.abs(velocity) > MIN_V) {
                let v = Math.max(-MAX_V, Math.min(MAX_V, velocity)) * 16;  // px/frame (~60fps)
                const glide = () => {
                    const next = filterButtonsEl.scrollLeft + v;
                    if (next < 0 || next > maxScroll) {
                        // 끝에 부딪힘 → 남은 속도를 고무줄 변위로 전환 후 스프링 바운스
                        filterButtonsEl.scrollLeft = next < 0 ? 0 : maxScroll;
                        const o = Math.min(MAX_OVER, Math.abs(v) * 0.9);
                        setOver(next < 0 ? -o : o);
                        springBack();
                        return;
                    }
                    filterButtonsEl.scrollLeft = next;
                    v *= FRICTION;
                    rafId = Math.abs(v) > 0.3 ? requestAnimationFrame(glide) : null;
                };
                rafId = requestAnimationFrame(glide);
            }
        };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
    });
}

window.addEventListener('DOMContentLoaded', async () => {
    // ── DOM 캐싱 할당 ──
    $siteIntroBoxes = document.querySelectorAll('.site-intro-box');
    $i18nEls = document.querySelectorAll('[data-i18n]');
    $i18nPlaceholders = document.querySelectorAll('[data-i18n-placeholder]');
    $navTabs = document.querySelectorAll('.nav-tab');
    $navChips = document.querySelectorAll('.nav-chip');
    $chipTexts = document.querySelectorAll('.nav-chip .chip-text');
    $cardList = document.getElementById('cardList');
    $topSliderTrack = document.getElementById('topSliderTrack');
    $topSliderWrapper = document.getElementById('topSliderWrapper');
    $sliderIndicators = document.getElementById('sliderIndicators');
    $scrollSentinel = document.getElementById('scrollSentinel');
    $loadingMsg = document.getElementById('loadingMsg');

    // 언어 설정
    const savedLang = localStorage.getItem('userLang');
    const browserLang = navigator.language.slice(0, 2);
    currentLang = savedLang || (['ko', 'en', 'ja'].includes(browserLang) ? browserLang : 'ko');

    // 사이트 소개: 현재 언어만 표시
    $siteIntroBoxes.forEach(el => el.style.display = 'none');
    const introMap = { ko: 'siteIntroKo', en: 'siteIntroEn', ja: 'siteIntroJa' };
    const introEl = document.getElementById(introMap[currentLang] || 'siteIntroKo');
    if (introEl) introEl.style.display = 'block';

    // 헤더 먼저 렌더링 (contentDB 의존 X)
    document.getElementById('headerArea').innerHTML = initHeader({
        showBack: false,
        showLang: true
    });

    // 기타 기능 초기화
    initCS();
    initBookmark();

    // ── 필터바 상호작용은 정적 HTML(.filter-buttons)만 의존하므로 ──
    // contentDB(Firestore) 대기보다 먼저 바인딩한다. (await 뒤에 두면 로딩이
    // 느리거나 실패할 때 마우스 드래그 리스너가 영영 안 붙는 버그가 있었음)
    setupFilterBar();

    // 콘텐츠는 헤더 뒤에 로드 (Firestore 대기)
    await loadContentDB();

    // 공지사항 및 광고 로드 (★ 아래쪽에서 이사 옴)
    initHeaderNotices();
    checkNoticePopup();

    // 애드센스 광고 노출 로그
    if (typeof logAdEvent === 'function') {
        logAdEvent('view', 'index_top');
        logAdEvent('view', 'index_mid');
    }

    // 애드센스 및 자체 광고 초기화
    AdManager.initAdSlot('index_top', 'ad_index_top');
    AdManager.initAdSlot('index_mid', 'ad_index_mid');

    // 검색 기능 바인딩
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            currentSearch = e.target.value.trim().toLowerCase();
            renderCards(currentLang);
        });
    }

    // ★ 최초 1회: 전체 카드 DOM 생성 (이후 재생성 없음)
    initAllCards();

    // 화면 그리기
    changeLanguage(currentLang);
    initTopSlider(currentLang);
    initInfiniteScroll();
    initFooter();

    // Scroll to Top 기능 (모바일 전용: 네비게이션으로 이동)
    const scrollTopBtn = document.getElementById('scrollTopBtn');
    if (scrollTopBtn) {
        window.addEventListener('scroll', () => {
            const nav = document.querySelector('.nav-filter-container');
            const navPos = nav ? nav.offsetTop : 300;
            if (window.scrollY > navPos + 200) {
                scrollTopBtn.classList.add('visible');
            } else {
                scrollTopBtn.classList.remove('visible');
            }
        });

        scrollTopBtn.addEventListener('click', () => {
            const nav = document.querySelector('.nav-filter-container');
            const navPos = nav ? nav.offsetTop : 0;
            window.scrollTo({
                top: navPos - 10,
                behavior: 'smooth'
            });
        });
    }

    // Static Event Listeners (Ad tracking)
    const adIndexTop = document.getElementById('ad_index_top');
    if (adIndexTop) adIndexTop.addEventListener('click', () => logAdEvent('click', 'index_top'));

    const adIndexMid = document.getElementById('ad_index_mid');
    if (adIndexMid) adIndexMid.addEventListener('click', () => logAdEvent('click', 'index_mid'));

    // Game zone buttons
    const btnGZPc = document.getElementById('btnGameZonePc');
    const btnGZMb = document.getElementById('btnGameZoneMobile');
    if (btnGZPc) btnGZPc.addEventListener('click', () => { location.href = 'gamelist.html'; });
    if (btnGZMb) btnGZMb.addEventListener('click', () => { location.href = 'gamelist.html'; });

    // Tab delegation (nav-tab[data-tab])
    document.querySelector('.nav-level-1')?.addEventListener('click', (e) => {
        const tab = e.target.closest('.nav-tab[data-tab]');
        if (tab) changeTab(tab.dataset.tab, tab);
    });

    // 필터바(클릭+드래그) 바인딩은 setupFilterBar() 로 추출되어 await 앞에서 호출됨.

    // Dynamic Event Delegation (cards, notices)
    document.body.addEventListener('click', (e) => {
        const noticeRow = e.target.closest('.notice-row');
        if (noticeRow && noticeRow.dataset.href) {
            sessionStorage.setItem('indexScrollY', String(window.scrollY));
            location.href = noticeRow.dataset.href;
            return;
        }

        const cardBox = e.target.closest('.card');
        if (cardBox && cardBox.dataset.href) {
            sessionStorage.setItem('indexScrollY', String(window.scrollY));
            location.href = cardBox.dataset.href;
            return;
        }
    });

    // 뒤로가기 진입 시 저장된 스크롤 위치 복원 (첫 배치 렌더 후)
    restoreScrollIfBackNav();
});

function restoreScrollIfBackNav() {
    const savedY = sessionStorage.getItem('indexScrollY');
    if (!savedY) return;

    const navEntry = performance.getEntriesByType('navigation')[0];
    const isBackNav = navEntry && navEntry.type === 'back_forward';
    if (!isBackNav) {
        sessionStorage.removeItem('indexScrollY');
        return;
    }

    const targetY = parseInt(savedY, 10);
    // 첫 배치 렌더는 renderCards() 내 loadNextBatch()로 이미 완료된 상태.
    // layout 계산 후 다음 frame에 스크롤 복원.
    requestAnimationFrame(() => {
        window.scrollTo(0, targetY);
        sessionStorage.removeItem('indexScrollY');
    });
}

// === 3. 언어 변경 함수 ===
function changeLanguage(lang) {
    currentLang = lang;
    localStorage.setItem('userLang', lang);
    const langSelect = document.getElementById('languageSelect');
    if (langSelect) langSelect.value = lang;

    // (1) 정적 텍스트 번역
    if (typeof translations !== 'undefined' && translations[lang]) {
        $i18nEls.forEach(el => {
            const key = el.getAttribute('data-i18n');
            if (translations[lang][key]) {
                el.innerHTML = translations[lang][key];
            }
        });

        $i18nPlaceholders.forEach(el => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (translations[lang][key]) {
                el.placeholder = translations[lang][key];
            }
        });
    }

    // (1-b) 사이트 소개 언어 전환
    $siteIntroBoxes.forEach(el => el.style.display = 'none');
    const iMap = { ko: 'siteIntroKo', en: 'siteIntroEn', ja: 'siteIntroJa' };
    const iEl = document.getElementById(iMap[lang] || 'siteIntroKo');
    if (iEl) iEl.style.display = 'block';

    // (2) 탭 이름 번역 (현재 탭 이름 업데이트)
    updateTabLabels(lang);

    // (3) 카드 리스트 다시 그리기
    renderCards(lang);
    initHeaderNotices();

    // (4) 추천 상품 번역 (data-href에서 ID 추출)
    document.querySelectorAll('#featuredList .card').forEach(card => {
        const href = card.dataset.href || '';
        const match = href.match(/id=([^&]+)/);
        if (match) {
            const id = match[1];
            const item = contentDB[id];
            if (item) {
                const titleEl = card.querySelector('.card-title');
                const tagEl = card.querySelector('.card-tag');
                if (titleEl && item.title) {
                    titleEl.innerHTML = item.title[lang] || item.title.ko;
                }
                if (tagEl && item.tag) {
                    tagEl.innerHTML = item.tag[lang] || item.tag.ko;
                }
            }
        }
    });

    // (4-b) TOP 6 슬라이더 타이틀 갱신
    document.querySelectorAll('#topSliderTrack .compact-card').forEach(card => {
        const href = card.dataset.href || '';
        const match = href.match(/id=([^&]+)/);
        if (match) {
            const item = contentDB[match[1]];
            if (item) {
                const titleEl = card.querySelector('.compact-card-body span') || card.querySelector('.card-title-overlay span');
                if (titleEl) titleEl.textContent = item.title[lang] || item.title.ko;
            }
        }
    });

    // (5) 인피드 광고 카드 텍스트 갱신
    const btnGoText = (translations[lang] && translations[lang].btnGo) ? translations[lang].btnGo : "Go";
    document.querySelectorAll('.ad-card').forEach(adCard => {
        const btnEl = adCard.querySelector('.btn-download');
        if (btnEl) btnEl.innerHTML = `<span>${btnGoText}</span>`;
    });

    // (6) JSON-LD 스키마 언어 반영
    const ldNames = {
        ko: { site: '아르미 공작소', desc: '프린트해서 바로 만드는 페이퍼크래프트, 페이퍼돌, 포토카드 무료 도안', collection: '아르미 공작소 도안 모음', collectionDesc: '페이퍼크래프트, 페이퍼돌, 포토카드, 블라인드백 등 다양한 종이 도안 템플릿을 무료로 다운로드하세요.' },
        en: { site: 'Armii Craft', desc: 'Free printable paper craft, paper doll, and photo card templates', collection: 'Armii Craft Template Collection', collectionDesc: 'Download free paper craft, paper doll, photo card, and blind bag templates.' },
        ja: { site: 'アーミー工作所', desc: '印刷してすぐ作れるペーパークラフト、着せ替え、フォトカードの無料テンプレート', collection: 'アーミー工作所テンプレート集', collectionDesc: 'ペーパークラフト、着せ替え、フォトカード、ブラインドバッグなど様々なテンプレートを無料でダウンロード。' }
    };
    const ld = ldNames[lang] || ldNames.ko;
    const ldScript = document.querySelector('script[type="application/ld+json"]');
    if (ldScript) {
        try {
            const ldData = JSON.parse(ldScript.textContent);
            const graph = ldData['@graph'];
            if (graph) {
                const webSite = graph.find(n => n['@type'] === 'WebSite');
                if (webSite) { webSite.name = ld.site; webSite.description = ld.desc; }
                const collection = graph.find(n => n['@type'] === 'CollectionPage');
                if (collection) { collection.name = ld.collection; collection.description = ld.collectionDesc; }
            }
            ldScript.textContent = JSON.stringify(ldData);
        } catch (_) { /* JSON 파싱 실패 무시 */ }
    }

    // (7) document.title + meta description
    const titleMap = { ko: '아르미 공작소 - 세상의 모든 귀여운 도안 | Armii Craft', en: 'Armii Craft - All Cute Templates in One Place', ja: 'アーミー工作所 - 可愛いテンプレートが全部ここに | Armii Craft' };
    const descMap = { ko: '프린트해서 바로 만드는 페이퍼크래프트, 페이퍼돌, 포토카드 무료 도안! 아이부터 어른까지 즐기는 종이공작 템플릿을 지금 다운로드하세요.', en: 'Free printable paper craft, paper doll, and photo card templates! Download fun paper craft templates for all ages.', ja: '印刷してすぐ作れるペーパークラフト、着せ替え、フォトカードの無料テンプレート！今すぐダウンロード。' };
    document.title = titleMap[lang] || titleMap.ko;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', descMap[lang] || descMap.ko);
}

// 탭 이름 업데이트 헬퍼 함수
function updateTabLabels(lang) {
    $navTabs.forEach(btn => {
        const key = btn.getAttribute('data-i18n');
        if (translations[lang] && translations[lang][key]) {
            btn.innerHTML = translations[lang][key];
        }
    });

    $chipTexts.forEach(el => {
        const key = el.parentElement.getAttribute('data-i18n');
        if (translations[lang] && translations[lang][key]) {
            el.innerHTML = translations[lang][key];
        }
    });
}

// === 4. 탭 변경 함수 (대분류: 아르미 vs 치타부) ===
function changeTab(tabName, btn) {
    currentTab = tabName;      // 'Armii' 등으로 변경
    currentFilter = 'all';     // 탭 바꾸면 필터는 초기화

    // 탭 스타일 업데이트
    $navTabs.forEach(el => el.classList.remove('active'));
    if (btn) btn.classList.add('active');

    // 하위 필터 버튼 초기화 (전체 버튼 활성화)
    $navChips.forEach(el => el.classList.remove('active'));
    const allBtn = document.getElementById('filterAll');
    if (allBtn) allBtn.classList.add('active');

    renderCards(currentLang);
}

// === 5. 필터 변경 함수 (소분류: 페이퍼돌 vs 만들기) ===
function filterCards(filterKey, btnElement) {
    currentFilter = filterKey;

    // 버튼 스타일 활성화
    $navChips.forEach(btn => btn.classList.remove('active'));
    if (btnElement) {
        btnElement.classList.add('active');
        setTimeout(() => {
            btnElement.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }, 450);
    }

    // 카드 다시 그리기
    renderCards(currentLang);
}

// === 5-5. 일일 TOP 6 슬라이더 ===
let topSliderInterval;
let currentSlideIndex = 0;

function initTopSlider(lang) {
    if (typeof contentDB === 'undefined') return;

    const wrapper = $topSliderWrapper;
    const track = $topSliderTrack;

    if (!wrapper || !track) return;

    // 1. 제외할 ID 목록 (Game 데이터 등)
    const allKeys = Object.keys(contentDB);

    // 2. 간단한 일일 단위 시드(Seed) 생성기 (ex. '2026-01-01' -> 20260101)
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seed = parseInt(todayStr, 10);

    // 3. 시드를 활용한 유사 난수 생성 함수 (LCG 방식)
    let currentSeed = seed;
    function pseudoRandom() {
        currentSeed = (currentSeed * 9301 + 49297) % 233280;
        return currentSeed / 233280;
    }

    // 4. 배열 셔플 (Fisher-Yates) by pseudoRandom
    let shuffled = [...allKeys];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(pseudoRandom() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // 5. 앞의 6개 추출
    const top6Ids = shuffled.slice(0, 6);
    if (top6Ids.length === 0) return;

    // 6. UI 그리기
    renderTopSlider(top6Ids, lang);
    wrapper.style.visibility = 'visible';

    // 7. 자동 슬라이드 로직
    startTopSliderAutoPlay();

    // 반응형 리사이즈 대응
    window.addEventListener('resize', () => {
        currentSlideIndex = 0;
        renderIndicators(6);
        updateSliderPosition();
    });
}

function renderTopSlider(ids, lang) {
    const track = $topSliderTrack;
    track.innerHTML = ''; // 초기화

    const renderItem = (id) => {
        const item = contentDB[id];
        if (!item) return '';

        const imgSrc = getImgSrc(item.img);
        const title = (item.title && item.title[lang]) ? item.title[lang] : "";
        const isNew = item.isNew ? '<div class="new-badge">NEW</div>' : '';

        return `
        <div class="top-slider-item">
            <div class="card compact-card" data-href="view.html?id=${id}">
                <img src="${bestTagImg}" class="best-tag" alt="BEST">
                <div class="card-thumb">
                    <img src="${imgSrc}" alt="${title}" loading="lazy">
                </div>
                <div class="compact-card-body">
                    <span>${title}</span>
                </div>
            </div>
        </div>`;
    };

    // 1. 원본 아이템 렌더링
    ids.forEach(id => {
        track.insertAdjacentHTML('beforeend', renderItem(id));
    });

    // 2. 무한 루프를 위해 앞에 3개 복제해서 뒤에 붙임 (데스크톱 3개 노출 대응)
    const clones = ids.slice(0, 3);
    clones.forEach(id => {
        const cloneHtml = renderItem(id);
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = cloneHtml;
        const cloneNode = tempDiv.firstElementChild;
        cloneNode.classList.add('clone');
        track.appendChild(cloneNode);
    });

    // 이벤트 위임 처리 (클릭 시 이동)
    track.onclick = (e) => {
        const card = e.target.closest('.card');
        if (card && card.dataset.href) {
            location.href = card.dataset.href;
        }
    };
    renderIndicators(ids.length);
}

function renderIndicators(totalItems) {
    const container = $sliderIndicators;
    if (!container) return;
    container.innerHTML = ""; // 초기화

    const dotCount = 6;
    for (let i = 0; i < dotCount; i++) {
        const dot = document.createElement('button');
        dot.className = 'slider-dot' + (i === 0 ? ' active' : '');
        dot.addEventListener('click', () => {
            currentSlideIndex = i;
            updateSliderPosition();
            startTopSliderAutoPlay();
        });
        container.appendChild(dot);
    }
}

function updateIndicators() {
    const dots = document.querySelectorAll('.slider-dot');
    // 항상 6개 원본 아이템 기준
    const realMaxIndex = 6;

    // 루프 중 인덱스가 원본 범위를 벗어나면 첫 번째 점 강조
    const activeIndex = currentSlideIndex % realMaxIndex;

    dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === activeIndex);
    });
}

function updateSliderPosition(animate = true) {
    const track = $topSliderTrack;
    if (!track) return;

    const isMobile = window.innerWidth <= 768;
    const realMaxIndex = 6; // 원본 아이템 개수

    if (!animate) {
        track.style.transition = 'none';
    } else {
        track.style.transition = 'transform 0.5s ease-in-out';
    }

    const offsetWidth = isMobile ? 100 : 33.3333;
    track.style.transform = `translateX(-${currentSlideIndex * offsetWidth}%)`;

    updateIndicators();

    // 6번(마지막 아이템 다음)에 도달하면 애니메이션 종료 후 0번으로 점프
    if (currentSlideIndex >= realMaxIndex) {
        setTimeout(() => {
            currentSlideIndex = 0;
            updateSliderPosition(false);
        }, 500); // 트랜지션 시간 대기
    }
}

function startTopSliderAutoPlay() {
    if (topSliderInterval) clearInterval(topSliderInterval);
    topSliderInterval = setInterval(() => {
        currentSlideIndex++;
        updateSliderPosition();
    }, 3000); // 3초마다 슬라이드
}

// 탭 비활성화 시 슬라이더 정지, 복귀 시 재시작
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        if (topSliderInterval) { clearInterval(topSliderInterval); topSliderInterval = null; }
    } else {
        startTopSliderAutoPlay();
    }
});

// === 6. 카드 DOM 캐싱 (최초 1회 생성) ===
let cardDOMNodes = {};

function initAllCards() {
    const list = $cardList;
    if (typeof contentDB === 'undefined' || !list) return;

    list.innerHTML = "";
    cardDOMNodes = {};

    const bookmarks = (typeof globalBookmarks !== 'undefined') ? globalBookmarks : [];

    Object.keys(contentDB).forEach(id => {
        const item = contentDB[id];
        const newBadge = item.isNew ? `<div class="new-badge">NEW</div>` : '';
        const isBookmarked = bookmarks.includes(id);
        const isPoint = item.price && item.price.type === 'point';
        const isPaid = item.price && item.price.type === 'paid';

        const wrapper = document.createElement('div');
        wrapper.className = isPaid ? "card is-paid" : "card";
        wrapper.dataset.id = id;
        wrapper.dataset.href = `view.html?id=${id}`;
        wrapper.style.display = 'none';  // 초기엔 숨김
        wrapper.style.order = '9999';     // 초기엔 맨 뒤
        wrapper.style.cursor = 'pointer';

        wrapper.innerHTML = `
        ${newBadge}
        <div class="card-thumb skeleton-box">
            <img src="${getImgSrc(item.img)}" alt="thumbnail" class="lazy-img" loading="lazy"
                onload="onImgLoaded(this)">
            <div class="bookmark-badge" style="display:${isBookmarked ? 'flex' : 'none'};">⭐</div>
            ${isPoint ? `<div class="point-coin-badge-wrap"><img src="${coinIcon}" class="point-coin-badge" alt="point"></div>` : ''}
            ${isPaid ? `<div class="point-coin-badge-wrap"><img src="${cashIcon}" class="point-coin-badge" alt="paid"></div>` : ''}
        </div>
        <div class="card-body">
            <div>
                <div style="margin-bottom: 0;">
                    <span class="card-tag"></span>
                    <span class="card-sheet"></span>
                </div>
                <h3 class="card-title"></h3>
            </div>
            <button class="btn-download btn-base btn-md btn-card btn-shiny"></button>
        </div>`;

        list.appendChild(wrapper);
        cardDOMNodes[id] = wrapper;
    });
}

// 텍스트/즐겨찾기 상태만 업데이트 (img 건드리지 않음)
function updateCardUI(lang) {
    const bookmarks = (typeof globalBookmarks !== 'undefined') ? globalBookmarks : [];
    const btnText = (translations[lang] && translations[lang].btnDownload) ? translations[lang].btnDownload : "Download";
    const btnGoText = (translations[lang] && translations[lang].btnGo) ? translations[lang].btnGo : "Go";

    Object.keys(cardDOMNodes).forEach(id => {
        const card = cardDOMNodes[id];
        const item = contentDB[id];
        if (!item) return;

        const title = (item.title && item.title[lang]) ? item.title[lang] : (item.title.ko || "No Title");
        const itemTag = (item.tag && item.tag[lang]) ? item.tag[lang] : "";

        const titleEl = card.querySelector('.card-title');
        if (titleEl) titleEl.innerHTML = title;

        const tagEl = card.querySelector('.card-tag');
        if (tagEl) tagEl.textContent = itemTag;

        // tag 기반 border 색상 매핑
        const koTag = (item.tag && item.tag.ko) ? item.tag.ko.split(/\s+/)[0] : '';
        const tagColorMap = {
            '#페이퍼돌': 'paper-doll',
            '#스퀴시북': 'squishy-book',
            '#페이퍼토이': 'paper-toy',
            '#포토카드': 'photo-card',
            '#블라인드백': 'blind-bag',
            '#종이만들기': 'paper-craft',
        };
        card.dataset.cardFilter = tagColorMap[koTag] || '';

        const sheetEl = card.querySelector('.card-sheet');
        if (sheetEl) {
            if (item.sheetCount) {
                const lblSheets = translations[lang].lblSheets || "장";
                sheetEl.textContent = `${item.sheetCount}${lblSheets}`;
                sheetEl.style.display = 'inline-block';
            } else {
                sheetEl.style.display = 'none';
            }
        }

        const btnEl = card.querySelector('.btn-download');
        if (btnEl) {
            if (card.classList.contains('ad-card')) {
                btnEl.innerHTML = `<span>${btnGoText}</span>`;
            } else {
                btnEl.innerHTML = `
                    <img src="${searchIconImg}" width="22" height="22" alt="search" style="filter: brightness(0) invert(1);">
                    <span>${btnText}</span>
                `;
            }
        }

        const badge = card.querySelector('.bookmark-badge');
        if (badge) badge.style.display = bookmarks.includes(id) ? 'flex' : 'none';
    });

    // (추가) 광고 카드들의 텍스트도 업데이트
    document.querySelectorAll('.ad-card').forEach(adCard => {
        const btnEl = adCard.querySelector('.btn-download');
        if (btnEl) {
            btnEl.innerHTML = `<span>${btnGoText}</span>`;
        }
    });
}

function renderCards(lang) {
    const list = $cardList;
    if (typeof contentDB === 'undefined') return;

    // 1. 모든 카드 숨기고 order 초기화 (img 재요청 없음)
    Object.values(cardDOMNodes).forEach(card => {
        card.style.display = 'none';
        card.style.order = '9999';
    });

    // 2. 텍스트/즐겨찾기 상태 업데이트
    updateCardUI(lang);

    currentRenderCount = 0;
    globalFilteredKeys = [];

    if (typeof contentDB === 'undefined') return;

    // 2. 필터 매핑
    const filterMap = {
        'navPaperDoll': { ko: '#페이퍼돌', en: '#PaperDoll', ja: '#着せ替え' },
        'navSquishy': { ko: '#스퀴시북', en: '#SquishyBook', ja: '#スクイーズブック' },
        'navPaperToy': { ko: '#페이퍼토이', en: '#PaperToy', ja: '#ペーパートイ' },
        'navPhotoCard': { ko: '#포토카드', en: '#PhotoCard', ja: '#フォトカード' },
        'navBlindBag': { ko: '#블라인드백', en: '#BlindBag', ja: '#ブラインドバッグ' },
        'navMaking': { ko: '#종이만들기', en: '#PaperCrafts', ja: '#ペーパークラフト' }
    };

    // 3. 전체 키 가져오기
    let keys = Object.keys(contentDB);

    // 4. 필터링 로직
    globalFilteredKeys = keys.filter(id => {
        let item = contentDB[id];

        // 대분류 체크
        let itemTab = item.tagTop || "Armii";
        if (itemTab !== currentTab) return false;

        // 소분류 체크
        if (currentFilter === 'point') {
            if (!item.price || item.price.type !== 'point') return false;
        } else if (currentFilter === 'paid') {
            if (!item.price || item.price.type !== 'paid') return false;
        } else if (currentFilter !== 'all') {
            let itemTag = (item.tag && item.tag[lang]) ? item.tag[lang] : "";
            let keyword = filterMap[currentFilter] ? filterMap[currentFilter][lang] : null;

            if (keyword && itemTag) {
                let tags = itemTag.split(/\s+/);
                if (!tags.includes(keyword)) return false;
            } else {
                return false;
            }
        }

        // 검색어 체크 (다국어 타이틀 대상)
        if (currentSearch) {
            let itemTitle = (item.title && item.title[lang]) ? item.title[lang].toLowerCase() : "";
            // 제목에서 html 태그(<br>) 제거하고 순수 텍스트만 비교
            let cleanTitle = itemTitle.replace(/<[^>]*>?/gm, '');
            if (!cleanTitle.includes(currentSearch)) {
                return false;
            }
        }

        return true;
    });

    // 5. 정렬 (신상 우선)
    globalFilteredKeys.sort((a, b) => {
        const itemA = contentDB[a];
        const itemB = contentDB[b];
        if (itemA.isNew && itemB.isNew) return 0;
        if (itemA.isNew) return -1;
        if (itemB.isNew) return 1;
        return 0;
    });

    // 기존 "결과 없음" 메시지 제거
    const prevEmpty = document.getElementById('emptyDataMsg');
    if (prevEmpty) prevEmpty.remove();

    // 6. 결과 없음 처리
    if (globalFilteredKeys.length === 0) {
        let msg = (translations[lang] && translations[lang].msgNoData)
            ? translations[lang].msgNoData
            : "아직 등록된 보물이 없어요! 😅";
        const emptyDiv = document.createElement('div');
        emptyDiv.id = 'emptyDataMsg';
        emptyDiv.style.cssText = "grid-column: 1/-1; text-align:center; padding:50px; color:#aaa;";
        emptyDiv.innerHTML = msg;
        list.appendChild(emptyDiv);
        return;
    }

    // 7. ★ 첫 번째 배치 로드 (처음 12개 그리기)
    loadNextBatch();
}

function checkNoticePopup() {
    if (typeof boardDB === 'undefined') return;

    // 1. isPopup: true 인 것 중 가장 최신 것 1개만 찾기
    const notice = boardDB.find(item => item.isPopup === true);

    // 2. 오늘 하루 안 보기 체크 확인 (쿠키나 로컬스토리지)
    const hideDate = localStorage.getItem("hideNoticeDate");
    const today = new Date().toISOString().slice(0, 10); // 2026-01-21 형식

    if (notice && hideDate !== today) {
        showNoticeModal(notice);
    }
}

function showNoticeModal(notice) {
    const title = notice.title[currentLang] || notice.title['ko'];
    const content = notice.content[currentLang] || notice.content['ko'];
    const t = translations[currentLang] || translations['ko'];

    const btnHide = t.popupHideToday || "오늘 하루 안 보기";
    const btnClose = t.popupClose || "닫기";
    const linkView = t.popupViewAll || "전체 공지 보러가기 >";

    const modal = document.createElement('div');
    modal.id = "noticePopup";
    modal.className = "notice-popup-overlay";

    modal.innerHTML = `
        <div class="notice-popup-content">
            <h3 class="notice-popup-title">📢 ${title}</h3>
            <div class="notice-popup-body">
                <div class="notice-popup-text">
                    ${content}
                </div>
                <div class="notice-popup-link">
                    <a href="board.html">${linkView}</a>
                </div>
            </div>
            <div class="notice-popup-footer">
                <div class="btn-popup-hide-label" id="btnNoticeHide">
                    <span class="notice-popup-check" id="checkIcon"></span>
                    <span>${btnHide}</span>
                </div>
                <button id="btnNoticeClose" class="btn-popup-close">${btnClose}</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    let hideChecked = false;
    document.getElementById('btnNoticeHide').addEventListener('click', () => {
        hideChecked = !hideChecked;
        const icon = document.getElementById('checkIcon');
        icon.classList.toggle('checked', hideChecked);
        icon.style.backgroundImage = hideChecked ? `url('${checkIconImg}')` : 'none';
    });

    document.getElementById('btnNoticeClose').addEventListener('click', () => {
        closeNotice(hideChecked);
    });
}

function initHeaderNotices() {
    if (typeof boardDB === 'undefined') return;
    const container = document.getElementById('headerNotices');
    container.innerHTML = "";

    const noticeItem = boardDB.find(item => item.isTitle === true && item.type === 'notice');
    const eventItem = boardDB.find(item => item.isTitle === true && item.type === 'event');

    const t = translations[currentLang] || translations['ko'];

    const createRow = (item) => {
        const title = (item.title && item.title[currentLang]) ? item.title[currentLang] : (item.title.ko || "");
        let badgeClass = (item.type === 'notice') ? 'badge-notice' : 'badge-event';
        let rowClass = (item.type === 'notice') ? 'row-notice' : 'row-event';
        let badgeText = (item.type === 'notice') ? t.badgeNotice : t.badgeEvent;

        return `
        <div class="notice-row ${rowClass}" data-href="board.html?id=${item.id}">
            <span class="notice-badge ${badgeClass}">${badgeText}</span>
            <span class="notice-title">${title}</span>
            <img src="${noticeMoreImg}" class="notice-arrow-img" alt="more">
        </div>
        `;
    };

    if (noticeItem) container.innerHTML += createRow(noticeItem);
    if (eventItem) container.innerHTML += createRow(eventItem);
}



function closeNotice(hideToday) {
    if (hideToday) {
        const today = new Date().toISOString().slice(0, 10);
        localStorage.setItem("hideNoticeDate", today);
    }
    const m = document.getElementById('noticePopup');
    if (m) m.remove();
}

// === 7. 무한 스크롤 배치 로드 (show/hide + order만 조작, img 재요청 없음) ===
function loadNextBatch() {
    if (currentRenderCount >= globalFilteredKeys.length) return;

    const nextLimit = Math.min(currentRenderCount + BATCH_SIZE, globalFilteredKeys.length);
    const keysToRender = globalFilteredKeys.slice(currentRenderCount, nextLimit);
    const list = $cardList;

    // 배치 시작 전에 인피드 광고 삽입 (배치마다 1회)
    if (list) {
        const adId = `ad_infeed_${currentRenderCount}`;
        if (!document.getElementById(adId)) {
            // 배치 내 2, 4, 6번째 중 랜덤 위치 선택 (order: 0, 2, 4 해야 바로 뒤에 붙음)
            const randomOffset = [0, 2, 4][Math.floor(Math.random() * 3)];
            const insertOrder = currentRenderCount + randomOffset;

            const adWrapper = document.createElement('div');
            adWrapper.id = adId;
            adWrapper.className = 'card ad-card';
            adWrapper.innerHTML = `
                <div class="card-thumb skeleton-box"></div>
                <div class="card-body">
                    <div style="width:100%;">
                        <div style="margin-bottom: 0;">
                            <span class="card-tag" style="background:#eee; color:#eee; width:60px; height:20px; display:inline-block; border-radius:12px;"></span>
                        </div>
                        <h3 class="card-title" style="background:#eee; height:24px; border-radius:4px; width:80%;"></h3>
                    </div>
                    <button class="btn-download btn-base btn-md" style="background:#eee; height:40px; border:none; box-shadow:none;"></button>
                </div>
            `;
            adWrapper.style.order = String(insertOrder);
            list.appendChild(adWrapper);

            const t = translations[currentLang] || translations['ko'];
            const btnTxt = (t && t.btnGo) ? t.btnGo : "바로가기";
            AdManager.initAdSlot('index_content', adId, 'card', btnTxt);
        }
    }

    keysToRender.forEach((id, i) => {
        const card = cardDOMNodes[id];
        if (card) {
            card.style.display = 'flex';
            card.style.order = String(currentRenderCount + i);
        }
    });

    currentRenderCount = nextLimit;

    if (currentRenderCount >= globalFilteredKeys.length) {
        $loadingMsg.style.display = 'none';
    }
}

// === 8. 무한 스크롤 센서 ===
function initInfiniteScroll() {
    const sentinel = $scrollSentinel;
    const loadingMsg = $loadingMsg;

    // IntersectionObserver: 요소가 화면에 보이는지 감시하는 브라우저 기능
    const observer = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
            // 바닥에 닿았고, 아직 보여줄 데이터가 남았다면?
            if (currentRenderCount < globalFilteredKeys.length) {
                loadingMsg.style.display = 'block'; // 로딩 표시 켜기

                // 0.3초 딜레이
                setTimeout(() => {
                    loadNextBatch();
                    // 다 불러왔으면 로딩 표시 끄기
                    if (currentRenderCount >= globalFilteredKeys.length) {
                        loadingMsg.style.display = 'none';
                    }
                }, 300);
            }
        }
    }, { threshold: 0.1 }); // 10%만 보여도 감지

    observer.observe(sentinel);
}

//  뒤로가기로 돌아왔을 때 즐겨찾기 상태 갱신하기
window.addEventListener('pageshow', function (event) {
    const isBackNavigation = event.persisted ||
        (window.performance && window.performance.navigation.type === 2);

    if (isBackNavigation) {
        // 로그인 상태 체크 (firebase가 로드된 상태라면)
        if (typeof window.firebase !== 'undefined' && window.firebase.auth()) {
            const user = window.firebase.auth().currentUser;
            if (user) {
                window.syncBookmarksWithDB(user);
            } else {
                window.loadLocalBookmarks();
            }
        }
    }
});
