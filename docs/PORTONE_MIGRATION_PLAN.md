# Xsolla → PortOne(포트원) 결제 마이그레이션 계획

> 작성일: 2026-06-30 (2026-07-01 포트원으로 확정 갱신)
> 결정 사항: **결제대행 = 포트원(PortOne) V2**, **범위 = 글로벌(국내 + 해외카드 + PayPal)**
> 배경: Xsolla 가맹 심사 거절. 구현·테스트 완료였으나 결제 레일 교체.
> 포트원 선택 이유: **PG 독립성** — 하부 PG(토스·이니시스·나이스 등)를 대시보드 채널 설정으로 교체·추가 가능. 거절 리스크 헷지 + 글로벌 레퍼런스.

---

## 0. ⚠️ 반드시 인지할 전제 — MoR vs PG

- **Xsolla = MoR(Merchant of Record):** Xsolla가 판매자가 되어 전 세계 세금/VAT/컴플라이언스를 대행했음.
- **포트원 = PG 통합 레이어:** 판매자는 여전히 **마코빌**. → **해외 매출의 세무 책임은 마코빌 직접 부담.**
- "글로벌 결제"는 되지만 "글로벌 세무 위임"은 안 됨. 세무 위임까지가 목표였다면 Paddle/Lemon Squeezy 같은 MoR을 별도 검토해야 함. **본 계획은 "해외카드/PayPal도 결제 수단으로 받는다"를 글로벌의 정의로 진행.**

---

## 1. 핵심 원칙

- **gem 시스템은 그대로 유지.** 바뀌는 건 "원화/외화 → gem 충전" 결제 레일뿐.
- `gem_packages`(상품), `purchases`(구매내역), `users/{uid}.gem`(지갑) 데이터 모델 **최대한 보존**.
- `consumeGemForContent` / `consumePointForContent`는 **결제사 무관 → 코드 변경 없음.**
- Xsolla 코드는 **즉시 삭제하지 않고 병행 유지** → 포트원 실결제 검증 후 제거(롤백 안전망).

---

## 2. 아키텍처: webhook 지급 → 서버 검증(verify) 지급

| 단계 | Xsolla (현행) | 포트원 (목표) |
|------|--------------|-------------|
| 결제 시작 | `createXsollaToken` → 토큰 | `createPortoneOrder` → **사전주문 레코드 생성** + `paymentId`/금액 발급 |
| 결제 UI | PayStation iframe lightbox | 포트원 SDK `PortOne.requestPayment(...)` (채널별 결제수단 UI) |
| 결제 완료 감지 | **Xsolla webhook** 이 지급 | 결제 성공 콜백 → 서버 `verifyPortonePayment` 가 **`GET /payments/{paymentId}`로 진위·금액 검증 후** gem 지급 |
| webhook 역할 | 지급 주체(primary) | **보조** — 취소/환불, 가상계좌 등 비동기 이벤트 + 콜백 유실 백업 |
| 멱등 키 | `invoiceId` | `paymentId`(= 서버 생성 orderId) |
| 금액 위변조 방지 | 서버가 SKU 기준 가격 결정 | **사전주문 기대금액 저장 → 검증 시 `amount.total` 일치 확인** (신규 필수) |

> 포트원 V2는 **가맹점이 `paymentId`를 결제 전에 생성**해서 넘긴다. 이 `paymentId`로 사전주문 레코드를 키잉 → 검증/멱등이 자연스럽게 맞물림.

**새로 필요한 것**
1. **사전주문(pending) 레코드** — 결제 전 서버가 `purchases/{paymentId}`를 `status:"pending"` + `expectedAmount`로 생성.
2. **결제 결과 콜백 처리** — SPA/팝업이면 `requestPayment` Promise 응답으로, 모바일 리다이렉트면 `redirectUrl` 쿼리로 결과 수신 → `verifyPortonePayment` 호출. (→ `payment-result.html` 겸용 페이지 권장)

---

## 3. 전제조건 (계약/설정) — ✅ 포트원 가입 완료

