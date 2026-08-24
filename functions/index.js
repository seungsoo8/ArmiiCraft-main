const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const cors = require('cors')({ origin: true });
const fs = require('fs');
const path = require('path');
const { transform: transformView } = require('./viewTemplate');

admin.initializeApp();
const db = admin.firestore();
const rtdb = admin.database();

const REGION = "asia-southeast1";

// ── view.html SSR 리소스 ──
const SNAPSHOTS_DIR = path.join(__dirname, 'view-snapshots');
const DEFAULT_VIEW_PATH = path.join(__dirname, 'view-default.html');
const snapshotFileCache = {};      // id → file-read html (fallback 용)
let defaultViewHtml = null;
let viewTemplateCache = null;      // transform()에 넘길 템플릿 원본

// 렌더링 결과 LRU (Map의 insertion order 활용, TTL 5분)
const RENDER_CACHE_MAX = 200;
const RENDER_CACHE_TTL_MS = 5 * 60 * 1000;
const renderCache = new Map(); // id → { html, ts }

// Firestore 타임아웃 (ms). 초과 시 파일 fallback.
const FIRESTORE_TIMEOUT_MS = 5000;

function loadSnapshot(id) {
    if (snapshotFileCache[id] !== undefined) return snapshotFileCache[id];
    const filePath = path.join(SNAPSHOTS_DIR, `${id}.html`);
    try {
        if (fs.existsSync(filePath)) {
            const html = fs.readFileSync(filePath, 'utf-8');
            snapshotFileCache[id] = html;
            return html;
        }
    } catch (e) { /* noop */ }
    snapshotFileCache[id] = null;
    return null;
}

function loadDefaultView() {
    if (defaultViewHtml !== null) return defaultViewHtml;
    try {
        defaultViewHtml = fs.readFileSync(DEFAULT_VIEW_PATH, 'utf-8');
    } catch (e) {
        defaultViewHtml = '<!doctype html><html><head><title>Armii Craft</title></head><body></body></html>';
    }
    return defaultViewHtml;
}

function loadViewTemplate() {
    if (viewTemplateCache !== null) return viewTemplateCache;
    viewTemplateCache = loadDefaultView();
    return viewTemplateCache;
}

function renderCacheGet(id) {
    const entry = renderCache.get(id);
    if (!entry) return null;
    if (Date.now() - entry.ts > RENDER_CACHE_TTL_MS) {
        renderCache.delete(id);
        return null;
    }
    // LRU: 조회 시 가장 최근으로 재배치 (delete → set)
    renderCache.delete(id);
    renderCache.set(id, entry);
    return entry.html;
}

function renderCacheSet(id, html) {
    if (renderCache.size >= RENDER_CACHE_MAX) {
        const firstKey = renderCache.keys().next().value;
        if (firstKey !== undefined) renderCache.delete(firstKey);
    }
    renderCache.set(id, { html, ts: Date.now() });
}

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms)),
    ]);
}

// ── 관리자 공통 헬퍼 ──
async function assertAdmin(auth, requiredPerm = null) {
    if (!auth || !auth.uid) {
        throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    }
    const adminSnap = await db.doc(`admins/${auth.uid}`).get();
    if (!adminSnap.exists) {
        throw new HttpsError("permission-denied", "관리자 권한이 없습니다.");
    }

    const data = adminSnap.data() || {};
    const isSuper = data.isSuper === true;
    const permissions = Array.isArray(data.permissions) ? data.permissions : [];

    if (requiredPerm && !isSuper && !permissions.includes(requiredPerm)) {
        throw new HttpsError("permission-denied", `${requiredPerm} 권한이 필요합니다.`);
    }

    return {
        uid: auth.uid,
        email: auth.token.email || '',
        isSuper,
        permissions,
    };
}

async function writeAdminLog(entry) {
    await db.collection('admin_logs').add({
        ...entry,
        createdAt: FieldValue.serverTimestamp(),
    });
}

