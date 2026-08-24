import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../src/firebase/config.js";
import { pushIfReady } from "../src/firebase/rtdb.js";
import { getTodayString, getLang } from "../src/utils/lang.js";
import { defaultAdDB } from "../data/adData.js";
import { logAdEvent } from "../data/logData.js";
import { getFullAssetUrl, USE_ADSENSE } from "../src/core.js";

// 광고 캐시 TTL (sessionStorage)
const AD_CACHE_TTL = 5 * 60 * 1000; // 5분

// ── 애드센스 슬롯 설정 맵 ──
const AD_SLOT_CONFIG = {
    index_top:     { slot: '6996156673', format: 'auto' },
    index_mid:     { slot: '4232254358', format: 'auto' },
    index_content: { slot: '3768315301', format: 'auto', fluidKey: '-6t+ed+2i-1n-4w', minWidthForFluid: 250 },
    view_bottom:   { slot: '2666627833', format: 'autorelaxed' },
    download_top:  { slot: '5000548726', format: 'auto' },
    download_bot:  { slot: '6338531183', format: 'auto' },
    side_left:     { slot: '6789408587', fixedSize: { width: '160px', height: '600px' } },
    side_right:    { slot: '8842541062', fixedSize: { width: '160px', height: '600px' } },
};

const AD_CLIENT = 'ca-pub-1921644931023742';

// ── 내부 헬퍼 ──

function ensureShimmerStyle() {
    if (document.getElementById('adShimmerStyle')) return;
    const style = document.createElement('style');
    style.id = 'adShimmerStyle';
    style.textContent = `
        @keyframes adShimmer{0%{background-position:-400px 0}100%{background-position:400px 0}}
        .ad-shimmer{width:100%;min-height:100px;border-radius:10px;border:1px solid #f6f6f1;box-sizing:border-box;background:linear-gradient(90deg,#f0f0f0 25%,#e8e8e8 50%,#f0f0f0 75%);background-size:400px 100%;animation:adShimmer 1.2s ease-in-out infinite}
    `;
    document.head.appendChild(style);
}

