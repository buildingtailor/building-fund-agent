// Vercel 서버리스 함수: GET /api/parcel?q=마포구 서교동 392-14
// 환경변수: VWORLD_API_KEY (필수), VWORLD_DOMAIN (인증키에 등록한 서비스 URL)
import { lookupParcel } from './_vworld.mjs';

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://localhost').searchParams.get('q') || '';
  try {
    const data = await lookupParcel(q, { key: process.env.VWORLD_API_KEY, domain: process.env.VWORLD_DOMAIN });
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 's-maxage=86400');
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (e) {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.statusCode = e.status || 500;
    const msg = e.message === 'fetch failed' ? '브이월드 서버에 연결하지 못했습니다 (잠시 후 다시 시도)' : e.message;
    res.end(JSON.stringify({ error: msg }));
  }
}
