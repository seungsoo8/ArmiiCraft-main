# 유저 운영툴 기획 (러프)

작성일: 2026-04-21
상태: 초안 / 결정 대기

---

## 1. 배경

- 곧 유료 결제(gem 충전) 오픈 예정.
- 현재 유저 데이터(point, gem, 보유 도안, 밴 여부) 조정 수단 없음 → Firestore 콘솔에서 손으로 고쳐야 함.
- 결제가 열리면 환불/오결제/분쟁/어뷰징이 바로 생김. 결제 오픈 전에 운영툴 최소한 있어야 함.

## 2. 목적

- 결제 분쟁/환불 대응을 손으로 Firestore 콘솔 건드리지 않고 처리.
- 어뷰징 유저 밴/포인트 회수.
- 이벤트/보상용 point·gem 수동 지급.
- 모든 변경에 대해 **누가 / 언제 / 얼마 / 왜** 감사 로그 남김.

## 3. 유저 데이터 현황 (`users/{uid}`)

```
email, displayName, photoURL
point, gem
bookmarks, badges, grade
createdAt, totalLoginDays, lastLoginDate, streak
stats: {
  adClicks,
  freeDownloadIds,
  pointDownloadIds,   ← point로 구매한 도안
  paidDownloadIds,    ← gem으로 구매한 도안
}
```

**운영툴에서 건드려야 할 필드**
- `point`, `gem` — 수동 조정
- `banned` (신규 필드, 기본 false) — 밴 플래그

**조회만 하는 필드**
- `stats.pointDownloadIds`, `stats.paidDownloadIds` — 다운로드 기록
  - 구조상 **구매 = 다운로드 = 배열 추가**가 한 트랜잭션 (`PurchaseModal._confirm`). 따라서 "구매했지만 다운로드 안 함" 상태 자체가 없음.
  - 환불 판정: 배열에 있으면 이미 받음 = 환불 불가, 없으면 받을 기회 없었음 = gem만 돌려주면 됨 (배열 수정 불필요).
  - 운영자가 수동으로 이 배열을 부여/회수할 시나리오 없음 → UI에는 읽기 전용으로 노출.

## 4. 권한 / 보안

- 이미 `admins/{uid}` 컬렉션으로 관리자 판별 (firestore.rules에 적용됨).
- 기존 `tool/contentAdmin.html`, `tool/adAdmin.html`도 같은 admin 판별 재사용.
- **결제 수치는 클라이언트 직접 쓰기 금지**. Cloud Functions(callable) 경유 필수.
  - 이유: 클라 코드 털리면 point/gem 무한 증식 가능. 서버에서 admin 검증 + 트랜잭션 + 로그.

## 5. 아키텍처 결정

| 항목 | 선택지 | 추천 |
|---|---|---|
| UI 위치 | `tool/userAdmin.html` 신규 vs 기존 admin 통합 | **`tool/userAdmin.html` 신규** — 기존 패턴 유지, 역할별 분리 |
| 쓰기 경로 | 클라 → Firestore 직접 vs Cloud Functions callable | **Functions callable** — point/gem/밴은 서버 검증 필수 |
| 인증 | 기존 googleLogin + `admins/{uid}` | 그대로 재사용 |
| 감사 로그 | `admin_logs` 컬렉션 신설 | 신규 |

## 6. 기능 범위

### MVP (결제 오픈 전 필수)

1. **유저 검색**
   - UID / email / displayName 로 찾기
   - 검색 결과: 기본 프로필 + point/gem + 가입일 + 마지막 로그인 + 밴 여부

2. **point/gem 조정 (지급/회수 공통)**
   - 증감 방식 (± 값 + 사유 텍스트 필수)
   - `+500`이면 지급, `-300`이면 회수. 음수 결과는 Functions에서 거부.
   - 실행 시 `admin_logs`에 기록. Functions 경유, 트랜잭션으로 처리.
   - **2단계 확인 UX 필수** (아래 §6a 참조)

3. **밴 on/off**
   - `users/{uid}.banned` 토글
   - 로그인 시 rules/클라이언트에서 차단
   - 사유 필수 입력
   - **2단계 확인 UX 필수**

4. **감사 로그 조회**
   - `admin_logs` 최근 100건, 타겟 UID로 필터
   - admin만 접근 가능 (본인/타인 행동 모두 조회)

※ 보유 도안(`pointDownloadIds` / `paidDownloadIds`)은 유저 검색 카드에 **읽기 전용으로만 노출**. 수정 UI 없음.

### 6a. 2단계 확인 UX (돈/밴 관련 액션 공통)

오타/실수로 인한 유저 자산 훼손 방지. 3단 플로우:

