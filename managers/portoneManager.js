import * as PortOne from "@portone/browser-sdk/v2";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "../src/firebase/config.js";
import { DEBUG } from "../src/core.js";
import { translations } from "../data/locale.js";
import { getLang } from "../src/utils/lang.js";

const functions = getFunctions(app, "asia-southeast1");

const STORE_ID = import.meta.env.VITE_PORTONE_STORE_ID;
const CHANNEL_KEY_DOMESTIC = import.meta.env.VITE_PORTONE_CHANNEL_KEY_DOMESTIC;

/**
 * PortoneManager
 *
 * 포트원(PortOne) V2 기반 gem 결제 클라이언트. (xsollaManager.js 대체)
 *
 * [사용 방법]
 * PortoneManager.openShop()                    // 상점 페이지 이동
 * PortoneManager.startPurchase('<packageId>')  // 사전주문 → 결제창 → 검증/지급
 *
 * [결제 흐름]
 * 1. createPortoneOrder Callable — 서버가 paymentId 발급 + purchases pending 생성
 * 2. PortOne.requestPayment — 채널(토스 등) 결제창
 * 3-a. SPA/팝업: Promise 응답 → verifyPortonePayment Callable → gem 지급
 * 3-b. 모바일 리다이렉트: payment-result.html 복귀 → 동일 verify 호출
 * 잔액 반영은 users/{uid} onSnapshot 이 담당 (xsolla 와 동일).
 */
