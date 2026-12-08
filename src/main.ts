import './style.css';
import {
  TICKET_CATEGORIES,
  clampSelection,
  getSectionById,
  getSectionsForCategory,
  type ConcertAtmosphere,
  type FrontCrowdMode,
  type PostureMode,
  type SeatPositionResult,
  type SeatSelection,
  type StageFormation,
  type TicketCategoryId,
  type ViewerParams,
} from './stadiumData.ts';
import { buildConcertDayGuide } from './concertGuide.ts';
import { ConcertAudioEngine } from './concertAudio.ts';
import { StadiumScene3D, type EuphoriaPhase } from './scene3d.ts';
import { SeatMinimap } from './minimap.ts';

// Default: CAT 2A (Tier 1 Lower Stand West 102, Row 10, Seat 18) — vivid lower tribune POV overlooking JIS & stage
let selection: SeatSelection = {
  category: 'cat_2ab',
  sectionId: 'cat2a_102',
  row: 10,
  seat: 18,
};

let viewer: ViewerParams = {
  heightCm: 165,
  posture: 'seated',
  frontCrowd: 'seated',
  focalLengthMm: 28,
  stageFormation: 'main',
  atmosphere: 'night',
};

let lastYawOffsetDeg = 0;
let cachedSeatPos: SeatPositionResult | null = null;
let lastHfovDeg = 50;

// DOM Elements
const viewportEl = document.getElementById('viewport-3d') as HTMLElement;
const minimapEl = document.getElementById('minimap-container') as HTMLElement;
const seatSummaryPill = document.getElementById('seat-summary-pill') as HTMLElement;

const selectCategory = document.getElementById('select-category') as HTMLSelectElement;
const categorySubtitle = document.getElementById('category-subtitle') as HTMLElement;
const selectSection = document.getElementById('select-section') as HTMLSelectElement;

const labelRow = document.getElementById('label-row') as HTMLElement;
const rangeRow = document.getElementById('range-row') as HTMLInputElement;
const inputRow = document.getElementById('input-row') as HTMLInputElement;
const valRow = document.getElementById('val-row') as HTMLElement;

const labelSeat = document.getElementById('label-seat') as HTMLElement;
const rangeSeat = document.getElementById('range-seat') as HTMLInputElement;
const inputSeat = document.getElementById('input-seat') as HTMLInputElement;
const valSeatRange = document.getElementById('val-seat-range') as HTMLElement;

const selectAtmosphere = document.getElementById('select-atmosphere') as HTMLSelectElement;
const selectFormation = document.getElementById('select-formation') as HTMLSelectElement;
const rangeFocal = document.getElementById('range-focal') as HTMLInputElement;
const valFocal = document.getElementById('val-focal') as HTMLElement;
const rangeHeight = document.getElementById('range-height') as HTMLInputElement;
const valHeight = document.getElementById('val-height') as HTMLElement;
const selectPosture = document.getElementById('select-posture') as HTMLSelectElement;
const selectFront = document.getElementById('select-front') as HTMLSelectElement;

const btnModePov = document.getElementById('btn-mode-pov') as HTMLButtonElement;
const btnModeOverview = document.getElementById('btn-mode-overview') as HTMLButtonElement;
const btnResetLook = document.getElementById('btn-reset-look') as HTMLButtonElement;
const btnEuphoria = document.getElementById('btn-euphoria') as HTMLButtonElement;
const btnQuality = document.getElementById('btn-quality') as HTMLButtonElement;
const btnSnapshot = document.getElementById('btn-snapshot') as HTMLButtonElement;
const euphoriaBar = document.getElementById('euphoria-bar') as HTMLElement;
const btnEuphoriaAudio = document.getElementById('btn-euphoria-audio') as HTMLButtonElement;
const concertAudio = new ConcertAudioEngine();

