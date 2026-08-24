const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");
const PortoneWebhook = require("@portone/server-sdk").Webhook;

const db = admin.firestore();

const REGION = "asia-southeast1";

// ========================================
// ⚠️  포트원 라이브 모드 플래그 (서버 단일 진실 공급원)
// ========================================
// false : 테스트 — 테스트 채널(channel.type === "TEST") 결제만 지급 허용.
//         실채널 결제가 들어와도 지급 거부 (설정 실수 방어).
// true  : 라이브 — 실채널(channel.type === "LIVE") 결제만 지급 허용.
//         테스트 채널 결제로는 gem 지급 불가 (무과금 지급 exploit 방어).
//
// ── 실결제 오픈 전환 절차 ──
//   1. 포트원 콘솔에서 실채널 개설(토스 심사 통과 후) → 프론트 .env 채널키 교체
//   2. 이 상수를 true 로 변경
//   3. firebase deploy --only functions:createPortoneOrder,functions:verifyPortonePayment,functions:portoneWebhook
//   4. 실카드 소액 테스트 (gem_10 = ₩1,000) → purchases/users 문서 확인
const PORTONE_LIVE_MODE = false;

const PORTONE_API_BASE = "https://api.portone.io";

// ── Secrets ──
const PORTONE_API_SECRET = defineSecret("PORTONE_API_SECRET");         // 결제 조회/취소 API 인증
const PORTONE_WEBHOOK_SECRET = defineSecret("PORTONE_WEBHOOK_SECRET"); // webhook 서명 검증

