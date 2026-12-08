import {
  DELAY_TOWERS,
  JIS_DIMENSIONS,
  SECTIONS,
  TICKET_CATEGORIES,
  bowlPointAtOffset,
  type SeatPositionResult,
  type SeatSelection,
  type TicketCategoryId,
} from './stadiumData.ts';

function buildSectorPath(bStart: number, bEnd: number, innerOffset: number, outerOffset: number): string {
  const steps = 10;
  const innerPts: string[] = [];
  const outerPts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const b = bStart + (i / steps) * (bEnd - bStart);
    const pIn = bowlPointAtOffset(b, innerOffset);
    const pOut = bowlPointAtOffset(b, outerOffset);
    innerPts.push(`${pIn.x.toFixed(1)},${pIn.z.toFixed(1)}`);
    outerPts.unshift(`${pOut.x.toFixed(1)},${pOut.z.toFixed(1)}`);
  }
  return `M ${innerPts[0]} L ${innerPts.slice(1).join(' L ')} L ${outerPts.join(' L ')} Z`;
}

export class SeatMinimap {
  private container: HTMLElement;
  private svgEl: SVGSVGElement;
  private fovConeEl: SVGPathElement;
  private seatDotEl: SVGCircleElement;
  private seatPulseEl: SVGCircleElement;
  private sectionEls: { el: SVGElement; sectionId: string; category: TicketCategoryId }[] = [];