// Right Panel D-Day Guide DOM
const gCatBadge = document.getElementById('g-cat-badge') as HTMLElement;
const gFacing = document.getElementById('g-facing') as HTMLElement;
const gPrice = document.getElementById('g-price') as HTMLElement;
const gBenefits = document.getElementById('g-benefits') as HTMLElement;
const gDistMain = document.getElementById('g-dist-main') as HTMLElement;
const gDistExt = document.getElementById('g-dist-ext') as HTMLElement;
const gDistLed = document.getElementById('g-dist-led') as HTMLElement;
const gHeightM = document.getElementById('g-height-m') as HTMLElement;
const gViewSummary = document.getElementById('g-view-summary') as HTMLElement;
const gObstructionBox = document.getElementById('g-obstruction-box') as HTMLElement;
const gObstructionNote = document.getElementById('g-obstruction-note') as HTMLElement;
const gCrowdNote = document.getElementById('g-crowd-note') as HTMLElement;
const gRoofNote = document.getElementById('g-roof-note') as HTMLElement;
const gJisTransport = document.getElementById('g-jis-transport') as HTMLElement;
const gJisRamp = document.getElementById('g-jis-ramp') as HTMLElement;
const gStairDir = document.getElementById('g-stair-dir') as HTMLElement;
const gTipsList = document.getElementById('g-tips-list') as HTMLUListElement;

function initCategoryOptions(): void {
  const order: TicketCategoryId[] = [
    'vip',
    'cat_1',
    'cat_2ab',
    'cat_2c',
    'cat_3',
    'cat_4',
    'cat_5',
    'cat_6ab',
    'cat_7ab',
  ];
  selectCategory.innerHTML = '';
  for (const id of order) {
    const cat = TICKET_CATEGORIES[id];
    const opt = document.createElement('option');
    opt.value = cat.id;
    const tierDesc =
      cat.kind === 'floor_standing'
        ? 'Standing Floor'
        : cat.kind === 'floor_seated'
        ? 'Floor Seating'
        : cat.kind === 'tier_1'
        ? 'Tribun Bawah (Tier 1)'
        : cat.kind === 'tier_2'
        ? 'Tribun Tengah (Tier 2)'
        : 'Tribun Atas (Tier 3)';
    opt.textContent = `${cat.name} — ${tierDesc}`;
    selectCategory.appendChild(opt);
  }
  selectCategory.value = selection.category;
}

function populateSectionOptions(): void {
  const secs = getSectionsForCategory(selection.category);
  selectSection.innerHTML = '';
  for (const s of secs) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name;
    selectSection.appendChild(opt);
  }
  selectSection.value = selection.sectionId;
}

function formatLensLabel(fMm: number): string {
  if (Math.abs(fMm - 28) <= 1) return 'Mata Normal (28mm)';
  if (fMm <= 16) return '0.6x Ultra-Wide';
  if (Math.abs(fMm - 24) <= 2) return '1x Kamera HP';
  const zoom = (fMm / 24).toFixed(1);
  return `${zoom}x Zoom (${fMm}mm)`;
}

function syncControls(seatPos: SeatPositionResult): void {
  const cat = TICKET_CATEGORIES[selection.category];
  const sec = getSectionById(selection.sectionId, selection.category);
  selectCategory.value = selection.category;

  const isStanding = cat.kind === 'floor_standing';
  labelRow.textContent = isStanding ? 'Kedalaman Baris (Est. QN)' : 'Baris (Row)';
  labelSeat.textContent = isStanding ? 'Posisi Kiri–Kanan Pit' : 'Nomor Kursi';

  rangeRow.min = String(sec.rowMin);
  rangeRow.max = String(sec.rowMax);
  rangeRow.value = String(selection.row);
  inputRow.min = String(sec.rowMin);
  inputRow.max = String(sec.rowMax);
  inputRow.value = String(selection.row);
  valRow.textContent = seatPos.rowDisplay;

  rangeSeat.min = '1';
  rangeSeat.max = String(sec.seatsPerRow);
  rangeSeat.value = String(selection.seat);
  inputSeat.min = '1';
  inputSeat.max = String(sec.seatsPerRow);
  inputSeat.value = String(selection.seat);
  valSeatRange.textContent = `1–${sec.seatsPerRow}`;

  categorySubtitle.textContent = `${cat.subtitle} • ${cat.priceDisplay}`;

  // Lock posture to standing in VIP Standing pit
  if (isStanding) {
    selectPosture.value = 'standing';
    selectPosture.disabled = true;
  } else {
    selectPosture.disabled = false;
    selectPosture.value = viewer.posture;
  }

  valFocal.textContent = formatLensLabel(viewer.focalLengthMm);
  rangeFocal.value = String(viewer.focalLengthMm);
  valHeight.textContent = `${viewer.heightCm} cm`;
  rangeHeight.value = String(viewer.heightCm);

  document.querySelectorAll<HTMLButtonElement>('.lens-chip').forEach((btn) => {
    const f = Number(btn.dataset.focal);
    btn.classList.toggle('active', f === viewer.focalLengthMm);
  });
}

