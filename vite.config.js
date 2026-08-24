import { defineConfig } from 'vite';
import { resolve } from 'path';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
  clearScreen: false,
  define: {
    __APP_BUILD_TIME__: JSON.stringify(new Date().toLocaleString('ko-KR'))
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        board: resolve(__dirname, 'board.html'),
        gamelist: resolve(__dirname, 'gamelist.html'),
        mypage: resolve(__dirname, 'mypage.html'),
        view: resolve(__dirname, 'view.html'),
        gameView: resolve(__dirname, 'gameView.html'),
        dollCustomize: resolve(__dirname, 'doll_customize.html'),
        dollGenerate: resolve(__dirname, 'doll_generate.html'),
        dollVote: resolve(__dirname, 'doll_vote.html'),
        'data/admin': resolve(__dirname, 'data/admin.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        terms: resolve(__dirname, 'terms.html'),
        download: resolve(__dirname, 'download.html'),
        faq: resolve(__dirname, 'faq.html'),
        shop: resolve(__dirname, 'shop.html'),
        'payment-result': resolve(__dirname, 'payment-result.html'),
      },
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/firestore', 'firebase/auth', 'firebase/storage'],
          'firebase-extra': ['firebase/analytics', 'firebase/database']
        }
      }
    }
  },
  plugins: [
    viteStaticCopy({
      targets: [
        {
          src: 'games',
          dest: ''
        }
      ]
    })
  ],
  server: {
    headers: {
      // Firebase Auth popup (signInWithPopup) COOP 경고 방지
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'
    },
    proxy: {
      '/assets-proxy': {
        target: 'https://assets.armiicraft.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/assets-proxy/, ''),
        onProxyRes: (proxyRes) => {
          // 대상 서버에서 보내는 CORS 헤더가 로컬 개발 서버의 헤더와 충돌하지 않도록 제거합니다.
          delete proxyRes.headers['access-control-allow-origin'];
        }
      }
    }
  }
});
