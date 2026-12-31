# Flipside Android

## Overview
Flipside Android is a native Android wrapper around a bundled Three.js tactics game. The Android app is intentionally thin: it opens a full-screen `WebView`, serves packaged files from `app/src/main/assets/www`, and loads the web game from local assets.

The game itself is plain HTML, CSS, and JavaScript with no bundler. Modules are script-ordered IIFEs that publish APIs onto `window`, and `app.js` is the runtime coordinator.

## Stack
- Android app module with Gradle / AGP 8.5.2
- Java 17
- `androidx.webkit` for `WebViewAssetLoader`
- Three.js for rendering
- Howler.js for music
- GunDB for multiplayer sync
- Local mirrored art/audio/JSON assets under `local_assets/`

## Repository Layout
- `app/src/main/java/ai/agent1c/flipside/MainActivity.java`: Android entry point and `WebView` host.
- `app/src/main/AndroidManifest.xml`: launcher activity, app label, app icon, portrait/fullscreen shell.
- `app/src/main/res/values/strings.xml`: launcher name.
- `app/src/main/assets/www/index.html`: web entry page, splash markup, HUD shell, script order.
- `app/src/main/assets/www/styles.css`: all visual styling for splash, HUD, dialogs, menus, overlays.
- `app/src/main/assets/www/app.js`: main game runtime and state authority.
- `app/src/main/assets/www/pathfinding.js`: movement reachability and path search helpers.
- `app/src/main/assets/www/grid.js`: cube-face adjacency and coordinate helpers.
- `app/src/main/assets/www/units.js`: unit classes, mesh types, state factories, team helpers.
- `app/src/main/assets/www/ui.js`: world-space overlays and DOM overlay helpers.
- `app/src/main/assets/www/overworld.js`: between-level map flow.
- `app/src/main/assets/www/contextmenu.js`: wizard/healer context menus.
- `app/src/main/assets/www/dom.js`: multiplayer debug overlay and console mirroring.
- `app/src/main/assets/www/proceduralTiles.js`: generated tile textures for biomes.
- `app/src/main/assets/www/altcubes.js`: tree and rock replacements for blocking cubes.
- `app/src/main/assets/www/cosmetics.js`: decorative grass, flowers, and bushes.
- `app/src/main/assets/www/levels.json`: unit rosters and item counts by level.
- `app/src/main/assets/www/level_designs.json`: preset cube and alt-cube placements.

## Android Boot Flow
1. Android launches `MainActivity`.
2. `MainActivity` creates a `WebView`, enables JavaScript and DOM storage, registers a `WebViewAssetLoader`, and loads `https://appassets.androidplatform.net/assets/www/index.html`.
3. The rest of the app runs inside the packaged web game.

## Web Boot Flow
1. `index.html` renders the splash overlay immediately.
2. An inline splash-particle IIFE starts before the main scripts finish loading.
3. `index.html` loads the helper scripts in order and ends with `app.js`.
4. `app.js` preloads the mirrored images, audio, and dialogue JSON through `AssetPreloader`.
5. After preload completes, splash music starts and `init()` creates the Three.js scene, camera, renderer, controls, and UI wiring.
6. The first stable render enables the splash `New Game` button.
7. Game mode selection gates actual gameplay; until a mode is chosen, the cube spins in preview mode.

## Core Data Model
The game is built around cube-face tile coordinates.

- Position is tracked as `face`, `u`, and `v`.
- `FACES` defines each cube face normal plus its local `uAxis` and `vAxis`.
- `EDGE_MAP` remaps coordinates when movement crosses from one face to another.
- Tile coordinates are centered around zero using `MIN_TILE_COORD` and `MAX_TILE_COORD`, which are recomputed whenever cube size changes.
- Units also maintain authoritative snapped grid coordinates `gridFace`, `gridU`, and `gridV` for navigation correctness.

This face/tile model is the canonical gameplay coordinate system. World positions are derived from it, not the other way around.

## Main Runtime Loop
`animate()` in `app.js` runs the frame pipeline:

1. Gate on game-mode selection and render preview mode if the game has not started.
2. Handle keyboard input for the currently controlled unit.
3. Pump pending multi-select orders.
4. Update all units and their meshes.
5. Apply multiplayer replay completion checks.
6. Update projectiles, wizard cubes, items, merchants, and merchant triggers.
7. Update world-space UI markers, health bars, counters, route previews, footer HP, selection aura, camera, and debug overlays.
8. Update procedural sky tint and alt-cube wireframe visibility.
9. Render the scene.

