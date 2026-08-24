# 배포 가이드 (Deployment Guide)

ArmiiCraft 배포 절차 정리. Firebase 프로젝트: **`armii-a84c1`** / 도메인: **www.armiicraft.com**

---

## 1. "사이트(hosting)" vs "전체(full)" 의 구분

`firebase deploy`는 여러 타깃을 한꺼번에 올린다. `--only <타깃>` 으로 범위를 좁힐 수 있다.

| 타깃 | 포함되는 것 | 어떤 변경 시 배포 |
|------|------------|------------------|
| **hosting** | `dist/` 정적 파일 **전부** — HTML · CSS · JS · 이미지 · manifest 등. 사용자가 브라우저에서 보는 "사이트" 그 자체 | 프론트엔드 코드/디자인/페이지/문구(로컬 파일) 변경 |
| **functions** | `functions/` Cloud Functions = **서버 측 로직** (viewSSR SSR, 결제 webhook `xsolla` 등) | 서버 함수 코드 변경 시에만 |
| **firestore:rules** | `firestore.rules` (DB 보안 규칙) | 규칙 파일 변경 시에만 |
| **database** | `database.rules.json` (RTDB 보안 규칙) | 규칙 파일 변경 시에만 |

> **Q. HTML도 hosting에 포함되나?** → **그렇다.** 모든 페이지 HTML/CSS/JS는 hosting(사이트)에 들어간다.
> functions는 "HTML"이 아니라 서버 코드다. (예외: `functions/view-snapshots/*.html`은 SSR용 산출물이며 빌드 때 자동 생성됨 — 아래 4번 참고)

**대부분의 일상 변경(프론트엔드)은 `--only hosting` 하나면 충분하다.** functions/규칙은 해당 파일을 실제로 건드렸을 때만 배포한다.

---

## 2. 최초 1회 셋업 (새 PC / 재택 환경)

Firebase는 클라우드라 사무실 망/VPN과 무관하게 어디서든 배포된다. 새 PC에서 준비할 것:

1. **의존성 설치**
   ```powershell
   npm install
   ```
2. **`.env` 채우기 (필수)** — `vite build`가 이 값을 번들에 구워넣는다. 없으면/더미면 **깨진 사이트가 배포된다.**
   - `.env.example`을 복사해 `.env` 생성
   - Firebase 콘솔 → 프로젝트 설정(`armii-a84c1`) → 내 앱(웹) 의 config 값 8개 입력
   - `.env`는 `.gitignore`에 있어 커밋되지 않음 (정상)
3. **Firebase CLI 설치 + 로그인**
   ```powershell
   npm i -g firebase-tools
   firebase login        # 브라우저 인증. armii-a84c1 배포 권한 있는 구글 계정으로
   ```
   - 계정에 프로젝트 **Editor/Owner** 권한 필요 (없으면 콘솔 → 프로젝트 설정 → 사용자 및 권한 에서 추가 — 이게 유일한 "콘솔 셋업")
   - `firebase login`은 대화형이라 자동화 불가. 직접 실행.

---

## 3. 배포 절차 (프론트엔드 = 사이트만)

```powershell
npm run build                    # = vite build + node scripts/buildSnapshots.js
firebase deploy --only hosting   # dist/ 를 Firebase Hosting 으로
```

- `npm run build`: Vite 번들링 → `dist/` 생성, 이어서 `buildSnapshots.js`가 Firestore에서 콘텐츠를 읽어 view 스냅샷 HTML 생성 (anonymous read라 서비스 계정 불필요).
- 배포 후 `https://www.armiicraft.com` 에서 확인. (캐시 헤더가 `no-cache`라 보통 즉시 반영)

---

## 4. ⚠️ 콘텐츠(텍스트/도안) 변경 시 추가 단계 — 중요

콘텐츠는 로컬 파일이 아니라 **Firestore**에서 흐른다:

```
contents/*.js  →  scripts/migrateContent.js  →  Firestore(content_items)  →  buildSnapshots(빌드 시)  →  스냅샷 HTML
                  (서비스 계정 키 필요)            (런타임에 사이트도 여기서 읽음)
```

따라서:
- `contents/*.js`(예: `armii_content_2025.js`)나 카드 설명·제목 등을 고쳤다면, **반드시 Firestore에 먼저 push**해야 사이트/빌드에 반영된다:
  ```powershell
  node scripts/migrateContent.js --dry-run   # 먼저 변경분 확인
  node scripts/migrateContent.js             # 실제 업로드
  ```
  - 사전 준비: Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → "새 비공개 키 생성" → `scripts/serviceAccount.json` 으로 저장 (gitignore 필수)
- **주의:** `functions/view-snapshots/*.html`을 직접 수정해도 `npm run build` 시 Firestore 기준으로 **덮어쓰여진다.** 콘텐츠 수정의 진짜 소스는 `contents/*.js` + migrate 다.
- 반면 `data/locale.js`, `css/*`, 페이지 HTML 등 **로컬 번들 파일**은 migrate 불필요 — `build → deploy --only hosting` 만으로 반영된다.

---

## 5. 백엔드 배포 (필요할 때만)

**functions** (서버 함수 코드를 바꿨을 때):
```powershell
cd functions; npm install; cd ..      # functions 의존성 (별도 디렉토리)
firebase deploy --only functions
```
- 결제(xsolla) 등 시크릿이 필요한 함수는 환경 구성(예: `firebase functions:secrets` 또는 런타임 config)이 선행돼야 함.

**보안 규칙** (`firestore.rules` / `database.rules.json` 변경 시):
```powershell
firebase deploy --only firestore:rules
firebase deploy --only database
```

**전체 한 번에** (hosting+functions+rules 모두 바뀐 릴리즈):
```powershell
firebase deploy
```

---

## 6. 배포 전 체크리스트

- [ ] `.env`에 **진짜** Firebase 값이 들어있다 (더미 아님)
- [ ] `firebase login` 되어 있고 대상 프로젝트가 `armii-a84c1` 이다 (`firebase projects:list`로 확인)
- [ ] 콘텐츠를 바꿨다면 `migrateContent` 로 Firestore push 완료
- [ ] `npm run build` 가 에러 없이 끝난다
- [ ] 배포 범위 결정: 프론트만이면 `--only hosting`, 함수/규칙 바꿨으면 해당 타깃 추가

---

## 참고: 현재 작업 기준 (2026-06)

- 필터바 드래그 수정 + 일부 텍스트(Armi→Armii)는 **프론트엔드 변경** → `--only hosting` 대상.
- **functions 코드 변경 없음** (확인 완료). functions 배포 불필요.
- 단, 카드 콘텐츠의 "Armi→Armii"를 사이트에 반영하려면 `contents/*.js` 기준으로 **migrateContent 실행이 선행**돼야 한다 (4번 참고). 안 하면 텍스트가 그대로 보임.
