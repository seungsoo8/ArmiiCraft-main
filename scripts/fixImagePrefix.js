/**
 * 이미지 경로에 brand prefix가 빠진 콘텐츠를 자동 복구
 *
 * 실행:
 *   node scripts/fixImagePrefix.js [--dry-run]
 *
 * 동작:
 *   1. content_items 전체 순회
 *   2. brand 필드 기준으로 올바른 prefix 판별
 *   3. img / details[].img / files[].url 경로에 prefix 없으면 자동 추가
 *   4. 수정된 문서만 Firestore에 업데이트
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

const BRAND_PREFIX = {
    armii: 'armii/',
    lumi: 'Lumidolls/',
    momo: 'Momolike/'
};

function ensurePrefix(val, prefix) {
    if (!val || typeof val !== 'string') return val;
    if (val.startsWith('http')) return val;
    if (val.startsWith(prefix)) return val;
    // 다른 prefix가 이미 붙어있으면 건드리지 않음
    if (val.includes('/')) return val;
    return prefix + val;
}

function fixLangObject(obj, prefix) {
    if (!obj || typeof obj !== 'object') return obj;
    const fixed = {};
    for (const k of Object.keys(obj)) {
        fixed[k] = ensurePrefix(obj[k], prefix);
    }
    return fixed;
}

function fixItem(item) {
    const brand = item.brand || 'armii';
    const prefix = BRAND_PREFIX[brand] || 'armii/';
    const changes = [];

    // img 필드
    if (item.img) {
        const newImg = fixLangObject(item.img, prefix);
        if (JSON.stringify(newImg) !== JSON.stringify(item.img)) {
            changes.push('img');
            item.img = newImg;
        }
    }

    // details 배열
    if (Array.isArray(item.details)) {
        item.details.forEach((d, i) => {
            if (d.img) {
                const newDImg = fixLangObject(d.img, prefix);
                if (JSON.stringify(newDImg) !== JSON.stringify(d.img)) {
                    changes.push(`details[${i}].img`);
                    d.img = newDImg;
                }
            }
        });
    }

    // files 배열
    if (Array.isArray(item.files)) {
        item.files.forEach((f, i) => {
            if (typeof f.url === 'string') {
                const newUrl = ensurePrefix(f.url, prefix);
                if (newUrl !== f.url) {
                    changes.push(`files[${i}].url`);
                    f.url = newUrl;
                }
            } else if (f.url && typeof f.url === 'object') {
                const newUrl = fixLangObject(f.url, prefix);
                if (JSON.stringify(newUrl) !== JSON.stringify(f.url)) {
                    changes.push(`files[${i}].url`);
                    f.url = newUrl;
                }
            }
        });
    }

    return { changes, item };
}

async function main() {
    console.log(`[Fix] ${DRY_RUN ? 'DRY RUN' : 'LIVE'} 모드로 시작`);

    const snapshot = await db.collection('content_items').get();
    let fixedCount = 0;
    let unchangedCount = 0;

    for (const doc of snapshot.docs) {
        const item = doc.data();
        const { changes } = fixItem(item);

        if (changes.length > 0) {
            console.log(`[Fix] ${doc.id} (${item.brand}): ${changes.join(', ')}`);
            if (!DRY_RUN) {
                await db.collection('content_items').doc(doc.id).set(item, { merge: true });
            }
            fixedCount++;
        } else {
            unchangedCount++;
        }
    }

    console.log(`\n[Fix] 완료: ${fixedCount}개 수정, ${unchangedCount}개 정상`);
    if (DRY_RUN) console.log('[Fix] DRY RUN 모드 — 실제 변경 없음. --dry-run 빼고 다시 실행하세요.');
}

main().catch(err => {
    console.error('[Fix] 오류:', err);
    process.exit(1);
});