- [x] 포트원 가입
- [ ] **결제 채널(channel) 개설** — 포트원 콘솔에서 하부 PG 연결:
  - [ ] **국내 채널** (예: 토스페이먼츠 / 이니시스 / 나이스 중 1개 이상) — 각 PG 가맹 심사 통과 필요
  - [ ] **글로벌 채널** (PayPal 등) — 별도 개설/승인
  - → 채널마다 **`channelKey`** 발급됨 (프론트에서 결제수단별로 선택)
- [ ] 키 확보: **Store ID**(`storeId`), **채널별 `channelKey`**, **API Secret**(서버), **Webhook Secret**
- [ ] 테스트 채널로 먼저 통합 → 실채널 전환

> ⚠️ 포트원 가입 ≠ 결제 가능. **하부 PG 가맹 심사**는 여전히 필요. 다만 한 PG가 막혀도 채널만 갈아끼우면 코드 그대로.

---

## 4. 시크릿 / 환경변수

| 이름 | 위치 | 용도 |
|------|------|------|
| `PORTONE_API_SECRET` | Functions Secret | 서버 결제조회(`GET /payments/{id}`)·취소 API 인증 (`Authorization: PortOne {secret}`) |
| `PORTONE_WEBHOOK_SECRET` | Functions Secret | webhook 서명 검증 (`@portone/server-sdk` Webhook.verify) |
| `VITE_PORTONE_STORE_ID` | 프론트 `.env` | `requestPayment` storeId |
| `VITE_PORTONE_CHANNEL_KEY_DOMESTIC` | 프론트 `.env` | 국내 결제 채널 |
| `VITE_PORTONE_CHANNEL_KEY_GLOBAL` | 프론트 `.env` | 글로벌(PayPal 등) 채널 |
| `PORTONE_LIVE_MODE` | Functions 상수/env | test↔live 전환 (현 `XSOLLA_SANDBOX_MODE` 대체) |

→ `.env.example`, `DEPLOY.md`(87행 xsolla 언급)에 포트원 항목 추가, Xsolla 항목은 "deprecated" 표기.

**의존성 추가**
- 프론트: `@portone/browser-sdk`
- 서버(`functions/`): `@portone/server-sdk` (webhook 검증 + 타입드 API. REST 직접호출도 가능하나 검증 편의상 권장)

---

## 5. 데이터 모델 변경

### `gem_packages/{packageId}`
- `xsollaSku` → **`orderName`**(상품 표시명) 매핑. 포트원은 SKU 카탈로그 불필요, orderName만 있으면 됨.
- `priceKRW` 유지(결제 금액 단일 진실 공급원).
- (글로벌) 다통화 필요 시 `prices: { KRW: 10000, USD: 8 }` 확장 — §7 참고.

### `purchases/{paymentId}` (문서 ID: invoiceId → paymentId)
```
status: "pending" | "completed" | "refunded" | "failed"   // pending 신설
paymentId, packageId, uid, gemAmount                        // pending 시점 기록
expectedAmount: number         // 금액 위변조 검증용 (신규)
currency: "KRW" | "USD" | ...
portoneTxId: string            // 포트원 txId (xsollaPaymentId 대체)
pgProvider: string             // 실제 승인 PG (toss/inicis/paypal 등, 채널 응답)
method: string                 // 카드/간편결제/페이팔 등
approvedAt, createdAt, refundedAt
rawPayment / rawWebhook: object
```
→ `firestore.rules`의 `purchases` 규칙 유지(쓰기 금지, 본인/admin 읽기). 검증/멱등은 서버 트랜잭션에서.

---

## 6. 백엔드 작업 (`functions/`)

신규 `functions/portone.js`, `index.js`에 `Object.assign(exports, require('./portone'))` 추가 (Xsolla와 병행).

