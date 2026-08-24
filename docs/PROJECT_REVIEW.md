# ArmiiCraft 프로젝트 개선점 리뷰

> 작성일: 2026-06-29 · 범위: 보안 / 성능 / 코드품질 / 인프라 4개 영역 병렬 리뷰
> 전반 평가: 노프레임워크 치고 구조가 잘 잡혀 있음(모듈 레이어링, SSR/스냅샷, 결제 서버검증, dry-run 마이그레이션). 대부분 **재설계가 아닌 정리(cleanup)** 수준.

---

## 🔴 우선순위 1 — 보안 / 데이터 무결성 (즉시)

| # | 항목 | 위치 | 조치 |
|---|------|------|------|
| 1 | **SSR XSS** — Firestore `desc`를 이스케이프 없이 생HTML로 전 방문자에게 서빙. 클라이언트(`view.js:403`)는 `sanitizeRichText` 처리하나 서버 경로만 누락. 콘텐츠권한 어드민/계정탈취 시 스크립트 삽입 가능 | `functions/viewTemplate.js:78-81` | `escapeHtml(desc)` 적용해 클라이언트와 일치 |
| 2 | **"배포 전 제거" 표시된 디버그가 프로덕션에 살아있음** | `rewardPopup.js:276-305`, `xsollaManager.js` `[xsolla-perf]` log 11곳 | 삭제 또는 `DEBUG` 가드 |
| 3 | **래핑 안 된 Firestore 쓰기 + 낙관적 UI** — 실패 시 UI/DB 불일치, 피드백 없음. 잔액 onSnapshot 에러를 삼켜 **0 P로 오표시** | `bookmark.js:98,109`, `board.js:137-152`, `mypage.js:315`, `shop.js:163` | try/catch + 롤백 + `showToast` |

### 하드닝 권장(중간)
- `flushAnalyticsBuffer`가 인증 없는 public HTTP 엔드포인트 → 비용 DoS 가능 (`functions/index.js:201-218`). 시크릿 헤더/인증 요구.
- Cloudflare Worker 인증이 `Referer`에만 의존(스푸핑 가능) + base64 `q` 경로 정규화 없음 (`cloudflareWorker.js:34-50, 97`). 서명/만료 토큰 + 경로 allowlist.

> ✅ 잘 되어 있는 부분: Xsolla 웹훅 서명검증(timingSafeEqual)·멱등성·서버 금액 재계산, Firestore 룰의 금전 필드(`gem`, `paidDownloadIds` 등) 잠금, `purchases/admins` write 차단.

---

## 🟠 우선순위 2 — 성능 (모바일 TTI 핵심 가치)

| # | 항목 | 위치 | 조치 |
|---|------|------|------|
| 4 | **추적 중인 ~61MB 바이너리, `.git` 이미 75MB** | 아래 분리 | 아래 참조 |
| 4a | 루트 `armii_1/2/3.png` 각 ~7MB(총 21MB) — `armii.html`만 참조하나 그 페이지는 Vite 빌드 대상 아님 → **아무에게도 안 나감**, 순수 리포 부피 | repo root | 삭제 |
| 4b | `games/mysticranch/assets/` 42MB가 **eager 로드로 실제 서빙** — `bg/ground` PNG 5~10MB대, `groundTemp.png` 10.4MB(잔재 의심). 게임은 동물/음식은 WebP 쓰는데 배경만 PNG | `games/mysticranch/assets/` | 배경/어트랙션 PNG→WebP(≈80~90%↓), `groundTemp` 사용처 확인 후 제거, 가능하면 CDN 이전 |
| 5 | **SW가 해시된 불변 에셋까지 Network-First** → 재방문 TTI 손해 | `service-worker.js:60-92` | `/assets/` 분기 Cache-First |
| 6 | **`/games/**`가 root `no-cache`에 포함** → 42MB 게임 에셋 매번 재검증 | `firebase.json` | `/games/**` 캐시 헤더 블록 추가(버전 쿼리 병행) |

