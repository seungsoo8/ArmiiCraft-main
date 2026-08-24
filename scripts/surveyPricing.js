/**
 * 가격/포인트/뱃지 데이터 규모 조사 (일회성 read-only 스크립트)
 *
 * 실행:
 *   node scripts/surveyPricing.js
 *
 * 초기화: applicationDefault() 우선 시도, 실패 시 scripts/serviceAccount.json 로 fallback.
 */

import admin from 'firebase-admin';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function readProjectId() {
    try {
        const rc = JSON.parse(readFileSync(join(__dirname, '..', '.firebaserc'), 'utf8'));
        return rc.projects?.default || null;
    } catch (_) { return null; }
}

function initAdmin() {
    // 프로젝트 관례: scripts/serviceAccount.json 우선. 없을 때만 applicationDefault 로 fallback.
    // (Windows 로컬 ADC 미설정 환경에서 applicationDefault 는 initializeApp 시점에
    // throw 하지 않고 첫 쿼리에서 비동기 에러로 터져 fallback 이 의도대로 작동하지 않음)
    const saPath = join(__dirname, 'serviceAccount.json');
    if (existsSync(saPath)) {
        const serviceAccount = JSON.parse(readFileSync(saPath, 'utf8'));
        admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
        console.log('(init) serviceAccount.json 사용');
        return;
    }
    const projectId = readProjectId();
    admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: projectId || undefined,
    });
    console.log(`(init) applicationDefault() 사용, projectId=${projectId}`);
}

initAdmin();
const db = admin.firestore();

// ── 통계 헬퍼 ─────────────────────────────────────────
function stats(arr) {
    if (arr.length === 0) return { n: 0, min: '-', max: '-', avg: '-', median: '-' };
    const sorted = [...arr].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
    return {
        n: sorted.length,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        avg: Math.round(sum / sorted.length),
        median,
    };
}

function pad(v, w) { return String(v).padEnd(w, ' '); }
function padN(v, w) { return String(v).padStart(w, ' '); }

function printTable(title, rows) {
    console.log(`\n=== ${title} ===`);
    for (const row of rows) {
        if (row === '---') { console.log('-'.repeat(60)); continue; }
        console.log(row);
    }
}

// ── 조사 1: content_items ────────────────────────────
async function surveyContent() {
    const snap = await db.collection('content_items').get();
    const total = snap.size;

    const typeCount = { free: 0, point: 0, paid: 0, other: 0 };
    let noPriceField = 0;
    const paidValues = [];
    const pointValues = [];

    snap.forEach(doc => {
        const d = doc.data() || {};
        if (!d.price) { noPriceField++; return; }
        const t = d.price.type;
        if (t === 'free') typeCount.free++;
        else if (t === 'point') { typeCount.point++; if (typeof d.price.value === 'number') pointValues.push(d.price.value); }
        else if (t === 'paid') { typeCount.paid++; if (typeof d.price.value === 'number') paidValues.push(d.price.value); }
        else typeCount.other++;
    });

    const paid = stats(paidValues);
    const point = stats(pointValues);

    printTable('조사 1: content_items', [
        `전체 문서 수: ${total}`,
        `price 필드 없음: ${noPriceField}`,
        '---',
        `price.type 분포:`,
        `  free  : ${typeCount.free}`,
        `  point : ${typeCount.point}`,
        `  paid  : ${typeCount.paid}`,
        `  other : ${typeCount.other}`,
        '---',
        `price.value 분포 (paid):  n=${paid.n}  min=${paid.min}  max=${paid.max}  avg=${paid.avg}  median=${paid.median}`,
        `price.value 분포 (point): n=${point.n}  min=${point.min}  max=${point.max}  avg=${point.avg}  median=${point.median}`,
    ]);

    return { total, typeCount, noPriceField, paid, point };
}

// ── 조사 2: users ────────────────────────────────────
async function surveyUsers() {
    const snap = await db.collection('users').get();
    const total = snap.size;

    const pointValues = [];
    const gemValues = [];
    let hasGemField = 0;
    let paidBuyers = 0;      // stats.paidDownloadIds 비어있지 않은 유저 수
    let paidTotalOwned = 0;  // 모든 유저의 paidDownloadIds 총합 개수

    snap.forEach(doc => {
        const d = doc.data() || {};
        if (typeof d.point === 'number') pointValues.push(d.point);
        if (typeof d.gem === 'number') {
            hasGemField++;
            gemValues.push(d.gem);
        }
        const paidIds = d.stats && Array.isArray(d.stats.paidDownloadIds) ? d.stats.paidDownloadIds : [];
        if (paidIds.length > 0) {
            paidBuyers++;
            paidTotalOwned += paidIds.length;
        }
    });

    const p = stats(pointValues);
    const g = stats(gemValues);

    printTable('조사 2: users', [
        `전체 문서 수: ${total}`,
        '---',
        `point 필드 보유: ${p.n}`,
        `  min=${p.min}  max=${p.max}  avg=${p.avg}  median=${p.median}`,
        '---',
        `gem 필드 보유: ${hasGemField} (${total ? ((hasGemField / total) * 100).toFixed(1) : 0}%)`,
        `  min=${g.min}  max=${g.max}  avg=${g.avg}  median=${g.median}`,
        '---',
        `유료 구매 이력 있는 유저: ${paidBuyers} (${total ? ((paidBuyers / total) * 100).toFixed(1) : 0}%)`,
        `  총 구매 건수(유저별 합산): ${paidTotalOwned}`,
    ]);

    return { total, p, g, hasGemField, paidBuyers, paidTotalOwned };
}

