// Vercel 서버리스 함수: POST /api/chat  { message, context }
// Anthropic 키는 서버 환경변수에서만 읽는다 (브라우저 번들에 포함되지 않음).
// 새 키는 ANTHROPIC_API_KEY에 넣는다. 예전 이름 VITE_ANTHROPIC_API_KEY도 서버에서만 읽어 호환한다.
import Anthropic from '@anthropic-ai/sdk';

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
    const client = new Anthropic({ apiKey: key, timeout: 60000, maxRetries: 1 });
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 1000,
      output_config: { effort: 'low' }, // 짧은 상담 답변 — 낮은 effort로 빠르게
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // 안전 분류기가 거절하면 서버가 다른 모델로 이어서 답변
      system: `당신은 상업용 빌딩 중개 전문 AI입니다.\n데이터:${context}\n간결하고 실용적으로(400자이내)`,
      messages: [{ role: 'user', content: message }],
    });
    if (msg.stop_reason === 'refusal') return send(res, 200, { text: '이 질문에는 답변할 수 없습니다. 질문을 바꿔 다시 시도해주세요.' });
    const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
    return send(res, 200, { text: text || '응답이 비어 있습니다' });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return send(res, 502, { error: 'AI 인증 실패 — Anthropic 키를 확인하세요' });
    if (e instanceof Anthropic.RateLimitError) return send(res, 429, { error: '요청이 많습니다. 잠시 후 다시 시도해주세요' });
    if (e instanceof Anthropic.APIError && /credit balance/i.test(e.message)) return send(res, 502, { error: 'Anthropic 계정 크레딧이 부족합니다 — console.anthropic.com의 Plans & Billing에서 충전이 필요합니다' });
    if (e instanceof Anthropic.APIError) return send(res, 502, { error: `AI 응답 오류 (${e.status ?? ''} ${e.error?.error?.message || e.message})`.slice(0, 300) });
    return send(res, 502, { error: 'AI 서버에 연결하지 못했습니다' });
  }
}
