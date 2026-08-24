# ArmiiCraft 로컬 개발 환경 셋업

> 새 PC로 옮기거나 팀원이 합류할 때 이 순서대로 하면 됩니다.
> 검증 완료: 2026-06-29 (Windows 11, Node v24, firebase-tools 15.x)

## 사전 준비
- Node.js (functions 런타임은 Node **22** 핀 — 정확히 맞추려면 nvm으로 22 권장. v24도 동작하나 에뮬레이터/배포 시 경고 가능)
- Git + GitHub SSH 키 등록 (원격: `git@github.com:macovill-client/ArmiiCraft.git`)
- Firebase CLI: `npm i -g firebase-tools`

---

## 1. 클론 & 의존성
```bash
git clone git@github.com:macovill-client/ArmiiCraft.git
cd ArmiiCraft
npm install
cd functions && npm install && cd ..
```

## 2. Firebase 계정 — 이 프로젝트 디렉토리에만 묶기
이 프로젝트는 **`analytics01@macovill.com`** 계정을 써야 함 (functions / serviceAccount 권한 보유).
전역 기본 계정은 건드리지 않고 이 폴더에서만 적용하려면 `login:use`(디렉토리 단위 설정)를 쓴다.

> ⚠️ Windows PowerShell에서 실행 정책 에러(`firebase.ps1 ... 로드할 수 없습니다`)가 나면
> `firebase` 대신 `firebase.cmd`를 쓰거나, 한 번만 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` 실행.
> `login:add`는 브라우저 인증이 필요하므로 **일반 터미널**에서 실행 (비대화형 `!`/CI 모드 불가).

```bash
firebase login:add                              # 브라우저에서 analytics01@macovill.com 로그인
firebase login:use analytics01@macovill.com     # ★ 반드시 프로젝트 폴더 안에서 실행
firebase login:list                             # "Logged in as analytics01@macovill.com" 확인
firebase projects:list                          # armii-a84c1 (current) 보이면 OK
```

## 3. `.env` 생성 (Firebase 웹 config)
`.env`는 gitignore라 새 PC엔 없음. CLI로 직접 받아올 수 있다 (콘솔 수동 복사 불필요).
```bash
firebase apps:list WEB
firebase apps:sdkconfig WEB 1:702609400820:web:2743d1c316e2b513f0cfa1
```
출력값을 `.env`에 아래 키 이름으로 매핑 (config.js가 읽는 8개 변수):
```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=armii-a84c1.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=armii-a84c1
VITE_FIREBASE_STORAGE_BUCKET=armii-a84c1.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=702609400820
VITE_FIREBASE_APP_ID=1:702609400820:web:2743d1c316e2b513f0cfa1
VITE_FIREBASE_MEASUREMENT_ID=G-FEZQ5LSHKP
VITE_FIREBASE_DATABASE_URL=https://armii-a84c1-default-rtdb.asia-southeast1.firebasedatabase.app
```
> 이 키들은 클라이언트 공개용이라 노출돼도 안전(보안은 Firestore Rules / Functions가 담당). 단 파일 자체는 gitignore 유지.

## 4. `serviceAccount.json` (admin/마이그레이션 스크립트 전용)
웹 개발·빌드·배포에는 **불필요**. `scripts/*`(admin 추가, 콘텐츠 마이그레이션 등) 실행 시에만 필요한 풀 어드민 키.
1. 콘솔 → 프로젝트 설정 → 서비스 계정 → **새 비공개 키 생성** (JSON)
   https://console.firebase.google.com/project/armii-a84c1/settings/serviceaccounts/adminsdk
2. `scripts/serviceAccount.json`으로 저장
3. gitignore(`**/serviceAccount*.json`)에 잡히는지 확인: `git check-ignore scripts/serviceAccount.json`

---

## 5. 동작 확인
```bash
npm run build:vite      # Vite 빌드 통과하면 .env config 정상
npm run dev             # 로컬 dev 서버
firebase emulators:start  # Firestore/Functions/Auth 에뮬레이터
```

## 셋업 완료 체크리스트
- [ ] `npm install` (root + functions)
- [ ] `firebase login:use analytics01@macovill.com` → `projects:list`에 `armii-a84c1 (current)`
- [ ] `.env` 8개 변수 채움 → `npm run build:vite` 통과
- [ ] `scripts/serviceAccount.json` (스크립트 쓸 때만)

## 자주 겪는 문제
| 증상 | 원인 / 해결 |
|------|-------------|
| `firebase.ps1 ... 로드할 수 없습니다` | PowerShell 실행 정책 → `firebase.cmd` 사용 또는 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `Cannot run "login:add" in non-interactive mode` | `!`/CI 비대화형 모드 → 일반 터미널에서 실행 |
| `Account ... does not exist` | `login:use` 전에 `login:add` 먼저 |
| `armii-a84c1`이 `projects:list`에 안 보임 | 권한 없는 계정으로 로그인됨 → analytics01 계정으로 전환 |
| 빌드 시 config 관련 throw | `.env` 누락/키 이름 불일치 |
