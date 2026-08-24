/**
 * admins 컬렉션의 관리자 목록을 조회하는 스크립트
 *
 * 실행:
 *   node scripts/listAdmin.js
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// setAdminRole.js와 동일 순서. 출력 컬럼 순서도 이 순서 기반(C U A D).
const PERM_ORDER = ['content', 'user', 'ad', 'dashboard'];

const serviceAccount = JSON.parse(
    readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8')
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

function formatDate(ts) {
    if (!ts || typeof ts.toDate !== 'function') return '-';
    const d = ts.toDate();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 권한 축약 표기: "★ CUAD" / "  C---" 형태
function formatPerms(perms, isSuper) {
    const arr = Array.isArray(perms) ? perms : [];
    const slots = PERM_ORDER.map(p => arr.includes(p) ? p[0].toUpperCase() : '-').join('');
    return (isSuper === true ? '★ ' : '  ') + slots;
}

async function main() {
    const snap = await db.collection('admins').get();

    if (snap.empty) {
        console.log('등록된 관리자가 없습니다.');
        return;
    }

    console.log(`\n총 ${snap.size}명의 관리자\n`);
    console.log('UID                                  | 이름                      | 권한      | 등록일');
    console.log('-------------------------------------+--------------------------+----------+------------------');

    snap.forEach(doc => {
        const data = doc.data() || {};
        const name = (data.name || '-').padEnd(24, ' ');
        const perms = formatPerms(data.permissions, data.isSuper).padEnd(8, ' ');
        console.log(`${doc.id.padEnd(37, ' ')}| ${name} | ${perms} | ${formatDate(data.grantedAt)}`);
    });

    console.log('');
    console.log('권한 표기: C=content, U=user, A=ad, D=dashboard (★ = isSuper)');
    console.log('');
}

main().catch(err => {
    console.error('오류:', err);
    process.exit(1);
});