// ── 공통 flush 로직 ──
async function doFlush() {
    const bufferRef = rtdb.ref("analytics_buffer");
    const snapshot = await bufferRef.once("value");
    const data = snapshot.val();

    if (!data) return { flushed: 0, uniqueDocs: 0 };

    const keys = Object.keys(data);
    if (keys.length === 0) return { flushed: 0, uniqueDocs: 0 };

    let batch = db.batch();
    let processCount = 0;
    let totalFlushed = 0;
    let nodeUpdates = {};
    let docUpdates = {};

    // 1. In-memory aggregation
    for (const key of keys) {
        const item = data[key];
        if (!item || !item.docPath || !item.fields) continue;

        const path = item.docPath;
        if (!docUpdates[path]) docUpdates[path] = {};

        for (const [fKey, fVal] of Object.entries(item.fields)) {
            if (typeof fVal === 'number') {
                docUpdates[path][fKey] = (docUpdates[path][fKey] || 0) + fVal;
            } else {
                docUpdates[path][fKey] = fVal;
            }
        }

        nodeUpdates[key] = null;
        totalFlushed++;
    }

    // 2. Write aggregated data to Firestore
    const uniquePaths = Object.keys(docUpdates);
    for (const path of uniquePaths) {
        const docRef = db.doc(path);
        const fields = docUpdates[path];
        const updateData = {};

        for (const [fKey, fVal] of Object.entries(fields)) {
            if (typeof fVal === 'number') {
                updateData[fKey] = FieldValue.increment(fVal);
            } else {
                updateData[fKey] = fVal;
            }
        }

        batch.set(docRef, updateData, { merge: true });
        processCount++;

        if (processCount === 450) {
            await batch.commit();
            batch = db.batch();
            processCount = 0;
        }
    }

    if (processCount > 0) {
        await batch.commit();
    }

    // 3. Clean up RTDB
    const rtdbKeys = Object.keys(nodeUpdates);
    for (let i = 0; i < rtdbKeys.length; i += 500) {
        const chunk = rtdbKeys.slice(i, i + 500);
        const chunkUpdates = {};
        chunk.forEach(k => chunkUpdates[k] = null);
        await bufferRef.update(chunkUpdates);
    }

    return { flushed: totalFlushed, uniqueDocs: uniquePaths.length };
}

// ── HTTP 트리거 (수동 호출용) ──
exports.flushAnalyticsBuffer = onRequest(
    { region: "asia-southeast1", timeoutSeconds: 540, cors: true, invoker: "public" },
    (req, res) => {
        cors(req, res, async () => {
            if (req.method !== "POST" && req.method !== "GET") {
                res.status(405).send({ error: "Method not allowed" });
                return;
            }
            try {
                const result = await doFlush();
                res.status(200).send({ ok: true, ...result });
            } catch (error) {
                console.error("Flush Error:", error);
                res.status(500).send({ ok: false, error: error.message });
            }
        });
    }
);

// ── 스케줄 트리거 (매일 00:00 KST 자동 실행) ──
exports.scheduledFlush = onSchedule(
    { schedule: "0 0 * * *", timeZone: "Asia/Seoul", region: "asia-southeast1", timeoutSeconds: 540 },
    async () => {
        try {
            const result = await doFlush();
            console.log(`Scheduled flush complete: ${result.flushed} items, ${result.uniqueDocs} docs`);
        } catch (error) {
            console.error("Scheduled flush error:", error);
        }
    }
);

// ========================================
// 관리자 운영툴 (userAdmin)
// ========================================

/**
 * point / gem 잔액 조정
 * @param {{ targetUid: string, currency: 'point'|'gem', delta: number, reason: string }} data
 */
exports.adminAdjustBalance = onCall(
    { region: REGION },
    async (request) => {
        const adminInfo = await assertAdmin(request.auth, 'user');
        const { targetUid, currency, delta, reason } = request.data || {};

        if (!targetUid || typeof targetUid !== 'string') {
            throw new HttpsError("invalid-argument", "targetUid가 필요합니다.");
        }
        if (currency !== 'point' && currency !== 'gem') {
            throw new HttpsError("invalid-argument", "currency는 point 또는 gem이어야 합니다.");
        }
        if (!Number.isFinite(delta) || !Number.isInteger(delta) || delta === 0) {
            throw new HttpsError("invalid-argument", "delta는 0이 아닌 정수여야 합니다.");
        }
        if (!reason || typeof reason !== 'string' || reason.trim().length < 2) {
            throw new HttpsError("invalid-argument", "사유(2자 이상)가 필요합니다.");
        }

        const userRef = db.doc(`users/${targetUid}`);
        const result = await db.runTransaction(async (tx) => {
            const snap = await tx.get(userRef);
            if (!snap.exists) {
                throw new HttpsError("not-found", "대상 유저를 찾을 수 없습니다.");
            }
            const before = snap.data()[currency] || 0;
            const after = before + delta;
            if (after < 0) {
                throw new HttpsError("failed-precondition", `잔액 부족: ${currency} 현재 ${before}, 조정 후 ${after}는 음수가 됩니다.`);
            }
            tx.update(userRef, { [currency]: after });
            return { before, after };
        });

        await writeAdminLog({
            adminUid: adminInfo.uid,
            adminEmail: adminInfo.email,
            targetUid,
            action: currency === 'point' ? 'adjustPoint' : 'adjustGem',
            delta,
            before: result.before,
            after: result.after,
            reason: reason.trim(),
        });

        return { ok: true, before: result.before, after: result.after };
    }
);

