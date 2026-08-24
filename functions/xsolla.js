const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");

const db = admin.firestore();

const REGION = "asia-southeast1";

// ========================================
// ⚠️  Xsolla 샌드박스 모드 플래그 (서버 단일 진실 공급원)
// ========================================
// true  : 샌드박스 — PayStation 에서 테스트 카드 4111 1111 1111 1111 로만 결제 가능,
//         실제 돈 차감 없음. 한국 결제 수단은 샌드박스에서 전부 막혀있음 (정상).
// false : 실결제 — 실제 카드/간편결제로 결제, 실제 돈 차감.
//
// ── 실결제 오픈 전환 절차 ──
//   1. 이 상수를 false 로 변경
//   2. firebase deploy --only functions:createXsollaToken  (재배포)
//   3. 실제 카드로 소액 테스트 (gem_10 = ₩1,000)
//   4. Firestore purchases/{invoiceId} 생성 + users/{uid}.gem 증액 확인
//
// 클라는 sandbox 플래그를 보내지 않는다. 서버가 단일 진실 공급원.
const XSOLLA_SANDBOX_MODE = true;

// ========================================
// PayStation UI 테마 — armiicraft 커스텀 테마
// Xsolla Publisher Account → PayStation → UI Themes 에서 발급된 ID.
// settings.ui.theme 에 토큰 발급 단계에서 박힘 (클라 widget.init() 파라미터 아님).
// 샌드박스/실결제 동일 ID 적용.
// ========================================
const XSOLLA_THEME_ID = "69f066bff1ace3c0a7e1862d";

// ── Secrets ──
const XSOLLA_PROJECT_KEY = defineSecret("XSOLLA_PROJECT_KEY");   // webhook 서명 검증용
const XSOLLA_MERCHANT_ID = defineSecret("XSOLLA_MERCHANT_ID");   // Basic Auth
const XSOLLA_PROJECT_ID = defineSecret("XSOLLA_PROJECT_ID");     // token 생성 시 project_id
const XSOLLA_API_KEY = defineSecret("XSOLLA_API_KEY");           // Basic Auth

// ── 커스텀 에러 헬퍼 (webhook 응답 상태 제어용) ──
function xsollaError(status, code, message) {
    const err = new Error(message || code);
    err.xsollaStatus = status;
    err.code = code;
    return err;
}

