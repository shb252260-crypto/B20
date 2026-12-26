import * as THREE from 'three';
import { CharacterMovementProfile, PlayerCharacterId, PlayerRig } from './playerTypes';
import { createRileyCharacter } from './rileyModel';
import { createCharacterAnimator } from './characterKinematics';

export type { PlayerCharacterId, PlayerRig };

export const MALE_MOVEMENT_PROFILE: CharacterMovementProfile = {
  walkSpeed: 1.62, // ~5.8 km/h natural confident male walk
  runSpeed: 4.85, // ~17.5 km/h athletic sustained run
  walkStepLength: 0.8,
  runStepLength: 1.5,
  armSwingScale: 1.0,
  walkTorsoLean: 0.045,
  runTorsoLean: 0.22,
  pelvisSwayScale: 0.85,
  torsoTwistFactor: 0.085,
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 12, 20, 0.56)');
  grad.addColorStop(0.55, 'rgba(8, 12, 20, 0.22)');
  grad.addColorStop(1, 'rgba(8, 12, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoolSuitTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#15181e';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const diag = ((x + y) % 6 === 0 ? 5 : 0) + (((x * 13 + y * 29) % 7) - 3);
      const v = 20 + diag;
      ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createHairTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#121215';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2000; i++) {
    const x = (i * 43) % size;
    const y = (i * 89) % size;
    const shade = 12 + ((i * 19) % 24);
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade + 3})`;
    ctx.fillRect(x, y, 2, 10 + (i % 8));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * High-detail 512x512 cylindrical-wrapped facial & head skin texture.
 * With CanvasTexture flipY=true and head geometry UV (u, 1 - v):
 *   - canvasY = 0 (v = 0, uv_v = 1) -> Crown / Hairline (TOP of head)
 *   - canvasY = 0.25*h -> Forehead (ABOVE eyes)
 *   - canvasY = 0.45*h -> Eyebrows & Eye sockets
 *   - canvasY = 0.56*h -> Nose bridge & nostrils
 *   - canvasY = 0.69*h -> Lips & mustache stubble
 *   - canvasY = 0.84*h -> Chin & jawline stubble (BELOW mouth)
 *   - u = 0.5 -> Front center (+Z); u < 0.24 or u > 0.76 -> Back of head (uniform hair/skin, ZERO facial features)
 */
function createFaceSkinTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base warm natural skin tone gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#c28966');
  baseGrad.addColorStop(0.32, '#cf9773');
  baseGrad.addColorStop(0.68, '#c9906c');
  baseGrad.addColorStop(1, '#b17a59');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle natural cheek warmth
  for (const cxRatio of [0.405, 0.595]) {
    const cg = ctx.createRadialGradient(w * cxRatio, h * 0.55, 4, w * cxRatio, h * 0.55, 34);
    cg.addColorStop(0, 'rgba(182, 108, 86, 0.22)');
    cg.addColorStop(1, 'rgba(182, 108, 86, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, w, h);
  }

  // Hairline crown & back-of-head dark hair (strictly TOP and BACK only, leaving clean forehead)
  ctx.fillStyle = '#141418';
  ctx.fillRect(0, 0, w, h * 0.21);
  // Natural rounded hairline peak over forehead
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.21);
  ctx.quadraticCurveTo(w * 0.36, h * 0.26, w * 0.5, h * 0.24);
  ctx.quadraticCurveTo(w * 0.64, h * 0.26, w * 0.78, h * 0.21);
  ctx.lineTo(w * 0.78, h * 0.16);
  ctx.lineTo(w * 0.22, h * 0.16);
  ctx.closePath();
  ctx.fill();

  // Back of head hair coverage down to nape (u < 0.23 and u > 0.77)
  ctx.fillRect(0, 0, w * 0.23, h * 0.73);
  ctx.fillRect(w * 0.77, 0, w * 0.23, h * 0.73);

  // Tapered neat sideburns in front of ears
  for (const [x0, x1] of [
    [w * 0.24, w * 0.285],
    [w * 0.76, w * 0.715],
  ]) {
    ctx.fillStyle = 'rgba(22, 20, 22, 0.72)';
    ctx.beginPath();
    ctx.moveTo(x0, h * 0.33);
    ctx.lineTo(x1, h * 0.42);
    ctx.lineTo(x1 + (x0 - x1) * 0.45, h * 0.57);
    ctx.lineTo(x0, h * 0.57);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle jaw, chin & upper-lip stubble shading matching Reference Close-Up
  for (let i = 0; i < 2400; i++) {
    const sx = w * 0.31 + ((i * 73) % Math.floor(w * 0.38));
    const sy = h * 0.62 + ((i * 137) % Math.floor(h * 0.27));
    const dx = (sx - w * 0.5) / (w * 0.19);
    const dy = (sy - h * 0.76) / (h * 0.14);
    if (dx * dx + dy * dy < 1.0 && !(sy > h * 0.66 && sy < h * 0.72 && Math.abs(dx) < 0.28)) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(28, 22, 20, 0.26)' : 'rgba(38, 28, 24, 0.14)';
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  // Mustache stubble band (strictly between nose at 0.58 and lips at 0.69)
  for (let i = 0; i < 300; i++) {
    const sx = w * 0.44 + ((i * 31) % Math.floor(w * 0.12));
    const sy = h * 0.625 + ((i * 19) % 12);
    ctx.fillStyle = 'rgba(24, 18, 16, 0.32)';
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }

  // Subtle eye-socket ambient shading & eyebrow pigment (3D eyeballs/lids/brows align directly over these)
  const eyeY = h * 0.47;
  for (const side of [-1, 1]) {
    const ex = w * 0.5 + side * (w * 0.062);

    const sock = ctx.createRadialGradient(ex, eyeY - 2, 3, ex, eyeY, 24);
    sock.addColorStop(0, 'rgba(96, 54, 36, 0.34)');
    sock.addColorStop(1, 'rgba(96, 54, 36, 0)');
    ctx.fillStyle = sock;
    ctx.fillRect(ex - 26, eyeY - 22, 52, 38);

    // Subtle crisp dark eyebrow backing
    ctx.fillStyle = '#171313';
    ctx.beginPath();
    ctx.moveTo(ex - side * 15, eyeY - 17);
    ctx.quadraticCurveTo(ex, eyeY - 24, ex + side * 16, eyeY - 15);
    ctx.lineTo(ex + side * 14, eyeY - 10);
    ctx.quadraticCurveTo(ex, eyeY - 17, ex - side * 15, eyeY - 11);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle nose bridge highlight & nostril shadows (3D nose sits directly over this)
  ctx.fillStyle = 'rgba(242, 198, 168, 0.2)';
  ctx.fillRect(w * 0.491, h * 0.46, w * 0.018, h * 0.12);
  ctx.fillStyle = 'rgba(104, 58, 40, 0.44)';
  ctx.beginPath();
  ctx.ellipse(w * 0.483, h * 0.59, 4.2, 2.5, 0.2, 0, Math.PI * 2);
  ctx.ellipse(w * 0.517, h * 0.59, 4.2, 2.5, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Natural lips (below nose, above chin)
  ctx.fillStyle = '#99594c';
  ctx.beginPath();
  ctx.moveTo(w * 0.448, h * 0.688);
  ctx.quadraticCurveTo(w * 0.48, h * 0.672, w * 0.5, h * 0.68);
  ctx.quadraticCurveTo(w * 0.52, h * 0.672, w * 0.552, h * 0.688);
  ctx.quadraticCurveTo(w * 0.5, h * 0.695, w * 0.448, h * 0.688);
  ctx.fill();

  ctx.fillStyle = '#b46f5e';
  ctx.beginPath();
  ctx.moveTo(w * 0.454, h * 0.691);
  ctx.quadraticCurveTo(w * 0.5, h * 0.716, w * 0.546, h * 0.691);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(72, 34, 28, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(w * 0.446, h * 0.689);
  ctx.quadraticCurveTo(w * 0.5, h * 0.693, w * 0.554, h * 0.689);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an organic multi-section lofted mesh along Y with outward normals.
 */
function createLoftedGeometry(
  rings: Array<{ y: number; rx: number; rz: number; offZ?: number }>,
  radialSegments = 16
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = rings.length;
  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, ringCount - 1);
    const offZ = ring.offZ ?? 0;

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const theta = u * Math.PI * 2;
      const x = Math.sin(theta) * ring.rx;
      const z = Math.cos(theta) * ring.rz + offZ;
      positions.push(x, ring.y, z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegments + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an anatomical sculpted head geometry with cranial dome, forehead,
 * eye-socket recesses, brow ridge, cheekbones, and tapered jawline/chin.
 * CRITICAL: UV v is stored as (1 - v) so CanvasTexture (flipY=true) maps
 * top-of-canvas (hair/forehead) to top-of-head (+Y) and chin to bottom!
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const segU = 32;
  const segV = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = crown (+Y), 1 = chin/neck bottom (-Y)
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // u=0.5 -> +Z front face
      const theta = (u - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Cranium base ellipsoid (~22.6cm height, ~16cm width, ~19.4cm depth)
      let x = sinP * sinT * 0.08;
      let y = cosP * 0.113 + 0.156;
      let z = sinP * cosT * 0.097;

      // Sculpted lower jaw & chin taper (v > 0.52)
      if (v > 0.52) {
        const jawT = Math.min(1, (v - 0.52) / 0.44);
        const frontMask = Math.max(0, cosT);
        x *= 1.0 - jawT * 0.36;
        z += frontMask * jawT * 0.015 - Math.max(0, -cosT) * jawT * 0.028;
      }

      // Sculpted front facial contours (+Z hemisphere): brow ridge, eye sockets, cheekbones, lip/chin relief
      if (cosT > 0.35) {
        const frontWeight = (cosT - 0.35) / 0.65;
        // Brow ridge (v ~ 0.39..0.44)
        if (v >= 0.37 && v <= 0.45) {
          const browBell = Math.sin(((v - 0.37) / 0.08) * Math.PI);
          z += frontWeight * browBell * 0.0065;
        }
        // Subtle eye socket recesses centered at u = 0.5 ± 0.062, v = 0.47
        const duEye = Math.min(Math.abs(u - 0.438), Math.abs(u - 0.562));
        const dvEye = Math.abs(v - 0.475);
        if (duEye < 0.036 && dvEye < 0.045) {
          const sockAmt = (1 - duEye / 0.036) * (1 - dvEye / 0.045);
          z -= sockAmt * 0.006;
        }
        // Cheekbone prominence (v ~ 0.52..0.60, slightly off-center)
        if (v >= 0.50 && v <= 0.62 && Math.abs(sinT) > 0.18 && Math.abs(sinT) < 0.65) {
          z += frontWeight * 0.0045;
        }
        // Subtle mouth/lip mound (v ~ 0.66..0.72, center front)
        if (v >= 0.66 && v <= 0.72 && Math.abs(u - 0.5) < 0.055) {
          const lipBell = Math.sin(((v - 0.66) / 0.06) * Math.PI) * (1 - Math.abs(u - 0.5) / 0.055);
          z += lipBell * 0.0055;
        }
      }

      positions.push(x, y, z);
      // 1 - v keeps crown at canvas Y=0 (uv_v=1) and chin at canvas Y=h (uv_v=0)
      uvs.push(u, 1 - v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createPlayerCharacter(
  characterId: PlayerCharacterId = 'male_suit'
): PlayerRig {
  if (characterId === 'riley_kano') {
    return createRileyCharacter();
  }
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Materials matching Reference Sheets (IMG-20261206-WA6176 & IMG-20261206-WA9790)
  const faceTex = createFaceSkinTexture();
  textures.push(faceTex);

  const woolTex = createWoolSuitTexture();
  textures.push(woolTex);

  const hairTex = createHairTexture();
  textures.push(hairTex);

  const faceSkinMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.54,
      metalness: 0.02,
    })
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcc936e,
      roughness: 0.54,
      metalness: 0.02,
    })
  );

  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hairTex,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.05,
    })
  );

  const scleraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 0.24,
      metalness: 0.02,
    })
  );

  const irisMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x331c11,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    })
  );

  const pupilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090808,
      roughness: 0.15,
    })
  );

  const blazerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: woolTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.06,
    })
  );

  const trousersMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: woolTex,
      color: 0xf4f6f8,
      roughness: 0.82,
      metalness: 0.04,
    })
  );

  const blackShirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.66,
      metalness: 0.06,
    })
  );

  const beltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f1115,
      roughness: 0.3,
      metalness: 0.14,
    })
  );

  const buckleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.94,
    })
  );

  const leatherShoeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111318,
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    })
  );

  const shoeSoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090a0d,
      roughness: 0.85,
      metalness: 0.05,
    })
  );

  const sockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.88,
    })
  );

  const nailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfbaaa,
      roughness: 0.42,
      metalness: 0.04,
    })
  );

  // Ground contact shadow
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.92, 0.92)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Root body hierarchy (Total standing height = ~1.78m, 7.5 heads tall)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // 1. Pelvis, Waist & Belt with Silver Buckle (y = 0.94m)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.94, 0);
  bodyGroup.add(pelvis);

  const hipMesh = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.095, rx: 0.162, rz: 0.118, offZ: -0.004 },
          { y: 0.0, rx: 0.162, rz: 0.12, offZ: -0.003 },
          { y: 0.085, rx: 0.148, rz: 0.107, offZ: 0 },
        ],
        20
      )
    ),
    trousersMat
  );
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  const beltMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.149, 0.151, 0.036, 18)),
    beltMat
  );
  beltMesh.scale.set(1.02, 1, 0.74);
  beltMesh.position.y = 0.076;
  pelvis.add(beltMesh);

  const beltBuckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.046, 0.038, 0.018)),
    buckleMat
  );
  beltBuckle.position.set(0, 0.076, 0.113);
  pelvis.add(beltBuckle);

  // 2. Muscular Bodybuilder V-Taper Blazer Torso & Black Dress Shirt
  const torso = new THREE.Group();
  torso.position.set(0, 0.088, 0);
  pelvis.add(torso);

  // Broad muscular chest, wide lats, defined tapered athletic waist, and clean armhole clearance
  const jacketTorso = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.145, rx: 0.166, rz: 0.118, offZ: -0.005 },
          { y: 0.04, rx: 0.15, rz: 0.109, offZ: 0.002 },
          { y: 0.19, rx: 0.188, rz: 0.132, offZ: 0.011 },
          { y: 0.33, rx: 0.214, rz: 0.148, offZ: 0.014 },
          { y: 0.42, rx: 0.216, rz: 0.136, offZ: 0.005 },
          { y: 0.478, rx: 0.092, rz: 0.082, offZ: -0.003 },
        ],
        22
      )
    ),
    blazerMat
  );
  jacketTorso.castShadow = true;
  jacketTorso.receiveShadow = true;
  torso.add(jacketTorso);

  // Broad muscular trapezius & structured shoulder yoke
  const shoulderBridge = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.068, 0.31, 8, 16)),
    blazerMat
  );
  shoulderBridge.rotation.z = Math.PI / 2;
  shoulderBridge.position.set(0, 0.42, -0.002);
  shoulderBridge.scale.set(0.94, 1, 1.12);
  shoulderBridge.castShadow = true;
  torso.add(shoulderBridge);

  // Trapezius slope rising cleanly from broad shoulders into the thick athletic neck
  const trapYoke = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: 0.42, rx: 0.155, rz: 0.096, offZ: -0.008 },
          { y: 0.468, rx: 0.112, rz: 0.084, offZ: -0.005 },
          { y: 0.492, rx: 0.076, rz: 0.074, offZ: -0.002 },
        ],
        16
      )
    ),
    blazerMat
  );
  trapYoke.castShadow = true;
  torso.add(trapYoke);

  // Black buttoned dress shirt V-front contoured smoothly to the fuller pectoral chest
  const shirtVFront = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: 0.15, rx: 0.062, rz: 0.042, offZ: 0.098 },
          { y: 0.25, rx: 0.076, rz: 0.052, offZ: 0.104 },
          { y: 0.34, rx: 0.09, rz: 0.058, offZ: 0.108 },
          { y: 0.43, rx: 0.084, rz: 0.05, offZ: 0.09 },
          { y: 0.476, rx: 0.068, rz: 0.044, offZ: 0.036 },
        ],
        14
      )
    ),
    blackShirtMat
  );
  torso.add(shirtVFront);

  const shirtCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.076, 0.086, 0.058, 14)),
    blackShirtMat
  );
  shirtCollar.position.set(0, 0.49, 0.002);
  torso.add(shirtCollar);

  // Structured crisp shirt collar points on front
  for (const side of [-1, 1]) {
    const collarPoint = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.044, 0.048, 0.012)),
      blackShirtMat
    );
    collarPoint.position.set(side * 0.037, 0.474, 0.07);
    collarPoint.rotation.y = side * 0.34;
    collarPoint.rotation.z = side * -0.45;
    torso.add(collarPoint);
  }

  // Blazer notched lapels (left & right sculpted ExtrudeGeometry) hugging fuller chest
  const lapelShape = new THREE.Shape();
  lapelShape.moveTo(0, 0);
  lapelShape.lineTo(0.035, 0.12);
  lapelShape.lineTo(0.052, 0.15);
  lapelShape.lineTo(0.036, 0.175);
  lapelShape.lineTo(0.056, 0.21);
  lapelShape.lineTo(0.022, 0.29);
  lapelShape.lineTo(-0.012, 0.28);
  lapelShape.lineTo(-0.016, 0.02);
  lapelShape.closePath();

  const lapelGeo = trackGeo(
    new THREE.ExtrudeGeometry(lapelShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );

  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(lapelGeo, blazerMat);
    lapel.position.set(side * 0.028, 0.18, 0.142);
    lapel.scale.x = side;
    lapel.rotation.y = side * 0.24;
    lapel.rotation.x = -0.1;
    torso.add(lapel);
  }

  // Left chest welt pocket detail flush against contoured pectoral
  const weltPocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.072, 0.014, 0.01)),
    beltMat
  );
  weltPocket.position.set(0.108, 0.32, 0.155);
  weltPocket.rotation.y = 0.36;
  weltPocket.rotation.z = 0.05;
  torso.add(weltPocket);

  // 2 Blazer buttons + 3 shirt buttons flush to sculpted torso profile
  for (const [by, bz] of [
    [0.14, 0.135],
    [0.04, 0.114],
  ]) {
    const jBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 10)),
      beltMat
    );
    jBtn.rotation.x = Math.PI / 2;
    jBtn.position.set(0, by, bz);
    torso.add(jBtn);
  }
  for (const [sy, sz] of [
    [0.425, 0.137],
    [0.335, 0.163],
    [0.245, 0.151],
  ]) {
    const sBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.007, 8)),
      beltMat
    );
    sBtn.rotation.x = Math.PI / 2;
    sBtn.position.set(0, sy, sz);
    torso.add(sBtn);
  }

  // 3. Realistic Human Head (CORRECTLY ORIENTED: Forehead > Eyes > Nose > Mouth > Chin), 3D Facial Features & Layered Short Black Hair
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.49, 0);
  torso.add(headGroup);

  // Thick strong athletic neck rooted cleanly inside collar (-0.03 .. +0.095)
  const neck = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.03, rx: 0.077, rz: 0.074 },
          { y: 0.035, rx: 0.065, rz: 0.064 },
          { y: 0.095, rx: 0.06, rz: 0.062 },
        ],
        16
      )
    ),
    skinMat
  );
  neck.castShadow = true;
  headGroup.add(neck);

  // Sculpted UV-mapped anatomical head (crown at y=0.269, eyes at y=0.164, nose 0.16..0.13, lips 0.094, chin 0.050)
  const headMesh = new THREE.Mesh(trackGeo(createSculptedHeadGeometry()), faceSkinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // 3D Sculpted Eyes, Eyelids & Eyebrows positioned cleanly at FRONT (+Z) below forehead
  for (const side of [-1, 1]) {
    const eyeX = side * 0.03;
    const eyeY = 0.164;
    const eyeZ = 0.084;

    const eyeball = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0115, 12, 10)),
      scleraMat
    );
    eyeball.scale.set(1.12, 0.72, 0.68);
    eyeball.position.set(eyeX, eyeY, eyeZ);
    headGroup.add(eyeball);

    const iris = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0066, 10, 8)),
      irisMat
    );
    iris.scale.set(1, 1, 0.55);
    iris.position.set(eyeX, eyeY, eyeZ + 0.0058);
    headGroup.add(iris);

    const pupil = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0035, 8, 8)),
      pupilMat
    );
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(eyeX, eyeY, eyeZ + 0.0078);
    headGroup.add(pupil);

    // Subtle upper eyelid arch
    const upperLid = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.012, 0.0022, 6, 12, Math.PI)),
      skinMat
    );
    upperLid.position.set(eyeX, eyeY + 0.001, eyeZ + 0.0025);
    upperLid.rotation.x = 0.2;
    headGroup.add(upperLid);

    // Sculpted 3D Dark Eyebrow strictly ABOVE eye (y = 0.184)
    const brow = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0032, 0.022, 4, 6)),
      hairMat
    );
    brow.position.set(eyeX, 0.184, 0.089);
    brow.rotation.z = Math.PI / 2 + side * -0.1;
    brow.rotation.y = side * -0.22;
    headGroup.add(brow);
  }

  // Sculpted 3D Nose Bridge, Tip & Nostrils (strictly BELOW eyes, ABOVE mouth)
  const noseProfile = new THREE.Shape();
  noseProfile.moveTo(0, 0.028);
  noseProfile.lineTo(0.019, -0.011);
  noseProfile.lineTo(0.015, -0.021);
  noseProfile.lineTo(0, -0.018);
  noseProfile.closePath();
  const noseGeo = trackGeo(
    new THREE.ExtrudeGeometry(noseProfile, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  noseGeo.rotateY(-Math.PI / 2);
  const noseMesh = new THREE.Mesh(noseGeo, skinMat);
  noseMesh.position.set(0.007, 0.145, 0.09);
  headGroup.add(noseMesh);

  // Subtle nasal alae / nostrils
  for (const side of [-1, 1]) {
    const nostrilWing = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0068, 8, 8)),
      skinMat
    );
    nostrilWing.scale.set(0.85, 0.72, 0.95);
    nostrilWing.position.set(side * 0.0085, 0.131, 0.094);
    headGroup.add(nostrilWing);
  }

  // Sculpted Ears on LEFT (+X) and RIGHT (-X) sides of head
  for (const side of [-1, 1]) {
    const earOuter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.021, 10, 8)), skinMat);
    earOuter.scale.set(0.42, 1.18, 0.72);
    earOuter.position.set(side * 0.08, 0.15, -0.006);
    earOuter.rotation.y = side * -0.2;
    headGroup.add(earOuter);
  }

  // Short, Neat, Dark Black Textured Hair (sculpted crown + side/back fade, forehead stays clear!)
  const hairCrownCap = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(0.088, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)
    ),
    hairMat
  );
  hairCrownCap.position.set(0, 0.172, -0.012);
  hairCrownCap.rotation.x = -0.32; // tilted slightly back so forehead remains open and visible
  hairCrownCap.scale.set(0.96, 1.24, 1.12);
  hairCrownCap.castShadow = true;
  headGroup.add(hairCrownCap);

  // Natural textured top hair volume wave (matching Reference Sheet HAIR TOP & SIDE)
  const hairTopVolume = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: 0.0, rx: 0.072, rz: 0.086, offZ: 0 },
          { y: 0.018, rx: 0.068, rz: 0.082, offZ: 0.004 },
          { y: 0.032, rx: 0.044, rz: 0.056, offZ: 0.006 },
        ],
        16
      )
    ),
    hairMat
  );
  hairTopVolume.position.set(0.004, 0.244, 0.002);
  hairTopVolume.rotation.set(0.12, 0.14, -0.08);
  hairTopVolume.castShadow = true;
  headGroup.add(hairTopVolume);

  // Clean tapered back nape coverage
  const hairNape = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(0.074, 0.06, 0.082, 14, 1, false, Math.PI * 0.55, Math.PI * 0.9)
    ),
    hairMat
  );
  hairNape.position.set(0, 0.142, -0.028);
  headGroup.add(hairNape);

  // 4. Muscular Athletic Articulated Arms + Full Deltoid Shoulder Caps + Realistic 5-Finger Human Hands
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.236, 0.412, -0.001);
    torso.add(shoulder);

    // Broad capped deltoid sleeve head for seamless full-DOF rotation with chest/lats clearance
    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 14, 12)),
      blazerMat
    );
    shoulderCap.scale.set(1.06, 1.04, 1.08);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    // Sculpted upper arm sleeve showing fuller muscular bicep & tricep peak
    const upperSleeve = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.275, rx: 0.051, rz: 0.054 },
            { y: -0.155, rx: 0.065, rz: 0.07, offZ: -0.001 },
            { y: -0.065, rx: 0.067, rz: 0.071 },
            { y: 0.0, rx: 0.065, rz: 0.067 },
          ],
          16
        )
      ),
      blazerMat
    );
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.275, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.052, 12, 10)),
      blazerMat
    );
    elbow.add(elbowCap);

    // Muscular forearm taper from upper brachioradialis to crisp tailored cuff
    const lowerSleeve = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.232, rx: 0.041, rz: 0.044 },
            { y: -0.1, rx: 0.056, rz: 0.06 },
            { y: 0.0, rx: 0.053, rz: 0.055 },
          ],
          16
        )
      ),
      blazerMat
    );
    lowerSleeve.castShadow = true;
    elbow.add(lowerSleeve);

    // Subtle cuff buttons on outer blazer sleeve
    for (let cb = 0; cb < 3; cb++) {
      const cuffBtn = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.005, 8)),
        beltMat
      );
      cuffBtn.rotation.z = Math.PI / 2;
      cuffBtn.position.set(side * 0.041, -0.205 + cb * 0.016, -0.015);
      elbow.add(cuffBtn);
    }

    // Black dress shirt cuff peeking cleanly from sleeve
    const shirtCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.037, 0.036, 0.022, 12)),
      blackShirtMat
    );
    shirtCuff.scale.set(0.94, 1, 1.08);
    shirtCuff.position.y = -0.24;
    elbow.add(shirtCuff);

    // Wrist & Realistic 5-Finger Hand (matching HANDS reference)
    const wrist = new THREE.Group();
    wrist.position.set(0, -0.25, 0);
    elbow.add(wrist);

    const wristMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.025, 0.027, 0.024, 10)),
      skinMat
    );
    wristMesh.scale.set(0.8, 1, 1.08);
    wristMesh.position.y = -0.01;
    wrist.add(wristMesh);

    // Sculpted palm with natural metacarpal arch
    const palm = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.074, rx: 0.014, rz: 0.036 },
            { y: -0.036, rx: 0.017, rz: 0.038 },
            { y: 0.0, rx: 0.014, rz: 0.031 },
          ],
          12
        )
      ),
      skinMat
    );
    palm.position.y = -0.015;
    palm.castShadow = true;
    wrist.add(palm);

    // Opposable 2-segment Thumb (forward/inner side)
    const thumbProximal = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0082, 0.022, 4, 8)),
      skinMat
    );
    thumbProximal.position.set(-side * 0.01, -0.048, 0.035);
    thumbProximal.rotation.x = -0.46;
    thumbProximal.rotation.z = side * -0.18;
    wrist.add(thumbProximal);

    const thumbDistal = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.007, 0.018, 4, 8)),
      skinMat
    );
    thumbDistal.position.set(-side * 0.013, -0.072, 0.048);
    thumbDistal.rotation.x = -0.28;
    thumbDistal.rotation.z = side * -0.12;
    wrist.add(thumbDistal);

    const thumbNail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004, 0.009, 0.008)),
      nailMat
    );
    thumbNail.position.set(side * -0.007, -0.082, 0.053);
    wrist.add(thumbNail);

    // 4 Individual Tapered Fingers (Index, Middle, Ring, Little) with relaxed curl + clean dorsal nails
    const fingerSpecs = [
      { z: 0.025, len: 0.048, rad: 0.0073 },
      { z: 0.0085, len: 0.053, rad: 0.0075 },
      { z: -0.0085, len: 0.049, rad: 0.0071 },
      { z: -0.025, len: 0.039, rad: 0.0063 },
    ];
    for (const f of fingerSpecs) {
      const knuckle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(f.rad * 1.05, 6, 6)),
        skinMat
      );
      knuckle.position.set(0, -0.088, f.z);
      wrist.add(knuckle);

      const finger = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(f.rad, f.len, 4, 8)),
        skinMat
      );
      finger.position.set(-side * 0.003, -0.09 - f.len * 0.5, f.z);
      finger.rotation.z = side * -0.08;
      wrist.add(finger);

      const nail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0035, 0.009, f.rad * 1.15)),
        nailMat
      );
      nail.position.set(side * (f.rad * 0.58) - side * 0.004, -0.09 - f.len * 0.94, f.z);
      wrist.add(nail);
    }

    return { shoulder, elbow, wrist };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // 5. Athletic Tailored Trousers (Stronger Quads & Calves) & Black Leather Oxford Dress Shoes (sole flush at y = 0.00)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.104, -0.045, 0);
    pelvis.add(hip);

    const hipCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.083, 12, 10)),
      trousersMat
    );
    hipCap.scale.set(1.0, 1.0, 1.05);
    hip.add(hipCap);

    // Defined muscular quadriceps & hamstring sweep
    const thigh = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.425, rx: 0.063, rz: 0.066 },
            { y: -0.24, rx: 0.08, rz: 0.087, offZ: 0.004 },
            { y: -0.09, rx: 0.086, rz: 0.091, offZ: 0.002 },
            { y: 0.0, rx: 0.085, rz: 0.089 },
          ],
          16
        )
      ),
      trousersMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.425, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.065, 12, 10)),
      trousersMat
    );
    knee.add(kneeCap);

    // Stronger gastrocnemius calf contour
    const shin = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.375, rx: 0.05, rz: 0.054 },
            { y: -0.21, rx: 0.061, rz: 0.067, offZ: -0.005 },
            { y: -0.105, rx: 0.066, rz: 0.072, offZ: -0.006 },
            { y: 0.0, rx: 0.064, rz: 0.066 },
          ],
          16
        )
      ),
      trousersMat
    );
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.39, 0);
    knee.add(ankle);

    // Dark dress sock ankle connector (y: -0.04 .. +0.025)
    const sockBridge = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.042, 0.065, 12)),
      sockMat
    );
    sockBridge.position.set(0, -0.008, 0);
    ankle.add(sockBridge);

    // Sculpted Black Leather Lace-Up Oxford Dress Shoe resting at local y = -0.080 (0.94 - 0.045 - 0.425 - 0.39 - 0.080 = 0.00m!)
    const shoeUpper = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.068, rx: 0.046, rz: 0.094, offZ: 0.044 },
            { y: -0.036, rx: 0.044, rz: 0.09, offZ: 0.04 },
            { y: -0.004, rx: 0.038, rz: 0.054, offZ: 0.008 },
          ],
          14
        )
      ),
      leatherShoeMat
    );
    shoeUpper.castShadow = true;
    ankle.add(shoeUpper);

    // Sleek rounded Oxford toe cap
    const toeCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.042, 12, 10)),
      leatherShoeMat
    );
    toeCap.scale.set(1.0, 0.52, 1.58);
    toeCap.position.set(0, -0.049, 0.134);
    toeCap.castShadow = true;
    ankle.add(toeCap);

    // Subtle lace-up eyestay tongue & 3 crisp horizontal lace bars
    for (let l = 0; l < 3; l++) {
      const lace = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.032, 0.005, 0.006)),
        shoeSoleMat
      );
      lace.position.set(0, -0.017 - l * 0.008, 0.06 + l * 0.016);
      lace.rotation.x = 0.42;
      ankle.add(lace);
    }

    const shoeSole = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.088, 0.014, 0.242)),
      shoeSoleMat
    );
    shoeSole.position.set(0, -0.073, 0.067);
    ankle.add(shoeSole);

    const shoeHeel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.082, 0.018, 0.072)),
      shoeSoleMat
    );
    shoeHeel.position.set(0, -0.071, -0.02);
    ankle.add(shoeHeel);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  const animator = createCharacterAnimator(
    {
      bodyGroup,
      pelvis,
      torso,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      shadowDisc,
    },
    {
      standingHeight: 1.78,
      baseBodyScale: 1.0,
      upperArmLen: 0.275,
      forearmToPalmLen: 0.28,
      shoulderRestOutZ: 0.14,
      torsoTwistFactor: MALE_MOVEMENT_PROFILE.torsoTwistFactor,
      strideLenScale: 1.0,
      movementProfile: MALE_MOVEMENT_PROFILE,
    }
  );

  // Initialize neutral stance with outward arm clearance
  animator.setSeatedPose(false);

  return {
    characterId,
    root,
    movementProfile: MALE_MOVEMENT_PROFILE,
    setSeatedPose: animator.setSeatedPose,
    setInteractionPose: animator.setInteractionPose,
    setCustomPose: animator.setCustomPose,
    getRigSnapshot: () => ({
      characterId,
      standingHeight: 1.78,
      pelvis,
      torso,
      headGroup,
      leftShoulder: leftArm.shoulder,
      rightShoulder: rightArm.shoulder,
      leftElbow: leftArm.elbow,
      rightElbow: rightArm.elbow,
      leftWrist: leftArm.wrist,
      rightWrist: rightArm.wrist,
      leftHip: leftLeg.hip,
      rightHip: rightLeg.hip,
      leftKnee: leftLeg.knee,
      rightKnee: rightLeg.knee,
      leftAnkle: leftLeg.ankle,
      rightAnkle: rightLeg.ankle,
    }),
    updateAnimation: animator.updateAnimation,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
