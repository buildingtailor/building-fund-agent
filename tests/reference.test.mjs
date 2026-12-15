// 건축사 규모검토 레퍼런스와 비교하는 회귀 테스트 (오프라인 픽스처 사용)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classifyEdges, defaultOptions, computeScheme, legalParking, sunSetback } from '../src/scale/engine.js';

const load = n => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const run = (name, over = {}, plan = 'A') => {
  const p = load(name);
  const edges = classifyEdges(p);
  return computeScheme(p, { ...defaultOptions(p, edges), ...over }, plan);
};
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test('주차 대수: 0.5 이상 올림 (서교동 레퍼런스 603㎡ → 4.4995 → 4대)', () => {
  assert.equal(legalParking(655 - 52.04).count, 4);
  assert.equal(legalParking(976).count, 7);
  assert.equal(legalParking(134 * 4.5).count, 5);
});

test('정북일조 이격: 10m 이하 1.5m, 초과 h/2', () => {
  assert.equal(sunSetback(9.9), 1.5);
  assert.equal(sunSetback(10), 1.5);
  assert.equal(sunSetback(13.9), 6.95);
});

test('서교동 392-14: 접도 조건 (8m 도로, 3m 도로 → 0.5m 후퇴)', () => {
  const r = run('seogyo-392-14', { far: 250, farBonus: 10, maxFloors: 5 });
  const roads = r.edges.filter(e => e.kind === 'road').map(e => e.roadWidth).sort((a, b) => a - b);
  assert.deepEqual(roads, [3, 8]);
  near(r.takeArea, 6.0, 0.6, '도로후퇴 공제');
  assert.equal(r.rule.key, '준주거지역');
  assert.ok(r.zone.districtPlan, '지구단위계획구역 감지');
  assert.equal(r.sunOn, false);
});

test('서교동 392-14 A안: 레퍼런스(건축사) 수치 근사', () => {
  const r = run('seogyo-392-14', { far: 250, farBonus: 10, maxFloors: 5 });
  near(r.farActual, 260, 0.1, '용적률');
  assert.equal(r.floors.length, 5);
  near(r.footprint, 109.8, 5, '건축면적');
  near(r.ground.parkingIn, 52.04, 0.01, '1층 주차장 면적 (레퍼런스 52.04㎡)');
  assert.equal(r.park.count, 4);
  near(r.height, 18, 1, '높이');
});

test('역삼동 669-14: 1종일반 150%, 정북일조, 6m 도로', () => {
  const r = run('yeoksam-669-14', { ugLevels: 1 });
  assert.equal(r.rule.key, '제1종일반주거지역');
  assert.ok(r.sunOn);
  assert.equal(r.edges.find(e => e.kind === 'road').roadWidth, 6);
  near(r.farArea, 616, 1, '용적률 산정 면적 (레퍼런스 616㎡)');
  near(r.ugTotal, 360, 15, '지하1층 면적 (레퍼런스 360㎡)');
  assert.equal(r.park.count, 7);
  // 높이 10m 이하 층은 일조 1.5m
  for (const f of r.floors) if (f.top <= 10) assert.equal(f.sunSetback, 1.5);
});

test('역삼동 669-14: 층수 제한 시 용적률 미달 사유 표시', () => {
  const r = run('yeoksam-669-14', { maxFloors: 2 });
  assert.ok(r.farActual < 150);
  assert.match(r.stopReason, /최대 2층/);
});

test('B안(전체 필로티): 1층 근생 0, 1층 용적 산정은 코어만', () => {
  const r = run('seogyo-392-14', { far: 250, farBonus: 10 }, 'B');
  assert.equal(r.ground.retailNet, 0);
  assert.equal(r.floors[0].farArea, r.core);
});
