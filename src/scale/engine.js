// 근생 신축 규모검토 계산 엔진 (브라우저·Node 공용, 순수 함수)
// 좌표: EPSG:5186 기준 로컬 미터 좌표, +y = 북쪽(도북 ≈ 정북)

export const PY = 0.3025; // ㎡ → 평

// 서울특별시 도시계획조례 기준 건폐율·용적률 (%)
export const ZONE_RULES = [
  { key: '제1종전용주거지역', bcr: 50, far: 100, sun: true },
  { key: '제2종전용주거지역', bcr: 40, far: 120, sun: true },
  { key: '제1종일반주거지역', bcr: 60, far: 150, sun: true },
  { key: '제2종일반주거지역', bcr: 60, far: 200, sun: true },
  { key: '제3종일반주거지역', bcr: 50, far: 250, sun: true },
  { key: '준주거지역', bcr: 60, far: 400, sun: false },
  { key: '중심상업지역', bcr: 60, far: 1000, sun: false },
  { key: '일반상업지역', bcr: 60, far: 800, sun: false },
  { key: '근린상업지역', bcr: 60, far: 600, sun: false },
  { key: '유통상업지역', bcr: 60, far: 600, sun: false },
  { key: '전용공업지역', bcr: 60, far: 200, sun: false },
  { key: '일반공업지역', bcr: 60, far: 200, sun: false },
  { key: '준공업지역', bcr: 60, far: 400, sun: false },
  { key: '보전녹지지역', bcr: 20, far: 50, sun: false },
  { key: '생산녹지지역', bcr: 20, far: 50, sun: false },
  { key: '자연녹지지역', bcr: 20, far: 50, sun: false },
];

const OPEN_JIMOK = new Set(['도', '공', '천', '구', '유', '철']); // 건축이 금지된 공지(도로·공원·하천·구거·유지·철도)
const PARAPET_DEFAULT = 1.2;

export function resolveZone(parcel) {
  const names = parcel.zones.map(z => z.name);
  const primary = parcel.landChar?.zone1;
  const hits = ZONE_RULES.filter(r => names.some(n => n.replace(/\s/g, '').startsWith(r.key)) || primary === r.key);
  let rule = hits.find(r => r.key === primary) || hits[0] || null;
  if (rule && names.some(n => n.includes(rule.key) && n.includes('7층'))) rule = { ...rule, far: 190, maxFloors: 7, key: rule.key + '(7층이하)' };
  return {
    rule,
    multiple: hits.length > 1,
    districtPlan: names.some(n => n.includes('지구단위계획')),
    others: names.filter(n => !ZONE_RULES.some(r => n.startsWith(r.key)) && n !== '도시지역' && !n.includes('지구단위계획')),
  };
}