initCategoryOptions();

const minimap = new SeatMinimap(minimapEl, {
  onSelectSection: (sectionId, category) => {
    const cat = TICKET_CATEGORIES[category];
    const sec = getSectionById(sectionId, category);
    selection = {
      category,
      sectionId: sec.id,
      row: Math.min(sec.rowMax, Math.max(sec.rowMin, cat.defaultRow)),
      seat: Math.round((1 + sec.seatsPerRow) * 0.5),
    };
    scene3d.resetPovLook();
    refreshAll();
  },
});

const scene3d = new StadiumScene3D(viewportEl, {
  onFocalLengthChange: (nextFocal) => {
    viewer = { ...viewer, focalLengthMm: nextFocal };
    refreshAll();
  },
  onPovAnglesChange: (yawDeg) => {
    lastYawOffsetDeg = yawDeg;
    if (cachedSeatPos) {
      minimap.update(selection, cachedSeatPos, lastHfovDeg, yawDeg);
    }
  },
});

function refreshAll(): void {
  selection = clampSelection(selection);
  const seatPos = scene3d.updateState(selection, viewer);
  cachedSeatPos = seatPos;

  populateSectionOptions();
  syncControls(seatPos);

  const aspect = Math.max(1, viewportEl.clientWidth) / Math.max(1, viewportEl.clientHeight);
  const guide = buildConcertDayGuide(seatPos, selection, viewer, aspect);
  lastHfovDeg = guide.hfovDeg;

  seatSummaryPill.textContent = seatPos.labelFormatted;
  minimap.update(selection, seatPos, guide.hfovDeg, lastYawOffsetDeg);

  // Right Panel Hari-H Guide
  const cat = TICKET_CATEGORIES[selection.category];
  gCatBadge.textContent = cat.name.toUpperCase();
  gCatBadge.style.background = cat.colorHex;
  gCatBadge.style.color =
    selection.category === 'cat_4' || selection.category === 'cat_7ab' || selection.category === 'cat_2ab' || selection.category === 'cat_2c'
      ? '#041824'
      : '#ffffff';
  gFacing.textContent = guide.facingLabel;
  gPrice.textContent = cat.priceDisplay;
  gBenefits.textContent = cat.benefits;

  gDistMain.textContent = `±${guide.distMainStageM} m`;
  gDistExt.textContent = `±${guide.distExtendedStageM} m`;
  gDistLed.textContent = `±${guide.distLedM} m`;
  gHeightM.textContent = guide.seatHeightM === 0 ? 'Dasar (+0 m)' : `+${guide.seatHeightM} m`;

  gViewSummary.textContent = guide.viewSummary;
  gObstructionNote.textContent = guide.obstructionNote;
  gObstructionBox.className =
    guide.obstructionStatus === 'clear' ? 'info-box status-clear' : 'info-box status-warn';
  gCrowdNote.textContent = guide.crowdNote;
  gRoofNote.textContent = guide.roofWeatherNote;

  gJisTransport.textContent = guide.jisTransport;
  gJisRamp.textContent = guide.jisRampGate;
  gStairDir.textContent = guide.stairDirection;

  gTipsList.innerHTML = '';
  for (const tip of guide.dayTips) {
    const li = document.createElement('li');
    li.textContent = tip;
    gTipsList.appendChild(li);
  }
}

