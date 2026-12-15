// Vercel 서버리스 함수: POST /api/chat  { message, context }
// Anthropic 키는 서버 환경변수에서만 읽는다 (브라우저 번들에 포함되지 않음).
// 새 키는 ANTHROPIC_API_KEY에 넣는다. 예전 이름 VITE_ANTHROPIC_API_KEY도 서버에서만 읽어 호환한다.
const MODEL = 'claude-sonnet-5-5';
const MAX_MESSAGE = 1000;
const MAX_CONTEXT = 2000;

function sameSite(req) {
  const src = req.headers.origin || req.headers.referer;
  if (!src) return false;
  try {
    const { host, hostname } = new URL(src);
    return host === req.headers.host || hostname === 'localhost' || hostname === '127.0.0.1';
  } catch { return false; }
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 20000) break; }
  return JSON.parse(raw || '{}');
}

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(obj));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST만 허용됩니다' });
  if (!sameSite(req)) return send(res, 403, { error: '허용되지 않은 출처입니다' });
  const key = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_API_KEY;
  if (!key) return send(res, 500, { error: 'ANTHROPIC_API_KEY가 설정되지 않았습니다' });

  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { error: '잘못된 요청입니다' }); }
  const message = String(body.message || '').trim().slice(0, MAX_MESSAGE);
  const context = String(body.context || '').slice(0, MAX_CONTEXT);
  if (!message) return send(res, 400, { error: '질문이 비어 있습니다' });

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1000,
        system: `당신은 상업용 빌딩 중개 전문 AI입니다.\n데이터:${context}\n간결하고 실용적으로(400자이내)`,
        messages: [{ role: 'user', content: message }],
      }),
      signal: AbortSignal.timeout(60000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return send(res, 502, { error: `AI 응답 오류 (${r.status}${j.error?.type ? ' ' + j.error.type : ''})` });
    return send(res, 200, { text: (j.content || []).map(b => b.text || '').join('') });
  } catch (e) {
    return send(res, 502, { error: 'AI 서버에 연결하지 못했습니다' });
  }
}