// ---------- 기하 ----------
export function polyArea(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
export function pip(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L2));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function bboxOf(p) {
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// ---------- 대지 경계선 분류 ----------
// 각 변 바깥쪽을 샘플링해 접한 필지를 찾는다: road(도로) / open(공원·하천 등) / lot(인접대지)
export function classifyEdges(parcel) {
  const site = parcel.site;
  const ccw = polyArea(site) > 0;
  // 도로 필지는 구멍(블록)이 있는 큰 폴리곤일 수 있어 외곽선만으로는 대지와 겹친다 → 대지(비공지) 필지를 먼저 찾는다
  const nbs = parcel.neighbors.map(n => ({ ...n, bb: bboxOf(n.poly) })).sort((p, q) => OPEN_JIMOK.has(p.jimok) - OPEN_JIMOK.has(q.jimok));
  const find = (x, y) => nbs.find(n => x >= n.bb[0] && x <= n.bb[2] && y >= n.bb[1] && y <= n.bb[3] && pip(x, y, n.poly));
  const ext = parcel.fetchExtent;
  // 도로 폭: 변의 여러 지점에서 바깥쪽(±25°)으로 나가 맞은편 대지를 만날 때까지의 수직거리 중 최솟값
  // (교차로·T자 도로에서 직선 하나는 옆 도로로 빠질 수 있어 여러 방향을 본다)
  const crossWidth = (a, b, nx, ny) => {
    const per = [];
    for (const t of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      const sx = a[0] + (b[0] - a[0]) * t, sy = a[1] + (b[1] - a[1]) * t;
      let best = null;
      for (const deg of [-25, 0, 25]) {
        const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
        const dx = nx * c - ny * s, dy = nx * s + ny * c;
        for (let d = 0.2; d < 45; d += 0.1) {
          const x = sx + dx * d, y = sy + dy * d;
          if (x < ext[0] || y < ext[1] || x > ext[2] || y > ext[3]) break;
          const n = find(x, y);
          if (n && !OPEN_JIMOK.has(n.jimok)) { const w = d * c; if (best == null || w < best) best = w; break; }
        }
      }
      if (best != null) per.push(best);
    }
    if (!per.length) return null;
    per.sort((p, q) => p - q);
    // 변 끝(모서리)에서는 옆 대지에 바로 닿아 작게 나오므로 중앙값 사용
    // 0.5m 단위 내림(지적 오차 0.15m 허용) — 4m 미만 후퇴 판정에 보수적
    return Math.floor((per[Math.floor((per.length - 1) / 2)] + 0.15) * 2) / 2;
  };
  return site.map((a, i) => {
    const b = site[(i + 1) % site.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len; // CCW 기준 바깥 법선
    if (!ccw) { nx = -nx; ny = -ny; }
    const tally = new Map();
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const x = a[0] + (b[0] - a[0]) * t + nx * 0.6, y = a[1] + (b[1] - a[1]) * t + ny * 0.6;
      const n = find(x, y);
      const k = n ? n.pnu : '__gap__';
      tally.set(k, (tally.get(k) || 0) + 1);
    }
    const topKey = [...tally.entries()].sort((p, q) => q[1] - p[1])[0][0];
    const nb = nbs.find(n => n.pnu === topKey);
    let kind, label, roadWidth = null;
    if (!nb) { kind = 'road'; label = '도로(미등록)'; roadWidth = crossWidth(a, b, nx, ny); }
    else if (nb.jimok === '도') { kind = 'road'; label = nb.jibun; roadWidth = crossWidth(a, b, nx, ny); }
    else if (OPEN_JIMOK.has(nb.jimok)) { kind = 'open'; label = nb.jibun; }
    else { kind = 'lot'; label = nb.jibun; }
    const bearing = (Math.atan2(nx, ny) * 180) / Math.PI; // 바깥 법선 방위(북=0, 동=90)
    return { i, a, b, len, nx, ny, kind, label, roadWidth, facing: dirName(bearing), faceNorth: ny > 0.35 };
  });
}
function dirName(deg) {
  const d = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  return d[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

// ---------- 래스터 해석 ----------
// 셀마다 대지 포함 여부, 도로후퇴 공제, 지상 건축가능(공지 이격), 지하 가능, 북측 개방거리를 계산
export function analyzeGrid(parcel, edges, edgeCfg) {
  const site = parcel.site;
  const [x0, y0, x1, y1] = bboxOf(site);
  const area = Math.abs(polyArea(site));
  const r = Math.min(0.4, Math.max(0.1, Math.sqrt(area / 40000)));
  const NORTH_EXT = 25; // 북측 확인 범위(m)
  const W = Math.ceil((x1 - x0) / r), Hs = Math.ceil((y1 - y0) / r), He = Math.ceil(NORTH_EXT / r);
  const H = Hs + He;
  const ext = parcel.fetchExtent; // 조회된 주변 필지 범위
  const nbs = parcel.neighbors.map(n => ({ ...n, bb: bboxOf(n.poly), open: OPEN_JIMOK.has(n.jimok) })).sort((p, q) => p.open - q.open);

  const inSite = new Uint8Array(W * H), pass = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const y = y0 + (j + 0.5) * r;
    for (let i = 0; i < W; i++) {
      const x = x0 + (i + 0.5) * r, k = j * W + i;
      if (j < Hs && pip(x, y, site)) { inSite[k] = 1; pass[k] = 1; continue; }
      if (y > ext[3]) { pass[k] = 0; continue; }
      const n = nbs.find(nb => x >= nb.bb[0] && x <= nb.bb[2] && y >= nb.bb[1] && y <= nb.bb[3] && pip(x, y, nb.poly));
      pass[k] = n ? (n.open ? 1 : 0) : 1; // 미등록 영역은 도로로 간주
    }
  }
  // 북측 개방거리: 셀 중심에서 정북으로 막힘(인접대지) 없이 갈 수 있는 거리
  const northClear = new Float32Array(W * H);
  for (let i = 0; i < W; i++) {
    let run = 0;
    for (let j = H - 1; j >= 0; j--) {
      const k = j * W + i;
      northClear[k] = run + r / 2;
      run = pass[k] ? run + r : 0;
    }
  }
  const take = new Uint8Array(W * H), f0 = new Uint8Array(W * H), ug = new Uint8Array(W * H);
  let siteCells = 0, takeCells = 0;
  for (let j = 0; j < Hs; j++) {
    const y = y0 + (j + 0.5) * r;
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!inSite[k]) continue;
      siteCells++;
      const x = x0 + (i + 0.5) * r;
      let t = false, ok = true, okUg = true;
      for (const e of edges) {
        const d = segDist(x, y, e.a, e.b);
        const c = edgeCfg[e.i];
        if (c.retreat > 0 && d < c.retreat) t = true;
        if (d < c.setback) ok = false;
        if (d < c.retreat + 0.5) okUg = false;
      }
      if (t) { take[k] = 1; takeCells++; continue; }
      if (ok) f0[k] = 1;
      if (okUg) ug[k] = 1;
    }
  }
  const cellA = r * r;
  return { r, x0, y0, W, Hs, inSite, take, f0, ug, northClear, cellA, siteRasterArea: siteCells * cellA, takeArea: takeCells * cellA };
}