// Event Listeners
selectCategory.addEventListener('change', () => {
  const nextCatId = selectCategory.value as TicketCategoryId;
  const cat = TICKET_CATEGORIES[nextCatId];
  const sec = getSectionById(cat.defaultSectionId, nextCatId);
  selection = {
    category: nextCatId,
    sectionId: sec.id,
    row: cat.defaultRow,
    seat: Math.round((1 + sec.seatsPerRow) * 0.5),
  };
  scene3d.resetPovLook();
  refreshAll();
});

selectSection.addEventListener('change', () => {
  const sec = getSectionById(selectSection.value, selection.category);
  selection = {
    ...selection,
    sectionId: sec.id,
    row: Math.min(sec.rowMax, Math.max(sec.rowMin, selection.row)),
    seat: Math.round((1 + sec.seatsPerRow) * 0.5),
  };
  scene3d.resetPovLook();
  refreshAll();
});

rangeRow.addEventListener('input', () => {
  selection = { ...selection, row: Number(rangeRow.value) };
  refreshAll();
});

inputRow.addEventListener('change', () => {
  selection = { ...selection, row: Number(inputRow.value) };
  refreshAll();
});

rangeSeat.addEventListener('input', () => {
  selection = { ...selection, seat: Number(rangeSeat.value) };
  refreshAll();
});

inputSeat.addEventListener('change', () => {
  selection = { ...selection, seat: Number(inputSeat.value) };
  refreshAll();
});

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = btn.dataset.preset;
    if (p === 'vip_a') selection = { category: 'vip', sectionId: 'vip_a', row: 4, seat: 12 };
    if (p === 'cat1') selection = { category: 'cat_1', sectionId: 'cat1_center', row: 8, seat: 13 };
    if (p === 'cat2a') selection = { category: 'cat_2ab', sectionId: 'cat2a_102', row: 10, seat: 18 };
    if (p === 'cat2c') selection = { category: 'cat_2c', sectionId: 'cat2c_left', row: 4, seat: 9 };
    if (p === 'cat3') selection = { category: 'cat_3', sectionId: 'cat3_s106', row: 10, seat: 18 };
    if (p === 'cat4') selection = { category: 'cat_4', sectionId: 'cat4_s204', row: 8, seat: 20 };
    if (p === 'cat5') selection = { category: 'cat_5', sectionId: 'cat5_s304', row: 10, seat: 22 };
    if (p === 'cat7a') selection = { category: 'cat_7ab', sectionId: 'cat7a_w301', row: 10, seat: 16 };
    scene3d.resetPovLook();
    refreshAll();
  });
});

selectAtmosphere.addEventListener('change', () => {
  viewer = { ...viewer, atmosphere: selectAtmosphere.value as ConcertAtmosphere };
  refreshAll();
});

selectFormation.addEventListener('change', () => {
  viewer = { ...viewer, stageFormation: selectFormation.value as StageFormation };
  refreshAll();
});

document.querySelectorAll<HTMLButtonElement>('.lens-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    viewer = { ...viewer, focalLengthMm: Number(btn.dataset.focal) };
    refreshAll();
  });
});

rangeFocal.addEventListener('input', () => {
  viewer = { ...viewer, focalLengthMm: Number(rangeFocal.value) };
  refreshAll();
});

rangeHeight.addEventListener('input', () => {
  viewer = { ...viewer, heightCm: Number(rangeHeight.value) };
  refreshAll();
});

selectPosture.addEventListener('change', () => {
  viewer = { ...viewer, posture: selectPosture.value as PostureMode };
  refreshAll();
});

selectFront.addEventListener('change', () => {
  viewer = { ...viewer, frontCrowd: selectFront.value as FrontCrowdMode };
  refreshAll();
});

