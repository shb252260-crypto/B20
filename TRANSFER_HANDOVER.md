# Metro Drift: Open World 3D — Complete Project Transfer & Handover Guide

## 1. Project Overview & Transfer Summary

**Metro Drift: Open World 3D** is a browser-based open-world 3D exploration, driving, and helicopter simulation application built with **React 19**, **TypeScript**, **Vite**, and **Three.js**.

This package prepares the complete project for safe, zero-loss transfer between Google AI Studio accounts and includes:

1. **Full-Source Transfer Archive**: `/metro-drift-open-world-3d-complete.zip` (served directly at `/public/metro-drift-open-world-3d-complete.zip`).
2. **Standalone Playable Production Build**: `/metro-drift-playable-build.zip` (pre-compiled `dist/` static bundle served at `/public/metro-drift-playable-build.zip`).
3. **Complete Architecture & Cockpit Documentation**: This `TRANSFER_HANDOVER.md` file (included inside the source ZIP).

> **Clean Archive Policy**: Legacy pre-upgrade archives (`metro-drift-open-world-3d-backup.zip` and `metro-drift-open-world-3d-complete.tar.gz`) have been removed. Only `public/metro-drift-open-world-3d-complete.zip` and `public/metro-drift-playable-build.zip` remain in `public/`, and neither archive embeds nested `.zip` files inside `dist/` or the source package.

---

## 2. Complete Repository File & Asset Inventory

### Root Configuration Files
- `package.json` — Scripts (`dev`, `build`, `preview`, `clean`, `lint`) and runtime/dev dependencies (`react` 19.0.1, `react-dom` 19.0.1, `three` 0.187.0, `@types/three`, `lucide-react`, `motion`, `@tailwindcss/vite`, `vite` 8.3.0, `typescript` 7.0.2, `tsx`).
- `tsconfig.json` — TypeScript compiler configuration (`npm run lint` runs `tsc --noEmit`).
- `vite.config.ts` — Vite + React + Tailwind configuration on port 3000 (`DISABLE_HMR` aware).
- `index.html` — Application HTML shell and viewport/title metadata.
- `metadata.json` — AI Studio application metadata (`Metro Drift: Open World 3D`).
- `.env.example`, `.gitignore`, `bun.lock`.

### Application Source (`src/`)
- `src/App.tsx`, `src/main.tsx`, `src/index.css` — Root React application, settings persistence, HUD state bridge, and Tailwind styles.
- `src/types/game.ts` — Shared types (`HudSnapshot`, `TouchInputState`, `GameSettings`, `HelicopterCameraMode`, `QualityTier`, `FpsCapMode`).
- `src/components/`:
  - `GameCanvas.tsx` — WebGL canvas host and WebGL context loss/restoration handler.
  - `GameHUD.tsx` — Driving, swimming/diving, & helicopter flight HUD (airspeed, radar AGL, VSI, heading, engine/rotor status, searchlight toggle, camera switcher, warnings).
  - `MobileControls.tsx` — Landscape Android touchscreen flight, driving, & underwater swimming/diving controls (`>= 44×44 px` hitboxes for cyclic joystick, collective ascend/descend, anti-torque yaw pedals, engine, searchlight, camera, swim surface/dive).
  - `PauseModal.tsx` — Graphics preset selector (`Auto`, `Perf`, `Bal`, `High`), FPS cap toggle (`60 FPS`, `30 FPS Save`), character & camera settings.
  - `TitleScreen.tsx` — Entry screen overlay.
