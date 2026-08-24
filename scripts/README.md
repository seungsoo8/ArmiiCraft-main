# 콘텐츠 마이그레이션 가이드 (1단계)

## 1. 사전 준비

### 1-1. 서비스 계정 키 발급

1. [Firebase Console](https://console.firebase.google.com/) > 프로젝트 선택
2. 좌측 톱니바퀴 > **프로젝트 설정**
3. **서비스 계정** 탭 > **새 비공개 키 생성** 클릭
4. 다운로드된 JSON 파일을 `scripts/serviceAccount.json` 으로 저장

> **절대 Git에 커밋하지 마세요.** `.gitignore`에 등록되어 있습니다.

### 1-2. 의존성 설치

```bash
npm install
```

### 1-3. 관리자 등록 (Firestore 콘솔에서)

Firestore Console에서 `admins` 컬렉션 생성 후, 관리자 UID를 문서 ID로 하는 빈 문서를 추가합니다.

예시: `admins/abc123xyz...` (문서 내용은 아무거나)

## 2. Dry Run (실제 업로드 없이 변환 확인)

```bash
npm run migrate:content:dry
```

샘플 2개 아이템의 변환 결과가 콘솔에 출력됩니다.

## 3. 실제 마이그레이션

```bash
npm run migrate:content
```

결과:
- `content_items` 컬렉션에 24개 문서 업로드
- `content_meta/snapshot` 문서에 버전/카운트 기록

## 4. Firestore 보안 규칙 배포

```bash
firebase deploy --only firestore:rules
```

## 5. 확인

Firestore Console > `content_items` 컬렉션에서 24개 문서 확인.

## 6. 관리자 등록

contentAdmin.html 열고 Google 로그인 → 화면에 뜨는 UID 복사 → 아래 명령어 실행

```bash
npm run admin:add <UID> "이름"
```

예시:
```bash
npm run admin:add abc123xyz "홍길동"
```

등록 후 contentAdmin.html 새로고침하면 관리자 표시로 바뀝니다.

---

## 다음 단계

- **3단계**: 프론트엔드를 Firestore 직접 로드 + localStorage 캐싱으로 전환
  - `content_meta/snapshot.version` 1회 읽기로 캐시 유효성 체크
  - 버전 변경 시만 `content_items` 전체 조회
  - 재방문자는 localStorage 캐시 사용 (reads 0)