function ensureAdSenseScript() {
    if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${AD_CLIENT}`;
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
}

function getAdSlotParams(position, containerWidth) {
    const config = AD_SLOT_CONFIG[position];
    if (!config) return { params: '', style: 'display:block; width:100%;' };

    if (config.fixedSize) {
        return {
            params: `data-ad-slot="${config.slot}"`,
            style: `display:inline-block; width:${config.fixedSize.width}; height:${config.fixedSize.height};`,
        };
    }

    let format = config.format;
    let extra = '';

    // index_content: 좁은 컨테이너에서는 fluid 대신 auto
    if (config.fluidKey && containerWidth > 0 && containerWidth >= (config.minWidthForFluid || 0)) {
        format = 'fluid';
        extra = ` data-ad-layout-key="${config.fluidKey}"`;
    }

    return {
        params: `data-ad-slot="${config.slot}" data-ad-format="${format}"${extra}`,
        style: 'display:block; width:100%;',
    };
}

function buildAdSenseHTML(insId, shimmerId, adStyle, adSlotParams, type, btnText) {
    const insTag = `<ins id="${insId}" class="adsbygoogle" style="${adStyle}; position:relative; z-index:2;"
        data-ad-client="${AD_CLIENT}" ${adSlotParams}
        ${adStyle.includes('width:100%') ? 'data-full-width-responsive="true"' : ''}></ins>`;
    const shimmerDiv = `<div id="${shimmerId}" class="ad-shimmer" style="position:absolute;inset:0;z-index:1;"></div>`;
    const sponsoredBadge = `<span style="position: absolute; top: 10px; right: 10px; background: rgba(0, 0, 0, 0.4); color: #fff; padding: 3px 6px; font-size: 10px; border-radius: 4px; z-index: 10; pointer-events: none;">Sponsored</span>`;

    if (type === 'card') {
        return `
            <div class="card-thumb" style="position: relative; border-bottom: 2px solid #eee; margin: 0; width: 100%;">
                ${shimmerDiv}
                ${sponsoredBadge}
                ${insTag}
            </div>
            <div class="card-body" style="flex-grow: 1;">
                <div>
                    <div style="margin-bottom: 10px;">
                        <span class="card-tag">#AD #PROMO</span>
                    </div>
                    <h3 class="card-title">Armii Treasure Box</h3>
                </div>
                <button class="btn-download btn-base btn-md btn-card btn-shiny">${btnText || 'Visit'}</button>
            </div>`;
    }

    return `
        <div style="position:relative;">
            ${shimmerDiv}
            ${insTag}
        </div>`;
}

function pushAdSense(container) {
    const doPush = () => {
        try {
            window.adsbygoogle = window.adsbygoogle || [];
            window.adsbygoogle.push({});
        } catch (e) { /* AdSense push error */ }
    };

    if (container.offsetWidth > 0) {
        doPush();
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && container.offsetWidth > 0) {
            doPush();
            observer.disconnect();
        }
    }, { threshold: 0.01 });
    observer.observe(container);
}

// ── AdManager ──

const AdManager = {
    observeView(target, callback) {
        if (!target || typeof callback !== 'function') return;
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    callback();
                    observer.unobserve(target);
                }
            });
        }, { threshold: 0.1 });
        observer.observe(target);
    },

    initAdSlot(position, containerId, type = 'banner', btnText = '') {
        const container = document.getElementById(containerId);
        if (!container) return;

        let useAdsense = true;
        if (USE_ADSENSE) {
            useAdsense = USE_ADSENSE.GLOBAL && USE_ADSENSE.SLOTS[position] !== false;
        }

        if (!useAdsense) {
            this.loadSelfAd(position, containerId, type, btnText);
            return;
        }

        // 애드센스 경로
        ensureShimmerStyle();
        ensureAdSenseScript();

        const { params: adSlotParams, style: adStyle } = getAdSlotParams(position, container.offsetWidth);
        const insId = `adsense_${position}`;
        const shimmerId = `shimmer_${position}`;

        if (type === 'card') container.style.cursor = 'pointer';
        container.innerHTML = buildAdSenseHTML(insId, shimmerId, adStyle, adSlotParams, type, btnText);

        pushAdSense(container);

        // 화면 노출 시 로그
        this.observeView(container, () => {
            if (typeof logAdEvent === 'function') logAdEvent('view', position);
        });

        // 0.8초 후 폴백 체크
        setTimeout(() => {
            const ins = document.getElementById(insId);
            const shimmer = document.getElementById(shimmerId);
            if (!ins) return;

            const adStatus = ins.getAttribute('data-ad-status');
            const isFilled = adStatus === 'filled' && ins.offsetHeight > 0;
            if (!isFilled) {
                this.loadSelfAd(position, containerId, type, btnText);
            } else if (shimmer) {
                shimmer.remove();
            }
        }, 800);
    },

    detectCountry() {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!tz) return 'ALL';

        const exactMatch = {
            'Asia/Seoul': 'KR', 'Asia/Tokyo': 'JP',
            'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
            'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL',
            'Europe/Warsaw': 'PL', 'Europe/Moscow': 'RU',
        };
        if (exactMatch[tz]) return exactMatch[tz];
        if (tz.startsWith('Europe/')) return 'EU';

        const partialMatch = {
            'Bangkok': 'TH', 'Ho_Chi_Minh': 'VN', 'Singapore': 'SG',
            'Phnom_Penh': 'KH', 'Manila': 'PH', 'Kuala_Lumpur': 'MY',
        };
        for (const [key, code] of Object.entries(partialMatch)) {
            if (tz.includes(key)) return code;
        }
        if (tz.includes('Jakarta') || tz.includes('Makassar') || tz.includes('Jayapura')) return 'ID';

        if (tz.startsWith('America/')) {
            const southAm = ['Sao_Paulo', 'Buenos_Aires', 'Santiago', 'Bogota', 'Lima', 'Caracas', 'Montevideo'];
            return southAm.some(city => tz.includes(city)) ? 'SA' : 'NA';
        }

        return 'ETC';
    },

    getLocalizedValue(data, country) {
        if (!data) return '';
        if (typeof data === 'string') return data;
        return data[country] || data['default'] || Object.values(data)[0] || '';
    },

    async loadSelfAd(position, elementId, type = 'banner', btnText = '', contentId = null, skipDB = false) {
        const userCountry = this.detectCountry();
        const cacheKey = `ad_${position}_${userCountry}_${contentId || 'main'}`;

        // 1. 캐시 확인
        const cachedData = sessionStorage.getItem(cacheKey);
        if (cachedData) {
            try {
                const ad = JSON.parse(cachedData);
                if (ad.timestamp && (Date.now() - ad.timestamp < AD_CACHE_TTL)) {
                    this.renderAd(ad.data, elementId, userCountry);
                    return;
                }
            } catch (e) { /* invalid cache */ }
            sessionStorage.removeItem(cacheKey);
        }

        const today = getTodayString();
        let candidates = [];

        // 2. DB 조회 시도
        if (!skipDB) {
            try {
                const snapshot = await getDocs(query(
                    collection(db, 'ad_campaigns'),
                    where('position', '==', position),
                    where('isActive', '==', true)
                ));
                snapshot.forEach(docSnap => {
                    const data = { ...docSnap.data(), id: docSnap.id };
                    if (this.checkCondition(data, userCountry, contentId, today)) {
                        candidates.push(data);
                    }
                });
            } catch (error) {
                console.warn("Firebase 광고 로드 실패 (기본 광고로 전환):", error);
            }
        }

        // 3. DB에 없으면 로컬 기본 광고 검색
        if (candidates.length === 0 && Array.isArray(defaultAdDB)) {
            defaultAdDB
                .filter(ad => ad.position === position)
                .forEach(data => {
                    if (this.checkCondition(data, userCountry, contentId, today)) {
                        candidates.push(data);
                    }
                });
        }

        // 4. 아무것도 없으면 영역은 유지하고 시각적으로만 숨김 (CLS 방지)
        if (candidates.length === 0) {
            const el = document.getElementById(elementId);
            if (el) {
                el.style.visibility = 'hidden';
                el.style.background = 'transparent';
                el.style.border = 'none';
                el.innerHTML = '';
            }
            return;
        }

        // 5. 가중치 뽑기 & 렌더링
        const selectedAd = this.pickWeightedAd(candidates);

        const isPc = window.innerWidth >= 768;
        const imageUrl = (isPc && selectedAd.pcImageUrl)
            ? getFullAssetUrl(this.getLocalizedValue(selectedAd.pcImageUrl, userCountry))
            : getFullAssetUrl(this.getLocalizedValue(selectedAd.imageUrl, userCountry));

        const adToRender = {
            ...selectedAd,
            imageUrl,
            linkUrl: this.getLocalizedValue(selectedAd.linkUrl, userCountry),
        };

        // 서버 광고만 캐시 (로컬 기본 광고는 캐시 안 함)
        if (!selectedAd.id.startsWith('local_')) {
            sessionStorage.setItem(cacheKey, JSON.stringify({ data: adToRender, timestamp: Date.now() }));
        }

        this.renderAd(adToRender, elementId, userCountry, type, btnText);

        // 통계용 title은 항상 문자열로 (객체일 경우 default나 ko로 fallback)
        const logTitle = (typeof selectedAd.title === 'string')
            ? selectedAd.title
            : (selectedAd.title?.default || selectedAd.title?.ko || selectedAd.id);

        this.observeView(document.getElementById(elementId), () => {
            this.logCampaignView(selectedAd.id, logTitle, userCountry);
            if (typeof logAdEvent === 'function') logAdEvent('view', selectedAd.position);
        });
    },

    checkCondition(data, userCountry, contentId, today) {
        // 날짜 체크
        const toDateStr = (val) => {
            if (!val) return '';
            return typeof val.toDate === 'function' ? val.toDate().toISOString().slice(0, 10) : val;
        };
        const startStr = toDateStr(data.startDate) || '';
        const endStr = toDateStr(data.endDate) || '9999-12-31';
        if (today < startStr || today > endStr) return false;

        // 국가 체크
        const targets = data.targetCountry || ['ALL'];
        if (!targets.includes('ALL') && !targets.includes(userCountry)) return false;

        // 콘텐츠 ID 체크
        const idTargets = data.targetIds || ['ALL'];
        if (contentId) {
            if (!idTargets.includes('ALL') && !idTargets.includes(contentId)) return false;
        } else {
            if (!idTargets.includes('ALL')) return false;
        }

        return true;
    },

    pickWeightedAd(items) {
        const totalWeight = items.reduce((sum, item) => sum + (item.weight || 1), 0);
        let rand = Math.random() * totalWeight;
        for (const item of items) {
            rand -= (item.weight || 1);
            if (rand <= 0) return item;
        }
        return items[0];
    },

    renderAd(ad, elementId, country, type = 'banner', btnText = '') {
        const container = document.getElementById(elementId);
        if (!container) return;

        // 다국어 텍스트 추출 (title이 객체면 현재 언어로, string이면 그대로)
        const lang = getLang();
        const title = this.getLocalizedValue(ad.title, lang) || ad.title || '';
        const desc = this.getLocalizedValue(ad.desc, lang) || '';

        const sponsoredBadge = '<span style="position: absolute; top: 10px; right: 10px; background: rgba(0, 0, 0, 0.4); color: #fff; padding: 3px 6px; font-size: 10px; border-radius: 4px; z-index: 10; pointer-events: none;">Sponsored</span>';

        if (type === 'card') {
            const finalBtnText = btnText || 'Visit NOW';
            container.style.cursor = 'pointer';
            container.style.borderColor = '#eee';
            container.innerHTML = `
                <div class="card-thumb" style="position: relative; border-bottom: 2px solid #eee; margin: 0; width: 100%;">
                    ${sponsoredBadge}
                    <img src="${ad.imageUrl}" alt="${title}" loading="eager" decoding="async" style="width: 100%; height: 100%; object-fit: cover;">
                </div>
                <div class="card-body" style="flex-grow: 1;">
                    <div>
                        <div style="margin-bottom: 10px;"><span class="card-tag">#AD #PROMO</span></div>
                        <h3 class="card-title">${title}</h3>
                        ${desc ? `<p class="card-ad-desc">${desc}</p>` : ''}
                    </div>
                    <button class="btn-download btn-base btn-md btn-card btn-shiny">${finalBtnText}</button>
                </div>`;
            container.onclick = (e) => {
                e.stopPropagation();
                this.onClickAd(ad.id, ad.position, title, country);
                if (ad.linkUrl) window.open(ad.linkUrl, '_blank');
            };
        } else {
            container.style.lineHeight = '0';
            const wrapperId = `ad-wrapper-${elementId}`;
            const linkId = `ad-link-${elementId}`;
            container.innerHTML = `
                <div style="position: relative; width: 100%; height: 100%; overflow: hidden; border-radius: 10px; border: 1px solid #f6f6f1; box-sizing: border-box;" id="${wrapperId}">
                    ${sponsoredBadge}
                    ${ad.linkUrl
                        ? `<a href="${ad.linkUrl}" target="_blank" id="${linkId}" style="display: block; width: 100%; height: 100%;">`
                        : '<div style="width: 100%; height: 100%;">'}
                        <img src="${ad.imageUrl}" alt="${title}" loading="eager" decoding="async"
                            style="width: 100%; height: 100%; object-fit: cover; object-position: center; display: block;">
                    ${ad.linkUrl ? '</a>' : '</div>'}
                </div>`;
            if (ad.linkUrl) {
                const linkEl = document.getElementById(linkId);
                if (linkEl) linkEl.onclick = () => this.onClickAd(ad.id, ad.position, title, country);
            }
        }

        container.style.display = 'flex';
    },

    onClickAd(id, position, title, country = 'ETC') {
        logAdEvent('click', position);
        const today = getTodayString();
        pushIfReady('analytics_buffer', {
            docPath: `campaign_stats/${today}_${id}`,
            fields: {
                campaignId: id, title, date: today,
                clicks: 1,
                regionStats: { [country]: { clicks: 1 } }
            }
        });
    },

    logCampaignView(id, title, country = 'ETC') {
        const today = getTodayString();
        pushIfReady('analytics_buffer', {
            docPath: `campaign_stats/${today}_${id}`,
            fields: {
                campaignId: id, title, date: today,
                views: 1,
                regionStats: { [country]: { views: 1 } }
            }
        });
    }
};

window.AdManager = AdManager;
export { AdManager };
