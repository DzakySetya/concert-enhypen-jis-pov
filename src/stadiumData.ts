export type TicketCategoryId =
  | 'vip'
  | 'cat_1'
  | 'cat_2ab'
  | 'cat_2c'
  | 'cat_3'
  | 'cat_4'
  | 'cat_5'
  | 'cat_6ab'
  | 'cat_7ab';

export type PostureMode = 'seated' | 'standing';
export type FrontCrowdMode = 'seated' | 'standing_bong';
export type StageFormation = 'main' | 'extended' | 'spread';
export type ConcertAtmosphere = 'night' | 'soundcheck' | 'encore';

export type CategoryKind = 'floor_standing' | 'floor_seated' | 'tier_1' | 'tier_2' | 'tier_3';

export interface SectionInfo {
  id: string;
  category: TicketCategoryId;
  name: string;
  shortLabel: string;
  compassLabel: string;
  rampSide: 'barat' | 'timur' | 'selatan' | 'floor';
  // For tribune sections (clockwise bearing degrees: 0=North/Stage, 90=East, 180=South, 270=West)
  bearingStartDeg?: number;
  bearingEndDeg?: number;
  // For floor sections
  xMin?: number;
  xMax?: number;
  zMin?: number;
  zMax?: number;
  rowMin: number;
  rowMax: number;
  seatsPerRow: number;
}

export interface TicketCategoryInfo {
  id: TicketCategoryId;
  name: string;
  shortName: string;
  subtitle: string;
  priceBaseIdr: number;
  priceDisplay: string;
  benefits: string;
  colorHex: string;
  kind: CategoryKind;
  rowMin: number;
  rowMax: number;
  defaultSectionId: string;
  defaultRow: number;
  defaultSeat: number;
}

export interface SeatSelection {
  category: TicketCategoryId;
  sectionId: string;
  row: number;
  seat: number;
}

export interface ViewerParams {
  heightCm: number;
  posture: PostureMode;
  frontCrowd: FrontCrowdMode;
  focalLengthMm: number;
  stageFormation: StageFormation;
  atmosphere: ConcertAtmosphere;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DelayTowerSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  radiusM: number;
  heightM: number;
}

export interface SeatPositionResult {
  eye: Vec3;
  floor: Vec3;
  bearingDeg: number;
  radialOffsetM: number;
  outwardNormal: { nx: number; nz: number };
  leftToRightTangent: { tx: number; tz: number };
  hasFrontBarrier: boolean;
  underUpperBalcony: boolean;
  labelFormatted: string;
  rowDisplay: string;
  seatRange: [number, number];
}

export const JIS_DIMENSIONS = {
  // Real JIS FIFA pitch (68 m x 105 m) & tight football-specific Tier 1 retaining wall (NO running track)
  pitchWidthM: 68.0,
  pitchLengthM: 105.0,
  bowlSemiMinorM: 40.5, // West-East half-width
  bowlSemiMajorM: 58.0, // North-South half-length
  superellipseP: 3.6,

  // 3-Tier Parabolic JIS Elevations (total stadium roof ~70-72 m)
  tier1TreadM: 0.85,
  tier1StartHeightM: 2.4,

  tier2SoffitStartOffsetM: 15.8,
  tier2SoffitEndOffsetM: 20.5,
  tier2SoffitStartHeightM: 14.8,
  tier2SoffitSlope: 0.25,
  tier2StartOffsetM: 16.5,
  tier2StartHeightM: 16.2,
  tier2TreadM: 0.84,

  tier3SoffitStartOffsetM: 28.4,
  tier3SoffitEndOffsetM: 33.0,
  tier3SoffitStartHeightM: 29.5,
  tier3SoffitSlope: 0.28,
  tier3StartOffsetM: 29.0,
  tier3StartHeightM: 31.0,
  tier3TreadM: 0.82,

  outerWallOffsetM: 53.5,
  roofHeightM: 70.0,
  seatWidthTribuneM: 0.5,

  // ENHYPEN 'BLOOD SAGA' Main Stage, Extended B-Stage & Production
  mainStageWidthM: 46.0,
  mainStageDepthM: 16.0,
  mainStageZMin: -51.0,
  mainStageZMax: -35.0,
  mainStageCenterZ: -42.0,
  mainStageDeckHeightM: 2.2,
  mainLedWidthM: 32.0,
  mainLedHeightM: 12.0,
  mainLedZ: -47.5,

  extendedThrustWidthM: 4.0,
  extendedStageCenterZ: -8.5,
  extendedStageDeckHeightM: 1.95,

  fohBounds: {
    xMin: -7.8,
    xMax: 7.8,
    zMin: 27.5,
    zMax: 43.5,
    heightM: 3.9,
  },
} as const;

