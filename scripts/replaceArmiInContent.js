/**
 * Firestore content_items 안의 일본어 'アルミ' → 'アルミィ' 일괄 치환
 *
 * 실행:
 *   node scripts/replaceArmiInContent.js --dry-run     # 변경될 곳 미리 확인
 *   node scripts/replaceArmiInContent.js               # 실제 적용
 *
 * 동작:
 *   1. content_items 전체 순회
 *   2. 각 문서를 deep walk → 모든 문자열 필드에서 'アルミ'(but not 'アルミィ') 매칭
 *   3. 매칭된 문자열을 'アルミィ'로 치환 (기존 'アルミィ'는 'アルミィィ'로 깨지지 않게 negative lookahead)
 *   4. 변경된 문서만 set(merge:true)로 업데이트
 *   5. 변경 발생 시 content_meta/snapshot.version = Date.now() bump (클라이언트 캐시 무효화)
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

// アルミ(?!ィ) → アルミ 뒤에 ィ가 붙어있지 않은 경우만 매치 (アルミィ 보존)
const PATTERN = /アルミ(?!ィ)/g;

/**
 * 객체/배열을 깊이 순회하면서 문자열 필드에 PATTERN 적용.
 * 변경된 경로 목록 반환 (e.g. 'details[2].desc.ja').
 */
function deepReplace(node, path = '') {
    const changes = [];
    if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
            const v = node[i];
            if (typeof v === 'string') {
                if (PATTERN.test(v)) {
                    PATTERN.lastIndex = 0;                  // /g 상태 리셋
                    const replaced = v.replace(PATTERN, 'アルミィ');
                    if (replaced !== v) {
                        node[i] = replaced;
                        changes.push(`${path}[${i}]`);
                    }
                }
            } else if (v && typeof v === 'object') {
                changes.push(...deepReplace(v, `${path}[${i}]`));
            }
        }
    } else if (node && typeof node === 'object') {
        for (const k of Object.keys(node)) {
            const v = node[k];
            if (typeof v === 'string') {
                if (PATTERN.test(v)) {
                    PATTERN.lastIndex = 0;
                    const replaced = v.replace(PATTERN, 'アルミィ');
                    if (replaced !== v) {
                        node[k] = replaced;
                        changes.push(path ? `${path}.${k}` : k);
                    }
                }
            } else if (v && typeof v === 'object') {
                changes.push(...deepReplace(v, path ? `${path}.${k}` : k));
            }
        }
    }
    return changes;
}

async function main() {
    console.log(`[ReplaceArmi] ${DRY_RUN ? 'DRY RUN' : 'LIVE'} 모드 시작`);

    const snapshot = await db.collection('content_items').get();
    let fixedCount = 0;
    let unchangedCount = 0;
    let totalReplacements = 0;

    for (const doc of snapshot.docs) {
        const item = doc.data();
        const changes = deepReplace(item);

        if (changes.length > 0) {
            console.log(`[ReplaceArmi] ${doc.id}: ${changes.length}건 — ${changes.join(', ')}`);
            totalReplacements += changes.length;
            if (!DRY_RUN) {
                await db.collection('content_items').doc(doc.id).set(item, { merge: true });
            }
            fixedCount++;
        } else {
            unchangedCount++;
        }
    }

    console.log(`\n[ReplaceArmi] 문서 ${fixedCount}개 수정 / ${unchangedCount}개 정상, 총 ${totalReplacements}건 치환`);

    // 변경이 있고 LIVE 모드면 content_meta version bump → 클라이언트 캐시 무효화
    if (fixedCount > 0 && !DRY_RUN) {
        await db.collection('content_meta').doc('snapshot').set({
            version: Date.now(),
        }, { merge: true });
        console.log('[ReplaceArmi] content_meta version 갱신 (클라이언트 캐시 무효화)');
    }

    if (DRY_RUN) console.log('[ReplaceArmi] DRY RUN — 실제 변경 없음. --dry-run 빼고 다시 실행하세요.');
}

main().catch(err => {
    console.error('[ReplaceArmi] 오류:', err);
    process.exit(1);
});