- `src/game/`:
  - `GameEngine.ts` — Core simulation loop, 30/60 FPS render pacing, cockpit/3rd-person/aerial camera rig, 3D swimming/diving physics, dynamic underwater fog/tint, searchlight input (`KeyL`), and actor sync.
  - `helicopterModel.ts` — Police Helicopter MD-07 OBJ loader, PBR materials, rotor blur discs, ground shadow, cockpit interior deck, animated flight control pivots, and nose searchlight rig (`SpotLight` + additive volumetric cone).
  - `helicopterAvionics.ts` — Live glass-cockpit Primary Flight Display (PFD) and **20×20 km** Heading-Up GPS Multifunction Display (MFD) with `SRCH` status throttled at ~15 Hz inside cockpit view.
  - `helicopterPhysics.ts` — Fixed-timestep (`1/60s`) flight model supporting uncapped forward airspeed, `1500m AGL` terrain-relative ceiling, autorotation flare, and 30/60 FPS deterministic parity.
  - `physics.ts` — Terrain/bridge elevation sampling, vehicle dynamics, obstacle barriers, and hybrid adaptive substepping + continuous swept obstacle collision detection (`sweepHelicopterObstacles`).
  - `qualityGovernor.ts` — Target-aware adaptive quality governor (`60 FPS` vs `30 FPS` targets) with hysteresis, manual override support, and dynamic light gating on Performance/Software-GL tiers.
  - `terrainField.ts`, `worldTerrain.ts`, `underwaterSystem.ts`, `inlandWater.ts`, `bridges.ts`, `vegetationSystem.ts`, `worldBuilder.ts`, `houseBuilder.ts` — Complete **20×20 km** (`400 km²`, `X ∈ [-10000, +10000]`, `Z ∈ [-12500, +7500]`) open world preserving the `10×10 km` mainland core (`Test Town (0,0)`, `Coastal City`, `Airport`, `River`, lakes, waterfall, bridges) while adding 7 outer archipelago islands, deep pelagic seabed (`-29m`), procedural seabed caustics, and instanced reef boulders / coral clusters / swaying kelp.
  - `playerModel.ts`, `playerTypes.ts`, `carModel.ts`, `mercedesModel.ts`, `characterKinematics.ts`, `vehicleEntryController.ts`, `vehicleTypes.ts`, `materials.ts`, `audio.ts`, `assetLoader.ts`, `sky.ts`.

### 3D Models & Textures (`public/assets/aistudio/`)
All binary/text game assets reside under `public/assets/aistudio/` and MUST be preserved identically:
- `__________________.obj_2c7476a6.txt` (**6,086,692 bytes**) — Exact Police Helicopter MD-07 3D OBJ mesh (loaded at runtime via `HELICOPTER_OBJ_URL`).
- 9 JPG texture assets (`IMG-20261201-WA6230_4ec594a0.jpg`, `IMG-20261203-WA4478_9dc1da45.jpg`, `IMG-20261203-WA4522_b6bf3a5e.jpg`, `IMG-20261203-WA4525_3323e743.jpg`, `IMG-20261203-WA4556_f3590624.jpg`, `IMG-20261203-WA4578_40bb397f.jpg`, `IMG-20261206-WA0001_0a73bf10.jpg`, `IMG-20261206-WA0002_aa217782.jpg`, `IMG-20261206-WA0003_228bd4f4.jpg`).

---

## 3. Police Helicopter MD-07 Flight, Cockpit & World Upgrades

### Preserved System Invariants
- **Exact MD-07 Exterior Model**: Original 6.08 MB OBJ geometry loaded verbatim without alteration.
- **Test Town Spawn**: Helicopter spawns at `(19.75, groundY, 32.0)` facing North (`yaw = Math.PI`).
- **Uncapped Forward Flight Speed**: Forward cyclic accelerates continuously with no artificial maximum speed cap.
- **1500m AGL Altitude Ceiling**: Enforced dynamically above local ground/water/bridge elevation with smooth mountain ridge transition.
- **30 / 60 FPS Physics Parity**: Deterministic `1/60s` fixed-step physics accumulator (`consumeFixedSteps`).
- **Extreme-Speed Collision Safety**: Distance-proportional adaptive substepping (`~1.15m`) switching cleanly to continuous swept obstacle collision (`sweepHelicopterObstacles`) at high speeds.

### Implemented Upgrades (Cockpit, Searchlight, 20×20 km World & Underwater)
1. **Calibrated Pilot Eye Camera & Interior Deck (`GameEngine.ts`, `helicopterModel.ts`)**:
   - Left-seat eye offset `(0.42, 1.76, 2.22)` in `chassisGroup` space (`+X` pilot side, `+Z` forward nose), neutral pitch `-0.15 rad`, `68°` base FOV (widening subtly up to `74°` with airspeed), `near = 0.08`, and look-around clamps (`yaw ∈ [-1.32, +1.32]`, `pitch ∈ [-0.58, +0.48]`).
   - Antiglare dash cowl, pedestal avionics stack, wet magnetic compass, overhead breaker console, A-pillar grab handles, and sun-visor tint strip; seated avatar hidden only in `cockpit` camera view.
