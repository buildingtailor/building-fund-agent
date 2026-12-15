import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// 브이월드 인증키: Vercel 환경변수(또는 .env.local)의 VWORLD_API_KEY를 빌드 때 주입한다.
// 브이월드는 해외·클라우드 IP를 막아 브라우저에서 직접(JSONP) 호출하므로 키는 페이지에 포함된다.
// 이 키는 브이월드에 등록한 서비스 URL에서만 동작하는 웹용 키다.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    // 개발 서버 전용: /vworld/* → api.vworld.kr (Referer를 등록 URL로 바꿔 보냄)
    server: {
      proxy: {
        '/vworld': {
          target: 'https://api.vworld.kr',
          changeOrigin: true,
          rewrite: p => p.replace(/^\/vworld/, ''),
          headers: { Referer: (env.VWORLD_DOMAIN || 'http://localhost') + '/' },
        },
      },
    },
    define: {
      'import.meta.env.VWORLD_API_KEY': JSON.stringify(env.VWORLD_API_KEY || process.env.VWORLD_API_KEY || ''),
      // 인증키에 등록한 서비스 URL. 비우면 현재 페이지 주소(location.origin)를 쓴다.
      'import.meta.env.VWORLD_DOMAIN': JSON.stringify(env.VWORLD_DOMAIN || process.env.VWORLD_DOMAIN || ''),
    },
  }
})