btnModePov.addEventListener('click', () => {
  btnModePov.classList.add('active');
  btnModeOverview.classList.remove('active');
  scene3d.setMode('pov');
});

btnModeOverview.addEventListener('click', () => {
  btnModeOverview.classList.add('active');
  btnModePov.classList.remove('active');
  scene3d.setMode('overview');
});

btnResetLook.addEventListener('click', () => {
  btnModePov.classList.add('active');
  btnModeOverview.classList.remove('active');
  scene3d.setMode('pov');
  scene3d.resetPovLook();
});

function syncEuphoriaPhaseUi(phase: EuphoriaPhase): void {
  document.querySelectorAll<HTMLButtonElement>('[data-euphoria-phase]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.euphoriaPhase === phase);
  });
  concertAudio.setPhase(phase);
}

btnEuphoria.addEventListener('click', () => {
  const nextActive = !scene3d.isEuphoriaActive();
  if (nextActive) {
    if (viewer.atmosphere === 'soundcheck') {
      viewer = { ...viewer, atmosphere: 'night' };
      selectAtmosphere.value = 'night';
      refreshAll();
    }
    scene3d.setEuphoria(true, syncEuphoriaPhaseUi);
    btnEuphoria.classList.add('active');
    btnEuphoria.textContent = '🔥 Euforia: LIVE';
    euphoriaBar.style.display = 'flex';
  } else {
    scene3d.setEuphoria(false);
    concertAudio.stop();
    btnEuphoriaAudio.classList.remove('active');
    btnEuphoriaAudio.textContent = '🔇 Suara Stadion';
    btnEuphoria.classList.remove('active');
    btnEuphoria.textContent = '🔥 Euforia Konser';
    euphoriaBar.style.display = 'none';
    refreshAll();
  }
});

document.querySelectorAll<HTMLButtonElement>('[data-euphoria-phase]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const phase = btn.dataset.euphoriaPhase as EuphoriaPhase;
    scene3d.setEuphoriaPhase(phase, false);
    syncEuphoriaPhaseUi(phase);
  });
});

btnEuphoriaAudio.addEventListener('click', () => {
  if (concertAudio.isPlaying()) {
    concertAudio.stop();
    btnEuphoriaAudio.classList.remove('active');
    btnEuphoriaAudio.textContent = '🔇 Suara Stadion';
  } else {
    const ok = concertAudio.start(scene3d.getEuphoriaPhase());
    if (ok) {
      btnEuphoriaAudio.classList.add('active');
      btnEuphoriaAudio.textContent = '🔊 Suara Aktif';
    }
  }
});

document.addEventListener('visibilitychange', () => {
  concertAudio.setPaused(document.hidden);
});

btnQuality.addEventListener('click', () => {
  const next = scene3d.getGraphicsQuality() === 'high' ? 'lite' : 'high';
  scene3d.setGraphicsQuality(next);
  btnQuality.textContent = next === 'high' ? '✨ Grafis Tinggi' : '⚡ Mode Ringan';
  btnQuality.classList.toggle('lite-active', next === 'lite');
  refreshAll();
});

btnSnapshot.addEventListener('click', () => {
  if (cachedSeatPos) {
    scene3d.captureSnapshotPng(cachedSeatPos.labelFormatted);
  }
});

// Panel collapse toggles
const panelLeft = document.getElementById('panel-left') as HTMLElement;
const panelRight = document.getElementById('panel-right') as HTMLElement;
const toggleLeft = document.getElementById('toggle-left') as HTMLButtonElement;
const toggleRight = document.getElementById('toggle-right') as HTMLButtonElement;

toggleLeft.addEventListener('click', () => {
  const c = panelLeft.classList.toggle('collapsed');
  toggleLeft.textContent = c ? '+' : '−';
});

toggleRight.addEventListener('click', () => {
  const c = panelRight.classList.toggle('collapsed');
  toggleRight.textContent = c ? '+' : '−';
});

refreshAll();