export const sunSetback = h => (h <= 10 ? 1.5 : h / 2);

function countWhere(g, pred) {
  let n = 0;
  for (let k = 0; k < g.W * g.Hs; k++) if (pred(k)) n++;
  return n * g.cellA;
}

// 주차장법 시행령 별표1: 소수점 이하 0.5 이상은 1대
export function legalParking(facilityArea, per = 134) {
  const x = facilityArea / per;
  return { exact: x, count: x - Math.floor(x) >= 0.5 ? Math.ceil(x) : Math.floor(x) };
}

// 서울특별시 건축조례 조경기준 (대지 200㎡ 미만 의무 없음)
function landscapeRule(siteArea, gfa) {
  if (siteArea < 200) return { ratio: 0, note: '대지 200㎡ 미만 — 조경 의무 없음' };
  const ratio = gfa >= 2000 ? 15 : gfa >= 1000 ? 10 : 5;
  return { ratio, note: `연면적 ${gfa >= 2000 ? '2,000㎡ 이상' : gfa >= 1000 ? '1,000~2,000㎡' : '1,000㎡ 미만'} — 대지면적의 ${ratio}% 이상` };
}

export function defaultOptions(parcel, edges) {
  const z = resolveZone(parcel).rule;
  const sun = z?.sun;
  const roads = edges.filter(e => e.kind === 'road');
  // 차량 진입: 12m 미만 도로 중 가장 긴 변 (없으면 가장 긴 도로변)
  const cand = roads.filter(e => (e.roadWidth ?? 6) < 12).sort((a, b) => b.len - a.len)[0] || roads.sort((a, b) => b.len - a.len)[0];
  return {
    siteAreaOverride: null,
    bcr: null, far: null, farBonus: 0,
    ugLevels: 0, ugHeight: 4.0, ugAreaOverride: null,
    h1: sun ? 3.6 : 4.0, hTyp: sun ? 3.2 : 3.3, hTop: sun ? 3.2 : 3.5, parapet: PARAPET_DEFAULT, parapetInSun: false,
    elevator: true, coreArea: 24,
    efficiency: 0.92,
    maxFloors: null, maxHeight: null, minTopFloor: 25,
    vehicleEdge: cand ? cand.i : null,
    edgeCfg: edges.map(e => ({ roadWidth: e.roadWidth ?? (e.kind === 'road' ? 4 : null), buildingLine: 0 })),
  };
}