// ========================================
// 1) createXsollaToken (onCall)
//    클라가 gem 상점 버튼 눌렀을 때 호출.
//    Xsolla Payment Token API에 POST 해서 token을 받아 클라에 반환.
// ========================================
exports.createXsollaToken = onCall(
    {
        region: REGION,
        secrets: [XSOLLA_MERCHANT_ID, XSOLLA_PROJECT_ID, XSOLLA_API_KEY],
    },
    async (request) => {
        const uid = request.auth && request.auth.uid;
        if (!uid) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { packageId } = request.data || {};
        if (!packageId || typeof packageId !== "string") {
            throw new HttpsError("invalid-argument", "packageId가 필요합니다.");
        }

        // 유저 검증
        const userSnap = await db.doc(`users/${uid}`).get();
        if (!userSnap.exists) {
            throw new HttpsError("not-found", "유저 정보를 찾을 수 없습니다.");
        }
        const userData = userSnap.data() || {};
        if (userData.banned === true) {
            throw new HttpsError("permission-denied", "이용 제한된 계정입니다.");
        }

        // 패키지 검증 (가격/수량은 반드시 Firestore 기준)
        const pkgSnap = await db.doc(`gem_packages/${packageId}`).get();
        if (!pkgSnap.exists) {
            throw new HttpsError("not-found", "존재하지 않는 상품입니다.");
        }
        const pkg = pkgSnap.data() || {};
        if (pkg.active === false) {
            throw new HttpsError("failed-precondition", "판매 중단된 상품입니다.");
        }

        const apiKey = XSOLLA_API_KEY.value();
        const projectId = XSOLLA_PROJECT_ID.value();
        // XSOLLA_MERCHANT_ID 는 v2 에서만 사용했음 — v3 에서는 더 이상 필요 없음.
        // Secret 자체는 함수 secrets 배열에 유지 (롤백 대비).

        const userEmail = userData.email || (request.auth.token && request.auth.token.email) || "";
        const externalId = `${uid}_${Date.now()}`;

        // ─────────────────────────────────────────────────────────────
        // Xsolla v3 Payment Token API (Catalog / Payment server-side)
        //   POST https://store.xsolla.com/api/v3/project/{project_id}/admin/payment/token
        //
        //   v2 와의 차이 (Xsolla APAC 확인 + 공식 docs):
        //   - URL: store.xsolla.com/api/v3/project/{project_id}/admin/payment/token
        //   - Auth: Basic(project_id:api_key)   ← v2 는 merchant_id:api_key
        //   - Body: purchase.items[] { sku, quantity }  ← v2 의 virtual_items.items[].amount 아님
        //   - Sandbox: top-level "sandbox": true  ← v2 의 settings.mode:"sandbox" 아님
        //   - settings.project_id 는 URL path 로 이동 → body 에 남기면 에러 가능성
        //
        //   v2 는 purchase.virtual_items 를 더이상 SKU 기반으로 처리하지 않아
        //   한국 결제수단에서 "오류 2002" (아이템 없음) 로 전부 실패했다.
        // ─────────────────────────────────────────────────────────────
        const body = {
            sandbox: XSOLLA_SANDBOX_MODE,
            user: {
                id: { value: uid },
                email: { value: userEmail },
                country: { value: pkg.country || "KR" },
            },
            purchase: {
                items: [
                    { sku: pkg.xsollaSku || packageId, quantity: 1 },
                ],
            },
            settings: {
                external_id: externalId,
                return_url: pkg.returnUrl || "https://armiicraft.com/mypage.html",
                ui: {
                    theme: XSOLLA_THEME_ID,
                },
            },
        };

        // v3 Basic auth: project_id:api_key (← 여기가 v2 와 달라서 놓치면 401)
        const basic = Buffer.from(`${projectId}:${apiKey}`).toString("base64");
        const url = `https://store.xsolla.com/api/v3/project/${projectId}/admin/payment/token`;

        let resp;
        try {
            resp = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Basic ${basic}`,
                },
                body: JSON.stringify(body),
            });
        } catch (e) {
            console.error("[createXsollaToken] fetch failed:", e && e.message);
            throw new HttpsError("internal", "결제 서버 통신에 실패했습니다.");
        }

        if (!resp.ok) {
            const text = await resp.text().catch(() => "");
            console.error(`[createXsollaToken] Xsolla ${resp.status}: ${text}`);
            throw new HttpsError("internal", "결제 토큰 발급에 실패했습니다.");
        }

        let json;
        try {
            json = await resp.json();
        } catch (e) {
            console.error("[createXsollaToken] invalid JSON from Xsolla");
            throw new HttpsError("internal", "결제 서버 응답이 올바르지 않습니다.");
        }

        console.log(`[createXsollaToken] ok uid=${uid} pkg=${packageId} externalId=${externalId} sandbox=${XSOLLA_SANDBOX_MODE}`);

        return { token: json.token, sandbox: XSOLLA_SANDBOX_MODE };
    }
);

// ========================================
// 2) xsollaWebhook (onRequest)
//    Xsolla → 우리 서버 webhook.
//    - 절대 cors 미들웨어 씌우지 말 것 (rawBody 보존 필수)
// ========================================
exports.xsollaWebhook = onRequest(
    {
        region: REGION,
        secrets: [XSOLLA_PROJECT_KEY],
        invoker: "public",
        timeoutSeconds: 60,
        concurrency: 80,
    },
    async (req, res) => {
        try {
            if (req.method !== "POST") {
                res.status(405).json({ error: { code: "METHOD_NOT_ALLOWED", message: "POST only" } });
                return;
            }

            // 서명 검증
            const authHeader = req.get("Authorization") || req.get("authorization") || "";
            const sigMatch = authHeader.match(/^Signature\s+(.+)$/i);
            if (!sigMatch) {
                console.warn("[xsollaWebhook] missing Signature header");
                res.status(401).json({ error: { code: "INVALID_SIGNATURE", message: "Signature mismatch" } });
                return;
            }
            const providedSig = sigMatch[1].trim();

            if (!req.rawBody) {
                console.warn("[xsollaWebhook] missing rawBody");
                res.status(400).json({ error: { code: "INVALID_PAYLOAD", message: "Missing body" } });
                return;
            }

            const projectKey = XSOLLA_PROJECT_KEY.value();
            const expected = crypto
                .createHash("sha1")
                .update(req.rawBody.toString("utf8") + projectKey)
                .digest("hex");

            // timing-safe compare (길이 같을 때만)
            let match = false;
            if (providedSig.length === expected.length) {
                try {
                    match = crypto.timingSafeEqual(
                        Buffer.from(providedSig, "utf8"),
                        Buffer.from(expected, "utf8")
                    );
                } catch (_) {
                    match = false;
                }
            }
            if (!match) {
                console.warn(`[xsollaWebhook] signature mismatch: got=${providedSig.slice(0, 8)}... expected=${expected.slice(0, 8)}...`);
                res.status(401).json({ error: { code: "INVALID_SIGNATURE", message: "Signature mismatch" } });
                return;
            }

            const payload = req.body || {};
            const notificationType = payload.notification_type;

            // 진단용: 어떤 notification_type 이 어떤 top-level key 구조로 오는지 기록.
            // (rawPayload 는 purchases/{invoiceId} 에 저장되므로 여기선 상위 구조만)
            if (notificationType) {
                console.log(`[xsollaWebhook] received type=${notificationType} keys=[${Object.keys(payload).join(",")}]`);
            }

            switch (notificationType) {
                case "user_validation":
                    await handleUserValidation(payload, res);
                    return; // handleUserValidation이 직접 응답

                case "payment":        // v2 Merchant/Store
                case "order_paid":     // v3 Catalog (현행)
                    await handlePayment(payload);
                    res.status(204).send("");
                    return;

                case "refund":           // v2
                case "order_canceled":   // v3 Catalog (환불/취소)
                    await handleRefund(payload);
                    res.status(204).send("");
                    return;

                default:
                    console.log(`[xsollaWebhook] ignored notification_type=${notificationType}`);
                    res.status(200).json({ ok: true, ignored: notificationType });
                    return;
            }
        } catch (err) {
            if (err && typeof err.xsollaStatus === "number") {
                console.warn(`[xsollaWebhook] ${err.code}: ${err.message}`);
                res.status(err.xsollaStatus).json({
                    error: { code: err.code, message: err.message || err.code },
                });
                return;
            }
            console.error("[xsollaWebhook] internal error:", err && err.stack);
            res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal error" } });
        }
    }
);

// ── user_validation: 유저 존재 & 밴 여부 확인 ──
async function handleUserValidation(payload, res) {
    const uid = payload && payload.user && payload.user.id;
    if (!uid) {
        res.status(400).json({ error: { code: "INVALID_USER", message: "User id missing" } });
        return;
    }
    const snap = await db.doc(`users/${uid}`).get();
    if (!snap.exists) {
        console.warn(`[user_validation] unknown user uid=${uid}`);
        res.status(400).json({ error: { code: "INVALID_USER", message: "Unknown user" } });
        return;
    }
    if (snap.data().banned === true) {
        console.warn(`[user_validation] banned user uid=${uid}`);
        res.status(400).json({ error: { code: "INVALID_USER", message: "User is banned" } });
        return;
    }
    res.status(204).send("");
}

// ========================================
// 3) handlePayment
// ========================================
async function handlePayment(payload) {
    // ── 웹훅 구조 맵 (v3 / v2 이벤트 둘 다 지원) ──
    //
    // v3 Catalog "order_paid":
    //   payload.order.id                           → invoiceId
    //   payload.user.external_id                   → uid
    //   payload.items[]                            → 구매 아이템 배열 (top-level)
    //       items[n].sku  가 "gem" 이면 virtual_currency (지급 재화 자체)
    //       items[n].sku  가 "gem_10" 등이면 Virtual Currency Package (우리 패키지 SKU)
    //       items[n].type = "virtual_currency" | "virtual_good" | ...
    //   payload.billing.purchase.total.amount / currency
    //   payload.billing.transaction.id / external_id
    //
    // v2 "payment" (구버전 하위호환):
    //   payload.transaction.id / payment_id / external_id
    //   payload.user.id
    //   payload.purchase.virtual_items.items[0].sku  (Store)
    //   payload.purchase.virtual_currency.sku        (Direct)
    //   payload.purchase.checkout.{sku,amount}
    //
    const user = payload.user || {};
    const order = payload.order || {};                              // v3
    const billing = payload.billing || {};                          // v3
    const billingTx = billing.transaction || {};                    // v3
    const billingTotal = (billing.purchase && billing.purchase.total) || {}; // v3
    const topItems = Array.isArray(payload.items) ? payload.items : []; // v3
    const tx = payload.transaction || {};                           // v2
    const purchase = payload.purchase || {};                        // v2
    const purchaseItems = Array.isArray(purchase.items) ? purchase.items : [];
    const vi = purchase.virtual_items || {};                        // v2 Store
    const viItems = Array.isArray(vi.items) ? vi.items : [];
    const viItem = viItems[0] || {};
    const vc = purchase.virtual_currency || {};                     // v2 Direct
    const checkout = purchase.checkout || {};                       // v2

    // ── items 전수 조사: 패키지 SKU (gem_10 등) 와 재화 아이템 (sku=gem) 분리 ──
    // v3 order_paid 페이로드에서 items[0] 이 "gem" (재화)로 오는 케이스가 확인됨.
    // 패키지 SKU 패턴(gem_<숫자>)을 우선 탐색하고, 못 찾으면 재화 아이템을 quantity
    // 기반으로 직접 지급 (fallback) — 이중 안전망.
    const allItems = [...topItems, ...purchaseItems, ...viItems];
    let packageSku = "";
    let directCurrencyItem = null;
    for (const it of allItems) {
        if (!it || !it.sku) continue;
        if (/^gem_\d+$/.test(it.sku)) {
            packageSku = it.sku;
        } else if (it.sku === "gem" || it.type === "virtual_currency") {
            directCurrencyItem = it;
        }
    }

    const invoiceId =
        (order.id != null ? String(order.id) : "") ||
        (billingTx.id != null ? String(billingTx.id) : "") ||
        (tx.id != null ? String(tx.id) : "");
    const uid = String(user.external_id || user.id || "");
    const xsollaSku = packageSku || viItem.sku || vc.sku || checkout.sku || "";

    if (!invoiceId || !uid) {
        throw xsollaError(400, "INVALID_PAYLOAD", "invoiceId/uid missing");
    }

    // ── gemAmount 결정 (3단 fallback) ──
    // 1) 패키지 SKU 있으면 → gem_packages 역조회 (bonus 포함된 정확한 수량)
    // 2) 재화 아이템 (sku=gem) 의 quantity 직접 사용 → Xsolla 패키지 정의에서 풀린
    //    최종 재화 수량이 들어와있음 (예: gem_10 은 quantity=10, gem_100 은 107 등)
    // 3) v2 옛 경로 vc.quantity
    let gemAmount = 0;
    let packageId = "";

    if (xsollaSku) {
        const pkgQuery = await db
            .collection("gem_packages")
            .where("xsollaSku", "==", xsollaSku)
            .limit(1)
            .get();
        if (!pkgQuery.empty) {
            const pkgDoc = pkgQuery.docs[0];
            const pkg = pkgDoc.data() || {};
            packageId = pkgDoc.id;
            gemAmount = Number(pkg.gemAmount) || 0;
        }
    }

    if (!gemAmount && directCurrencyItem) {
        const qty = Number(directCurrencyItem.quantity) || 0;
        if (qty > 0) {
            gemAmount = qty;
            packageId = packageId || "direct_gem_credit";
            console.log(`[handlePayment] direct_gem_credit fallback — gem=${qty} (currencySku=${directCurrencyItem.sku}, invoice=${invoiceId})`);
        }
    }

    if (!gemAmount) {
        const fallback = Number(vc.quantity) || 0;
        console.warn(`[handlePayment] all paths miss — vc.quantity=${fallback} (sku=${xsollaSku}, invoice=${invoiceId})`);
        gemAmount = fallback;
    }

    if (!(gemAmount > 0)) {
        throw xsollaError(400, "INVALID_PAYLOAD", "gemAmount must be > 0");
    }

    const purchaseRef = db.doc(`purchases/${invoiceId}`);
    const userRef = db.doc(`users/${uid}`);

    await db.runTransaction(async (t) => {
        const pSnap = await t.get(purchaseRef);
        if (pSnap.exists) {
            console.log(`[handlePayment] duplicate invoice ${invoiceId} — skipping`);
            return;
        }

        const uSnap = await t.get(userRef);
        if (!uSnap.exists) {
            throw xsollaError(400, "INVALID_USER", "User not found");
        }

        t.set(purchaseRef, {
            uid,
            status: "completed",
            gemAmount,
            priceKRW: Number(billingTotal.amount) || Number(checkout.amount) || 0,
            currency: billingTotal.currency || "KRW",
            xsollaPaymentId: String(billingTx.id || tx.payment_id || ""),
            xsollaSku,
            packageId,
            externalId: String(billingTx.external_id || tx.external_id || ""),
            createdAt: FieldValue.serverTimestamp(),
            rawPayload: payload,
        });

        t.update(userRef, {
            gem: FieldValue.increment(gemAmount),
            lifetimeGemPurchased: FieldValue.increment(gemAmount),
        });
    });

    console.log(`[handlePayment] ok invoice=${invoiceId} uid=${uid} +${gemAmount}gem sku=${xsollaSku}`);
}

// ========================================
// 4) handleRefund
// ========================================
async function handleRefund(payload) {
    // v3 order_canceled / v2 refund 둘 다 대응 (invoiceId 경로 맵은 handlePayment 참고)
    const tx = payload.transaction || {};
    const order = payload.order || {};
    const billingTx = (payload.billing && payload.billing.transaction) || {};
    const invoiceId =
        (order.id != null ? String(order.id) : "") ||
        (billingTx.id != null ? String(billingTx.id) : "") ||
        (tx.id != null ? String(tx.id) : "");
    if (!invoiceId) {
        throw xsollaError(400, "INVALID_PAYLOAD", "invoiceId missing");
    }

    const purchaseRef = db.doc(`purchases/${invoiceId}`);

    await db.runTransaction(async (t) => {
        const pSnap = await t.get(purchaseRef);
        if (!pSnap.exists) {
            throw xsollaError(400, "INVALID_INVOICE", "Purchase not found");
        }
        const p = pSnap.data() || {};
        if (p.status === "refunded") {
            console.log(`[handleRefund] already refunded invoice=${invoiceId} — skipping`);
            return;
        }

        const uid = p.uid;
        const gemAmount = Number(p.gemAmount) || 0;

        t.update(purchaseRef, {
            status: "refunded",
            refundedAt: FieldValue.serverTimestamp(),
        });

        if (uid && gemAmount > 0) {
            // 음수 잔액 허용 — 잔액 체크 없이 그대로 차감
            t.update(db.doc(`users/${uid}`), {
                gem: FieldValue.increment(-gemAmount),
                lifetimeGemPurchased: FieldValue.increment(-gemAmount),
            });
        }

        console.log(`[handleRefund] ok invoice=${invoiceId} uid=${uid} -${gemAmount}gem`);
    });
}

// ========================================
// 5) consumeGemForContent (onCall)
//    유료 도안 구매 시 gem 차감 (클라측 updateDoc 로직을 서버로 이관).
// ========================================
exports.consumeGemForContent = onCall(
    { region: REGION },
    async (request) => {
        const uid = request.auth && request.auth.uid;
        if (!uid) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { contentId } = request.data || {};
        if (!contentId || typeof contentId !== "string") {
            throw new HttpsError("invalid-argument", "contentId가 필요합니다.");
        }

        const contentRef = db.doc(`content_items/${contentId}`);
        const userRef = db.doc(`users/${uid}`);

        const result = await db.runTransaction(async (t) => {
            const [cSnap, uSnap] = await Promise.all([t.get(contentRef), t.get(userRef)]);

            if (!cSnap.exists) {
                throw new HttpsError("not-found", "도안을 찾을 수 없습니다.");
            }
            if (!uSnap.exists) {
                throw new HttpsError("not-found", "유저 정보를 찾을 수 없습니다.");
            }

            const user = uSnap.data() || {};
            if (user.banned === true) {
                throw new HttpsError("permission-denied", "이용 제한된 계정입니다.");
            }

            const content = cSnap.data() || {};
            const price = content.price || {};
            if (price.type !== "paid") {
                throw new HttpsError("failed-precondition", "유료 도안이 아닙니다.");
            }
            const priceValue = Number(price.value) || 0;

            const owned = (user.stats && Array.isArray(user.stats.paidDownloadIds))
                ? user.stats.paidDownloadIds
                : [];
            if (owned.includes(String(contentId))) {
                return { alreadyOwned: true, newGemBalance: Number(user.gem) || 0 };
            }

            const currentGem = Number(user.gem) || 0;
            if (currentGem < priceValue) {
                throw new HttpsError("failed-precondition", "gem이 부족합니다.");
            }

            const newGemBalance = currentGem - priceValue;
            t.update(userRef, {
                gem: newGemBalance,
                "stats.paidDownloadIds": FieldValue.arrayUnion(String(contentId)),
            });

            return { alreadyOwned: false, newGemBalance };
        });

        console.log(`[consumeGemForContent] uid=${uid} content=${contentId} alreadyOwned=${result.alreadyOwned} newGem=${result.newGemBalance}`);
        return { ok: true, ...result };
    }
);

// ========================================
// 6) consumePointForContent (onCall)
//    consumeGemForContent와 동일 구조, point / pointDownloadIds 버전.
// ========================================
exports.consumePointForContent = onCall(
    { region: REGION },
    async (request) => {
        const uid = request.auth && request.auth.uid;
        if (!uid) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { contentId } = request.data || {};
        if (!contentId || typeof contentId !== "string") {
            throw new HttpsError("invalid-argument", "contentId가 필요합니다.");
        }

        const contentRef = db.doc(`content_items/${contentId}`);
        const userRef = db.doc(`users/${uid}`);

        const result = await db.runTransaction(async (t) => {
            const [cSnap, uSnap] = await Promise.all([t.get(contentRef), t.get(userRef)]);

            if (!cSnap.exists) {
                throw new HttpsError("not-found", "도안을 찾을 수 없습니다.");
            }
            if (!uSnap.exists) {
                throw new HttpsError("not-found", "유저 정보를 찾을 수 없습니다.");
            }

            const user = uSnap.data() || {};
            if (user.banned === true) {
                throw new HttpsError("permission-denied", "이용 제한된 계정입니다.");
            }

            const content = cSnap.data() || {};
            const price = content.price || {};
            if (price.type !== "point") {
                throw new HttpsError("failed-precondition", "포인트 도안이 아닙니다.");
            }
            const priceValue = Number(price.value) || 0;

            const owned = (user.stats && Array.isArray(user.stats.pointDownloadIds))
                ? user.stats.pointDownloadIds
                : [];
            if (owned.includes(String(contentId))) {
                return { alreadyOwned: true, newPointBalance: Number(user.point) || 0 };
            }

            const currentPoint = Number(user.point) || 0;
            if (currentPoint < priceValue) {
                throw new HttpsError("failed-precondition", "point가 부족합니다.");
            }

            const newPointBalance = currentPoint - priceValue;
            t.update(userRef, {
                point: newPointBalance,
                "stats.pointDownloadIds": FieldValue.arrayUnion(String(contentId)),
            });

            return { alreadyOwned: false, newPointBalance };
        });

        console.log(`[consumePointForContent] uid=${uid} content=${contentId} alreadyOwned=${result.alreadyOwned} newPoint=${result.newPointBalance}`);
        return { ok: true, ...result };
    }
);

// 배포: firebase deploy --only functions:createXsollaToken,functions:xsollaWebhook,functions:consumeGemForContent,functions:consumePointForContent
