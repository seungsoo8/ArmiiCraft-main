export function getLang() {
    return localStorage.getItem('userLang') || 'ko';
}

export function getText(key) {
    const lang = getLang();
    // Assuming translations is still a global variable loaded via script tag for now
    if (typeof window.translations !== 'undefined' && window.translations[lang] && window.translations[lang][key]) {
        return window.translations[lang][key];
    }
    return "";
}

export function applyTranslations(lang) {
    const l = lang || getLang();
    if (typeof window.translations === 'undefined' || !window.translations[l]) return;
    const t = window.translations[l];
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (t[key]) el.innerHTML = t[key];
    });
}

/** 오늘 날짜 문자열 (YYYY-MM-DD) */
export function getTodayString() {
    return new Date().toISOString().slice(0, 10);
}

/** 이미지 로드 완료 시 skeleton 해제 (인라인 onload 대체용) */
export function onImgLoaded(img) {
    img.classList.add('loaded');
    if (img.parentElement) img.parentElement.classList.remove('skeleton-box');
}

/** file.url이 string이면 그대로, object면 현재 언어로 꺼내기 (하위 호환) */
export function getFileUrl(file, lang) {
    if (!file || !file.url) return '';
    if (typeof file.url === 'string') return file.url;
    return file.url[lang] || file.url['ko'] || Object.values(file.url)[0] || '';
}

export function changeLanguage(lang) {
    localStorage.setItem('userLang', lang);
    document.documentElement.lang = lang;

    // Update select dropdown if it exists
    const select = document.getElementById('languageSelect');
    if (select) select.value = lang;

    // Update header language capsule UI
    const langLabels = { ko: '한국어', en: 'English', ja: '日本語' };
    const iconEl = document.getElementById('currentLangIcon');
    const textEl = document.getElementById('currentLangText');
    if (iconEl) iconEl.textContent = lang.toUpperCase();
    if (textEl) textEl.textContent = langLabels[lang] || lang;
    const dropdown = document.getElementById('langDropdown');
    if (dropdown) dropdown.style.display = 'none';

    // Apply i18n translations to all static elements
    applyTranslations(lang);

    // Trigger any specific logic on the page (like window.onLanguageChange)
    if (typeof window.onLanguageChange === 'function') {
        window.onLanguageChange(lang);
    }
}
