import assert from 'node:assert/strict';
import {
  DELAY_TOWERS,
  JIS_DIMENSIONS,
  SECTIONS,
  TICKET_CATEGORIES,
  computeSeatPosition,
  type SeatSelection,
  type ViewerParams,
} from '../src/stadiumData.ts';
import {
  ENHYPEN_MEMBERS,
  buildConcertDayGuide,
  computePerformerPositions,
  evaluateObstruction,
} from '../src/concertGuide.ts';

const defaultViewer: ViewerParams = {
  heightCm: 165,
  posture: 'seated',
  frontCrowd: 'seated',
  focalLengthMm: 28,
  stageFormation: 'main',
  atmosphere: 'night',
};

// 1. Verify all 9 categories with official poster prices & colors
assert.equal(Object.keys(TICKET_CATEGORIES).length, 9);
assert.equal(TICKET_CATEGORIES.vip.priceBaseIdr, 3650000);
assert.equal(TICKET_CATEGORIES.cat_1.priceBaseIdr, 3450000);
assert.equal(TICKET_CATEGORIES.cat_2ab.priceBaseIdr, 3250000);
assert.equal(TICKET_CATEGORIES.cat_2c.priceBaseIdr, 3250000);
assert.equal(TICKET_CATEGORIES.cat_3.priceBaseIdr, 2950000);
assert.equal(TICKET_CATEGORIES.cat_4.priceBaseIdr, 2750000);
assert.equal(TICKET_CATEGORIES.cat_5.priceBaseIdr, 2250000);
assert.equal(TICKET_CATEGORIES.cat_6ab.priceBaseIdr, 1850000);
assert.equal(TICKET_CATEGORIES.cat_7ab.priceBaseIdr, 1450000);

// 2. Verify compass accuracy matching official seat map
const vipAPos = computeSeatPosition({ category: 'vip', sectionId: 'vip_a', row: 4, seat: 12 }, defaultViewer);
const vipBPos = computeSeatPosition({ category: 'vip', sectionId: 'vip_b', row: 4, seat: 12 }, defaultViewer);
assert.ok(vipAPos.eye.x < -3 && vipAPos.eye.z < -15, `VIP A should be West/North (${vipAPos.eye.x}, ${vipAPos.eye.z})`);
assert.ok(vipBPos.eye.x > 3 && vipBPos.eye.z < -15, `VIP B should be East/North (${vipBPos.eye.x}, ${vipBPos.eye.z})`);

const cat2aPos = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2a_102', row: 10, seat: 18 }, defaultViewer);
const cat2bPos = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2b_102', row: 10, seat: 18 }, defaultViewer);
assert.ok(cat2aPos.eye.x < -40, `CAT 2A should be West (x<-40), got x=${cat2aPos.eye.x}`);
assert.ok(cat2bPos.eye.x > 40, `CAT 2B should be East (x>40), got x=${cat2bPos.eye.x}`);

const cat3South = computeSeatPosition({ category: 'cat_3', sectionId: 'cat3_s106', row: 10, seat: 18 }, defaultViewer);
const cat4South = computeSeatPosition({ category: 'cat_4', sectionId: 'cat4_s204', row: 8, seat: 20 }, defaultViewer);
const cat5South = computeSeatPosition({ category: 'cat_5', sectionId: 'cat5_s304', row: 10, seat: 22 }, defaultViewer);
assert.ok(cat3South.eye.z > 55 && cat4South.eye.z > 70 && cat5South.eye.z > 85, 'South stands should progress outward in +Z');

const cat6aPos = computeSeatPosition({ category: 'cat_6ab', sectionId: 'cat6a_w302', row: 10, seat: 18 }, defaultViewer);
const cat6bPos = computeSeatPosition({ category: 'cat_6ab', sectionId: 'cat6b_e302', row: 10, seat: 18 }, defaultViewer);
const cat7aPos = computeSeatPosition({ category: 'cat_7ab', sectionId: 'cat7a_w301', row: 10, seat: 16 }, defaultViewer);
const cat7bPos = computeSeatPosition({ category: 'cat_7ab', sectionId: 'cat7b_e301', row: 10, seat: 16 }, defaultViewer);
assert.ok(cat6aPos.eye.x < -55 && cat7aPos.eye.x < -65, 'CAT 6A & 7A must be West');
assert.ok(cat6bPos.eye.x > 55 && cat7bPos.eye.x > 65, 'CAT 6B & 7B must be East');

// 3. Verify monotonically increasing JIS 3-tier elevations & realistic brackets
let prevY = 0;
for (let r = 1; r <= 22; r++) {
  const pos = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2a_102', row: r, seat: 18 }, defaultViewer);
  assert.ok(pos.floor.y > prevY, `Tier 1 row ${r} must be higher than previous`);
  prevY = pos.floor.y;
}
for (let r = 1; r <= 18; r++) {
  const pos = computeSeatPosition({ category: 'cat_4', sectionId: 'cat4_s204', row: r, seat: 20 }, defaultViewer);
  assert.ok(pos.floor.y > prevY, `Tier 2 row ${r} must be higher than previous`);
  prevY = pos.floor.y;
}
for (let r = 1; r <= 28; r++) {
  const pos = computeSeatPosition({ category: 'cat_5', sectionId: 'cat5_s304', row: r, seat: 22 }, defaultViewer);
  assert.ok(pos.floor.y > prevY, `Tier 3 row ${r} must be higher than previous`);
  prevY = pos.floor.y;
}

