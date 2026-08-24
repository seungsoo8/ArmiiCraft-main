/* cloudflareWorker.js - Armii Treasure Box Asset Proxy */

// ── Rate Limit: IP당 분당 2회 ──
const RATE_LIMIT = 2;
const RATE_WINDOW = 60 * 1000; // 1분 (ms)
const rateLimitMap = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  // 오래된 엔트리 정리 (메모리 누수 방지, 5분 초과)
  if (rateLimitMap.size > 10000) {
    for (const [key, val] of rateLimitMap) {
      if (now - val.start > RATE_WINDOW * 5) rateLimitMap.delete(key);
    }
  }

  if (!entry || now - entry.start > RATE_WINDOW) {
    rateLimitMap.set(ip, { count: 1, start: now });
    return true;
  }

  entry.count++;
  if (entry.count > RATE_LIMIT) return false;
  return true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. 보안 체크: 리퍼러(Referer) 확인
    const referer = request.headers.get('Referer');
    const allowedOrigins = [
      'armii-treasure.com',
      'armii-paper.com',
      'armiicraft.com',
      'localhost',
      '127.0.0.1'
    ];

    const isAllowed = referer && allowedOrigins.some(origin => referer.includes(origin));

    if (!isAllowed) {
      return new Response('도둑질 금지! (Access Denied: Invalid Referer)', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    // 2. Rate Limit 체크
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({
        error: 'rate_limit',
        message: '잠시 후 다시 시도해주세요. (Too many requests, please wait a moment.)',
        retryAfter: 60
      }), {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Retry-After': '60'
        }
      });
    }

    // 3. 파라미터 분석 (q: base64 encoded path)
    // 예: "YXJtaWkvZG9hbi5wZGY=" -> "armii/doan.pdf"
    const encodedPath = url.searchParams.get('q');

    // [Legacy/Fallback] 기존 id 방식도 지원하고 싶을 때 사용
    const id = url.searchParams.get('id');
    const fileMap = {
      "1": "armii/sample1.pdf",
      "2": "armii/sample2.pdf"
    };

    let decodedPath = "";
    if (encodedPath) {
      try {
        decodedPath = atob(encodedPath);
      } catch (e) {
        return new Response('잘못된 경로 형식입니다. (Invalid Path Format)', { status: 400 });
      }
    } else if (id && fileMap[id]) {
      decodedPath = fileMap[id];
    }

    if (!decodedPath) {
      return new Response('파일 경로 또는 ID가 없습니다. (Missing Path/ID)', { status: 400 });
    }

    try {
      // 실제 에셋 서버 주소 (Origin) - 외부에 노출되지 않음
      const ORIGIN_URL = "https://assets.armiicraft.com/";
      const targetUrl = ORIGIN_URL + decodedPath;

      // 4. 원본 서버에서 파일 페치
      const response = await fetch(targetUrl, {
        method: request.method,
        headers: {
          'User-Agent': request.headers.get('User-Agent') || 'ArmiiWorker/1.0'
        }
      });

      if (!response.ok) {
        return new Response('파일을 찾거나 읽을 수 없습니다. (File Not Found)', { status: 404 });
      }

      // 5. 응답 헤더 재구성 (보안 및 다운로드 최적화)
      const newHeaders = new Headers(response.headers);

      // 브라우저가 바로 다운로드하도록 유도 (파일명 추출)
      const customName = url.searchParams.get('n');
      const fileName = customName ? decodeURIComponent(customName) : (decodedPath.split('/').pop() || "armii_asset");

      // 파일명이 .pdf로 끝나지 않으면 추가 (보안/사용자 편의)
      let finalFileName = fileName;
      if (!finalFileName.toLowerCase().endsWith('.pdf')) {
        finalFileName += ".pdf";
      }

      newHeaders.set('Content-Disposition', `attachment; filename="${encodeURIComponent(finalFileName)}"`);

      // CORS 설정
      newHeaders.set('Access-Control-Allow-Origin', '*');

      // 보안을 위해 불필요한 헤더 제거
      newHeaders.delete('X-Powered-By');
      newHeaders.delete('Server');

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders
      });

    } catch (e) {
      return new Response('서버 오류 발생', { status: 500 });
    }
  }
};
