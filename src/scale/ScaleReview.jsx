import { useState, useEffect, useMemo, useDeferredValue } from "react";
import { classifyEdges, defaultOptions, computeScheme, resolveZone, PY } from "./engine.js";
import { overviewSheet, drawingSheet, compareSheet, projectTitle } from "./render.js";
import css from "./scale.css?raw";

const fmt = (n, d = 2) => (n == null || isNaN(n) ? "-" : Number(n).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const EXAMPLES = ["마포구 서교동 392-14", "강남구 역삼동 669-14"];
const parcelCache = new Map(); // 탭 전환 시 재조회 방지

function NumIn({ value, onChange, placeholder, step = 0.1, min }) {
  return (
    <input type="number" step={step} min={min} value={value ?? ""} placeholder={placeholder}
      onChange={e => onChange(e.target.value === "" ? null : Number(e.target.value))} />
  );
}

// 신축 규모검토 탭
// saved: 매물에 저장된 {q, pnu, opts, plan} / onSave: 변경 시 저장 / onApplySchedule·onApplyRent: 자금스케줄·임대료 표로 반영
export default function ScaleReview({ saved, onSave, onApplySchedule, onApplyRent }) {
  const [q, setQ] = useState(saved?.q || "");
  const [parcel, setParcel] = useState(null);
  const [opts, setOpts] = useState(null);
  const [plan, setPlan] = useState(saved?.plan || "A");
  const [status, setStatus] = useState({ msg: "", err: false });
  const [loading, setLoading] = useState(false);

  const lookup = async (query, keepOpts) => {
    if (!query.trim()) return;
    setLoading(true);
    setStatus({ msg: "브이월드 조회 중…", err: false });
    try {
      let data = parcelCache.get(query.trim());
      if (!data) {
        const res = await fetch("/api/parcel?q=" + encodeURIComponent(query.trim()));
        data = await res.json().catch(() => ({ error: "서버 응답을 읽지 못했습니다 (API 함수 배포·환경변수 확인)" }));
        if (!res.ok) throw new Error(data.error || "조회 실패");
        parcelCache.set(query.trim(), data);
      }
      const edges = classifyEdges(data);
      const base = defaultOptions(data, edges);
      setParcel(data);
      setOpts(keepOpts && keepOpts.edgeCfg?.length === edges.length ? { ...base, ...keepOpts } : base);
      setStatus({ msg: `${data.address} 조회 완료`, err: false });
    } catch (e) {
      setStatus({ msg: e.message, err: true });
    }
    setLoading(false);
  };

  // 저장된 매물을 열면 같은 지번을 다시 조회하고 옵션을 복원
  useEffect(() => {
    if (saved?.q) lookup(saved.q, saved.opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (parcel && opts) onSave({ q, pnu: parcel.pnu, opts, plan });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parcel, opts, plan]);

  const edges = useMemo(() => (parcel ? classifyEdges(parcel) : []), [parcel]);
  const zone = useMemo(() => (parcel ? resolveZone(parcel) : null), [parcel]);
  const dOpts = useDeferredValue(opts);
  const result = useMemo(() => {
    if (!parcel || !dOpts) return null;
    return { A: computeScheme(parcel, dOpts, "A"), B: computeScheme(parcel, dOpts, "B") };
  }, [parcel, dOpts]);

  const set = (k, v) => setOpts(o => ({ ...o, [k]: v }));
  const setEdge = (i, k, v) => setOpts(o => ({ ...o, edgeCfg: o.edgeCfg.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const cur = result ? (plan === "B" ? result.B : result.A) : null;

  const sheetsHtml = !result ? "" : plan === "C" ? compareSheet(result.A, result.B) : overviewSheet(cur) + drawingSheet(cur);

  const printReport = () => {
    const all = overviewSheet(result.A) + drawingSheet(result.A) + overviewSheet(result.B) + drawingSheet(result.B) + compareSheet(result.A, result.B);
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${projectTitle(parcel)} 규모검토</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>body{margin:0;background:#f1f5f9;font-family:Pretendard,'Noto Sans KR',sans-serif}.sr{max-width:1400px;margin:0 auto;padding:16px}${css}
@media print{body{background:#fff}.noprint{display:none!important}.sr{padding:0;max-width:none}}</style></head><body>
<button class="noprint" onclick="window.print()" style="position:fixed;bottom:14px;right:14px;padding:8px 16px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;z-index:9">🖨️ 인쇄 / PDF 저장</button>
<div class="sr">${all}</div></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const w = window.open(url, "_blank");
    if (!w) {
      const a = document.createElement("a");
      a.href = url; a.download = `${projectTitle(parcel)}_규모검토.html`; a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const applySchedule = () => {
    const r = cur;
    onApplySchedule({
      연면적: +(r.gfa * PY).toFixed(1),
      대지면적: +(r.siteArea * PY).toFixed(2),
      토지면적: +(r.siteArea * PY).toFixed(2),
      토지면적단위: "평",
      _name: `${parcel.dong} ${parcel.jibun}`,
      _plan: plan === "B" ? "B안" : "A안",
    });
  };
  const applyRent = () => {
    const rows = cur.rows.filter(x => !x.parking).map(x => ({
      name: x.name.startsWith("지하") ? x.name : `지상${x.name}`,
      면적: +(x.excl * PY).toFixed(1), 월세: 0, 관리비: 0, 보증금: 0, 개선NI: 0,
    }));
    onApplyRent(rows, plan === "B" ? "B안" : "A안");
  };

  return (
    <div className="sr" style={{ flex: 1, overflow: "auto", padding: 14 }}>
      <style>{css}</style>
      <div className="sr-wrap">
        {/* ---------- 입력 ---------- */}
        <div className="sr-panel">
          <div className="sr-card">
            <h4>대상 필지 <small>서울시 지번</small></h4>
            <form className="sr-search" onSubmit={e => { e.preventDefault(); lookup(q); }}>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="예) 마포구 서교동 392-14" />
              <button className="sr-btn" disabled={loading}>{loading ? "조회중" : "조회"}</button>
            </form>
            <div className="sr-chips">{EXAMPLES.map(x => <button key={x} type="button" onClick={() => { setQ(x); lookup(x); }}>{x}</button>)}</div>
            <div className={`sr-status${status.err ? " err" : ""}`}>{status.msg}</div>
            {parcel && zone && (
              <dl className="sr-info">
                <dt>주소</dt><dd>{parcel.address}</dd>
                <dt>지목·면적</dt><dd>{parcel.landChar.jimok || "-"} · 대장 {parcel.ledgerArea ?? "-"}㎡ ({fmt((parcel.ledgerArea || 0) * PY)}평)</dd>
                <dt>용도지역</dt><dd><b>{zone.rule?.key || "확인 필요"}</b>{zone.districtPlan && <span className="tag">지구단위계획구역</span>}{zone.multiple && <span className="tag">복수 용도지역</span>}</dd>
                <dt>조례 상한</dt><dd>건폐율 {zone.rule?.bcr ?? "-"}% · 용적률 {zone.rule?.far ?? "-"}%{zone.rule?.sun ? " · 정북일조" : ""}</dd>
                <dt>도로·형상</dt><dd>{parcel.landChar.roadSide || "-"} · {parcel.landChar.shape || "-"}</dd>
                <dt>공시지가</dt><dd>{parcel.landChar.price ? `${fmt(parcel.landChar.price, 0)}원/㎡ (${parcel.landChar.year}년)` : "-"}</dd>
                {zone.others.length > 0 && <><dt>기타</dt><dd className="muted">{zone.others.join(", ")}</dd></>}
              </dl>
            )}
          </div>

          {opts && <>
            <div className="sr-card">
              <h4>지하층</h4>
              <div className="sr-seg">
                {[0, 1, 2, 3].map(n => <button key={n} type="button" className={opts.ugLevels === n ? "on" : ""} onClick={() => set("ugLevels", n)}>{n ? `지하 ${n}층` : "없음"}</button>)}
              </div>
            </div>

            <div className="sr-card">
              <h4>건폐율 · 용적률 <small>비우면 조례 상한</small></h4>
              <div className="sr-grid">
                <label>건폐율 %<NumIn value={opts.bcr} onChange={v => set("bcr", v)} placeholder={String(zone?.rule?.bcr ?? "")} /></label>
                <label>용적률 %<NumIn value={opts.far} onChange={v => set("far", v)} step={1} placeholder={String(zone?.rule?.far ?? "")} /></label>
                <label>인센티브 +%<NumIn value={opts.farBonus || null} onChange={v => set("farBonus", v || 0)} step={1} placeholder="0" /></label>
                <label>최대 층수<NumIn value={opts.maxFloors} onChange={v => set("maxFloors", v)} step={1} min={1} placeholder="제한없음" /></label>
                <label>최고 높이 m<NumIn value={opts.maxHeight} onChange={v => set("maxHeight", v)} placeholder="제한없음" /></label>
                <label className="sr-check" style={{ alignSelf: "end", paddingBottom: 5 }}><input type="checkbox" checked={opts.elevator} onChange={e => set("elevator", e.target.checked)} />승강기</label>
              </div>
              {zone?.districtPlan && <p className="sr-hint warn">⚠ 지구단위계획구역입니다. 결정도의 허용용적률을 용적률 칸에, 인센티브는 인센티브 칸에 입력하세요.</p>}
            </div>

            <div className="sr-card">
              <h4>접도 조건 <small>도로폭 · 건축한계선 · 차량진입</small></h4>
              <table className="sr-edges">
                <thead><tr><th>방향</th><th>접한 필지</th><th>도로폭</th><th>한계선</th><th>진입</th></tr></thead>
                <tbody>
                  {edges.map(e => {
                    const c = opts.edgeCfg[e.i] || {};
                    const road = e.kind === "road";
                    return (
                      <tr key={e.i}>
                        <td>{e.facing}</td>
                        <td className={road ? "road" : "lot"}>{road ? "도로" : e.kind === "open" ? "공지" : "인접대지"}<br /><span className="muted">{e.label} · {e.len.toFixed(1)}m</span></td>
                        <td style={{ width: 58 }}>{road && <NumIn value={c.roadWidth} onChange={v => setEdge(e.i, "roadWidth", v)} step={0.5} min={1} />}</td>
                        <td style={{ width: 52 }}><NumIn value={c.buildingLine || null} onChange={v => setEdge(e.i, "buildingLine", v || 0)} step={0.5} min={0} placeholder="0" /></td>
                        <td>{road && <input type="radio" name="sr-veh" checked={opts.vehicleEdge === e.i} onChange={() => set("vehicleEdge", e.i)} />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="sr-hint">도로폭은 지적도로 추정한 값입니다. 4m 미만은 건축선 후퇴(대지면적 공제)를 자동 반영합니다.</p>
            </div>

            <details className="sr-card">
              <summary>상세 설정</summary>
              <div className="sr-grid">
                <label>1층 층고<NumIn value={opts.h1} onChange={v => set("h1", v)} /></label>
                <label>기준층 층고<NumIn value={opts.hTyp} onChange={v => set("hTyp", v)} /></label>
                <label>최상층 층고<NumIn value={opts.hTop} onChange={v => set("hTop", v)} /></label>
                <label>지하1층 층고<NumIn value={opts.ugHeight} onChange={v => set("ugHeight", v)} /></label>
                <label>파라펫 m<NumIn value={opts.parapet} onChange={v => set("parapet", v)} /></label>
                <label>코어 ㎡/층<NumIn value={opts.coreArea} onChange={v => set("coreArea", v)} step={1} /></label>
                <label>평면 효율<NumIn value={opts.efficiency} onChange={v => set("efficiency", v)} step={0.01} /></label>
                <label>최소층면적㎡<NumIn value={opts.minTopFloor} onChange={v => set("minTopFloor", v)} step={1} /></label>
                <label>대지면적㎡<NumIn value={opts.siteAreaOverride} onChange={v => set("siteAreaOverride", v)} step={0.01} placeholder="자동" /></label>
              </div>
              <label className="sr-check" style={{ marginTop: 8 }}><input type="checkbox" checked={opts.parapetInSun} onChange={e => set("parapetInSun", e.target.checked)} />파라펫을 일조 높이에 포함 (막힌 난간벽)</label>
              <p className="sr-hint">주거지역은 3개 층이 높이 10m 안에 들도록 층고 기본값을 낮춰 두었습니다(정북일조 1.5m 구간).</p>
            </details>

          </>}
        </div>

        {/* ---------- 결과 ---------- */}
        <div style={{ minWidth: 0 }}>
          {!result ? (
            <div className="sr-empty">
              <b>서울시 지번을 조회하면</b> 용도지역·필지 형상·접도 조건을 반영해<br />
              최대 용적률 기준 <b>예상 건축개요</b>를 건축사 규모검토 양식으로 보여드립니다.<br /><br />
              설계개요 · 층별면적표 · 검토의견 → 배치도 · 단면도 · 1층 면적 분석 → A안/B안 비교
            </div>
          ) : (
            <>
              <div className="sr-toolbar">
                <div className="sr-tabs">
                  {[["A", "A안 · 1층 근생+주차"], ["B", "B안 · 전체 필로티"], ["C", "A·B 비교"]].map(([k, l]) => (
                    <button key={k} type="button" className={plan === k ? "on" : ""} onClick={() => setPlan(k)}>{l}</button>
                  ))}
                </div>
                <span className="sp" />
                <button type="button" className="sr-btn green" onClick={applySchedule} disabled={plan === "C"}
                  title={`${plan === "B" ? "B안" : "A안"} 연면적 ${fmt(cur.gfa * PY, 1)}평 → ⑥ 공사비용 연면적, 대지면적 ${fmt(cur.siteArea * PY)}평 → 재매각 대지면적·공시지가 토지면적`}>
                  📊 자금스케줄에 반영</button>
                <button type="button" className="sr-btn ghost" onClick={applyRent} disabled={plan === "C"} title="층별 전용면적(평)을 임대료개선 표에 채웁니다 (기존 표 덮어씀)">🏢 층별 면적 → 임대료 표</button>
                <button type="button" className="sr-btn ghost" onClick={printReport}>📄 보고서 (인쇄/PDF)</button>
              </div>
              {plan !== "C" && <p className="sr-hint" style={{ margin: "-4px 0 8px" }}>📊 자금스케줄에 반영: {plan === "B" ? "B안" : "A안"} 연면적 <b>{fmt(cur.gfa * PY, 1)}평</b> → ⑥ 공사비용 연면적 · 대지면적 <b>{fmt(cur.siteArea * PY)}평</b> → 재매각 대지면적·공시지가 토지면적</p>}
              {plan !== "C" && (
                <div className="sr-kpis">
                  <Kpi k="대지면적" v={`${fmt(cur.siteArea * PY)}평`} s={`${fmt(cur.siteArea)}㎡`} />
                  <Kpi k="규모" v={`${cur.ugFloors.length ? `B${cur.ugFloors.length}/` : ""}${cur.floors.length}F`} s={`높이 ${fmt(cur.height, 1)}m`} />
                  <Kpi k="연면적" v={`${fmt(cur.gfa * PY, 1)}평`} s={`${fmt(cur.gfa)}㎡`} accent />
                  <Kpi k="용적률" v={`${fmt(cur.farActual)}%`} s={`목표 ${cur.far}%`} />
                  <Kpi k="1층 근생 전용" v={cur.ground ? `${fmt(cur.ground.retailNet * PY, 1)}평` : "-"} s={cur.ground ? `${fmt(cur.ground.retailNet)}㎡ · 1층의 ${Math.round(cur.ground.ratio * 100)}%` : ""} accent />
                  <Kpi k="주차" v={`${cur.park.count}대`} s={`법정 ${fmt(cur.park.exact)}대`} />
                </div>
              )}
              <div dangerouslySetInnerHTML={{ __html: sheetsHtml }} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Kpi({ k, v, s, accent }) {
  return <div className={`sr-kpi${accent ? " accent" : ""}`}><div className="k">{k}</div><div className="v">{v}</div><div className="s">{s}</div></div>;
}