const PortoneManager = {

    _overlayEl: null,
    _overlayTimeoutId: null,
    _overlayEscHandler: null,
    _overlayStyleInjected: false,
    _purchasing: false,

    // i18n helper — translations[lang][key] → ko fallback → 인자 fallback
    _t(key, fallback) {
        const lang = getLang();
        return (translations[lang] && translations[lang][key])
            || (translations.ko && translations.ko[key])
            || fallback;
    },

    /** 상점 페이지로 이동 (purchaseModal 의 "gem 충전하기" 버튼에서 호출됨) */
    openShop() {
        window.location.href = '/shop.html';
    },

    // ─── 결제창 로딩 오버레이 (xsollaManager 의 UX 재사용) ─────
    _injectOverlayStyle() {
        if (this._overlayStyleInjected) return;
        this._overlayStyleInjected = true;
        const style = document.createElement('style');
        style.textContent = `
            .pay-loading-overlay {
                position: fixed;
                inset: 0;
                background: rgba(30, 20, 50, 0.7);
                z-index: 8500;
                display: flex;
                align-items: center;
                justify-content: center;
                opacity: 0;
                transition: opacity 0.3s ease-in-out;
                font-family: 'M PLUS Rounded 1c', 'NanumSquareRound', sans-serif;
            }
            .pay-loading-overlay.show { opacity: 1; }
            .pay-loading-close {
                position: absolute;
                top: 20px;
                right: 20px;
                width: 36px;
                height: 36px;
                border: none;
                background: rgba(255, 255, 255, 0.15);
                color: #fff;
                font-size: 22px;
                line-height: 1;
                border-radius: 50%;
                cursor: pointer;
                transition: background 0.15s;
            }
            .pay-loading-close:hover { background: rgba(255, 255, 255, 0.25); }
            .pay-loading-content {
                text-align: center;
                color: #fff;
                padding: 24px;
            }
            .pay-loading-spinner {
                width: 56px;
                height: 56px;
                border: 4px solid rgba(255, 255, 255, 0.18);
                border-top-color: #b794f4;
                border-radius: 50%;
                margin: 0 auto 20px;
                animation: payLoadingSpin 0.9s linear infinite;
            }
            .pay-loading-message {
                font-size: 1rem;
                font-weight: 600;
                line-height: 1.5;
                transition: opacity 0.3s ease-in-out;
                opacity: 1;
            }
            @keyframes payLoadingSpin {
                to { transform: rotate(360deg); }
            }
        `;
        document.head.appendChild(style);
    },

    _showLoadingOverlay() {
        this._injectOverlayStyle();
        if (this._overlayEl) return;

        const closeLabel = this._t('payLoadingClose', '닫기');
        const initialMsg = this._t('payLoadingPrep', '결제창을 준비하고 있어요...');

        const el = document.createElement('div');
        el.className = 'pay-loading-overlay';
        el.innerHTML = `
            <button type="button" class="pay-loading-close" aria-label="${closeLabel}">×</button>
            <div class="pay-loading-content">
                <div class="pay-loading-spinner"></div>
                <div class="pay-loading-message">${initialMsg}</div>
            </div>
        `;
        document.body.appendChild(el);
        this._overlayEl = el;

        requestAnimationFrame(() => el.classList.add('show'));

        const close = () => this._hideLoadingOverlay();
        el.querySelector('.pay-loading-close').addEventListener('click', close);
        this._overlayEscHandler = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', this._overlayEscHandler);

        // 8초 안전 타이머 — 결제창이 안 떠도 오버레이가 영원히 남지 않게
        this._overlayTimeoutId = setTimeout(() => this._hideLoadingOverlay(), 8000);
    },

    _setLoadingMessage(text) {
        if (!this._overlayEl) return;
        const msg = this._overlayEl.querySelector('.pay-loading-message');
        if (!msg || msg.textContent === text) return;
        msg.style.opacity = '0';
        setTimeout(() => {
            if (!this._overlayEl) return;
            msg.textContent = text;
            msg.style.opacity = '1';
        }, 200);
    },

    _hideLoadingOverlay() {
        if (!this._overlayEl) return;
        const el = this._overlayEl;
        this._overlayEl = null;

        if (this._overlayTimeoutId) {
            clearTimeout(this._overlayTimeoutId);
            this._overlayTimeoutId = null;
        }
        if (this._overlayEscHandler) {
            document.removeEventListener('keydown', this._overlayEscHandler);
            this._overlayEscHandler = null;
        }

        el.classList.remove('show');
        setTimeout(() => {
            if (el.parentNode) el.parentNode.removeChild(el);
        }, 300);
    },

    _toast(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
    },

    /**
     * 결제 시작 — 사전주문 생성 → 포트원 결제창 → 서버 검증/지급.
     * @param {string} packageId  gem_packages 문서 ID
     */
    async startPurchase(packageId) {
        if (!packageId || typeof packageId !== 'string') {
            console.error('[PortoneManager] invalid packageId:', packageId);
            return;
        }
        if (!STORE_ID || !CHANNEL_KEY_DOMESTIC) {
            console.error('[PortoneManager] VITE_PORTONE_STORE_ID / VITE_PORTONE_CHANNEL_KEY_DOMESTIC 미설정');
            this._toast(this._t('payInitError', '결제 초기화에 실패했습니다.'));
            return;
        }
        if (this._purchasing) return;   // 결제창 중복 오픈 방지
        this._purchasing = true;

        this._showLoadingOverlay();

        try {
            // [1] 사전주문 — 서버가 paymentId/금액 발급 (금액은 서버가 단일 진실 공급원)
            const createOrder = httpsCallable(functions, 'createPortoneOrder');
            const orderRes = await createOrder({ packageId });
            const order = orderRes && orderRes.data;
            if (!order || !order.paymentId) {
                throw new Error('order missing in response');
            }
            if (DEBUG) console.log('[PortoneManager] order ok:', order.paymentId, order.amount);

            this._setLoadingMessage(this._t('payLoadingFetch', '결제 정보를 불러오는 중...'));

            // [2] 결제창 — 모바일 리다이렉트 대비 redirectUrl 지정.
            //     리다이렉트 플로우에서는 이 Promise 가 resolve 되지 않고 페이지가 이동됨
            //     → payment-result.html 이 이어받아 verify 수행.
            const response = await PortOne.requestPayment({
                storeId: STORE_ID,
                channelKey: CHANNEL_KEY_DOMESTIC,
                paymentId: order.paymentId,
                orderName: order.orderName,
                totalAmount: order.amount,
                currency: `CURRENCY_${order.currency || 'KRW'}`,
                payMethod: 'CARD',
                customer: order.customer && order.customer.email
                    ? { email: order.customer.email }
                    : undefined,
                redirectUrl: `${window.location.origin}/payment-result.html`,
            });

            this._hideLoadingOverlay();

            // [3] SPA/팝업 응답 처리 — code 가 있으면 실패/취소
            if (response && response.code !== undefined && response.code !== null) {
                if (DEBUG) console.log('[PortoneManager] payment failed/cancelled:', response.code, response.message);
                // 사용자 취소는 조용히 종료, 그 외에는 안내
                if (!/cancel/i.test(String(response.code))) {
                    this._toast(response.message || this._t('payFailed', '결제에 실패했습니다.'));
                }
                return;
            }

            // [4] 서버 검증 → gem 지급
            await this.verifyPayment(order.paymentId);
        } catch (e) {
            console.error('[PortoneManager] startPurchase 실패:', e);
            this._hideLoadingOverlay();
            this._toast(this._t('payPrepError', '결제 준비 중 문제가 발생했습니다.'));
        } finally {
            this._purchasing = false;
        }
    },

    /**
     * 서버 검증 호출 — SPA 응답 경로와 payment-result.html 리다이렉트 경로가 공용.
     * @returns {Promise<boolean>} 지급 성공 여부
     */
    async verifyPayment(paymentId) {
        try {
            const verify = httpsCallable(functions, 'verifyPortonePayment');
            const res = await verify({ paymentId });
            const data = (res && res.data) || {};
            if (DEBUG) console.log('[PortoneManager] verify ok:', data);
            this._toast(this._t('payDone', '결제가 완료되었습니다. 잔액 반영까지 잠시 기다려주세요.'));
            return true;
        } catch (e) {
            console.error('[PortoneManager] verifyPayment 실패:', e);
            this._toast(this._t('payVerifyError', '결제 확인 중 문제가 발생했습니다. 문의해주세요.'));
            return false;
        }
    },
};

window.PortoneManager = PortoneManager;
export { PortoneManager };
