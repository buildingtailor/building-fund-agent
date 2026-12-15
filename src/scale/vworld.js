// 브이월드(국토부 공간정보 오픈플랫폼) 조회.
// 브이월드는 해외·클라우드 서버 IP(Vercel 등)를 차단하므로 사용자 브라우저(한국 IP)에서 JSONP로 직접 호출한다.
// 인증키는 등록한 서비스 URL(도메인)에서만 동작하는 웹용 키다. Node(테스트·스크립트)에서는 fetch를 쓴다.

const TIMEOUT = 15000;
let seq = 0;

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `__vw${Date.now().toString(36)}${seq++}`;
    url.searchParams.set('callback', cb);
    const s = document.createElement('script');
    const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    const t = setTimeout(() => { done(); reject(new Error('브이월드 응답 시간 초과')); }, TIMEOUT);
    window[cb] = data => { done(); resolve(data); };
    const fail = () => { done(); reject(new Error('브이월드가 인증키를 거부했습니다 — 브이월드 인증키의 서비스 URL에 이 사이트 주소가 등록돼 있는지 확인하세요')); };
    s.onerror = fail;
    // 키·Referer 오류 응답은 콜백으로 감싸지 않은 JSON이라 콜백이 불리지 않는다
    s.onload = () => setTimeout(() => { if (window[cb]) fail(); }, 0);
    s.src = url.toString();
    document.head.appendChild(s);
  });
}

async function vw(base, params, KEY, DOMAIN) {
  const u = new URL(base, typeof location !== 'undefined' ? location.href : undefined);
  for (const [k, v] of Object.entries({ key: KEY, domain: DOMAIN, format: 'json', ...params })) u.searchParams.set(k, v);
  let data;
  if (typeof document !== 'undefined') data = await jsonp(u);
  else {
    const res = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`브이월드 응답 오류 ${res.status}`);
    data = await res.json();
  }
  const err = data?.response?.status === 'ERROR' && data.response.error;
  if (err && err.code !== 'NOT_FOUND') {
    const hint = /KEY|DOMAIN/i.test(err.code) ? ' — 브이월드 인증키의 서비스 URL에 이 사이트 주소가 등록돼 있는지 확인하세요' : '';
    throw Object.assign(new Error(`브이월드 오류 ${err.code}${hint}`), { status: 502 });
  }
  return data;
}

function jimokOf(jibun = '') {
  const m = jibun.replace(/\s+/g, '').match(/[가-힣]+$/);
  return m ? m[0] : '';
}

function outerRing(geom) {
  if (!geom) return null;
  if (geom.type === 'Polygon') return geom.coordinates[0];
  if (geom.type === 'MultiPolygon') {
    // 가장 큰 폴리곤의 외곽선
    let best = null, bestA = -1;
    for (const poly of geom.coordinates) {
      const a = Math.abs(ringArea(poly[0]));
      if (a > bestA) { bestA = a; best = poly[0]; }
    }
    return best;
  }
  return null;
}
function ringArea(r) {
  let s = 0;
  for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return s / 2;
}

