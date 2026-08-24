# 📦 아르미 공작소 기술 가이드 (Technical Guide)

본 문서는 아르미 공작소 프로젝트를 이어받을 후임 개발자를 위한 핵심 아키텍처 및 시스템 연동 가이드입니다.

## 1. 아키텍처 철학 (Architecture Philosophy)
본 프로젝트는 **'고성능 게임 엔진(Phaser)과의 결합'**과 **'PWA 기반의 네이티브 앱 경험'**을 최우선으로 설계되었습니다.

- **No Framework (Pure Vanilla JS)**: React나 Vue 같은 라이브러리의 가상 돔(Virtual DOM) 렌더링 오버헤드를 완전히 제거하여, 하위 Phaser 엔진과의 프레임 드랍(Jank) 없는 매끄러운 렌더링 및 데이터 동기화를 보장합니다.
- **Module-Based (ES Modules)**: `type="module"`을 기반으로 기능별 책임을 명확히 분리하여, 무거운 프레임워크 없이도 유지보수가 용이한 순수 JS 구조를 지향합니다.
- **BaaS Centric**: 별도의 백엔드 구축 없이 **Firebase(V12, Modular API)**와 **Cloudflare Workers**를 활용해 서버리스로 가볍고 빠르게 운영됩니다.

---

## 2. 핵심 디렉토리 구조 (Directory Structure)
프로젝트는 엔진과의 충돌을 피하고 유지보수를 높이기 위해 역할별로 엄격히 분리되어 있습니다.

```text
├── src/            # 애플리케이션 핵심 로직 / UI 컴포넌트 동작 및 유틸리티 (core.js, main.js, firebase/)
├── managers/       # 전역 상태 및 비즈니스 로직 통제 (adManager.js, badgeManager.js 등)
├── data/           # 클라이언트에서 사용하는 주요 메타데이터 및 로그 함수 (boardData.js, logData.js)
├── games/          # 🎮 Phaser 3 등 HTML5 Canvas 기반 하위 게임 엔진 공간
├── public/         # 브라우저에 직접 서빙되는 정적 자원 (이미지 에셋, PWA manifest.json)
├── css/            # 디자인 시스템 및 페이지별 스타일 (바닐라 CSS / Custom Properties)
└── functions/      # ☁️ Firebase Cloud Functions (서버 측 로직, 결제 검증 및 보안 처리)
```

---

## 3. 핵심 시스템 상세 (Core Systems)

### 3.1 Phaser - UI 브릿지 (Bridge)
게임 영역(`games/`) 내의 로직과 웹 UI 간의 데이터 교환은 단방향 이벤트 패턴을 활용합니다.
- **방식**: DOM 커스텀 이벤트(Custom Events) 또는 매니저 클래스(Managers)를 활용한 호출 방식.
- **주의**: 웹 UI에서 게임 엔진의 내부 객체를 직접 수정하지 마십시오. 엔진의 LifeCycle 밖에서 강제로 상태를 변경하면 메모리 누수나 멈춤 현상이 발생할 수 있습니다.

### 3.2 데이터베이스 및 보안 (Firebase & Security)
유저의 주요 데이터(포인트, 뱃지 등) 관리는 Firestore를 기반으로 합니다.
- **Database**: 구버전이 아닌 Firestore 최신 Modular API 사용.
- **Security Rules**: 클라이언트(브라우저)에서 유저 포인트(`user_points`)나 레벨업 수치를 직접 조작(Write)하는 행위는 Firestore Security Rules로 원천 차단해야 합니다. 
- **수정 원칙**: 결제 완료, 게임 보상 등 중요한 자산 변동은 반드시 `Cloud Functions`를 통과하거나, 위변조가 불가능한 트랜잭션 단위로 묶어서 처리되어야 합니다.

### 3.3 추후 통합 로직: 결제 시스템 (Payment Integration)
추후 도입될 결제(PG 또는 인앱) 프로세스의 설계 원칙입니다.
- **Flow**: 결제창 호출(Client) → 결제 승인 → **Webhook (Firebase Functions 구동)** → 영수증 검증 → 유저 데이터 갱신(Firestore).
- **보안**: 프론트엔드에서 내려주는 "결제 성공 플래그"를 절대 신뢰하지 마십시오. 반드시 백엔드(Functions)에서 PG사의 영수증 서명 검증(Signature Validation) 및 멱등성(Idempotency, 중복 지급 방지) 체크를 거쳐야 합니다.

---

## 4. PWA 및 배포 전략
- **Vite Build**: 빠르고 가벼운 번들링을 위해 Vite를 사용합니다. 
- **Caching 전략**: PWA 서비스 워커를 통하여, 게임 에셋(웹팩, 스파인 등)은 가급적 **Cache-First** 전략으로 로드하여 로딩 속도를 극대화하고, 사용자 데이터는 **Network-First** 전략으로 최신 데이터를 보장하도록 설계합니다.

---

## 5. 후임자를 위한 당부 (Handover Note)

🚨 **프레임워크 도입 지양**
무거운 컴포넌트와 성능 최적화(게임 엔진 연동), 그리고 PWA 모바일 로딩 시간(TTI) 단축을 위해 의도적으로 React/Vue 등의 도입을 배제했습니다. 생산성을 위한 단순 라이브러리가 필요하다면 구조를 해치지 않는 선에서 가벼운 유틸리티급 패키지만 검토하십시오.

🚨 **결제 및 데이터 보안 우선**
곧 추가될 유저의 "결제(젬/포인트 충전)와 뱃지 등급업" 로직 개발 시, 프론트엔드의 상태값은 언제든 크롬 개발자 도구 등을 통해 위변조될 수 있음을 명심해야 합니다. 중요한 트랜잭션은 언제나 Firebase Functions의 서버사이드 검증과 Firestore Rules를 1순위 방어막으로 두십시오.
