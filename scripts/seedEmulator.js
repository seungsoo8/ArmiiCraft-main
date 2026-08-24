/**
 * Firebase Emulator 전용 시드 스크립트
 *
 * Emulator가 실행 중일 때만 admins 컬렉션에 테스트용 4명과
 * admin_logs 샘플 로그 2건을 시드한다.
 *
 * 실행 순서:
 *   1. 터미널 A:  npm run emulators
 *   2. 터미널 B:  npm run emulators:seed
 *
 * 이중 안전장치:
 *   - FIRESTORE_EMULATOR_HOST 환경변수 미설정이면 중단 (프로덕션 실수 방지)
 *   - serviceAccount.json 사용하지 않음 (Admin SDK emulator mode 자동 감지)
 */

import admin from 'firebase-admin';

// ── 안전장치 1: Emulator 환경변수 확인 ──
if (!process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('❌ Emulator가 실행 중이지 않습니다.');
    console.error('');
    console.error('   FIRESTORE_EMULATOR_HOST 환경변수가 없습니다.');
    console.error('   npm run emulators:seed는 Emulator 프로세스가 노출하는 환경변수가 있어야 동작합니다.');
    console.error('');
    console.error('   올바른 순서:');
    console.error('     터미널 A:  npm run emulators');
    console.error('     터미널 B:  npm run emulators:seed');
    console.error('');
    console.error('   (프로덕션 Firestore에 시드를 방지하기 위한 안전장치)');
    process.exit(1);
}

// ── 안전장치 2: serviceAccount 사용하지 않음 ──
// Admin SDK가 FIRESTORE_EMULATOR_HOST를 감지하면 자동으로 emulator에 연결.
// projectId만 있으면 됨 (singleProjectMode).
admin.initializeApp({
    projectId: process.env.GCLOUD_PROJECT || 'armii-a84c1',
});

const db = admin.firestore();

// ── 시드 데이터 ──

const SEED_ADMINS = [
    {
        uid: 'super_test',
        name: 'Super Test',
        email: 'super@test.local',
        isSuper: true,
        permissions: [],
    },
    {
        uid: 'content_test',
        name: 'Content Test',
        email: 'content@test.local',
        isSuper: false,
        permissions: ['content'],
    },
    {
        uid: 'ad_test',
        name: 'Ad Test',
        email: 'ad@test.local',
        isSuper: false,
        permissions: ['ad'],
    },
    {
        uid: 'user_test',
        name: 'User Test',
        email: 'user@test.local',
        isSuper: false,
        permissions: ['user'],
    },
];

const SEED_LOGS = [
    {
        adminUid: 'super_test',
        adminEmail: 'super@test.local',
        targetUid: null,
        action: 'emulator.seed',
        before: null,
        after: { message: 'Emulator seed for Phase 1 testing' },
        reason: 'Phase 1 Emulator 검증용 시드 데이터',
    },
    {
        adminUid: 'user_test',
        adminEmail: 'user@test.local',
        targetUid: 'dummy_user_001',
        action: 'user.ban',
        before: { banned: false },
        after: { banned: true },
        reason: 'Emulator 테스트용 더미 로그',
    },
];

// ── 메인 ──

async function main() {
    console.log(`✓ Emulator 연결: ${process.env.FIRESTORE_EMULATOR_HOST}`);
    console.log(`✓ Project ID:    ${process.env.GCLOUD_PROJECT || 'armii-a84c1'}\n`);

    console.log('admins 컬렉션에 테스트 admin 시드 중...\n');
    for (const a of SEED_ADMINS) {
        const { uid, ...data } = a;
        const payload = {
            ...data,
            grantedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        await db.collection('admins').doc(uid).set(payload);
        const permsStr = data.permissions.length > 0 ? `[${data.permissions.join(',')}]` : '[]';
        const superMark = data.isSuper ? '★' : ' ';
        console.log(`  ✓ admins/${uid.padEnd(14)} ${superMark} perms=${permsStr}`);
    }

    console.log('\nadmin_logs 컬렉션에 샘플 로그 시드 중...\n');
    for (const log of SEED_LOGS) {
        const ref = await db.collection('admin_logs').add({
            ...log,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`  ✓ admin_logs/${ref.id} action=${log.action}`);
    }

    console.log('\n✅ 시드 완료. Emulator UI에서 확인:');
    console.log('   http://localhost:4000/firestore');
}

main().catch(err => {
    console.error('❌ 오류:', err.message);
    process.exit(1);
});