## Gameplay Systems

### Units and Roles
Unit classes live in `units.js`:
- `WIZARD`: ranged, can create cubes.
- `ROGUE`: ranged, can walk on cube tops.
- `TANK`: melee, can push cubes.
- `HEALER`: ally support via heal projectiles.

Visual identity is separate from gameplay role through `meshType`.

### Navigation
There are two distinct movement systems:
- Controlled-unit navigation uses the global `navigation` object.
- AI and multi-select navigation use per-entity fields such as `entity.navigationPath` and `entity.navigationPathIndex`.

This split is intentional and fragile. Future movement work must keep those systems separate.

### Pathfinding and Reachability
- `pathfinding.js` handles BFS reachability, grid path search, cross-face pathing, path reconstruction, and safe landing logic.
- `grid.js` owns low-level adjacency and face-wrap helpers.
- `app.js` forwards path queries into `Pathfinding` using the current runtime context.

### Combat and Status
- Clicking enemies on the same face triggers melee or projectile actions based on unit class.
- Books grant special attacks such as `fire` and `bomb` variants.
- Units do not die permanently; they flip to the opposing team and restore to full health.

### Turn-Based and RTS Modes
Turn-based mode is on by default.
- Each unit has a class-based movement budget.
- Actions are tracked separately from movement.
- The player turn, CPU turn, merchant movement, and multiplayer turn handoff all branch through turn-management code in `app.js`.

RTS mode mainly re-enables free movement and multi-select group orders.

### Multiplayer
GunDB sync is built directly into `app.js`.
- Session state is published as snapshots.
- Red-side join waits for an initial snapshot and retries if needed.
- A dedicated debug overlay in `dom.js` mirrors multiplayer logs and connection state.

### Progression and Story
- `levels.json` defines unit rosters, cube size, and item counts.
- `level_designs.json` can override procedural cube placement with curated layouts.
- `overworld.js` handles between-level travel on a spline-based map.
- Town and intro dialogue are driven from JSON plus `dialogState` in `app.js`.

### Persistence
Single-player continue support uses local storage.
- Save key: `flipside_singleplayer_save_v1`.
- Continue appears on the splash screen when a valid single-player snapshot exists.
- Saves are written at stable player-turn boundaries.

## Rendering and Presentation
- Unit sprites are textured planes, not Three.js sprite billboards.
- Tile textures are procedurally generated by biome and cached.
- Some blocking cubes are replaced with rock/tree meshes while keeping the same collision footprint.
- Cosmetic foliage is decorative only and does not affect gameplay.
- `ui.js` renders world-space overlays for health, movement, route previews, move range, destination markers, and selection aura.
- The sky background is a generated day/night texture tied to cube rotation.

## Important Runtime Boundaries
- `app.js` is the only real state authority.
- Helper modules are mostly pure or presentation-oriented and expect context from `app.js`.
- `ui.js` should not become a second state store.
- `pathfinding.js` should remain gameplay-logic focused and renderer-agnostic.
- Android code should stay thin unless the task is specifically about platform behavior.

## Known Fragile Areas
- The two-navigation-system split is the most important invariant in the game.
- Multi-select movement is intentionally brute-force and reissues orders until they stick.
- Pathing correctness depends on `EDGE_MAP`, snapped grid coordinates, and occupancy checks staying in sync.
- Many major systems are interleaved inside `app.js`, so feature work can easily cause cross-system regressions.
- Multiplayer snapshot application and local turn logic are tightly coupled.

## Build and Run
From the repo root:

```bash
./gradlew assembleDebug
```

For release builds, the app expects signing values in `keystore.properties`.

```bash
./gradlew assembleRelease
```

## Release Identity Notes
Before any release build, verify:
- `app/src/main/res/values/strings.xml` contains the intended `app_name`.
- `app/src/main/AndroidManifest.xml` points `android:label`, `android:icon`, and `android:roundIcon` at valid resources.
- `app/src/main/res/drawable/ic_launcher.png` exists and is non-empty.

The launcher name and icon have regressed before, so release identity should always be treated as an explicit checklist item.

## Contributor Notes
- There is no bundler, transpiler, or component framework here. Script order matters.
- If you update architecture notes in either README copy, keep `readme.md` and `app/src/main/assets/www/readme.md` aligned.
- `AGENTS.md` is the maintainer-facing guide for future coding passes.