### 6-1. `createPortoneOrder` (onCall) — 사전주문
- `createXsollaToken`의 유저/패키지 검증(banned, active) 재사용.
- `paymentId` 생성 (예: `${uid}_${Date.now()}` 또는 randomUUID).
- `purchases/{paymentId}`를 `status:"pending"`, `expectedAmount=pkg.priceKRW`, `gemAmount`, `packageId`, `uid`로 생성.
- 반환: `{ paymentId, orderName, amount, currency, customer:{email,...} }`.
  (storeId/channelKey는 프론트 env. 단, **금액·paymentId는 반드시 서버 발급**.)

### 6-2. `verifyPortonePayment` (onCall) — 지급의 핵심
1. `paymentId` 수신 (결제 성공 콜백에서).
2. `purchases/{paymentId}` 조회 → 존재 + `status==="pending"` 확인.
3. 포트원 결제 조회:
   ```
   GET https://api.portone.io/payments/{paymentId}
   Authorization: PortOne {PORTONE_API_SECRET}
   ```
4. 응답 검증: `status === "PAID"` **그리고** `amount.total === expectedAmount` **그리고** `currency` 일치. (불일치 시 거부 + `status:"failed"`)
5. **Firestore 트랜잭션(멱등):** 이미 `completed`면 skip / `pending`→`completed` + `users/{uid}.gem += gemAmount`, `lifetimeGemPurchased += gemAmount`. → `handlePayment` 트랜잭션 로직 재사용.

### 6-3. `portoneWebhook` (onRequest) — 보조
- `cors` 미적용(rawBody 보존) — Xsolla webhook 패턴 동일.
- `@portone/server-sdk`의 `Webhook.verify(rawBody, headers, PORTONE_WEBHOOK_SECRET)`로 서명 검증.
- `Transaction.Paid` → verify와 동일 지급 경로(콜백 유실/가상계좌 대비 백업, 멱등이라 중복 안전).
- `Transaction.Cancelled` / `PartialCancelled` → `handleRefund` 재사용(gem 차감, 멱등).

### 6-4. 변경 없음
- `consumeGemForContent`, `consumePointForContent` — 그대로 유지.

---

## 7. 통화 정책 (글로벌 하위 결정)

- **권장(1단계):** **KRW 단일 가격 유지.** 해외카드는 KRW 결제(카드사 환산). → `gem_packages` 변경 0, 최속.
- **확장(2단계):** PayPal 외화 정산이 필수로 확인되면 `gem_packages.prices.{USD…}` 추가 + `requestPayment`에 통화별 `currency`/`totalAmount` 분기 + 글로벌 채널(`channelKey`) 사용. 환율/표시가 정책 필요.
- → **1단계 출시 후, PayPal 통화 제약 확인되면 2단계.**

---

## 8. 프론트엔드 작업

### 8-1. `managers/portoneManager.js` 신규 (xsollaManager.js 대체)
- `import * as PortOne from "@portone/browser-sdk/v2"`
- `startPurchase(packageId, { global })`:
  1. `createPortoneOrder` 호출 → `{ paymentId, orderName, amount, currency, customer }`.
  2. `PortOne.requestPayment({ storeId, channelKey: global ? GLOBAL : DOMESTIC, paymentId, orderName, totalAmount: amount, currency: "CURRENCY_KRW", payMethod, customer, redirectUrl })`.
  3. 응답(SPA/팝업): `response.code` 있으면 실패 처리, 없으면 `verifyPortonePayment({ paymentId })` → 성공 토스트.
- 기존 로딩 오버레이/성인확인 모달 UX 재활용(위젯 렌더 영역만 교체).

### 8-2. `payment-result.html` + 핸들러 (신규, 모바일 리다이렉트 대응)
- `redirectUrl` 복귀 시 쿼리(`paymentId`, `code`, `message`) 파싱 → 성공이면 `verifyPortonePayment` → `mypage.html`로. 실패면 안내 + 재시도.
- 잔액은 `users/{uid}` onSnapshot 반영.

