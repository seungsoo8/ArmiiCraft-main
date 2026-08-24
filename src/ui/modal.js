import { getLang, getText } from '../utils/lang.js';
import contactImg from '../assets/ic-contact.webp';
import homeImg from '../assets/img_home.webp';
import qaMailImg from '../assets/img-q-a-mail.webp';
import shareImg from '../assets/share.webp';

export function initCS() {
    if (document.querySelector('.floating-btn')) return;

    const lang = getLang();
    const t = window.translations ? window.translations[lang] : {};

    const helpStr = t && t.help ? t.help : 'Help';
    const helpDescStr = t && t.helpDesc ? t.helpDesc : 'Contact us via email';
    const copyStr = t && t.copy ? t.copy : 'Copy';
    const toMailStr = t && t.toMail ? t.toMail : 'Send Mail';
    const btnCloseStr = t && t.btnClose ? t.btnClose : 'Close';
    const csEmail = t && t.csEmail ? t.csEmail : 'commerce@macovill.com';

    const html = `
        <div class="floating-btn" onclick="window.toggleCsModal()">
            <img src="${contactImg}" alt="CS">
        </div>
        <div id="csModal" class="cs-modal">
            <div class="cs-content">
                <div class="cs-main-body">
                    <div class="cs-img-box">
                        <img src="${qaMailImg}" alt="QA Mail">
                    </div>
                    <h3 id="help">${helpStr}</h3>
                    <p id="helpDesc">${helpDescStr}</p>
                    <div class="cs-email-box">
                        <span id="adminEmail">${csEmail}</span>
                        <button id="copy" class="copy-btn" onclick="window.copyEmail()">${copyStr}</button>
                    </div>
                    <button id="toMail" class="send-mail-btn" onclick="location.href='mailto:${csEmail}'">${toMailStr}</button>
                </div>
                <div class="cs-footer">
                    <div id="btnClose" class="cs-close-btn" onclick="window.toggleCsModal()">${btnCloseStr}</div>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
}

export function toggleCsModal() {
    const modal = document.getElementById('csModal');
    if (modal && modal.style.display !== 'flex') {
        const lang = getLang();
        const t = window.translations ? window.translations[lang] : {};

        if (t) {
            const getStr = (key, defaultStr) => t[key] || defaultStr;
            document.getElementById('help').innerText = getStr('help', 'Help');
            document.getElementById('helpDesc').innerText = getStr('helpDesc', 'Contact us');
            document.getElementById('copy').innerText = getStr('copy', 'Copy');
            document.getElementById('toMail').innerText = getStr('toMail', 'Email us');
            document.getElementById('btnClose').innerText = getStr('btnClose', 'Close');
        }
    }
    if (modal) modal.style.display = (modal.style.display === 'flex') ? 'none' : 'flex';
}

export function copyEmail() {
    const email = document.getElementById('adminEmail').innerText;
    navigator.clipboard.writeText(email).then(() => {
        alert(getText('msgCopyComplete') || 'Copied.');
    });
}

// Share Button (URL 복사)
export function initShareButton() {
    if (document.querySelector('.floating-btn')) return;

    const html = `
        <div class="floating-btn share-btn" onclick="window.shareUrl()" title="URL 복사">
            <img src="${shareImg}" alt="Share">
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
}

export function shareUrl() {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
        showShareToast(getText('msgShareCopied') || 'URL이 복사되었습니다!');
    }).catch(() => {
        showShareToast('복사 실패');
    });
}

function showShareToast(msg) {
    // 기존 토스트 제거
    const existing = document.querySelector('.share-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'share-toast';
    toast.innerHTML = `
        <span class="share-toast-icon">✨</span>
        <span class="share-toast-text">${msg}</span>
    `;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => toast.classList.add('show'));
    });

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 2200);
}

// Home Button (Move to index)
export function initHomeButton() {
    if (document.querySelector('.home-float-btn')) return;

    const html = `
        <div class="home-float-btn" onclick="location.href='index.html'" title="홈으로 이동">
            <img src="${homeImg}" alt="Home">
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', html);
}

window.toggleCsModal = toggleCsModal;
window.copyEmail = copyEmail;
// initHomeButton, initShareButton는 import로 사용 (window 불필요)
window.shareUrl = shareUrl;
