# Cube Walker - 3D Sprite Platformer

Create a minimal Three.js browser game where a 2D transparent PNG sprite walks on the OUTSIDE surface of a cube, with gravity always pointing toward the cube center. This is a physics-defying walking simulator with seamless edge transitions.

## App Type
**Three.js App** - This requires 3D rendering, camera controls, and sprite orientation in 3D space.

## Core Concept
A wizard character walks across all 6 faces of a floating cube in space. The player can walk in any direction, and when reaching an edge, seamlessly transitions to the adjacent face while maintaining movement direction. Gravity always pulls toward the cube's center.

## Visual Elements

### Scene Setup
- **Cube**: 5x5x5 world units centered at origin (0,0,0)
- **Grid Lines**: Each face shows a 5x5 grid (1-unit spacing) with subtle visible lines
- **Background**: Neutral gradient or solid color (dark blue/purple space theme works well)
- **Lighting**: Ambient light + directional light for soft shadows and visibility

### Player Sprite
- **Asset**: Load `https://decentricity.github.io/hedgeywizard_color.png` with CORS-safe settings
- **Rendering**: PlaneGeometry mesh with transparent PNG texture (NOT Three.js Sprite)
- **Scaling**: Keep pixel-art crisp, use nearest-neighbor filtering
- **Size**: Approximately 0.8-1.0 world units tall
- **Animation**: Subtle bob/sway when moving (sine wave on Y position)

### Debug Overlay
- Small semi-transparent panel in top-left corner
- Display: Current face (+X, -X, +Y, -Y, +Z, -Z)
- Display: Local coordinates (u, v) with 2 decimal places
- Display: World position (x, y, z)
- Toggle with SPACE key
- Initially visible for debugging

### Mobile Controls
- **Virtual Joystick**: Left side of screen, circular touch area
- **Optional**: Right side swipe for camera rotation
- Semi-transparent, doesn't obstruct view

## Technical Requirements

### Player State System
```
Face-based coordinate system:
- face ∈ {+x, -x, +y, -y, +z, -z}
- local coords (u, v) each in range [-2.5, +2.5]
- Convert to 3D world position each frame
```

### Edge Transition Logic (CRITICAL)
- Implement explicit adjacency table for all 12 cube edges
- When u or v exceeds ±2.5, seamlessly transition to adjacent face
- Remap coordinates correctly so movement continues in same direction
- NO stuttering, teleporting, or control inversion
- Constant speed maintained across edges

### Gravity & Orientation
- Gravity always points toward cube center: `gravity = normalize(origin - playerPos)`
- Player "up" is opposite gravity (outward from cube center)
- Sprite stands perpendicular to surface
- Sprite rotates around up-axis to face movement direction
- When idle, maintain last facing direction

### Controls
**Desktop:**
- WASD or Arrow keys for movement
- Camera-relative movement (project camera vectors onto surface tangent plane)
- W = forward relative to camera view, not global axes

**Mobile:**
- On-screen joystick for same camera-relative movement

### Camera System
- Third-person follow camera
- Fixed distance from player (7-10 units)
- Offset slightly "above" relative to player's up vector
- Always looks at player
- Smooth lerp/slerp damping for edge transitions
- NO first-person or pointer lock

## Styling Preferences

### Color Palette
- Cube faces: Subtle different tints per face for orientation
- Grid lines: Thin, semi-transparent white or light gray
- Background: Dark gradient (space-like)
- UI overlay: Dark semi-transparent with white text

### UI Text
- Monospace font for debug info
- Small size, non-intrusive
- High contrast for readability

## Functionality Priorities
1. **Correct edge traversal** - Seamless face transitions
2. **Camera-relative controls** - Intuitive movement regardless of orientation
3. **Smooth camera follow** - Especially across edge transitions
4. **Proper sprite orientation** - Always stands on surface, faces movement
5. **Mobile support** - Touch joystick working

## Footer
Include a small "Remix on Berrry" link at bottom of the debug overlay or as a subtle on-screen element.