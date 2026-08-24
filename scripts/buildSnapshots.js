/**
 * 빌드 시점 prerender 스크립트
 *
 * 1. Firestore content_items 전체 fetch (REST API, anonymous read)
 * 2. dist/view.html 템플릿 읽기
 * 3. 각 콘텐츠별로 메타/제목/본문 정적 주입
 * 4. dist/view/{id}.html (정적 path) + functions/view-snapshots/{id}.html (Cloud Function용) 출력
 *
 * 목적: AdSense 크롤러(JS 미실행)가 보는 HTML에 콘텐츠 본문이 있도록 만들어 thin content 판정 회피.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PROJECT_ID = 'armii-a84c1';
const ASSET_DOMAIN = 'https://assets.armiicraft.com/';
const SITE_URL = 'https://www.armiicraft.com';
const ROOT = join(__dirname, '..');
const DIST_DIR = join(ROOT, 'dist');
const VIEW_HTML_PATH = join(DIST_DIR, 'view.html');
const SNAPSHOTS_DIR = join(DIST_DIR, 'view');
const FUNCTIONS_SNAPSHOTS_DIR = join(ROOT, 'functions', 'view-snapshots');
const FUNCTIONS_DEFAULT_VIEW = join(ROOT, 'functions', 'view-default.html');
const SITEMAP_PATH = join(DIST_DIR, 'sitemap.xml');

// ── Sitemap URL 구성 ──
// priority: 메인 1.0, board 0.9, 콘텐츠 0.7, gamelist/faq 0.5, privacy/terms 0.3
const STATIC_URLS = [
    { loc: '/',              changefreq: 'weekly',  priority: '1.0' },
    { loc: '/board.html',    changefreq: 'weekly',  priority: '0.9' },
    { loc: '/gamelist.html', changefreq: 'monthly', priority: '0.5' },
    { loc: '/faq.html',      changefreq: 'monthly', priority: '0.5' },
    { loc: '/privacy.html',  changefreq: 'yearly',  priority: '0.3' },
    { loc: '/terms.html',    changefreq: 'yearly',  priority: '0.3' },
];

// ── Firestore REST API helpers ──

function parseValue(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return parseInt(v.integerValue, 10);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('nullValue' in v) return null;
    if ('mapValue' in v) return parseDoc(v.mapValue.fields || {});
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(parseValue);
    return null;
}

function parseDoc(fields) {
    const o = {};
    for (const [k, v] of Object.entries(fields)) o[k] = parseValue(v);
    return o;
}

async function fetchAllContent() {
    const items = {};
    let pageToken = null;
    let pageCount = 0;
    while (true) {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/content_items`);
        url.searchParams.set('pageSize', '300');
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Firestore fetch failed: ${res.status} ${res.statusText}`);
        const data = await res.json();
        (data.documents || []).forEach(doc => {
            const id = doc.name.split('/').pop();
            items[id] = parseDoc(doc.fields || {});
        });
        pageCount++;
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
    }
    console.log(`[buildSnapshots] Fetched ${Object.keys(items).length} items in ${pageCount} page(s)`);
    return items;
}

// ── Helpers ──

function getImgSrc(imgData, lang = 'ko') {
    if (!imgData) return '';
    if (typeof imgData === 'string') {
        return imgData.startsWith('http') ? imgData : ASSET_DOMAIN + imgData.replace(/^\//, '');
    }
    const p = imgData[lang] || imgData.ko || Object.values(imgData)[0] || '';
    if (!p) return '';
    return p.startsWith('http') ? p : ASSET_DOMAIN + p.replace(/^\//, '');
}

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

const escapeAttr = escapeHtml;

function buildBodyTextBlock(details, lang) {
    const blocks = [];
    details.forEach(sec => {
        const desc = sec?.desc?.[lang] || sec?.desc?.ko || '';
        if (desc) blocks.push(escapeHtml(desc).replace(/\n/g, '<br>'));
    });
    return blocks.join('<br><br>');
}

function buildImagesBlock(details, lang, title) {
    const html = [];
    details.forEach((sec, idx) => {
        const url = getImgSrc(sec?.img, lang);
        if (url) {
            html.push(`<img src="${escapeAttr(url)}" alt="${escapeAttr(title)} - 이미지 ${idx + 1}" loading="lazy">`);
        }
    });
    return html.join('\n');
}

/**
 * dynamicContent 영역 visible HTML — view.js renderContent (3) 섹션과 동일 구조.
 * desc는 admin이 입력한 raw HTML이라 escape 없이 그대로 출력 (runtime view.js와 일치).
 * 첫 이미지에는 fetchpriority=high + loading=eager → LCP 가속.
 */