const t1r1 = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2a_102', row: 1, seat: 18 }, defaultViewer).floor.y;
const t1r10 = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2a_102', row: 10, seat: 18 }, defaultViewer).floor.y;
const t1r22 = computeSeatPosition({ category: 'cat_2ab', sectionId: 'cat2a_102', row: 22, seat: 18 }, defaultViewer).floor.y;
const t2r1 = computeSeatPosition({ category: 'cat_4', sectionId: 'cat4_s204', row: 1, seat: 20 }, defaultViewer).floor.y;
const t2r18 = computeSeatPosition({ category: 'cat_4', sectionId: 'cat4_s204', row: 18, seat: 20 }, defaultViewer).floor.y;
const t3r1 = computeSeatPosition({ category: 'cat_5', sectionId: 'cat5_s304', row: 1, seat: 22 }, defaultViewer).floor.y;
const t3r28 = computeSeatPosition({ category: 'cat_5', sectionId: 'cat5_s304', row: 28, seat: 22 }, defaultViewer).floor.y;

assert.ok(t1r1 >= 2.2 && t1r1 <= 2.7, `Tier 1 Row 1 ${t1r1}`);
assert.ok(t1r10 >= 5.8 && t1r10 <= 6.8, `Tier 1 Row 10 ${t1r10}`);
assert.ok(t1r22 >= 11.5 && t1r22 <= 13.0, `Tier 1 Row 22 ${t1r22}`);
assert.ok(t2r1 >= 15.5 && t2r1 <= 17.0, `Tier 2 Row 1 ${t2r1}`);
assert.ok(t2r18 >= 24.5 && t2r18 <= 26.5, `Tier 2 Row 18 ${t2r18}`);
assert.ok(t3r1 >= 30.0 && t3r1 <= 32.0, `Tier 3 Row 1 ${t3r1}`);
assert.ok(t3r28 >= 49.0 && t3r28 <= 52.0, `Tier 3 Row 28 ${t3r28}`);

// 4. Verify zero geometric overlap between floor sections, stage, FOH, and 4 Delay Towers
const foh = JIS_DIMENSIONS.fohBounds;
for (const sec of SECTIONS) {
  if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) continue;
  for (const r of [sec.rowMin, sec.rowMax]) {
    for (const s of [1, sec.seatsPerRow]) {
      const pos = computeSeatPosition({ category: sec.category, sectionId: sec.id, row: r, seat: s }, defaultViewer);
      const { x, z } = pos.floor;
      // Clear of Main Stage (z <= -35, |x| <= 23)
      assert.ok(!(z <= -35 && Math.abs(x) <= 23), `${sec.id} overlaps Main Stage`);
      // Clear of FOH
      assert.ok(
        !(x >= foh.xMin && x <= foh.xMax && z >= foh.zMin && z <= foh.zMax),
        `${sec.id} overlaps FOH`
      );
      // Clear of Delay Towers
      for (const dt of DELAY_TOWERS) {
        assert.ok(
          Math.hypot(x - dt.x, z - dt.z) > dt.radiusM + 0.3,
          `${sec.id} overlaps ${dt.id}`
        );
      }
    }
  }
}

// 5. Verify obstruction detection & clear sightlines
assert.equal(evaluateObstruction(cat2aPos.eye, { category: 'cat_2ab', sectionId: 'cat2a_102', row: 10, seat: 18 }).status, 'clear');
assert.equal(evaluateObstruction(cat4South.eye, { category: 'cat_4', sectionId: 'cat4_s204', row: 8, seat: 20 }).status, 'clear');
const behindFoh = computeSeatPosition({ category: 'cat_3', sectionId: 'cat3_s106', row: 2, seat: 18 }, defaultViewer);
assert.equal(
  evaluateObstruction(behindFoh.eye, { category: 'cat_3', sectionId: 'cat3_s106', row: 2, seat: 18 }).status,
  'foh',
  'CAT 3 South Row 2 must detect FOH obstruction'
);
assert.equal(
  evaluateObstruction(cat7aPos.eye, { category: 'cat_7ab', sectionId: 'cat7a_w301', row: 10, seat: 16 }).status,
  'side_angle',
  'CAT 7A must detect side angle note'
);

// 6. Verify 6 ENHYPEN members & plain-Indonesian Hari-H guide without physics jargon
assert.equal(ENHYPEN_MEMBERS.length, 6);
for (const form of ['main', 'extended', 'spread'] as const) {
  assert.equal(computePerformerPositions(form).length, 6);
}

const sampleSel: SeatSelection = { category: 'cat_2ab', sectionId: 'cat2a_102', row: 10, seat: 18 };
const samplePos = computeSeatPosition(sampleSel, defaultViewer);
const guide = buildConcertDayGuide(samplePos, sampleSel, defaultViewer);
assert.ok(guide.jisRampGate.includes('Ramp'));
assert.ok(guide.jisTransport.includes('TransJakarta') || guide.jisTransport.includes('KRL'));
const allText = `${guide.viewSummary} ${guide.obstructionNote} ${guide.crowdNote} ${guide.roofWeatherNote}`.toLowerCase();
for (const banned of ['arcmin', 'rayleigh', 'rad/s', 'decibel', ' db ']) {
  assert.ok(!allText.includes(banned), `Hari-H guide must not include physics jargon: ${banned}`);
}

console.log('ALL JIS ENHYPEN BLOOD SAGA TESTS PASSED!', {
  cat2aRow10: {
    distMainStageM: guide.distMainStageM,
    distExtendedStageM: guide.distExtendedStageM,
    distLedM: guide.distLedM,
    seatHeightM: guide.seatHeightM,
    facing: guide.facingLabel,
  },
});
