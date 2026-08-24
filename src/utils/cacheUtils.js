/**
 * 보유 도안 로컬 캐시 유틸리티
 * - Firestore 조회 전 즉시 반영용 localStorage 캐시
 * - key: owned_{uid}
 */

const CACHE_PREFIX = 'owned_';

export function getOwnedCache(uid) {
    try {
        const raw = localStorage.getItem(CACHE_PREFIX + uid);
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

export function addOwnedCache(uid, contentId) {
    const cached = getOwnedCache(uid);
    const id = String(contentId);
    if (!cached.includes(id)) {
        cached.push(id);
        localStorage.setItem(CACHE_PREFIX + uid, JSON.stringify(cached));
    }
}

export function isOwnedCached(uid, contentId) {
    return getOwnedCache(uid).includes(String(contentId));
}