// ── 조사 3: BADGE_DEFINITIONS (static file parse) ─────
function surveyBadges() {
    const path = join(__dirname, '..', 'data', 'badgeData.js');
    const src = readFileSync(path, 'utf8');

    // BADGE_DEFINITIONS 블록 범위 좁히기 (GRADE_DEFINITIONS 오염 방지)
    const startMarker = 'export const BADGE_DEFINITIONS = {';
    const start = src.indexOf(startMarker);
    // 다음 export 선언 전까지가 블록
    const afterStart = start + startMarker.length;
    const nextExport = src.indexOf('export const', afterStart);
    const block = src.slice(start, nextExport !== -1 ? nextExport : src.length);

    // 각 엔트리: "id": { ... points: NN ... }
    const entryRe = /"([a-zA-Z_0-9]+)":\s*\{[^}]*?points:\s*(\d+)/g;
    const entries = [...block.matchAll(entryRe)].map(m => ({ id: m[1], points: Number(m[2]) }));

    const withPoints = entries.filter(e => e.points !== undefined);
    // BADGE_DEFINITIONS 에는 paid_item_* / event_* 가 없음 (동적 뱃지, getBadgeMetadata 에서 fallback 처리)
    // 따라서 여기 잡힌 전부가 milestone 성격
    const milestoneEntries = withPoints.filter(e => !e.id.startsWith('paid_item_') && !e.id.startsWith('event_'));

    const s = stats(entries.map(e => e.points));

    // 카테고리 prefix 별 집계 (id prefix 기준: attend_, freeDL_, pointDL_, visitDL_, etc.)
    const byPrefix = {};
    for (const e of entries) {
        const pref = e.id.split('_')[0];
        if (!byPrefix[pref]) byPrefix[pref] = [];
        byPrefix[pref].push(e.points);
    }

    const prefixRows = Object.entries(byPrefix).map(([pref, arr]) => {
        const st = stats(arr);
        return `  ${pad(pref, 10)} n=${padN(st.n, 3)}  min=${padN(st.min, 5)}  max=${padN(st.max, 6)}  avg=${padN(st.avg, 5)}  median=${padN(st.median, 5)}  total=${padN(arr.reduce((a, b) => a + b, 0), 6)}`;
    });

    printTable('조사 3: BADGE_DEFINITIONS (static parse)', [
        `points 필드 가진 뱃지 개수: ${withPoints.length}`,
        `milestone 뱃지 개수 (paid_item_/event_ 제외): ${milestoneEntries.length}`,
        `(참고: BADGE_DEFINITIONS 에 paid_item_*/event_* 는 원래 없음 — getBadgeMetadata 동적 fallback)`,
        '---',
        `points 전체 분포: min=${s.min}  max=${s.max}  avg=${s.avg}  median=${s.median}`,
        '---',
        `카테고리 prefix 별:`,
        ...prefixRows,
    ]);

    return { totalWithPoints: withPoints.length, milestoneCount: milestoneEntries.length, s, byPrefix };
}

// ── 메인 ──────────────────────────────────────────────
async function main() {
    console.log('\n=========== armii pricing survey ===========\n');
    const t0 = Date.now();

    const c = await surveyContent();
    const u = await surveyUsers();
    const b = surveyBadges();

    console.log(`\n(elapsed: ${Date.now() - t0}ms)\n`);

    // 종합 요약
    printTable('종합 요약', [
        `content_items: ${c.total} (paid ${c.typeCount.paid} / point ${c.typeCount.point} / free ${c.typeCount.free})`,
        `users: ${u.total} (gem 필드 ${u.hasGemField}, 유료 구매 이력 ${u.paidBuyers})`,
        `BADGE_DEFINITIONS: ${b.totalWithPoints} milestone entries`,
        '---',
        `paid 도안 가격대: ${c.paid.min} ~ ${c.paid.max} (median ${c.paid.median})`,
        `point 도안 가격대: ${c.point.min} ~ ${c.point.max} (median ${c.point.median})`,
        `유저 point 잔고: ${u.p.min} ~ ${u.p.max} (median ${u.p.median}, avg ${u.p.avg})`,
    ]);
}

main()
    .then(() => process.exit(0))
    .catch(err => {
        console.error('\n[ERROR]', err);
        process.exit(1);
    });
