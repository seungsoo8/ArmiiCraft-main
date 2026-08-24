export const DEBUG = false;

import { getLang } from './utils/lang.js';
import { db, getUserRef } from './firebase/config.js';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { AdManager } from '../managers/adManager.js';

// contentDB: 빈 객체로 초기화하고 loadContentDB() 호출 시 내용물 채워짐
// - 기존 export 형태(const) 유지해서 import 코드 변경 최소화
// - 참조는 동일하게 유지하면서 내부만 갱신됨
export const contentDB = {};

const CONTENT_CACHE_KEY = 'contentDB_cache_v1';

/**
 * localStorage에서 캐시 읽기
 */
function getCachedContent() {
    try {
        const raw = localStorage.getItem(CONTENT_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !parsed.items) return null;
        return parsed; // { version, items }
    } catch (e) {
        return null;
    }
}

/**
 * localStorage에 캐시 저장
 */
function setCachedContent(version, items) {
    try {
        localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify({ version, items }));
    } catch (e) {
        // QuotaExceededError 등 — 실패해도 치명적 아님
        if (DEBUG) console.warn('[core] 콘텐츠 캐시 저장 실패:', e);
    }
}

/**
 * contentDB 객체 내용 교체 (참조는 유지)
 */
function replaceContentDB(items) {
    Object.keys(contentDB).forEach(k => delete contentDB[k]);
    Object.assign(contentDB, items);
}

/**
 * 전체 content_items 조회 후 캐시 + contentDB 갱신
 */
async function fetchAndCacheAll(remoteVersion) {
    const snapshot = await getDocs(collection(db, 'content_items'));
    const items = {};
    snapshot.forEach(docSnap => {
        const data = docSnap.data();
        const { createdAt, updatedAt, ...clean } = data;
        items[docSnap.id] = clean;
    });
    setCachedContent(remoteVersion, items);
    replaceContentDB(items);
    return items;
}

/**
 * 백그라운드로 버전 체크 & 필요 시 갱신
 * - 캐시 사용하여 즉시 렌더링한 이후 호출
 * - 변경 감지 시 contentDBUpdated 이벤트 발행
 */
async function revalidateInBackground(cachedVersion) {
    try {
        const metaSnap = await getDoc(doc(db, 'content_meta', 'snapshot'));
        const remoteVersion = metaSnap.exists() ? (metaSnap.data().version || 0) : 0;
        if (cachedVersion === remoteVersion) return; // 최신 상태

        if (DEBUG) console.log('[core] 버전 변경 감지, 백그라운드 갱신:', cachedVersion, '→', remoteVersion);
        await fetchAndCacheAll(remoteVersion);

        // 페이지에서 재렌더링 트리거 가능하도록 이벤트 발행
        window.dispatchEvent(new CustomEvent('contentDBUpdated'));
    } catch (e) {
        if (DEBUG) console.warn('[core] 백그라운드 revalidate 실패:', e);
    }
}

/**
 * 단일 콘텐츠 doc 우선 fetch (LCP 블로킹 회피용)
 *
 * 우선순위:
 *   1) SSR 인라인 데이터 (window.__INITIAL_VIEW__) — 옵션 D
 *   2) 이미 contentDB에 채워진 항목
 *   3) localStorage 캐시 (전체 set이 있으면 그대로 채움 + 백그라운드 검증)
 *   4) Firestore 단일 doc fetch
 *
 * 추천 도안용 전체 컬렉션은 호출자가 별도로 loadContentDB()를 백그라운드 호출.
 */
export async function loadSingleContent(id) {
    if (!id) return null;

    // 0. SSR 인라인 데이터 (옵션 D) — 추가 fetch 0회로 즉시 반환
    if (typeof window !== 'undefined' && window.__INITIAL_VIEW__ && window.__INITIAL_VIEW__.id === id) {
        const data = window.__INITIAL_VIEW__;
        contentDB[id] = data;
        return data;
    }

    // 1. 이미 contentDB에 있으면 즉시 반환
    if (contentDB[id]) return contentDB[id];

    // 2. localStorage 캐시 → contentDB 채움 + 백그라운드 검증
    const cached = getCachedContent();
    if (cached && cached.items && cached.items[id]) {
        replaceContentDB(cached.items);
        revalidateInBackground(cached.version);
        return contentDB[id];
    }

    // 3. Firestore 단일 doc fetch
    try {
        const snap = await getDoc(doc(db, 'content_items', id));
        if (snap.exists()) {
            const data = snap.data();
            const { createdAt, updatedAt, ...clean } = data;
            contentDB[id] = clean;
            return clean;
        }
    } catch (e) {
        if (DEBUG) console.warn('[core] loadSingleContent 실패:', e);
    }
    return null;
}