/**
 * 유저 밴 on/off — Firestore banned 플래그 + Firebase Auth disabled 동기화
 * @param {{ targetUid: string, banned: boolean, reason: string }} data
 */
/**
 * view.html SSR — Firebase Hosting rewrites('/view.html' → 이 함수)에서 호출.
 * AdSense 크롤러(JS 미실행)가 보는 HTML에 콘텐츠 본문이 박혀있도록 prerender HTML 반환.
 *
 * 소스 우선순위:
 *   1) 함수 인스턴스 메모리 캐시 (TTL 5분, LRU 200개)  → X-Source: cache-memory
 *   2) Firestore 직접 읽기 + 템플릿 변환                → X-Source: firestore
 *   3) Firestore 타임아웃/에러 시 빌드타임 스냅샷 파일  → X-Source: snapshot-fallback
 *   4) 전부 실패 → default view (JS가 채움)             → X-Source: default
 *
 * CDN s-maxage=3600이 있어 대부분 요청은 여기까지 오지 않음.
 * Firestore read는 CDN miss + 메모리 캐시 miss 교집합에서만 발생.
 */
exports.viewSSR = onRequest(
    { region: REGION, cors: false },
    async (req, res) => {
        const rawId = req.query && req.query.id ? String(req.query.id) : '';
        const id = rawId.replace(/[^A-Za-z0-9_-]/g, '');

        // id 없으면 홈으로 301 영구 리다이렉트.
        // 색인된 빈 view.html 이 thin content 로 잡혀 AdSense 심사 영향 — Search Console 도
        // 이 응답을 보고 색인 자연 정리.
        if (!id) {
            res.redirect(301, '/');
            return;
        }

        res.set('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
        res.type('text/html; charset=utf-8');

        // 1) 메모리 캐시
        const cached = renderCacheGet(id);
        if (cached) {
            res.set('X-Source', 'cache-memory');
            res.status(200).send(cached);
            return;
        }

        // 2) Firestore 직접 읽기 (타임아웃 5초)
        try {
            const docRef = db.collection('content_items').doc(id);
            const snap = await withTimeout(docRef.get(), FIRESTORE_TIMEOUT_MS);
            if (snap.exists) {
                const item = snap.data() || {};
                const html = transformView(loadViewTemplate(), item, id);
                renderCacheSet(id, html);
                res.set('X-Source', 'firestore');
                res.status(200).send(html);
                return;
            }
            // doc 없음 → fallback으로 진행
        } catch (e) {
            if (e && e.message === 'TIMEOUT') {
                console.warn(`[viewSSR] Firestore timeout for id=${id}, falling back to snapshot`);
            } else {
                console.error(`[viewSSR] Firestore error for id=${id}:`, e && e.message);
            }
            // fallback으로 진행
        }

        // 3) 빌드타임 스냅샷 파일 fallback
        const filesnap = loadSnapshot(id);
        if (filesnap) {
            res.set('X-Source', 'snapshot-fallback');
            res.status(200).send(filesnap);
            return;
        }

        // 4) 전부 miss → 404 (Google에 stale URL 명확히 알림 — canonical 중복 경고 회피)
        // 200 + generic HTML로 응답하면 canonical이 view.html(id 없음)로 박혀 모든 stale id가
        // /view.html의 중복으로 색인되는 문제 발생.
        res.set('X-Source', 'not-found');
        res.status(404).send(loadDefaultView());
    }
);

exports.adminSetBanned = onCall(
    { region: REGION },
    async (request) => {
        const adminInfo = await assertAdmin(request.auth, 'user');
        const { targetUid, banned, reason } = request.data || {};

        if (!targetUid || typeof targetUid !== 'string') {
            throw new HttpsError("invalid-argument", "targetUid가 필요합니다.");
        }
        if (typeof banned !== 'boolean') {
            throw new HttpsError("invalid-argument", "banned는 boolean이어야 합니다.");
        }
        if (!reason || typeof reason !== 'string' || reason.trim().length < 2) {
            throw new HttpsError("invalid-argument", "사유(2자 이상)가 필요합니다.");
        }

        const userRef = db.doc(`users/${targetUid}`);
        const snap = await userRef.get();
        if (!snap.exists) {
            throw new HttpsError("not-found", "대상 유저를 찾을 수 없습니다.");
        }
        const before = snap.data().banned === true;

        // Firebase Auth 레벨 disabled 동기화 (로그인 자체 차단)
        try {
            await admin.auth().updateUser(targetUid, { disabled: banned });
        } catch (e) {
            // Auth 실패 시 Firestore도 건드리지 않음
            throw new HttpsError("internal", `Auth 업데이트 실패: ${e.message}`);
        }

        await userRef.update({ banned });

        await writeAdminLog({
            adminUid: adminInfo.uid,
            adminEmail: adminInfo.email,
            targetUid,
            action: banned ? 'ban' : 'unban',
            before,
            after: banned,
            reason: reason.trim(),
        });

        return { ok: true, before, after: banned };
    }
);

/**
 * admin이 클라이언트에서 직접 admin_logs를 기록하기 위한 RPC.
 * Rules에서 admin_logs write를 차단하기 때문에 이 함수를 경유해야 한다.
 *
 * @param {{ action: string, targetId?: string, before?: any, after?: any, reason?: string }} data
 *   action: "prefix.verb" 형식 (ex: "content.update", "ad.delete", "system.maintenance")
 *   허용 prefix(화이트리스트):
 *     - content.* → 'content' 권한
 *     - ad.*      → 'ad' 권한
 *     - user.*    → 'user' 권한
 *     - admin.*   → 'user' 권한
 *     - system.*  → super만
 *   미등록 prefix는 invalid-argument로 거부.
 */
exports.adminWriteAuditLog = onCall(
    { region: REGION },
    async (request) => {
        const caller = await assertAdmin(request.auth);
        const { action, targetId, before, after, reason } = request.data || {};

        if (typeof action !== 'string' || !/^[a-z]+\.[a-z_]+$/.test(action)) {
            throw new HttpsError("invalid-argument", "action 형식 오류: 'prefix.verb'");
        }

        const prefix = action.split('.')[0];

        const ALLOWED_PREFIXES = ['content', 'ad', 'user', 'admin', 'system'];
        if (!ALLOWED_PREFIXES.includes(prefix)) {
            throw new HttpsError(
                "invalid-argument",
                `알 수 없는 action prefix: '${prefix}'. 허용: ${ALLOWED_PREFIXES.join(', ')}`
            );
        }

        const permMap = {
            content: 'content',
            ad: 'ad',
            user: 'user',
            admin: 'user',
            system: null,
        };

        if (prefix === 'system' && !caller.isSuper) {
            throw new HttpsError("permission-denied", "system 액션은 super만 가능");
        }

        const requiredPerm = permMap[prefix];
        if (requiredPerm && !caller.isSuper && !caller.permissions.includes(requiredPerm)) {
            throw new HttpsError("permission-denied", `${requiredPerm} 권한 필요`);
        }

        try {
            await writeAdminLog({
                adminUid: caller.uid,
                adminEmail: caller.email,
                targetUid: targetId || null,
                action,
                before: before === undefined ? null : before,
                after: after === undefined ? null : after,
                reason: reason || '',
            });
        } catch (e) {
            console.error('[adminWriteAuditLog] writeAdminLog failed:', {
                error: e.message,
                code: e.code,
                stack: e.stack,
                payload: {
                    adminUid: caller.uid,
                    action,
                    targetId: targetId || null,
                    reason: reason || ''
                }
            });
            throw new HttpsError('internal', `감사 로그 저장 실패: ${e.message}`);
        }

        return { ok: true };
    }
);

Object.assign(exports, require('./xsolla'));
Object.assign(exports, require('./portone'));
