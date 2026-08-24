
// v11: bfcache 친화적으로 재작성 — skipWaiting/clients.claim 제거로 현재 탭을 즉시 탈취하지 않음
const CACHE_NAME = 'armii-cache-v11';
const urlsToCache = [
  '/',                  // 메인 접속 경로
  '/index.html',        // 메인 페이지
  '/mypage.html',       // 마이페이지
  '/view.html',         // 상세 페이지
  '/board.html',        // 게시판
  '/gamelist.html',     // 게임 목록
  '/gameView.html',     // 게임 상세 페이지

  // 앱 설정 파일
  '/manifest.json',
  '/icon.png',
  '/icon2.png',
  // 앱 아이콘 (파일명 확인 필수!)
  // 주의: phaser.min.js는 precache에서 제외. 실제 게임 페이지 방문 시 network-first로 자동 캐시됨.
];

// 1. 설치 (캐싱)
// skipWaiting 제거: 새 SW는 waiting 상태로 대기 → 유저가 모든 탭 닫고 재방문 시 자연스럽게 activate.
// 이렇게 해야 기존 열려있는 탭의 bfcache가 깨지지 않음.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

// 2. 요청 가로채기 (오프라인일 때 캐시에서 꺼내주기)
/* self.addEventListener('fetch', (event) => {
  if (!event.request.url.startsWith('http')) {
    return;
  }

  if (event.request.method !== 'GET') {
      return;
  }

  // 3. 실제 요청 처리 (네트워크 우선 -> 실패 시 캐시)
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request)
          .then((cachedResponse) => {
            if (cachedResponse) {
                return cachedResponse;
            }
          });
      })
  );
}); */
self.addEventListener('fetch', (event) => {
  // 1. 브라우저 확장 프로그램(chrome-extension://, moz-extension:// 등)이나
  //    http/https 외의 스킴은 Cache API가 지원하지 않으므로 개입하지 않음.
  //    개입 시 cache.put 단계에서 'scheme unsupported' 에러 발생 → 콘솔 오염.
  if (!event.request.url.startsWith('http')) return;

  // 2. API 요청이나 POST 요청, 또는 게임 어셋(CORS 이슈 방지) 등은 서비스 워커가 개입하지 않음
  if (event.request.method !== 'GET' ||
      event.request.url.includes('cloudfunctions') ||
      event.request.url.includes('/assets-proxy/') ||
      event.request.url.startsWith('https://assets.armiicraft.com/games/')) {
    return;
  }

  // Network-First Strategy
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // 성공적인 응답은 캐시에 업데이트
        if (event.request.method === 'GET' && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        // 오프라인이거나 에러 시 캐시에서 탐색
        return caches.match(event.request);
      })
  );
});
// 3. 업데이트 (버전 바뀌면 옛날 캐시 청소)
// clients.claim 제거: 현재 열려있는 탭을 새 SW가 탈취하지 않음 → bfcache 유지.
// 유저가 탭을 새로 열 때부터 자연스럽게 새 SW가 지배.
self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});
