/**
 * 다운로드 URL 빌더 및 관련 상수
 */

export const ASSET_DOMAIN = "https://assets.armiicraft.com/";
export const WORKER_URL = "https://armii-proxy.master-asset01.workers.dev/";

/**
 * 에셋 경로를 Base64로 인코딩하여 Worker URL 생성
 * @param {string} rawUrl - 원본 에셋 URL 또는 상대 경로
 * @param {string} safeName - 다운로드 파일명
 * @returns {string} Worker를 통한 다운로드 URL
 */
export function buildDownloadUrl(rawUrl, safeName) {
    const path = rawUrl.startsWith(ASSET_DOMAIN) ? rawUrl.replace(ASSET_DOMAIN, '') : rawUrl;
    const q = btoa(unescape(encodeURIComponent(path)));
    return `${WORKER_URL}?q=${q}&n=${encodeURIComponent(safeName)}`;
}