| 단계 | UI | 동작 |
|---|---|---|
| 1. 입력 | 섹션 내 폼 (값 + 사유) → `[조회]` 버튼 | 클라이언트 validation만 (음수/사유 공란 등) |
| 2. 미리보기 | 모달: "김철수(abc123): point **1,500 → 2,500** (+1000), 사유: '이벤트 보상'. 실행하시겠습니까?" + `[취소]` / `[실행]` | 아직 서버 호출 X |
| 3. 확정 | `[실행]` 클릭 | Functions callable 호출 → 트랜잭션 + 감사 로그 |

- before/after 값을 명시적으로 보여줌 → 오타 감지
- 사유는 2단계에서 수정 불가 (1단계 입력값 그대로 전달)
- 네트워크 실패 시 3단계에서만 재시도 가능, 1·2단계 입력은 유지

### 후속 (MVP 이후)

- 유저 활동 타임라인 (로그인/다운로드/뱃지 획득 이력)
- point/gem 거래 히스토리 전용 뷰
- 통계 대시보드 (일별 가입자, 결제 현황 — 결제 오픈 이후)
- 대량 처리 (이벤트 보상 일괄 지급)
- 어뷰징 자동 감지 룰 (예: 동일 IP 다계정)

## 7. 감사 로그 스키마 (`admin_logs/{autoId}`)

```
{
  adminUid: string,
  adminEmail: string,
  targetUid: string,
  action: 'adjustPoint' | 'adjustGem' | 'ban' | 'unban' | 'grantContent' | 'revokeContent',
  delta: number,       // point/gem 조정 시 (+ / -)
  before: any,         // 변경 전 값
  after: any,          // 변경 후 값
  reason: string,      // 필수 입력
  createdAt: Timestamp,
}
```

## 8. MVP 스펙 티켓 쪼개기

| # | 작업 | 의존 |
|---|---|---|
| T1 | `banned` 필드 추가 + firestore.rules 수정 (밴 유저 로그인 차단) | - |
| T2 | `admin_logs` 컬렉션 rules 정의 (admin만 read/write) | - |
| T3 | Cloud Functions `adminAdjustBalance` callable (point/gem 증감, 음수 결과 거부, 로그) | T2 |
| T4 | Cloud Functions `adminSetBanned` callable (밴 on/off + 로그) | T1, T2 |
| T5 | `tool/userAdmin.html` UI — admin 로그인 + 유저 검색 + 프로필 카드(보유 도안 읽기 전용 포함) | - |
| T6 | T5에 잔액 조정 섹션 (T3 연동) | T3, T5 |
| T7 | T5에 밴 토글 섹션 (T4 연동) | T4, T5 |
| T8 | T5에 감사 로그 최근 이력 섹션 | T5 |

예상 순서: T1/T2 → T3/T4 병렬 → T5 → T6/T7/T8.

## 9. 결정 사항 (2026-04-21)

- [x] **Functions 리전**: 기존 `asia-northeast3` 유지
- [x] **밴 유저 UX**: 로그인 차단. 로그인 시도 시 거부 메시지 표시
- [x] **잔액 음수 불허**: point/gem 조정 결과가 음수면 Functions에서 거부 (트랜잭션 내 체크)
- [x] **감사 로그 조회 권한**: admin만 조회 가능 (본인/타인 행동 모두). 일반 유저는 접근 불가
- [x] **환불 프로세스**: **해당 도안을 한 번도 다운로드하지 않은 경우에만** gem 회수 + 결제 PG사 환불. 이미 다운로드한 건은 환불 불가. 판정 기준은 `stats.paidDownloadIds` 포함 여부 (MVP 단계에서는 수동, 후속에서 다운로드 이벤트 로그 별도 추적)

## 10. 비용 분석

**MVP 범위 (admin 전용 트래픽)**
- `admin_logs` 쓰기: 하루 100건 가정 → 월 3,000 writes
- Functions callable: 동일 건수
- 검색/조회 reads: 하루 수백~수천

**Firebase 무료 쿼터 내 여유**
| 항목 | 무료 한도 | 예상 사용량 |
|---|---|---|
| Firestore write | 20K/일 | ~100/일 |
| Firestore read | 50K/일 | ~1K/일 |
| Functions 호출 | 2M/월 | ~3K/월 |

결론: MVP 운영툴 자체의 비용은 사실상 0원.

**후속 기능 비용 주의 대상**
- 유저별 활동 타임라인 (일반 유저 행동 로그 조회)
- 기존 `analytics_buffer` (RTDB) → 하루 1회 Firestore flush 패턴 활용 (`functions/index.js:109`)
- 유저 행동 로그도 이 패턴 편승 권장. MVP에선 미포함.
