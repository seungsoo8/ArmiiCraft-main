// HTML escape — innerHTML로 출력하기 전에 외부에서 들어온 문자열을 통과시킬 것.
// Firestore 콘텐츠처럼 어드민/사용자 입력이 흘러들어오는 경로에 모두 적용.
// locale.js처럼 빌드에 포함된 신뢰 가능한 정적 문자열에는 적용할 필요 없음.
export function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// escape 후 줄바꿈만 <br>로 보존. 그 외 모든 태그는 escape됨.
// Firestore desc 등 '\n'으로 줄바꿈 표현된 문자열에 사용.
export function sanitizeRichText(str) {
    return escapeHtml(str).replace(/\n/g, '<br>');
}

// YouTube video ID 검증 — 11자 영숫자/하이픈/언더스코어만 허용.
// iframe src 주입 전 호출.
export function isValidYoutubeId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}
