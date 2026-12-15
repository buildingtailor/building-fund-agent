// 규모검토 결과 → 설계개요 시트(HTML) · 배치도/단면도(SVG)
import { PY, sunSetback } from './engine.js';

const f2 = n => (n == null || isNaN(n) ? '-' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const f1 = n => (n == null || isNaN(n) ? '-' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const py = m2 => f2(m2 * PY);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function projectTitle(p) {
  return `${p.dong} ${p.jibun}번지 신축 프로젝트`;
}

function sheet(p, title, sub, body) {
  return `<section class="sheet">
    <header class="sheet-head"><div class="proj">${esc(projectTitle(p))}</div><h2>${title}${sub ? `<small>${sub}</small>` : ''}</h2></header>
    <div class="sheet-body">${body}</div>
    <footer class="sheet-foot"><span class="brand"><b>BSN.</b> 건설</span><span>※ 계획설계 및 인허가 협의에 따라 위 설계개요는 변경될 수 있습니다.</span></footer>
  </section>`;
}

// ---------- 1. 설계개요 ----------
export function overviewSheet(r) {
  const p = r.parcel;
  const above = r.floors.reduce((s, f) => s + f.area, 0);
  const fl = r.floors.length, ug = r.ugFloors.length;
  const roads = r.edges.filter(e => e.kind === 'road').map(e => `${r.cfg[e.i].roadWidth}M`);
  const zoneTxt = ['도시지역', r.rule.key, r.zone.districtPlan ? '지구단위계획구역' : null].filter(Boolean).join(', ');
  const legal = (txt) => `<td class="rmk">${txt}</td>`;
  const left = `<table class="ov">
    <colgroup><col style="width:9%"><col style="width:8%"><col style="width:9%"><col><col style="width:28%"></colgroup>
    <tr><th colspan="3">구분</th><th>내용</th><th>비고</th></tr>
    <tr><th colspan="3">공사명</th><td>${esc(projectTitle(p))}</td><td></td></tr>
    <tr><th colspan="3">대지주소</th><td>${esc(p.address)}</td><td></td></tr>
    <tr><th colspan="3">지역지구</th><td>${esc(zoneTxt)}</td><td></td></tr>
    <tr><th colspan="3">도로관계</th><td>${[...new Set(roads)].join(', ') || '-'}</td><td class="muted">${esc(p.landChar.roadSide || '')}</td></tr>
    <tr><th colspan="3">대지면적</th><td>${f2(r.siteArea)} ㎡ (${py(r.siteArea)} 평)</td><td class="muted">${r.takeArea > 0.05 ? `대장 ${f2(r.ledger)}㎡ − 도로후퇴 ${f2(r.takeArea)}㎡` : ''}</td></tr>
    <tr><th rowspan="11" class="vert">개발<br>가능<br>규모</th><th colspan="2">규모</th><td>${ug ? `지하 ${ug}층, ` : ''}지상 ${fl}층</td><td></td></tr>
    <tr><th colspan="2">건축면적</th><td>${f2(r.footprint)} ㎡ (${py(r.footprint)} 평)</td><td></td></tr>
    <tr><th colspan="2">건폐율</th><td>${f2(r.bcrActual)} %</td>${legal(`법정 ${r.bcr}% 이하`)}</tr>
    <tr><th colspan="2">용적률</th><td>${f2(r.farActual)} %</td>${legal(`법정 ${r.far}% 이하`)}</tr>
    <tr><th rowspan="2" class="vert">연<br>면<br>적</th><th>지상</th><td>${f2(above)} ㎡ (${py(above)} 평)</td><td rowspan="2"></td></tr>
    <tr><th>지하</th><td>${f2(r.ugTotal)} ㎡ (${py(r.ugTotal)} 평)</td></tr>
    <tr><th colspan="2">합계</th><td>${f2(r.gfa)} ㎡ (${py(r.gfa)} 평)</td><td></td></tr>
    <tr class="hl"><th colspan="2" class="sm">용적률 산정용 합계</th><td><b>${f2(r.farArea)} ㎡ (${py(r.farArea)} 평)</b></td><td></td></tr>
    <tr><th colspan="2">주차</th><td>${r.park.count}대 (법정 ${f1(r.park.exact)}대)</td>${legal('근생 134㎡당 1대')}</tr>
    <tr><th colspan="2">높이</th><td>${f1(r.height)} m</td><td class="muted">${r.sunOn ? '정북일조 사선 적용' : ''}</td></tr>
    <tr><th colspan="2">1층 근생</th><td><b>${r.ground ? `${f2(r.ground.retailNet)} ㎡ (${py(r.ground.retailNet)} 평)` : '-'}</b></td><td class="muted">전용 기준</td></tr>
    <tr><th colspan="3">승강기</th><td>${r.core && r.opts?.elevator === false ? '없음' : '1 대 (장애인겸용)'}</td><td></td></tr>
    <tr><th colspan="3">조경</th><td>${r.landscape.ratio ? `${f2(r.landscape.area)} ㎡` : '의무 없음'}</td>${legal(r.landscape.ratio ? `법정 : 대지면적의 ${r.landscape.ratio}% 이상` : '대지 200㎡ 미만')}</tr>
  </table>`;

  const rows = r.rows.map(x => `<tr${x.parking ? ' class="park"' : ''}><th>${x.name}</th><td>${x.use}</td><td>${f2(x.area)}</td><td>${py(x.area)}</td><td class="rmk">층고 ${x.height}m${x.sunSetback && x.sunSetback > 1.5 ? ` · 일조 ${f1(x.sunSetback)}m` : ''}</td></tr>`).join('');
  const right = `<table class="ft">
    <tr><th rowspan="2">층수</th><th rowspan="2">용도</th><th colspan="2">바닥면적</th><th rowspan="2">비고</th></tr>
    <tr><th>㎡</th><th>(평)</th></tr>
    ${rows}
    <tr class="sum"><th>합계</th><td></td><td>${f2(r.gfa)}</td><td>${py(r.gfa)}</td><td></td></tr>
    <tr class="sum dark"><th class="sm">용적률 산정용 합계</th><td></td><td>${f2(r.farArea)}</td><td>${py(r.farArea)}</td><td></td></tr>
  </table>
  <div class="review"><h3>신축 관련 검토의견</h3><ul>${r.notes.map(n => `<li${n.startsWith('⚠') ? ' class="warn"' : ''}>${esc(n)}</li>`).join('')}</ul></div>`;
  return sheet(p, '1. 설계개요', r.plan === 'B' ? ' — B안 (1층 전체 필로티)' : ' — A안 (1층 근생 + 주차)', `<div class="two">${left}<div>${right}</div></div>`);
}

// ---------- 2. 예상도 ----------
export function drawingSheet(r) {
  const g = r.ground;
  const box = g ? `<div class="ground">
    <h3>1층 면적 분석</h3>
    <div class="bar">${barSeg(g.retailNet, g.footprint, 'retail', '근생')}${barSeg(g.parkingIn, g.footprint, 'park', '주차')}${barSeg(g.core, g.footprint, 'core', '코어')}</div>
    <table class="kv">
      <tr><th>1층 바닥면적</th><td>${f2(g.footprint)} ㎡ (${py(g.footprint)} 평)</td></tr>
      <tr><th>실내 주차구획</th><td>${f2(g.parkingIn)} ㎡ · ${r.layout.placed ?? 0}대 배치${r.layout.mode === 'aisle' ? ' (차로 포함 개략)' : ''}</td></tr>
      <tr><th>코어(계단·승강기)</th><td>${f2(g.core)} ㎡</td></tr>
      <tr class="hl"><th>1층 근생 전용</th><td><b>${f2(g.retailNet)} ㎡ (${py(g.retailNet)} 평)</b> · 1층의 ${Math.round(g.ratio * 100)}%</td></tr>
    </table>
    ${r.layout.mode === 'direct' && r.layout.front >= 5 ? '<p class="muted">도로변 공지가 5m 이상이라 주차구획을 건물 밖에 둘 수 있어 1층 면적 손실이 줄었습니다.</p>' : ''}
  </div>` : '';
  return sheet(r.parcel, '2. 예상도', '배치도 · 단면도', `<div class="draw">
    <figure>${sitePlanSVG(r)}<figcaption>배치도 (개략)</figcaption></figure>
    <div class="draw-side"><figure>${sectionSVG(r)}<figcaption>남북 단면도 (개략)</figcaption></figure>${box}</div>
  </div>`);
}
function barSeg(v, total, cls, label) {
  if (!total || v <= 0.01) return '';
  const pct = (v / total) * 100;
  return `<span class="${cls}" style="width:${pct}%">${pct > 12 ? `${label} ${Math.round(pct)}%` : ''}</span>`;
}

// 래스터 영역 외곽선(셀 경계) path
function regionPath(g, pred, X, Y) {
  const { W, Hs, r, x0, y0 } = g;
  const inR = (i, j) => i >= 0 && j >= 0 && i < W && j < Hs && pred(j * W + i);
  let d = '';
  for (let j = 0; j < Hs; j++) for (let i = 0; i < W; i++) {
    if (!inR(i, j)) continue;
    const xa = x0 + i * r, xb = xa + r, ya = y0 + j * r, yb = ya + r;
    if (!inR(i, j + 1)) d += `M${X(xa)},${Y(yb)}H${X(xb)}`;
    if (!inR(i, j - 1)) d += `M${X(xa)},${Y(ya)}H${X(xb)}`;
    if (!inR(i - 1, j)) d += `M${X(xa)},${Y(ya)}V${Y(yb)}`;
    if (!inR(i + 1, j)) d += `M${X(xb)},${Y(ya)}V${Y(yb)}`;
  }
  return d;
}
function regionFill(g, pred, X, Y) {
  const { W, Hs, r, x0, y0 } = g;
  let d = '';
  for (let j = 0; j < Hs; j++) {
    let i = 0;
    while (i < W) {
      if (!pred(j * W + i)) { i++; continue; }
      const s = i;
      while (i < W && pred(j * W + i)) i++;
      d += `M${X(x0 + s * r)},${Y(y0 + (j + 1) * r)}H${X(x0 + i * r)}V${Y(y0 + j * r)}H${X(x0 + s * r)}Z`;
    }
  }
  return d;
}

const SUN_COLORS = ['#d33', '#2a62d6', '#13a6c9', '#8a3fd1', '#d98a00', '#2b9b55'];

export function sitePlanSVG(r) {
  const p = r.parcel, g = r.grid;
  const xs = p.site.map(q => q[0]), ys = p.site.map(q => q[1]);
  const M = 9;
  const minx = Math.min(...xs) - M, maxx = Math.max(...xs) + M, miny = Math.min(...ys) - M, maxy = Math.max(...ys) + M;
  const X = x => +(x - minx).toFixed(2), Y = y => +(maxy - y).toFixed(2);
  const W = maxx - minx, H = maxy - miny;
  const pts = poly => poly.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ');
  const fs = Math.max(0.55, Math.min(W, H) / 38);
  let s = `<svg class="plan" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" font-family="Pretendard, 'Malgun Gothic', sans-serif">
  <defs>
    <pattern id="hatch" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.6" stroke="#555" stroke-width="0.06"/></pattern>
    <pattern id="xh" width="0.8" height="0.8" patternUnits="userSpaceOnUse"><path d="M0,0L0.8,0.8M0.8,0L0,0.8" stroke="#999" stroke-width="0.05"/></pattern>
    <clipPath id="view"><rect width="${W}" height="${H}"/></clipPath>
  </defs>
  <g clip-path="url(#view)">`;
  // 주변 필지
  for (const n of p.neighbors) {
    const road = n.jimok === '도', open = ['공', '천', '구', '유'].includes(n.jimok);
    s += `<polygon points="${pts(n.poly)}" fill="${road ? '#cfcfcf' : open ? '#e4f1e1' : '#fff'}" stroke="#aaa" stroke-width="0.06"/>`;
  }
  for (const n of p.neighbors) {
    if (n.jimok === '도') continue;
    const c = centroid(n.poly);
    if (c[0] > minx + 1 && c[0] < maxx - 1 && c[1] > miny + 1 && c[1] < maxy - 1)
      s += `<text x="${X(c[0])}" y="${Y(c[1])}" font-size="${fs * 0.8}" fill="#999" text-anchor="middle">${esc(n.jibun)}</text>`;
  }
  s += '</g>';
  // 대지
  s += `<polygon points="${pts(p.site)}" fill="#fff" stroke="none"/>`;
  // 도로 후퇴(공제) 영역
  if (r.takeArea > 0.05) s += `<path d="${regionFill(g, k => g.take[k], X, Y)}" fill="url(#xh)"/>`;
  // 1층 바닥 (건축가능영역)
  s += `<path d="${regionFill(g, k => g.f0[k], X, Y)}" fill="#f1f1f1"/>`;
  // 주차구획
  const st = stallPolys(r);
  for (const [idx, q] of st.entries()) {
    const c = centroid(q.poly);
    s += `<polygon points="${pts(q.poly)}" fill="${q.ext ? '#ffe7c2' : '#fff3dc'}" stroke="#b07a1f" stroke-width="0.07"/>`;
    s += `<text x="${X(c[0])}" y="${Y(c[1]) + fs * 0.3}" font-size="${fs * 0.85}" text-anchor="middle" fill="#7a5410">P${idx + 1}</text>`;
  }
  // 건축가능선
  s += `<path d="${regionPath(g, k => g.f0[k], X, Y)}" stroke="#222" stroke-width="0.09" fill="none" stroke-dasharray="0.5 0.25"/>`;
  // 정북일조 제한선 (층별)
  if (r.sunOn) {
    const levels = [];
    for (const f of r.floors) if (!levels.some(l => Math.abs(l.s - f.sunSetback) < 0.01)) levels.push({ s: f.sunSetback, name: f.name });
    levels.forEach((l, i) => {
      const col = SUN_COLORS[i % SUN_COLORS.length];
      const d = regionPath(g, k => g.f0[k] && g.northClear[k] >= l.s, X, Y);
      s += `<path d="${d}" stroke="${col}" stroke-width="0.11" fill="none" stroke-dasharray="${i ? '0.7 0.3' : '0.3 0.2'}"/>`;
    });
    // 범례
    levels.forEach((l, i) => {
      const y = H - 1 - (levels.length - i) * fs * 1.5;
      s += `<line x1="1" x2="3" y1="${y}" y2="${y}" stroke="${SUN_COLORS[i % SUN_COLORS.length]}" stroke-width="0.15" stroke-dasharray="0.5 0.25"/>`;
      s += `<text x="3.4" y="${y + fs * 0.35}" font-size="${fs}" fill="${SUN_COLORS[i % SUN_COLORS.length]}">정북일조 ${l.name}~ (${f1(l.s)}m)</text>`;
    });
  }
  // 대지경계
  s += `<polygon points="${pts(p.site)}" fill="none" stroke="#e0262b" stroke-width="0.18" stroke-dasharray="1.2 0.3 0.25 0.3"/>`;
  // 도로 폭 표기 · 차량 진입
  for (const e of r.edges) {
    const rw = e.kind === 'road' ? Math.min(8, Math.max(3, r.cfg[e.i].roadWidth || 4)) : 2.6;
    const mx = e.a[0] + (e.b[0] - e.a[0]) * 0.65 + e.nx * (rw / 2 + 0.6), my = e.a[1] + (e.b[1] - e.a[1]) * 0.65 + e.ny * (rw / 2 + 0.6);
    if (e.kind === 'road') {
      s += `<text x="${X(mx)}" y="${Y(my)}" font-size="${fs * 1.25}" font-weight="700" text-anchor="middle" fill="#333">도로 ${r.cfg[e.i].roadWidth}M</text>`;
      if (r.vEdge && e.i === r.vEdge.i) {
        // 주차구획이 시작되는 쪽(변의 앞부분) 바깥에 표기 — 도로 폭 글자와 겹치지 않게
        const ax = e.a[0] + (e.b[0] - e.a[0]) * 0.2 + e.nx * (rw / 2 + 0.6), ay = e.a[1] + (e.b[1] - e.a[1]) * 0.2 + e.ny * (rw / 2 + 0.6);
        s += `<text x="${X(ax)}" y="${Y(ay) + fs * 0.4}" font-size="${fs}" text-anchor="middle" fill="#1f56c8" font-weight="700">▶ 차량진출입</text>`;
      }
    }
  }
  // 방위·축척
  s += `<g transform="translate(${W - 3.2},3.2)"><circle r="1.6" fill="#fff" stroke="#222" stroke-width="0.08"/><path d="M0,-1.4L0.6,0.8L0,0.4L-0.6,0.8Z" fill="#222"/><text y="-1.9" font-size="${fs}" text-anchor="middle" font-weight="700">N</text></g>`;
  s += `<g transform="translate(1,${H - 0.8})"><rect width="5" height="0.25" fill="#222"/><text x="5.4" y="0.3" font-size="${fs * 0.9}">5m</text></g>`;
  // 범례(우하단)
  const lg = [['#f1f1f1', '건축가능영역(1층)'], ['#fff3dc', '주차구획'], ['url(#xh)', '도로후퇴 공제']];
  lg.forEach(([c, t], i) => {
    const y = H - 1 - (lg.length - i) * fs * 1.5;
    s += `<rect x="${W - 9.5}" y="${y - fs * 0.6}" width="1.4" height="${fs * 0.9}" fill="${c}" stroke="#999" stroke-width="0.04"/><text x="${W - 7.8}" y="${y + fs * 0.2}" font-size="${fs * 0.9}">${t}</text>`;
  });
  return s + '</svg>';
}

function centroid(poly) {
  let x = 0, y = 0;
  for (const q of poly) { x += q[0]; y += q[1]; }
  return [x / poly.length, y / poly.length];
}

function stallPolys(r) {
  const e = r.vEdge, L = r.layout;
  if (!e || L.mode !== 'direct' || r.plan === 'X') return [];
  const ux = (e.b[0] - e.a[0]) / e.len, uy = (e.b[1] - e.a[1]) / e.len;
  const ix = -e.nx, iy = -e.ny; // 안쪽
  const off = r.cfg[e.i].retreat;
  const n = r.plan === 'B' ? Math.min(r.ground?.pilotiCapacity ?? 0, Math.max(r.park.count, r.ground?.pilotiCapacity ?? 0)) : L.placed;
  const out = [];
  let pos = 0.5;
  for (let k = 0; k < n; k++) {
    const st = L.stalls[k] || { w: 2.5, d: 5.0, ext: false };
    const a = [e.a[0] + ux * pos + ix * off, e.a[1] + uy * pos + iy * off];
    const poly = [a, [a[0] + ux * st.w, a[1] + uy * st.w], [a[0] + ux * st.w + ix * st.d, a[1] + uy * st.w + iy * st.d], [a[0] + ix * st.d, a[1] + iy * st.d]];
    out.push({ poly, ext: st.ext });
    pos += st.w;
    if (pos > e.len - 0.5) break;
  }
  return out;
}

export function sectionSVG(r) {
  const g = r.grid;
  // 대지 중심을 지나는 남북 단면
  const { W, Hs, r: cs, x0, y0 } = g;
  let col = -1, bestLen = -1;
  for (let i = Math.floor(W * 0.3); i <= Math.ceil(W * 0.7); i++) {
    let c = 0;
    for (let j = 0; j < Hs; j++) if (g.inSite[j * W + i]) c++;
    if (c > bestLen) { bestLen = c; col = i; }
  }
  const range = pred => {
    let lo = null, hi = null;
    for (let j = 0; j < Hs; j++) if (pred(j * W + col)) { if (lo == null) lo = j; hi = j; }
    return lo == null ? null : [y0 + lo * cs, y0 + (hi + 1) * cs];
  };
  const siteR = range(k => g.inSite[k]);
  if (!siteR) return '';
  const floors = r.floors, ugs = r.ugFloors;
  const topH = r.height + 3, botH = -(ugs.reduce((s, f) => s + f.height, 0) + 2);
  const padL = 7, padR = 7;
  const Wm = siteR[1] - siteR[0] + padL + padR, Hm = topH - botH;
  const X = y => +(y - siteR[0] + padL).toFixed(2), Y = h => +(topH - h).toFixed(2);
  const fs = Math.max(0.5, Math.max(Wm, Hm * 1.6) / 46);
  let s = `<svg class="section" viewBox="0 0 ${Wm.toFixed(2)} ${Hm.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" font-family="Pretendard, 'Malgun Gothic', sans-serif">`;
  // 지반
  s += `<rect x="0" y="${Y(0)}" width="${Wm}" height="${-botH}" fill="#f3f3f3"/><line x1="0" x2="${Wm}" y1="${Y(0)}" y2="${Y(0)}" stroke="#444" stroke-width="0.1"/>`;
  // 지하
  let z = 0;
  const ugR = range(k => g.ug[k]) || siteR;
  for (const u of ugs) {
    s += `<rect x="${X(ugR[0])}" y="${Y(z)}" width="${(ugR[1] - ugR[0]).toFixed(2)}" height="${u.height}" fill="#666" stroke="#222" stroke-width="0.1"/>`;
    s += `<text x="${X((ugR[0] + ugR[1]) / 2)}" y="${Y(z - u.height / 2) + fs * 0.35}" font-size="${fs}" text-anchor="middle" fill="#fff">${u.name}</text>`;
    z -= u.height;
  }
  // 지상층
  floors.forEach((f, idx) => {
    const isTop = idx === floors.length - 1;
    const sb = r.sunOn ? f.sunSetback : 0;
    const fr = range(k => g.f0[k] && (!r.sunOn || g.northClear[k] >= sb)) || siteR;
    const w = fr[1] - fr[0];
    s += `<rect x="${X(fr[0])}" y="${Y(f.top)}" width="${w.toFixed(2)}" height="${f.height}" fill="${idx === 0 && r.plan === 'A' ? 'url(#sh)' : '#fff'}" stroke="#222" stroke-width="0.12"/>`;
    s += `<text x="${X(fr[0] + w / 2)}" y="${Y(f.bottom + f.height / 2) + fs * 0.35}" font-size="${fs}" text-anchor="middle">${f.name} ${idx === 0 && r.plan === 'B' ? '필로티' : '근생'}</text>`;
    s += `<text x="0.4" y="${Y(f.bottom) - 0.15}" font-size="${fs * 0.8}" fill="#555">▼ ${f.name} SL</text>`;
    if (isTop) s += `<text x="0.4" y="${Y(f.top) - 0.15}" font-size="${fs * 0.8}" fill="#555">▼ RF SL</text>`;
  });
  s = s.replace('<svg class="section"', '<svg class="section"') + `<defs><pattern id="sh" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.6" stroke="#888" stroke-width="0.05"/></pattern></defs>`;
  // 정북일조 사선
  if (r.sunOn) {
    // 단면선 위 북측 인접대지 경계: 대지 북단 셀의 북측 개방거리
    let jTop = -1;
    for (let j = Hs - 1; j >= 0; j--) if (g.inSite[j * W + col]) { jTop = j; break; }
    const yb = y0 + (jTop + 0.5) * cs + g.northClear[jTop * W + col];
    const hMax = topH;
    const pts = [[yb - 1.5, 0], [yb - 1.5, 10], [yb - 5, 10], [yb - hMax / 2, hMax]];
    s += `<polyline points="${pts.map(([y, h]) => `${X(y)},${Y(h)}`).join(' ')}" fill="none" stroke="#e0262b" stroke-width="0.12" stroke-dasharray="0.6 0.3"/>`;
    s += `<text x="${X(yb - 1.5) + 0.3}" y="${Y(10) + fs * 1.2}" font-size="${fs * 0.8}" fill="#e0262b">정북일조 사선</text>`;
    s += `<line x1="${X(yb)}" x2="${X(yb)}" y1="${Y(0)}" y2="${Y(hMax * 0.7)}" stroke="#e0262b" stroke-width="0.08"/><text x="${X(yb) + 0.2}" y="${Y(hMax * 0.7) + fs}" font-size="${fs * 0.75}" fill="#e0262b">북측 인접대지경계</text>`;
  }
  // 대지경계
  s += `<line x1="${X(siteR[0])}" x2="${X(siteR[0])}" y1="${Y(0) + 1}" y2="${Y(r.height + 1)}" stroke="#999" stroke-width="0.06" stroke-dasharray="0.4 0.2"/><line x1="${X(siteR[1])}" x2="${X(siteR[1])}" y1="${Y(0) + 1}" y2="${Y(r.height + 1)}" stroke="#999" stroke-width="0.06" stroke-dasharray="0.4 0.2"/>`;
  s += `<text x="${X(siteR[0])}" y="${Y(0) + fs * 1.4}" font-size="${fs * 0.8}" text-anchor="middle">남</text><text x="${X(siteR[1])}" y="${Y(0) + fs * 1.4}" font-size="${fs * 0.8}" text-anchor="middle">북</text>`;
  s += `<text x="${Wm - 0.4}" y="${Y(r.height) - 0.2}" font-size="${fs * 0.85}" text-anchor="end">H=${f1(r.height)}m</text>`;
  return s + '</svg>';
}

// ---------- 3. A·B 비교 ----------
export function compareSheet(A, B) {
  const row = (label, a, b, hl) => `<tr${hl ? ' class="hl"' : ''}><th>${label}</th><td>${a}</td><td>${b}</td></tr>`;
  const scale = r => `${r.ugFloors.length ? `지하${r.ugFloors.length}층/` : ''}지상${r.floors.length}층`;
  const body = `<table class="cmp">
    <colgroup><col style="width:20%"><col><col></colgroup>
    <tr><th>구분</th><th>A안<br><small>1층 근생 + 주차</small></th><th>B안<br><small>1층 전체 필로티 주차</small></th></tr>
    ${row('주차방식', `1층 근생 + 필로티주차 (${A.park.count}대)`, `1층 전체 필로티 (최대 약 ${B.ground?.pilotiCapacity ?? '-'}대 가능)`)}
    ${row('적용 용적률', `${A.far}%`, `${B.far}%`)}
    ${row('층수', scale(A), scale(B))}
    ${row('건폐율', `${f2(A.bcrActual)}% (${A.bcr}%)`, `${f2(B.bcrActual)}% (${B.bcr}%)`)}
    ${row('용적률', `${f2(A.farActual)}%`, `${f2(B.farActual)}%`)}
    ${row('건축면적', `${f2(A.footprint)}㎡`, `${f2(B.footprint)}㎡`)}
    ${row('연면적 합계', `${f2(A.gfa)}㎡ (${py(A.gfa)}평)`, `${f2(B.gfa)}㎡ (${py(B.gfa)}평)`)}
    ${row('용적률 산정용', `${f2(A.farArea)}㎡`, `${f2(B.farArea)}㎡`)}
    ${row('1층 근생 전용', `${f2(A.ground?.retailNet)}㎡ (${py(A.ground?.retailNet || 0)}평)`, '없음 (로비·코어)', true)}
    ${row('주차', `계획 ${A.park.count}대 (법정 ${f1(A.park.exact)})`, `계획 ${B.park.count}대 (법정 ${f1(B.park.exact)})`)}
    ${row('높이', `${f1(A.height)}m`, `${f1(B.height)}m`)}
  </table>
  <div class="review"><h3>비교 검토</h3><ul>
    <li>A안은 1층 근생 ${f2(A.ground?.retailNet)}㎡를 확보해 임대성이 높고, B안은 1층을 주차로 쓰는 대신 ${B.floors.length > A.floors.length ? `${B.floors.length - A.floors.length}개 층이 더 필요합니다` : '상층에 용적을 배분합니다'}.</li>
    ${B.farActual < A.farActual - 0.5 ? `<li>B안은 용적률을 ${f2(A.farActual - B.farActual)}%p 덜 확보합니다 (${esc(B.stopReason || '')}).</li>` : ''}
    <li>법정 주차를 넘는 추가 주차는 의무가 아니며, 인센티브 적용으로 용적률이 커질 때 B안이 주차 확보에 유리합니다.</li>
  </ul></div>`;
  return sheet(A.parcel, '3. 건축계획 비교', 'A안 · B안', body);
}

export { sunSetback };