// 변별 후퇴/이격 거리 확정
function edgeSettings(edges, opts) {
  return edges.map(e => {
    const c = opts.edgeCfg[e.i] || {};
    if (e.kind === 'road') {
      const w = Number(c.roadWidth) || 4;
      const retreat = w < 4 ? (4 - w) / 2 : 0; // 건축법 제46조: 4m 미만 도로는 중심선에서 2m 후퇴
      return { retreat, setback: retreat + (Number(c.buildingLine) || 0), roadWidth: w };
    }
    if (e.kind === 'open') return { retreat: 0, setback: 0.5 + (Number(c.buildingLine) || 0) };
    return { retreat: 0, setback: 0.5 + (Number(c.buildingLine) || 0) }; // 민법 제242조 0.5m
  });
}

function parkingLayout(N, edge, cfg, coreFrontLoss = 0) {
  // 반환: 방식, 수용가능 대수, 구획 목록(변 좌표계), 건물 내부(1층) 점유 면적
  if (!edge || N <= 0) return { mode: N > 0 ? 'none' : 'zero', stalls: [], capacity: 0, inside: 0, total: 0 };
  const direct = N <= 8 && cfg.roadWidth < 12; // 주차장법 시행규칙 제6조: 8대 이하 + 12m 미만 도로 → 도로를 차로로 이용
  const usable = Math.max(0, edge.len - 1.0 - coreFrontLoss);
  const front = cfg.setback; // 도로변 공지(후퇴+건축한계선) 깊이
  if (direct) {
    const nExt = Math.ceil(N * 0.3); // 확장형 30% 이상
    const stalls = [];
    let pos = 0.5;
    for (let s = 0; s < N; s++) {
      const ext = s < nExt;
      const w = ext ? 2.6 : 2.5, d = ext ? 5.2 : 5.0;
      stalls.push({ pos, w, d, ext, fits: pos + w <= usable + 0.5 });
      pos += w;
    }
    const capacity = Math.floor(usable / 2.5);
    const placed = stalls.filter(s => s.fits);
    const inside = placed.reduce((a, s) => a + s.w * Math.max(0, s.d - Math.max(0, front - cfg.retreat)), 0);
    const total = placed.reduce((a, s) => a + s.w * s.d, 0);
    return { mode: 'direct', stalls, placed: placed.length, capacity, inside, total, front };
  }
  // 대지 내 차로(6m) + 양측 직각주차 개략
  const inside = N * 20 + 36;
  return { mode: 'aisle', stalls: [], placed: N, capacity: N, inside, total: inside, front };
}

