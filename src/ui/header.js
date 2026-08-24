import { changeLanguage, getLang } from '../utils/lang.js';
import { googleLogin, logout } from '../firebase/auth.js';
import logoImg from '../assets/img-logo-header.webp';
import userIcon from '../assets/ic-user.webp';

function _closeLangDropdown(e) {
    if (!e.target.closest('.lang-capsule-wrapper')) {
        const dropdown = document.getElementById('langDropdown');
        if (dropdown) dropdown.style.display = 'none';
    }
}

export function initHeader(options = {}) {
    const lang = window.currentLang || getLang();
    const t = window.translations ? window.translations[lang] : {};
    const btnLoginText = t && t.btnLogin ? t.btnLogin : 'Login';

    window.googleLogin = googleLogin;
    window.logout = logout;
    window.changeLanguageUI = function (val) {
        changeLanguage(val);
    };

    const langConfigs = {
        'ko': { icon: 'KO', text: '한국어' },
        'en': { icon: 'EN', text: 'English' },
        'ja': { icon: 'JA', text: '日本語' }
    };
    const currentLangConfig = langConfigs[lang] || langConfigs['ko'];

    const isHomePage = !options.showBack;
    const headerLeftContent = isHomePage
        ? `<div class="header-logo" onclick="location.href='index.html'">
             <img src="${logoImg}" alt="ArmiiCraft" class="logo-img">
           </div>`
        : `<button class="btn-back" onclick="history.back()">
             <span class="btn-back-icon" aria-hidden="true"></span> <span data-i18n="btnBack">${t.btnBack || 'Back'}</span>
           </button>`;

    const html = `
        <div class="top-header" id="commonHeader">
            <div class="header-left">
                ${headerLeftContent}
            </div>

            <div class="header-right">
                <div class="auth-container">
                    <button id="btnLogin" class="user-capsule login-btn" onclick="googleLogin()">
                        <span class="icon login-icon-bg"><img src="${userIcon}" alt="user"></span> <span data-i18n="btnLogin">${btnLoginText}</span>
                    </button>

                    <div id="userProfile" class="user-capsule" style="display: none; cursor: pointer;" onclick="location.href='mypage.html'">
                        <div class="user-avatar"><img id="userImg" src="" alt=""></div>
                        <span id="userName" class="user-name">USER ID</span>
                    </div>
                </div>

                <div class="lang-capsule-wrapper" id="langCapsule">
                    <div class="lang-capsule" onclick="toggleLangDropdown()">
                        <span id="currentLangIcon">${currentLangConfig.icon}</span>
                        <span id="currentLangText">${currentLangConfig.text}</span>
                        <span class="arrow">▾</span>
                    </div>
                    <div class="lang-dropdown" id="langDropdown" style="display: none;">
                        <div class="lang-option" onclick="window.changeLanguageUI('ko')"><span class="lang-code">KO</span> 한국어</div>
                        <div class="lang-option" onclick="window.changeLanguageUI('en')"><span class="lang-code">EN</span> English</div>
                        <div class="lang-option" onclick="window.changeLanguageUI('ja')"><span class="lang-code">JA</span> 日本語</div>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Add dropdown toggle logic
    window.toggleLangDropdown = function () {
        const dropdown = document.getElementById('langDropdown');
        dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    };

    // Close dropdown on click outside (명명 함수로 중복 등록 방지)
    window.removeEventListener('click', _closeLangDropdown);
    window.addEventListener('click', _closeLangDropdown);

    return html;
}