export const DELAY_TOWERS: readonly DelayTowerSpec[] = [
  { id: 'side_left', label: 'Delay Tower Sisi Kiri', x: -26.5, z: 5.0, radiusM: 0.9, heightM: 19.0 },
  { id: 'side_right', label: 'Delay Tower Sisi Kanan', x: 26.5, z: 5.0, radiusM: 0.9, heightM: 19.0 },
  { id: 'rear_left', label: 'Delay Tower Kiri FOH', x: -11.2, z: 39.0, radiusM: 0.85, heightM: 19.0 },
  { id: 'rear_right', label: 'Delay Tower Kanan FOH', x: 11.2, z: 39.0, radiusM: 0.85, heightM: 19.0 },
];

export const TICKET_CATEGORIES: Record<TicketCategoryId, TicketCategoryInfo> = {
  vip: {
    id: 'vip',
    name: 'VIP A & B',
    shortName: 'VIP A/B',
    subtitle: 'Standing • Lapangan Depan Main Stage',
    priceBaseIdr: 3650000,
    priceDisplay: 'Rp 3.650.000 (≈ Rp 4,23 jt inc. pajak & fee)',
    benefits: 'Free Standing (Queue Number) • Soundcheck • VIP Lanyard • Gift Set • Jalur Khusus',
    colorHex: '#EE2424',
    kind: 'floor_standing',
    rowMin: 1,
    rowMax: 20,
    defaultSectionId: 'vip_a',
    defaultRow: 4,
    defaultSeat: 12,
  },
  cat_1: {
    id: 'cat_1',
    name: 'CAT 1',
    shortName: 'CAT 1',
    subtitle: 'Numbered Seating • Lapangan Tengah Dekat Extended Stage',
    priceBaseIdr: 3450000,
    priceDisplay: 'Rp 3.450.000 (≈ Rp 4,00 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor di Lapangan • Dekat Extended Stage & FOH Depan',
    colorHex: '#F200B8',
    kind: 'floor_seated',
    rowMin: 1,
    rowMax: 30,
    defaultSectionId: 'cat1_center',
    defaultRow: 8,
    defaultSeat: 13,
  },
  cat_2ab: {
    id: 'cat_2ab',
    name: 'CAT 2A & 2B',
    shortName: 'CAT 2A/B',
    subtitle: 'Numbered Seating • Tribun Bawah Sisi (Tier 1)',
    priceBaseIdr: 3250000,
    priceDisplay: 'Rp 3.250.000 (≈ Rp 3,77 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Bawah Dekat Panggung',
    colorHex: '#F59E0B',
    kind: 'tier_1',
    rowMin: 1,
    rowMax: 22,
    defaultSectionId: 'cat2a_102',
    defaultRow: 10,
    defaultSeat: 18,
  },
  cat_2c: {
    id: 'cat_2c',
    name: 'CAT 2C',
    shortName: 'CAT 2C',
    subtitle: 'Numbered Seating • Lapangan Samping Kiri/Kanan FOH',
    priceBaseIdr: 3250000,
    priceDisplay: 'Rp 3.250.000 (≈ Rp 3,77 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor di Lapangan • Samping FOH',
    colorHex: '#F59E0B',
    kind: 'floor_seated',
    rowMin: 1,
    rowMax: 10,
    defaultSectionId: 'cat2c_left',
    defaultRow: 4,
    defaultSeat: 9,
  },
  cat_3: {
    id: 'cat_3',
    name: 'CAT 3',
    shortName: 'CAT 3',
    subtitle: 'Numbered Seating • Tribun Bawah Selatan & Sudut (Tier 1)',
    priceBaseIdr: 2950000,
    priceDisplay: 'Rp 2.950.000 (≈ Rp 3,42 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Bawah Menghadap Panggung',
    colorHex: '#0D5BD9',
    kind: 'tier_1',
    rowMin: 1,
    rowMax: 22,
    defaultSectionId: 'cat3_s106',
    defaultRow: 10,
    defaultSeat: 18,
  },
  cat_4: {
    id: 'cat_4',
    name: 'CAT 4',
    shortName: 'CAT 4',
    subtitle: 'Numbered Seating • Tribun Tengah Mengelilingi U-Bowl (Tier 2)',
    priceBaseIdr: 2750000,
    priceDisplay: 'Rp 2.750.000 (≈ Rp 3,19 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Tengah (Lantai 4–5 JIS)',
    colorHex: '#FDE014',
    kind: 'tier_2',
    rowMin: 1,
    rowMax: 18,
    defaultSectionId: 'cat4_s204',
    defaultRow: 8,
    defaultSeat: 20,
  },
  cat_5: {
    id: 'cat_5',
    name: 'CAT 5',
    shortName: 'CAT 5',
    subtitle: 'Numbered Seating • Tribun Atas Selatan Panoramik (Tier 3)',
    priceBaseIdr: 2250000,
    priceDisplay: 'Rp 2.250.000 (≈ Rp 2,61 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Atas Selatan (Lantai 6–9 JIS)',
    colorHex: '#18C818',
    kind: 'tier_3',
    rowMin: 1,
    rowMax: 28,
    defaultSectionId: 'cat5_s304',
    defaultRow: 10,
    defaultSeat: 22,
  },
  cat_6ab: {
    id: 'cat_6ab',
    name: 'CAT 6A & 6B',
    shortName: 'CAT 6A/B',
    subtitle: 'Numbered Seating • Tribun Atas Sisi Kiri/Kanan (Tier 3)',
    priceBaseIdr: 1850000,
    priceDisplay: 'Rp 1.850.000 (≈ Rp 2,15 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Atas Sisi Tengah',
    colorHex: '#7C14E6',
    kind: 'tier_3',
    rowMin: 1,
    rowMax: 28,
    defaultSectionId: 'cat6a_w302',
    defaultRow: 10,
    defaultSeat: 18,
  },
  cat_7ab: {
    id: 'cat_7ab',
    name: 'CAT 7A & 7B',
    shortName: 'CAT 7A/B',
    subtitle: 'Numbered Seating • Tribun Atas Sudut Samping / Side View (Tier 3)',
    priceBaseIdr: 1450000,
    priceDisplay: 'Rp 1.450.000 (≈ Rp 1,68 jt inc. pajak & fee)',
    benefits: 'Kursi Bernomor • Tribun Atas Sudut Samping Panggung',
    colorHex: '#5EC2F8',
    kind: 'tier_3',
    rowMin: 1,
    rowMax: 28,
    defaultSectionId: 'cat7a_w301',
    defaultRow: 10,
    defaultSeat: 16,
  },
};

