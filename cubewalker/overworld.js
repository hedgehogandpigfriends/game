// Overworld Map Module
// Shows a map between levels where player clicks on the road spline to travel to next destination

(function() {
    'use strict';

    // ============ OVERWORLD STATE ============
    const OverworldState = {
        active: false,
        canvas: null,
        ctx: null,
        mapImage: null,
        mapLoaded: false,
        hedgeySprite: null,
        hedgeyLoaded: false,
        hedgeyLoadError: false,
        
        // Current position on spline (0..1)
        hedgeyT: 0,
        
        // Animation state
        isMoving: false,
        moveStartT: 0,
        moveEndT: 0,
        moveStartTime: 0,
        moveDuration: 0,
        moveEndOffsetX: 0,
        moveEndOffsetY: 0,
        
        // Hedgey's current offset (when at a destination with offset)
        hedgeyOffsetX: 0,
        hedgeyOffsetY: 0,
        
        // Level we're transitioning TO
        targetLevel: 1,
        
        // Callback when overworld completes
        onComplete: null,
        
        // Animation frame ID
        animationId: null,
        
        // Camera state (in image pixel coordinates)
        camera: {
            cx: 0,      // Camera center X in image pixels
            cy: 0,      // Camera center Y in image pixels
            zoom: 1.4,  // Zoom level
            targetCx: 0,
            targetCy: 0,
            targetZoom: 1.4
        }
    };

    // ============ SPLINE CONFIGURATION ============
    const MAP_URL = 'local_assets/decentricity.github.io/overmap-small.jpg';
    const HEDGEY_SPRITE_URL = 'local_assets/decentricity.github.io/hedgeywizard_color.webp';
    
    // Road spline points (normalized 0..1 in image space)
    const ROAD_POINTS_NORM = [
        { x: 0.21, y: 0.44 },
        { x: 0.19, y: 0.40 },
        { x: 0.23, y: 0.35 },
        { x: 0.22, y: 0.28 },
        { x: 0.18, y: 0.22 },
        { x: 0.14, y: 0.17 },
        { x: 0.12, y: 0.13 },
        { x: 0.20, y: 0.14 },
        { x: 0.32, y: 0.14 },
        { x: 0.46, y: 0.14 },
        { x: 0.60, y: 0.14 },
        { x: 0.72, y: 0.14 },
        { x: 0.82, y: 0.14 },
        { x: 0.90, y: 0.20 },
        { x: 0.95, y: 0.30 },
        { x: 0.95, y: 0.42 },
        { x: 0.92, y: 0.52 },
        { x: 0.84, y: 0.60 },
        { x: 0.74, y: 0.66 },
        { x: 0.64, y: 0.71 },
        { x: 0.54, y: 0.76 },
        { x: 0.47, y: 0.81 },
        { x: 0.43, y: 0.86 }
    ];

    // Destinations mapped to spline progress t (0..1)
    // These are the "story beats" - where hedgey needs to travel to enter each level
    // Optional offsetX/offsetY in normalized coords (0..1) to adjust marker position
    const DESTINATIONS = {
        1: { name: 'PigHouse', t: 0.05, offsetX: -0.03, offsetY: 0.03 },  // Level 0->1 target (moved left and down)
        2: { name: 'BoarbarianShackTopLeft', t: 0.22 }, // Level 1->2 target
        3: { name: 'MedicatsClinic', t: 0.55 },    // Level 2->3 target
        4: { name: 'TownGate', t: 0.92 },          // Level 3->4 target
        5: { name: 'Lake', t: 0.98 }               // Level 4->5 target
    };

    // Click detection threshold (in image pixels)
    const CLICK_RADIUS_IMG = 60; // threshold in image pixels (expanded for larger destination marker)
    const T_TOLERANCE = 0.08; // Must click within this t-range of destination
    
    // Camera smoothing
    const CAMERA_LERP_SPEED = 0.08;

    // ============ SPLINE MATH ============
    
    // Catmull-Rom spline interpolation
    function catmullRom(p0, p1, p2, p3, t) {
        const t2 = t * t;
        const t3 = t2 * t;
        return {
            x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        };
    }

    // Get position on spline at progress t (0..1) in normalized coords
    function getSplinePosition(t) {
        const points = ROAD_POINTS_NORM;
        const n = points.length - 1;
        
        // Clamp t
        t = Math.max(0, Math.min(1, t));
        
        // Find which segment we're in
        const segmentT = t * n;
        const i = Math.floor(segmentT);
        const localT = segmentT - i;
        
        // Get 4 control points for Catmull-Rom
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[Math.min(n, i + 1)];
        const p3 = points[Math.min(n, i + 2)];
        
        return catmullRom(p0, p1, p2, p3, localT);
    }

    // Convert normalized coords to image pixel coords
    function normToImage(normX, normY, imgWidth, imgHeight) {
        return {
            x: normX * imgWidth,
            y: normY * imgHeight
        };
    }
    
    // Convert image pixel coords to screen (canvas) coords using current camera
    function imageToScreen(imgX, imgY, cam, canvasWidth, canvasHeight, imgWidth, imgHeight) {
        const viewW = canvasWidth / cam.zoom;
        const viewH = canvasHeight / cam.zoom;
        const sx = cam.cx - viewW / 2;
        const sy = cam.cy - viewH / 2;
        
        return {
            x: (imgX - sx) * cam.zoom,
            y: (imgY - sy) * cam.zoom
        };
    }
    
    // Convert screen (canvas) coords to image pixel coords using current camera
    function screenToImage(screenX, screenY, cam, canvasWidth, canvasHeight) {
        const viewW = canvasWidth / cam.zoom;
        const viewH = canvasHeight / cam.zoom;
        const sx = cam.cx - viewW / 2;
        const sy = cam.cy - viewH / 2;
        
        return {
            x: sx + screenX / cam.zoom,
            y: sy + screenY / cam.zoom
        };
    }
    
    // Clamp camera to image bounds (no whitespace)
    function clampCamera(cam, canvasWidth, canvasHeight, imgWidth, imgHeight) {
        const viewW = canvasWidth / cam.zoom;
        const viewH = canvasHeight / cam.zoom;
        
        // Clamp so view window stays within image
        cam.cx = Math.max(viewW / 2, Math.min(imgWidth - viewW / 2, cam.cx));
        cam.cy = Math.max(viewH / 2, Math.min(imgHeight - viewH / 2, cam.cy));
        
        // If image is smaller than view in either dimension, center it
        if (viewW >= imgWidth) {
            cam.cx = imgWidth / 2;
        }
        if (viewH >= imgHeight) {
            cam.cy = imgHeight / 2;
        }
    }
    
    // Update camera to ensure both Hedgey AND destination marker are visible
    function updateCamera(hedgeyImgX, hedgeyImgY, canvasWidth, canvasHeight, imgWidth, imgHeight) {
        const cam = OverworldState.camera;
        
        // Get destination position in image coordinates
        const destT = DESTINATIONS[OverworldState.targetLevel];
        if (!destT) {
            // No destination, just follow hedgey
            cam.targetCx = hedgeyImgX;
            cam.targetCy = hedgeyImgY;
        } else {
            const destNorm = getSplinePosition(destT.t);
            // Apply optional offset (in normalized coords) for marker position adjustment
            const offsetX = destT.offsetX || 0;
            const offsetY = destT.offsetY || 0;
            const destImg = normToImage(destNorm.x + offsetX, destNorm.y + offsetY, imgWidth, imgHeight);
            
            // Calculate bounding box that includes both Hedgey and destination
            // Account for Hedgey sprite size (320px sprite, positioned above the point)
            const hedgeySpriteHeight = 320;
            const hedgeySpriteWidth = 320;
            const destMarkerRadius = 65; // Arrow + marker size
            
            // Hedgey bounds (sprite is centered horizontally, but drawn above the point)
            const hedgeyLeft = hedgeyImgX - hedgeySpriteWidth / 2;
            const hedgeyRight = hedgeyImgX + hedgeySpriteWidth / 2;
            const hedgeyTop = hedgeyImgY - hedgeySpriteHeight;
            const hedgeyBottom = hedgeyImgY;
            
            // Destination bounds (marker with arrow above it)
            const destLeft = destImg.x - destMarkerRadius;
            const destRight = destImg.x + destMarkerRadius;
            const destTop = destImg.y - destMarkerRadius - 80; // Extra for bouncing arrow
            const destBottom = destImg.y + destMarkerRadius;
            
            // Combined bounding box
            const boundsLeft = Math.min(hedgeyLeft, destLeft);
            const boundsRight = Math.max(hedgeyRight, destRight);
            const boundsTop = Math.min(hedgeyTop, destTop);
            const boundsBottom = Math.max(hedgeyBottom, destBottom);
            
            // Add padding (20% on each side)
            const padding = 0.2;
            const boundsWidth = boundsRight - boundsLeft;
            const boundsHeight = boundsBottom - boundsTop;
            const paddedWidth = boundsWidth * (1 + padding * 2);
            const paddedHeight = boundsHeight * (1 + padding * 2);
            
            // Center of the bounding box
            const centerX = (boundsLeft + boundsRight) / 2;
            const centerY = (boundsTop + boundsBottom) / 2;
            
            // Calculate required zoom to fit the bounding box
            // zoom = canvasSize / viewSize, so viewSize = canvasSize / zoom
            // We need viewSize >= paddedSize, so zoom <= canvasSize / paddedSize
            const requiredZoomX = canvasWidth / paddedWidth;
            const requiredZoomY = canvasHeight / paddedHeight;
            const requiredZoom = Math.min(requiredZoomX, requiredZoomY);
            
            // Clamp zoom to reasonable bounds (don't zoom out too far or in too much)
            const minZoom = 0.5;  // Don't zoom out too much
            const maxZoom = 2.0;  // Don't zoom in too much
            const targetZoom = Math.max(minZoom, Math.min(maxZoom, requiredZoom));
            
            // Set camera targets
            cam.targetCx = centerX;
            cam.targetCy = centerY;
            cam.targetZoom = targetZoom;
        }
        
        // Lerp camera towards target
        cam.cx += (cam.targetCx - cam.cx) * CAMERA_LERP_SPEED;
        cam.cy += (cam.targetCy - cam.cy) * CAMERA_LERP_SPEED;
        cam.zoom += (cam.targetZoom - cam.zoom) * CAMERA_LERP_SPEED;
        
        // Clamp to bounds
        clampCamera(cam, canvasWidth, canvasHeight, imgWidth, imgHeight);
    }
    
    // Initialize camera zoom based on screen size
    function initCameraZoom(canvasWidth) {
        // Mobile-ish widths get higher zoom, desktop gets lower
        if (canvasWidth < 800) {
            OverworldState.camera.zoom = 1.6;
            OverworldState.camera.targetZoom = 1.6;
        } else {
            OverworldState.camera.zoom = 1.2;
            OverworldState.camera.targetZoom = 1.2;
        }
    }

    // Find nearest point on spline to an image pixel position
    function findNearestSplineT(imgClickX, imgClickY, imgWidth, imgHeight) {
        let bestT = 0;
        let bestDist = Infinity;
        
        // Sample spline at many points
        const samples = 200;
        for (let i = 0; i <= samples; i++) {
            const t = i / samples;
            const normPos = getSplinePosition(t);
            const imgPos = normToImage(normPos.x, normPos.y, imgWidth, imgHeight);
            
            const dx = imgPos.x - imgClickX;
            const dy = imgPos.y - imgClickY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < bestDist) {
                bestDist = dist;
                bestT = t;
            }
        }
        
        return { t: bestT, distance: bestDist };
    }

    // ============ RENDERING ============
    
    function drawSplineGlow(ctx, canvasWidth, canvasHeight, imgWidth, imgHeight, cam) {
        // Spline/road lines are hidden - only draw the destination marker
        
        // Draw destination marker (larger, high-contrast, with arrow)
        const destT = DESTINATIONS[OverworldState.targetLevel];
        if (destT) {
            const normPos = getSplinePosition(destT.t);
            // Apply optional offset (in normalized coords) for marker position adjustment
            const offsetX = destT.offsetX || 0;
            const offsetY = destT.offsetY || 0;
            const imgPos = normToImage(normPos.x + offsetX, normPos.y + offsetY, imgWidth, imgHeight);
            const screenPos = imageToScreen(imgPos.x, imgPos.y, cam, canvasWidth, canvasHeight, imgWidth, imgHeight);
            
            // Pulsing effect
            const pulse = 0.85 + 0.15 * Math.sin(Date.now() * 0.006);
            const time = Date.now() * 0.004;
            
            // Large outer glow ring (pulsing)
            ctx.beginPath();
            ctx.arc(screenPos.x, screenPos.y, 40 * pulse, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 220, 80, 0.25)';
            ctx.fill();
            
            // Mid ring with strong border
            ctx.beginPath();
            ctx.arc(screenPos.x, screenPos.y, 28 * pulse, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 180, 50, 0.5)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.lineWidth = 3;
            ctx.stroke();
            
            // Inner bright core
            ctx.beginPath();
            ctx.arc(screenPos.x, screenPos.y, 16, 0, Math.PI * 2);
            const gradient = ctx.createRadialGradient(
                screenPos.x, screenPos.y, 0,
                screenPos.x, screenPos.y, 16
            );
            gradient.addColorStop(0, 'rgba(255, 255, 200, 1)');
            gradient.addColorStop(0.5, 'rgba(255, 200, 80, 1)');
            gradient.addColorStop(1, 'rgba(255, 150, 50, 1)');
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.strokeStyle = 'rgba(80, 40, 0, 0.8)';
            ctx.lineWidth = 2;
            ctx.stroke();
            
            // Draw bouncing arrow pointing at the marker
            const arrowBounce = Math.sin(time * 2) * 8;
            const arrowX = screenPos.x;
            const arrowY = screenPos.y - 65 - arrowBounce;
            
            // Arrow shadow
            ctx.save();
            ctx.translate(arrowX + 2, arrowY + 2);
            ctx.beginPath();
            ctx.moveTo(0, 20);
            ctx.lineTo(-12, 0);
            ctx.lineTo(-5, 0);
            ctx.lineTo(-5, -18);
            ctx.lineTo(5, -18);
            ctx.lineTo(5, 0);
            ctx.lineTo(12, 0);
            ctx.closePath();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
            ctx.fill();
            ctx.restore();
            
            // Arrow body
            ctx.save();
            ctx.translate(arrowX, arrowY);
            ctx.beginPath();
            ctx.moveTo(0, 20);      // Arrow tip pointing down
            ctx.lineTo(-12, 0);     // Left wing
            ctx.lineTo(-5, 0);      // Left inner
            ctx.lineTo(-5, -18);    // Left shaft top
            ctx.lineTo(5, -18);     // Right shaft top
            ctx.lineTo(5, 0);       // Right inner
            ctx.lineTo(12, 0);      // Right wing
            ctx.closePath();
            
            // Arrow gradient fill
            const arrowGradient = ctx.createLinearGradient(0, -18, 0, 20);
            arrowGradient.addColorStop(0, '#ffeb3b');
            arrowGradient.addColorStop(0.5, '#ffc107');
            arrowGradient.addColorStop(1, '#ff9800');
            ctx.fillStyle = arrowGradient;
            ctx.fill();
            
            // Arrow border
            ctx.strokeStyle = 'rgba(80, 40, 0, 0.9)';
            ctx.lineWidth = 2;
            ctx.stroke();
            
            // Arrow highlight
            ctx.beginPath();
            ctx.moveTo(-3, -15);
            ctx.lineTo(-3, -5);
            ctx.lineTo(-8, 0);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
            
            // "TAP" text label
            ctx.font = 'bold 14px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            // Text shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fillText('TAP', arrowX + 1, arrowY - 28 + 1);
            
            // Text
            ctx.fillStyle = '#ffffff';
            ctx.fillText('TAP', arrowX, arrowY - 28);
        }
    }

    function drawHedgey(ctx, canvasWidth, canvasHeight, imgWidth, imgHeight, cam) {
        // Get current position
        let currentT = OverworldState.hedgeyT;
        let bobOffset = 0;
        let currentOffsetX = 0;
        let currentOffsetY = 0;
        
        // If moving, animate along spline
        if (OverworldState.isMoving) {
            const elapsed = (Date.now() - OverworldState.moveStartTime) / 1000;
            const progress = Math.min(1, elapsed / OverworldState.moveDuration);
            
            // Ease in-out
            const eased = progress < 0.5 
                ? 2 * progress * progress 
                : 1 - Math.pow(-2 * progress + 2, 2) / 2;
            
            currentT = OverworldState.moveStartT + (OverworldState.moveEndT - OverworldState.moveStartT) * eased;
            
            // Interpolate offset from 0 to destination offset as we approach end
            // This makes hedgey smoothly curve toward the marker at the end
            currentOffsetX = (OverworldState.moveEndOffsetX || 0) * eased;
            currentOffsetY = (OverworldState.moveEndOffsetY || 0) * eased;
            
            // Hop-walk bob effect
            bobOffset = Math.sin(progress * Math.PI * 6) * 8;
            
            // Check if movement complete
            if (progress >= 1) {
                OverworldState.isMoving = false;
                OverworldState.hedgeyT = OverworldState.moveEndT;
                // Store final offset so hedgey stays at marker position
                OverworldState.hedgeyOffsetX = OverworldState.moveEndOffsetX || 0;
                OverworldState.hedgeyOffsetY = OverworldState.moveEndOffsetY || 0;
                
                // Trigger completion after brief pause
                setTimeout(() => {
                    fadeOutAndComplete();
                }, 200);
            }
        } else {
            // Use stored offset when not moving (for when hedgey is at a destination)
            currentOffsetX = OverworldState.hedgeyOffsetX || 0;
            currentOffsetY = OverworldState.hedgeyOffsetY || 0;
        }
        
        const normPos = getSplinePosition(currentT);
        // Apply offset to hedgey's position (so it ends up at the marker location)
        const imgPos = normToImage(normPos.x + currentOffsetX, normPos.y + currentOffsetY, imgWidth, imgHeight);
        
        // Update camera to follow Hedgey
        updateCamera(imgPos.x, imgPos.y, canvasWidth, canvasHeight, imgWidth, imgHeight);
        
        // Convert to screen position
        const screenPos = imageToScreen(imgPos.x, imgPos.y, cam, canvasWidth, canvasHeight, imgWidth, imgHeight);
        
        // Check if hedgey sprite is loaded
        if (OverworldState.hedgeyLoaded && OverworldState.hedgeySprite) {
            // Draw hedgey sprite (5x size for better visibility)
            // Sprite offset from spline position (to better align with road)
            const spriteOffsetX = 45;  // Offset right
            const spriteOffsetY = 35;  // Offset down
            const spriteSize = 320;
            ctx.drawImage(
                OverworldState.hedgeySprite,
                screenPos.x - spriteSize / 2 + spriteOffsetX,
                screenPos.y - spriteSize - bobOffset + spriteOffsetY,
                spriteSize,
                spriteSize
            );
        } else {
            // Draw placeholder circle until sprite loads
            ctx.beginPath();
            ctx.arc(screenPos.x, screenPos.y - 20 - bobOffset, 12, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(100, 200, 255, 0.8)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }

    function render() {
        if (!OverworldState.active) return;
        
        const canvas = OverworldState.canvas;
        const ctx = OverworldState.ctx;
        
        if (!canvas || !ctx) return;
        
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;
        
        // Clear
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        
        // Draw background image with camera
        if (OverworldState.mapLoaded && OverworldState.mapImage) {
            const img = OverworldState.mapImage;
            const imgWidth = img.width;
            const imgHeight = img.height;
            const cam = OverworldState.camera;
            
            // Calculate view window in image pixels
            const viewW = canvasWidth / cam.zoom;
            const viewH = canvasHeight / cam.zoom;
            
            // Source rectangle (clamped to image bounds)
            const sx = cam.cx - viewW / 2;
            const sy = cam.cy - viewH / 2;
            const sw = viewW;
            const sh = viewH;
            
            // Draw the cropped/zoomed portion of the map
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
            
            // Draw spline glow (with camera transform)
            drawSplineGlow(ctx, canvasWidth, canvasHeight, imgWidth, imgHeight, cam);
            
            // Draw hedgey (with camera transform) - also updates camera position
            drawHedgey(ctx, canvasWidth, canvasHeight, imgWidth, imgHeight, cam);
        } else {
            // Loading state
            ctx.fillStyle = '#1a1a1a';
            ctx.fillRect(0, 0, canvasWidth, canvasHeight);
            ctx.fillStyle = '#ffd700';
            ctx.font = '24px Caveat, cursive';
            ctx.textAlign = 'center';
            ctx.fillText('Loading map...', canvasWidth / 2, canvasHeight / 2);
        }
        
        // Continue animation loop
        OverworldState.animationId = requestAnimationFrame(render);
    }

    // ============ INTERACTION ============
    
    function handleClick(e) {
        if (!OverworldState.active || OverworldState.isMoving) return;
        if (!OverworldState.mapLoaded || !OverworldState.mapImage) return;
        
        const canvas = OverworldState.canvas;
        const rect = canvas.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;
        
        // Scale for canvas resolution
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const canvasX = screenX * scaleX;
        const canvasY = screenY * scaleY;
        
        const img = OverworldState.mapImage;
        const cam = OverworldState.camera;
        
        // Convert screen click to image coordinates
        const imgClick = screenToImage(canvasX, canvasY, cam, canvas.width, canvas.height);
        
        // Check if click is near the target destination marker (WITH offset applied)
        // This ensures clicking on the visible marker dot triggers the movement
        const destT = DESTINATIONS[OverworldState.targetLevel];
        if (!destT) return;
        
        // Calculate the destination marker position (with offset, matching where marker is drawn)
        const destNorm = getSplinePosition(destT.t);
        const offsetX = destT.offsetX || 0;
        const offsetY = destT.offsetY || 0;
        const destImg = normToImage(destNorm.x + offsetX, destNorm.y + offsetY, img.width, img.height);
        
        // Check distance from click to destination marker
        const dx = imgClick.x - destImg.x;
        const dy = imgClick.y - destImg.y;
        const distToMarker = Math.sqrt(dx * dx + dy * dy);
        
        if (distToMarker > CLICK_RADIUS_IMG) {
            return; // Too far from destination marker
        }
        
        // Start moving hedgey to destination (pass the offset for final position)
        startHedgeyMovement(destT.t, offsetX, offsetY);
    }

    function startHedgeyMovement(targetT, offsetX = 0, offsetY = 0) {
        OverworldState.isMoving = true;
        OverworldState.moveStartT = OverworldState.hedgeyT;
        OverworldState.moveEndT = targetT;
        OverworldState.moveStartTime = Date.now();
        // Store destination offset so hedgey ends at the marker position
        OverworldState.moveEndOffsetX = offsetX;
        OverworldState.moveEndOffsetY = offsetY;
        
        // Duration based on distance
        const distance = Math.abs(targetT - OverworldState.hedgeyT);
        OverworldState.moveDuration = 1.2 + distance * 1.5; // 1.2s to 2.7s
    }

    function fadeOutAndComplete() {
        const canvas = OverworldState.canvas;
        if (!canvas) {
            completeOverworld();
            return;
        }
        
        // Fade out
        canvas.style.transition = 'opacity 0.3s ease';
        canvas.style.opacity = '0';
        
        setTimeout(() => {
            completeOverworld();
        }, 300);
    }

    function completeOverworld() {
        // Clean up
        if (OverworldState.animationId) {
            cancelAnimationFrame(OverworldState.animationId);
            OverworldState.animationId = null;
        }
        
        if (OverworldState.canvas) {
            OverworldState.canvas.removeEventListener('click', handleClick);
            OverworldState.canvas.removeEventListener('touchend', handleTouchEnd);
            if (OverworldState.canvas.parentNode) {
                OverworldState.canvas.parentNode.removeChild(OverworldState.canvas);
            }
            OverworldState.canvas = null;
            OverworldState.ctx = null;
        }
        
        OverworldState.active = false;
        
        // Call completion callback
        if (OverworldState.onComplete) {
            OverworldState.onComplete();
            OverworldState.onComplete = null;
        }
    }

    function handleTouchEnd(e) {
        e.preventDefault();
        if (e.changedTouches.length > 0) {
            const touch = e.changedTouches[0];
            handleClick({ clientX: touch.clientX, clientY: touch.clientY });
        }
    }

    // ============ PUBLIC API ============
    
    /**
     * Check if overworld should be shown for this level transition
     * @param {number} fromLevel - Level just completed
     * @param {number} toLevel - Level about to start
     * @returns {boolean}
     */
    function shouldShowOverworld(fromLevel, toLevel) {
        // Show overworld for transitions 0->1, 1->2, 2->3, 3->4, 4->5
        return toLevel >= 1 && toLevel <= 5 && fromLevel === toLevel - 1;
    }

    /**
     * Show the overworld map
     * @param {number} targetLevel - The level player is going to
     * @param {function} onComplete - Callback when overworld interaction is complete
     */
    function show(targetLevel, onComplete) {
        if (OverworldState.active) return;
        
        OverworldState.active = true;
        OverworldState.targetLevel = targetLevel;
        OverworldState.onComplete = onComplete;
        OverworldState.isMoving = false;
        
        // Set hedgey's starting position based on previous destination
        // For level 1, start at 0. Otherwise start at previous destination
        if (targetLevel <= 1) {
            OverworldState.hedgeyT = 0;
        } else {
            const prevDest = DESTINATIONS[targetLevel - 1];
            OverworldState.hedgeyT = prevDest ? prevDest.t : 0;
        }
        
        // Reset camera position to hedgey's starting position
        // (will be properly set once map loads)
        OverworldState.camera.cx = 0;
        OverworldState.camera.cy = 0;
        
        // Create canvas overlay
        const canvas = document.createElement('canvas');
        canvas.id = 'overworld-canvas';
        canvas.width = window.innerWidth * window.devicePixelRatio;
        canvas.height = window.innerHeight * window.devicePixelRatio;
        canvas.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            z-index: 2000;
            cursor: pointer;
            opacity: 0;
            transition: opacity 0.3s ease;
        `;
        
        document.body.appendChild(canvas);
        OverworldState.canvas = canvas;
        OverworldState.ctx = canvas.getContext('2d');
        
        // Event listeners
        canvas.addEventListener('click', handleClick);
        canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
        
        // Handle resize
        const resizeHandler = () => {
            canvas.width = window.innerWidth * window.devicePixelRatio;
            canvas.height = window.innerHeight * window.devicePixelRatio;
        };
        window.addEventListener('resize', resizeHandler);
        canvas._resizeHandler = resizeHandler;
        
        // Load assets
        loadAssets(() => {
            // Initialize camera zoom based on screen size
            initCameraZoom(canvas.width);
            
            // Initialize camera position to hedgey's starting position
            if (OverworldState.mapImage) {
                const normPos = getSplinePosition(OverworldState.hedgeyT);
                const imgPos = normToImage(normPos.x, normPos.y, OverworldState.mapImage.width, OverworldState.mapImage.height);
                OverworldState.camera.cx = imgPos.x;
                OverworldState.camera.cy = imgPos.y;
                OverworldState.camera.targetCx = imgPos.x;
                OverworldState.camera.targetCy = imgPos.y;
                
                // Clamp immediately
                clampCamera(OverworldState.camera, canvas.width, canvas.height, OverworldState.mapImage.width, OverworldState.mapImage.height);
            }
            
            // Fade in
            requestAnimationFrame(() => {
                canvas.style.opacity = '1';
            });
            
            // Start render loop
            render();
        });
    }

    function loadAssets(onReady) {
        let assetsLoaded = 0;
        const totalAssets = 2;
        
        function checkReady() {
            assetsLoaded++;
            if (assetsLoaded >= totalAssets && onReady) {
                onReady();
            }
        }
        
        // Load map image
        if (!OverworldState.mapLoaded) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                OverworldState.mapImage = img;
                OverworldState.mapLoaded = true;
                checkReady();
            };
            img.onerror = () => {
                console.error('Failed to load overworld map');
                checkReady();
            };
            img.src = MAP_URL;
        } else {
            checkReady();
        }
        
        // Load hedgey sprite with proper preloading
        if (!OverworldState.hedgeyLoaded && !OverworldState.hedgeyLoadError) {
            const sprite = new Image();
            sprite.crossOrigin = 'anonymous';
            sprite.onload = () => {
                OverworldState.hedgeySprite = sprite;
                OverworldState.hedgeyLoaded = true;
                OverworldState.hedgeyLoadError = false;
                console.log('[Overworld] Hedgey sprite loaded successfully:', HEDGEY_SPRITE_URL);
                checkReady();
            };
            sprite.onerror = (err) => {
                console.error('[Overworld] Failed to load hedgey sprite. URL:', HEDGEY_SPRITE_URL, 'Error:', err);
                OverworldState.hedgeyLoadError = true;
                OverworldState.hedgeyLoaded = false;
                checkReady(); // Still proceed, will show placeholder
            };
            sprite.src = HEDGEY_SPRITE_URL;
        } else {
            checkReady();
        }
    }

    /**
     * Check if overworld is currently active
     * @returns {boolean}
     */
    function isActive() {
        return OverworldState.active;
    }

    /**
     * Force close the overworld (e.g., for cleanup)
     */
    function forceClose() {
        if (OverworldState.active) {
            completeOverworld();
        }
    }

    // ============ EXPORT MODULE ============
    window.OverworldModule = {
        shouldShowOverworld,
        show,
        isActive,
        forceClose
    };
})();