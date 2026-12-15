import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// 개발 서버(npm run dev)에서도 /api/parcel 이 동작하도록 Vercel 함수와 같은 핸들러를 붙인다.
function apiDevMiddleware(env) {
  return {
    name: 'api-dev-middleware',
    configureServer(server) {
      server.middlewares.use('/api/parcel', async (req, res) => {
        process.env.VWORLD_API_KEY ??= env.VWORLD_API_KEY
        process.env.VWORLD_DOMAIN ??= env.VWORLD_DOMAIN
        const { default: handler } = await server.ssrLoadModule('/api/parcel.mjs')
        req.url = '/api/parcel' + req.url
        return handler(req, res)
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), apiDevMiddleware(env)],
  }
})