// ---------- 메인 계산 ----------
const gridCache = new Map();
export function computeScheme(parcel, opts, plan = 'A') {
  const zone = resolveZone(parcel);
  const rule = zone.rule || { key: '미확인', bcr: 60, far: 200, sun: false };
  const edges = classifyEdges(parcel);
  const cfg = edgeSettings(edges, opts);
  const gKey = parcel.pnu + JSON.stringify(cfg);
  if (!gridCache.has(gKey)) { if (gridCache.size > 20) gridCache.clear(); gridCache.set(gKey, analyzeGrid(parcel, edges, cfg)); }
  const g = gridCache.get(gKey);
  const notes = [];

  const ledger = parcel.ledgerArea || g.siteRasterArea;
  const takeArea = g.takeArea * (ledger / g.siteRasterArea);
  const siteArea = opts.siteAreaOverride ? Number(opts.siteAreaOverride) : +(ledger - takeArea).toFixed(2);
  const bcr = opts.bcr != null && opts.bcr !== '' ? Number(opts.bcr) : rule.bcr;
  const farBase = opts.far != null && opts.far !== '' ? Number(opts.far) : rule.far;
  const far = farBase + (Number(opts.farBonus) || 0);
  const bcap = (siteArea * bcr) / 100;
  const farTarget = (siteArea * far) / 100;
  const eff = Number(opts.efficiency) || 0.92;
  const scale = siteArea / (g.siteRasterArea - g.takeArea || 1); // 래스터 면적 보정
  const sunOn = rule.sun;
  const core = opts.elevator ? Number(opts.coreArea) || 24 : Math.max(12, (Number(opts.coreArea) || 24) - 8);

  const rawAt = topH => countWhere(g, k => g.f0[k] && (!sunOn || g.northClear[k] >= sunSetback(topH))) * scale;

  // 지하
  const ugLevels = Number(opts.ugLevels) || 0;
  const ugArea = opts.ugAreaOverride ? Number(opts.ugAreaOverride) : +(countWhere(g, k => g.ug[k]) * scale * 0.95).toFixed(2);
  const ugFloors = [];
  for (let l = 1; l <= ugLevels; l++) ugFloors.push({ name: `지하${l}층`, level: -l, area: ugArea, height: l === 1 ? Number(opts.ugHeight) || 4 : 3.6, use: '근린생활시설' });
  const ugTotal = ugArea * ugLevels;

  // 차량 진입 변
  const vEdge = edges.find(e => e.i === opts.vehicleEdge && e.kind === 'road');
  const vCfg = vEdge ? cfg[vEdge.i] : null;

  // 층 쌓기
  const h1 = Number(opts.h1), hTyp = Number(opts.hTyp), hTop = Number(opts.hTop), par = Number(opts.parapet) || 0;
  const parSun = opts.parapetInSun ? par : 0; // 투시형 난간(1/2 이상 개방)은 높이 미산입 — 건축법 시행령 제119조
  const maxFloors = opts.maxFloors ? Number(opts.maxFloors) : rule.maxFloors || 30;
  const maxHeight = opts.maxHeight ? Number(opts.maxHeight) : Infinity;

  function stack(parkInside) {
    // 실용 최소 층면적: 입력값과 건축면적 상한의 15% 중 큰 값 (일조로 가늘어진 상층 조각 방지)
    const minA = Math.max(Number(opts.minTopFloor) || 25, 0.15 * Math.min(bcap, rawAt(h1) * eff));
    const floors = [];
    let acc = 0, z = 0, stopReason = null;
    // 1층 용적률 산정면적: A안은 실내 주차구획 제외, B안(필로티)은 로비·코어만
    const farOf = (n, a) => (n === 1 ? (plan === 'B' ? Math.min(a, core) : Math.max(0, a - parkInside)) : a);
    const capAt = (top, isTop) => Math.min(bcap, rawAt(top + (isTop ? parSun : 0)) * eff);
    for (let n = 1; ; n++) {
      const remain = farTarget - acc;
      if (remain <= 0.01) break;
      if (n > maxFloors) { stopReason = `최대 ${maxFloors}층 제한`; break; }
      const hN = n === 1 ? h1 : hTyp, hT = n === 1 ? h1 : hTop;
      let cap = capAt(z + hN, false);
      const leftover = remain - farOf(n, cap);
      // 이 층이 최상층인가: 목표 도달 / 남는 면적이 한 층이 안 됨 / 층수·높이 한도
      let isTop = n === maxFloors || leftover < minA || z + hN + hTop + par > maxHeight;
      const h = isTop ? hT : hN;
      if (isTop) cap = capAt(z + h, true);
      if (z + h + par > maxHeight) { stopReason = `최고높이 ${maxHeight}m 제한`; break; }
      let area = cap;
      if (n > 1 && isTop) area = Math.min(cap, remain);
      if (n === 1 && plan !== 'B' && farOf(1, cap) > remain) area = remain + parkInside; // 목표가 1층보다 작은 소규모
      if (n > 1 && area < minA) { stopReason = sunOn ? '정북일조 사선으로 상층 바닥면적 부족' : '상층 바닥면적 부족'; break; }
      const farA = farOf(n, area);
      floors.push({ n, name: `${n}층`, area: +area.toFixed(2), farArea: +farA.toFixed(2), height: h, bottom: z, top: z + h, sunSetback: sunOn ? sunSetback(z + h + (isTop ? parSun : 0)) : null });
      acc += farA; z += h;
      if (isTop) {
        const short = farTarget - acc;
        if (short > 1) stopReason = n === maxFloors ? `최대 ${maxFloors}층 제한`
          : z + hTop + par > maxHeight ? `최고높이 ${maxHeight}m 제한`
          : short < minA ? `잔여 ${short.toFixed(1)}㎡는 최소 층면적(${minA}㎡) 미만이라 제외`
          : sunOn ? '정북일조 사선으로 상층 바닥면적 부족' : '상층 바닥면적 부족';
        break;
      }
    }
    return { floors, acc, stopReason };
  }

  // 주차: 시설면적 = 지상(주차장 제외) + 지하 → 용적률 산정면적과 동일하므로 1회 계산
  let res = stack(0);
  let facility = res.acc + ugTotal;
  let park = legalParking(facility);
  let layout = parkingLayout(park.count, vEdge, vCfg || {}, 0);
  let parkInside = plan === 'B' ? 0 : layout.inside;
  if (plan !== 'B' && parkInside > 0) {
    res = stack(parkInside);
    facility = res.acc + ugTotal;
    park = legalParking(facility);
    layout = parkingLayout(park.count, vEdge, vCfg || {}, 0);
    parkInside = layout.inside;
    res = stack(parkInside);
  }
  const floors = res.floors;
  const f1 = floors[0];
  let ground = null;
  if (f1) {
    const parkingIn = plan === 'B' ? Math.max(0, f1.area - core) : Math.min(parkInside, f1.area);
    const retailNet = plan === 'B' ? 0 : Math.max(0, f1.area - parkingIn - core);
    ground = {
      footprint: f1.area, parkingIn: +parkingIn.toFixed(2), core: plan === 'B' ? Math.min(core, f1.area) : core,
      retailNet: +retailNet.toFixed(2), retailGross: +(f1.area - parkingIn).toFixed(2),
      ratio: f1.area ? retailNet / f1.area : 0,
      pilotiCapacity: plan === 'B' && vEdge ? Math.floor((vEdge.len - 1) / 2.5) : null,
    };
    if (plan === 'B') f1.farArea = +Math.min(f1.area, core).toFixed(2);
  }

  // 층별 표
  const rows = [];
  for (const u of [...ugFloors].reverse()) rows.push({ ...u, excl: Math.max(0, u.area - core), common: Math.min(core, u.area), sub: true });
  floors.forEach((f, idx) => {
    if (idx === 0 && ground) {
      if (ground.parkingIn > 0.01) rows.push({ name: '1층', use: plan === 'B' ? '주차장(필로티)' : '주차장', area: ground.parkingIn, excl: 0, common: ground.parkingIn, height: f.height, parking: true });
      rows.push({ name: '1층', use: plan === 'B' ? '로비·코어' : '근린생활시설', area: +(f.area - ground.parkingIn).toFixed(2), excl: Math.max(0, f.area - ground.parkingIn - core), common: Math.min(core, f.area - ground.parkingIn), height: f.height });
    } else rows.push({ name: f.name, use: '근린생활시설', area: f.area, excl: Math.max(0, f.area - core), common: Math.min(core, f.area), height: f.height, sunSetback: f.sunSetback });
  });

  const aboveTotal = floors.reduce((s, f) => s + f.area, 0);
  const farArea = floors.reduce((s, f) => s + f.farArea, 0);
  const footprint = floors.reduce((m, f) => Math.max(m, f.area), 0);
  const gfa = aboveTotal + ugTotal;
  const height = floors.length ? floors[floors.length - 1].top + par : 0;
  const ls = landscapeRule(siteArea, gfa);
  const excavation = ugLevels ? ugFloors.reduce((s, f) => s + f.height, 0) + 1.0 : 0;

  // ---------- 검토의견 ----------
  const lawFar = rule.far, lawBcr = rule.bcr;
  notes.push(`${rule.key} — 서울시 조례 건폐율 ${lawBcr}% / 용적률 ${lawFar}% 이하${opts.far || opts.bcr ? ` (사용자 입력 건폐율 ${bcr}% / 용적률 ${farBase}% 적용)` : ''}${opts.farBonus ? `, 인센티브 +${opts.farBonus}% 가산` : ''}`);
  if (zone.districtPlan) notes.push('⚠ 지구단위계획구역 — 결정도의 허용용적률·건축한계선·권장/불허용도를 확인해 입력값을 보정해야 합니다 (조례 상한이 그대로 적용되지 않을 수 있음)');
  if (zone.multiple) notes.push('⚠ 2개 이상 용도지역에 걸친 필지 — 가중평균 적용 여부 검토 필요');
  if (parcel.multiPolygon) notes.push('⚠ 필지가 여러 조각으로 구성 — 가장 큰 조각 기준으로 계산');
  if (takeArea > 0.05) notes.push(`4m 미만 도로 접도 — 건축선 후퇴로 대지면적 약 ${takeArea.toFixed(2)}㎡ 공제 (대장 ${ledger}㎡ → ${siteArea}㎡)`);
  if (sunOn) {
    const stepped = floors.filter((f, i) => i > 0 && f.area < floors[0].area - 1);
    notes.push(`정북일조 사선 적용 (높이 10m 이하 1.5m, 초과 부분 높이의 1/2 이격)${stepped.length ? ` — ${stepped.map(f => f.name).join('·')} 후퇴` : ''}`);
  } else notes.push('정북일조 사선 해당 없음 (전용·일반주거지역 아님)');
  if (res.acc < farTarget - 1) notes.push(`목표 용적률 ${far}% 중 ${((res.acc / siteArea) * 100).toFixed(1)}% 확보 — ${res.stopReason || '면적 제약'}`);
  const fl = floors.length;
  if (fl >= 6) notes.push(`지상 ${fl}층 — 6층 이상은 스프링클러 전층 설치 대상 (공사비 증가). 5층 이하로 제한하려면 최대층수 5 입력`);
  if (plan === 'A') {
    if (!vEdge) notes.push('⚠ 차량 진입 가능한 도로변이 지정되지 않음');
    else if (layout.mode === 'direct') {
      notes.push(`주차 ${park.count}대 (법정 ${park.exact.toFixed(2)}대, 근생 시설면적 134㎡당 1대) — 8대 이하·12m 미만 도로로 도로에서 직접 진입하는 직각주차`);
      if (layout.placed < park.count) notes.push(`⚠ 진입 도로변 길이(${vEdge.len.toFixed(1)}m)로 ${layout.placed}대만 배치 가능 — 부족분 ${park.count - layout.placed}대는 다른 도로변·기계식·주차장 확보 검토`);
    } else if (layout.mode === 'aisle') {
      notes.push(`주차 ${park.count}대 — 9대 이상 또는 12m 이상 도로라 대지 내 6m 차로 필요 (1층 점유 개략 ${layout.inside.toFixed(0)}㎡)`);
      if (f1 && layout.inside >= f1.area - core) notes.push(`⚠ 1층만으로 법정 주차 ${park.count}대 확보 불가 — 기계식 주차 또는 지하주차장 검토 필요 (이 경우 1층 근생 면적이 달라짐)`);
    }
    if (/상업지역/.test(rule.key)) notes.push('상업지역은 주차장 설치 제한(주차상한제) 지역일 수 있음 — 해당 여부 확인 시 법정대수 완화 가능');
    if (ground) notes.push(`1층 근생 전용 약 ${ground.retailNet.toFixed(1)}㎡ (${(ground.retailNet * PY).toFixed(1)}평) — 1층 바닥 ${ground.footprint.toFixed(1)}㎡ 중 주차 ${ground.parkingIn.toFixed(1)}㎡·코어 ${core}㎡ 제외`);
  } else if (ground) {
    notes.push(`1층 전체 필로티 주차 — 진입 도로변 기준 최대 약 ${ground.pilotiCapacity ?? '-'}대 직각주차 가능 (법정 ${park.count}대)`);
  }
  if (opts.elevator) notes.push('승강기 1대 (장애인 겸용) 기본 반영');
  if (ugLevels >= 2 || excavation >= 10) notes.push(`굴착깊이 약 ${excavation.toFixed(1)}m — 굴토심의 대상 (지반조사·현황조사 필수)`);
  if (ugLevels) notes.push('지하층 근생 — 피난계단·배연·방수 및 임대성 검토 필요');
  if (zone.others.length) notes.push(`기타 지역·지구: ${zone.others.join(', ')}`);
  notes.push('가각전제, 가로구역별 최고높이, 소방차 진입, 장애인 편의시설은 반영하지 않은 개략 검토입니다');

  return {
    plan, opts, parcel, zone, rule, edges, cfg, grid: g,
    siteArea, ledger, takeArea, bcr, far, farBase, bcap, farTarget,
    floors, ugFloors, rows, ground, park, layout, vEdge,
    aboveTotal, ugTotal, gfa, farArea, footprint,
    bcrActual: (footprint / siteArea) * 100, farActual: (farArea / siteArea) * 100,
    height, landscape: { ...ls, area: (siteArea * ls.ratio) / 100 }, excavation, core, sunOn, notes, stopReason: res.stopReason,
  };
}
