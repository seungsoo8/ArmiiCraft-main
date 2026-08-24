import { initPageLayout, initFooter, getLang } from '../main.js';
import { translations } from '../../data/locale.js';
import { auth, db, getUserRef } from '../firebase/config.js';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, orderBy, getDocs, onSnapshot } from 'firebase/firestore';
import { googleLogin } from '../firebase/auth.js';
import { DEBUG } from '../core.js';
import gemIcon from '../assets/img_armii_cash.webp';

// TODO: 디자이너 자산 도착 시 import 로 전환 가능. new URL 은 build-safe (없어도 빌드는 통과).
const labelHotIcon  = new URL('../assets/img_label_hot.webp',  import.meta.url).href;
const labelBestIcon = new URL('../assets/img_label_best.webp', import.meta.url).href;

// ── 결제 프로바이더 스위치 ──
// 라이브 채널키 확보 전까지 프로덕션 빌드는 xsolla 경로 유지 (실수 배포 방어).
// 로컬 dev 서버는 포트원(테스트 채널)으로 동작. 프로덕션을 포트원으로 전환하려면
// .env 에 VITE_PAYMENT_PROVIDER=portone 설정 후 빌드 (+ functions PORTONE_LIVE_MODE=true).
const PAYMENT_PROVIDER = import.meta.env.VITE_PAYMENT_PROVIDER
    || (import.meta.env.DEV ? 'portone' : 'xsolla');

// gem_packages 기본 수량 (보너스 산출용). sku 말미 숫자와 동일.
const BASE_GEM_BY_SKU = {
    gem_10: 10,
    gem_50: 50,
    gem_100: 100,
    gem_300: 300,
    gem_500: 500,
};

// 라벨 — 텍스트는 i18n 으로 주입. icon 만 정적.
const LABEL_CONFIG = {
    popular:    { mod: 'hot',  icon: labelHotIcon,  textKey: 'shopLabelHot'  },
    best_value: { mod: 'best', icon: labelBestIcon, textKey: 'shopLabelBest' },
};

// 강조 카드(popular / best_value) 에 떠다니는 스파클 3개
const SPARKLES_HTML = `
    <span class="sparkle-group" aria-hidden="true">
        <span class="sparkle sparkle-1"></span>
        <span class="sparkle sparkle-2"></span>
        <span class="sparkle sparkle-3"></span>
    </span>
`;

// gemAmount 구간별 아이콘 크기 (시각적 차별화)
function gemIconSize(gemAmount) {
    if (gemAmount >= 500) return 56;
    if (gemAmount >= 300) return 48;
    if (gemAmount >= 100) return 40;
    if (gemAmount >= 50)  return 34;
    return 28;
}

// ── 성인 확인 모달 — Xsolla 호출 직전에 한 번 띄움 ──
let _adultModalEl = null;

function ensureAdultModal() {
    if (_adultModalEl) return _adultModalEl;
    const wrap = document.createElement('div');
    wrap.className = 'adult-modal-overlay';
    wrap.innerHTML = `
        <div class="adult-modal" role="dialog" aria-modal="true" aria-labelledby="adultModalTitle">
            <h3 id="adultModalTitle" class="adult-modal-title"></h3>
            <p class="adult-modal-desc"></p>
            <div class="adult-modal-refund">
                <div class="adult-modal-refund-title"></div>
                <div class="adult-modal-refund-desc"></div>
                <a class="adult-modal-refund-link" target="_blank" rel="noopener noreferrer"></a>
            </div>
            <div class="adult-modal-actions">
                <button type="button" class="adult-modal-btn no" data-adult-action="no"></button>
                <button type="button" class="adult-modal-btn yes" data-adult-action="yes"></button>
            </div>
        </div>
    `;
    document.body.appendChild(wrap);
    _adultModalEl = wrap;
    return wrap;
}

