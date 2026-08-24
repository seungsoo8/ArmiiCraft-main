/**
 * Cloud Functions 권한 체크 검증 (T-1.2)
 *
 * Functions Emulator에서 adminWriteAuditLog / adminAdjustBalance / adminSetBanned의
 * 권한 체크가 firestore.rules + 확장된 assertAdmin 헬퍼와 부합하는지 검증.
 *
 * 사전 조건:
 *   1. 터미널 A:  npm run emulators       (firestore + auth + functions 동시 기동)
 *   2. 터미널 B:  npm run emulators:seed  (admins 4명 시드, 최초 1회)
 *   3. 터미널 B:  npm run emulators:test:functions
 *
 * 환경변수 (firebase emulators가 자동 노출):
 *   - FIRESTORE_EMULATOR_HOST=localhost:8080
 *   - FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
 *   - GCLOUD_PROJECT=armii-a84c1 (없으면 default 사용)
 *
 * Functions Emulator host는 표준 환경변수가 없어 localhost:5001 fallback
 * (FUNCTIONS_EMULATOR_HOST로 override 가능).
 *
 * 인증 시뮬레이션:
 *   Admin SDK createCustomToken(uid) → Client SDK signInWithCustomToken
 *   → 이후 onCall 호출 시 해당 uid가 request.auth.uid로 전달됨.
 */

import admin from 'firebase-admin';
import { initializeApp, deleteApp } from 'firebase/app';
import {
    getAuth,
    connectAuthEmulator,
    signInWithCustomToken,
    signOut,
} from 'firebase/auth';
import {
    getFunctions,
    connectFunctionsEmulator,
    httpsCallable,
} from 'firebase/functions';

// ── 안전장치: Emulator 환경변수 ──
if (!process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('❌ FIRESTORE_EMULATOR_HOST 환경변수가 없습니다.');
    console.error('   터미널 A에서 npm run emulators 실행 후, 같은 셸에서 본 스크립트를 실행하세요.');
    process.exit(1);
}
if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    console.error('❌ FIREBASE_AUTH_EMULATOR_HOST 환경변수가 없습니다.');
    console.error('   firebase.json에 auth emulator(port 9099)가 설정되어 있는지 확인하세요.');
    process.exit(1);
}

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'armii-a84c1';
const REGION = 'asia-southeast1';
const FUNCTIONS_HOST_PORT = process.env.FUNCTIONS_EMULATOR_HOST || 'localhost:5001';
const [funcHost, funcPortStr] = FUNCTIONS_HOST_PORT.split(':');
const funcPort = Number(funcPortStr);

console.log(`✓ Project ID:    ${PROJECT_ID}`);
console.log(`✓ Region:        ${REGION}`);
console.log(`✓ Functions:     ${funcHost}:${funcPort}`);
console.log(`✓ Auth:          ${process.env.FIREBASE_AUTH_EMULATOR_HOST}`);
console.log(`✓ Firestore:     ${process.env.FIRESTORE_EMULATOR_HOST}\n`);

// ── Admin SDK (custom token 발급 + admin_logs cleanup용) ──
admin.initializeApp({ projectId: PROJECT_ID });

// ── Client SDK (callable 호출 전용) ──
const clientApp = initializeApp({
    projectId: PROJECT_ID,
    apiKey: 'fake-api-key-for-emulator',
});
const auth = getAuth(clientApp);
connectAuthEmulator(
    auth,
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,
    { disableWarnings: true },
);
const functions = getFunctions(clientApp, REGION);
connectFunctionsEmulator(functions, funcHost, funcPort);

const adminWriteAuditLog = httpsCallable(functions, 'adminWriteAuditLog');
const adminAdjustBalance = httpsCallable(functions, 'adminAdjustBalance');
const adminSetBanned = httpsCallable(functions, 'adminSetBanned');

// ── 인증 헬퍼 (uid 전환 / 로그아웃) ──
async function signInAs(uid) {
    if (uid === null) {
        await signOut(auth).catch(() => {});
        return;
    }
    const token = await admin.auth().createCustomToken(uid);
    await signInWithCustomToken(auth, token);
}

// ── 테스트 러너 ──
// expected:
//   'OK'                    → 호출이 성공해야 함
//   'OK_OR_INTERNAL'        → 권한 체크만 통과하면 PASS (permission-denied/unauthenticated가 아닌 모든 응답)
//   'PERMISSION_DENIED'     → permission-denied 에러여야 함
//   'INVALID_ARGUMENT'      → invalid-argument 에러여야 함
//   'UNAUTHENTICATED'       → unauthenticated 에러여야 함
const ERROR_CODE_MAP = {
    PERMISSION_DENIED: 'permission-denied',
    INVALID_ARGUMENT: 'invalid-argument',
    UNAUTHENTICATED: 'unauthenticated',
};

const results = [];

