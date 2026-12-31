// UI Module - Health bars, markers, overlays
// Extracted from app.js for better organization

(function() {
    'use strict';

    // ============ UI MODULE ============
    // These functions depend on globals from app.js that must be passed via context
    // Context object must include:
    //   - cubeGroup, FACES, camera
    //   - getWorldPosition, hasBuildingCube, getUnitTeamColor, getUnitGlowColor
    //   - allUnits, controlledCharacter, navigation, tileMarkers, healthBars, moveCounters, routeMarkers
    //   - MIN_TILE_COORD, MAX_TILE_COORD, HOP_HEIGHT
    //   - turnBasedMode, stepsTakenThisTurn, actionTakenThisTurn, MOVEMENT_LIMITS
    //   - isOnBlueTeam, isLocalTeam, getControlledEntity, getMovementLimitForClass
    //   - gatherDialogHealthBarsHidden, gatherDialogMoveCountersHidden
    //   - findPathAvoidingCubes, isControlledByLocalPlayer

    // Helper to create a simple plane mesh
    function createPlaneMesh(w, h, color, opacity = 0.9) {
        return new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide })
        );
    }

    // Orient an object to face a cube face's normal
    function orientToFace(obj, faceData) {
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceData.normal);
        const rotatedUp = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
        const angle = Math.atan2(rotatedUp.clone().cross(faceData.vAxis).dot(faceData.normal), rotatedUp.dot(faceData.vAxis));
        quat.premultiply(new THREE.Quaternion().setFromAxisAngle(faceData.normal, angle));
        obj.quaternion.copy(quat);
    }

    // ============ HEALTH BARS ============
    function createHealthBar(entity, ctx) {
        const color = ctx.getUnitTeamColor(entity);
        const group = new THREE.Group();
        
        const bg = createPlaneMesh(0.6, 0.08, 0x1a1a1a, 0.7);
        bg.position.z = -0.001;
        group.add(bg);
        
        const fill = createPlaneMesh(0.56, 0.05, color);
        fill.userData.originalWidth = 0.56;
        group.add(fill);
        
        const glow = createPlaneMesh(0.56, 0.02, ctx.getUnitGlowColor(entity), 0.6);
        glow.position.set(0, 0.01, 0.001);
        group.add(glow);
        
        group.userData.fillBar = fill;
        group.userData.glowBar = glow;
        return group;
    }

    function createHealthBars(ctx) {
        ctx.allUnits.forEach(({ entity, key }) => {
            const bar = createHealthBar(entity, ctx);
            ctx.cubeGroup.add(bar);
            ctx.healthBars[key] = bar;
        });
    }

    function updateHealthBar(healthBar, entity, face, u, v, onCube, ctx) {
        if (!healthBar) return;
        
        const faceData = ctx.FACES[face];
        const pos = ctx.getWorldPosition(face, u, v);
        pos.addScaledVector(faceData.normal, 0.45 + (onCube ? 0.9 : 0) + 0.55);
        healthBar.position.copy(pos);
        orientToFace(healthBar, faceData);
        
        const pct = Math.max(0, entity.currentHP / entity.maxHP);
        const fill = healthBar.userData.fillBar;
        const glow = healthBar.userData.glowBar;
        
        // Dirty check: skip fill/glow updates if HP percentage hasn't changed
        const lastPct = healthBar.userData.lastPct;
        const pctChanged = lastPct === undefined || Math.abs(lastPct - pct) > 0.001;
        
        if (pctChanged) {
            healthBar.userData.lastPct = pct;
            if (fill) {
                const origW = fill.userData.originalWidth;
                fill.scale.x = pct;
                fill.position.x = (origW - origW * pct) / -2;
            }
            if (glow) {
                glow.scale.x = pct;
                glow.position.x = (0.56 - 0.56 * pct) / -2;
            }
        }
        
        // Low HP pulse still needs per-frame update for animation
        if (fill && pct < 0.3) {
            fill.material.opacity = 0.9 * (0.7 + 0.3 * Math.sin(Date.now() * 0.01));
        } else if (fill && pctChanged) {
            fill.material.opacity = 0.9;
        }
    }

    function updateHealthBars(ctx) {
        // Skip update if health bars are hidden during dialog
        if (ctx.gatherDialogHealthBarsHidden) return;
        
        ctx.allUnits.forEach(({ entity, key }) => {
            const bar = ctx.healthBars[key];
            if (!bar) return;
            
            let displayFace, displayU, displayV;
            const isControlled = key === ctx.controlledCharacter && ctx.isOnBlueTeam(entity);
            const entityNav = isControlled ? ctx.navigation : entity;
            
            if (entityNav.isHopping) {
                displayFace = entityNav.hopStartFace;
                displayU = entityNav.hopStartU + (entityNav.hopEndU - entityNav.hopStartU) * entityNav.hopProgress;
                displayV = entityNav.hopStartV + (entityNav.hopEndV - entityNav.hopStartV) * entityNav.hopProgress;
            } else {
                displayFace = entity.face;
                displayU = Math.round(entity.u);
                displayV = Math.round(entity.v);
            }
            const onCube = entity.unitClass.canWalkOnCubes && ctx.hasBuildingCube(displayFace, Math.round(displayU), Math.round(displayV));
            updateHealthBar(bar, entity, displayFace, displayU, displayV, onCube, ctx);
        });
    }

    // ============ TILE MARKERS ============
    function createTileMarker(entity, ctx) {
        const geometry = new THREE.CircleGeometry(0.15, 32);
        const material = new THREE.MeshBasicMaterial({
            color: ctx.getUnitTeamColor(entity),
            transparent: true, opacity: 0.9, side: THREE.DoubleSide
        });
        const marker = new THREE.Mesh(geometry, material);
        
        const glowGeometry = new THREE.CircleGeometry(0.08, 32);
        const glowMaterial = new THREE.MeshBasicMaterial({
            color: ctx.getUnitGlowColor(entity),
            transparent: true, opacity: 0.95, side: THREE.DoubleSide
        });
        const glow = new THREE.Mesh(glowGeometry, glowMaterial);
        glow.position.z = 0.001;
        marker.add(glow);
        ctx.cubeGroup.add(marker);
        return marker;
    }

    function createTileMarkers(ctx) {
        ctx.allUnits.forEach(({ entity, key }) => {
            ctx.tileMarkers[key] = createTileMarker(entity, ctx);
        });
    }

    function updateTileMarkers(ctx) {
        const time = Date.now() * 0.003;
        const MARKER_HEIGHT = 0.06;
        
        ctx.allUnits.forEach(({ entity, key }, index) => {
            const marker = ctx.tileMarkers[key];
            if (!marker) return;
            
            let displayFace, displayU, displayV;
            const isControlled = key === ctx.controlledCharacter && ctx.isOnBlueTeam(entity);
            const entityNav = isControlled ? ctx.navigation : entity;
            
            if (entityNav.isHopping) {
                displayFace = entityNav.hopStartFace;
                displayU = entityNav.hopStartU + (entityNav.hopEndU - entityNav.hopStartU) * entityNav.hopProgress;
                displayV = entityNav.hopStartV + (entityNav.hopEndV - entityNav.hopStartV) * entityNav.hopProgress;
            } else {
                displayFace = entity.face;
                displayU = Math.round(entity.u);
                displayV = Math.round(entity.v);
            }
            
            const faceData = ctx.FACES[displayFace];
            const tilePos = ctx.getWorldPosition(displayFace, displayU, displayV);
            const onCube = entity.unitClass.canWalkOnCubes && ctx.hasBuildingCube(displayFace, Math.round(displayU), Math.round(displayV));
            tilePos.addScaledVector(faceData.normal, MARKER_HEIGHT + (onCube ? 0.9 : 0));
            marker.position.copy(tilePos);
            
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceData.normal);
            marker.quaternion.copy(quaternion);
            
            const pulse = 0.8 + 0.2 * Math.sin(time + index * 2);
            marker.material.opacity = 0.9 * pulse;
            marker.children[0].material.opacity = 0.95 * pulse;
        });
    }

    // ============ MOVE COUNTERS ============
    function createMoveCounter() {
        const counterGroup = new THREE.Group();
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#3399ff';
        ctx.font = 'bold 96px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('7', 64, 64);
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthTest: true });
        const geometry = new THREE.PlaneGeometry(0.8, 0.8);
        const mesh = new THREE.Mesh(geometry, material);
        counterGroup.add(mesh);
        counterGroup.userData.canvas = canvas;
        counterGroup.userData.ctx = ctx;
        counterGroup.userData.texture = texture;
        counterGroup.userData.mesh = mesh;
        return counterGroup;
    }

    function createMoveCounters(ctx) {
        ctx.allUnits.forEach(({ key }) => {
            const counter = createMoveCounter();
            counter.visible = false;
            ctx.cubeGroup.add(counter);
            ctx.moveCounters[key] = counter;
        });
    }

    function updateMoveCounter(counterGroup, entity, entityKey, face, u, v, onCube, ctx) {
        if (!counterGroup || !ctx.turnBasedMode) {
            if (counterGroup) counterGroup.visible = false;
            return;
        }
        
        counterGroup.visible = true;
        const faceData = ctx.FACES[face];
        const pos = ctx.getWorldPosition(face, u, v);
        pos.addScaledVector(faceData.normal, 0.45 + (onCube ? 0.9 : 0) + 1.1);
        counterGroup.position.copy(pos);
        orientToFace(counterGroup, faceData);
        
        const maxSteps = ctx.MOVEMENT_LIMITS[entityKey] ?? ctx.getMovementLimitForClass(entity.unitClass);
        const remaining = Math.max(0, maxSteps - (ctx.stepsTakenThisTurn[entityKey] || 0));
        const isExhausted = (ctx.actionTakenThisTurn[entityKey] || false);
        const onBlue = ctx.isOnBlueTeam(entity);
        
        // Dirty check: only redraw canvas if remaining/exhausted/team changed
        const ud = counterGroup.userData;
        const needsRedraw = ud.lastRemaining !== remaining || 
                           ud.lastExhausted !== isExhausted || 
                           ud.lastOnBlue !== onBlue;
        
        if (needsRedraw) {
            ud.lastRemaining = remaining;
            ud.lastExhausted = isExhausted;
            ud.lastOnBlue = onBlue;
            
            const { canvas, ctx: canvasCtx, texture } = ud;
            canvasCtx.clearRect(0, 0, 128, 128);
            canvasCtx.font = 'bold 96px JetBrains Mono, Arial, sans-serif';
            canvasCtx.textAlign = 'center';
            canvasCtx.textBaseline = 'middle';
            canvasCtx.strokeStyle = '#1a1a1a';
            canvasCtx.lineWidth = 6;
            canvasCtx.strokeText(remaining.toString(), 64, 64);
            canvasCtx.fillStyle = isExhausted ? '#666666' : (onBlue ? '#3399ff' : '#cc3333');
            canvasCtx.fillText(remaining.toString(), 64, 64);
            texture.needsUpdate = true;
        }
        
        const isSelected = ctx.controlledCharacter === entityKey && ctx.isLocalTeam(entity);
        const scale = (isSelected && !isExhausted) ? 0.9 + 0.1 * Math.sin(Date.now() * 0.005) : 1;
        ud.mesh.scale.set(scale, scale, 1);
    }

    function updateMoveCounters(ctx) {
        // Hide move counters if hidden during dialog or not in turn-based mode
        if (!ctx.turnBasedMode || ctx.gatherDialogMoveCountersHidden) {
            Object.values(ctx.moveCounters).forEach(c => { if (c) c.visible = false; });
            return;
        }
        
        ctx.allUnits.forEach(({ entity, key }) => {
            const counter = ctx.moveCounters[key];
            if (!counter) return;
            
            let displayFace, displayU, displayV;
            const isControlled = key === ctx.controlledCharacter && ctx.isOnBlueTeam(entity);
            const entityNav = isControlled ? ctx.navigation : entity;
            
            if (entityNav.isHopping) {
                displayFace = entityNav.hopStartFace;
                displayU = entityNav.hopStartU + (entityNav.hopEndU - entityNav.hopStartU) * entityNav.hopProgress;
                displayV = entityNav.hopStartV + (entityNav.hopEndV - entityNav.hopStartV) * entityNav.hopProgress;
            } else {
                displayFace = entity.face;
                displayU = Math.round(entity.u);
                displayV = Math.round(entity.v);
            }
            const onCube = entity.unitClass.canWalkOnCubes && ctx.hasBuildingCube(displayFace, Math.round(displayU), Math.round(displayV));
            updateMoveCounter(counter, entity, key, displayFace, displayU, displayV, onCube, ctx);
        });
    }

    // ============ ROUTE PREVIEW MARKERS ============
    function createRouteMarker(ctx) {
        const geometry = new THREE.PlaneGeometry(0.95, 0.95);
        const material = new THREE.MeshBasicMaterial({
            color: 0x3399ff,
            transparent: true,
            opacity: 0.3,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        const marker = new THREE.Mesh(geometry, material);
        marker.visible = false;
        ctx.cubeGroup.add(marker);
        return marker;
    }

    function ensureRouteMarkers(count, ctx) {
        // Create more markers if needed
        while (ctx.routeMarkers.length < count) {
            ctx.routeMarkers.push(createRouteMarker(ctx));
        }
        // Hide all markers first
        ctx.routeMarkers.forEach(m => m.visible = false);
    }

    function updateRoutePreview(ctx) {
        // Collect all active routes from all units that are currently moving
        const allRoutes = [];

        // Check player-controlled unit's navigation - only show if actively navigating
        const controlledEntity = ctx.getControlledEntity();
        if (controlledEntity && ctx.navigation.isNavigating && ctx.navigation.path.length > 0) {
            const color = ctx.getUnitTeamColor(controlledEntity);
            // Only show tiles ahead of current position (not yet reached)
            ctx.navigation.path.forEach((node, index) => {
                if (index >= ctx.navigation.currentPathIndex) {
                    // Don't show the tile the unit is currently on
                    const isCurrentTile = node.face === controlledEntity.face && 
                        Math.round(node.u) === Math.round(controlledEntity.u) && 
                        Math.round(node.v) === Math.round(controlledEntity.v);
                    if (!isCurrentTile) {
                        allRoutes.push({ face: node.face, u: node.u, v: node.v, color: color });
                    }
                }
            });
        }

        // Check all units' routes (including CPU units and blue team units not currently controlled)
        ctx.allUnits.forEach(({ entity, key }) => {
            // Skip the player-controlled unit (already handled above)
            if (ctx.isControlledByLocalPlayer(key, entity)) return;
            
            // Check if unit is actively moving (navigating or hopping)
            const isActivelyMoving = entity.isNavigating || entity.isHopping;
            
            if (isActivelyMoving && entity.targetFace && entity.targetU !== undefined && entity.targetV !== undefined) {
                const color = ctx.getUnitTeamColor(entity);
                const currentU = Math.round(entity.u);
                const currentV = Math.round(entity.v);
                
                // Get path to target
                const path = ctx.findPathAvoidingCubes(entity.face, currentU, currentV, entity.targetFace, entity.targetU, entity.targetV);
                path.forEach(node => {
                    // Don't show the tile the unit is currently on
                    const isCurrentTile = node.face === entity.face && 
                        Math.round(node.u) === currentU && 
                        Math.round(node.v) === currentV;
                    if (!isCurrentTile) {
                        allRoutes.push({ face: node.face, u: node.u, v: node.v, color: color });
                    }
                });
            }
            
            // Also show route for units that are hopping (mid-hop animation)
            if (entity.isHopping && !entity.isNavigating) {
                const color = ctx.getUnitTeamColor(entity);
                // Show the destination tile they're hopping to
                const destU = Math.round(entity.hopEndU);
                const destV = Math.round(entity.hopEndV);
                const destFace = entity.hopEndFace;
                
                // Only show if it's a valid destination (not off the grid)
                if (destU >= ctx.MIN_TILE_COORD && destU <= ctx.MAX_TILE_COORD && 
                    destV >= ctx.MIN_TILE_COORD && destV <= ctx.MAX_TILE_COORD) {
                    allRoutes.push({ face: destFace, u: destU, v: destV, color: color });
                }
            }
        });
        
        // Also show destination for player-controlled unit's current hop
        if (controlledEntity && ctx.navigation.isHopping) {
            const color = ctx.getUnitTeamColor(controlledEntity);
            const destU = Math.round(ctx.navigation.hopEndU);
            const destV = Math.round(ctx.navigation.hopEndV);
            const destFace = ctx.navigation.hopEndFace;
            
            if (destU >= ctx.MIN_TILE_COORD && destU <= ctx.MAX_TILE_COORD && 
                destV >= ctx.MIN_TILE_COORD && destV <= ctx.MAX_TILE_COORD) {
                // Check if not already in allRoutes
                const alreadyExists = allRoutes.some(r => 
                    r.face === destFace && r.u === destU && r.v === destV);
                if (!alreadyExists) {
                    allRoutes.push({ face: destFace, u: destU, v: destV, color: color });
                }
            }
        }

        // Ensure we have enough markers
        ensureRouteMarkers(allRoutes.length, ctx);

        // Position and show route markers with tint effect
        allRoutes.forEach((route, index) => {
            const marker = ctx.routeMarkers[index];
            const faceData = ctx.FACES[route.face];
            
            // Check if there's a cube on this tile (for height offset)
            const onCube = ctx.hasBuildingCube(route.face, route.u, route.v);
            const heightOffset = onCube ? 0.9 : 0;
            
            const pos = ctx.getWorldPosition(route.face, route.u, route.v);
            pos.add(faceData.normal.clone().multiplyScalar(0.02 + heightOffset));
            marker.position.copy(pos);
            
            // Orient marker to face normal
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceData.normal);
            marker.quaternion.copy(quaternion);
            
            // Set color based on unit's team color
            marker.material.color.setHex(route.color);
            
            // Gentle pulsing animation for the tint
            const time = Date.now() * 0.004;
            const pulse = 0.25 + 0.1 * Math.sin(time + index * 0.5);
            marker.material.opacity = pulse;
            
            marker.visible = true;
        });

        // Hide unused markers
        for (let i = allRoutes.length; i < ctx.routeMarkers.length; i++) {
            ctx.routeMarkers[i].visible = false;
        }
    }

    function clearRoutePreview(ctx) {
        ctx.routeMarkers.forEach(m => m.visible = false);
    }

    // ============ SELECTION AURA ============
    function createSelectionAura(ctx) {
        const auraGroup = new THREE.Group();
        
        const innerRingGeom = new THREE.RingGeometry(0.35, 0.42, 32);
        const innerRingMat = new THREE.MeshBasicMaterial({
            color: 0xffd700, transparent: true, opacity: 0.8, side: THREE.DoubleSide
        });
        const innerRing = new THREE.Mesh(innerRingGeom, innerRingMat);
        auraGroup.add(innerRing);
        
        const outerRingGeom = new THREE.RingGeometry(0.42, 0.55, 32);
        const outerRingMat = new THREE.MeshBasicMaterial({
            color: 0xffaa00, transparent: true, opacity: 0.4, side: THREE.DoubleSide
        });
        const outerRing = new THREE.Mesh(outerRingGeom, outerRingMat);
        outerRing.position.z = -0.001;
        auraGroup.add(outerRing);
        
        for (let i = 0; i < 4; i++) {
            const particleGeom = new THREE.CircleGeometry(0.05, 8);
            const particleMat = new THREE.MeshBasicMaterial({
                color: 0xffd700, transparent: true, opacity: 0.7, side: THREE.DoubleSide
            });
            const particle = new THREE.Mesh(particleGeom, particleMat);
            particle.userData.angle = (i / 4) * Math.PI * 2;
            particle.userData.radius = 0.48;
            auraGroup.add(particle);
        }
        
        auraGroup.userData.innerRing = innerRing;
        auraGroup.userData.outerRing = outerRing;
        
        ctx.cubeGroup.add(auraGroup);
        return auraGroup;
    }

    function updateSelectionAura(ctx) {
        if (!ctx.selectionAura) {
            ctx.selectionAura = createSelectionAura(ctx);
        }
        
        const entity = ctx.getControlledEntity();
        const faceData = ctx.FACES[entity.face];
        const isControlled = ctx.isOnBlueTeam(entity);
        const nav = isControlled ? ctx.navigation : entity;
        
        let displayU, displayV;
        if (nav.isHopping) {
            const t = nav.hopProgress;
            const easeT = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            displayU = nav.hopStartU + (nav.hopEndU - nav.hopStartU) * easeT;
            displayV = nav.hopStartV + (nav.hopEndV - nav.hopStartV) * easeT;
        } else {
            displayU = Math.round(entity.u);
            displayV = Math.round(entity.v);
        }
        
        const onCube = entity.unitClass.canWalkOnCubes && ctx.hasBuildingCube(entity.face, displayU, displayV);
        const cubeHeightOffset = onCube ? 0.9 : 0;
        
        const pos = ctx.getWorldPosition(entity.face, displayU, displayV);
        pos.add(faceData.normal.clone().multiplyScalar(0.02 + cubeHeightOffset));
        ctx.selectionAura.position.copy(pos);
        
        const quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceData.normal);
        ctx.selectionAura.quaternion.copy(quaternion);
        
        const time = Date.now() * 0.003;
        const pulse = 0.85 + 0.15 * Math.sin(time * 2);
        
        ctx.selectionAura.userData.innerRing.material.opacity = 0.7 * pulse;
        ctx.selectionAura.userData.outerRing.material.opacity = 0.3 * pulse;
        ctx.selectionAura.userData.outerRing.scale.set(pulse, pulse, 1);
        
        ctx.selectionAura.children.forEach((child, i) => {
            if (i >= 2 && child.userData.angle !== undefined) {
                const angle = child.userData.angle + time;
                const radius = child.userData.radius;
                child.position.x = Math.cos(angle) * radius;
                child.position.y = Math.sin(angle) * radius;
                child.position.z = 0.002;
                child.material.opacity = 0.5 + 0.3 * Math.sin(time * 3 + i);
            }
        });
    }

    // ============ DESTINATION MARKERS ============
    function createDestinationMarker(ctx) {
        const geometry = new THREE.RingGeometry(0.15, 0.25, 16);
        const material = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.DoubleSide, transparent: true, opacity: 0.6 });
        ctx.destinationMarker = new THREE.Mesh(geometry, material);
        ctx.destinationMarker.visible = false;
        ctx.cubeGroup.add(ctx.destinationMarker);
    }

    function updateDestinationMarker(face, u, v, ctx) {
        const faceData = ctx.FACES[face];
        const pos = ctx.getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.05));
        ctx.destinationMarker.position.copy(pos);
        ctx.destinationMarker.lookAt(pos.clone().add(faceData.normal));
        ctx.destinationMarker.visible = true;
    }

    // ============ MULTI-DESTINATION MARKERS ============
    function clearMultiDestinationMarkers(ctx) {
        for (const marker of ctx.multiDestinationMarkers) {
            if (marker.parent) marker.parent.remove(marker);
        }
        ctx.multiDestinationMarkers.length = 0;
    }

    function createMultiDestinationMarker(face, u, v, ctx) {
        const faceData = ctx.FACES[face];
        const onCube = ctx.hasBuildingCube(face, u, v);
        const heightOffset = onCube ? 0.9 : 0;
        
        const geometry = new THREE.RingGeometry(0.15, 0.25, 16);
        const material = new THREE.MeshBasicMaterial({ 
            color: 0xff69b4, // Hot pink
            side: THREE.DoubleSide, 
            transparent: true, 
            opacity: 0.7 
        });
        const marker = new THREE.Mesh(geometry, material);
        
        const pos = ctx.getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.05 + heightOffset));
        marker.position.copy(pos);
        marker.lookAt(pos.clone().add(faceData.normal));
        
        ctx.cubeGroup.add(marker);
        ctx.multiDestinationMarkers.push(marker);
        return marker;
    }

    // ============ MOVE RANGE OVERLAYS ============
    function clearMoveRangeOverlays(ctx) {
        if (ctx.moveOverlayGroup) {
            ctx.cubeGroup.remove(ctx.moveOverlayGroup);
            ctx.moveOverlayGroup.traverse((child) => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) child.material.dispose();
            });
            ctx.moveOverlayGroup = null;
        }
        ctx.moveRangeOverlays.length = 0;
        ctx.currentReachableSet = null;
        ctx.reachableCameFrom = null;
    }

    function showMoveRangeOverlays(reachableSet, cameFrom, ctx) {
        // Clear any existing overlays first
        clearMoveRangeOverlays(ctx);
        
        if (!reachableSet || reachableSet.size === 0) return;
        
        // Store for later reference
        ctx.currentReachableSet = reachableSet;
        ctx.reachableCameFrom = cameFrom;
        
        // Create overlay group
        ctx.moveOverlayGroup = new THREE.Group();
        ctx.moveOverlayGroup.name = 'moveOverlayGroup';
        
        // Create overlay material - translucent blue
        const overlayMaterial = new THREE.MeshBasicMaterial({
            color: 0x3399ff,
            transparent: true,
            opacity: 0.35,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        
        // Create geometry for overlay (slightly smaller than tile to show grid)
        const overlayGeometry = new THREE.PlaneGeometry(0.85, 0.85);
        
        // Parse each tile key and create overlay
        reachableSet.forEach((key) => {
            const parts = key.split('|');
            const face = parts[0];
            const u = parseInt(parts[1]);
            const v = parseInt(parts[2]);
            
            const faceData = ctx.FACES[face];
            if (!faceData) return;
            
            // Check if there's a cube on this tile for height offset
            const onCube = ctx.hasBuildingCube(face, u, v);
            const heightOffset = onCube ? 0.9 : 0;
            
            // Create overlay mesh
            const overlay = new THREE.Mesh(overlayGeometry, overlayMaterial.clone());
            
            // Position on tile
            const pos = ctx.getWorldPosition(face, u, v);
            pos.add(faceData.normal.clone().multiplyScalar(0.03 + heightOffset));
            overlay.position.copy(pos);
            
            // Orient to face normal
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceData.normal);
            overlay.quaternion.copy(quaternion);
            
            // Store tile info in userData
            overlay.userData = {
                type: 'moveRange',
                face: face,
                u: u,
                v: v,
                key: key
            };
            
            ctx.moveOverlayGroup.add(overlay);
            ctx.moveRangeOverlays.push(overlay);
        });
        
        ctx.cubeGroup.add(ctx.moveOverlayGroup);
    }

    // Update overlays with subtle animation
    function updateMoveRangeOverlays(deltaTime, ctx) {
        if (!ctx.moveOverlayGroup || ctx.moveRangeOverlays.length === 0) return;
        
        const time = Date.now() * 0.002;
        ctx.moveRangeOverlays.forEach((overlay, index) => {
            // Subtle pulsing opacity
            const pulse = 0.25 + 0.15 * Math.sin(time + index * 0.3);
            overlay.material.opacity = pulse;
        });
    }

    // ============ OVERLAY RENDERING (Level Transition, Victory, Turn) ============
    
    /**
     * Show level transition overlay with fade animation.
     * @param {number} level - The level number to display
     * @param {function} onComplete - Callback after transition completes
     */
    function showLevelTransition(level, onComplete) {
        const overlay = document.createElement('div');
        overlay.id = 'level-transition';
        overlay.innerHTML = `<div class="level-text"><span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span> Level ${level}</div>`;
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(26, 26, 26, 0.9); z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            animation: fadeIn 0.3s ease;
        `;
        overlay.querySelector('.level-text').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 72px; color: #ffd700;
            text-shadow: 0 0 20px rgba(255, 215, 0, 0.5);
            animation: levelPulse 0.5s ease;
        `;
        document.body.appendChild(overlay);

        setTimeout(() => {
            overlay.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => {
                document.body.removeChild(overlay);
                if (onComplete) onComplete();
            }, 300);
        }, 1500);
    }

    /**
     * Show "YOUR TURN" overlay for turn-based mode.
     */
    function showYourTurnOverlay() {
        // Remove any existing overlay first
        const existing = document.getElementById('your-turn-overlay');
        if (existing) existing.remove();
        
        const overlay = document.createElement('div');
        overlay.id = 'your-turn-overlay';
        overlay.innerHTML = `<div class="your-turn-text">YOUR TURN</div>`;
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(26, 26, 26, 0.9); z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            animation: fadeIn 0.3s ease;
            pointer-events: none;
        `;
        overlay.querySelector('.your-turn-text').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 72px; color: #4ade80;
            text-shadow: 0 0 20px rgba(74, 222, 128, 0.5), 0 0 40px rgba(74, 222, 128, 0.3);
            animation: levelPulse 0.5s ease;
        `;
        document.body.appendChild(overlay);

        setTimeout(() => {
            overlay.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => {
                if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            }, 300);
        }, 1200);
    }

    function showFlippedRestartOverlay(onComplete) {
        const existing = document.getElementById('flipped-restart-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'flipped-restart-overlay';
        overlay.innerHTML = `<div class="level-text"><span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span><br>You've been flipped!<br>Let's try again!</div>`;
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(26, 26, 26, 0.92); z-index: 1001;
            display: flex; align-items: center; justify-content: center;
            animation: fadeIn 0.25s ease;
            pointer-events: none;
            text-align: center;
            padding: 24px;
        `;
        overlay.querySelector('.level-text').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 64px; color: #ffd700;
            text-shadow: 0 0 20px rgba(255, 215, 0, 0.5);
            animation: levelPulse 0.5s ease;
            line-height: 1.05;
        `;
        document.body.appendChild(overlay);

        setTimeout(() => {
            overlay.style.animation = 'fadeOut 0.25s ease forwards';
            setTimeout(() => {
                if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
                if (onComplete) onComplete();
            }, 250);
        }, 1100);
    }

    /**
     * Show final victory screen after all levels complete.
     * @param {function} onRestart - Callback when player clicks "Play Again"
     */
    function showVictoryScreen(onRestart) {
        const overlay = document.createElement('div');
        overlay.id = 'victory-screen';
        overlay.innerHTML = `
            <div class="victory-content">
                <div class="victory-title">🎉 Victory! 🎉</div>
                <div class="victory-subtitle">All levels complete!</div>
                <button class="restart-btn">Play Again</button>
            </div>
        `;
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(26, 26, 26, 0.95); z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            flex-direction: column;
        `;
        overlay.querySelector('.victory-content').style.cssText = `text-align: center;`;
        overlay.querySelector('.victory-title').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 64px; color: #ffd700;
            text-shadow: 0 0 30px rgba(255, 215, 0, 0.6); margin-bottom: 16px;
        `;
        overlay.querySelector('.victory-subtitle').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 28px; color: #f5f0e6; margin-bottom: 32px;
        `;
        overlay.querySelector('.restart-btn').style.cssText = `
            font-family: 'Caveat', cursive; font-size: 24px; padding: 12px 32px;
            background: #3399ff; color: #1a1a1a; border: 3px solid #1a1a1a;
            border-radius: 8px; cursor: pointer; font-weight: bold;
        `;
        overlay.querySelector('.restart-btn').addEventListener('click', () => {
            document.body.removeChild(overlay);
            if (onRestart) onRestart();
        });
        document.body.appendChild(overlay);
    }

    /**
     * Update level display text in header.
     * @param {number} currentLevel - Current level number
     * @param {boolean} isSyncing - Whether multiplayer is syncing
     */
    function updateLevelDisplay(currentLevel, isSyncing) {
        const levelDisplay = document.getElementById('level-display');
        if (levelDisplay) {
            if (isSyncing) {
                levelDisplay.innerHTML = `<span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span> Level (syncing...)`;
            } else {
                levelDisplay.innerHTML = `<span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span> Level ${currentLevel}`;
            }
        }
    }

    // ============ EXPORT MODULE ============
    window.UIModule = {
        // Helpers
        createPlaneMesh,
        orientToFace,
        
        // Health bars
        createHealthBar,
        createHealthBars,
        updateHealthBar,
        updateHealthBars,
        
        // Tile markers
        createTileMarker,
        createTileMarkers,
        updateTileMarkers,
        
        // Move counters
        createMoveCounter,
        createMoveCounters,
        updateMoveCounter,
        updateMoveCounters,
        
        // Route preview
        createRouteMarker,
        ensureRouteMarkers,
        updateRoutePreview,
        clearRoutePreview,
        
        // Selection aura
        createSelectionAura,
        updateSelectionAura,
        
        // Destination markers
        createDestinationMarker,
        updateDestinationMarker,
        
        // Multi-destination markers
        clearMultiDestinationMarkers,
        createMultiDestinationMarker,
        
        // Move range overlays
        clearMoveRangeOverlays,
        showMoveRangeOverlays,
        updateMoveRangeOverlays,
        
        // Overlay rendering
        showLevelTransition,
        showYourTurnOverlay,
        showFlippedRestartOverlay,
        showVictoryScreen,
        updateLevelDisplay
    };
})();