// ========================================
// 1) createPortoneOrder (onCall) — 사전주문
//    클라가 상점에서 패키지를 고르면 호출.
//    서버가 paymentId 를 발급하고 purchases/{paymentId} 를 pending 으로 생성.
//    금액(expectedAmount)은 반드시 Firestore gem_packages 기준 — 클라 금액은 신뢰하지 않음.
// ========================================
exports.createPortoneOrder = onCall(
    { region: REGION },
    async (request) => {
        const uid = request.auth && request.auth.uid;
        if (!uid) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { packageId } = request.data || {};
        if (!packageId || typeof packageId !== "string") {
            throw new HttpsError("invalid-argument", "packageId가 필요합니다.");
        }

        // 유저 검증 (createXsollaToken 과 동일 정책)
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

        const gemAmount = Number(pkg.gemAmount) || 0;
        const expectedAmount = Number(pkg.priceKRW) || 0;
        if (!(gemAmount > 0) || !(expectedAmount > 0)) {
            throw new HttpsError("failed-precondition", "상품 가격 정보가 올바르지 않습니다.");
        }

        // paymentId = purchases 문서 ID = 포트원 결제 ID. 서버만 발급 (멱등 키).
        // 영숫자/언더스코어만 — Toss orderId 제약(6~64자, [A-Za-z0-9_-]) 내.
        const paymentId = `${uid}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

        const orderName =
            (pkg.displayName && pkg.displayName.ko) || `Gem ${gemAmount}`;

        await db.doc(`purchases/${paymentId}`).set({
            uid,
            status: "pending",
            packageId,
            gemAmount,
            expectedAmount,
            currency: "KRW",
            provider: "portone",
            createdAt: FieldValue.serverTimestamp(),
        });

        const userEmail =
            userData.email || (request.auth.token && request.auth.token.email) || "";

        console.log(`[createPortoneOrder] ok uid=${uid} pkg=${packageId} paymentId=${paymentId} amount=${expectedAmount} live=${PORTONE_LIVE_MODE}`);

        return {
            paymentId,
            orderName,
            amount: expectedAmount,
            currency: "KRW",
            customer: { email: userEmail },
        };
    }
);

// ── 포트원 결제 단건 조회 ──
async function fetchPortonePayment(paymentId, apiSecret) {
    const url = `${PORTONE_API_BASE}/payments/${encodeURIComponent(paymentId)}`;
    let resp;
    try {
        resp = await fetch(url, {
            headers: { "Authorization": `PortOne ${apiSecret}` },
        });
    } catch (e) {
        console.error("[fetchPortonePayment] fetch failed:", e && e.message);
        throw new HttpsError("internal", "결제 서버 통신에 실패했습니다.");
    }
    if (resp.status === 404) return null;
    if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        console.error(`[fetchPortonePayment] PortOne ${resp.status}: ${text}`);
        throw new HttpsError("internal", "결제 조회에 실패했습니다.");
    }
    return resp.json();
}

// ========================================
// 2) 지급 공통 경로 — verify(콜백)와 webhook(Transaction.Paid) 이 공유.
//    사전주문(pending) 레코드 대비 진위·금액 검증 후 Firestore 트랜잭션으로 멱등 지급.
// ========================================
async function completePortonePayment(paymentId, payment) {
    const purchaseRef = db.doc(`purchases/${paymentId}`);
    const preSnap = await purchaseRef.get();

    if (!preSnap.exists) {
        // 사전주문 없는 paymentId — 우리 서버가 발급한 결제가 아님
        console.warn(`[completePortonePayment] unknown paymentId=${paymentId}`);
        throw new HttpsError("not-found", "주문 정보를 찾을 수 없습니다.");
    }
    const pre = preSnap.data() || {};

    if (pre.status === "completed") {
        console.log(`[completePortonePayment] already completed paymentId=${paymentId} — skipping`);
        return { alreadyCompleted: true, gemAmount: Number(pre.gemAmount) || 0 };
    }
    if (pre.status === "refunded") {
        throw new HttpsError("failed-precondition", "이미 환불된 결제입니다.");
    }

    // ── 검증 1: 결제 상태 ──
    if (!payment || payment.status !== "PAID") {
        throw new HttpsError("failed-precondition", "결제가 완료되지 않았습니다.");
    }

    // ── 검증 2: 채널 모드 (테스트↔라이브 교차 지급 차단) ──
    const channelType = payment.channel && payment.channel.type; // "LIVE" | "TEST"
    const expectedChannelType = PORTONE_LIVE_MODE ? "LIVE" : "TEST";
    if (channelType !== expectedChannelType) {
        console.error(`[completePortonePayment] channel type mismatch paymentId=${paymentId} got=${channelType} expected=${expectedChannelType}`);
        throw new HttpsError("failed-precondition", "결제 채널 모드가 올바르지 않습니다.");
    }

    // ── 검증 3: 금액·통화 위변조 ──
    const paidTotal = payment.amount && Number(payment.amount.total);
    const expectedAmount = Number(pre.expectedAmount) || 0;
    if (paidTotal !== expectedAmount || payment.currency !== pre.currency) {
        console.error(`[completePortonePayment] AMOUNT MISMATCH paymentId=${paymentId} paid=${paidTotal}${payment.currency} expected=${expectedAmount}${pre.currency}`);
        await purchaseRef.set({
            status: "failed",
            failReason: "amount_mismatch",
            rawPayment: payment,
            failedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        throw new HttpsError("failed-precondition", "결제 금액 검증에 실패했습니다.");
    }

    const uid = pre.uid;
    const gemAmount = Number(pre.gemAmount) || 0;
    if (!uid || !(gemAmount > 0)) {
        throw new HttpsError("internal", "주문 정보가 손상되었습니다.");
    }

    const userRef = db.doc(`users/${uid}`);

    // ── 멱등 지급 트랜잭션 (xsolla handlePayment 와 동일 패턴) ──
    const result = await db.runTransaction(async (t) => {
        const pSnap = await t.get(purchaseRef);
        const p = pSnap.data() || {};
        if (p.status === "completed") {
            return { alreadyCompleted: true };
        }

        const uSnap = await t.get(userRef);
        if (!uSnap.exists) {
            throw new HttpsError("not-found", "유저 정보를 찾을 수 없습니다.");
        }

        t.set(purchaseRef, {
            status: "completed",
            portoneTxId: String(payment.transactionId || ""),
            pgProvider: String((payment.channel && payment.channel.pgProvider) || ""),
            pgTxId: String(payment.pgTxId || ""),
            method: String((payment.method && payment.method.type) || ""),
            approvedAt: payment.paidAt ? new Date(payment.paidAt) : FieldValue.serverTimestamp(),
            completedAt: FieldValue.serverTimestamp(),
            rawPayment: payment,
        }, { merge: true });

        t.update(userRef, {
            gem: FieldValue.increment(gemAmount),
            lifetimeGemPurchased: FieldValue.increment(gemAmount),
        });

        return { alreadyCompleted: false };
    });

    if (!result.alreadyCompleted) {
        console.log(`[completePortonePayment] ok paymentId=${paymentId} uid=${uid} +${gemAmount}gem pg=${payment.channel && payment.channel.pgProvider}`);
    }
    return { ...result, gemAmount };
}

// ========================================
// 3) verifyPortonePayment (onCall) — 지급의 핵심
//    결제 성공 콜백(SPA Promise 응답 / 리다이렉트 복귀)에서 클라가 호출.
// ========================================
exports.verifyPortonePayment = onCall(
    {
        region: REGION,
        secrets: [PORTONE_API_SECRET],
    },
    async (request) => {
        const uid = request.auth && request.auth.uid;
        if (!uid) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { paymentId } = request.data || {};
        if (!paymentId || typeof paymentId !== "string") {
            throw new HttpsError("invalid-argument", "paymentId가 필요합니다.");
        }

        // 본인 주문만 verify 가능 (webhook 경로는 이 제한 없음)
        const preSnap = await db.doc(`purchases/${paymentId}`).get();
        if (!preSnap.exists) {
            throw new HttpsError("not-found", "주문 정보를 찾을 수 없습니다.");
        }
        if ((preSnap.data() || {}).uid !== uid) {
            throw new HttpsError("permission-denied", "본인의 주문이 아닙니다.");
        }

        const payment = await fetchPortonePayment(paymentId, PORTONE_API_SECRET.value());
        if (!payment) {
            throw new HttpsError("not-found", "포트원에서 결제를 찾을 수 없습니다.");
        }

        const result = await completePortonePayment(paymentId, payment);
        return { ok: true, ...result };
    }
);

// ========================================
// 4) portoneWebhook (onRequest) — 보조 지급/환불 경로
//    콜백 유실 백업 + 취소/환불 반영. cors 미적용 (rawBody 보존 필수).
//    지급은 completePortonePayment 와 동일 경로라 중복 안전(멱등).
// ========================================
exports.portoneWebhook = onRequest(
    {
        region: REGION,
        secrets: [PORTONE_API_SECRET, PORTONE_WEBHOOK_SECRET],
        invoker: "public",
        timeoutSeconds: 60,
        concurrency: 80,
    },
    async (req, res) => {
        try {
            if (req.method !== "POST") {
                res.status(405).json({ error: "POST only" });
                return;
            }
            if (!req.rawBody) {
                res.status(400).json({ error: "Missing body" });
                return;
            }

            const rawBody = req.rawBody.toString("utf8");

            // 서명 검증 (@portone/server-sdk — Standard Webhooks 스펙)
            let webhook;
            try {
                webhook = await PortoneWebhook.verify(
                    PORTONE_WEBHOOK_SECRET.value(),
                    rawBody,
                    req.headers
                );
            } catch (e) {
                console.warn("[portoneWebhook] signature verification failed:", e && e.message);
                res.status(401).json({ error: "Invalid signature" });
                return;
            }

            const type = webhook && webhook.type;
            const paymentId = webhook && webhook.data && webhook.data.paymentId;
            console.log(`[portoneWebhook] received type=${type} paymentId=${paymentId}`);

            if (!paymentId) {
                res.status(200).json({ ok: true, ignored: type });
                return;
            }

            switch (type) {
                case "Transaction.Paid": {
                    // webhook 페이로드를 그대로 믿지 않고 반드시 재조회 후 지급
                    const payment = await fetchPortonePayment(paymentId, PORTONE_API_SECRET.value());
                    if (!payment) {
                        res.status(200).json({ ok: true, ignored: "payment_not_found" });
                        return;
                    }
                    try {
                        await completePortonePayment(paymentId, payment);
                    } catch (e) {
                        // 사전주문 없음 등 비즈니스 거부는 재시도해도 동일 — 200 으로 종결
                        console.warn(`[portoneWebhook] paid handling rejected paymentId=${paymentId}: ${e.message}`);
                    }
                    res.status(200).json({ ok: true });
                    return;
                }

                case "Transaction.Cancelled":
                case "Transaction.PartialCancelled": {
                    await refundPortonePayment(paymentId);
                    res.status(200).json({ ok: true });
                    return;
                }

                case "Transaction.Failed": {
                    // pending 주문만 failed 로 마킹 (완료 건은 건드리지 않음)
                    const ref = db.doc(`purchases/${paymentId}`);
                    const snap = await ref.get();
                    if (snap.exists && (snap.data() || {}).status === "pending") {
                        await ref.set({
                            status: "failed",
                            failReason: "pg_failed",
                            failedAt: FieldValue.serverTimestamp(),
                        }, { merge: true });
                    }
                    res.status(200).json({ ok: true });
                    return;
                }

                default:
                    res.status(200).json({ ok: true, ignored: type });
                    return;
            }
        } catch (err) {
            console.error("[portoneWebhook] internal error:", err && err.stack);
            // 5xx 응답 시 포트원이 재시도 — 일시 오류(트랜잭션 충돌 등) 복구용
            res.status(500).json({ error: "Internal error" });
        }
    }
);

// ── 환불: gem 차감 (xsolla handleRefund 와 동일 정책 — 음수 잔액 허용) ──
async function refundPortonePayment(paymentId) {
    const purchaseRef = db.doc(`purchases/${paymentId}`);

    await db.runTransaction(async (t) => {
        const pSnap = await t.get(purchaseRef);
        if (!pSnap.exists) {
            console.warn(`[refundPortonePayment] purchase not found paymentId=${paymentId}`);
            return;
        }
        const p = pSnap.data() || {};
        if (p.status === "refunded") {
            console.log(`[refundPortonePayment] already refunded paymentId=${paymentId} — skipping`);
            return;
        }

        // 결제 완료 전 취소(pending) 는 gem 차감 없이 failed 처리
        if (p.status !== "completed") {
            t.set(purchaseRef, {
                status: "failed",
                failReason: "cancelled_before_completion",
                failedAt: FieldValue.serverTimestamp(),
            }, { merge: true });
            return;
        }

        const uid = p.uid;
        const gemAmount = Number(p.gemAmount) || 0;

        t.update(purchaseRef, {
            status: "refunded",
            refundedAt: FieldValue.serverTimestamp(),
        });

        if (uid && gemAmount > 0) {
            t.update(db.doc(`users/${uid}`), {
                gem: FieldValue.increment(-gemAmount),
                lifetimeGemPurchased: FieldValue.increment(-gemAmount),
            });
        }

        console.log(`[refundPortonePayment] ok paymentId=${paymentId} uid=${uid} -${gemAmount}gem`);
    });
}

// 배포: firebase deploy --only functions:createPortoneOrder,functions:verifyPortonePayment,functions:portoneWebhook
