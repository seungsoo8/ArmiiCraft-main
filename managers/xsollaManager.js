import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "../src/firebase/config.js";
import { DEBUG } from "../src/core.js";
import { translations } from "../data/locale.js";
import { getLang } from "../src/utils/lang.js";

const functions = getFunctions(app, "asia-southeast1");
const PAYSTATION_SDK_URL = "https://static.xsolla.com/embed/paystation/1.2.3/widget.min.js";

/**
 * XsollaManager
 *
 * Xsolla PayStation 기반 gem 결제 클라이언트.
 *
 * [사용 방법]
 * XsollaManager.openShop()                   // 상점 페이지 이동
 * XsollaManager.startPurchase('gem_100')     // 토큰 발급 + PayStation iframe 오픈
 *
 * [결제 흐름]
 * - 토큰 발급: createXsollaToken Callable (서버에서 Xsolla API 호출)
 * - 결제 UI: PayStation SDK iframe (lightbox 모드, 팝업 차단 회피)
 * - gem 증액: 서버 webhook(xsollaWebhook → handlePayment) 가 담당.
 *   클라는 결제 완료 이벤트에서 토스트만 띄우고, 잔액은 users/{uid} onSnapshot 으로 반영.
 */
const XsollaManager = {

    _sdkLoaded: false,
    _sdkLoading: null,
    _currentInvoice: null,
    _overlayEl: null,
    _overlayTimeoutId: null,
    _overlayEscHandler: null,
    _overlayStyleInjected: false,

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

    // ─── 결제창 로딩 오버레이 ─────────────────────────────
    // Xsolla 위젯 자체 z-index 가 9000번대이므로 오버레이는 그보다 낮게(8500) 둠.
    // 위젯이 떠오르면 자연스럽게 위젯이 위에 보이고, G+200ms 시점에 페이드아웃.
    _injectOverlayStyle() {
        if (this._overlayStyleInjected) return;
        this._overlayStyleInjected = true;
        const style = document.createElement('style');
        style.textContent = `
            .xsolla-loading-overlay {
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
            .xsolla-loading-overlay.show { opacity: 1; }
            .xsolla-loading-close {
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
            .xsolla-loading-close:hover { background: rgba(255, 255, 255, 0.25); }
            .xsolla-loading-content {
                text-align: center;
                color: #fff;
                padding: 24px;
            }
            .xsolla-loading-spinner {
                width: 56px;
                height: 56px;
                border: 4px solid rgba(255, 255, 255, 0.18);
                border-top-color: #b794f4;
                border-radius: 50%;
                margin: 0 auto 20px;
                animation: xsollaLoadingSpin 0.9s linear infinite;
            }
            .xsolla-loading-message {
                font-size: 1rem;
                font-weight: 600;
                line-height: 1.5;
                transition: opacity 0.3s ease-in-out;
                opacity: 1;
            }
            @keyframes xsollaLoadingSpin {
                to { transform: rotate(360deg); }
            }
        `;
        document.head.appendChild(style);
    },

    _showLoadingOverlay() {
        this._injectOverlayStyle();
        if (this._overlayEl) return;                      // 중복 방지

        const closeLabel = this._t('xsollaLoadingClose', '닫기');
        const initialMsg = this._t('xsollaLoadingPrep', '결제창을 준비하고 있어요...');

        const el = document.createElement('div');
        el.className = 'xsolla-loading-overlay';
        el.innerHTML = `
            <button type="button" class="xsolla-loading-close" aria-label="${closeLabel}">×</button>
            <div class="xsolla-loading-content">
                <div class="xsolla-loading-spinner"></div>
                <div class="xsolla-loading-message">${initialMsg}</div>
            </div>
        `;
        document.body.appendChild(el);
        this._overlayEl = el;

        // 페이드 인
        requestAnimationFrame(() => el.classList.add('show'));

        // 닫기 버튼 + ESC — 시각적 취소만 (위젯 자체 라이프사이클은 건드리지 않음)
        const close = () => this._hideLoadingOverlay();
        el.querySelector('.xsolla-loading-close').addEventListener('click', close);
        this._overlayEscHandler = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', this._overlayEscHandler);

        // 8초 안전 타이머 — G 감지 실패해도 영원히 안 사라지지 않게
        this._overlayTimeoutId = setTimeout(() => this._hideLoadingOverlay(), 8000);
    },

    _setLoadingMessage(text) {
        if (!this._overlayEl) return;
        const msg = this._overlayEl.querySelector('.xsolla-loading-message');
        if (!msg || msg.textContent === text) return;
        msg.style.opacity = '0';
        setTimeout(() => {
            if (!this._overlayEl) return;                 // 그 사이 hide 됐을 수 있음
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

    /**
     * 결제 시작 — 서버 Callable 로 토큰 발급 후 PayStation iframe 오픈.
     * @param {string} sku  gem_packages 문서 ID (= xsollaSku)
     */
    async startPurchase(sku) {
        if (!sku || typeof sku !== 'string') {
            console.error('[XsollaManager] invalid sku:', sku);
            return;
        }
        // ── 결제창 표시 속도 진단용 측정 ([xsolla-perf] 프리픽스로 그루핑) ──
        const perf = { t0: performance.now() };
        this._perf = perf;

        // 로딩 오버레이 — 클릭 즉시 노출, 단계별 메시지 전환
        this._showLoadingOverlay();

        try {
            // [A] 토큰 요청 — 서버 Callable (asia-southeast1) → Xsolla v3 token API
            const tA0 = performance.now();
            const createToken = httpsCallable(functions, 'createXsollaToken');
            const result = await createToken({ packageId: sku });
            const tA1 = performance.now();
            console.log(`[xsolla-perf] A. token 요청: ${Math.round(tA1 - tA0)}ms`);

            // [메시지 #2] A 완료 시점 — token 받은 직후
            this._setLoadingMessage(this._t('xsollaLoadingFetch', '결제 정보를 불러오는 중...'));

            const token = result?.data?.token;
            const sandbox = !!result?.data?.sandbox;
            if (!token) {
                throw new Error('token missing in response');
            }

            // [B] PayStation SDK lazy 로드 — 첫 호출만 네트워크 fetch, 이후 캐시 hit
            const tB0 = performance.now();
            const wasCached = this._sdkLoaded;
            await this._initSdk();
            const tB1 = performance.now();
            console.log(`[xsolla-perf] B. SDK init: ${Math.round(tB1 - tB0)}ms${wasCached ? ' (cached)' : ''}`);

            if (DEBUG) console.log(`[XsollaManager] token ok sku=${sku} sandbox=${sandbox}`);

            // [C] open 이벤트는 _openPayStation 안에서 'open' 리스너로 측정
            perf.openStart = performance.now();
            this._openPayStation(token, sandbox);
        } catch (e) {
            console.error('[XsollaManager] startPurchase 실패:', e);
            this._perf = null;
            this._hideLoadingOverlay();                    // 에러 시 즉시 제거
            if (typeof window.showToast === 'function') {
                window.showToast('결제 준비 중 문제가 발생했습니다.');
            }
        }
    },

    /** PayStation SDK lazy 로드 (처음 호출 시 <script> 1회 주입) */
    _initSdk() {
        if (this._sdkLoaded) return Promise.resolve();
        if (this._sdkLoading) return this._sdkLoading;

        this._sdkLoading = new Promise((resolve, reject) => {
            const existing = document.querySelector(`script[src="${PAYSTATION_SDK_URL}"]`);
            if (existing && window.XPayStationWidget) {
                this._sdkLoaded = true;
                resolve();
                return;
            }
            const script = existing || document.createElement('script');
            script.onload = () => {
                this._sdkLoaded = true;
                if (DEBUG) console.log('[XsollaManager] PayStation SDK loaded');
                resolve();
            };
            script.onerror = (e) => {
                this._sdkLoading = null;
                reject(new Error('PayStation SDK load failed'));
            };
            if (!existing) {
                script.async = true;
                script.src = PAYSTATION_SDK_URL;
                document.head.appendChild(script);
            }
        });
        return this._sdkLoading;
    },

    /** iframe 팝업 오픈 + 결제 이벤트 리스너 등록 */
    _openPayStation(token, sandbox) {
        const widget = window.XPayStationWidget;
        if (!widget) {
            console.error('[XsollaManager] XPayStationWidget not available');
            if (typeof window.showToast === 'function') {
                window.showToast('결제 UI 초기화에 실패했습니다.');
            }
            return;
        }

        widget.init({
            access_token: token,
            sandbox: !!sandbox,
            lightbox: {
                width: '740px',
                height: '760px',
                spinner: 'xsolla',
                spinnerColor: '#cd1e53',
            },
            childWindow: { target: '_self' },
        });

        // 기존 리스너 중복 방지 — 핸들러 재등록
        if (this._listenerBound) {
            try { widget.off(widget.eventTypes.STATUS_INVOICE, this._onInvoice); } catch (_) {}
            try { widget.off(widget.eventTypes.STATUS_DONE, this._onDone); } catch (_) {}
            try { widget.off(widget.eventTypes.STATUS_TROUBLED, this._onTroubled); } catch (_) {}
        }
        widget.on(widget.eventTypes.STATUS_INVOICE, this._onInvoice);
        widget.on(widget.eventTypes.STATUS_DONE, this._onDone);
        widget.on(widget.eventTypes.STATUS_TROUBLED, this._onTroubled);
        this._listenerBound = true;

        // [C/D/E/F/G] 'open' 이벤트로 결제창 표시·iframe 라이프사이클 측정
        const onOpenForPerf = () => {
            const p = this._perf;
            try { widget.off('open', onOpenForPerf); } catch (_) {}
            if (!p) return;

            const now = performance.now();
            const t0 = p.t0;
            console.log(`[xsolla-perf] C. widget open: ${Math.round(now - p.openStart)}ms`);
            console.log(`[xsolla-perf] D. 총 시간: ${Math.round(now - t0)}ms`);
            this._perf = null;

            // [메시지 #3] C = 위젯 lightbox 표시 시점. 메시지는 즉시 변경.
            this._setLoadingMessage(this._t('xsollaLoadingOpen', '곧 결제창이 열려요...'));

            // [오버레이 종료 트리거] "C+600ms 와 F 둘 다 충족" 시에만 hide.
            // 빠른 망: F < C+600ms → C+600ms 시점에 hide (UX 일관)
            // 느린 망: F > C+600ms → F 시점에 hide (빈 lightbox 방지)
            // 양쪽 다 안 와도 8s safety 가 잡음.
            let cTimerDone = false;
            let fLoadDone = false;
            const tryHide = () => {
                if (cTimerDone && fLoadDone) this._hideLoadingOverlay();
            };
            setTimeout(() => { cTimerDone = true; tryHide(); }, 600);

            // 'open' 시점에 iframe 이 이미 DOM 에 있을 수도, 직후에 추가될 수도 있음 →
            // 즉시 한 번 체크 + 못 찾으면 MutationObserver 로 등장 감지.
            const observed = { e: false, f: false, g: false };

            const handleIframe = (iframe) => {
                if (observed.e) return;
                observed.e = true;
                console.log(`[xsolla-perf] E. iframe DOM 등장: ${Math.round(performance.now() - t0)}ms`);

                // [F] iframe load 이벤트 — cross-origin 이라 contentDocument 접근은 X,
                // load 이벤트만으로 SPA 초기 HTML 로드 완료 시점 측정 가능.
                // 진단 로그 + hide 트리거 한 축.
                iframe.addEventListener('load', () => {
                    if (observed.f) return;
                    observed.f = true;
                    console.log(`[xsolla-perf] F. iframe load 이벤트: ${Math.round(performance.now() - t0)}ms`);
                    fLoadDone = true;
                    tryHide();
                }, { once: true });

                // [G] iframe 부모 컨테이너 레이아웃 변화 — fixed-size lightbox 에서는 fire 안 함.
                // 진단 목적으로만 관찰 (오버레이 hide 트리거에서는 제외됨).
                const parent = iframe.parentElement;
                if (parent && typeof ResizeObserver !== 'undefined') {
                    const initial = parent.getBoundingClientRect();
                    const ro = new ResizeObserver(() => {
                        if (observed.g) return;
                        const r = parent.getBoundingClientRect();
                        if (Math.abs(r.width - initial.width) > 10 || Math.abs(r.height - initial.height) > 10) {
                            observed.g = true;
                            console.log(`[xsolla-perf] G. iframe 컨테이너 변화 감지: ${Math.round(performance.now() - t0)}ms`);
                            try { ro.disconnect(); } catch (_) {}
                        }
                    });
                    ro.observe(parent);
                    setTimeout(() => { try { ro.disconnect(); } catch (_) {} }, 30000);
                }
            };

            const findXsollaIframe = (root) => {
                if (!root) return null;
                if (root.nodeType === 1 && root.tagName === 'IFRAME' && /xsolla/i.test(root.src || '')) return root;
                if (typeof root.querySelector === 'function') return root.querySelector('iframe[src*="xsolla"]');
                return null;
            };

            // 즉시 체크
            const existing = findXsollaIframe(document.body);
            if (existing) {
                handleIframe(existing);
                return;
            }

            // 아직 없으면 MO 로 등장 감지
            const bodyObserver = new MutationObserver((muts) => {
                if (observed.e) { bodyObserver.disconnect(); return; }
                for (const mut of muts) {
                    for (const node of mut.addedNodes) {
                        const iframe = findXsollaIframe(node);
                        if (iframe) {
                            handleIframe(iframe);
                            bodyObserver.disconnect();
                            return;
                        }
                    }
                }
            });
            bodyObserver.observe(document.body, { childList: true, subtree: true });

            // 안전 타이머 — 30초 안에 안 등장하면 cleanup
            setTimeout(() => { try { bodyObserver.disconnect(); } catch (_) {} }, 30000);
        };
        widget.on('open', onOpenForPerf);

        widget.open();
    },

    // ─── 이벤트 핸들러 (bound refs) ─────────────────────
    _onInvoice(event) {
        const invoice = event?.data?.invoice || event?.invoice_id || null;
        XsollaManager._currentInvoice = invoice;
        if (DEBUG) console.log('[XsollaManager] status-invoice:', invoice, event);
    },

    _onDone(event) {
        if (DEBUG) console.log('[XsollaManager] status-done:', event);
        // 실제 gem 증액은 서버 webhook 담당 — 여기선 안내만.
        if (typeof window.showToast === 'function') {
            window.showToast('결제가 완료되었습니다. 잔액 반영까지 잠시 기다려주세요.');
        }
    },

    _onTroubled(event) {
        console.warn('[XsollaManager] status-troubled:', event);
        if (typeof window.showToast === 'function') {
            window.showToast('결제 처리 중 문제가 발생했습니다. 문의해주세요.');
        }
    },
};

window.XsollaManager = XsollaManager;
export { XsollaManager };
