import * as THREE from 'three';
import {
  getInlandWaterSurfaceElevation,
  getTerrainRegionName,
  OCEAN_LEVEL,
  RIVER_POINTS,
  sampleTerrain,
  WORLD_AREA_BOUNDS,
} from './terrainField';
import { HELI_MAX_AGL_M } from './helicopterPhysics';
import { HelicopterCockpitTelemetry } from './vehicleTypes';

export interface HelicopterAvionicsSystem {
  group: THREE.Group;
  update: (telemetry: HelicopterCockpitTelemetry, dt: number, force?: boolean) => void;
  /** Exposed for automated headless inspection & telemetry testing */
  getRenderCounts: () => { pfdDraws: number; mfdDraws: number };
  getLastTelemetrySummary: () => {
    speedKmh: number;
    airspeedKnots: number;
    aglRounded: number;
    headingDeg: number;
    rotorPct: number;
    regionName: string;
  };
  dispose: () => void;
}

const WORLD_MIN_X = WORLD_AREA_BOUNDS.minX; // -5000
const WORLD_MAX_X = WORLD_AREA_BOUNDS.maxX; // +5000
const WORLD_MIN_Z = WORLD_AREA_BOUNDS.minZ; // -7500
const WORLD_MAX_Z = WORLD_AREA_BOUNDS.maxZ; // +2500
const WORLD_SPAN_X = WORLD_MAX_X - WORLD_MIN_X; // 10000m
const WORLD_SPAN_Z = WORLD_MAX_Z - WORLD_MIN_Z; // 10000m

const BASE_MAP_PX = 512;
const PFD_W = 512;
const PFD_H = 384;
const MFD_W = 512;
const MFD_H = 384;

// Exact MD-07 Dashboard_Gauges_Screens plane tilt angle in chassis space:
// Top edge (Y=1.4876, Z=2.9476), Bottom edge (Y=1.0744, Z=2.8724) -> tilt ~10.3 deg toward pilot.
const SCREEN_PLANE_CENTER_Y = 1.281;
const SCREEN_PLANE_CENTER_Z = 2.91;
const SCREEN_TILT_RAD = Math.atan2(2.9476 - 2.8724, 1.4876 - 1.0744);

interface MapLandmark {
  name: string;
  x: number;
  z: number;
  color: string;
}

const MAP_LANDMARKS: readonly MapLandmark[] = [
  { name: 'TEST TOWN', x: 0, z: 0, color: '#38bdf8' },
  { name: 'AIRPORT', x: 3050, z: -2500, color: '#facc15' },
  { name: 'COAST CITY', x: 2850, z: -650, color: '#a78bfa' },
  { name: 'W-LAKE', x: -2150, z: -1850, color: '#60a5fa' },
  { name: 'WATERFALL', x: -2430, z: -2640, color: '#22d3ee' },
  { name: 'SUMMIT', x: -250, z: -6200, color: '#e2e8f0' },
  { name: 'HARBOR ISL', x: -500, z: 1850, color: '#34d399' },
  { name: 'C-BRIDGE', x: 0, z: -1324, color: '#fb923c' },
  { name: 'S-ATOLL', x: -1200, z: 5100, color: '#2dd4bf' },
  { name: 'W-ISLE', x: -7600, z: -2100, color: '#4ade80' },
  { name: 'E-BARRIER', x: 7400, z: -1400, color: '#fbbf24' },
  { name: 'N-GLACIER', x: 1200, z: -11500, color: '#f8fafc' },
];