export const SECTIONS: SectionInfo[] = [
  // VIP A & B (Standing Floor)
  {
    id: 'vip_a',
    category: 'vip',
    name: 'VIP A — Sisi Kiri Panggung (Barat)',
    shortLabel: 'VIP A',
    compassLabel: 'Barat Laut (Kiri Stage)',
    rampSide: 'floor',
    xMin: -22.5,
    xMax: -3.5,
    zMin: -33.0,
    zMax: -15.5,
    rowMin: 1,
    rowMax: 20,
    seatsPerRow: 24,
  },
  {
    id: 'vip_b',
    category: 'vip',
    name: 'VIP B — Sisi Kanan Panggung (Timur)',
    shortLabel: 'VIP B',
    compassLabel: 'Timur Laut (Kanan Stage)',
    rampSide: 'floor',
    xMin: 3.5,
    xMax: 22.5,
    zMin: -33.0,
    zMax: -15.5,
    rowMin: 1,
    rowMax: 20,
    seatsPerRow: 24,
  },

  // CAT 1 (Floor Numbered Seating)
  {
    id: 'cat1_center',
    category: 'cat_1',
    name: 'CAT 1 Tengah — Depan FOH',
    shortLabel: 'CAT 1 Tengah',
    compassLabel: 'Tengah Lapangan',
    rampSide: 'floor',
    xMin: -7.6,
    xMax: 7.6,
    zMin: 0.5,
    zMax: 25.2,
    rowMin: 1,
    rowMax: 24,
    seatsPerRow: 26,
  },
  {
    id: 'cat1_left',
    category: 'cat_1',
    name: 'CAT 1 Kiri — Sayap Barat Lapangan',
    shortLabel: 'CAT 1 Kiri',
    compassLabel: 'Barat Lapangan',
    rampSide: 'floor',
    xMin: -23.0,
    xMax: -8.8,
    zMin: 0.5,
    zMax: 32.5,
    rowMin: 1,
    rowMax: 30,
    seatsPerRow: 24,
  },
  {
    id: 'cat1_right',
    category: 'cat_1',
    name: 'CAT 1 Kanan — Sayap Timur Lapangan',
    shortLabel: 'CAT 1 Kanan',
    compassLabel: 'Timur Lapangan',
    rampSide: 'floor',
    xMin: 8.8,
    xMax: 23.0,
    zMin: 0.5,
    zMax: 32.5,
    rowMin: 1,
    rowMax: 30,
    seatsPerRow: 24,
  },

  // CAT 2A & 2B (Tier 1 Side Stands)
  {
    id: 'cat2a_101',
    category: 'cat_2ab',
    name: 'CAT 2A • West 101 (Barat Depan)',
    shortLabel: '2A • W101',
    compassLabel: 'Barat Laut',
    rampSide: 'barat',
    bearingStartDeg: 280,
    bearingEndDeg: 294,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat2a_102',
    category: 'cat_2ab',
    name: 'CAT 2A • West 102 (Barat Tengah)',
    shortLabel: '2A • W102',
    compassLabel: 'Barat',
    rampSide: 'barat',
    bearingStartDeg: 266,
    bearingEndDeg: 280,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat2a_103',
    category: 'cat_2ab',
    name: 'CAT 2A • West 103 (Barat Selatan)',
    shortLabel: '2A • W103',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 252,
    bearingEndDeg: 266,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat2b_101',
    category: 'cat_2ab',
    name: 'CAT 2B • East 101 (Timur Depan)',
    shortLabel: '2B • E101',
    compassLabel: 'Timur Laut',
    rampSide: 'timur',
    bearingStartDeg: 66,
    bearingEndDeg: 80,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat2b_102',
    category: 'cat_2ab',
    name: 'CAT 2B • East 102 (Timur Tengah)',
    shortLabel: '2B • E102',
    compassLabel: 'Timur',
    rampSide: 'timur',
    bearingStartDeg: 80,
    bearingEndDeg: 94,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat2b_103',
    category: 'cat_2ab',
    name: 'CAT 2B • East 103 (Timur Selatan)',
    shortLabel: '2B • E103',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 94,
    bearingEndDeg: 108,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },

  // CAT 2C (Floor flanking FOH)
  {
    id: 'cat2c_left',
    category: 'cat_2c',
    name: 'CAT 2C Kiri — Lapangan Samping Kiri FOH',
    shortLabel: '2C Kiri',
    compassLabel: 'Selatan Barat (Kiri FOH)',
    rampSide: 'floor',
    xMin: -23.5,
    xMax: -13.4,
    zMin: 34.8,
    zMax: 44.2,
    rowMin: 1,
    rowMax: 10,
    seatsPerRow: 18,
  },
  {
    id: 'cat2c_right',
    category: 'cat_2c',
    name: 'CAT 2C Kanan — Lapangan Samping Kanan FOH',
    shortLabel: '2C Kanan',
    compassLabel: 'Selatan Timur (Kanan FOH)',
    rampSide: 'floor',
    xMin: 13.4,
    xMax: 23.5,
    zMin: 34.8,
    zMax: 44.2,
    rowMin: 1,
    rowMax: 10,
    seatsPerRow: 18,
  },

  // CAT 3 (Tier 1 South & Corners — 5 blocks)
  {
    id: 'cat3_w104',
    category: 'cat_3',
    name: 'West 104 (Barat Belakang)',
    shortLabel: 'W104',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 236,
    bearingEndDeg: 252,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat3_sw105',
    category: 'cat_3',
    name: 'SW 105 (Sudut Barat Daya)',
    shortLabel: 'SW105',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 202,
    bearingEndDeg: 234,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat3_s106',
    category: 'cat_3',
    name: 'South 106 (Selatan Tengah • Belakang FOH)',
    shortLabel: 'S106',
    compassLabel: 'Selatan',
    rampSide: 'selatan',
    bearingStartDeg: 161,
    bearingEndDeg: 199,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat3_se107',
    category: 'cat_3',
    name: 'SE 107 (Sudut Tenggara)',
    shortLabel: 'SE107',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 126,
    bearingEndDeg: 158,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },
  {
    id: 'cat3_e104',
    category: 'cat_3',
    name: 'East 104 (Timur Belakang)',
    shortLabel: 'E104',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 108,
    bearingEndDeg: 124,
    rowMin: 1,
    rowMax: 22,
    seatsPerRow: 36,
  },

  // CAT 4 (Tier 2 Middle Stand — full U-bowl)
  {
    id: 'cat4_w201',
    category: 'cat_4',
    name: 'West 201 (Barat Depan • Tier 2)',
    shortLabel: 'W201',
    compassLabel: 'Barat',
    rampSide: 'barat',
    bearingStartDeg: 272,
    bearingEndDeg: 294,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_w202',
    category: 'cat_4',
    name: 'West 202 (Barat Belakang • Tier 2)',
    shortLabel: 'W202',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 248,
    bearingEndDeg: 272,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_sw203',
    category: 'cat_4',
    name: 'SW 203 (Barat Daya • Tier 2)',
    shortLabel: 'SW203',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 202,
    bearingEndDeg: 244,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_s204',
    category: 'cat_4',
    name: 'South 204 (Selatan Tengah • Tier 2)',
    shortLabel: 'S204',
    compassLabel: 'Selatan',
    rampSide: 'selatan',
    bearingStartDeg: 161,
    bearingEndDeg: 199,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_se205',
    category: 'cat_4',
    name: 'SE 205 (Tenggara • Tier 2)',
    shortLabel: 'SE205',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 116,
    bearingEndDeg: 158,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_e202',
    category: 'cat_4',
    name: 'East 202 (Timur Belakang • Tier 2)',
    shortLabel: 'E202',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 88,
    bearingEndDeg: 112,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },
  {
    id: 'cat4_e201',
    category: 'cat_4',
    name: 'East 201 (Timur Depan • Tier 2)',
    shortLabel: 'E201',
    compassLabel: 'Timur',
    rampSide: 'timur',
    bearingStartDeg: 66,
    bearingEndDeg: 88,
    rowMin: 1,
    rowMax: 18,
    seatsPerRow: 40,
  },

  // CAT 5 (Tier 3 South Curve)
  {
    id: 'cat5_sw303',
    category: 'cat_5',
    name: 'SW 303 (Barat Daya Atas • Tier 3)',
    shortLabel: 'SW303',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 201,
    bearingEndDeg: 242,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 44,
  },
  {
    id: 'cat5_s304',
    category: 'cat_5',
    name: 'South 304 (Selatan Tengah Atas • Tier 3)',
    shortLabel: 'S304',
    compassLabel: 'Selatan',
    rampSide: 'selatan',
    bearingStartDeg: 159,
    bearingEndDeg: 201,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 44,
  },
  {
    id: 'cat5_se305',
    category: 'cat_5',
    name: 'SE 305 (Tenggara Atas • Tier 3)',
    shortLabel: 'SE305',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 118,
    bearingEndDeg: 159,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 44,
  },

  // CAT 6A & 6B (Tier 3 Mid-Sides)
  {
    id: 'cat6a_w302',
    category: 'cat_6ab',
    name: 'CAT 6A • West 302 (Barat Atas Tengah)',
    shortLabel: '6A • W302',
    compassLabel: 'Barat Daya',
    rampSide: 'barat',
    bearingStartDeg: 242,
    bearingEndDeg: 263,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 36,
  },
  {
    id: 'cat6b_e302',
    category: 'cat_6ab',
    name: 'CAT 6B • East 302 (Timur Atas Tengah)',
    shortLabel: '6B • E302',
    compassLabel: 'Tenggara',
    rampSide: 'timur',
    bearingStartDeg: 97,
    bearingEndDeg: 118,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 36,
  },

  // CAT 7A & 7B (Tier 3 Front-Sides / Side View)
  {
    id: 'cat7a_w301',
    category: 'cat_7ab',
    name: 'CAT 7A • West 301 (Barat Side View)',
    shortLabel: '7A • W301',
    compassLabel: 'Barat',
    rampSide: 'barat',
    bearingStartDeg: 263,
    bearingEndDeg: 280,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 32,
  },
  {
    id: 'cat7b_e301',
    category: 'cat_7ab',
    name: 'CAT 7B • East 301 (Timur Side View)',
    shortLabel: '7B • E301',
    compassLabel: 'Timur',
    rampSide: 'timur',
    bearingStartDeg: 80,
    bearingEndDeg: 97,
    rowMin: 1,
    rowMax: 28,
    seatsPerRow: 32,
  },
];

