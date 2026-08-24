/**
 * 기존 Firestore content_items의 brand 필드 복구
 * - tagTop 기반으로 올바른 brand 판별
 *
 * 실행:
 *   node scripts/fixBrand.js [--dry-run]
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const DRY_RUN = process.argv.includes('--dry-run');

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const serviceAccount = JSON.parse(
    readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8')
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

function detectBrand(item) {
    const tagTop = item.tagTop;
    if (tagTop === 'Lumidoll') return 'lumi';
    if (tagTop === 'Momolike') return 'momo';
    if (tagTop === 'Armii') return 'armii';

    const id = item.id || '';
    if (id.startsWith('LD')) return 'lumi';
    if (id.startsWith('MD')) return 'momo';
    if (id.startsWith('MM')) return 'momo';
    return 'armii';
}

async function main() {
    console.log(`[FixBrand] ${DRY_RUN ? 'DRY RUN' : 'LIVE'} 모드로 시작`);

    const snapshot = await db.collection('content_items').get();
    let fixedCount = 0;
    let unchangedCount = 0;

    for (const doc of snapshot.docs) {
        const item = doc.data();
        const correctBrand = detectBrand(item);

        if (item.brand !== correctBrand) {
            console.log(`[FixBrand] ${doc.id}: ${item.brand} → ${correctBrand} (tagTop: ${item.tagTop})`);
            if (!DRY_RUN) {
                await db.collection('content_items').doc(doc.id).set(
                    { brand: correctBrand },
                    { merge: true }
                );
            }
            fixedCount++;
        } else {
            unchangedCount++;
        }
    }

    // 변경이 있으면 content_meta version 업데이트
    if (fixedCount > 0 && !DRY_RUN) {
        await db.collection('content_meta').doc('snapshot').set({
            version: Date.now(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.log('[FixBrand] content_meta version 갱신 (클라이언트 캐시 무효화용)');
    }

    console.log(`\n[FixBrand] 완료: ${fixedCount}개 수정, ${unchangedCount}개 정상`);
    if (DRY_RUN) console.log('[FixBrand] DRY RUN — 실제 변경 없음.');
}

main().catch(err => {
    console.error('[FixBrand] 오류:', err);
    process.exit(1);
});
