// 브이월드(국토부 공간정보 오픈플랫폼) 조회 — 서버 전용 (API 키가 브라우저로 나가지 않게)
// api/parcel.mjs(Vercel 함수)와 vite 개발 서버 미들웨어가 함께 쓴다. 밑줄 파일은 Vercel 라우트가 아니다.
async function vw(base, params, KEY, DOMAIN) {
  const u = new URL(base);
  for (const [k, v] of Object.entries({ key: KEY, domain: DOMAIN, format: 'json', ...params })) u.searchParams.set(k, v);
  const headers = { Referer: DOMAIN, 'User-Agent': 'Mozilla/5.0 (building-fund-agent)' };
  let res = await fetch(u, { headers, signal: AbortSignal.timeout(15000) }).catch(e => ({ ok: false, status: 0, err: e }));
  if (!res.ok) {
    // https가 막히면 http로 한 번 더
    const h = new URL(u); h.protocol = 'http:';
    const r2 = await fetch(h, { headers, signal: AbortSignal.timeout(15000) }).catch(e => ({ ok: false, status: 0, err: e }));
    if (r2.ok) res = r2;
    else {
      const body = res.text ? (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120) : String(res.err?.cause?.code || res.err?.message || '');
      throw new Error(`브이월드 응답 오류 ${res.status}/${r2.status} (${u.pathname}) ${body}`);
    }
  }
  return res.json();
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

export async function lookupParcel(query, { key, domain = 'http://localhost' } = {}) {
  const KEY = key, DOMAIN = domain;
  if (!KEY) throw Object.assign(new Error('VWORLD_API_KEY가 .env에 없습니다.'), { status: 500 });
  let q = query.trim().replace(/\s+/g, ' ');
  if (!/^서울/.test(q)) q = '서울특별시 ' + q;

  const geo = await vw('https://api.vworld.kr/req/address', {
    service: 'address', request: 'getcoord', type: 'parcel', refine: 'true', simple: 'false', crs: 'EPSG:5186', address: q,
  }, KEY, DOMAIN);
  const r = geo.response;
  if (r.status !== 'OK') throw Object.assign(new Error(`지번을 찾을 수 없습니다: ${q}`), { status: 404 });
  const pnu = r.refined.structure.level4LC;
  if (!pnu?.startsWith('11')) throw Object.assign(new Error(`서울시 필지만 지원합니다 (${r.refined.text})`), { status: 400 });

  const [lu, lc, cad] = await Promise.all([
    vw('https://api.vworld.kr/ned/data/getLandUseAttr', { pnu, numOfRows: 200 }, KEY, DOMAIN),
    vw('https://api.vworld.kr/ned/data/getLandCharacteristics', { pnu, numOfRows: 100 }, KEY, DOMAIN),
    vw('https://api.vworld.kr/req/data', {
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
  const nb = await vw('https://api.vworld.kr/req/data', {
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

