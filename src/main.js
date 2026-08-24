// Main Entry Point
import { initAuth, googleLogin, logout } from './firebase/auth.js';
import { initHeader } from './ui/header.js';
import { initBookmark, showToast } from './ui/bookmark.js';
import { initCS, initShareButton, initHomeButton } from './ui/modal.js';
import { getLang, getText, changeLanguage, applyTranslations, onImgLoaded, getTodayString, getFileUrl } from './utils/lang.js';
import { initCore } from './core.js';
import { translations } from '../data/locale.js';
import { DEBUG } from './core.js';
import { XsollaManager } from '../managers/xsollaManager.js';
import { PortoneManager } from '../managers/portoneManager.js';
import { goOffline, goOnline } from 'firebase/database';
import { rtdb } from './firebase/config.js';
import starImg from './assets/img_star.webp';
import mailImg from './assets/mail.webp';

// CSS 변수로 이미지 경로 주입 (featured-badge 등에서 사용)
document.documentElement.style.setProperty('--img-star', `url('${starImg}')`);

if (DEBUG) {
    console.log(
        `%c🚀 Armii Craft Build: %c${__APP_BUILD_TIME__}`,
        'color: #ffafcc; font-size: 14px; font-weight: bold;',
        'color: #b5ead7; font-size: 14px; font-weight: bold;'
    );
}

// ── 템플릿 리터럴 onclick에서 호출되므로 window 유지 필수 ──
window.googleLogin = googleLogin;
window.logout = logout;
window.translations = translations;
window.getText = getText;
window.onImgLoaded = onImgLoaded;
window.showToast = showToast;
window.XsollaManager = XsollaManager;
window.PortoneManager = PortoneManager;

// html lang 속성을 현재 언어로 세팅 (일본어 폰트 등 :lang() 선택자 대응)
document.documentElement.lang = getLang();

// 브라우저 자동 스크롤 복원 끄기 (CLS 원인: Firestore 렌더 전 복원 시도 → 문서 높이 변동)
// 대신 개별 페이지에서 카드 렌더 완료 후 sessionStorage 기반 수동 복원
if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
}

// bfcache 친화: RTDB WebSocket이 bfcache를 차단하지 않도록 pagehide 시 goOffline, pageshow 시 goOnline.
// - 일반 언로드(persisted=false)에서는 끊지 않아 pending push가 정상 전송됨.
// - bfcache 진입 시에만 WebSocket 닫고 복원 시 재연결. 기존 onValue 리스너는 SDK가 자동 복구.
window.addEventListener('pagehide', (event) => {
    if (event.persisted && rtdb) {
        try { goOffline(rtdb); } catch (e) { /* noop */ }
    }
});

window.addEventListener('pageshow', (event) => {
    if (event.persisted && rtdb) {
        try { goOnline(rtdb); } catch (e) { /* noop */ }
    }
});

// Initialize Core functionalities
initCore();

// Start Firebase Auth monitoring when script loads
initAuth();

export function initFooter(targetId = null) {
    const footerNoticeText = getText('footerNotice') || "본 사이트의 모든 도안은 저작권법의 보호를 받습니다.";
    const footerBizText = getText('footerBiz') || "제휴 문의 (contact@macovill.com)";
    const footerPrivacyText = getText('legalPrivacy') || "Privacy Policy";
    const footerTermsText = getText('legalTerms') || "Terms of Service";
    const footerFaqText = getText('legalFaq') || "FAQ";

    const footerHtml = `
        <footer class="common-footer">
            <p class="footer-notice" data-i18n="footerNotice">${footerNoticeText}</p>
            <br>
            <div class="footer-links">
                <span class="footer-links-row">
                    <a href="privacy.html" class="footer-link" data-i18n="legalPrivacy">${footerPrivacyText}</a>
                    <span class="footer-divider">|</span>
                    <a href="terms.html" class="footer-link" data-i18n="legalTerms">${footerTermsText}</a>
                    <span class="footer-divider">|</span>
                    <a href="faq.html" class="footer-link" data-i18n="legalFaq">${footerFaqText}</a>
                    <span class="footer-divider footer-divider-break">|</span>
                </span>
                <span class="footer-links-row">
                    <a href="https://forms.gle/7uiRQrdyVUtZjiut8" target="_blank" class="footer-biz"><img src="${mailImg}" alt="mail" class="footer-biz-icon"><span data-i18n="footerBiz">${footerBizText}</span></a>
                </span>
            </div>
            <br>
            <p class="footer-rights">© 2026 Armii Craft. All rights reserved.</p>
        </footer>
    `;

    if (targetId) {
        const target = document.getElementById(targetId);
        if (target) target.innerHTML = footerHtml;
    } else {
        const brandArea = document.querySelector('.brand-footer-area');
        const container = document.querySelector('.container');
        const dest = brandArea || container;
        if (dest) {
            dest.insertAdjacentHTML('beforeend', footerHtml);
        } else {
            document.body.insertAdjacentHTML('beforeend', footerHtml);
        }
    }
}

/**
 * 페이지 공통 초기화 보일러플레이트를 한 번에 처리
 */
export function initPageLayout(options = {}) {
    const {
        header,
        footer = 'footerArea',
        cs = true,
        homeButton = true,
        bookmark = false,
        translate = true,
    } = options;

    if (header) {
        const el = document.getElementById('headerArea');
        if (el) el.innerHTML = initHeader(header);
    }

    if (cs === 'share') initShareButton();
    else if (cs) initCS();

    if (homeButton) initHomeButton();
    if (bookmark) initBookmark();

    if (translate) {
        const lang = window.currentLang || getLang();
        applyTranslations(lang);
    }

    if (footer) initFooter(typeof footer === 'string' ? footer : undefined);
}

// ── 아래 re-export들은 HTML inline <script type="module">에서 import 가능 ──
export { initHeader, initBookmark, initCS, initShareButton, initHomeButton };
export { getLang, getText, changeLanguage, applyTranslations, onImgLoaded, getTodayString, getFileUrl };
export { showToast };
export { translations };
