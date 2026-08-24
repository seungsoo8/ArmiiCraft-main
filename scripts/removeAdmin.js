/**
 * 관리자 UID를 admins 컬렉션에서 제거하는 스크립트
 *
 * 실행:
 *   node scripts/removeAdmin.js <UID>
 *
 * 예시:
 *   node scripts/removeAdmin.js abc123xyz
 */

import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const uid = process.argv[2];

if (!uid) {
    console.error('사용법: node scripts/removeAdmin.js <UID>');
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
    const docRef = db.collection('admins').doc(uid);
    const snap = await docRef.get();

    if (!snap.exists) {
        console.error(`❌ 해당 UID의 관리자가 없습니다: ${uid}`);
        process.exit(1);
    }

    const data = snap.data() || {};
    await docRef.delete();
    console.log(`✅ 관리자 제거 완료: ${uid}${data.name ? ' (' + data.name + ')' : ''}`);
}

main().catch(err => {
    console.error('오류:', err);
    process.exit(1);
});