function worldToMapPx(wx: number, wz: number): { mx: number; my: number } {
  const mx = ((wx - WORLD_MIN_X) / WORLD_SPAN_X) * BASE_MAP_PX;
  const my = ((wz - WORLD_MIN_Z) / WORLD_SPAN_Z) * BASE_MAP_PX;
  return { mx, my };
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function buildStaticWorldBaseMap(): HTMLCanvasElement | null {
  const canvas = makeCanvas(BASE_MAP_PX, BASE_MAP_PX);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(BASE_MAP_PX, BASE_MAP_PX);
  const data = img.data;

  // Rasterize 256x256 analytical terrain sample upscaled smoothly? Actually 512x512 = 262k samples?
  // Sample at 256x256 (65k points, ~18ms once at startup) and draw smoothly, then vector-overlay roads/rivers/grid!
  const sampleRes = 256;
  const sampleCanvas = makeCanvas(sampleRes, sampleRes);
  if (!sampleCanvas) return null;
  const sCtx = sampleCanvas.getContext('2d');
  if (!sCtx) return null;
  const sImg = sCtx.createImageData(sampleRes, sampleRes);
  const sData = sImg.data;

  for (let py = 0; py < sampleRes; py++) {
    const wz = WORLD_MIN_Z + ((py + 0.5) / sampleRes) * WORLD_SPAN_Z;
    for (let px = 0; px < sampleRes; px++) {
      const wx = WORLD_MIN_X + ((px + 0.5) / sampleRes) * WORLD_SPAN_X;
      const t = sampleTerrain(wx, wz);
      const inlandWater = getInlandWaterSurfaceElevation(wx, wz);
      const idx = (py * sampleRes + px) * 4;

      let r = 24;
      let g = 52;
      let b = 40;

      const isOcean = t.height < OCEAN_LEVEL - 0.02 && (wz >= -800 || t.coastDist < 0);
      const isInlandWater = inlandWater !== null && t.height < inlandWater - 0.02;

      if (isOcean) {
        const depthT = Math.min(1, Math.max(0, (OCEAN_LEVEL - t.height) / 18));
        r = Math.round(28 - depthT * 18);
        g = Math.round(86 - depthT * 42);
        b = Math.round(132 - depthT * 52);
      } else if (isInlandWater) {
        r = 36;
        g = 118;
        b = 182;
      } else if (t.airportPadMask > 0.55) {
        r = 56;
        g = 62;
        b = 72;
      } else if (t.cityPadMask > 0.45) {
        r = 68;
        g = 72;
        b = 84;
      } else if (t.mountainMask > 0.12) {
        const hT = Math.min(1, Math.max(0, (t.height - 30) / 310));
        r = Math.round(52 + hT * 82);
        g = Math.round(62 + hT * 84);
        b = Math.round(70 + hT * 88);
      } else if (t.aridMask > 0.35) {
        const elev = Math.min(1, Math.max(0, (t.height - 20) / 110));
        r = Math.round(86 + elev * 38);
        g = Math.round(70 + elev * 28);
        b = Math.round(48 + elev * 18);
      } else if (t.wetlandMask > 0.35) {
        r = 28;
        g = 66;
        b = 54;
      } else if (t.forestMask > 0.35) {
        r = 22;
        g = 56;
        b = 34;
      } else {
        const elev = Math.min(1, Math.max(0, t.height / 45));
        r = Math.round(30 + elev * 20);
        g = Math.round(68 + elev * 20);
        b = Math.round(42 + elev * 14);
      }

      // Subtle topographic contour rings every 40m on land
      if (!isOcean && !isInlandWater && t.height > 8) {
        const mod = t.height % 40;
        if (mod < 2.4) {
          r = Math.min(255, r + 14);
          g = Math.min(255, g + 14);
          b = Math.min(255, b + 12);
        }
      }

      sData[idx] = r;
      sData[idx + 1] = g;
      sData[idx + 2] = b;
      sData[idx + 3] = 255;
    }
  }
  sCtx.putImageData(sImg, 0, 0);

  void data;
  void img;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sampleCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);

  // Subtle 2 km tactical grid spanning full 20x20 km bounds
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let km = -8; km <= 8; km += 2) {
    const pX = worldToMapPx(km * 1000, WORLD_MIN_Z).mx;
    ctx.beginPath();
    ctx.moveTo(pX, 0);
    ctx.lineTo(pX, BASE_MAP_PX);
    ctx.stroke();
  }
  for (let kmZ = -12; kmZ <= 6; kmZ += 2) {
    const pY = worldToMapPx(WORLD_MIN_X, kmZ * 1000).my;
    ctx.beginPath();
    ctx.moveTo(0, pY);
    ctx.lineTo(BASE_MAP_PX, pY);
    ctx.stroke();
  }

  // Crisp vector overlay for the river spine
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < RIVER_POINTS.length; i++) {
    const p = worldToMapPx(RIVER_POINTS[i][0], RIVER_POINTS[i][1]);
    if (i === 0) ctx.moveTo(p.mx, p.my);
    else ctx.lineTo(p.mx, p.my);
  }
  ctx.stroke();

  // Airport runway strip (+1980..+4120, Z around -2500)
  const rwyA = worldToMapPx(2150, -2500);
  const rwyB = worldToMapPx(3950, -2500);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(rwyA.mx, rwyA.my);
  ctx.lineTo(rwyB.mx, rwyB.my);
  ctx.stroke();

  // Test Town grid marker ([-112..+112])
  const tt0 = worldToMapPx(-112, -112);
  const tt1 = worldToMapPx(112, 112);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(tt0.mx, tt0.my, Math.max(4, tt1.mx - tt0.mx), Math.max(4, tt1.my - tt0.my));

  // Major highway corridors connecting Test Town -> North Bridge -> City -> Airport
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 1.6;
  const hwPts: Array<[number, number]> = [
    [0, 0],
    [0, -1324],
    [515, -840],
    [2200, -700],
    [3050, -2500],
  ];
  ctx.beginPath();
  hwPts.forEach(([x, z], idx) => {
    const p = worldToMapPx(x, z);
    if (idx === 0) ctx.moveTo(p.mx, p.my);
    else ctx.lineTo(p.mx, p.my);
  });
  ctx.stroke();

  // World playable perimeter frame
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, BASE_MAP_PX - 4, BASE_MAP_PX - 4);

  return canvas;
}