function buildDynamicContent(item, lang) {
    const title = item.title?.[lang] || item.title?.ko || '';
    const details = Array.isArray(item.details) ? item.details : [];
    if (details.length === 0) return '';

    const blocks = [];
    const ctaTexts = { ko: '유료 도안 보러 가기', en: 'View Premium Version', ja: '有料テンプレートを見る' };
    details.forEach((sec, idx) => {
        const isUpsell = !!sec?.linkedCode;
        const inner = [];
        const url = getImgSrc(sec?.img, lang);
        if (url) {
            const isWebM = url.toLowerCase().endsWith('.webm');
            const isFirst = idx === 0;
            const wrapStyle = 'border-radius:10px; margin-bottom:20px; line-height:0;';
            if (isWebM) {
                const preload = isFirst ? 'metadata' : 'none';
                const srcAttr = isFirst ? `src="${escapeAttr(url)}"` : `data-src="${escapeAttr(url)}"`;
                inner.push(`<div class="skeleton-box" style="${wrapStyle}"><video class="detail-img" style="margin-bottom:0;" autoplay loop muted playsinline preload="${preload}" ${srcAttr}></video></div>`);
            } else {
                const loadAttr = isFirst ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
                inner.push(`<div class="skeleton-box" style="${wrapStyle}"><img class="detail-img" style="margin-bottom:0;" src="${escapeAttr(url)}" alt="${escapeAttr(title)} - ${idx + 1}" ${loadAttr}></div>`);
            }
        }
        const desc = sec?.desc?.[lang] || sec?.desc?.ko || '';
        if (desc) {
            inner.push(`<p class="detail-text">${desc}</p>`);
        }
        if (isUpsell) {
            const ctaText = ctaTexts[lang] || ctaTexts.ko;
            const href = `view.html?id=${encodeURIComponent(sec.linkedCode)}`;
            inner.push(`<a href="${escapeAttr(href)}" class="btn-base btn-md detail-upsell-cta">${escapeHtml(ctaText)}</a>`);
            blocks.push(`<div class="detail-upsell-box">${inner.join('\n')}</div>`);
        } else {
            blocks.push(...inner);
        }
        if (idx < details.length - 1) {
            const mintClass = idx % 2 !== 0 ? ' mint-line' : '';
            blocks.push(`<hr class="section-divider${mintClass}">`);
        }
    });
    return blocks.join('\n');
}

function getYouTubeId(url) {
    if (!url) return null;
    const trimmed = String(url).trim();
    try {
        const u = new URL(trimmed);
        const v = u.searchParams.get('v');
        if (v && v.length === 11) return v;
        if (u.hostname === 'youtu.be') {
            const p = u.pathname.slice(1);
            if (p.length === 11) return p;
        }
    } catch (e) { /* not a URL */ }
    const m = trimmed.match(/(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]{11})/);
    return m ? m[1] : null;
}