// host: 개발 서버에서는 '/vworld'(vite 프록시)를 넘긴다. ned API는 Referer가 등록 URL과 정확히 같아야 해서 localhost:포트에서는 거부된다.
export async function lookupParcel(query, { key, domain = typeof location !== 'undefined' ? location.origin : 'http://localhost', host = 'https://api.vworld.kr' } = {}) {
  const KEY = key, DOMAIN = domain;
  if (!KEY) throw Object.assign(new Error('브이월드 인증키(VWORLD_API_KEY)가 설정되지 않았습니다.'), { status: 500 });
  let q = query.trim().replace(/\s+/g, ' ');
  if (!/^서울/.test(q)) q = '서울특별시 ' + q;

  const geo = await vw(host + '/req/address', {
    service: 'address', request: 'getcoord', type: 'parcel', refine: 'true', simple: 'false', crs: 'EPSG:5186', address: q,
  }, KEY, DOMAIN);
  const r = geo.response;
  if (r.status !== 'OK') throw Object.assign(new Error(`지번을 찾을 수 없습니다: ${q}`), { status: 404 });
  const pnu = r.refined.structure.level4LC;
  if (!pnu?.startsWith('11')) throw Object.assign(new Error(`서울시 필지만 지원합니다 (${r.refined.text})`), { status: 400 });

  const [lu, lc, cad] = await Promise.all([
    vw(host + '/ned/data/getLandUseAttr', { pnu, numOfRows: 200 }, KEY, DOMAIN),
    vw(host + '/ned/data/getLandCharacteristics', { pnu, numOfRows: 100 }, KEY, DOMAIN),
    vw(host + '/req/data', {
      service: 'data', request: 'GetFeature', data: 'LP_PA_CBND_BUBUN', attrFilter: `pnu:=:${pnu}`, geometry: 'true', crs: 'EPSG:5186',
    }, KEY, DOMAIN),
  ]);

  const feat = cad.response?.result?.featureCollection?.features?.[0];
  if (!feat) throw Object.assign(new Error('지적도 경계를 가져오지 못했습니다.'), { status: 502 });
  const ring = outerRing(feat.geometry);
  const multi = feat.geometry.type === 'MultiPolygon' && feat.geometry.coordinates.length > 1;
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const M = 30; // 주변 필지 조회 범위(m)
  const nb = await vw(host + '/req/data', {
    service: 'data', request: 'GetFeature', data: 'LP_PA_CBND_BUBUN', geometry: 'true', crs: 'EPSG:5186', size: 1000,
    geomFilter: `BOX(${bbox[0] - M},${bbox[1] - M},${bbox[2] + M},${bbox[3] + M})`,
  }, KEY, DOMAIN);

  const ox = bbox[0], oy = bbox[1];
  const local = rr => rr.slice(0, -1).map(([x, y]) => [+(x - ox).toFixed(3), +(y - oy).toFixed(3)]);

  const zones = [];
  const seen = new Set();
  for (const f of lu.landUses?.field || []) {
    if (f.cnflcAt === '1' && !seen.has(f.prposAreaDstrcCodeNm)) {
      seen.add(f.prposAreaDstrcCodeNm);
      zones.push({ name: f.prposAreaDstrcCodeNm, code: f.prposAreaDstrcCode });
    }
  }
  const chars = (lc.landCharacteristicss?.field || []).sort((a, b) => b.stdrYear - a.stdrYear)[0] || {};

  const neighbors = (nb.response?.result?.featureCollection?.features || [])
    .filter(f => f.properties.pnu !== pnu)
    .map(f => {
      const rr = outerRing(f.geometry);
      return rr && { pnu: f.properties.pnu, jibun: (f.properties.jibun || '').replace(/\s+/g, ''), jimok: jimokOf(f.properties.jibun), poly: local(rr) };
    })
    .filter(Boolean);

  return {
    pnu,
    address: r.refined.text,
    jibun: r.refined.structure.level5,
    dong: r.refined.structure.level4L,
    gu: r.refined.structure.level2,
    ledgerArea: Number(chars.lndpclAr) || null,
    landChar: {
      year: chars.stdrYear, jimok: chars.lndcgrCodeNm, roadSide: chars.roadSideCodeNm, shape: chars.tpgrphFrmCodeNm,
      slope: chars.tpgrphHgCodeNm, price: Number(chars.pblntfPclnd) || null, zone1: chars.prposArea1Nm, zone2: chars.prposArea2Nm,
    },
    zones,
    multiPolygon: multi,
    origin: [ox, oy],
    fetchExtent: [-M, -M, bbox[2] - ox + M, bbox[3] - oy + M],
    site: local(ring),
    neighbors,
  };
}