function showAdultCheck() {
    return new Promise((resolve) => {
        const overlay = ensureAdultModal();
        const lang = getLang();
        // 매번 텍스트 갱신 (언어 토글 후에도 정확)
        overlay.querySelector('.adult-modal-title').textContent = t('shopAdultTitle', lang);
        overlay.querySelector('.adult-modal-desc').textContent  = t('shopAdultDesc',  lang);
        overlay.querySelector('.adult-modal-refund-title').textContent = t('shopRefundNoticeTitle', lang);
        overlay.querySelector('.adult-modal-refund-desc').textContent  = t('shopRefundNoticeDesc',  lang);
        const linkEl = overlay.querySelector('.adult-modal-refund-link');
        linkEl.textContent = t('shopRefundNoticeLink', lang) + ' →';
        linkEl.href = `/terms.html#refund-policy-${lang}`;
        overlay.querySelector('[data-adult-action="no"]').textContent  = t('shopAdultNo',  lang);
        overlay.querySelector('[data-adult-action="yes"]').textContent = t('shopAdultYes', lang);

        overlay.classList.add('show');

        const cleanup = () => {
            overlay.classList.remove('show');
            overlay.removeEventListener('click', onClick);
            document.removeEventListener('keydown', onKey);
        };
        const onClick = (e) => {
            const btn = e.target.closest('[data-adult-action]');
            if (btn) {
                cleanup();
                resolve(btn.dataset.adultAction === 'yes');
                return;
            }
            // 오버레이(빈 영역) 클릭 → 'no' 동일 처리
            if (e.target === overlay) {
                cleanup();
                resolve(false);
            }
        };
        const onKey = (e) => {
            if (e.key === 'Escape') {
                cleanup();
                resolve(false);
            }
        };
        overlay.addEventListener('click', onClick);
        document.addEventListener('keydown', onKey);
    });
}

// i18n helper — translations[lang][key] + {var} 치환
function t(key, lang, params) {
    const dict = translations[lang] || translations.ko || {};
    let text = dict[key] || translations.ko[key] || key;
    if (params) {
        for (const [k, v] of Object.entries(params)) {
            text = text.replaceAll(`{${k}}`, v);
        }
    }
    return text;
}

let _unsubGem = null;
let _currentUid = null;
let _cachedPackages = null;     // 언어 변경 시 fetch 없이 재렌더용

window.addEventListener('DOMContentLoaded', async () => {
    initPageLayout({ header: { showBack: true } });

    // 비로그인 상태에서도 카드는 렌더되어 보이도록 먼저 패키지 로드
    loadPackages().catch(err => {
        console.error('[shop] loadPackages 실패:', err);
        renderPackagesError();
    });

    // 잔액 구독 (로그인 상태에서만)
    onAuthStateChanged(auth, (user) => {
        if (_unsubGem) { _unsubGem(); _unsubGem = null; }

        const balanceEl = document.getElementById('myGem');
        if (!balanceEl) return;

        if (!user) {
            _currentUid = null;
            balanceEl.textContent = '0';
            return;
        }

        _currentUid = user.uid;
        _unsubGem = onSnapshot(getUserRef(user.uid), (snap) => {
            const data = snap.data() || {};
            const gem = typeof data.gem === 'number' ? data.gem : 0;
            balanceEl.textContent = gem.toLocaleString();
        }, (err) => {
            console.error('[shop] gem onSnapshot 오류:', err);
        });
    });

    // 언어 변경 시 카드 재렌더 (lang.js → window.onLanguageChange 콜백 활용)
    window.onLanguageChange = () => {
        if (_cachedPackages) renderPackages(_cachedPackages);
    };

    // 페이지 이탈 시 구독 해제
    window.addEventListener('pagehide', () => {
        if (_unsubGem) { _unsubGem(); _unsubGem = null; }
    });
});

// ── 패키지 로드 & 렌더 ─────────────────────────────────
async function loadPackages() {
    const q = query(
        collection(db, 'gem_packages'),
        where('active', '==', true),
        orderBy('sortOrder', 'asc')
    );
    const snap = await getDocs(q);
    const packages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (DEBUG) console.log('[shop] packages loaded:', packages.length);
    _cachedPackages = packages;
    renderPackages(packages);
}

