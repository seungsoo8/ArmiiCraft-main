/**
 * 콘텐츠 마이그레이션 스크립트 (일회성)
 *
 * 실행:
 *   node scripts/migrateContent.js [--dry-run]
 *
 * 사전 준비:
 *   1. Firebase Console > 프로젝트 설정 > 서비스 계정에서
 *      "새 비공개 키 생성" → JSON 다운로드
 *   2. 다운로드한 파일을 scripts/serviceAccount.json 으로 저장
 *      (이 파일은 .gitignore에 추가 필수!)
 *
 * 동작:
 *   1. contents/*.js 파일들을 읽어 contentDB로 병합
 *   2. 각 아이템을 Firestore content_items 컬렉션에 업로드
 *   3. content_meta/snapshot 문서에 버전/카운트 기록
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// ── 플래그 파싱 ──
const DRY_RUN = process.argv.includes('--dry-run');

// ── __dirname 대체 (ESM) ──
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Firebase Admin 초기화 ──
if (!DRY_RUN) {
    const serviceAccountPath = join(__dirname, 'serviceAccount.json');
    const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

const db = !DRY_RUN ? admin.firestore() : null;

// ── brand 자동 판별 (tagTop 우선, 없으면 id prefix) ──
function detectBrand(item) {
    const tagTop = item.tagTop;
    if (tagTop === 'Lumidoll') return 'lumi';
    if (tagTop === 'Momolike') return 'momo';
    if (tagTop === 'Armii') return 'armii';

    // Fallback: id prefix
    const id = item.id || '';
    if (id.startsWith('LD')) return 'lumi';
    if (id.startsWith('MD')) return 'momo';
    if (id.startsWith('MM')) return 'momo';
    return 'armii'; // 기본값 (AC 포함)
}

async function main() {
    console.log(`[Migration] ${DRY_RUN ? 'DRY RUN' : 'LIVE'} 모드로 시작`);

    // 콘텐츠 파일 동적 import
    const { db_armii_2025 } = await import('../contents/armii_content_2025.js');
    const { db_armii_2026 } = await import('../contents/armii_content_2026.js');
    const { db_lumi_2026 } = await import('../contents/lumi_content_2026.js');
    const { db_momo_2026 } = await import('../contents/momo_content_2026.js');

    const allItems = {
        ...db_armii_2025,
        ...db_armii_2026,
        ...db_lumi_2026,
        ...db_momo_2026
    };

    const ids = Object.keys(allItems);
    console.log(`[Migration] 총 ${ids.length}개 아이템 처리 예정`);

    if (DRY_RUN) {
        console.log('[Migration] DRY RUN - 실제 업로드 없이 변환 결과만 표시');
        const sample = ids.slice(0, 2);
        sample.forEach(id => {
            const item = allItems[id];
            const brand = detectBrand(item);
            console.log(`\n--- ${id} (brand: ${brand}) ---`);
            console.log(JSON.stringify({ ...item, brand }, null, 2).slice(0, 500) + '...');
        });
        console.log(`\n[Migration] DRY RUN 완료. --dry-run 빼고 실행하면 실제 업로드됩니다.`);
        return;
    }

    // ── 업로드 ──
    const batch = db.batch();
    const now = admin.firestore.FieldValue.serverTimestamp();
    let uploadCount = 0;

    for (const id of ids) {
        const item = allItems[id];
        const brand = detectBrand(id);
        const docRef = db.collection('content_items').doc(id);

        batch.set(docRef, {
            ...item,
            brand,
            createdAt: now,
            updatedAt: now
        });

        uploadCount++;

        // Firestore batch는 최대 500개까지
        if (uploadCount % 400 === 0) {
            await batch.commit();
            console.log(`[Migration] ${uploadCount}개 커밋됨`);
        }
    }

    await batch.commit();

    // 메타데이터 기록
    await db.collection('content_meta').doc('snapshot').set({
        version: Date.now(),
        count: ids.length,
        migratedAt: now
    });

    console.log(`[Migration] 완료: ${uploadCount}개 아이템 + 메타데이터 업로드`);
}

main().catch(err => {
    console.error('[Migration] 오류:', err);
    process.exit(1);
});