> ✅ 잘 되어 있는 부분: Firebase SDK 모듈러 임포트(트리셰이킹), Vite 수동 청크 분리, `index.html` preconnect/preload, 캐시 헤더 기본 전략.

---

## 🟡 우선순위 3 — 인프라 / 유지보수

| # | 항목 | 위치 | 조치 |
|---|------|------|------|
| 7 | **유일한 CI가 죽어있고 + 타깃이 틀림** — `.stop`이라 미실행이나, 내용은 AWS S3에 `--delete`로 소스트리(dist 아님) 동기화 → 문서의 Firebase Hosting 모델과 충돌 | `.github/workflows/deploy.yml.stop` | 삭제 후 Firebase 배포 워크플로로 교체 |
| 8 | **`.firebase/` 캐시가 gitignore에도 불구하고 추적 중**(규칙 전 커밋) | `.firebase/hosting.*.cache` | `git rm --cached .firebase/hosting.*.cache` |
| 9 | **테스트는 진짜인데(룰 18·함수 12케이스) 자동 실행 불가** — `npm test` 없음, 에뮬레이터 3터미널 수동 | `scripts/testRules.js`, `testFunctions.js` | `firebase emulators:exec`로 묶고 PR 최소 빌드체크 CI 추가 |
| 10 | `addAdmin/removeAdmin` 확인 프롬프트 없음(`removeAdmin`은 hard delete) | `scripts/` | `--apply` 플래그/확인 추가 |
| 11 | 스크래치 파일 추적 중 — `test_check.html`, `armii.html`, `scripts/_doctype_check.js`, `userAdmin_plan.md`, `adsense 광고 관련.txt` | repo root | 삭제 또는 gitignore된 `docs/` 이동 |

---

## 🟢 우선순위 4 — 코드 품질 (중복 / 드리프트)

| # | 항목 | 위치 | 조치 |
|---|------|------|------|
| 12 | **상수 드리프트(실버그)** — 일일 포인트 사다리가 3곳에서 다름(8 vs 7 vs ?), 흑백파일 판정 `bw` 포함/누락 불일치 | `badgeManager.js:9`, `rewardPopup.js:283`, `mypage.js:391` / `view.js:501`, `download.js:65` | 단일 export 상수 + `constants.js`(LS키/컬렉션/필드/포인트) |
| 13 | HTML `<head>` 보일러플레이트 ~14파일 복붙 + 드리프트(terms/privacy `og:image` 누락) | root *.html | 빌드타임 head 파셜 |
| 14 | `doll_*`/`game*` 페이지가 신규 아키텍처(`initPageLayout`/`src/pages/*`) 이전 방식, 인라인 로직·비모듈 스크립트 | `doll_*.html`, `game*.html` | `src/pages/*.js` 모듈 추출 |
| 15 | 죽은 전역 참조 — `window.currentLang`/`window.renderCards` 읽기만 하고 할당 안 됨 → 인덱스 북마크 갱신 무동작 가능 | `header.js:14`, `bookmark.js:45` | 할당 또는 제거, lang 단일 소스화 |
| 16 | 공통 로직 복붙 — 스크롤 복원, 카드 네비게이션(2개 컨벤션), `tagColorMap`, Fisher-Yates, blob 다운로드 | `index.js`/`mypage.js`/`view.js`/`download.js` | `utils/`로 추출 |

---

## 추천 진행 순서
1. **즉시 그룹**: #1(XSS), #2(디버그 제거), #3(쓰기 래핑), #8(.firebase 언트랙) — 저위험·고효과
2. **성능 그룹**: #4a(루트 PNG 삭제), #4b(WebP), #5/#6(캐시)
3. **인프라 그룹**: #7(CI), #9(테스트 자동화)
4. **품질 그룹**: #12(상수 통합) → #13~16(중복 제거)