### 8-3. 수정 파일
- `src/pages/shop.js`: `XsollaManager.startPurchase` → `PortoneManager.startPurchase`, `pkg.xsollaSku` 참조 정리. (국내/글로벌 수단 선택 UI 추가 여부 결정)
- `src/main.js`: import/`window` 노출 교체.
- `shop.html`: `static.xsolla.com` preconnect 제거, 포트원 도메인 preconnect 추가.
- `data/locale.js`: `xsollaLoading*` 키 → `payLoading*` 리네임(ko/en/ja), `shopNotice3`("Xsolla를 통해…" → "포트원을 통해 안전하게…") 3개국어 수정.
- `src/pages/mypage.js`: 162행 "[Xsolla 추가 계약 대기]" 주석/비활성화 재검토.

---

## 9. 법적 문서 업데이트 (필수)

`terms.html`, `privacy.html`의 **"결제대행사 Xsolla / Xsolla (USA), Inc."** → **"포트원(주식회사 코리아포트원)"** + 실제 결제·정산 PG 표기. 각 3개 언어(KR/EN/JA):
- `terms.html`: 87, 138, 148, 227, 304, 317, 385, 436, 446행
- `privacy.html`: 54, 92, 95, 97, 164, 214, 219, 223, 288, 327, 330, 332행
  - "제3자 제공받는 자" 항목: Xsolla → 포트원(및 하부 PG). 개인정보 국외이전 문구 재검토(글로벌 PG 사용 시).
- → `functions/view-snapshots`는 빌드 시 재생성 → 소스만 수정.

---

## 10. 테스트 계획

1. **테스트 채널**: createPortoneOrder → requestPayment(테스트카드) → verify → gem 증액.
2. **멱등성**: 같은 paymentId verify 2회 + webhook 중복 → 1회만 지급.
3. **금액 위변조**: 클라 amount 조작 → verify 거부.
4. **콜백 유실**: verify 미호출 상황에서 webhook 백업 지급 확인.
5. **실패/취소**: 사용자 취소, 카드 거절, 취소 webhook → gem 차감.
6. **글로벌**: 해외카드, PayPal 샌드박스(승인 후).
7. **소액 실결제**: gem_10(₩1,000) 라이브 1건 → purchases/users 확인.

---

## 11. 롤아웃 & 정리

1. 포트원 코드 **병행 배포** (Xsolla 유지). 상점 버튼만 포트원으로 전환.
2. 테스트 채널 검증 → 실채널 + `PORTONE_LIVE_MODE=true`.
3. 실결제 소액 검증 통과.
4. 1~2주 안정화 후 **Xsolla 제거**: `functions/xsolla.js`, `managers/xsollaManager.js`, Xsolla 시크릿, preconnect, locale 잔여 키, `seedGemPackages`의 `xsollaSku`.

---

## 12. 작업 순서 체크리스트

- [x] 포트원 가입
- [ ] 포트원 콘솔: 국내/글로벌 채널 개설 + 하부 PG 심사, `storeId`/`channelKey`/API Secret/Webhook Secret 확보
- [ ] 시크릿 등록(`PORTONE_API_SECRET`, `PORTONE_WEBHOOK_SECRET`) + `.env`/`.env.example`/`DEPLOY.md`
- [ ] 의존성: 프론트 `@portone/browser-sdk`, 서버 `@portone/server-sdk`
- [ ] `functions/portone.js`: createPortoneOrder / verifyPortonePayment / portoneWebhook
- [ ] `index.js` exports 추가
- [ ] `gem_packages` 스키마 매핑(orderName) + `purchases` 필드 반영
- [ ] `managers/portoneManager.js`
- [ ] `payment-result.html` + 핸들러
- [ ] `shop.js` / `main.js` / `shop.html` 전환
- [ ] `locale.js` 문구·키 교체(3개국어)
- [ ] `terms.html` / `privacy.html` 결제대행사 표기 교체(3개국어) + 국외이전 문구
- [ ] 테스트(멱등/위변조/콜백유실/취소/글로벌/소액실결제)
- [ ] 실채널 전환 → 안정화 → Xsolla 제거
```
