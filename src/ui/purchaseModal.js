import { getDoc } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app, auth, getUserRef } from "../firebase/config.js";
import { BadgeManager } from "../../managers/badgeManager.js";
import { DEBUG } from "../core.js";
import { getText } from "../utils/lang.js";
import { showRewardPopup } from "./rewardPopup.js";
import { addOwnedCache } from "../utils/cacheUtils.js";
import { buildDownloadUrl } from "../utils/downloadUtils.js";
import cashIcon from "../assets/img_armii_cash.webp";

// Cloud Functions 핸들 (gem/point 차감은 서버 Callable에서만 수행)
const functions = getFunctions(app, "asia-southeast1");
const consumeGemForContent = httpsCallable(functions, "consumeGemForContent");
const consumePointForContent = httpsCallable(functions, "consumePointForContent");

/**
 * PurchaseModal
 *
 * point(무료 획득) 또는 gem(유료 결제)으로 도안을 구매하는 모달.
 *
 * [사용 방법]
 * PurchaseModal.open(contentData, fileIndex, lang)
 *
 * [결제 흐름]
 * - gem/point 차감: consumeGemForContent / consumePointForContent (Cloud Functions)
 * - gem 부족 시: XsollaManager.openShop() 으로 충전 유도
 */
const PurchaseModal = {

    _resolve: null,

    /**
     * 모달 열기
     * @param {object} contentData - 콘텐츠 DB 아이템
     * @param {number} fileIndex - 다운로드할 파일 인덱스
     * @param {string} lang - 현재 언어 코드
     */
    _isProcessing: false,

    async open(contentData, fileIndex, lang) {
        if (this._isProcessing) return;
        if (DEBUG) console.log('[PurchaseModal] open() 진입, priceType:', contentData.price?.type);
        if (DEBUG) console.log('[PurchaseModal] open() contentId:', contentData.id);
        const user = auth.currentUser;
        if (!user) {
            alert(getText('pmLoginRequired') || '다운로드하려면 로그인이 필요합니다.');
            return;
        }

        const price = contentData.price || { type: 'free' };
        const priceType = price.type; // 'free' | 'point' | 'paid'(gem)
        const priceValue = price.value || 0;
        const contentId = contentData.id;

        // 이미 보유 여부 확인 (유료 도안)
        if (priceType === 'paid' || priceType === 'point') {
            if (DEBUG) console.log('[PurchaseModal] 보유 체크 진입');
            const snap = await getDoc(getUserRef(user.uid));
            const userData = snap.data() || {};
            const ids = priceType === 'paid'
                ? (userData.stats?.paidDownloadIds || [])
                : (userData.stats?.pointDownloadIds || []);
            if (DEBUG) console.log('[PurchaseModal] ids:', ids, '/ contentId:', String(contentId));
            if (ids.includes(String(contentId))) {
                if (DEBUG) console.log('[PurchaseModal] 이미 보유 → 바로 다운로드');
                this._triggerDownload(contentData, fileIndex, lang, priceType);
                return;
            }
        }

        this._inject();
        await this._populate(contentData, fileIndex, lang, priceType, priceValue, user.uid);
        this._els.overlay.style.display = 'flex';
    },

    /** 모달 HTML 삽입 (중복 방지) */
    _inject() {
        if (document.getElementById('purchaseModalOverlay')) return;
        const html = `
        <div id="purchaseModalOverlay" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:9999; align-items:center; justify-content:center; backdrop-filter:blur(4px);">
            <div id="purchaseModalBox" style="
                background:#fff; border-radius:20px; padding:32px 28px 24px; max-width:360px; width:90%;
                box-shadow:0 24px 60px rgba(0,0,0,0.25); text-align:center; position:relative;
                animation: pmSlideUp 0.25s ease;
            ">
                <button onclick="PurchaseModal.close()" style="
                    position:absolute; top:14px; right:16px; background:none; border:none;
                    font-size:22px; cursor:pointer; color:#aaa; line-height:1;
                ">✕</button>

                <div id="pmIcon" style="font-size:48px; margin-bottom:8px;"></div>
                <h3 id="pmTitle" style="margin:0 0 4px; font-size:1.1rem; color:#333;"></h3>
                <p id="pmPriceLabel" style="font-size:0.85rem; color:#888; margin:0 0 20px;"></p>

                <div id="pmBalanceBox" style="
                    background:#f8f8f8; border-radius:12px; padding:14px 18px;
                    display:flex; justify-content:space-between; align-items:center;
                    margin-bottom:20px; font-size:0.95rem;
                ">
                    <span id="pmBalanceLabel" style="color:#666;"></span>
                    <strong id="pmBalanceValue" style="color:#333; font-size:1.1rem;"></strong>
                </div>

                <div id="pmStatusMsg" style="
                    font-size:0.85rem; color:#e44; margin-bottom:14px; min-height:18px;
                "></div>

                <button id="pmConfirmBtn" onclick="PurchaseModal._onConfirm()" style="
                    width:100%; padding:14px; border:none; border-radius:12px; cursor:pointer;
                    font-size:1rem; font-weight:700; color:#fff; letter-spacing:0.02em;
                    background: linear-gradient(135deg, #FF6B9D, #a855f7);
                    box-shadow: 0 4px 16px rgba(168,85,247,0.35);
                    transition: opacity 0.2s;
                "></button>

                <div style="font-size:0.75rem; color:#bbb; margin-top:12px;">
                    ${getText('pmPurchaseNote') || '구매한 도안은 마이페이지에서 다시 다운로드할 수 있습니다.'}
                </div>
            </div>
        </div>
        <style>
            @keyframes pmSlideUp {
                from { transform: translateY(30px); opacity: 0; }
                to   { transform: translateY(0);    opacity: 1; }
            }
        </style>`;
        document.body.insertAdjacentHTML('beforeend', html);

        // DOM 캐싱 (모달 수명 동안 변하지 않음)
        this._els = {
            overlay: document.getElementById('purchaseModalOverlay'),
            icon: document.getElementById('pmIcon'),
            title: document.getElementById('pmTitle'),
            priceLabel: document.getElementById('pmPriceLabel'),
            balanceLabel: document.getElementById('pmBalanceLabel'),
            balanceValue: document.getElementById('pmBalanceValue'),
            statusMsg: document.getElementById('pmStatusMsg'),
            confirmBtn: document.getElementById('pmConfirmBtn'),
        };
    },

    /** 모달 내용 채우기 */
    async _populate(contentData, fileIndex, lang, priceType, priceValue, uid) {
        const els = this._els;
        try {
            const snap = await getDoc(getUserRef(uid));
            const userData = snap.exists() ? snap.data() : {};
            const userPoint = typeof userData.point === 'number' ? userData.point : 0;
            const userGem = typeof userData.gem === 'number' ? userData.gem : 0;

            if (DEBUG) console.log(`[PurchaseModal] uid=${uid} point=${userPoint} gem=${userGem}`);

            const isPaid = priceType === 'paid'; // gem 사용
            const currency = isPaid ? 'gem' : 'point';
            const userBalance = isPaid ? userGem : userPoint;
            const canAfford = userBalance >= priceValue;

            const title = contentData.title?.[lang] || contentData.title?.['ko'] || '';

            if (isPaid) {
                els.icon.innerHTML =
                    `<img src="${cashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:30px;height:30px;vertical-align:middle;">`;
            } else {
                els.icon.textContent = '⭐';
            }
            els.title.textContent = title;
            const pmPrice = getText('pmPrice') || '가격:';
            const pmMyBalance = getText('pmMyBalance') || '내';
            const pmInsufficient = getText('pmInsufficient') || '이 부족합니다.';
            els.priceLabel.textContent =
                `${pmPrice} ${priceValue.toLocaleString()} ${isPaid ? 'Gem' : 'Point'}`;
            els.balanceLabel.textContent =
                `${pmMyBalance} ${isPaid ? 'Gem' : 'Point'}`;
            els.balanceValue.textContent =
                userBalance.toLocaleString();
            els.statusMsg.textContent =
                canAfford ? '' : `${isPaid ? 'Gem' : 'Point'} ${pmInsufficient}`;

            const btn = els.confirmBtn;
            delete btn.dataset.action;
            if (canAfford) {
                btn.textContent = `${priceValue.toLocaleString()} ${isPaid ? 'Gem' : 'Point'} ${getText('pmUseAndDownload') || '사용하고 다운로드'}`;
                btn.style.opacity = '1';
                btn.disabled = false;
            } else if (isPaid) {
                // gem 부족 → 충전 플로우로 전환 (Xsolla 상점 열기)
                const chargeLabel = getText('pmGemCharge') || 'Gem 충전하기';
                btn.innerHTML =
                    `<img src="${cashIcon}" alt="" aria-hidden="true" class="inline-cash-icon" style="width:22px;height:22px;margin-right:6px;vertical-align:middle;"> ${chargeLabel}`;
                btn.style.opacity = '1';
                btn.disabled = false;
                btn.dataset.action = 'recharge';
            } else {
                btn.textContent = getText('pmPointShort') || '⭐ 포인트 부족';
                btn.style.opacity = '0.5';
                btn.disabled = true;
            }

            // 컨텍스트 저장 (uid 포함)
            PurchaseModal._ctx = { contentData, fileIndex, lang, priceType, priceValue, currency, canAfford, uid };
        } catch (e) {
            console.error('[PurchaseModal] _populate 오류:', e);
            els.statusMsg.textContent = getText('pmBalanceFail') || '잔액을 불러오지 못했습니다.';
        }
    },

    /** 확인 버튼 클릭 */
    async _onConfirm() {
        const btn = PurchaseModal._els.confirmBtn;

        // 충전 플로우 분기 (gem 부족 시 재사용된 버튼)
        if (btn.dataset.action === 'recharge') {
            PurchaseModal.close();
            if (window.XsollaManager && typeof window.XsollaManager.openShop === 'function') {
                window.XsollaManager.openShop();
            } else {
                alert(getText('pmShopPreparing') || 'gem 상점은 준비 중입니다.');
            }
            return;
        }

        if (PurchaseModal._isProcessing) return;
        PurchaseModal._isProcessing = true;

        const { contentData, fileIndex, lang, priceType, uid } = PurchaseModal._ctx;
        if (!uid) { PurchaseModal._isProcessing = false; return; }

        btn.disabled = true;
        btn.textContent = getText('pmProcessing') || '처리 중...';

        try {
            // 차감 처리 (서버 Callable — Rules에서 클라 직접 수정 차단됨)
            if (priceType === 'paid') {
                const res = await consumeGemForContent({ contentId: contentData.id });
                if (DEBUG) console.log('[PurchaseModal] consumeGemForContent:', res.data);
            } else if (priceType === 'point') {
                const res = await consumePointForContent({ contentId: contentData.id });
                if (DEBUG) console.log('[PurchaseModal] consumePointForContent:', res.data);
            }

            // 뱃지 + 다운로드 기록
            if (DEBUG) console.log('[PurchaseModal] priceType:', priceType);
            if (DEBUG) console.log('[PurchaseModal] _ctx:', PurchaseModal._ctx);
            const dlResult = await BadgeManager.logDownload(uid, contentData.id, priceType);
            if (dlResult.newBadges.length > 0 || dlResult.pointsEarned > 0) {
                showRewardPopup(dlResult);
            }

            addOwnedCache(uid, contentData.id);

            PurchaseModal.close();
            PurchaseModal._triggerDownload(contentData, fileIndex, lang, priceType);
        } catch (e) {
            console.error('PurchaseModal 결제 오류:', e);
            const msg = (e && e.message) || getText('pmError') || '오류가 발생했습니다.';
            PurchaseModal._els.statusMsg.textContent = msg;
            btn.disabled = false;
            btn.textContent = getText('pmRetry') || '다시 시도';
        } finally {
            PurchaseModal._isProcessing = false;
        }
    },

    /** 실제 파일 다운로드 (download.html 이동 또는 직접 다운로드) */
    _triggerDownload(contentData, fileIndex, lang, priceType) {
        if (priceType === 'free') {
            location.href = `download.html?id=${contentData.id}&idx=${fileIndex}`;
            return;
        }

        // point / paid → 바로 다운로드
        const file = contentData.files[fileIndex];
        const safeName = (file.name && file.name[lang]) ? file.name[lang] : `File ${fileIndex + 1}`;
        const finalUrl = buildDownloadUrl(file.url, safeName);

        const a = document.createElement('a');
        a.href = finalUrl;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        // 결제 완료 이벤트 발행 (view 페이지 버튼 즉시 업데이트용)
        window.dispatchEvent(new CustomEvent('purchaseComplete', { detail: { id: contentData.id } }));

        PurchaseModal.close();
    },

    close() {
        if (this._els?.overlay) this._els.overlay.style.display = 'none';
        this._isProcessing = false;
    },

    _els: null,
    _ctx: null,
};

window.PurchaseModal = PurchaseModal;
export { PurchaseModal };
