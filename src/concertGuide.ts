import {
  DELAY_TOWERS,
  JIS_DIMENSIONS,
  TICKET_CATEGORIES,
  getSectionById,
  type SeatPositionResult,
  type SeatSelection,
  type StageFormation,
  type Vec3,
  type ViewerParams,
} from './stadiumData.ts';

export interface PerformerPos {
  name: string;
  position: Vec3;
  accentHex: string;
}

export type ObstructionStatus = 'clear' | 'delay_tower' | 'foh' | 'side_angle';

export interface ObstructionCheckResult {
  status: ObstructionStatus;
  towerLabel?: string;
  message: string;
}

export interface ConcertDayGuide {
  distMainStageM: number;
  distExtendedStageM: number;
  distLedM: number;
  seatHeightM: number;
  vfovDeg: number;
  hfovDeg: number;
  facingLabel: string;
  viewSummary: string;
  obstructionStatus: ObstructionStatus;
  obstructionNote: string;
  crowdNote: string;
  roofWeatherNote: string;
  jisTransport: string;
  jisRampGate: string;
  stairDirection: string;
  dayTips: string[];
}

export const ENHYPEN_MEMBERS: readonly { name: string; accentHex: string }[] = [
  { name: 'Jungwon', accentHex: '#ef4444' },
  { name: 'Jay', accentHex: '#f59e0b' },
  { name: 'Jake', accentHex: '#38bdf8' },
  { name: 'Sunghoon', accentHex: '#e2e8f0' },
  { name: 'Sunoo', accentHex: '#f472b6' },
  { name: 'Ni-ki', accentHex: '#a855f7' },
];

export function focalLengthToVFovDeg(focalLengthMm: number): number {
  const f = Math.max(12, Math.min(260, focalLengthMm));
  return (2 * Math.atan(12 / f) * 180) / Math.PI;
}

export function focalLengthToHFovDeg(focalLengthMm: number, aspect = 16 / 9): number {
  const f = Math.max(12, Math.min(260, focalLengthMm));
  return (2 * Math.atan((aspect * 12) / f) * 180) / Math.PI;
}

export function computePerformerPositions(formation: StageFormation): PerformerPos[] {
  const chestOffset = 0.89;

  if (formation === 'extended') {
    const extOffsets: [number, number][] = [
      [-1.4, -4.5],
      [1.4, -4.5],
      [-5.8, -8.5],
      [5.8, -8.5],
      [0.0, -11.5],
      [0.0, -18.5],
    ];
    return ENHYPEN_MEMBERS.map((m, i) => ({
      name: m.name,
      accentHex: m.accentHex,
      position: {
        x: extOffsets[i][0],
        y: JIS_DIMENSIONS.extendedStageDeckHeightM + chestOffset,
        z: extOffsets[i][1],
      },
    }));
  }

  if (formation === 'spread') {
    const spreadCoords: [number, number, number][] = [
      [-15.0, JIS_DIMENSIONS.mainStageDeckHeightM, -38.0],
      [15.0, JIS_DIMENSIONS.mainStageDeckHeightM, -38.0],
      [-1.2, JIS_DIMENSIONS.extendedStageDeckHeightM, -23.0],
      [1.2, JIS_DIMENSIONS.extendedStageDeckHeightM, -14.0],
      [-12.5, JIS_DIMENSIONS.extendedStageDeckHeightM, -10.5],
      [12.5, JIS_DIMENSIONS.extendedStageDeckHeightM, -10.5],
    ];
    return ENHYPEN_MEMBERS.map((m, i) => ({
      name: m.name,
      accentHex: m.accentHex,
      position: {
        x: spreadCoords[i][0],
        y: spreadCoords[i][1] + chestOffset,
        z: spreadCoords[i][2],
      },
    }));
  }

  // 'main' formation across Main Stage
  const mainXs = [-10.5, -6.2, -2.1, 2.1, 6.2, 10.5];
  const mainZs = [-38.5, -39.8, -37.6, -37.6, -39.8, -38.5];
  return ENHYPEN_MEMBERS.map((m, i) => ({
    name: m.name,
    accentHex: m.accentHex,
    position: {
      x: mainXs[i],
      y: JIS_DIMENSIONS.mainStageDeckHeightM + chestOffset,
      z: mainZs[i],
    },
  }));
}