function buildYoutubeSection(item, lang) {
    const url = item.youtube?.[lang] || item.youtube?.ko || '';
    if (!url) return '';
    const vId = getYouTubeId(url);
    if (!vId) return '';
    return `<div class="video-container"><iframe src="https://www.youtube.com/embed/${vId}" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
}

function buildNoscriptBody(item) {
    const lang = 'ko';
    const title = item.title?.[lang] || item.title?.ko || '아르미 공작소 무료 도안';
    const tag = item.tag?.[lang] || item.tag?.ko || '';
    const sheetCount = item.sheetCount;
    const details = Array.isArray(item.details) ? item.details : [];
    const imagesHtml = buildImagesBlock(details, lang, title);
    const bodyText = buildBodyTextBlock(details, lang);

    const priceType = item.price?.type || 'free';
    const priceValue = item.price?.value;
    let priceLabel = '무료 다운로드';
    if (priceType === 'point') priceLabel = `${priceValue}P (포인트로 다운로드)`;
    else if (priceType === 'paid') priceLabel = `${priceValue} Gem (Gem으로 다운로드)`;

    return `<noscript>
    <article>
        <header>
            <h1>${escapeHtml(title)}</h1>
            <p><strong>${escapeHtml(tag)}</strong>${sheetCount ? ` &middot; 도안 ${sheetCount}장` : ''} &middot; ${escapeHtml(priceLabel)}</p>
        </header>
        <section>
            ${imagesHtml}
        </section>
        <section>
            <p>${bodyText}</p>
        </section>
        <section>
            <h2>준비물</h2>
            <p>일반적인 종이 만들기에는 A4 용지, 가위, 풀, 풀테이프(양면 테이프), 코팅지(스퀴시 전용) 등이 필요합니다.</p>
        </section>
        <section>
            <h2>만드는 법</h2>
            <ol>
                <li>도안을 실제 크기로 출력합니다 (100% 설정 권장).</li>
                <li>테두리를 따라 정성껏 오려주세요.</li>
                <li>영상 가이드를 참고하여 풀이나 테이프로 조립합니다.</li>
                <li>나만의 개성을 담아 멋진 작품을 완성해보세요!</li>
            </ol>
        </section>
        <section>
            <h2>아르미의 꿀팁</h2>
            <p>코팅지가 없다면, 투명 테이프를 붙여 코팅해도 좋아요. 코팅을 하면 떼었다 붙이며 훨씬 오래 가지고 놀 수 있답니다!</p>
        </section>
        <footer>
            <p>본 사이트의 모든 도안은 저작권법의 보호를 받습니다. 무단 복제, 재배포, 판매 및 상업적 이용은 금지됩니다.</p>
            <p><a href="${SITE_URL}/">아르미 공작소 홈으로</a></p>
        </footer>
    </article>
</noscript>`;
}

function generateIntro(title, tag, details) {
    const firstDesc = details?.[0]?.desc?.ko || '';
    const cleanDesc = firstDesc.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (cleanDesc) {
        return `${title} - ${tag ? tag + ' ' : ''}프린트해서 바로 만드는 무료 종이 도안. ${cleanDesc}${cleanDesc.length >= 80 ? '...' : ''} Armii Craft에서 다운로드하세요.`;
    }
    return `${title} - ${tag ? tag + ' ' : ''}프린트해서 바로 만드는 무료 종이 도안을 Armii Craft에서 다운로드하세요.`;
}

function transform(template, item, id) {
    const lang = 'ko';
    const title = item.title?.[lang] || item.title?.ko || '아르미 공작소 무료 도안';
    const tag = item.tag?.[lang] || item.tag?.ko || '';
    const details = Array.isArray(item.details) ? item.details : [];
    const intro = generateIntro(title, tag, details);
    const ogImage = getImgSrc(item.img, lang) || `${ASSET_DOMAIN}armii/og-image.webp`;
    const pageUrl = `${SITE_URL}/view.html?id=${encodeURIComponent(id)}`;
    const siteName = 'Armii Craft';
    const fullTitle = `${title} - ${siteName}`;

    let html = template;

    html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(fullTitle)}</title>`);
    html = html.replace(/(<meta\s+name="description"\s+content=")[^"]*("\s*\/?>)/, `$1${escapeAttr(intro)}$2`);
    html = html.replace(/(<meta\s+property="og:title"\s+content=")[^"]*("\s*\/?>)/, `$1${escapeAttr(fullTitle)}$2`);
    html = html.replace(/(<meta\s+property="og:description"\s+content=")[^"]*("\s*\/?>)/, `$1${escapeAttr(intro)}$2`);
    html = html.replace(/(<meta\s+property="og:url"\s+content=")[^"]*("\s*\/?>)/, `$1${escapeAttr(pageUrl)}$2`);
    html = html.replace(/(<meta\s+property="og:image"\s+content=")[^"]*("\s*\/?>)/, `$1${escapeAttr(ogImage)}$2`);
    html = html.replace(/(<link\s+rel="canonical"\s+href=")[^"]*("\s*\/?>)/, `$1${escapeAttr(pageUrl)}$2`);

    html = html.replace(
        /(<h1\s+id="detailTitle"[^>]*>)[\s\S]*?(<\/h1>)/,
        `$1${escapeHtml(title)}$2`
    );
    html = html.replace(
        /(<p\s+id="detailIntro"[^>]*>)[\s\S]*?(<\/p>)/,
        `$1${escapeHtml(intro)}$2`
    );
    html = html.replace(
        /(<span\s+id="detailTag"[^>]*>)[\s\S]*?(<\/span>)/,
        `$1${escapeHtml(tag)}$2`
    );

    const ldData = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        'name': title,
        'headline': title,
        'description': intro,
        'url': pageUrl,
        'image': ogImage,
        'inLanguage': 'ko',
        'publisher': {
            '@type': 'Organization',
            'name': siteName,
            'url': SITE_URL + '/',
            'logo': {
                '@type': 'ImageObject',
                'url': `${ASSET_DOMAIN}armii/og-image.webp`
            }
        },
        'mainEntityOfPage': pageUrl
    };
    const ldScript = `<script type="application/ld+json">${JSON.stringify(ldData)}</script>`;
    if (/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/.test(html)) {
        html = html.replace(
            /<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/,
            ldScript
        );
    } else {
        html = html.replace('</head>', `${ldScript}\n</head>`);
    }

    // 옵션 D: 클라이언트가 추가 fetch 없이 사용할 수 있도록 인라인 데이터 주입.
    // </script> 시퀀스가 JSON 안에 박혀 스크립트 컨텍스트를 깨지 않도록 < 만 안전하게 이스케이프.
    const initialData = { ...item, id };
    const initialJson = JSON.stringify(initialData).replace(/</g, '\\u003c');
    const initialScript = `<script>window.__INITIAL_VIEW__=${initialJson};</script>`;
    html = html.replace('</head>', `${initialScript}\n</head>`);

    // 옵션 E: LCP 이미지 preload (img 태그보다 빠르게 다운로드 시작)
    const firstImgUrl = details?.[0]?.img ? getImgSrc(details[0].img, lang) : '';
    if (firstImgUrl && !firstImgUrl.toLowerCase().endsWith('.webm')) {
        const preloadLink = `<link rel="preload" as="image" href="${escapeAttr(firstImgUrl)}" fetchpriority="high">`;
        html = html.replace('</head>', `${preloadLink}\n</head>`);
    }

    // 옵션 E: dynamicContent를 visible HTML로 출력 (idempotent 처리용 data-ssr-rendered 마킹)
    const dynamicHtml = buildDynamicContent(item, lang);
    html = html.replace(
        /(<div\s+id="dynamicContent")([^>]*>)([\s\S]*?)(<\/div>)/,
        `$1 data-ssr-rendered="${lang}"$2${dynamicHtml}$4`
    );

    // 옵션 E: youtubeSection도 SSR
    const ytHtml = buildYoutubeSection(item, lang);
    if (ytHtml) {
        html = html.replace(
            /(<div\s+id="youtubeSection")([^>]*>)([\s\S]*?)(<\/div>)/,
            `$1 data-ssr-rendered="${lang}"$2${ytHtml}$4`
        );
    }

    // noscript: 시각 영역 외 추가 SEO 컨텍스트. dynamicContent와 별도로 body 끝에 추가.
    const noscript = buildNoscriptBody(item);
    html = html.replace('</body>', `${noscript}\n</body>`);

    return html;
}

function ensureDir(dir) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

// ── Sitemap 생성 ──

function today() {
    return new Date().toISOString().slice(0, 10);
}

function parseLastmod(updatedAt) {
    if (!updatedAt) return today();
    const s = String(updatedAt);
    // Firestore timestamp ISO 형식 ("2026-04-16T04:45:00.746Z") 또는 YYYY-MM-DD
    const match = s.match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : today();
}

function buildSitemap(items) {
    const lines = [];
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');

    // 정적 페이지
    lines.push('  <!-- Static Pages -->');
    for (const p of STATIC_URLS) {
        lines.push('  <url>');
        lines.push(`    <loc>${SITE_URL}${p.loc}</loc>`);
        lines.push(`    <lastmod>${today()}</lastmod>`);
        lines.push(`    <changefreq>${p.changefreq}</changefreq>`);
        lines.push(`    <priority>${p.priority}</priority>`);
        lines.push('  </url>');
    }

    // 콘텐츠 페이지 (ID 기준 정렬, hide:true 제외 — Google에 색인 권유 안 함)
    lines.push('  <!-- Content Pages -->');
    const ids = Object.keys(items).sort().filter(id => items[id].hide !== true);
    for (const id of ids) {
        const lastmod = parseLastmod(items[id].updatedAt);
        lines.push(
            `  <url><loc>${SITE_URL}/view.html?id=${encodeURIComponent(id)}</loc>` +
            `<lastmod>${lastmod}</lastmod>` +
            `<changefreq>monthly</changefreq>` +
            `<priority>0.7</priority></url>`
        );
    }

    lines.push('</urlset>');
    return { xml: lines.join('\n') + '\n', contentCount: ids.length };
}

function cleanDir(dir) {
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir)) {
        if (f.endsWith('.html')) unlinkSync(join(dir, f));
    }
}

(async () => {
    if (!existsSync(VIEW_HTML_PATH)) {
        console.error(`[buildSnapshots] dist/view.html not found. Run 'vite build' first.`);
        process.exit(1);
    }
    const template = readFileSync(VIEW_HTML_PATH, 'utf-8');

    const items = await fetchAllContent();
    const ids = Object.keys(items);

    ensureDir(SNAPSHOTS_DIR);
    ensureDir(FUNCTIONS_SNAPSHOTS_DIR);
    cleanDir(SNAPSHOTS_DIR);
    cleanDir(FUNCTIONS_SNAPSHOTS_DIR);

    writeFileSync(FUNCTIONS_DEFAULT_VIEW, template);

    let success = 0, fail = 0;
    for (const id of ids) {
        try {
            const html = transform(template, items[id], id);
            writeFileSync(join(SNAPSHOTS_DIR, `${id}.html`), html);
            writeFileSync(join(FUNCTIONS_SNAPSHOTS_DIR, `${id}.html`), html);
            success++;
        } catch (e) {
            console.warn(`[buildSnapshots] ${id} failed: ${e.message}`);
            fail++;
        }
    }
    console.log(`[buildSnapshots] Done: ${success} ok, ${fail} fail`);

    // sitemap.xml 생성 (dist/sitemap.xml 덮어쓰기) — hide:true 도큐는 sitemap에서 제외
    const { xml: sitemap, contentCount } = buildSitemap(items);
    writeFileSync(SITEMAP_PATH, sitemap);
    const hiddenCount = ids.length - contentCount;
    console.log(`[buildSnapshots] sitemap.xml written: ${STATIC_URLS.length} static + ${contentCount} content URLs${hiddenCount ? ` (${hiddenCount} hidden excluded)` : ''}`);
})().catch(e => {
    console.error('[buildSnapshots] Fatal:', e);
    process.exit(1);
});