export function getSectionsForCategory(category: TicketCategoryId): SectionInfo[] {
  return SECTIONS.filter((s) => s.category === category);
}

export function getSectionById(sectionId: string, category?: TicketCategoryId): SectionInfo {
  const found = SECTIONS.find((s) => s.id === sectionId && (!category || s.category === category));
  if (found) return found;
  if (category) {
    const byCat = SECTIONS.find((s) => s.category === category);
    if (byCat) return byCat;
  }
  return SECTIONS[0];
}

export function baseBowlPointByBearing(
  bearingDeg: number,
  semiMinor: number = JIS_DIMENSIONS.bowlSemiMinorM,
  semiMajor: number = JIS_DIMENSIONS.bowlSemiMajorM
): { x: number; z: number } {
  const rad = (bearingDeg * Math.PI) / 180;
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const exp = 2 / JIS_DIMENSIONS.superellipseP;
  const x = semiMinor * Math.sign(s) * Math.pow(Math.abs(s), exp);
  const z = -semiMajor * Math.sign(c) * Math.pow(Math.abs(c), exp);
  return { x, z };
}

/**
 * Returns world coordinates, outward unit normal, and left-to-right (when facing stage) unit tangent
 * at `radialOffsetM` meters behind the inner Tier-1 retaining wall.
 */