/**
 * Firestore에서 콘텐츠 로드 (Stale-While-Revalidate)
 *
 * - 캐시 있으면 즉시 사용 후 백그라운드 버전 체크 (블로킹 0ms)
 * - 캐시 없으면 content_items 전체 조회 (초기 방문자)
 */
export async function loadContentDB() {
    const cached = getCachedContent();

    // 1. 캐시 있음 → 즉시 사용 + 백그라운드 검증
    if (cached) {
        if (DEBUG) console.log('[core] 캐시 즉시 사용, 백그라운드 검증 시작');
        replaceContentDB(cached.items);
        // 비동기, await 하지 않음 → 즉시 리턴
        revalidateInBackground(cached.version);
        return;
    }

    // 2. 캐시 없음 → Firestore에서 전체 로드 (최초 방문자)
    try {
        if (DEBUG) console.log('[core] 캐시 없음, Firestore에서 전체 로드');
        const metaSnap = await getDoc(doc(db, 'content_meta', 'snapshot'));
        const remoteVersion = metaSnap.exists() ? (metaSnap.data().version || 0) : 0;
        await fetchAndCacheAll(remoteVersion);
    } catch (e) {
        console.error('[core] contentDB 로드 실패:', e);
    }
}

export const USE_ADSENSE = {
    GLOBAL: true, // 전체 광고 끄기/켜기 (false면 모든 애드센스 즉시 중지)
    SLOTS: {
        index_top: true,
        index_mid: true,
        index_content: true,
        view_bottom: true,
        download_top: true,
        download_bot: true,
        side_left: true,
        side_right: true
    }
};
export const ASSET_DOMAIN = "https://assets.armiicraft.com/";

// 상대 경로를 절대 경로로 변환 (이미 절대 경로인 경우 그대로 반환)
export function getFullAssetUrl(path) {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return ASSET_DOMAIN + (path.startsWith('/') ? path.slice(1) : path);
}

export function getImgSrc(imgData) {
    const lang = window.currentLang || getLang() || 'ko';

    if (typeof imgData === 'string') {
        return getFullAssetUrl(imgData);
    }

    if (imgData) {
        let path = '';
        if (imgData[lang]) path = imgData[lang];
        else if (imgData['ko']) path = imgData['ko'];
        else path = Object.values(imgData)[0] || '';

        return getFullAssetUrl(path);
    }
    return '';
}

export function initSideBanners() {
    const style = document.createElement('style');
    style.innerHTML = `
        .side-banner {
            position: fixed; top: 180px; width: 160px; height: 600px;
            z-index: 20; cursor: pointer; transition: transform 0.3s;
            border-radius: 10px; border: 1px solid #f6f6f1; box-sizing: border-box; overflow: hidden;
        }
        .side-banner:hover { transform: translateY(-5px); }
        .banner-left { right: 50%; margin-right: 620px; } 
        .banner-right { left: 50%; margin-left: 620px; }
        @media (max-width: 1600px) {
            .side-banner { display: none !important; }
        }
    `;
    document.head.appendChild(style);

    const html = `
        <div id="ad_side_left" class="side-banner banner-left"></div>
        <div id="ad_side_right" class="side-banner banner-right"></div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);

    if (typeof AdManager !== 'undefined') {
        AdManager.initAdSlot('side_left', 'ad_side_left');
        AdManager.initAdSlot('side_right', 'ad_side_right');
    }
}

export function initCore() {
    // 템플릿 리터럴에서 호출되므로 window 유지 필수
    window.getImgSrc = getImgSrc;
    window.getFullAssetUrl = getFullAssetUrl;
    initSideBanners();

    // Service Worker
    // 주의: 쿼리스트링 cache-busting 금지 — 매번 새 SW URL로 인식되어 install/activate 사이클이 반복되고
    // 페이지가 bfcache에서 퇴출됨. 브라우저가 파일 내용 변경을 자동 감지하므로 불필요.
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/service-worker.js')
                .then(() => { if (DEBUG) console.log('SW Registered'); })
                .catch(e => console.error(e));
        });
    }

    // Favicon
    (function setFavicon() {
        if (document.querySelector("link[rel*='icon']")) return;
        const isGamePage = window.location.href.includes('game');
        const link = document.createElement('link');
        link.type = 'image/svg+xml';
        link.rel = 'icon';
        if (isGamePage) {
            link.href = "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🎮</text></svg>";
        } else {
            link.href = "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🎀</text></svg>";
        }
        document.getElementsByTagName('head')[0].appendChild(link);
    })();
}