function segmentHitsCylinderXZ(
  a: Vec3,
  b: Vec3,
  cx: number,
  cz: number,
  radius: number,
  maxY: number
): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return false;
  const t = Math.max(0, Math.min(1, ((cx - a.x) * dx + (cz - a.z) * dz) / len2));
  if (t <= 0.02 || t >= 0.98) return false;
  const px = a.x + dx * t;
  const pz = a.z + dz * t;
  const py = a.y + (b.y - a.y) * t;
  if (py > maxY) return false;
  const distXZ = Math.hypot(px - cx, pz - cz);
  return distXZ <= radius;
}

function segmentHitsAabb(
  a: Vec3,
  b: Vec3,
  box: { xMin: number; xMax: number; yMin: number; yMax: number; zMin: number; zMax: number }
): boolean {
  let tMin = 0;
  let tMax = 1;
  const axes: [number, number, number, number][] = [
    [a.x, b.x - a.x, box.xMin, box.xMax],
    [a.y, b.y - a.y, box.yMin, box.yMax],
    [a.z, b.z - a.z, box.zMin, box.zMax],
  ];

  for (const [origin, dir, bMin, bMax] of axes) {
    if (Math.abs(dir) < 1e-8) {
      if (origin < bMin || origin > bMax) return false;
    } else {
      let t1 = (bMin - origin) / dir;
      let t2 = (bMax - origin) / dir;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax > 0.02 && tMin < 0.98;
}

export function evaluateObstruction(eye: Vec3, sel: SeatSelection): ObstructionCheckResult {
  const stageCenter: Vec3 = { x: 0, y: 3.4, z: JIS_DIMENSIONS.mainStageCenterZ };
  const ledCenter: Vec3 = { x: 0, y: 8.5, z: JIS_DIMENSIONS.mainLedZ };
  const extCenter: Vec3 = { x: 0, y: 3.1, z: JIS_DIMENSIONS.extendedStageCenterZ };

  const foh = JIS_DIMENSIONS.fohBounds;
  const fohBox = {
    xMin: foh.xMin,
    xMax: foh.xMax,
    yMin: 0,
    yMax: foh.heightM,
    zMin: foh.zMin,
    zMax: foh.zMax,
  };

  if (segmentHitsAabb(eye, stageCenter, fohBox) || segmentHitsAabb(eye, extCenter, fohBox)) {
    return {
      status: 'foh',
      message:
        'Tenda kontrol FOH berada tepat di depan garis pandang ke lantai panggung. Dari posisi rendah di belakang FOH, bagian bawah panggung utama tertutup sebagian oleh atap FOH, namun layar LED raksasa di atas tetap terlihat.',
    };
  }

  for (const tower of DELAY_TOWERS) {
    const hitMain = segmentHitsCylinderXZ(eye, stageCenter, tower.x, tower.z, tower.radiusM + 1.25, tower.heightM);
    const hitLed = segmentHitsCylinderXZ(eye, ledCenter, tower.x, tower.z, tower.radiusM + 1.25, tower.heightM);
    const hitExt = segmentHitsCylinderXZ(eye, extCenter, tower.x, tower.z, tower.radiusM + 1.0, tower.heightM);
    if (hitMain || hitLed || hitExt) {
      return {
        status: 'delay_tower',
        towerLabel: tower.label,
        message: `Ada tiang ${tower.label} dekat jalur pandangmu ke arah panggung utama/layar LED. Tiang rangka tipis masih bisa tembus pandang, namun sebagian titik panggung berpotensi terhalang sesaat.`,
      };
    }
  }

  if (sel.category === 'cat_7ab') {
    return {
      status: 'side_angle',
      message:
        'Posisi sudut samping (side view) membuat layar LED utama di belakang panggung terlihat sangat menyerong. Kamu mengandalkan layar IMAG di sisi panggung serta aksi member saat berjalan ke extended stage.',
    };
  }

  return {
    status: 'clear',
    message:
      'Garis pandangmu dari kursi ini terbuka bersih ke arah panggung utama, extended stage, maupun layar LED besar tanpa terpotong FOH atau delay tower.',
  };
}

function compassFacingLabel(eye: Vec3, bearingDeg: number, categoryKind: string): string {
  if (categoryKind === 'floor_standing' || categoryKind === 'floor_seated') {
    if (eye.x < -10) return 'Menghadap Utara / Timur Laut';
    if (eye.x > 10) return 'Menghadap Utara / Barat Laut';
    return 'Menghadap Utara (Lurus ke Stage)';
  }
  const dirs = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
  const towardStage = (bearingDeg + 180) % 360;
  const idx = Math.round(towardStage / 45) % 8;
  return `Menghadap ${dirs[idx]}`;
}

export function buildConcertDayGuide(
  seatPos: SeatPositionResult,
  sel: SeatSelection,
  viewer: ViewerParams,
  aspect = 16 / 9
): ConcertDayGuide {
  const { eye, floor } = seatPos;
  const cat = TICKET_CATEGORIES[sel.category];
  const sec = getSectionById(sel.sectionId, sel.category);

  const distMainStageM = Math.round(
    Math.hypot(eye.x, eye.y - JIS_DIMENSIONS.mainStageDeckHeightM, eye.z - JIS_DIMENSIONS.mainStageCenterZ)
  );
  const distExtendedStageM = Math.round(
    Math.hypot(eye.x, eye.y - JIS_DIMENSIONS.extendedStageDeckHeightM, eye.z - JIS_DIMENSIONS.extendedStageCenterZ)
  );
  const distLedM = Math.round(Math.hypot(eye.x, eye.y - 8.5, eye.z - JIS_DIMENSIONS.mainLedZ));
  const seatHeightM = Math.max(0, Math.round(floor.y));

  const vfovDeg = focalLengthToVFovDeg(viewer.focalLengthMm);
  const hfovDeg = focalLengthToHFovDeg(viewer.focalLengthMm, aspect);
  const facingLabel = compassFacingLabel(eye, seatPos.bearingDeg, cat.kind);

  const ob = evaluateObstruction(eye, sel);

  let viewSummary = '';
  if (sel.category === 'vip') {
    viewSummary =
      'Berdiri langsung di area paling depan antara Main Stage dan sayap Extended Stage! Ekspresi member saat tampil di panggung utama terlihat jelas dengan mata telanjang, dan saat mereka maju ke extended stage kamu cukup menoleh ke sisi catwalk.';
  } else if (sel.category === 'cat_1') {
    viewSummary =
      'Duduk nyaman di lantai lapangan tepat di depan area Extended Stage. Saat member maju ke panggung tengah/sayap B-stage, jaraknya terasa sangat dekat untuk ukuran seating.';
  } else if (sel.category === 'cat_2ab') {
    viewSummary =
      'Salah satu sweet spot di JIS: duduk di tribun bawah (Tier 1) yang langsung mepet lapangan tanpa lintasan lari. Tinggi kursinya pas untuk melihat main stage, extended stage, sekaligus lautan ENGENE Bong.';
  } else if (sel.category === 'cat_2c') {
    viewSummary =
      'Area seating lapangan di sisi kiri/kanan tenda FOH. Pandangan menghadap langsung ke depan (Utara) ke arah extended stage dan layar LED utama, meski berdekatan dengan struktur FOH & delay tower belakang.';
  } else if (sel.category === 'cat_3') {
    viewSummary =
      'Duduk di tribun bawah bagian Selatan dan sudut JIS. Sudut pandangnya simetris menangkap koreografi penuh, efek panggung simetris, serta pendaran lautan lightstick di seluruh lapangan.';
  } else if (sel.category === 'cat_4') {
    viewSummary =
      'Berada di Tier 2 (tribun tengah lantai 4–5 JIS). Ketinggian menengah memberi pandangan lega melampaui kerumunan floor dan tenda FOH, ideal untuk menikmati formasi panggung utuh dan visual layar LED.';
  } else if (sel.category === 'cat_5') {
    viewSummary =
      'Tribun atas (Tier 3) lengkung Selatan dengan pemandangan panoramik paling luas di JIS. Member terlihat kecil tanpa zoom, sehingga layar LED raksasa dan layar delay tower jadi pusat perhatian utama.';
  } else if (sel.category === 'cat_6ab') {
    viewSummary =
      'Tribun atas sisi kiri/kanan dengan sudut serong menghadap panggung utama dan extended stage. Posisi tinggi memberi gambaran utuh megahnya kawah JIS saat ENGENE Bong menyala serempak.';
  } else {
    viewSummary =
      'Tribun atas sudut paling samping dekat sisi panggung. Kamu dekat secara garis lurus ke main stage dari atas samping, namun bagian belakang layar LED utama tidak menghadapmu—layar IMAG samping sangat membantu di sini.';
  }

  let crowdNote = '';
  if (cat.kind === 'floor_standing') {
    crowdNote =
      'Area standing bebas di lapangan datar (Queue Number menentukan giliran masuk pit). Penonton di depan mengangkat HP & ENGENE Bong sejajar kepala, jadi tinggi badan dan posisi baris sangat terasa.';
  } else if (cat.kind === 'floor_seated') {
    crowdNote =
      viewer.frontCrowd === 'standing_bong'
        ? 'Di lantai lapangan datar tanpa undakan, jika penonton depan berdiri sambil mengangkat ENGENE Bong, sebagian bawah panggung bisa tertutup.'
        : 'Saat penonton CAT 1 / CAT 2C tetap duduk tertib di kursi bernomor, panggung (+1,95–2,2 m) masih terlihat jelas di atas kepala baris depan.';
  } else {
    crowdNote =
      viewer.frontCrowd === 'standing_bong' && viewer.posture === 'seated'
        ? 'Jika kamu tetap duduk sementara baris depan berdiri mengangkat ENGENE Bong, bagian bawah pandangan agak tersentuh kepala mereka—ikut berdiri langsung membuat pandangan kembali lega.'
        : 'Tribun parabolik JIS dirancang cukup curam sehingga kepala penonton di baris depan berada di bawah garis pandangmu ke panggung.';
  }

  let roofWeatherNote = '';
  if (viewer.atmosphere === 'soundcheck') {
    roofWeatherNote =
      'Saat sore/soundcheck, atap retractable JIS biasanya dibuka sebagian untuk sirkulasi udara—siapkan topi/kipas lipat di area lapangan atau tribun yang terkena sinar sore.';
  } else if (cat.kind === 'tier_1' && seatPos.underUpperBalcony) {
    roofWeatherNote =
      'Baris belakang Tier 1 (Row 19–22) terlindung di bawah balkon Tier 2 serta dinaungi atap utama JIS—aman dari hujan Januari meski atap tengah sedang dibuka.';
  } else if (cat.kind === 'tier_2' && seatPos.underUpperBalcony) {
    roofWeatherNote =
      'Baris belakang Tier 2 (Row 16–18) berada di bawah balkon Tier 3 dan atap JIS, sejuk dan terlindung dari hujan.';
  } else {
    roofWeatherNote =
      'Keunggulan utama JIS di musim hujan Januari: stadion dilengkapi atap retractable ETFE setinggi ±70 m yang dapat ditutup penuh saat konser malam berlangsung.';
  }

  // JIS Access Routes (Ramp Barat, Ramp Timur, KRL & TransJakarta)
  const jisTransport =
    sec.rampSide === 'timur'
      ? 'KRL Commuter Line turun di Stasiun JIS (langsung terhubung ke sisi Utara/Timur stadion) atau shuttle dari Stasiun Ancol.'
      : sec.rampSide === 'barat'
      ? 'TransJakarta Koridor 14 / 14A / 14B turun di Halte JIS tepat di sisi Barat stadion (dekat Danau Sunter Barat).'
      : 'TransJakarta Koridor 14/14A/14B (Halte JIS di sisi Barat) atau KRL ke Stasiun JIS (akses jembatan penyeberangan sisi Utara).';

  let jisRampGate = '';
  let stairDirection = '';
  if (cat.kind === 'floor_standing' || cat.kind === 'floor_seated') {
    jisRampGate =
      sel.category === 'vip'
        ? `Akses Lantai Dasar (Ground Floor Holding Area ${sec.shortLabel}) sesuai Queue Number pada e-ticket.`
        : 'Akses Lantai Dasar (Ground Floor) menuju pintu lapangan area CAT 1 / CAT 2C sesuai arahan kru PK Entertainment.';
    stairDirection =
      sel.category === 'vip'
        ? `Masuk holding pen sesuai Queue Number saat gate dibuka, lalu posisikan diri di area ${sec.shortLabel} (estimasi kedalaman baris ${sel.row}).`
        : `Masuk ke lantai lapangan menuju blok ${sec.shortLabel}, lalu cari nomor baris Row ${sel.row} dan kursi Seat ${sel.seat}.`;
  } else {
    const rampName =
      sec.rampSide === 'barat'
        ? 'Ramp Barat (West Ramp — dekat Halte TransJakarta JIS)'
        : sec.rampSide === 'timur'
        ? 'Ramp Timur (East Ramp — dekat akses Stasiun KRL JIS)'
        : 'Ramp Barat atau Ramp Timur menuju Concourse Selatan';

    if (cat.kind === 'tier_1') {
      jisRampGate = `${rampName} → Concourse Tier 1 (Lantai 2–3 JIS) • Sektor ${sec.shortLabel}`;
      stairDirection = `Masuk pintu tribun sektor ${sec.shortLabel} di Tier 1, lalu arahkan langkah ke Row ${sel.row} (Row 1 paling depan dekat lapangan) dan Seat ${sel.seat}.`;
    } else if (cat.kind === 'tier_2') {
      jisRampGate = `${rampName} → Naik ke Concourse Tier 2 (Lantai 4–5 JIS) • Sektor ${sec.shortLabel}`;
      stairDirection = `Naik menuju lantai 4/5 untuk masuk sektor ${sec.shortLabel}, lalu menuju Row ${sel.row} dan Seat ${sel.seat}.`;
    } else {
      jisRampGate = `${rampName} → Naik ke Concourse Tier 3 (Lantai 6–9 JIS) • Sektor ${sec.shortLabel}`;
      stairDirection = `Gunakan tangga/ramp naik ke Tier 3 (lantai atas) menuju pintu ${sec.shortLabel}, lalu cari Row ${sel.row} Seat ${sel.seat}.`;
    }
  }

  const dayTips: string[] = [
    'Tunjukkan e-ticket Loket.com & identitas asli saat penukaran wristband. Untuk VIP, Queue Number didapat saat pembelian; untuk CAT 1–7, Seat Number muncul mendekati Hari-H.',
    'Siapkan ENGENE Bong + baterai AAA cadangan dan lakukan pairing Bluetooth di aplikasi resmi sebelum masuk area stadion.',
    cat.kind === 'floor_standing'
      ? 'Pakai sepatu nyaman tanpa hak tinggi, bawa tas transparan sesuai aturan PK Entertainment, dan tetap terhidrasi di area standing.'
      : cat.kind === 'tier_3'
      ? 'Di Tier 3 (CAT 5/6/7), kamera HP 1x cocok untuk merekam lautan ENGENE Bong, sementara zoom 3x–5x pas untuk menangkap momen member di panggung.'
      : 'Di Tier 1–2 / Floor, lensa 1x HP sudah luas menangkap panggung & layar LED; gunakan zoom 2x–3x saat member menyapa di extended stage.',
    'Karena konser jatuh pada Sabtu malam musim hujan (23 Jan 2027), bawa jas hujan ponco lipat untuk jalan kaki di area luar JIS & utamakan KRL/TransJakarta.',
  ];

  return {
    distMainStageM,
    distExtendedStageM,
    distLedM,
    seatHeightM,
    vfovDeg,
    hfovDeg,
    facingLabel,
    viewSummary,
    obstructionStatus: ob.status,
    obstructionNote: ob.message,
    crowdNote,
    roofWeatherNote,
    jisTransport,
    jisRampGate,
    stairDirection,
    dayTips,
  };
}
