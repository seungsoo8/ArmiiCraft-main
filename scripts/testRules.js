/**
 * Firestore Rules 자동 검증 스크립트 (방법 B)
 *
 * @firebase/rules-unit-testing을 사용해 시드된 admin 4명 + 비인증 + 일반 유저로
 * Firestore 접근을 시도하여 firestore.rules가 권한별로 정확히 동작하는지 확인.
 *
 * 사전 조건:
 *   1. 터미널 A:  npm run emulators
 *   2. 터미널 B:  npm run emulators:seed
 *   3. 터미널 B:  node scripts/testRules.js   (또는 npm run test:rules)
 *
 * 안전장치:
 *   - FIRESTORE_EMULATOR_HOST 미설정이면 중단 (프로덕션 사고 방지)
 *   - 시드(admins/super_test) 누락 시 안내 후 중단
 *
 * 주의:
 *   initializeTestEnvironment는 emulator의 rules를 firestore.rules 파일 내용으로
 *   덮어쓴다. 동일 파일이라 영향 없음. 데이터는 보존된다 (clearFirestore 호출 안 함).
 */

import { readFileSync } from 'node:fs';
import {
    initializeTestEnvironment,
    assertSucceeds,
    assertFails,
} from '@firebase/rules-unit-testing';
import {
    doc,
    setDoc,
    deleteDoc,
    getDoc,
    getDocs,
    collection,
    query,
    limit,
} from 'firebase/firestore';

// ── 안전장치: Emulator 환경변수 ──
if (!process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('❌ FIRESTORE_EMULATOR_HOST 환경변수가 없습니다.');
    console.error('');
    console.error('   올바른 순서:');
    console.error('     터미널 A:  npm run emulators');
    console.error('     터미널 B:  npm run emulators:seed   (최초 1회)');
    console.error('     터미널 B:  node scripts/testRules.js');
    process.exit(1);
}

const [emuHost, emuPortStr] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const emuPort = Number(emuPortStr);
const PROJECT_ID = 'armii-a84c1';

console.log(`✓ Emulator 연결: ${emuHost}:${emuPort}`);
console.log(`✓ Project ID:    ${PROJECT_ID}\n`);

// ── 테스트 환경 초기화 ──
const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
        host: emuHost,
        port: emuPort,
        rules: readFileSync('firestore.rules', 'utf8'),
    },
});

// ── 시드 확인 (security rules 우회로 admins/super_test 존재 확인) ──
let seedOk = false;
await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const snap = await getDoc(doc(db, 'admins', 'super_test'));
    seedOk = snap.exists();
});

if (!seedOk) {
    console.error('❌ 시드 데이터(admins/super_test)를 찾을 수 없습니다.');
    console.error('   먼저 실행: npm run emulators:seed');
    await testEnv.cleanup();
    process.exit(1);
}
console.log('✓ 시드 확인 (admins/super_test 존재)\n');

// ── 컨텍스트 헬퍼 ──
function ctxDb(uid) {
    return uid === null
        ? testEnv.unauthenticatedContext().firestore()
        : testEnv.authenticatedContext(uid).firestore();
}

// ── 테스트 러너 ──
const results = [];

async function runTest(group, name, expected, action) {
    const fullName = `[${group}] ${name}`;
    try {
        if (expected === 'SUCCESS') {
            await assertSucceeds(action());
        } else {
            await assertFails(action());
        }
        results.push({ group, name, status: 'PASS' });
        console.log(`  \x1b[32m✓\x1b[0m ${name}`);
    } catch (err) {
        results.push({ group, name, status: 'FAIL', error: err.message });
        console.log(`  \x1b[31m✗\x1b[0m ${name}`);
        console.log(`      → ${err.message.split('\n')[0]}`);
    }
}

// ────────────────────────────────────────────────────────
// 테스트 케이스 18개
// ────────────────────────────────────────────────────────

// ── super_test (isSuper=true) ──
console.log('── super_test (isSuper=true) ──');
{
    const db = ctxDb('super_test');
    await runTest('super', 'content_items write', 'SUCCESS', () =>
        setDoc(doc(db, 'content_items', 'rules_test_super'), { test: true }),
    );
    await runTest('super', 'ad_campaigns write', 'SUCCESS', () =>
        setDoc(doc(db, 'ad_campaigns', 'rules_test_super'), { test: true }),
    );
    await runTest('super', 'content_meta write', 'SUCCESS', () =>
        setDoc(doc(db, 'content_meta', 'rules_test_super'), { test: true }),
    );
    await runTest('super', 'admin_logs read (collection)', 'SUCCESS', () =>
        getDocs(query(collection(db, 'admin_logs'), limit(1))),
    );
}

