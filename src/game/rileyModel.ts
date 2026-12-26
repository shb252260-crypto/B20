import * as THREE from 'three';
import { CharacterMovementProfile, PlayerRig } from './playerTypes';
import { createCharacterAnimator } from './characterKinematics';

export const RILEY_MOVEMENT_PROFILE: CharacterMovementProfile = {
  walkSpeed: 1.48, // ~5.3 km/h natural poised female walk
  runSpeed: 4.35, // ~15.7 km/h athletic female run
  walkStepLength: 0.72,
  runStepLength: 1.35,
  armSwingScale: 0.94,
  walkTorsoLean: 0.035,
  runTorsoLean: 0.19,
  pelvisSwayScale: 1.15,
  torsoTwistFactor: 0.095,
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 12, 20, 0.54)');
  grad.addColorStop(0.55, 'rgba(8, 12, 20, 0.2)');
  grad.addColorStop(1, 'rgba(8, 12, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDenimTexture(
  baseHex: string,
  washedFade: boolean
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const baseColor = new THREE.Color(baseHex);
  const r0 = Math.round(baseColor.r * 255);
  const g0 = Math.round(baseColor.g * 255);
  const b0 = Math.round(baseColor.b * 255);

  // Diagonal cotton denim twill weave + subtle stonewashed grain
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const twill = ((x + y) % 8 < 4 ? 1 : -1) * (washedFade ? 7 : 5);
      const grain = (((x * 17 + y * 31) % 11) - 5) * 1.4;
      const wash = washedFade
        ? Math.sin((x / size) * Math.PI) * Math.sin((y / size) * Math.PI) * 18
        : Math.sin((y / size) * Math.PI) * 8;
      const r = THREE.MathUtils.clamp(Math.round(r0 + twill + grain + wash * 0.85), 0, 255);
      const g = THREE.MathUtils.clamp(Math.round(g0 + twill + grain + wash * 0.92), 0, 255);
      const b = THREE.MathUtils.clamp(Math.round(b0 + twill + grain + wash), 0, 255);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle amber-gold denim seam topstitching strips along edges
  ctx.strokeStyle = washedFade ? 'rgba(196, 152, 92, 0.48)' : 'rgba(204, 154, 78, 0.56)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

function createRibbedCottonTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 0, size, size);

  // Fine vertical knitted ribs matching Reference Inset 4 (White Ribbed Top)
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? '#e4e8ee' : '#fafbfc';
    ctx.fillRect(x, 0, 2, size);
  }
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(205, 212, 222, 0.16)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createRileyHairTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Rich dark brown-black hair base with glossy chestnut-espresso strands
  ctx.fillStyle = '#1b1411';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 37) % size;
    const y = (i * 83) % size;
    const shade = 20 + ((i * 23) % 26);
    ctx.fillStyle = `rgb(${shade + 8}, ${shade + 1}, ${Math.max(10, shade - 3)})`;
    ctx.fillRect(x, y, 1.8, 12 + (i % 10));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * High-detail 512x512 cylindrical-wrapped facial & head skin texture for Riley Kano.
 * With CanvasTexture flipY=true and head geometry UV (u, 1 - v):
 *   - canvasY = 0 (v = 0, uv_v = 1) -> Crown / Hairline (TOP of head)
 *   - canvasY = 0.25*h -> Clean Female Forehead (ABOVE eyes)
 *   - canvasY = 0.45*h -> Arched Dark-Brown Eyebrows & Eyelashes
 *   - canvasY = 0.56*h -> Soft Blush, Delicate Freckles & Slim Nose
 *   - canvasY = 0.69*h -> Soft Pink-Coral Glossed Smiling Lips
 *   - canvasY = 0.84*h -> Tapered Oval Female Chin (BELOW mouth)
 *   - u = 0.5 -> Front center (+Z); u < 0.24 or u > 0.76 -> Back of head (uniform dark hair/nape, ZERO facial features)
 */
function createRileyFaceTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm, smooth sunlit natural skin tone gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#d7a080');
  baseGrad.addColorStop(0.35, '#e4ae8d');
  baseGrad.addColorStop(0.7, '#dda584');
  baseGrad.addColorStop(1, '#c88e6e');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft warm peach-rose cheek blush
  for (const cxRatio of [0.402, 0.598]) {
    const blush = ctx.createRadialGradient(w * cxRatio, h * 0.57, 3, w * cxRatio, h * 0.57, 34);
    blush.addColorStop(0, 'rgba(216, 108, 100, 0.3)');
    blush.addColorStop(1, 'rgba(216, 108, 100, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(0, 0, w, h);
  }

  // Delicate subtle freckles across upper cheeks & nose bridge (matching Reference Inset 1)
  ctx.fillStyle = 'rgba(138, 78, 56, 0.24)';
  for (let i = 0; i < 42; i++) {
    const fx = w * (0.41 + ((i * 29) % 180) * 0.001);
    const fy = h * (0.545 + ((i * 17) % 45) * 0.001);
    ctx.beginPath();
    ctx.arc(fx, fy, 1.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark brown-black hair crown & center-parted front hairline
  ctx.fillStyle = '#1b1411';
  ctx.fillRect(0, 0, w, h * 0.205);

  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.205);
  ctx.quadraticCurveTo(w * 0.36, h * 0.255, w * 0.494, h * 0.22);
  ctx.lineTo(w * 0.5, h * 0.205);
  ctx.lineTo(w * 0.506, h * 0.22);
  ctx.quadraticCurveTo(w * 0.64, h * 0.255, w * 0.78, h * 0.205);
  ctx.lineTo(w * 0.78, h * 0.15);
  ctx.lineTo(w * 0.22, h * 0.15);
  ctx.closePath();
  ctx.fill();

  // Back of head pulled-up hair coverage (u < 0.23 and u > 0.77)
  ctx.fillRect(0, 0, w * 0.23, h * 0.72);
  ctx.fillRect(w * 0.77, 0, w * 0.23, h * 0.72);

  // Soft side temple hair edges
  for (const [x0, x1] of [
    [w * 0.23, w * 0.278],
    [w * 0.77, w * 0.722],
  ]) {
    ctx.fillStyle = 'rgba(28, 20, 17, 0.85)';
    ctx.beginPath();
    ctx.moveTo(x0, h * 0.28);
    ctx.lineTo(x1, h * 0.4);
    ctx.lineTo(x0, h * 0.54);
    ctx.closePath();
    ctx.fill();
  }

  // Eye socket soft warm shading, crisp lash shadow & arched eyebrows
  const eyeY = h * 0.475;
  for (const side of [-1, 1]) {
    const ex = w * 0.5 + side * (w * 0.06);

    const sock = ctx.createRadialGradient(ex, eyeY - 2, 2, ex, eyeY, 22);
    sock.addColorStop(0, 'rgba(128, 72, 54, 0.26)');
    sock.addColorStop(1, 'rgba(128, 72, 54, 0)');
    ctx.fillStyle = sock;
    ctx.fillRect(ex - 24, eyeY - 20, 48, 36);

    // Subtle feminine arched dark-brown eyebrow backing
    ctx.fillStyle = '#241814';
    ctx.beginPath();
    ctx.moveTo(ex - side * 14, eyeY - 17);
    ctx.quadraticCurveTo(ex + side * 2, eyeY - 25, ex + side * 16, eyeY - 16);
    ctx.lineTo(ex + side * 15, eyeY - 13);
    ctx.quadraticCurveTo(ex + side * 2, eyeY - 21, ex - side * 14, eyeY - 13);
    ctx.closePath();
    ctx.fill();
  }

  // Slim nose bridge highlight & soft nostrils
  ctx.fillStyle = 'rgba(255, 224, 202, 0.26)';
  ctx.fillRect(w * 0.493, h * 0.46, w * 0.014, h * 0.11);
  ctx.fillStyle = 'rgba(132, 76, 56, 0.36)';
  ctx.beginPath();
  ctx.ellipse(w * 0.486, h * 0.59, 3.2, 2.0, 0.2, 0, Math.PI * 2);
  ctx.ellipse(w * 0.514, h * 0.59, 3.2, 2.0, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Soft natural pink-coral glossed smiling lips (below nose, above chin)
  ctx.fillStyle = '#bd6864';
  ctx.beginPath();
  ctx.moveTo(w * 0.452, h * 0.686);
  ctx.quadraticCurveTo(w * 0.482, h * 0.67, w * 0.5, h * 0.679);
  ctx.quadraticCurveTo(w * 0.518, h * 0.67, w * 0.548, h * 0.686);
  ctx.quadraticCurveTo(w * 0.5, h * 0.695, w * 0.452, h * 0.686);
  ctx.fill();

  ctx.fillStyle = '#d47c77';
  ctx.beginPath();
  ctx.moveTo(w * 0.457, h * 0.689);
  ctx.quadraticCurveTo(w * 0.5, h * 0.718, w * 0.543, h * 0.689);
  ctx.closePath();
  ctx.fill();

  // Subtle confident smile line & lip gloss highlight
  ctx.strokeStyle = 'rgba(108, 46, 44, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.45, h * 0.687);
  ctx.quadraticCurveTo(w * 0.5, h * 0.694, w * 0.55, h * 0.687);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 232, 230, 0.38)';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.701, 10, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createLoftedGeometry(
  rings: Array<{ y: number; rx: number; rz: number; offX?: number; offZ?: number }>,
  radialSegments = 16
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = rings.length;
  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, ringCount - 1);
    const offX = ring.offX ?? 0;
    const offZ = ring.offZ ?? 0;

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const theta = u * Math.PI * 2;
      const x = Math.sin(theta) * ring.rx + offX;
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
 * Builds an anatomical sculpted oval female head geometry.
 * CRITICAL: UV v is stored as (1 - v) so CanvasTexture (flipY=true) maps
 * top-of-canvas (hair/forehead) to crown (+Y) and chin to bottom (-Y).
 */
function createRileySculptedHeadGeometry(): THREE.BufferGeometry {
  const segU = 32;
  const segV = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = crown (+Y), 1 = chin bottom (-Y)
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // u=0.5 -> +Z front face
      const theta = (u - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Refined oval female cranium (~21.2cm height, ~14.4cm width, ~17.8cm depth)
      let x = sinP * sinT * 0.072;
      let y = cosP * 0.106 + 0.148;
      let z = sinP * cosT * 0.089;

      // Soft tapered oval female jawline & delicate chin (v > 0.52)
      if (v > 0.52) {
        const jawT = Math.min(1, (v - 0.52) / 0.44);
        const frontMask = Math.max(0, cosT);
        x *= 1.0 - jawT * 0.44;
        z += frontMask * jawT * 0.012 - Math.max(0, -cosT) * jawT * 0.026;
      }

      // Soft feminine facial contours (+Z hemisphere)
      if (cosT > 0.35) {
        const frontWeight = (cosT - 0.35) / 0.65;
        // Gentle brow arch
        if (v >= 0.38 && v <= 0.45) {
          const browBell = Math.sin(((v - 0.38) / 0.07) * Math.PI);
          z += frontWeight * browBell * 0.0042;
        }
        // Eye socket recesses centered at u = 0.5 ± 0.06, v = 0.475
        const duEye = Math.min(Math.abs(u - 0.44), Math.abs(u - 0.56));
        const dvEye = Math.abs(v - 0.475);
        if (duEye < 0.035 && dvEye < 0.044) {
          const sockAmt = (1 - duEye / 0.035) * (1 - dvEye / 0.044);
          z -= sockAmt * 0.0055;
        }
        // Soft sculpted cheekbones
        if (v >= 0.5 && v <= 0.61 && Math.abs(sinT) > 0.18 && Math.abs(sinT) < 0.62) {
          z += frontWeight * 0.005;
        }
        // Lip contour mound
        if (v >= 0.66 && v <= 0.72 && Math.abs(u - 0.5) < 0.05) {
          const lipBell = Math.sin(((v - 0.66) / 0.06) * Math.PI) * (1 - Math.abs(u - 0.5) / 0.05);
          z += lipBell * 0.005;
        }
      }

      positions.push(x, y, z);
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

/**
 * Creates Riley Kano — 23-year-old Street-Smart Navigator (167 cm / 5'6").
 * Matches A–Z specification and reference sheet:
 * - Light-blue faded open denim jacket (4 buttons, 2 chest pockets)
 * - White fitted ribbed round-neck inner top
 * - Dark-blue slim-fit 5-pocket jeans
 * - White low-top sneakers with laces and rubber soles (flush at y = 0.000m)
 * - High ponytail dark brown-black hair + loose face-framing strands
 * - Small gold hoop earrings
 * - Toggleable black-framed sunglasses (on top of head by default, wearable over eyes)
 * - Anatomical 5-finger hands + seamless joints
 */
export function createRileyCharacter(): PlayerRig {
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

  const faceTex = createRileyFaceTexture();
  textures.push(faceTex);

  const hairTex = createRileyHairTexture();
  textures.push(hairTex);

  const lightDenimTex = createDenimTexture('#577ea6', true);
  textures.push(lightDenimTex);

  const darkJeansTex = createDenimTexture('#263d5c', false);
  textures.push(darkJeansTex);

  const ribbedTopTex = createRibbedCottonTexture();
  textures.push(ribbedTopTex);

  const faceSkinMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.5,
      metalness: 0.02,
    })
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfa786,
      roughness: 0.5,
      metalness: 0.02,
    })
  );

  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hairTex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.06,
    })
  );

  const hairTieMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161416,
      roughness: 0.85,
    })
  );

  const scleraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6f8fa,
      roughness: 0.22,
      metalness: 0.02,
    })
  );

  const irisMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x422214,
      roughness: 0.1,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
    })
  );

  const pupilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090808,
      roughness: 0.14,
    })
  );

  const lashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x120d0b,
      roughness: 0.65,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeac25a,
      roughness: 0.2,
      metalness: 0.92,
    })
  );

  const frameMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111216,
      roughness: 0.18,
      metalness: 0.15,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    })
  );

  const lensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x12151c,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.84,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    })
  );

  const lightDenimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: lightDenimTex,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.03,
    })
  );

  const darkJeansMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: darkJeansTex,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
    })
  );

  const stitchAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb98548,
      roughness: 0.72,
    })
  );

  const metalButtonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.24,
      metalness: 0.88,
    })
  );

  const whiteRibbedMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ribbedTopTex,
      color: 0xffffff,
      roughness: 0.76,
      metalness: 0.02,
    })
  );

  const sneakerLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f6f9,
      roughness: 0.36,
      metalness: 0.04,
    })
  );

  const sneakerSoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3e7ee,
      roughness: 0.72,
      metalness: 0.02,
    })
  );

  const sockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8ecf2,
      roughness: 0.85,
    })
  );

  const nailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1c7bb,
      roughness: 0.36,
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
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.84, 0.84)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Root body hierarchy (Total standing height = 1.670m / 167 cm)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // 1. Pelvis & Mid-Rise 5-Pocket Dark Blue Denim Jeans (y = 0.875m)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.875, 0);
  bodyGroup.add(pelvis);

  const hipMesh = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.095, rx: 0.15, rz: 0.106, offZ: -0.004 },
          { y: -0.01, rx: 0.152, rz: 0.109, offZ: -0.006 },
          { y: 0.068, rx: 0.132, rz: 0.094, offZ: -0.002 },
        ],
        18
      )
    ),
    darkJeansMat
  );
  hipMesh.castShadow = true;
  hipMesh.receiveShadow = true;
  pelvis.add(hipMesh);

  // Jeans structured waistband + silver fly button + 5 belt loops
  const jeansWaistband = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.136, 0.141, 0.036, 18)),
    darkJeansMat
  );
  jeansWaistband.scale.set(1.0, 1, 0.71);
  jeansWaistband.position.set(0, 0.056, -0.002);
  pelvis.add(jeansWaistband);

  const flyButton = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.007, 10)),
    metalButtonMat
  );
  flyButton.rotation.x = Math.PI / 2;
  flyButton.position.set(0, 0.058, 0.097);
  pelvis.add(flyButton);

  // Belt loops around waistband
  for (const angle of [-2.45, -1.3, 0.45, 1.3, 2.45]) {
    const loop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.011, 0.038, 0.007)),
      darkJeansMat
    );
    loop.position.set(Math.sin(angle) * 0.136, 0.056, Math.cos(angle) * 0.098 - 0.002);
    loop.rotation.y = angle;
    pelvis.add(loop);
  }

  // Front curved pocket trim + small coin pocket on right hip
  for (const side of [-1, 1]) {
    const fPocket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.044, 0.005, 0.006)),
      stitchAccentMat
    );
    fPocket.position.set(side * 0.088, 0.036, 0.085);
    fPocket.rotation.z = side * 0.42;
    fPocket.rotation.y = side * 0.55;
    pelvis.add(fPocket);
  }
  const coinPocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.024, 0.006)),
    darkJeansMat
  );
  coinPocket.position.set(-0.086, 0.028, 0.083);
  coinPocket.rotation.y = -0.58;
  pelvis.add(coinPocket);

  // Two classic back patch pockets (matching Reference Back View)
  for (const side of [-1, 1]) {
    const backPocket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.068, 0.076, 0.008)),
      darkJeansMat
    );
    backPocket.position.set(side * 0.064, -0.012, -0.106);
    backPocket.rotation.y = side * -0.22;
    backPocket.rotation.x = 0.08;
    pelvis.add(backPocket);
  }

  // 2. Slim Athletic Torso: Natural Waist + White Fitted Ribbed Top + Open Light-Blue Denim Jacket
  const torso = new THREE.Group();
  torso.position.set(0, 0.07, 0);
  pelvis.add(torso);

  // Subtle ~2.5 cm natural waist/navel transition directly above jeans waistband (visible through open jacket center)
  const midriff = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.01, rx: 0.128, rz: 0.091, offZ: -0.002 },
          { y: 0.042, rx: 0.123, rz: 0.088, offZ: 0 },
        ],
        16
      )
    ),
    skinMat
  );
  torso.add(midriff);

  // White fitted ribbed round-neck inner top (from natural waist up to neckline)
  const innerTop = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: 0.034, rx: 0.126, rz: 0.09, offZ: 0 },
          { y: 0.16, rx: 0.124, rz: 0.092, offZ: 0.003 },
          { y: 0.27, rx: 0.142, rz: 0.112, offZ: 0.014 },
          { y: 0.36, rx: 0.156, rz: 0.102, offZ: 0.004 },
          { y: 0.42, rx: 0.136, rz: 0.085, offZ: -0.004 },
          { y: 0.445, rx: 0.068, rz: 0.062, offZ: -0.004 },
        ],
        20
      )
    ),
    whiteRibbedMat
  );
  innerTop.castShadow = true;
  innerTop.receiveShadow = true;
  torso.add(innerTop);

  // White ribbed round neckline rib trim
  const scoopNeckTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.068, 0.009, 8, 18)),
    whiteRibbedMat
  );
  scoopNeckTrim.rotation.x = Math.PI / 2 + 0.24;
  scoopNeckTrim.position.set(0, 0.415, 0.025);
  torso.add(scoopNeckTrim);

  // Open Light-Blue Faded Denim Jacket Shell (back + sides wrapping smoothly around the inner top, open in front!)
  // Built as an open C-arc loft from theta = +0.32 rad (left front placket) around the back to 2*PI - 0.32 rad (right front placket)
  const jacketRings = [
    { y: -0.018, rx: 0.14, rz: 0.104, offZ: -0.002 },
    { y: 0.08, rx: 0.136, rz: 0.102, offZ: 0.002 },
    { y: 0.21, rx: 0.144, rz: 0.112, offZ: 0.008 },
    { y: 0.33, rx: 0.16, rz: 0.112, offZ: 0.005 },
    { y: 0.405, rx: 0.158, rz: 0.1, offZ: -0.004 },
    { y: 0.445, rx: 0.086, rz: 0.072, offZ: -0.006 },
  ];
  const arcSegU = 22;
  const openHalfGap = 0.31; // leaves ~8.4cm clean open center gap exposing white ribbed top
  const jPos: number[] = [];
  const jUv: number[] = [];
  const jIdx: number[] = [];
  for (let r = 0; r < jacketRings.length; r++) {
    const ring = jacketRings[r];
    const v = r / (jacketRings.length - 1);
    for (let s = 0; s <= arcSegU; s++) {
      const u = s / arcSegU;
      const theta = openHalfGap + u * (Math.PI * 2 - openHalfGap * 2);
      const x = Math.sin(theta) * ring.rx;
      const z = Math.cos(theta) * ring.rz + ring.offZ;
      jPos.push(x, ring.y, z);
      jUv.push(u, v);
    }
  }
  const jStride = arcSegU + 1;
  for (let r = 0; r < jacketRings.length - 1; r++) {
    for (let s = 0; s < arcSegU; s++) {
      const a = r * jStride + s;
      const b = a + 1;
      const c = (r + 1) * jStride + s;
      const d = c + 1;
      jIdx.push(a, b, c);
      jIdx.push(b, d, c);
    }
  }
  const jacketShellGeo = trackGeo(new THREE.BufferGeometry());
  jacketShellGeo.setAttribute('position', new THREE.Float32BufferAttribute(jPos, 3));
  jacketShellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(jUv, 2));
  jacketShellGeo.setIndex(jIdx);
  jacketShellGeo.computeVertexNormals();

  // DoubleSide ensures the inside edge of the open denim jacket never looks paper-thin from oblique angles
  const openJacketMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: lightDenimTex,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.03,
      side: THREE.DoubleSide,
    })
  );
  const jacketShell = new THREE.Mesh(jacketShellGeo, openJacketMat);
  jacketShell.castShadow = true;
  jacketShell.receiveShadow = true;
  torso.add(jacketShell);

  // Natural trapezius & shoulder yoke
  const shoulderBridge = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.048, 0.21, 8, 14)),
    lightDenimMat
  );
  shoulderBridge.rotation.z = Math.PI / 2;
  shoulderBridge.position.set(0, 0.392, -0.004);
  shoulderBridge.scale.set(0.82, 1, 1.02);
  shoulderBridge.castShadow = true;
  torso.add(shoulderBridge);

  // Jacket folded collar around neck & open lapel wings
  const jacketCollarBack = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(0.072, 0.08, 0.052, 16, 1, true, openHalfGap + 0.1, Math.PI * 2 - (openHalfGap + 0.1) * 2)
    ),
    openJacketMat
  );
  jacketCollarBack.position.set(0, 0.452, -0.004);
  torso.add(jacketCollarBack);

  for (const side of [-1, 1]) {
    // Open front denim placket strips + lapels
    const placket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, 0.41, 0.014)),
      lightDenimMat
    );
    placket.position.set(side * 0.048, 0.195, 0.107);
    placket.rotation.y = side * 0.28;
    placket.rotation.x = -0.02;
    placket.castShadow = true;
    torso.add(placket);

    const collarWing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.046, 0.068, 0.012)),
      lightDenimMat
    );
    collarWing.position.set(side * 0.056, 0.422, 0.078);
    collarWing.rotation.y = side * 0.42;
    collarWing.rotation.z = side * -0.48;
    collarWing.rotation.x = -0.35;
    torso.add(collarWing);

    // 2 Chest flap pockets (matching Reference Inset 3)
    const chestPocket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.062, 0.01)),
      lightDenimMat
    );
    chestPocket.position.set(side * 0.092, 0.275, 0.108);
    chestPocket.rotation.y = side * 0.34;
    chestPocket.rotation.x = -0.06;
    torso.add(chestPocket);

    const pocketFlap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.058, 0.022, 0.013)),
      lightDenimMat
    );
    pocketFlap.position.set(side * 0.092, 0.302, 0.11);
    pocketFlap.rotation.y = side * 0.34;
    pocketFlap.rotation.x = -0.08;
    torso.add(pocketFlap);

    const pocketBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 8)),
      metalButtonMat
    );
    pocketBtn.rotation.x = Math.PI / 2;
    pocketBtn.position.set(side * 0.094, 0.299, 0.118);
    torso.add(pocketBtn);

    // Rear hem waist adjuster tabs (matching Back View)
    const rearTab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.046, 0.024, 0.01)),
      lightDenimMat
    );
    rearTab.position.set(side * 0.105, -0.002, -0.098);
    rearTab.rotation.y = side * -0.35;
    torso.add(rearTab);

    const rearBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8)),
      metalButtonMat
    );
    rearBtn.rotation.x = Math.PI / 2;
    rearBtn.position.set(side * 0.118, -0.002, -0.102);
    torso.add(rearBtn);
  }

  // 4 Metallic front denim jacket buttons along the open front placket (matching Reference A–Z spec)
  for (const by of [0.33, 0.24, 0.145, 0.05]) {
    const jBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.007, 10)),
      metalButtonMat
    );
    jBtn.rotation.x = Math.PI / 2;
    jBtn.position.set(-0.049, by, 0.114);
    torso.add(jBtn);
  }

  // Denim waistband hem band around back & sides
  const jacketHem = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(0.145, 0.148, 0.03, 18, 1, true, openHalfGap, Math.PI * 2 - openHalfGap * 2)
    ),
    openJacketMat
  );
  jacketHem.scale.set(1.0, 1, 0.74);
  jacketHem.position.set(0, -0.008, -0.002);
  torso.add(jacketHem);

  // 3. Realistic Female Head (167cm crown), Dark Brown-Black High Ponytail, Gold Hoops & Toggleable Sunglasses
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.46, 0);
  torso.add(headGroup);

  // Slender feminine neck rooted inside top collar (-0.025 .. +0.082)
  const neck = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.025, rx: 0.052, rz: 0.05 },
          { y: 0.032, rx: 0.043, rz: 0.044 },
          { y: 0.082, rx: 0.044, rz: 0.047 },
        ],
        14
      )
    ),
    skinMat
  );
  neck.castShadow = true;
  headGroup.add(neck);

  // Sculpted UV-mapped oval female head (crown y = 0.254, eyes y = 0.156, lips y = 0.088, chin y = 0.042)
  const headMesh = new THREE.Mesh(trackGeo(createRileySculptedHeadGeometry()), faceSkinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Expressive 3D Dark Brown Eyes, Upper Eyelash Arches & Arched Brows (+Z front)
  for (const side of [-1, 1]) {
    const eyeX = side * 0.027;
    const eyeY = 0.156;
    const eyeZ = 0.077;

    const eyeball = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0108, 12, 10)),
      scleraMat
    );
    eyeball.scale.set(1.16, 0.78, 0.68);
    eyeball.position.set(eyeX, eyeY, eyeZ);
    headGroup.add(eyeball);

    const iris = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0064, 10, 8)),
      irisMat
    );
    iris.scale.set(1, 1, 0.54);
    iris.position.set(eyeX, eyeY, eyeZ + 0.0056);
    headGroup.add(iris);

    const pupil = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0033, 8, 8)),
      pupilMat
    );
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(eyeX, eyeY, eyeZ + 0.0074);
    headGroup.add(pupil);

    // Subtle dark upper eyelash arch & eyelid fold
    const upperLash = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0115, 0.0018, 6, 12, Math.PI)),
      lashMat
    );
    upperLash.position.set(eyeX, eyeY + 0.0012, eyeZ + 0.0028);
    upperLash.rotation.x = 0.18;
    headGroup.add(upperLash);

    // Arched dark-brown eyebrow strictly ABOVE eye (y = 0.174)
    const brow = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0024, 0.02, 4, 6)),
      hairMat
    );
    brow.position.set(eyeX, 0.174, 0.082);
    brow.rotation.z = Math.PI / 2 + side * -0.14;
    brow.rotation.y = side * -0.22;
    headGroup.add(brow);
  }

  // Delicate Slim Straight Feminine 3D Nose (strictly BELOW eyes, ABOVE lips)
  const noseProfile = new THREE.Shape();
  noseProfile.moveTo(0, 0.024);
  noseProfile.lineTo(0.0145, -0.009);
  noseProfile.lineTo(0.011, -0.018);
  noseProfile.lineTo(0, -0.015);
  noseProfile.closePath();
  const noseGeo = trackGeo(
    new THREE.ExtrudeGeometry(noseProfile, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.0035,
      bevelSegments: 2,
    })
  );
  noseGeo.rotateY(-Math.PI / 2);
  const noseMesh = new THREE.Mesh(noseGeo, skinMat);
  noseMesh.position.set(0.005, 0.138, 0.083);
  headGroup.add(noseMesh);

  for (const side of [-1, 1]) {
    const nostrilWing = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0055, 8, 8)),
      skinMat
    );
    nostrilWing.scale.set(0.85, 0.7, 0.9);
    nostrilWing.position.set(side * 0.007, 0.125, 0.087);
    headGroup.add(nostrilWing);
  }

  // Sculpted Ears + Small Gold Hoop Earrings (matching Reference Inset 1)
  for (const side of [-1, 1]) {
    const earOuter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.018, 10, 8)), skinMat);
    earOuter.scale.set(0.4, 1.15, 0.7);
    earOuter.position.set(side * 0.072, 0.142, -0.006);
    earOuter.rotation.y = side * -0.2;
    headGroup.add(earOuter);

    const goldHoop = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.009, 0.0017, 8, 16)),
      goldMat
    );
    goldHoop.position.set(side * 0.075, 0.118, -0.004);
    goldHoop.rotation.y = Math.PI / 2;
    headGroup.add(goldHoop);
  }

  // Dark Brown-Black Sleek Crown Hair Wrap (leaving forehead & oval face open)
  const hairCrownCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.081, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    hairMat
  );
  hairCrownCap.position.set(0, 0.164, -0.011);
  hairCrownCap.rotation.x = -0.34;
  hairCrownCap.scale.set(0.95, 1.24, 1.14);
  hairCrownCap.castShadow = true;
  headGroup.add(hairCrownCap);

  // Back-of-head pulled-up hair surface
  const hairBackWrap = new THREE.Mesh(
    trackGeo(
      new THREE.CylinderGeometry(0.072, 0.06, 0.095, 16, 1, false, Math.PI * 0.55, Math.PI * 0.9)
    ),
    hairMat
  );
  hairBackWrap.position.set(0, 0.138, -0.026);
  headGroup.add(hairBackWrap);

  // Two subtle loose face-framing wavy strands beside her temples/cheeks (matching Front & Side Views)
  for (const side of [-1, 1]) {
    const strand = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.13, rx: 0.004, rz: 0.006, offX: side * 0.005, offZ: 0.018 },
            { y: -0.06, rx: 0.007, rz: 0.01, offX: side * 0.002, offZ: 0.012 },
            { y: 0.0, rx: 0.009, rz: 0.013, offX: 0, offZ: 0 },
          ],
          10
        )
      ),
      hairMat
    );
    strand.position.set(side * 0.064, 0.212, 0.044);
    strand.rotation.z = side * -0.1;
    strand.rotation.x = -0.08;
    strand.castShadow = true;
    headGroup.add(strand);
  }

  // High Ponytail Group (hair tie + high sweeping curved tail down back of neck/upper back)
  const ponytailGroup = new THREE.Group();
  ponytailGroup.position.set(0, 0.228, -0.088);
  headGroup.add(ponytailGroup);

  const hairTie = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.022, 0.0065, 8, 16)),
    hairTieMat
  );
  hairTie.rotation.x = Math.PI / 2 - 0.55;
  ponytailGroup.add(hairTie);

  // Curved multi-ring silky ponytail arc sweeping up slightly then gracefully down upper back (~30cm long)
  const ponytailTail = new THREE.Mesh(
    trackGeo(
      createLoftedGeometry(
        [
          { y: -0.28, rx: 0.016, rz: 0.014, offZ: -0.065 },
          { y: -0.205, rx: 0.036, rz: 0.028, offZ: -0.072 },
          { y: -0.125, rx: 0.044, rz: 0.034, offZ: -0.076 },
          { y: -0.05, rx: 0.04, rz: 0.032, offZ: -0.062 },
          { y: 0.005, rx: 0.032, rz: 0.028, offZ: -0.035 },
          { y: 0.024, rx: 0.022, rz: 0.022, offZ: -0.014 },
          { y: 0.0, rx: 0.017, rz: 0.017, offZ: 0 },
        ],
        14
      )
    ),
    hairMat
  );
  ponytailTail.castShadow = true;
  ponytailGroup.add(ponytailTail);

  // Toggleable Black-Framed Sunglasses (Default: resting on top of head; Wearable over eyes)
  const sunglassesGroup = new THREE.Group();
  headGroup.add(sunglassesGroup);

  const buildSunglasses = () => {
    // Nose bridge
    const bridge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, 0.005, 0.005)),
      frameMat
    );
    bridge.position.set(0, 0.004, 0.002);
    sunglassesGroup.add(bridge);

    for (const side of [-1, 1]) {
      // Lens frame rim
      const frameOuter = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.046, 0.032, 0.0055)),
        frameMat
      );
      frameOuter.position.set(side * 0.027, 0.0, 0.0);
      frameOuter.rotation.y = side * -0.14;
      sunglassesGroup.add(frameOuter);

      // Tinted glossy dark lens slightly in front/back of rim center
      const lens = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.039, 0.025, 0.0062)),
        lensMat
      );
      lens.position.set(side * 0.027, 0.0, 0.0005);
      lens.rotation.y = side * -0.14;
      sunglassesGroup.add(lens);

      // Temple arms reaching back neatly above ears
      const arm = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0045, 0.0055, 0.102)),
        frameMat
      );
      arm.position.set(side * 0.052, 0.004, -0.049);
      arm.rotation.y = side * 0.12;
      sunglassesGroup.add(arm);
    }
  };
  buildSunglasses();

  let sunglassesDown = false;
  let sunglassesBlend = 0;

  const applySunglassesTransform = (t: number) => {
    // t=0 -> On top of head behind hairline (default matching Reference Sheet); t=1 -> Over eyes
    const y = THREE.MathUtils.lerp(0.256, 0.159, t);
    const z = THREE.MathUtils.lerp(0.02, 0.088, t);
    const rotX = THREE.MathUtils.lerp(-0.82, 0.06, t);
    const scale = THREE.MathUtils.lerp(1.06, 0.98, t);
    sunglassesGroup.position.set(0, y, z);
    sunglassesGroup.rotation.set(rotX, 0, 0);
    sunglassesGroup.scale.setScalar(scale);
  };
  applySunglassesTransform(0);

  const setSunglassesDown = (down: boolean) => {
    sunglassesDown = down;
    sunglassesBlend = down ? 1 : 0;
    applySunglassesTransform(sunglassesBlend);
  };
  const getSunglassesDown = () => sunglassesDown;

  // 4. Slender Denim Jacket Arms + Seamless Caps + Realistic 5-Finger Female Hands
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.184, 0.388, -0.004);
    torso.add(shoulder);

    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.047, 12, 10)),
      lightDenimMat
    );
    shoulderCap.scale.set(0.95, 1.04, 1.0);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    const upperSleeve = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.252, rx: 0.038, rz: 0.04 },
            { y: -0.125, rx: 0.042, rz: 0.044 },
            { y: 0.0, rx: 0.044, rz: 0.046 },
          ],
          14
        )
      ),
      lightDenimMat
    );
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.252, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.039, 10, 8)),
      lightDenimMat
    );
    elbow.add(elbowCap);

    const lowerSleeve = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.205, rx: 0.034, rz: 0.037 },
            { y: -0.1, rx: 0.038, rz: 0.04 },
            { y: 0.0, rx: 0.039, rz: 0.041 },
          ],
          14
        )
      ),
      lightDenimMat
    );
    lowerSleeve.castShadow = true;
    elbow.add(lowerSleeve);

    // Denim buttoned sleeve cuff band
    const sleeveCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0355, 0.035, 0.028, 12)),
      lightDenimMat
    );
    sleeveCuff.scale.set(0.94, 1, 1.06);
    sleeveCuff.position.y = -0.214;
    elbow.add(sleeveCuff);

    const cuffBtn = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0048, 0.0048, 0.005, 8)),
      metalButtonMat
    );
    cuffBtn.rotation.z = Math.PI / 2;
    cuffBtn.position.set(side * 0.034, -0.214, -0.012);
    elbow.add(cuffBtn);

    // Slender Wrist & 5-Finger Anatomical Hand (matching Reference Inset 7)
    const wrist = new THREE.Group();
    wrist.position.set(0, -0.228, 0);
    elbow.add(wrist);

    const wristMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.023, 0.022, 10)),
      skinMat
    );
    wristMesh.scale.set(0.78, 1, 1.06);
    wristMesh.position.y = -0.009;
    wrist.add(wristMesh);

    const palm = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.068, rx: 0.012, rz: 0.031 },
            { y: -0.034, rx: 0.0145, rz: 0.033 },
            { y: 0.0, rx: 0.012, rz: 0.027 },
          ],
          12
        )
      ),
      skinMat
    );
    palm.position.y = -0.013;
    palm.castShadow = true;
    wrist.add(palm);

    // Opposable 2-segment Thumb
    const thumbProximal = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.007, 0.02, 4, 8)),
      skinMat
    );
    thumbProximal.position.set(-side * 0.009, -0.044, 0.031);
    thumbProximal.rotation.x = -0.46;
    thumbProximal.rotation.z = side * -0.18;
    wrist.add(thumbProximal);

    const thumbDistal = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.006, 0.016, 4, 8)),
      skinMat
    );
    thumbDistal.position.set(-side * 0.011, -0.066, 0.043);
    thumbDistal.rotation.x = -0.28;
    thumbDistal.rotation.z = side * -0.12;
    wrist.add(thumbDistal);

    const thumbNail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0036, 0.008, 0.007)),
      nailMat
    );
    thumbNail.position.set(side * -0.006, -0.075, 0.047);
    wrist.add(thumbNail);

    // 4 Tapered Fingers (Index, Middle, Ring, Little) + Clean Nails
    const fingerSpecs = [
      { z: 0.0215, len: 0.044, rad: 0.0062 },
      { z: 0.0072, len: 0.049, rad: 0.0064 },
      { z: -0.0072, len: 0.045, rad: 0.006 },
      { z: -0.0215, len: 0.036, rad: 0.0054 },
    ];
    for (const f of fingerSpecs) {
      const knuckle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(f.rad * 1.04, 6, 6)),
        skinMat
      );
      knuckle.position.set(0, -0.081, f.z);
      wrist.add(knuckle);

      const finger = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(f.rad, f.len, 4, 8)),
        skinMat
      );
      finger.position.set(-side * 0.0025, -0.083 - f.len * 0.5, f.z);
      finger.rotation.z = side * -0.08;
      wrist.add(finger);

      const nail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.003, 0.008, f.rad * 1.12)),
        nailMat
      );
      nail.position.set(side * (f.rad * 0.58) - side * 0.003, -0.083 - f.len * 0.94, f.z);
      wrist.add(nail);
    }

    return { shoulder, elbow, wrist };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // 5. Slim-Fit Dark Blue Jeans Legs + Seamless Hip/Knee Caps + White Low-Top Sneakers (sole flush at y = 0.000m)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.088, -0.035, 0);
    pelvis.add(hip);

    const hipCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 12, 10)),
      darkJeansMat
    );
    hipCap.scale.set(1.0, 1.0, 1.03);
    hip.add(hipCap);

    const thigh = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.395, rx: 0.05, rz: 0.053 },
            { y: -0.2, rx: 0.063, rz: 0.067 },
            { y: 0.0, rx: 0.069, rz: 0.072 },
          ],
          14
        )
      ),
      darkJeansMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.395, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.052, 10, 8)),
      darkJeansMat
    );
    knee.add(kneeCap);

    const shin = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.365, rx: 0.043, rz: 0.046 },
            { y: -0.18, rx: 0.05, rz: 0.054 },
            { y: 0.0, rx: 0.052, rz: 0.055 },
          ],
          14
        )
      ),
      darkJeansMat
    );
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.38, 0);
    knee.add(ankle);

    // Ankle cuff/sock transition (0.875 - 0.035 - 0.395 - 0.380 = 0.065m above ground)
    const sockBridge = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.038, 0.052, 12)),
      sockMat
    );
    sockBridge.position.set(0, -0.005, 0);
    ankle.add(sockBridge);

    // White Low-Top Sneaker Upper & Rubber Cup-Sole (sole bottom at local y = -0.065 -> world 0.000m!)
    const sneakerUpper = new THREE.Mesh(
      trackGeo(
        createLoftedGeometry(
          [
            { y: -0.052, rx: 0.044, rz: 0.088, offZ: 0.042 },
            { y: -0.025, rx: 0.042, rz: 0.082, offZ: 0.036 },
            { y: 0.0, rx: 0.036, rz: 0.05, offZ: 0.006 },
          ],
          14
        )
      ),
      sneakerLeatherMat
    );
    sneakerUpper.castShadow = true;
    ankle.add(sneakerUpper);

    const toeCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.04, 12, 10)),
      sneakerLeatherMat
    );
    toeCap.scale.set(1.0, 0.52, 1.48);
    toeCap.position.set(0, -0.036, 0.124);
    toeCap.castShadow = true;
    ankle.add(toeCap);

    // Crisp white sneaker laces & padded tongue
    const tongue = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.036, 0.024, 0.012)),
      sneakerLeatherMat
    );
    tongue.position.set(0, -0.004, 0.042);
    tongue.rotation.x = -0.35;
    ankle.add(tongue);

    for (let l = 0; l < 3; l++) {
      const lace = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.032, 0.005, 0.006)),
        sneakerSoleMat
      );
      lace.position.set(0, -0.009 - l * 0.008, 0.056 + l * 0.015);
      lace.rotation.x = 0.44;
      ankle.add(lace);
    }

    // Textured white/off-white rubber cup-sole (center -0.057, height 0.016 -> bottom at -0.065m)
    const rubberSole = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.088, 0.016, 0.228)),
      sneakerSoleMat
    );
    rubberSole.position.set(0, -0.057, 0.062);
    rubberSole.castShadow = true;
    ankle.add(rubberSole);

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
      standingHeight: 1.67,
      baseBodyScale: 0.94,
      upperArmLen: 0.252,
      forearmToPalmLen: 0.258,
      shoulderRestOutZ: 0.11,
      torsoTwistFactor: RILEY_MOVEMENT_PROFILE.torsoTwistFactor,
      strideLenScale: 0.94,
      movementProfile: RILEY_MOVEMENT_PROFILE,
      ponytailGroup,
    }
  );

  // Initialize neutral stance with outward arm clearance
  animator.setSeatedPose(false);

  return {
    characterId: 'riley_kano',
    root,
    movementProfile: RILEY_MOVEMENT_PROFILE,
    setSeatedPose: animator.setSeatedPose,
    setInteractionPose: animator.setInteractionPose,
    setCustomPose: animator.setCustomPose,
    setSunglassesDown,
    getSunglassesDown,
    getRigSnapshot: () => ({
      characterId: 'riley_kano',
      standingHeight: 1.67,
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
    updateAnimation: (horizontalSpeed, maxRunSpeed, verticalOffset, dt, motion) => {
      // Smoothly animate sunglasses transition even during gestures/entry
      const targetGlass = sunglassesDown ? 1 : 0;
      if (Math.abs(sunglassesBlend - targetGlass) > 0.002) {
        sunglassesBlend = THREE.MathUtils.damp(sunglassesBlend, targetGlass, 14, dt);
        applySunglassesTransform(sunglassesBlend);
      }
      return animator.updateAnimation(horizontalSpeed, maxRunSpeed, verticalOffset, dt, motion);
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