  constructor(
    container: HTMLElement,
    callbacks: {
      onSelectSection: (sectionId: string, category: TicketCategoryId) => void;
    }
  ) {
    this.container = container;
    const ns = 'http://www.w3.org/2000/svg';
    this.svgEl = document.createElementNS(ns, 'svg');
    this.svgEl.setAttribute('viewBox', '-108 -96 216 226');
    this.svgEl.classList.add('minimap-svg');

    // Outer JIS stadium bowl silhouette (full closed loop + darkened behind-stage North)
    const outerBg = document.createElementNS(ns, 'path');
    outerBg.setAttribute('d', buildSectorPath(0, 360, -2, 53));
    outerBg.setAttribute('fill', '#091b28');
    outerBg.setAttribute('stroke', '#1e3a52');
    outerBg.setAttribute('stroke-width', '1.4');
    this.svgEl.appendChild(outerBg);

    // Pitch outline
    const pitchOutline = document.createElementNS(ns, 'path');
    pitchOutline.setAttribute('d', buildSectorPath(0, 360, -1, 0.2));
    pitchOutline.setAttribute('fill', '#0c2334');
    pitchOutline.setAttribute('stroke', '#1e3a52');
    pitchOutline.setAttribute('stroke-width', '0.8');
    this.svgEl.appendChild(pitchOutline);

    // Draw Tribune Sections (Tier 1, Tier 2, Tier 3)
    const offsetMap = {
      tier_1: [1.0, 17.5] as const,
      tier_2: [19.0, 31.0] as const,
      tier_3: [32.8, 51.5] as const,
    };

    for (const sec of SECTIONS) {
      if (sec.bearingStartDeg === undefined || sec.bearingEndDeg === undefined) continue;
      const cat = TICKET_CATEGORIES[sec.category];
      if (cat.kind !== 'tier_1' && cat.kind !== 'tier_2' && cat.kind !== 'tier_3') continue;
      const [r0, r1] = offsetMap[cat.kind];

      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', buildSectorPath(sec.bearingStartDeg, sec.bearingEndDeg, r0, r1));
      p.setAttribute('fill', cat.colorHex);
      p.setAttribute('fill-opacity', '0.84');
      p.setAttribute('stroke', '#041824');
      p.setAttribute('stroke-width', '1.1');
      p.style.cursor = 'pointer';
      p.addEventListener('click', () => callbacks.onSelectSection(sec.id, sec.category));

      const title = document.createElementNS(ns, 'title');
      title.textContent = `${cat.name} • ${sec.name}`;
      p.appendChild(title);
      this.svgEl.appendChild(p);
      this.sectionEls.push({ el: p, sectionId: sec.id, category: sec.category });

      // Crisp short label in section midpoint
      const midB = (sec.bearingStartDeg + sec.bearingEndDeg) * 0.5;
      const midR = (r0 + r1) * 0.5;
      const pt = bowlPointAtOffset(midB, midR);
      const lbl = document.createElementNS(ns, 'text');
      lbl.setAttribute('x', pt.x.toFixed(1));
      lbl.setAttribute('y', (pt.z + 2.2).toFixed(1));
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('font-size', cat.kind === 'tier_3' ? '5.4' : '4.8');
      lbl.setAttribute('font-weight', '800');
      lbl.setAttribute('fill', sec.category === 'cat_4' || sec.category === 'cat_7ab' ? '#041824' : '#ffffff');
      lbl.setAttribute('pointer-events', 'none');
      lbl.textContent = sec.shortLabel.replace(' • ', ' ');
      this.svgEl.appendChild(lbl);
    }

    // Floor Sections: VIP A/B, CAT 1, CAT 2C
    for (const sec of SECTIONS) {
      if (sec.xMin === undefined || sec.xMax === undefined || sec.zMin === undefined || sec.zMax === undefined) {
        continue;
      }
      const cat = TICKET_CATEGORIES[sec.category];
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', String(sec.xMin));
      rect.setAttribute('y', String(sec.zMin));
      rect.setAttribute('width', String(sec.xMax - sec.xMin));
      rect.setAttribute('height', String(sec.zMax - sec.zMin));
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', cat.colorHex);
      rect.setAttribute('fill-opacity', '0.88');
      rect.setAttribute('stroke', '#041824');
      rect.setAttribute('stroke-width', '1.0');
      rect.style.cursor = 'pointer';
      rect.addEventListener('click', () => callbacks.onSelectSection(sec.id, sec.category));

      const title = document.createElementNS(ns, 'title');
      title.textContent = `${cat.name} • ${sec.name}`;
      rect.appendChild(title);
      this.svgEl.appendChild(rect);
      this.sectionEls.push({ el: rect, sectionId: sec.id, category: sec.category });

      const lbl = document.createElementNS(ns, 'text');
      lbl.setAttribute('x', ((sec.xMin + sec.xMax) * 0.5).toFixed(1));
      lbl.setAttribute('y', ((sec.zMin + sec.zMax) * 0.5 + 2.0).toFixed(1));
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('font-size', '5.0');
      lbl.setAttribute('font-weight', '800');
      lbl.setAttribute('fill', sec.category === 'cat_2c' ? '#041824' : '#ffffff');
      lbl.setAttribute('pointer-events', 'none');
      lbl.textContent = sec.shortLabel;
      this.svgEl.appendChild(lbl);
    }

    // Main Stage + Extended BLOOD SAGA Thrust & Diamond Wings
    const mainStage = document.createElementNS(ns, 'rect');
    mainStage.setAttribute('x', '-23');
    mainStage.setAttribute('y', '-51');
    mainStage.setAttribute('width', '46');
    mainStage.setAttribute('height', '16');
    mainStage.setAttribute('rx', '2');
    mainStage.setAttribute('fill', '#334155');
    mainStage.setAttribute('stroke', '#e2e8f0');
    mainStage.setAttribute('stroke-width', '0.9');
    mainStage.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(mainStage);

    const stageTxt = document.createElementNS(ns, 'text');
    stageTxt.setAttribute('x', '0');
    stageTxt.setAttribute('y', '-41');
    stageTxt.setAttribute('text-anchor', 'middle');
    stageTxt.setAttribute('font-size', '6.5');
    stageTxt.setAttribute('font-weight', '800');
    stageTxt.setAttribute('fill', '#f8fafc');
    stageTxt.setAttribute('pointer-events', 'none');
    stageTxt.textContent = 'STAGE';
    this.svgEl.appendChild(stageTxt);

    // Thrust & Extended Diamond Stage
    const extStage = document.createElementNS(ns, 'path');
    extStage.setAttribute(
      'd',
      'M -2.2,-35 L 2.2,-35 L 2.2,-15 L 15.5,-11.5 L 15.5,-8.5 L 5.5,-8.5 L 0,-2 L -5.5,-8.5 L -15.5,-8.5 L -15.5,-11.5 L -2.2,-15 Z'
    );
    extStage.setAttribute('fill', '#475569');
    extStage.setAttribute('stroke', '#ef4444');
    extStage.setAttribute('stroke-width', '0.8');
    extStage.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(extStage);

    // FOH Box
    const foh = JIS_DIMENSIONS.fohBounds;
    const fohRect = document.createElementNS(ns, 'rect');
    fohRect.setAttribute('x', String(foh.xMin));
    fohRect.setAttribute('y', String(foh.zMin));
    fohRect.setAttribute('width', String(foh.xMax - foh.xMin));
    fohRect.setAttribute('height', String(foh.zMax - foh.zMin));
    fohRect.setAttribute('rx', '1.8');
    fohRect.setAttribute('fill', '#334155');
    fohRect.setAttribute('stroke', '#94a3b8');
    fohRect.setAttribute('stroke-width', '0.9');
    fohRect.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(fohRect);

    const fohTxt = document.createElementNS(ns, 'text');
    fohTxt.setAttribute('x', '0');
    fohTxt.setAttribute('y', String((foh.zMin + foh.zMax) * 0.5 + 2.2));
    fohTxt.setAttribute('text-anchor', 'middle');
    fohTxt.setAttribute('font-size', '5.5');
    fohTxt.setAttribute('font-weight', '800');
    fohTxt.setAttribute('fill', '#f8fafc');
    fohTxt.setAttribute('pointer-events', 'none');
    fohTxt.textContent = 'FOH';
    this.svgEl.appendChild(fohTxt);

    // 4 Delay Towers with crisp '+' cross icons matching official poster
    for (const dt of DELAY_TOWERS) {
      const box = document.createElementNS(ns, 'rect');
      box.setAttribute('x', (dt.x - 2.4).toFixed(1));
      box.setAttribute('y', (dt.z - 2.4).toFixed(1));
      box.setAttribute('width', '4.8');
      box.setAttribute('height', '4.8');
      box.setAttribute('rx', '0.8');
      box.setAttribute('fill', '#1e293b');
      box.setAttribute('stroke', '#f8fafc');
      box.setAttribute('stroke-width', '0.7');
      box.setAttribute('pointer-events', 'none');
      this.svgEl.appendChild(box);

      const plus = document.createElementNS(ns, 'text');
      plus.setAttribute('x', dt.x.toFixed(1));
      plus.setAttribute('y', (dt.z + 1.8).toFixed(1));
      plus.setAttribute('text-anchor', 'middle');
      plus.setAttribute('font-size', '5.5');
      plus.setAttribute('font-weight', '900');
      plus.setAttribute('fill', '#fde047');
      plus.setAttribute('pointer-events', 'none');
      plus.textContent = '+';
      this.svgEl.appendChild(plus);
    }

    // Compass labels
    const compass: [string, number, number][] = [
      ['▲ UTARA (STAGE)', 0, -83],
      ['SELATAN', 0, 123],
      ['BARAT', -95, 4],
      ['TIMUR', 95, 4],
    ];
    for (const [label, x, y] of compass) {
      const cTxt = document.createElementNS(ns, 'text');
      cTxt.setAttribute('x', String(x));
      cTxt.setAttribute('y', String(y));
      cTxt.setAttribute('text-anchor', 'middle');
      cTxt.setAttribute('font-size', '6.2');
      cTxt.setAttribute('font-weight', '800');
      cTxt.setAttribute('fill', '#cbd5e1');
      cTxt.setAttribute('pointer-events', 'none');
      cTxt.textContent = label;
      this.svgEl.appendChild(cTxt);
    }

    // FOV Cone
    this.fovConeEl = document.createElementNS(ns, 'path');
    this.fovConeEl.setAttribute('fill', 'rgba(250, 204, 21, 0.30)');
    this.fovConeEl.setAttribute('stroke', 'rgba(250, 204, 21, 0.90)');
    this.fovConeEl.setAttribute('stroke-width', '1.0');
    this.fovConeEl.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(this.fovConeEl);

    // Active Seat Dot
    this.seatPulseEl = document.createElementNS(ns, 'circle');
    this.seatPulseEl.setAttribute('r', '6.8');
    this.seatPulseEl.setAttribute('fill', 'rgba(250, 204, 21, 0.36)');
    this.seatPulseEl.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(this.seatPulseEl);

    this.seatDotEl = document.createElementNS(ns, 'circle');
    this.seatDotEl.setAttribute('r', '3.4');
    this.seatDotEl.setAttribute('fill', '#facc15');
    this.seatDotEl.setAttribute('stroke', '#041824');
    this.seatDotEl.setAttribute('stroke-width', '1.2');
    this.seatDotEl.setAttribute('pointer-events', 'none');
    this.svgEl.appendChild(this.seatDotEl);

    this.container.appendChild(this.svgEl);
  }

