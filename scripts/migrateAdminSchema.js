/**
 * admins 컬렉션 스키마 마이그레이션
 *
 * 기존 admin 문서에 신규 권한 필드(email, isSuper, permissions, updatedAt) 백필.
 * 기존 admin은 전원 super 권한으로 전환하여 현재 동작을 무중단 유지.
 *
 * 실행:
 *   node scripts/migrateAdminSchema.js              # dry-run (write 없음)
 *   node scripts/migrateAdminSchema.js --apply      # 실제 쓰기 (5초 카운트다운)
 *   node scripts/migrateAdminSchema.js --apply --force  # 이미 migrate된 문서도 덮어씀
 *
 * 멱등성: --force 없으면 isSuper 있는 문서는 스킵. 여러 번 실행 안전.
 * 기존 name/grantedAt 필드는 merge:true로 보존.
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const APPLY = process.argv.includes('--apply');
const FORCE = process.argv.includes('--force');
const MODE = APPLY ? 'APPLY' : 'DRY-RUN';

const PERMISSIONS_ALL = ['content', 'user', 'ad', 'dashboard'];
const NEW_FIELDS = ['email', 'isSuper', 'permissions', 'updatedAt'];

const serviceAccount = JSON.parse(
    readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8')
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

function printBackupNotice() {
    console.log(`
⚠️  시작 전 안내
   이 스크립트는 admins 컬렉션의 모든 문서에 새 필드를 추가합니다.
   실행 전 Firebase 콘솔에서 수동 백업을 권장합니다:
     Firebase Console > Firestore Database > admins > ⋮ > Export
   또는 각 문서를 JSON으로 복사해 두세요.
`);
}

async function fetchAuthEmail(uid) {
    try {
        const rec = await admin.auth().getUser(uid);
        return { email: rec.email || null, error: null };
    } catch (e) {
        return { email: null, error: e.message };
    }
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function countdown(seconds) {
    for (let i = seconds; i > 0; i--) {
        console.log(`  [${i}초 후 실제 쓰기 시작... Ctrl+C로 취소]`);
        await sleep(1000);
    }
}

async function writeMigrateLog(stats) {
    await db.collection('admin_logs').add({
        adminUid: 'system',
        adminEmail: '',
        targetUid: null,
        action: 'admin.schema.migrate',
        before: {
            fields: ['name', 'grantedAt'],
        },
        after: {
            fields: ['name', 'grantedAt', ...NEW_FIELDS],
            affected: stats.writeSuccess,
            skipped: stats.skipped,
            errors: stats.errors,
            force: FORCE,
        },
        reason: 'admin 스키마 마이그레이션: email/isSuper/permissions/updatedAt 추가',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

async function main() {
    printBackupNotice();
    console.log(
        `[${MODE}] admins 스키마 마이그레이션 시작` +
        (FORCE ? ' (--force: 기존 isSuper 문서도 대상)' : '') +
        '\n'
    );

    const snap = await db.collection('admins').get();
    if (snap.empty) {
        console.log('등록된 관리자가 없습니다. 종료.');
        return;
    }

    const targets = [];
    const skipped = [];
    const errors = [];

    // 1. 분류 + Auth 조회
    for (const doc of snap.docs) {
        const uid = doc.id;
        const data = doc.data() || {};
        const alreadyMigrated = data.isSuper !== undefined;

        if (alreadyMigrated && !FORCE) {
            skipped.push({ uid, name: data.name || '' });
            continue;
        }

        const { email, error } = await fetchAuthEmail(uid);
        if (error) {
            errors.push({
                uid,
                name: data.name || '',
                reason: `Auth 조회 실패: ${error}`,
                phase: 'auth',
            });
            // 부분 세팅으로 계속 진행 (email=null)
        }

        targets.push({
            uid,
            name: data.name || '',
            existingKeys: Object.keys(data),
            incoming: {
                email,
                isSuper: true,
                permissions: PERMISSIONS_ALL,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
        });
    }

    console.log(`총 ${snap.size}명의 admin 조회\n`);

    // 2. 대상 미리보기 출력
    targets.forEach(t => {
        console.log(`[대상] ${t.uid}${t.name ? ' (' + t.name + ')' : ''}`);
        console.log(`  현재 필드: ${t.existingKeys.join(', ') || '(없음)'}`);
        console.log(`  추가/덮어쓰기:`);
        console.log(`    email:       ${t.incoming.email === null ? '(null — Auth 조회 실패 또는 email 없음)' : t.incoming.email}`);
        console.log(`    isSuper:     true`);
        console.log(`    permissions: [${PERMISSIONS_ALL.join(', ')}]`);
        console.log(`    updatedAt:   <serverTimestamp>`);
        console.log('');
    });

    // 3. 스킵 목록
    skipped.forEach(s => {
        console.log(`[스킵] ${s.uid}${s.name ? ' (' + s.name + ')' : ''} — isSuper 이미 존재 (--force로 덮어쓰기 가능)`);
    });

    // 4. Auth 에러 목록
    if (errors.length > 0) {
        console.log('\n[Auth 조회 에러 — 부분 세팅으로 계속 진행됨]');
        errors.forEach(e => console.log(`  ${e.uid}${e.name ? ' (' + e.name + ')' : ''}: ${e.reason}`));
    }

    // 5. 요약 출력 (함수화 — Apply 직전 재출력용)
    const printSummary = () => {
        console.log(`\n요약:`);
        console.log(`  총       ${snap.size}명`);
        console.log(`  대상     ${targets.length}명`);
        console.log(`  스킵     ${skipped.length}명`);
        console.log(`  에러     ${errors.length}명`);
    };
    printSummary();

    const stats = {
        writeSuccess: 0,
        writeFail: 0,
        skipped: skipped.length,
        errors: errors.length,
    };

    // 6. dry-run 종료
    if (!APPLY) {
        console.log(`\n[DRY-RUN] 실제 쓰기 없음. 적용하려면:`);
        console.log(`  node scripts/migrateAdminSchema.js --apply${FORCE ? ' --force' : ''}`);
        if (errors.length > 0) process.exit(1);
        return;
    }

    // 7. Apply 분기
    if (targets.length === 0) {
        console.log('\n[APPLY] 쓰기 대상 0건. 종료.');
        if (errors.length > 0) process.exit(1);
        return;
    }

    // 8. 카운트다운 전 요약 재출력
    console.log('\n════════════════════════════════════════');
    console.log('  --apply 모드 — 실제 Firestore 쓰기 진행');
    console.log('════════════════════════════════════════');
    printSummary();
    console.log('');
    await countdown(5);

    // 9. 실제 쓰기
    console.log('Firestore 쓰기 시작...');
    for (const t of targets) {
        try {
            await db.collection('admins').doc(t.uid).set(t.incoming, { merge: true });
            stats.writeSuccess++;
            console.log(`  ✓ ${t.uid}${t.name ? ' (' + t.name + ')' : ''}`);
        } catch (e) {
            stats.writeFail++;
            errors.push({
                uid: t.uid,
                name: t.name,
                reason: `Write 실패: ${e.message}`,
                phase: 'write',
            });
            console.log(`  ✗ ${t.uid}: ${e.message}`);
        }
    }

    stats.errors = errors.length;
    console.log(`\n쓰기 완료: 성공 ${stats.writeSuccess}건, 실패 ${stats.writeFail}건`);

    // 10. admin_logs 감사 기록 (write 1건 이상 성공 시만)
    if (stats.writeSuccess > 0) {
        try {
            await writeMigrateLog(stats);
            console.log('✓ admin_logs에 마이그레이션 이벤트 기록됨');
        } catch (e) {
            console.log(`⚠ admin_logs 기록 실패 (무시 가능): ${e.message}`);
        }
    }

    // 11. 최종 결과
    console.log(`\n최종 요약:`);
    console.log(`  쓰기 성공:     ${stats.writeSuccess}`);
    console.log(`  쓰기 실패:     ${stats.writeFail}`);
    console.log(`  Auth 에러:     ${errors.filter(e => e.phase === 'auth').length}`);
    console.log(`  스킵:          ${stats.skipped}`);

    if (errors.length > 0) {
        console.log(`\n❌ 에러 ${errors.length}건 발생. 다음 명령어로 재시도 가능:`);
        console.log(`  node scripts/migrateAdminSchema.js --apply${FORCE ? ' --force' : ''}`);
        if (!FORCE) {
            console.log(`  (이미 성공한 문서는 isSuper 체크로 자동 스킵됨 — 멱등성 보장)`);
        }
        process.exit(1);
    }
    console.log('\n✅ 완료');
}

main().catch(err => {
    console.error('치명 오류:', err);
    process.exit(1);
});