export function createHelicopterAvionics(maxAnisotropy = 4): HelicopterAvionicsSystem {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const pfdCanvas = makeCanvas(PFD_W, PFD_H);
  const mfdCanvas = makeCanvas(MFD_W, MFD_H);
  const baseMapCanvas = buildStaticWorldBaseMap();
  const pfdCtx = pfdCanvas?.getContext('2d') ?? null;
  const mfdCtx = mfdCanvas?.getContext('2d') ?? null;

  let pfdTexture: THREE.CanvasTexture | null = null;
  let mfdTexture: THREE.CanvasTexture | null = null;

  if (pfdCanvas) {
    pfdTexture = new THREE.CanvasTexture(pfdCanvas);
    pfdTexture.colorSpace = THREE.SRGBColorSpace;
    pfdTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    textures.push(pfdTexture);
  }
  if (mfdCanvas) {
    mfdTexture = new THREE.CanvasTexture(mfdCanvas);
    mfdTexture.colorSpace = THREE.SRGBColorSpace;
    mfdTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    textures.push(mfdTexture);
  }

  // Mount dual glass-cockpit screen plane cleanly in front of MD-07 Dashboard_Gauges_Screens
  const screensAnchor = new THREE.Group();
  screensAnchor.position.set(0, SCREEN_PLANE_CENTER_Y, SCREEN_PLANE_CENTER_Z);
  screensAnchor.rotation.order = 'XYZ';
  screensAnchor.rotation.set(SCREEN_TILT_RAD, Math.PI, 0);
  group.add(screensAnchor);

  const pfdMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: pfdTexture ?? undefined,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const mfdMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: mfdTexture ?? undefined,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // Pilot faces +Z; screensAnchor has Ry(PI), so local -X is +X_chassis (Pilot Left), +X is -X_chassis (Center/Right)
  const pfdGeo = trackGeo(new THREE.PlaneGeometry(0.49, 0.34));
  const pfdMesh = new THREE.Mesh(pfdGeo, pfdMat);
  pfdMesh.position.set(-0.305, 0.0, 0.011); // chassis X = +0.305 (directly in front of Pilot at +0.42)
  pfdMesh.castShadow = false;
  pfdMesh.receiveShadow = false;
  pfdMesh.updateMatrix();
  pfdMesh.matrixAutoUpdate = false;
  screensAnchor.add(pfdMesh);

  const mfdGeo = trackGeo(new THREE.PlaneGeometry(0.51, 0.34));
  const mfdMesh = new THREE.Mesh(mfdGeo, mfdMat);
  mfdMesh.position.set(0.245, 0.0, 0.011); // chassis X = -0.245 (Center/Copilot console)
  mfdMesh.castShadow = false;
  mfdMesh.receiveShadow = false;
  mfdMesh.updateMatrix();
  mfdMesh.matrixAutoUpdate = false;
  screensAnchor.add(mfdMesh);

  // Crisp anodized aluminum screen bezel trims (shared material, 1 draw call merged feel)
  const bezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151a22,
      metalness: 0.45,
      roughness: 0.45,
    })
  );
  const buildBezel = (cx: number, w: number, h: number) => {
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.028, h + 0.028, 0.012)), bezelMat);
    frame.position.set(cx, 0, 0.004);
    frame.castShadow = false;
    frame.receiveShadow = false;
    frame.updateMatrix();
    frame.matrixAutoUpdate = false;
    screensAnchor.add(frame);
  };
  buildBezel(-0.305, 0.49, 0.34);
  buildBezel(0.245, 0.51, 0.34);

  let refreshTimer = 0.2;
  let hasDrawnOnce = false;
  let pfdDraws = 0;
  let mfdDraws = 0;
  let cachedRegionX = 999999;
  let cachedRegionZ = 999999;
  let cachedRegionName = 'Central Plains';
  let lastSummary = {
    speedKmh: 0,
    airspeedKnots: 0,
    aglRounded: 0,
    headingDeg: 0,
    rotorPct: 0,
    regionName: cachedRegionName,
  };

  const drawPfd = (t: HelicopterCockpitTelemetry) => {
    if (!pfdCtx) return;
    const ctx = pfdCtx;
    const powered = t.engineState !== 'off' || t.rotorRpm > 0.03;

    ctx.fillStyle = '#060c14';
    ctx.fillRect(0, 0, PFD_W, PFD_H);

    if (!powered) {
      // Cold & dark standby screen with realistic avionics self-test header
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, PFD_W - 20, PFD_H - 20);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MD-07 AVIONICS STANDBY', PFD_W / 2, PFD_H / 2 - 18);
      ctx.fillStyle = '#64748b';
      ctx.font = '14px monospace';
      ctx.fillText('PRESS [E] OR ENGINE BTN TO START', PFD_W / 2, PFD_H / 2 + 12);
      ctx.fillText(
        `ALT ${Math.round(t.altitudeAgl)}M AGL  |  HDG ${String(Math.round(t.headingDeg)).padStart(3, '0')}°`,
        PFD_W / 2,
        PFD_H / 2 + 38
      );
      if (pfdTexture) pfdTexture.needsUpdate = true;
      pfdDraws++;
      return;
    }

    // 1. Center Artificial Horizon (Attitude Indicator)
    const ahX = 96;
    const ahY = 44;
    const ahW = 310;
    const ahH = 258;
    const cx = ahX + ahW / 2;
    const cy = ahY + ahH / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ahX, ahY, ahW, ahH);
    ctx.clip();

    ctx.translate(cx, cy);
    // Roll right (+rollRad) tilts horizon counter-clockwise on PFD
    ctx.rotate(-t.rollRad);
    // Pitch nose-down (+pitchRad) moves horizon UP (-Y on canvas); nose-up moves horizon DOWN
    const pitchPxPerRad = 210;
    const pitchShift = -t.pitchRad * pitchPxPerRad;

    // Sky & ground halves
    ctx.fillStyle = '#145ea8';
    ctx.fillRect(-340, -340 + pitchShift, 680, 340);
    ctx.fillStyle = '#734521';
    ctx.fillRect(-340, pitchShift, 680, 340);

    // Horizon white line
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-260, pitchShift);
    ctx.lineTo(260, pitchShift);
    ctx.stroke();

    // Pitch ladder (-20 to +20 deg)
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'right';
    ctx.lineWidth = 1.6;
    for (let deg = -20; deg <= 20; deg += 5) {
      if (deg === 0) continue;
      const rad = (deg * Math.PI) / 180;
      const ly = pitchShift - rad * pitchPxPerRad;
      const halfSpan = deg % 10 === 0 ? 44 : 22;
      ctx.beginPath();
      ctx.moveTo(-halfSpan, ly);
      ctx.lineTo(halfSpan, ly);
      ctx.stroke();
      if (deg % 10 === 0) {
        ctx.fillText(`${Math.abs(deg)}`, -halfSpan - 5, ly + 4);
      }
    }
    ctx.restore();

    // Roll bank arc at top of Attitude Indicator
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.stroke();
    // Roll pointer triangle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-t.rollRad);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -104);
    ctx.lineTo(-6, -92);
    ctx.lineTo(6, -92);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Fixed Yellow Aircraft Waterline Symbol in center
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy);
    ctx.lineTo(cx - 16, cy);
    ctx.lineTo(cx - 8, cy + 9);
    ctx.moveTo(cx + 46, cy);
    ctx.lineTo(cx + 16, cy);
    ctx.lineTo(cx + 8, cy + 9);
    ctx.moveTo(cx - 3, cy);
    ctx.lineTo(cx + 3, cy);
    ctx.stroke();

    // 2. Top Compass Heading Ribbon
    ctx.fillStyle = '#0b1422';
    ctx.fillRect(ahX, 6, ahW, 34);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(ahX, 6, ahW, 34);

    ctx.save();
    ctx.beginPath();
    ctx.rect(ahX + 2, 6, ahW - 4, 34);
    ctx.clip();
    const pxPerDeg = 4.2;
    const startDeg = Math.floor((t.headingDeg - 42) / 5) * 5;
    const endDeg = Math.ceil((t.headingDeg + 42) / 5) * 5;
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#94a3b8';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    for (let d = startDeg; d <= endDeg; d += 5) {
      const x = cx + (d - t.headingDeg) * pxPerDeg;
      const major = ((d % 10) + 10) % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x, 38);
      ctx.lineTo(x, major ? 28 : 33);
      ctx.stroke();
      if (major) {
        const norm = ((d % 360) + 360) % 360;
        const lbl =
          norm === 0
            ? 'N'
            : norm === 90
              ? 'E'
              : norm === 180
                ? 'S'
                : norm === 270
                  ? 'W'
                  : String(norm).padStart(3, '0');
        ctx.fillText(lbl, x, 22);
      }
    }
    ctx.restore();

    // Heading lubber readout box
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 28, 7, 56, 22);
    ctx.strokeRect(cx - 28, 7, 56, 22);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(t.headingDeg) % 360).padStart(3, '0')}°`, cx, 23);

    // 3. Left Airspeed Vertical Tape (uncapped km/h + knots readout)
    const spdKmh = Math.max(0, t.airspeedMps * 3.6);
    const spdKt = Math.max(0, t.airspeedMps * 1.94384);
    ctx.fillStyle = '#0b1422';
    ctx.fillRect(8, 44, 82, 258);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(8, 44, 82, 258);

    ctx.save();
    ctx.beginPath();
    ctx.rect(8, 44, 82, 258);
    ctx.clip();
    const pxPerKmh = 1.25;
    const minTickSpd = Math.max(0, Math.floor((spdKmh - 120) / 20) * 20);
    const maxTickSpd = Math.ceil((spdKmh + 120) / 20) * 20;
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#64748b';
    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    for (let s = minTickSpd; s <= maxTickSpd; s += 20) {
      const y = cy - (s - spdKmh) * pxPerKmh;
      const major = s % 40 === 0;
      ctx.beginPath();
      ctx.moveTo(major ? 74 : 80, y);
      ctx.lineTo(89, y);
      ctx.stroke();
      if (major) {
        ctx.fillText(String(s), 70, y + 4);
      }
    }
    ctx.restore();

    // Airspeed center readout box
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 1.6;
    ctx.fillRect(6, cy - 17, 82, 34);
    ctx.strokeRect(6, cy - 17, 82, 34);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(spdKmh)), 47, cy + 2);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`${Math.round(spdKt)} KT`, 47, cy + 14);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('IAS KM/H', 49, 32);

    // 4. Right Radar AGL Altitude Tape + VSI Strip
    const agl = Math.max(0, t.altitudeAgl);
    const ceilColor =
      t.ceilingWarning === 'max'
        ? '#ef4444'
        : t.ceilingWarning === 'caution'
          ? '#f59e0b'
          : '#38bdf8';

    ctx.fillStyle = '#0b1422';
    ctx.fillRect(412, 44, 72, 258);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(412, 44, 72, 258);

    ctx.save();
    ctx.beginPath();
    ctx.rect(412, 44, 72, 258);
    ctx.clip();
    const pxPerM = 1.4;
    const minAlt = Math.max(0, Math.floor((agl - 100) / 20) * 20);
    const maxAlt = Math.min(HELI_MAX_AGL_M + 40, Math.ceil((agl + 100) / 20) * 20);
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#64748b';
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    for (let a = minAlt; a <= maxAlt; a += 20) {
      const y = cy - (a - agl) * pxPerM;
      const major = a % 40 === 0;
      ctx.beginPath();
      ctx.moveTo(412, y);
      ctx.lineTo(major ? 426 : 420, y);
      ctx.stroke();
      if (major) {
        ctx.fillText(String(a), 429, y + 4);
      }
    }
    ctx.restore();

    // AGL center box
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = ceilColor;
    ctx.lineWidth = 1.6;
    ctx.fillRect(414, cy - 17, 72, 34);
    ctx.strokeRect(414, cy - 17, 72, 34);
    ctx.fillStyle = ceilColor;
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(agl)}M`, 450, cy + 2);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`MSL ${Math.round(t.altitudeMsl)}`, 450, cy + 14);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('RADAR AGL', 448, 32);

    // VSI thin bar at extreme right (x = 488..504)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(488, 44, 16, 258);
    const vsiNorm = Math.max(-1, Math.min(1, t.verticalSpeedMps / 15));
    const vsiPx = vsiNorm * 116;
    ctx.fillStyle = t.highSinkWarning ? '#ef4444' : vsiNorm >= 0 ? '#22c55e' : '#f59e0b';
    if (vsiPx >= 0) {
      ctx.fillRect(490, cy - vsiPx, 12, vsiPx);
    } else {
      ctx.fillRect(490, cy, 12, -vsiPx);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'right';
    const vsiTxt = `${t.verticalSpeedMps >= 0 ? '+' : ''}${t.verticalSpeedMps.toFixed(1)}`;
    ctx.fillText(vsiTxt, 505, 316);

    // 5. Bottom Engine, Rotor RPM & Master Caution Strip
    ctx.fillStyle = '#0b1422';
    ctx.fillRect(8, 312, PFD_W - 16, 64);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(8, 312, PFD_W - 16, 64);

    const rpmPct = Math.round(t.rotorRpm * 100);
    const rpmOk = rpmPct >= 75;
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ROTOR RPM', 18, 330);
    ctx.fillStyle = rpmOk ? '#4ade80' : '#facc15';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(`${rpmPct}%`, 18, 353);

    // RPM horizontal bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(92, 339, 118, 12);
    ctx.fillStyle = rpmOk ? '#22c55e' : '#f59e0b';
    ctx.fillRect(92, 339, Math.round(1.18 * rpmPct), 12);
    // 75% flight authority tick
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(92 + Math.round(118 * 0.75), 336, 2, 18);

    // Torque / Collective Load
    const trqPct = Math.round(t.collectiveLoad * 100);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('TRQ / COL', 228, 330);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(`${trqPct}%`, 228, 353);

    // Caution / Engine Mode badge
    const modeLabel =
      t.ceilingWarning === 'max'
        ? 'MAX CEIL 1500M'
        : t.highSinkWarning
          ? 'SINK RATE!'
          : t.ceilingWarning === 'caution'
            ? 'CEILING WARN'
            : t.engineState === 'starting'
              ? 'TURBINE START'
              : t.engineState === 'stopping'
                ? 'AUTOROTATE'
                : 'FLIGHT NORMAL';
    const badgeColor =
      t.ceilingWarning === 'max' || t.highSinkWarning
        ? '#ef4444'
        : t.ceilingWarning === 'caution' || t.engineState === 'starting' || t.engineState === 'stopping'
          ? '#f59e0b'
          : '#22c55e';

    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1.6;
    ctx.fillRect(322, 326, 170, 36);
    ctx.strokeRect(322, 326, 170, 36);
    ctx.fillStyle = badgeColor;
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(modeLabel, 407, 349);

    if (pfdTexture) pfdTexture.needsUpdate = true;
    pfdDraws++;
  };

  const drawMfd = (t: HelicopterCockpitTelemetry) => {
    if (!mfdCtx) return;
    const ctx = mfdCtx;
    const powered = t.engineState !== 'off' || t.rotorRpm > 0.03;

    ctx.fillStyle = '#060c14';
    ctx.fillRect(0, 0, MFD_W, MFD_H);

    if (!powered) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, MFD_W - 20, MFD_H - 20);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 19px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GPS MFD // SYSTEMS OFFLINE', MFD_W / 2, MFD_H / 2 - 10);
      ctx.fillStyle = '#64748b';
      ctx.font = '13px monospace';
      ctx.fillText(`SECTOR: ${cachedRegionName.toUpperCase()}`, MFD_W / 2, MFD_H / 2 + 18);
      if (mfdTexture) mfdTexture.needsUpdate = true;
      mfdDraws++;
      return;
    }

    // Left 64% (x=10..332, y=10..374): Rotating Heading-Up 10x10 km GPS Mini-Map
    const mapX = 10;
    const mapY = 10;
    const mapW = 322;
    const mapH = 364;
    const mCx = mapX + mapW / 2;
    const mCy = mapY + mapH * 0.56;

    ctx.save();
    ctx.beginPath();
    ctx.rect(mapX, mapY, mapW, mapH);
    ctx.clip();

    ctx.fillStyle = '#071524';
    ctx.fillRect(mapX, mapY, mapW, mapH);

    const headingRad = (t.headingDeg * Math.PI) / 180;
    const zoomScale = 4.8; // 1 map px = ~39m on 20km map -> 4.8x zoom shows ~2.6km tactical radius clearly!

    if (baseMapCanvas) {
      const heliPx = worldToMapPx(t.worldX, t.worldZ);
      ctx.save();
      ctx.translate(mCx, mCy);
      ctx.rotate(-headingRad);
      ctx.scale(zoomScale, zoomScale);
      ctx.drawImage(baseMapCanvas, -heliPx.mx, -heliPx.my);
      ctx.restore();
    }

    // Range rings (500m & 1000m) centered on helicopter
    const pxPerMeter = (BASE_MAP_PX / WORLD_SPAN_X) * zoomScale;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mCx, mCy, 500 * pxPerMeter, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mCx, mCy, 1000 * pxPerMeter, 0, Math.PI * 2);
    ctx.stroke();

    // Projected landmark blips (upright readable labels in Heading-Up frame!)
    const cosH = Math.cos(-headingRad);
    const sinH = Math.sin(-headingRad);
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < MAP_LANDMARKS.length; i++) {
      const lm = MAP_LANDMARKS[i];
      const dxM = lm.x - t.worldX;
      const dzM = lm.z - t.worldZ;
      const rx = (dxM * cosH - dzM * sinH) * pxPerMeter;
      const ry = (dxM * sinH + dzM * cosH) * pxPerMeter;
      const sx = mCx + rx;
      const sy = mCy + ry;
      if (sx > mapX + 12 && sx < mapX + mapW - 12 && sy > mapY + 30 && sy < mapY + mapH - 12) {
        ctx.fillStyle = lm.color;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillText(lm.name, sx, sy - 6);
      }
    }

    // North indicator needle on compass perimeter
    const northDist = 115;
    const nx = mCx + Math.sin(-headingRad) * northDist;
    const ny = mCy - Math.cos(-headingRad) * northDist;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('N', nx, ny + 3.5);

    // Centered Helicopter Icon (pointing UP = forward flight direction)
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mCx, mCy - 12);
    ctx.lineTo(mCx + 8, mCy + 9);
    ctx.lineTo(mCx, mCy + 4);
    ctx.lineTo(mCx - 8, mCy + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Map top header bar
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(mapX, mapY, mapW, 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('GPS HDG-UP 20x20KM', mapX + 8, mapY + 16);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('RNG 1.0KM', mapX + mapW - 8, mapY + 16);
    ctx.restore();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mapX, mapY, mapW, mapH);

    // Right 35% (x=342..502, y=10..374): Engine / Nav Telemetry Panel
    const pX = 342;
    const pW = 160;
    ctx.fillStyle = '#0b1422';
    ctx.fillRect(pX, 10, pW, 364);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(pX, 10, pW, 364);

    // Circular Rotor RPM Dial
    const dialCx = pX + pW / 2;
    const dialCy = 72;
    const dialR = 38;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    const rpmSweep = Math.PI * 1.5 * Math.max(0, Math.min(1, t.rotorRpm));
    ctx.strokeStyle = t.rotorRpm >= 0.75 ? '#22c55e' : '#f59e0b';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI * 0.75, Math.PI * 0.75 + rpmSweep);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(t.rotorRpm * 100)}%`, dialCx, dialCy + 5);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText('MAIN ROTOR', dialCx, dialCy + 22);

    // Telemetry table lines
    const rows: Array<[string, string, string]> = [
      ['ENG', t.engineState.toUpperCase(), t.engineState === 'running' ? '#4ade80' : '#facc15'],
      ['SRCH', t.searchlightOn ? 'BEAM ON' : 'OFF', t.searchlightOn ? '#38bdf8' : '#64748b'],
      ['GS', `${Math.round(t.airspeedMps * 3.6)} KM/H`, '#38bdf8'],
      ['AGL', `${Math.round(t.altitudeAgl)} M`, t.ceilingWarning === 'none' ? '#f8fafc' : '#f59e0b'],
      ['VSI', `${t.verticalSpeedMps >= 0 ? '+' : ''}${t.verticalSpeedMps.toFixed(1)} M/S`, '#cbd5e1'],
      ['POS X', `${Math.round(t.worldX)} M`, '#94a3b8'],
      ['POS Z', `${Math.round(t.worldZ)} M`, '#94a3b8'],
    ];

    let ryPos = 140;
    for (let i = 0; i < rows.length; i++) {
      const [label, val, col] = rows[i];
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, pX + 10, ryPos);
      ctx.fillStyle = col;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(val, pX + pW - 10, ryPos);
      ryPos += 25;
    }

    // Region name box
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#1e293b';
    ctx.fillRect(pX + 8, 322, pW - 16, 42);
    ctx.strokeRect(pX + 8, 322, pW - 16, 42);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SECTOR', dialCx, 336);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(cachedRegionName.slice(0, 20).toUpperCase(), dialCx, 353);

    if (mfdTexture) mfdTexture.needsUpdate = true;
    mfdDraws++;
  };

  const update = (telemetry: HelicopterCockpitTelemetry, dt: number, force = false) => {
    const speedKmh = Math.round(telemetry.airspeedMps * 3.6);
    const airspeedKnots = Math.round(telemetry.airspeedMps * 1.94384);
    const aglRounded = Math.round(telemetry.altitudeAgl);
    const headingDeg = ((Math.round(telemetry.headingDeg) % 360) + 360) % 360;
    const rotorPct = Math.round(telemetry.rotorRpm * 100);

    if (
      Math.abs(telemetry.worldX - cachedRegionX) > 45 ||
      Math.abs(telemetry.worldZ - cachedRegionZ) > 45
    ) {
      cachedRegionX = telemetry.worldX;
      cachedRegionZ = telemetry.worldZ;
      cachedRegionName = getTerrainRegionName(telemetry.worldX, telemetry.worldZ);
    }

    lastSummary = {
      speedKmh,
      airspeedKnots,
      aglRounded,
      headingDeg,
      rotorPct,
      regionName: cachedRegionName,
    };

    if (!force && !telemetry.isCockpitView && hasDrawnOnce) {
      return;
    }

    refreshTimer += Math.max(0, dt);
    // Throttle live canvas redraws to ~15 Hz (every 66ms) when in cockpit view
    if (!force && hasDrawnOnce && refreshTimer < 0.066) {
      return;
    }
    refreshTimer = 0;
    hasDrawnOnce = true;

    drawPfd(telemetry);
    drawMfd(telemetry);
  };

  return {
    group,
    update,
    getRenderCounts: () => ({ pfdDraws, mfdDraws }),
    getLastTelemetrySummary: () => lastSummary,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
