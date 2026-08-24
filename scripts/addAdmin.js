/**
 * 관리자 UID를 admins 컬렉션에 등록하는 스크립트
 *
 * 실행:
 *   node scripts/addAdmin.js <UID> [이름]
 *
 * 예시:
 *   node scripts/addAdmin.js abc123xyz "홍길동"
 *
 * 사용자 UID는 contentAdmin.html에서 Google 로그인 후 표시되는 UID를 복사해서 사용
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const uid = process.argv[2];
const name = process.argv[3] || '';

if (!uid) {
    console.error('사용법: node scripts/addAdmin.js <UID> [이름]');
    process.exit(1);
}

const serviceAccount = JSON.parse(
    readFileSync(join(__dirname, 'serviceAccount.json'), 'utf8')
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function main() {
    const now = admin.firestore.FieldValue.serverTimestamp();
    await db.collection('admins').doc(uid).set({
        name,
        grantedAt: now
    });
    console.log(`✅ 관리자 등록 완료: ${uid}${name ? ' (' + name + ')' : ''}`);
}

main().catch(err => {
    console.error('오류:', err);
    process.exit(1);
});
