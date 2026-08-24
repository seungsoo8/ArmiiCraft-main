import { initPageLayout, getLang } from '../main.js';
import { translations } from '../../data/locale.js';
import { auth } from '../firebase/config.js';
import { onAuthStateChanged } from 'firebase/auth';
import { PortoneManager } from '../../managers/portoneManager.js';

// 포트원 redirectUrl 복귀 페이지.
// 모바일 등 리다이렉트 방식 결제에서 requestPayment Promise 대신 이 페이지가
// 쿼리(paymentId / code / message)를 받아 verifyPortonePayment 를 이어서 수행한다.

function t(key, fallback) {
    const lang = getLang();
    return (translations[lang] && translations[lang][key])
        || (translations.ko && translations.ko[key])
        || fallback;
}

function showResult({ success, title, desc }) {
    const spinner = document.getElementById('payResultSpinner');
    const icon = document.getElementById('payResultIcon');
    const titleEl = document.getElementById('payResultTitle');
    const descEl = document.getElementById('payResultDesc');
    const actions = document.getElementById('payResultActions');
    const goMypage = document.getElementById('payResultGoMypage');

    if (spinner) spinner.style.display = 'none';
    if (icon) {
        icon.textContent = success ? '🎉' : '😢';
        icon.style.display = 'block';
    }
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc || '';
    if (actions) actions.style.display = 'flex';
    // 실패 시 마이페이지 버튼은 의미 없음 → 상점 복귀만 노출
    if (goMypage && !success) goMypage.style.display = 'none';
}

window.addEventListener('DOMContentLoaded', () => {
    initPageLayout({ header: { showBack: false } });

    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('paymentId');
    const code = params.get('code');
    const message = params.get('message');

    // 결제창에서 실패/취소로 복귀한 경우 — verify 없이 바로 실패 표시
    if (code) {
        showResult({
            success: false,
            title: t('payResultFailTitle', '결제가 완료되지 않았어요'),
            desc: message || t('payResultFailDesc', '결제가 취소되었거나 실패했습니다. 다시 시도해 주세요.'),
        });
        return;
    }

    if (!paymentId) {
        showResult({
            success: false,
            title: t('payResultFailTitle', '결제가 완료되지 않았어요'),
            desc: t('payResultInvalidAccess', '잘못된 접근입니다. 상점에서 다시 시도해 주세요.'),
        });
        return;
    }

    // verifyPortonePayment 는 로그인 필요 — auth 복원을 기다렸다가 호출
    let handled = false;
    onAuthStateChanged(auth, async (user) => {
        if (handled) return;
        handled = true;

        if (!user) {
            showResult({
                success: false,
                title: t('payResultLoginTitle', '로그인이 필요해요'),
                desc: t('payResultLoginDesc', '결제하신 계정으로 로그인한 뒤 상점에서 잔액을 확인해 주세요.'),
            });
            return;
        }

        const ok = await PortoneManager.verifyPayment(paymentId);
        if (ok) {
            showResult({
                success: true,
                title: t('payResultSuccessTitle', '결제가 완료되었어요!'),
                desc: t('payResultSuccessDesc', 'gem 지급까지 잠시 걸릴 수 있어요. 마이페이지에서 잔액을 확인해 주세요.'),
            });
        } else {
            showResult({
                success: false,
                title: t('payResultFailTitle', '결제가 완료되지 않았어요'),
                desc: t('payResultVerifyFailDesc', '결제 확인에 실패했습니다. 잔액이 반영되지 않았다면 고객센터로 문의해 주세요.'),
            });
        }
    });
});