export function bowlPointAtOffset(
  bearingDeg: number,
  radialOffsetM: number
): {
  x: number;
  z: number;
  nx: number;
  nz: number;
  tx: number;
  tz: number;
} {
  const eps = 0.01;
  const pPrev = baseBowlPointByBearing(bearingDeg - eps);
  const pNext = baseBowlPointByBearing(bearingDeg + eps);
  const dx = pNext.x - pPrev.x;
  const dz = pNext.z - pPrev.z;
  const len = Math.hypot(dx, dz) || 1;
  const cwX = dx / len;
  const cwZ = dz / len;

  const nx = cwZ;
  const nz = -cwX;
  const tx = -cwX;
  const tz = -cwZ;

  const p0 = baseBowlPointByBearing(bearingDeg);
  return {
    x: p0.x + radialOffsetM * nx,
    z: p0.z + radialOffsetM * nz,
    nx,
    nz,
    tx,
    tz,
  };
}

export function tier1RowProfile(row: number): { offsetM: number; floorYM: number } {
  const r = Math.max(1, Math.min(22, row));
  const offsetM = 0.6 + (r - 1) * JIS_DIMENSIONS.tier1TreadM;
  let floorYM = JIS_DIMENSIONS.tier1StartHeightM;
  for (let k = 2; k <= r; k++) {
    floorYM += 0.4 + 0.006 * (k - 1);
  }
  return { offsetM, floorYM };
}