  public update(
    sel: SeatSelection,
    seatPos: SeatPositionResult,
    hfovDeg: number,
    yawOffsetDeg = 0
  ): void {
    for (const s of this.sectionEls) {
      const isSelected = s.sectionId === sel.sectionId;
      const isSameCat = s.category === sel.category;
      s.el.setAttribute('fill-opacity', isSelected ? '1' : isSameCat ? '0.88' : '0.68');
      s.el.setAttribute('stroke', isSelected ? '#facc15' : '#041824');
      s.el.setAttribute('stroke-width', isSelected ? '2.2' : '1.0');
    }

    const ex = seatPos.eye.x;
    const ez = seatPos.eye.z;
    this.seatDotEl.setAttribute('cx', ex.toFixed(1));
    this.seatDotEl.setAttribute('cy', ez.toFixed(1));
    this.seatPulseEl.setAttribute('cx', ex.toFixed(1));
    this.seatPulseEl.setAttribute('cy', ez.toFixed(1));

    // Aim toward stage midpoint (0, -28) adjusted by yawOffsetDeg
    const targetX = 0;
    const targetZ = -28;
    const baseAngle = Math.atan2(targetZ - ez, targetX - ex);
    const lookAngle = baseAngle - (yawOffsetDeg * Math.PI) / 180;
    const halfFov = ((Math.min(100, hfovDeg) * 0.5) * Math.PI) / 180;
    const coneLen = Math.min(82, Math.max(24, Math.hypot(targetX - ex, targetZ - ez)));

    const x1 = ex + Math.cos(lookAngle - halfFov) * coneLen;
    const z1 = ez + Math.sin(lookAngle - halfFov) * coneLen;
    const x2 = ex + Math.cos(lookAngle + halfFov) * coneLen;
    const z2 = ez + Math.sin(lookAngle + halfFov) * coneLen;

    this.fovConeEl.setAttribute(
      'd',
      `M ${ex.toFixed(1)},${ez.toFixed(1)} L ${x1.toFixed(1)},${z1.toFixed(1)} L ${x2.toFixed(1)},${z2.toFixed(1)} Z`
    );
  }
}