function normalize(code) {
    return (code || '').replace(/^functions\//, '');
}

async function runTest(name, expected, action) {
    try {
        await action();
        if (expected === 'OK' || expected === 'OK_OR_INTERNAL') {
            results.push({ name, status: 'PASS' });
            console.log(`  \x1b[32m✓\x1b[0m ${name}`);
        } else {
            const msg = `expected ${expected}, but call succeeded`;
            results.push({ name, status: 'FAIL', error: msg });
            console.log(`  \x1b[31m✗\x1b[0m ${name}`);
            console.log(`      → ${msg}`);
        }
        return;
    } catch (err) {
        const code = normalize(err.code);
        const message = err.message || String(err);

        if (expected === 'OK') {
            const errMsg = `expected OK, got ${code || 'unknown'}: ${message}`;
            results.push({ name, status: 'FAIL', error: errMsg });
            console.log(`  \x1b[31m✗\x1b[0m ${name}`);
            console.log(`      → ${errMsg}`);
            return;
        }

        if (expected === 'OK_OR_INTERNAL') {
            if (code === 'permission-denied' || code === 'unauthenticated') {
                const errMsg = `권한 체크 실패 (${code})`;
                results.push({ name, status: 'FAIL', error: errMsg });
                console.log(`  \x1b[31m✗\x1b[0m ${name}`);
                console.log(`      → ${errMsg}`);
            } else {
                results.push({ name, status: 'PASS' });
                console.log(`  \x1b[32m✓\x1b[0m ${name}  (권한 통과 후 ${code || 'no-code'} 반환 → 정상)`);
            }
            return;
        }

        const expectedCode = ERROR_CODE_MAP[expected];
        if (code === expectedCode) {
            results.push({ name, status: 'PASS' });
            console.log(`  \x1b[32m✓\x1b[0m ${name}`);
        } else {
            const errMsg = `expected ${expectedCode}, got ${code || 'unknown'}: ${message}`;
            results.push({ name, status: 'FAIL', error: errMsg });
            console.log(`  \x1b[31m✗\x1b[0m ${name}`);
            console.log(`      → ${errMsg}`);
        }
    }
}

// ── 테스트 격리: admin_logs 전부 삭제 ──
// 안전장치는 파일 상단의 FIRESTORE_EMULATOR_HOST 체크로 충분 (프로덕션 접근 불가)
console.log('기존 테스트 로그 정리 중...');
const adminDb = admin.firestore();
const logsBeforeClean = await adminDb.collection('admin_logs').get();
if (logsBeforeClean.size > 0) {
    const batch = adminDb.batch();
    logsBeforeClean.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    console.log(`✓ admin_logs 기존 ${logsBeforeClean.size}건 삭제 (테스트 격리용)\n`);
}

// ────────────────────────────────────────────────────────
// 테스트 케이스 12개
// ────────────────────────────────────────────────────────

console.log('── adminWriteAuditLog ──');
await signInAs('super_test');
await runTest('[super]    system.maintenance',          'OK',                () => adminWriteAuditLog({ action: 'system.maintenance', reason: 'test' }));
await runTest('[super]    hack.destroy (unknown)',      'INVALID_ARGUMENT',  () => adminWriteAuditLog({ action: 'hack.destroy', reason: 'test' }));
await runTest('[super]    INVALID_FORMAT (regex)',      'INVALID_ARGUMENT',  () => adminWriteAuditLog({ action: 'INVALID_FORMAT', reason: 'test' }));

await signInAs('content_test');
await runTest('[content]  system.maintenance (denied)', 'PERMISSION_DENIED', () => adminWriteAuditLog({ action: 'system.maintenance', reason: 'test' }));
await runTest('[content]  content.update',              'OK',                () => adminWriteAuditLog({ action: 'content.update', reason: 'test' }));
await runTest('[content]  ad.create (denied)',          'PERMISSION_DENIED', () => adminWriteAuditLog({ action: 'ad.create', reason: 'test' }));

await signInAs('ad_test');
await runTest('[ad]       ad.create',                   'OK',                () => adminWriteAuditLog({ action: 'ad.create', reason: 'test' }));
await runTest('[ad]       content.update (denied)',     'PERMISSION_DENIED', () => adminWriteAuditLog({ action: 'content.update', reason: 'test' }));

await signInAs(null);
await runTest('[anon]     content.update',              'UNAUTHENTICATED',   () => adminWriteAuditLog({ action: 'content.update', reason: 'test' }));

console.log('\n── adminAdjustBalance ──');
await signInAs('content_test');
await runTest('[content]  adminAdjustBalance (denied)', 'PERMISSION_DENIED',
    () => adminAdjustBalance({ targetUid: 'dummy', currency: 'point', delta: 100, reason: 'test' }));

await signInAs('user_test');
await runTest('[user]     adminAdjustBalance (perm OK; not-found 허용)', 'OK_OR_INTERNAL',
    () => adminAdjustBalance({ targetUid: 'dummy_nonexistent', currency: 'point', delta: 100, reason: 'test' }));

console.log('\n── adminSetBanned ──');
await signInAs('ad_test');
await runTest('[ad]       adminSetBanned (denied)', 'PERMISSION_DENIED',
    () => adminSetBanned({ targetUid: 'dummy', banned: true, reason: 'test' }));

// ── 정리 + 요약 ──
await signInAs(null);

const pass = results.filter((r) => r.status === 'PASS').length;
const fail = results.filter((r) => r.status === 'FAIL').length;
console.log('\n' + '═'.repeat(60));
console.log(`Total:  ${results.length}`);
console.log(`\x1b[32mPassed: ${pass}\x1b[0m`);
console.log(`${fail > 0 ? '\x1b[31m' : ''}Failed: ${fail}\x1b[0m`);
console.log('═'.repeat(60));

if (fail > 0) {
    console.log('\n실패한 테스트:');
    results.filter((r) => r.status === 'FAIL').forEach((r) => {
        console.log(`  - ${r.name}`);
        console.log(`      ${r.error}`);
    });
}

await deleteApp(clientApp);
process.exit(fail > 0 ? 1 : 0);
