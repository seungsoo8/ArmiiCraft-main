/**
 * admin 권한 세분화 조정 스크립트
 *
 * 기존 admin의 permissions / isSuper 필드를 재지정한다.
 * 대상은 admins 컬렉션에 이미 존재하는 UID여야 함.
 *
 * 사용법:
 *   node scripts/setAdminRole.js <uid> <perms-csv> [--apply] [--reason "..."] [--super true|false]
 *
 * 인자:
 *   <uid>          대상 admin UID
 *   <perms-csv>    권한 csv. 유효값: content, user, ad, dashboard
 *
 * 플래그:
 *   --apply              실제 쓰기 (없으면 dry-run)
 *   --reason "..."       변경 사유 (--apply 시 필수)
 *   --super true|false   isSuper 수동 override (없으면 자동 계산)
 *
 * 예시:
 *   node scripts/setAdminRole.js abc123 content                          # dry-run
 *   node scripts/setAdminRole.js abc123 content --apply --reason "축소"  # 적용
 *   node scripts/setAdminRole.js abc123 content,user,ad,dashboard --apply --reason "..." --super false
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const VALID_PERMS = ['content', 'user', 'ad', 'dashboard'];

const serviceAccount = JSON.parse(
    readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8')
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

// ── CLI 파싱 ──

function parseArgs() {
    const argv = process.argv.slice(2);
    const positional = [];
    const flags = { apply: false, reason: null, super: null };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--apply') flags.apply = true;
        else if (a === '--reason') {
            const next = argv[++i];
            if (next === undefined || next.startsWith('--')) {
                console.error(`❌ --reason 플래그에 값이 필요합니다 (다음 토큰: ${next === undefined ? '(없음)' : next}).`);
                console.error('   예: --reason "권한 축소"');
                process.exit(1);
            }
            flags.reason = next;
        }
        else if (a === '--super') {
            const next = argv[++i];
            if (next === undefined || next.startsWith('--')) {
                console.error(`❌ --super 플래그에 값이 필요합니다 (다음 토큰: ${next === undefined ? '(없음)' : next}).`);
                console.error('   값: true 또는 false');
                process.exit(1);
            }
            flags.super = next;
        }
        else if (a.startsWith('--')) {
            console.warn(`⚠ 알 수 없는 플래그 무시: ${a}`);
        } else {
            positional.push(a);
        }
    }
    return { positional, ...flags };
}

function printUsage() {
    console.error(`
사용법:
  node scripts/setAdminRole.js <uid> <perms-csv> [--apply] [--reason "..."] [--super true|false]

유효 권한: ${VALID_PERMS.join(', ')}

예시:
  node scripts/setAdminRole.js abc123 content                                    # dry-run
  node scripts/setAdminRole.js abc123 content,user --apply --reason "권한 축소"
  node scripts/setAdminRole.js abc123 content,user,ad,dashboard --apply --reason "..." --super false
`);
}

// ── 유틸 ──

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function countdown(seconds) {
    for (let i = seconds; i > 0; i--) {
        console.log(`  [${i}초 후 실제 쓰기 시작... Ctrl+C로 취소]`);
        await sleep(1000);
    }
}

function fmtArr(arr) {
    return Array.isArray(arr) && arr.length > 0 ? `[${arr.join(', ')}]` : '[]';
}

// ── 메인 ──

async function main() {
    const args = parseArgs();

    if (args.positional.length < 2) {
        console.error('❌ 인자 부족: <uid>와 <perms-csv>가 필요합니다.');
        printUsage();
        process.exit(1);
    }

    const uid = args.positional[0];
    const permsCsv = args.positional[1];
    const APPLY = args.apply;
    const REASON = args.reason;
    const SUPER_OVERRIDE = args.super; // 'true' | 'false' | null

    // 권한 파싱 + 검증
    const requestedPerms = permsCsv.split(',').map(s => s.trim()).filter(Boolean);
    if (requestedPerms.length === 0) {
        console.error('❌ 권한을 최소 1개 이상 지정해야 합니다.');
        console.error('   모든 권한을 제거하려면 admin 자체를 삭제하세요:');
        console.error(`     npm run admin:remove -- ${uid}`);
        process.exit(1);
    }
    const invalid = requestedPerms.filter(p => !VALID_PERMS.includes(p));
    if (invalid.length > 0) {
        console.error(`❌ 유효하지 않은 권한: ${invalid.join(', ')}`);
        console.error(`   유효값: ${VALID_PERMS.join(', ')}`);
        process.exit(1);
    }
    // 중복 제거 + 순서 정규화(VALID_PERMS 순서로 재정렬)
    const perms = VALID_PERMS.filter(p => requestedPerms.includes(p));

    // --super 값 검증
    if (SUPER_OVERRIDE !== null && SUPER_OVERRIDE !== 'true' && SUPER_OVERRIDE !== 'false') {
        console.error(`❌ --super 값은 'true' 또는 'false'여야 합니다. 입력: ${SUPER_OVERRIDE}`);
        process.exit(1);
    }

    // --apply 시 --reason 필수
    if (APPLY && (!REASON || REASON.trim().length < 2)) {
        console.error('❌ --apply 모드에서는 --reason "..." 이 필수입니다 (2자 이상).');
        process.exit(1);
    }

    // isSuper 자동 계산 또는 override
    const isAllPerms = perms.length === VALID_PERMS.length;
    const autoIsSuper = isAllPerms;
    let isSuper;
    if (SUPER_OVERRIDE === null) {
        isSuper = autoIsSuper;
        console.log(`⚠ isSuper=${autoIsSuper} 로 자동 계산됨. 명시적으로 원하면 --super true|false 사용.\n`);
    } else {
        isSuper = SUPER_OVERRIDE === 'true';
    }

    // admins 문서 조회
    const ref = db.collection('admins').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
        console.error(`❌ UID ${uid}는 admins 컬렉션에 없습니다.`);
        console.error('   admin 아닌 사용자의 권한은 설정할 수 없습니다.');
        console.error('   먼저 등록하세요: npm run admin:add -- <uid> [이름]');
        process.exit(1);
    }
    const data = snap.data() || {};

    const currentPerms = Array.isArray(data.permissions) ? data.permissions : [];
    const currentIsSuper = data.isSuper === true;
    const currentPermsSet = new Set(currentPerms);
    const nextPermsSet = new Set(perms);
    const added = perms.filter(p => !currentPermsSet.has(p));
    const removed = currentPerms.filter(p => !nextPermsSet.has(p));
    const permsChanged = added.length > 0 || removed.length > 0;
    const superChanged = currentIsSuper !== isSuper;
    const hasChange = permsChanged || superChanged;

    // Diff 출력
    const displayName = data.name || '(이름 없음)';
    const displayEmail = data.email || '(email 없음)';
    console.log(`대상: ${uid} (${displayName}) <${displayEmail}>`);
    if (REASON) console.log(`사유: "${REASON}"`);
    console.log('');
    console.log('현재:');
    console.log(`  isSuper:     ${currentIsSuper}`);
    console.log(`  permissions: ${fmtArr(currentPerms)}`);
    console.log('');
    console.log('변경 후:');
    console.log(`  isSuper:     ${isSuper}${superChanged ? ` ← 변경 (${currentIsSuper} → ${isSuper})` : ''}`);
    console.log(`  permissions: ${fmtArr(perms)}${permsChanged ? ' ← 변경' : ''}`);
    if (permsChanged) {
        console.log(`    제거: ${removed.length > 0 ? fmtArr(removed) : '(없음)'}`);
        console.log(`    추가: ${added.length > 0 ? fmtArr(added) : '(없음)'}`);
    }
    console.log('');

    // 동일 상태 skip
    if (!hasChange) {
        console.log('변경 없음 (skip): 현재 상태가 요청과 동일합니다.');
        process.exit(0);
    }

    // dry-run 종료
    if (!APPLY) {
        console.log('[DRY-RUN] 실제 쓰기 없음. 적용하려면:');
        const superArg = SUPER_OVERRIDE !== null ? ` --super ${SUPER_OVERRIDE}` : '';
        console.log(`  node scripts/setAdminRole.js ${uid} ${perms.join(',')} --apply --reason "..."${superArg}`);
        return;
    }

    // Apply: 카운트다운 + 쓰기 + 감사 로그
    console.log('════════════════════════════════════════');
    console.log('  --apply 모드 — 실제 Firestore 쓰기 진행');
    console.log('════════════════════════════════════════\n');
    await countdown(5);

    try {
        await ref.set({
            permissions: perms,
            isSuper,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        console.log(`\n✓ admins/${uid} 업데이트 완료`);
    } catch (e) {
        console.error(`\n❌ Firestore write 실패: ${e.message}`);
        process.exit(1);
    }

    // admin_logs 감사 기록
    try {
        await db.collection('admin_logs').add({
            adminUid: 'system',
            adminEmail: '',
            targetUid: uid,
            action: 'admin.role.update',
            before: {
                isSuper: currentIsSuper,
                permissions: currentPerms,
            },
            after: {
                isSuper,
                permissions: perms,
            },
            reason: REASON,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log('✓ admin_logs 기록됨');
    } catch (e) {
        console.warn(`⚠ admin_logs 기록 실패 (무시 가능): ${e.message}`);
    }

    console.log('\n✅ 완료');
}

main().catch(err => {
    console.error('치명 오류:', err);
    process.exit(1);
});