export function tier2RowProfile(row: number): { offsetM: number; floorYM: number } {
  const r = Math.max(1, Math.min(18, row));
  const offsetM = JIS_DIMENSIONS.tier2StartOffsetM + (r - 1) * JIS_DIMENSIONS.tier2TreadM;
  let floorYM = JIS_DIMENSIONS.tier2StartHeightM;
  for (let k = 2; k <= r; k++) {
    floorYM += 0.5 + 0.005 * (k - 1);
  }
  return { offsetM, floorYM };
}

export function tier3RowProfile(row: number): { offsetM: number; floorYM: number } {
  const r = Math.max(1, Math.min(28, row));
  const offsetM = JIS_DIMENSIONS.tier3StartOffsetM + (r - 1) * JIS_DIMENSIONS.tier3TreadM;
  let floorYM = JIS_DIMENSIONS.tier3StartHeightM;
  for (let k = 2; k <= r; k++) {
    floorYM += 0.65 + 0.005 * (k - 1);
  }
  return { offsetM, floorYM };
}

export function computeEyeHeightAboveFloor(heightCm: number, posture: PostureMode): number {
  const hM = Math.max(1.4, Math.min(2.05, heightCm / 100));
  if (posture === 'standing') return 0.932 * hM;
  return 0.44 + 0.455 * hM;
}