// ── content_test (permissions=['content']) ──
console.log("\n── content_test (permissions=['content']) ──");
{
    const db = ctxDb('content_test');
    await runTest('content', 'content_items write', 'SUCCESS', () =>
        setDoc(doc(db, 'content_items', 'rules_test_c'), { test: true }),
    );
    await runTest('content', 'content_meta write', 'SUCCESS', () =>
        setDoc(doc(db, 'content_meta', 'rules_test_c'), { test: true }),
    );
    await runTest('content', 'ad_campaigns write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'ad_campaigns', 'rules_test_c'), { test: true }),
    );
    await runTest('content', 'admin_logs read (denied, not super)', 'FAIL', () =>
        getDocs(query(collection(db, 'admin_logs'), limit(1))),
    );
}

// ── ad_test (permissions=['ad']) ──
console.log("\n── ad_test (permissions=['ad']) ──");
{
    const db = ctxDb('ad_test');
    await runTest('ad', 'ad_campaigns write', 'SUCCESS', () =>
        setDoc(doc(db, 'ad_campaigns', 'rules_test_a'), { test: true }),
    );
    await runTest('ad', 'content_items write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'content_items', 'rules_test_a'), { test: true }),
    );
    await runTest('ad', 'content_meta write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'content_meta', 'rules_test_a'), { test: true }),
    );
    await runTest('ad', 'admin_logs read (denied, not super)', 'FAIL', () =>
        getDocs(query(collection(db, 'admin_logs'), limit(1))),
    );
}

// ── user_test (permissions=['user']) ──
console.log("\n── user_test (permissions=['user']) ──");
{
    const db = ctxDb('user_test');
    await runTest('user', 'content_items write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'content_items', 'rules_test_u'), { test: true }),
    );
    await runTest('user', 'ad_campaigns write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'ad_campaigns', 'rules_test_u'), { test: true }),
    );
    await runTest('user', 'admin_logs read (denied, not super)', 'FAIL', () =>
        getDocs(query(collection(db, 'admin_logs'), limit(1))),
    );
}

// ── unauthenticated ──
console.log('\n── unauthenticated ──');
{
    const db = ctxDb(null);
    await runTest('anon', 'content_items write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'content_items', 'rules_test_anon'), { test: true }),
    );
    await runTest('anon', 'content_items read (public)', 'SUCCESS', () =>
        getDocs(query(collection(db, 'content_items'), limit(1))),
    );
}

// ── regular_user_001 (인증되었지만 admin 아님) ──
console.log('\n── regular_user_001 (non-admin authenticated) ──');
{
    const db = ctxDb('regular_user_001');
    await runTest('regular', 'content_items write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'content_items', 'rules_test_reg'), { test: true }),
    );
    await runTest('regular', 'ad_campaigns write (denied)', 'FAIL', () =>
        setDoc(doc(db, 'ad_campaigns', 'rules_test_reg'), { test: true }),
    );
}

// ── 테스트 문서 정리 (security rules 우회) ──
await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ids = [
        'rules_test_super',
        'rules_test_c',
        'rules_test_a',
        'rules_test_u',
        'rules_test_anon',
        'rules_test_reg',
    ];
    const colls = ['content_items', 'content_meta', 'ad_campaigns'];
    for (const coll of colls) {
        for (const id of ids) {
            try {
                await deleteDoc(doc(db, coll, id));
            } catch {
                // ignore — 존재하지 않으면 그냥 통과
            }
        }
    }
});

// ── 요약 ──
const pass = results.filter((r) => r.status === 'PASS').length;
const fail = results.filter((r) => r.status === 'FAIL').length;
const total = results.length;

console.log('\n' + '═'.repeat(50));
console.log(`Total:  ${total}`);
console.log(`\x1b[32mPassed: ${pass}\x1b[0m`);
console.log(`${fail > 0 ? '\x1b[31m' : ''}Failed: ${fail}\x1b[0m`);
console.log('═'.repeat(50));

if (fail > 0) {
    console.log('\n실패한 테스트:');
    results
        .filter((r) => r.status === 'FAIL')
        .forEach((r) => {
            console.log(`  - [${r.group}] ${r.name}`);
            console.log(`      ${r.error.split('\n')[0]}`);
        });
}

await testEnv.cleanup();
process.exit(fail > 0 ? 1 : 0);