2. **Live PFD & 20×20 km GPS MFD (`helicopterAvionics.ts`)**:
   - Live PFD horizon, heading ribbon, uncapped airspeed tape, Radar AGL (`0–1500m`), VSI, RPM, caution annunciators, and `SRCH` status.
   - Heading-Up GPS MFD calibrated across the full `20×20 km` map (`S-ATOLL`, `W-ISLE`, `E-BARRIER`, `N-GLACIER` + mainland sectors), throttled at ~15 Hz (`0.066s`) and skipped outside cockpit mode.
3. **MD-07 Tactical Nose Searchlight (`helicopterModel.ts`, `GameEngine.ts`)**:
   - Toggleable via `KeyL`, desktop HUD button, or `>= 44 px` Android touch control; emits forward/down `SpotLight` (on Balanced/High quality) + additive volumetric cone beam (visible across all quality tiers when engine powered).
4. **20×20 km Open World & Underwater Ecosystem (`terrainField.ts`, `worldTerrain.ts`, `underwaterSystem.ts`)**:
   - Expanded playable ocean & 7 outer islands (`400 km²`) with untouched inner `10×10 km` core, procedural seabed caustics, `InstancedMesh` boulders/corals/GPU-swaying kelp, 3D diving (`KeyC`/`ControlLeft` dive, `Space` surface + touch `Dive`/`Surface`), and automatic underwater fog/color shift (`0x0b4c63`).

---

## 4. Account Transfer & Standalone Hosting Instructions

### Option A: Restore Full Source in Another Google AI Studio Account
1. While the current app preview is running, download the full-source backup from:
   - `<your-preview-url>/metro-drift-open-world-3d-complete.zip`
2. Unzip `metro-drift-open-world-3d-complete.zip` locally and inspect that `src/`, `public/assets/aistudio/`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `TRANSFER_HANDOVER.md`, and `metadata.json` are present.
3. Create a new web application project in your target Google AI Studio account and import/upload the extracted workspace files (making sure `public/assets/aistudio/__________________.obj_2c7476a6.txt` and all 9 JPGs are preserved intact).
4. Install dependencies (`npm install`) and verify:
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
   - `npm run dev` (starts Vite on port `3000`)

### Option B: Deploy Standalone Playable Build (No Build Step Required)
1. Download `<your-preview-url>/metro-drift-playable-build.zip`.
2. Extract the archive (contains the pre-compiled `dist/` output including `index.html`, `assets/*`, and `assets/aistudio/*`).
3. Upload the extracted files to any static host (Netlify, Cloudflare Pages, Vercel Static, GitHub Pages, or local `npx serve .`).
   - *Note*: Because Vite serves files relative to web root (`/`), serve the extracted `dist/` folder as the **site root** (`/`), rather than opening `index.html` over `file://` (browsers block `fetch('/assets/aistudio/...')` over `file://`).

---

## 5. Verification Status & Honest Engineering Notes

- **Verified Automatically**:
  - `npm run build` (`vite build`) compiles cleanly with zero bundling errors.
  - `npm run lint` (`tsc --noEmit`) passes with zero TypeScript errors.
  - Headless Node (`npx tsx`) simulation suite verified: clean `public/` archive state, intact 6,086,692-byte MD-07 OBJ mounting, `20×20 km` bounds + preserved `Test Town` ground elevation + outer islands + `-28.33m` pelagic seabed, populated underwater benthic ecosystem (`100` boulders / `72` corals / `127` kelp), MD-07 nose searchlight & cockpit avionics mounting, uncapped forward speed (`714.1 m/s` verified), `1500m AGL` ceiling, `2000 m/s` swept CCD anti-tunneling, and 30/60 FPS target-aware quality governor.
- **Requires Interactive Device Testing (`Not tested` in headless environment)**:
  - Live WebGL rendering aesthetics inside the browser preview (caustics, underwater fog transition, searchlight beam, cockpit sunlight glare), and physical Android smartphone multi-touch ergonomics & thermal performance.