export function clampSelection(sel: SeatSelection): SeatSelection {
  const sec = getSectionById(sel.sectionId, sel.category);
  const row = Math.max(sec.rowMin, Math.min(sec.rowMax, Math.round(sel.row)));
  const seat = Math.max(1, Math.min(sec.seatsPerRow, Math.round(sel.seat)));
  return {
    category: sec.category,
    sectionId: sec.id,
    row,
    seat,
  };
}

export function computeSeatPosition(rawSelection: SeatSelection, viewer: ViewerParams): SeatPositionResult {
  const sel = clampSelection(rawSelection);
  const cat = TICKET_CATEGORIES[sel.category];
  const sec = getSectionById(sel.sectionId, sel.category);

  // Floor Standing (VIP A & B) or Floor Numbered Seating (CAT 1, CAT 2C)
  if (cat.kind === 'floor_standing' || cat.kind === 'floor_seated') {
    const x0 = sec.xMin ?? -10;
    const x1 = sec.xMax ?? 10;
    const z0 = sec.zMin ?? 0;
    const z1 = sec.zMax ?? 20;

    const rowFrac = sec.rowMax > sec.rowMin ? (sel.row - sec.rowMin) / (sec.rowMax - sec.rowMin) : 0;
    const seatFrac = sec.seatsPerRow > 1 ? (sel.seat - 1) / (sec.seatsPerRow - 1) : 0.5;
    const marginX = 0.65;
    const marginZ = 0.55;

    const x = x0 + marginX + seatFrac * Math.max(0.5, x1 - x0 - 2 * marginX);
    const z = z0 + marginZ + rowFrac * Math.max(0.5, z1 - z0 - 2 * marginZ);
    const floorY = 0.05;

    // VIP Standing enforces standing posture; seated floor uses viewer.posture
    const effectivePosture: PostureMode = cat.kind === 'floor_standing' ? 'standing' : viewer.posture;
    const eyeAbove = computeEyeHeightAboveFloor(viewer.heightCm, effectivePosture);

    const estQn = Math.round(((sel.row - 1) / Math.max(1, sec.rowMax - 1)) * 1650 + 25);
    const rowDisplay =
      cat.kind === 'floor_standing' ? `Baris Berdiri ${sel.row} (Est. QN ~${estQn})` : `Row ${sel.row}`;
    const labelFormatted =
      cat.kind === 'floor_standing'
        ? `${sec.shortLabel.toUpperCase()} (STANDING) • BARIS ${sel.row} (QN ~${estQn}) • POSISI ${sel.seat}`
        : `${sec.shortLabel.toUpperCase()} • FLOOR • ROW ${sel.row} • SEAT ${sel.seat}`;

    return {
      eye: { x, y: floorY + eyeAbove, z },
      floor: { x, y: floorY, z },
      bearingDeg: 180,
      radialOffsetM: 0,
      outwardNormal: { nx: 0, nz: 1 },
      leftToRightTangent: { tx: 1, tz: 0 },
      hasFrontBarrier: sel.row === 1,
      underUpperBalcony: false,
      rowDisplay,
      seatRange: [1, sec.seatsPerRow],
      labelFormatted,
    };
  }

  // Stadium Bowl Tiers (Tier 1 / Tier 2 / Tier 3)
  const b0 = sec.bearingStartDeg ?? 160;
  const b1 = sec.bearingEndDeg ?? 200;
  const seatFrac = sec.seatsPerRow > 1 ? (sel.seat - 1) / (sec.seatsPerRow - 1) : 0.5;
  const paddedFrac = 0.04 + seatFrac * 0.92;
  // Counter-clockwise (b1 -> b0) moves strictly left-to-right when facing the stage
  const bearingDeg = ((b1 - paddedFrac * (b1 - b0)) % 360 + 360) % 360;

  let prof: { offsetM: number; floorYM: number };
  let underUpperBalcony = false;
  if (cat.kind === 'tier_1') {
    prof = tier1RowProfile(sel.row);
    underUpperBalcony = sel.row >= 19;
  } else if (cat.kind === 'tier_2') {
    prof = tier2RowProfile(sel.row);
    underUpperBalcony = sel.row >= 16;
  } else {
    prof = tier3RowProfile(sel.row);
    underUpperBalcony = false;
  }

  const pt = bowlPointAtOffset(bearingDeg, prof.offsetM);
  const eyeAbove = computeEyeHeightAboveFloor(viewer.heightCm, viewer.posture);

  const tierTag = cat.kind === 'tier_1' ? 'TIER 1' : cat.kind === 'tier_2' ? 'TIER 2' : 'TIER 3';
  const labelFormatted = `${cat.shortName.toUpperCase()} • ${sec.shortLabel.toUpperCase()} (${tierTag}) • ROW ${sel.row} • SEAT ${sel.seat}`;

  return {
    eye: { x: pt.x, y: prof.floorYM + eyeAbove, z: pt.z },
    floor: { x: pt.x, y: prof.floorYM, z: pt.z },
    bearingDeg,
    radialOffsetM: prof.offsetM,
    outwardNormal: { nx: pt.nx, nz: pt.nz },
    leftToRightTangent: { tx: pt.tx, tz: pt.tz },
    hasFrontBarrier: sel.row === 1,
    underUpperBalcony,
    rowDisplay: `Row ${sel.row}`,
    seatRange: [1, sec.seatsPerRow],
    labelFormatted,
  };
}
