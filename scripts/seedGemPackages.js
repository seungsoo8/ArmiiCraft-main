/**
 * gem_packages 컬렉션 시드 (일회성)
 *
 * 실행:
 *   node scripts/seedGemPackages.js
 *
 * 5개 문서(gem_10 / gem_50 / gem_100 / gem_300 / gem_500)를
 * gem_packages/{sku} 경로에 덮어쓰기로 생성한다.
 * 초기화 관례는 surveyPricing.js 와 동일 (serviceAccount.json 우선, 없으면 ADC).
 */

import admin from 'firebase-admin';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function readProjectId() {
    try {
        const rc = JSON.parse(readFileSync(join(__dirname, '..', '.firebaserc'), 'utf8'));
        return rc.projects?.default || null;
    } catch (_) { return null; }
}

function initAdmin() {
    const saPath = join(__dirname, 'serviceAccount.json');
    if (existsSync(saPath)) {
        const serviceAccount = JSON.parse(readFileSync(saPath, 'utf8'));
        admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
        console.log('(init) serviceAccount.json 사용');
        return;
    }
    const projectId = readProjectId();
    admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: projectId || undefined,
    });
    console.log(`(init) applicationDefault() 사용, projectId=${projectId}`);
}

initAdmin();
const db = admin.firestore();

// ── 시드 데이터 ─────────────────────────────────────────
const PACKAGES = [
    { sku: 'gem_10',  gemAmount: 10,  priceKRW: 1000,  sortOrder: 1, label: null,
      displayName: { ko: '젬 10개',  en: '10 Gems',  ja: 'ジェム10個'  } },
    { sku: 'gem_50',  gemAmount: 52,  priceKRW: 5000,  sortOrder: 2, label: null,
      displayName: { ko: '젬 50개',  en: '50 Gems',  ja: 'ジェム50個'  } },
    { sku: 'gem_100', gemAmount: 107, priceKRW: 10000, sortOrder: 3, label: 'popular',
      displayName: { ko: '젬 100개', en: '100 Gems', ja: 'ジェム100個' } },
    { sku: 'gem_300', gemAmount: 330, priceKRW: 30000, sortOrder: 4, label: null,
      displayName: { ko: '젬 300개', en: '300 Gems', ja: 'ジェム300個' } },
    { sku: 'gem_500', gemAmount: 560, priceKRW: 50000, sortOrder: 5, label: 'best_value',
      displayName: { ko: '젬 500개', en: '500 Gems', ja: 'ジェム500個' } },
];

async function main() {
    console.log(`\n=== gem_packages seed (${PACKAGES.length}개) ===\n`);
    const t0 = Date.now();

    for (const p of PACKAGES) {
        const payload = {
            xsollaSku: p.sku,
            gemAmount: p.gemAmount,
            priceKRW: p.priceKRW,
            active: true,
            country: 'KR',
            returnUrl: 'https://armiicraft.com/mypage.html',
            displayName: p.displayName,
            sortOrder: p.sortOrder,
            label: p.label,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        await db.doc(`gem_packages/${p.sku}`).set(payload);
        const labelStr = p.label ? ` [${p.label}]` : '';
        console.log(`  ✓ gem_packages/${p.sku.padEnd(8)} gem=${String(p.gemAmount).padStart(3)} krw=${String(p.priceKRW).padStart(5)} sort=${p.sortOrder}${labelStr}`);
    }

    console.log(`\n✅ 시드 완료 (elapsed: ${Date.now() - t0}ms)\n`);
}

main()
    .then(() => process.exit(0))
    .catch(err => {
        console.error('\n[ERROR]', err);
        process.exit(1);
    });