function renderPackages(packages) {
    const grid = document.getElementById('packageGrid');
    if (!grid) return;

    const lang = getLang();

    if (!packages.length) {
        grid.innerHTML = `<div class="package-empty">${t('shopPkgEmpty', lang)}</div>`;
        return;
    }

    const frag = document.createDocumentFragment();
    const buyTxt = t('shopBuy', lang);

    for (const pkg of packages) {
        const sku = pkg.xsollaSku || pkg.id;
        const gemAmount = Number(pkg.gemAmount) || 0;
        const priceKRW = Number(pkg.priceKRW) || 0;
        const base = BASE_GEM_BY_SKU[sku] ?? gemAmount;
        const bonus = Math.max(0, gemAmount - base);
        const labelKey = pkg.label;
        const labelInfo = labelKey && LABEL_CONFIG[labelKey] ? LABEL_CONFIG[labelKey] : null;
        const name = (pkg.displayName && pkg.displayName[lang]) || (pkg.displayName && pkg.displayName.ko) || `Gem ${gemAmount}`;
        const iconPx = gemIconSize(gemAmount);
        const showSparkles = labelKey === 'popular' || labelKey === 'best_value';

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `package-card${labelKey ? ' has-label ' + labelKey : ''}`;
        card.dataset.sku = sku;
        card.dataset.packageId = pkg.id;
        card.setAttribute('aria-label', t('shopAriaLabel', lang, { name, price: priceKRW.toLocaleString() }));

        // base / bonus 분리 (가격 바로 위에 붙도록 .package-detail 로 통합)
        const baseTxt  = t('shopBase',  lang, { n: base.toLocaleString() });
        const bonusTxt = t('shopBonus', lang, { n: bonus.toLocaleString() });
        const detailHtml = bonus > 0
            ? `<span class="package-detail"><span class="base">${baseTxt}</span><span class="bonus">${bonusTxt}</span></span>`
            : `<span class="package-detail"><span class="base">${baseTxt}</span></span>`;

        const labelMarkup = labelInfo
            ? `<span class="package-label ${labelInfo.mod}">
                   <img src="${labelInfo.icon}" alt="${labelInfo.mod}" class="package-label-icon">
                   <span class="package-label-text">${t(labelInfo.textKey, lang)}</span>
               </span>`
            : '';

        card.innerHTML = `
            ${showSparkles ? SPARKLES_HTML : ''}
            ${labelMarkup}
            <img class="package-icon" src="${gemIcon}" alt="" aria-hidden="true" style="width:${iconPx}px;height:${iconPx}px;">
            <span class="package-amount">${gemAmount.toLocaleString()}</span>
            <span class="package-unit">gem</span>
            ${detailHtml}
            <span class="package-price">₩${priceKRW.toLocaleString()}</span>
            <span class="package-cta">${buyTxt}</span>
        `;
        frag.appendChild(card);
    }

    grid.innerHTML = '';
    grid.appendChild(frag);

    // 재렌더 시 핸들러 중복 방지: 새 grid 노드가 아닌 동일 DOM이라 click 위임은 한 번만 등록되도록 가드
    if (!grid.dataset.clickBound) {
        grid.addEventListener('click', onCardClick);
        grid.dataset.clickBound = '1';
    }
}

function renderPackagesError() {
    const grid = document.getElementById('packageGrid');
    if (grid) {
        grid.innerHTML = `<div class="package-empty">${t('shopPkgError', getLang())}</div>`;
    }
}

// ── 구매 클릭 ─────────────────────────────────────────
async function onCardClick(e) {
    const card = e.target.closest('.package-card');
    if (!card) return;
    const sku = card.dataset.sku;
    if (!sku) return;

    const lang = getLang();

    if (!_currentUid) {
        if (typeof window.showToast === 'function') {
            window.showToast(t('shopLoginRequired', lang));
        }
        try { googleLogin(); } catch (err) { console.error('[shop] login trigger 오류:', err); }
        return;
    }

    // 성인 확인 — 결제 호출 직전에 1회 통과해야 함. No/오버레이/ESC 면 조용히 종료.
    const isAdult = await showAdultCheck();
    if (!isAdult) return;

    if (PAYMENT_PROVIDER === 'portone') {
        const packageId = card.dataset.packageId || sku;
        if (window.PortoneManager && typeof window.PortoneManager.startPurchase === 'function') {
            if (DEBUG) console.log('[shop] startPurchase (portone):', packageId);
            window.PortoneManager.startPurchase(packageId);
        } else {
            console.error('[shop] PortoneManager 미초기화');
            if (typeof window.showToast === 'function') {
                window.showToast(t('shopPayInitError', lang));
            }
        }
        return;
    }

    if (window.XsollaManager && typeof window.XsollaManager.startPurchase === 'function') {
        if (DEBUG) console.log('[shop] startPurchase:', sku);
        window.XsollaManager.startPurchase(sku);
    } else {
        console.error('[shop] XsollaManager 미초기화');
        if (typeof window.showToast === 'function') {
            window.showToast(t('shopPayInitError', lang));
        }
    }
}
