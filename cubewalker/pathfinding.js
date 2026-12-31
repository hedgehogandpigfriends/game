// Pathfinding Module for Cube Walker
// Extracted from app.js - contains BFS reachability, A* pathfinding, cross-face navigation
// Pure path computation functions - no rendering, input handling, or DOM manipulation

(function() {
    'use strict';

    // Import helpers from Pure and Grid
    const tileKey = window.Pure.tileKey;
    const parseTileKey = window.Pure.parseTileKey;

    // ============ PATH RECONSTRUCTION ============
    /**
     * Reconstruct path from BFS cameFrom map.
     * Walks backwards from endKey via cameFrom.get(key) until null, then reverses.
     * Returns path.slice(1) to exclude the start tile (matching navigation.path expectations).
     * SAFETY: Tracks visited keys and caps iterations to prevent infinite loops from malformed cameFrom maps.
     * 
     * @param {Map} cameFrom - Map of tileKey -> predecessor tileKey
     * @param {string} startKey - Starting tile key
     * @param {string} endKey - Ending tile key
     * @returns {Array<{face: string, u: number, v: number}>} Path excluding start tile
     */
    function reconstructPathFromCameFrom(cameFrom, startKey, endKey) {
        const reversePath = [];
        let currentKey = endKey;
        const visited = new Set();
        const MAX_STEPS = 10000;
        let steps = 0;
        
        while (currentKey !== null && currentKey !== undefined && steps < MAX_STEPS) {
            // Check if we've already visited this key (cycle detection)
            if (visited.has(currentKey)) {
                // Cycle detected - abort and return empty path
                return [];
            }
            visited.add(currentKey);
            reversePath.push(currentKey);
            
            // Stop if we've reached the start
            if (currentKey === startKey) {
                break;
            }
            
            // Check if cameFrom has this key before getting
            if (!cameFrom.has(currentKey)) {
                // Missing link - abort and return empty path
                return [];
            }
            
            currentKey = cameFrom.get(currentKey);
            steps++;
        }
        
        // If we hit max steps, return empty (safety bail)
        if (steps >= MAX_STEPS) {
            return [];
        }
        
        // Reverse to get start-to-end order
        reversePath.reverse();
        
        // Convert keys back to {face, u, v} objects
        const path = reversePath.map(key => parseTileKey(key));
        
        // Exclude the start tile (return path.slice(1))
        return path.slice(1);
    }

    // ============ SAFE ADJACENT TILE LOOKUP ============
    /**
     * Find a safe (non-cube) tile adjacent to a given blocked position.
     * Used when landing on a cube from edge crossing.
     * 
     * @param {string} face - Face name
     * @param {number} u - U coordinate
     * @param {number} v - V coordinate
     * @param {Object} ctx - Context containing bounds and hasBuildingCube
     * @returns {{u: number, v: number}|null} Safe tile position or null
     */
    function findSafeAdjacentTile(face, u, v, ctx) {
        const { minCoord, maxCoord, hasBuildingCube } = ctx;
        const directions = [
            { du: 0, dv: 1 }, { du: 0, dv: -1 }, { du: 1, dv: 0 }, { du: -1, dv: 0 },
            { du: 1, dv: 1 }, { du: -1, dv: 1 }, { du: 1, dv: -1 }, { du: -1, dv: -1 }
        ];
        for (const dir of directions) {
            const newU = u + dir.du;
            const newV = v + dir.dv;
            if (newU < minCoord || newU > maxCoord || newV < minCoord || newV > maxCoord) continue;
            if (!hasBuildingCube(face, newU, newV)) return { u: newU, v: newV };
        }
        return null;
    }

    // ============ NEIGHBOR ITERATION WRAPPER ============
    /**
     * Get adjacent tiles using Grid module, with current grid context.
     * Wrapper around Grid.getAdjacentTiles for pathfinding use.
     * 
     * @param {string} face - Current face name
     * @param {number} u - U coordinate
     * @param {number} v - V coordinate
     * @param {boolean} includeDiagonals - Whether to include diagonal neighbors
     * @param {Object} ctx - Context containing bounds and edgeMap
     * @returns {Array<{face: string, u: number, v: number}>} Adjacent tiles
     */
    function safeGetAdjacentTiles(face, u, v, includeDiagonals, ctx) {
        const gridContext = {
            minCoord: ctx.minCoord,
            maxCoord: ctx.maxCoord,
            edgeMap: ctx.edgeMap
        };
        return window.Grid.getAdjacentTiles(face, u, v, includeDiagonals, gridContext);
    }

    // ============ BFS REACHABILITY (CONTROLLED UNIT) ============
    /**
     * Compute reachable tiles using BFS (no diagonals) for the controlled unit.
     * 
     * @param {Object} controlledEntity - The controlled unit entity
     * @param {Object} ctx - Context with game state and callbacks
     * @returns {{reachable: Set<string>, cameFrom: Map<string, string|null>}}
     */
    function computeReachableTiles(controlledEntity, ctx) {
        const reachable = new Set();
        const cameFrom = new Map();
        
        if (!controlledEntity) return { reachable, cameFrom };
        
        const {
            entityKey,
            minCoord,
            maxCoord,
            edgeMap,
            turnBasedMode,
            isPlayerTurn,
            getRemainingSteps,
            hasBuildingCube,
            isTileOccupiedBySprite
        } = ctx;
        
        // Get movement range - use remaining steps in turn-based mode
        let moveRange = 3; // fallback default
        
        if (turnBasedMode && isPlayerTurn) {
            moveRange = getRemainingSteps();
        } else {
            // Use entity's move stat if available, otherwise fallback
            moveRange = controlledEntity.moveRange ?? controlledEntity.move ?? 7;
        }
        
        const startFace = controlledEntity.face;
        const startU = Math.round(controlledEntity.u);
        const startV = Math.round(controlledEntity.v);
        const startKey = tileKey(startFace, startU, startV);
        
        // BFS queue: { face, u, v, depth }
        const queue = [{ face: startFace, u: startU, v: startV, depth: 0 }];
        const visited = new Set([startKey]);
        cameFrom.set(startKey, null); // Start has no predecessor
        
        const canWalkOnCubes = controlledEntity.unitClass.canWalkOnCubes;
        
        const adjCtx = { minCoord, maxCoord, edgeMap };
        
        while (queue.length > 0) {
            const current = queue.shift();
            const currentKey = tileKey(current.face, current.u, current.v);
            
            // Add to reachable set (except starting position)
            if (current.depth > 0) {
                reachable.add(currentKey);
            }
            
            // Don't explore further if at max depth
            if (current.depth >= moveRange) continue;
            
            // Get neighbors (4-neighborhood, no diagonals)
            const neighbors = safeGetAdjacentTiles(current.face, current.u, current.v, false, adjCtx);
            
            for (const neighbor of neighbors) {
                const neighborKey = tileKey(neighbor.face, neighbor.u, neighbor.v);
                
                // Skip if already visited
                if (visited.has(neighborKey)) continue;
                
                // Check for blocking cubes (unless unit can walk on cubes)
                if (!canWalkOnCubes && hasBuildingCube(neighbor.face, neighbor.u, neighbor.v)) {
                    continue;
                }
                
                // Check for unit occupation - don't allow ending on occupied tiles
                if (isTileOccupiedBySprite(neighbor.face, neighbor.u, neighbor.v, entityKey)) {
                    continue;
                }
                
                visited.add(neighborKey);
                cameFrom.set(neighborKey, currentKey);
                queue.push({ face: neighbor.face, u: neighbor.u, v: neighbor.v, depth: current.depth + 1 });
            }
        }
        
        return { reachable, cameFrom };
    }

    // ============ BFS REACHABILITY (ANY UNIT) ============
    /**
     * Compute reachable tiles for a specific unit (not just controlled).
     * Supports excludeKeys for multi-select planning.
     * 
     * @param {Object} entity - The unit entity
     * @param {string} unitKey - The unit's key
     * @param {Set|Array|null} excludeKeys - Optional keys to ignore as obstacles
     * @param {Object} options - Options like ignoreTurnLimits
     * @param {Object} ctx - Context with game state and callbacks
     * @returns {{reachable: Set<string>, cameFrom: Map<string, string|null>}}
     */
    function computeReachableTilesForUnit(entity, unitKey, excludeKeys, options, ctx) {
        const reachable = new Set();
        const cameFrom = new Map();
        
        if (!entity) return { reachable, cameFrom };
        
        const {
            minCoord,
            maxCoord,
            edgeMap,
            turnBasedMode,
            isPlayerTurn,
            getMovementLimitForClass,
            getMovementLimit,
            getStepsTaken,
            hasBuildingCube,
            isTileOccupiedBySprite
        } = ctx;
        
        const ignoreTurnLimits = options.ignoreTurnLimits || false;
        
        // Get movement range
        let moveRange = 3;
        
        if (turnBasedMode && isPlayerTurn && !ignoreTurnLimits) {
            const limit = getMovementLimit(unitKey);
            const steps = getStepsTaken(unitKey);
            if (limit !== undefined) {
                moveRange = Math.max(0, limit - steps);
            } else {
                moveRange = getMovementLimitForClass(entity.unitClass);
            }
        } else {
            moveRange = getMovementLimitForClass(entity.unitClass);
        }
        
        if (moveRange <= 0) return { reachable, cameFrom };
        
        const startU = Math.round(entity.u);
        const startV = Math.round(entity.v);
        const startFace = entity.face;
        const startKey = tileKey(startFace, startU, startV);
        
        reachable.add(startKey);
        cameFrom.set(startKey, null);
        
        const allowCubes = entity.unitClass.canWalkOnCubes;
        
        // Build the set of keys to exclude from occupancy check:
        // Always exclude self; if excludeKeys is provided, merge with that.
        let bfsExcludeKeys;
        if (excludeKeys instanceof Set) {
            bfsExcludeKeys = new Set(excludeKeys);
            bfsExcludeKeys.add(unitKey);
        } else if (Array.isArray(excludeKeys)) {
            bfsExcludeKeys = new Set(excludeKeys);
            bfsExcludeKeys.add(unitKey);
        } else {
            bfsExcludeKeys = unitKey; // Fallback to single-key (string)
        }
        
        const adjCtx = { minCoord, maxCoord, edgeMap };
        
        // Use index pointer instead of shift() for O(n) instead of O(n^2)
        const queue = [{ face: startFace, u: startU, v: startV, dist: 0 }];
        let qi = 0;
        const visited = new Map();
        visited.set(startKey, 0);
        
        while (qi < queue.length) {
            const current = queue[qi++];
            if (current.dist >= moveRange) continue;
            
            const neighbors = safeGetAdjacentTiles(current.face, current.u, current.v, false, adjCtx);
            
            for (const neighbor of neighbors) {
                const nKey = tileKey(neighbor.face, neighbor.u, neighbor.v);
                const newDist = current.dist + 1;
                
                if (visited.has(nKey) && visited.get(nKey) <= newDist) continue;
                
                const hasCube = hasBuildingCube(neighbor.face, neighbor.u, neighbor.v);
                if (hasCube && !allowCubes) continue;
                
                // Use bfsExcludeKeys (includes self + optionally other selected units)
                if (isTileOccupiedBySprite(neighbor.face, neighbor.u, neighbor.v, bfsExcludeKeys)) continue;
                
                visited.set(nKey, newDist);
                reachable.add(nKey);
                cameFrom.set(nKey, tileKey(current.face, current.u, current.v));
                
                if (newDist < moveRange) {
                    queue.push({ face: neighbor.face, u: neighbor.u, v: neighbor.v, dist: newDist });
                }
            }
        }
        
        return { reachable, cameFrom };
    }

    // ============ CROSS-FACE HELPERS ============
    /**
     * Find which edge direction leads to a target face.
     * 
     * @param {string} fromFace - Starting face
     * @param {string} toFace - Target face
     * @param {Object} edgeMap - Edge transition map
     * @returns {string|null} Edge direction ('+u', '-u', '+v', '-v') or null
     */
    function findEdgeToFace(fromFace, toFace, edgeMap) {
        for (const dir of ['+u', '-u', '+v', '-v']) {
            if (edgeMap[fromFace][dir].face === toFace) return dir;
        }
        return null;
    }

    /**
     * Find BFS path between cube faces.
     * 
     * @param {string} startFace - Starting face
     * @param {string} endFace - Target face
     * @param {Object} edgeMap - Edge transition map
     * @returns {Array<string>} Array of face names forming path
     */
    function findFacePath(startFace, endFace, edgeMap) {
        if (startFace === endFace) return [startFace];
        const queue = [[startFace]];
        const visited = new Set([startFace]);
        while (queue.length > 0) {
            const path = queue.shift();
            const current = path[path.length - 1];
            for (const neighbor of Object.values(edgeMap[current]).map(e => e.face)) {
                if (neighbor === endFace) return [...path, neighbor];
                if (!visited.has(neighbor)) {
                    visited.add(neighbor);
                    queue.push([...path, neighbor]);
                }
            }
        }
        return [];
    }

    /**
     * Simulate what happens when crossing an edge.
     * 
     * @param {string} fromFace - Current face
     * @param {number} edgeU - U coordinate at edge
     * @param {number} edgeV - V coordinate at edge
     * @param {string} edgeDir - Direction of edge crossing
     * @param {boolean} allowCubes - Whether unit can walk on cubes
     * @param {Object} ctx - Context with bounds, edgeMap, and callbacks
     * @returns {{u: number, v: number, face: string}} Landing position
     */
    function simulateEdgeCrossing(fromFace, edgeU, edgeV, edgeDir, allowCubes, ctx) {
        const { minCoord, maxCoord, edgeMap, hasBuildingCube } = ctx;
        const edge = edgeMap[fromFace][edgeDir];
        if (!edge) {
            return { u: edgeU, v: edgeV, face: fromFace };
        }
        
        const newCoords = edge.remap(edgeU, edgeV);
        let landingU = Math.round(newCoords.u);
        let landingV = Math.round(newCoords.v);
        
        // Clamp to valid range
        landingU = Math.max(minCoord, Math.min(maxCoord, landingU));
        landingV = Math.max(minCoord, Math.min(maxCoord, landingV));
        
        // If landing on a cube, try to find safe adjacent tile (unless allowCubes)
        if (!allowCubes && hasBuildingCube(edge.face, landingU, landingV)) {
            const safeCtx = { minCoord, maxCoord, hasBuildingCube };
            const safePos = findSafeAdjacentTile(edge.face, landingU, landingV, safeCtx);
            if (safePos) { 
                landingU = safePos.u; 
                landingV = safePos.v; 
            }
            // If no safe position, return the blocked position anyway
            // The caller should check and handle this
        }
        
        return { u: landingU, v: landingV, face: edge.face };
    }

    // ============ SINGLE-FACE A* PATHFINDING ============
    /**
     * A* pathfinding on a single face.
     * 
     * @param {string} face - Face name
     * @param {number} startU - Start U coordinate
     * @param {number} startV - Start V coordinate
     * @param {number} endU - End U coordinate
     * @param {number} endV - End V coordinate
     * @param {*} excludeKey - Key(s) to exclude from occupancy check
     * @param {boolean} avoidUnits - Whether to avoid walking through units
     * @param {boolean} allowCubes - Whether unit can walk on cubes
     * @param {Object} ctx - Context with bounds and callbacks
     * @returns {Array<{face: string, u: number, v: number}>} Path excluding start
     */
    function findGridPath(face, startU, startV, endU, endV, excludeKey, avoidUnits, allowCubes, ctx) {
        const { minCoord, maxCoord, cubeSize, hasBuildingCube, isTileOccupiedBySprite } = ctx;
        
        startU = Math.max(minCoord, Math.min(maxCoord, Math.round(startU)));
        startV = Math.max(minCoord, Math.min(maxCoord, Math.round(startV)));
        endU = Math.max(minCoord, Math.min(maxCoord, Math.round(endU)));
        endV = Math.max(minCoord, Math.min(maxCoord, Math.round(endV)));
        
        const startKey = `${startU},${startV}`;
        const endKey = `${endU},${endV}`;
        if (startKey === endKey) return [{ face, u: endU, v: endV }];
        
        // Check if end tile is blocked by a cube (unless allowCubes is true)
        if (!allowCubes && hasBuildingCube(face, endU, endV)) {
            return []; // Can't path to a cube
        }
        
        // Check if end tile is occupied by a unit (unless it's the destination for an attack)
        // We allow pathing TO an occupied tile but not THROUGH occupied tiles
        const endOccupied = isTileOccupiedBySprite(face, endU, endV, excludeKey);
        
        const openSet = [{ u: startU, v: startV, g: 0, h: 0, f: 0, parent: null }];
        const closedSet = new Set();
        const gScores = { [startKey]: 0 };
        
        const heuristic = (u, v) => Math.abs(u - endU) + Math.abs(v - endV);
        
        let iterations = 0;
        const maxIterations = cubeSize * cubeSize * 4; // Prevent infinite loops
        
        while (openSet.length > 0 && iterations < maxIterations) {
            iterations++;
            
            openSet.sort((a, b) => a.f - b.f);
            const current = openSet.shift();
            const currentKey = `${current.u},${current.v}`;
            
            if (current.u === endU && current.v === endV) {
                const path = [];
                let node = current;
                while (node) { 
                    path.unshift({ face, u: node.u, v: node.v }); 
                    node = node.parent; 
                }
                return path.slice(1); // Remove start position
            }
            
            closedSet.add(currentKey);
            
            // 4-directional neighbors only (no diagonals for grid-based movement)
            const neighbors = [
                { u: current.u + 1, v: current.v }, 
                { u: current.u - 1, v: current.v },
                { u: current.u, v: current.v + 1 }, 
                { u: current.u, v: current.v - 1 }
            ];
            
            for (const neighbor of neighbors) {
                // Bounds check
                if (neighbor.u < minCoord || neighbor.u > maxCoord || 
                    neighbor.v < minCoord || neighbor.v > maxCoord) continue;
                
                const neighborKey = `${neighbor.u},${neighbor.v}`;
                if (closedSet.has(neighborKey)) continue;
                
                // Check for building cubes (impassable walls unless allowCubes is true)
                if (!allowCubes && hasBuildingCube(face, neighbor.u, neighbor.v)) continue;
                
                // Check for unit occupation - avoid walking through other units
                // Exception: allow reaching the destination tile even if occupied (for attacks)
                if (avoidUnits) {
                    const isDestination = (neighbor.u === endU && neighbor.v === endV);
                    if (!isDestination && isTileOccupiedBySprite(face, neighbor.u, neighbor.v, excludeKey)) {
                        continue; // Can't path through occupied tiles
                    }
                }
                
                const tentativeG = current.g + 1;
                if (gScores[neighborKey] === undefined || tentativeG < gScores[neighborKey]) {
                    gScores[neighborKey] = tentativeG;
                    const h = heuristic(neighbor.u, neighbor.v);
                    const existingIndex = openSet.findIndex(n => n.u === neighbor.u && n.v === neighbor.v);
                    if (existingIndex >= 0) {
                        openSet[existingIndex].g = tentativeG;
                        openSet[existingIndex].f = tentativeG + h;
                        openSet[existingIndex].parent = current;
                    } else {
                        openSet.push({ 
                            u: neighbor.u, 
                            v: neighbor.v, 
                            g: tentativeG, 
                            h, 
                            f: tentativeG + h, 
                            parent: current 
                        });
                    }
                }
            }
        }
        
        return []; // No path found
    }

    // ============ CROSS-FACE OPTIMAL PATH ============
    /**
     * Find optimal path between two adjacent faces.
     * 
     * @param {string} startFace - Starting face
     * @param {number} startU - Start U
     * @param {number} startV - Start V
     * @param {string} endFace - Target face
     * @param {number} endU - End U
     * @param {number} endV - End V
     * @param {*} excludeKey - Key(s) to exclude
     * @param {boolean} allowCubes - Whether unit can walk on cubes
     * @param {Object} ctx - Context
     * @returns {Array<{face: string, u: number, v: number}>} Path
     */
    function findOptimalCrossFacePath(startFace, startU, startV, endFace, endU, endV, excludeKey, allowCubes, ctx) {
        const { minCoord, maxCoord, edgeMap, hasBuildingCube, isTileOccupiedBySprite } = ctx;
        
        const edgeDir = findEdgeToFace(startFace, endFace, edgeMap);
        if (!edgeDir) return [];
        
        const isUEdge = (edgeDir === '+u' || edgeDir === '-u');
        const edgeCoord = (edgeDir === '+u' || edgeDir === '+v') ? maxCoord : minCoord;
        
        let bestPath = null;
        let bestTotalCost = Infinity;
        
        // Try each possible edge crossing point
        for (let coord = minCoord; coord <= maxCoord; coord++) {
            const edgeTileU = isUEdge ? edgeCoord : coord;
            const edgeTileV = isUEdge ? coord : edgeCoord;
            
            // Check if edge tile is blocked (unless allowCubes)
            if (!allowCubes && hasBuildingCube(startFace, edgeTileU, edgeTileV)) continue;
            if (isTileOccupiedBySprite(startFace, edgeTileU, edgeTileV, excludeKey)) continue;
            
            // Calculate landing position on the other face
            const landing = simulateEdgeCrossing(startFace, edgeTileU, edgeTileV, edgeDir, allowCubes, ctx);
            
            // Validate landing
            if (landing.u < minCoord || landing.u > maxCoord ||
                landing.v < minCoord || landing.v > maxCoord) continue;
            if (!allowCubes && hasBuildingCube(endFace, landing.u, landing.v)) continue;
            if (isTileOccupiedBySprite(endFace, landing.u, landing.v, excludeKey)) continue;
            
            // Calculate path cost: start -> edge tile -> landing -> end
            // Use Manhattan distance for quick estimation first
            const distToEdge = Math.abs(edgeTileU - startU) + Math.abs(edgeTileV - startV);
            const distFromLanding = Math.abs(endU - landing.u) + Math.abs(endV - landing.v);
            const estimatedCost = distToEdge + 1 + distFromLanding; // +1 for the crossing
            
            // Skip if this can't be better than our current best
            if (estimatedCost >= bestTotalCost) continue;
            
            // Now do actual pathfinding to verify
            let pathToEdge = [];
            if (startU !== edgeTileU || startV !== edgeTileV) {
                pathToEdge = findGridPath(startFace, startU, startV, edgeTileU, edgeTileV, excludeKey, true, allowCubes, ctx);
                if (pathToEdge.length === 0) continue; // Can't reach this edge tile
            }
            
            let pathFromLanding = [];
            if (landing.u !== endU || landing.v !== endV) {
                pathFromLanding = findGridPath(endFace, landing.u, landing.v, endU, endV, excludeKey, true, allowCubes, ctx);
                if (pathFromLanding.length === 0) continue; // Can't reach destination from landing
            }
            
            // Total cost is actual path lengths + 1 for crossing
            const actualCost = pathToEdge.length + 1 + pathFromLanding.length;
            
            if (actualCost < bestTotalCost) {
                bestTotalCost = actualCost;
                // Build the complete path
                bestPath = [
                    ...pathToEdge,
                    { face: endFace, u: landing.u, v: landing.v }, // The crossing step
                    ...pathFromLanding
                ];
            }
        }
        
        return bestPath || [];
    }

    /**
     * Find the best tile along an edge to cross from (kept for compatibility).
     * 
     * @param {string} face - Current face
     * @param {number} fromU - Starting U
     * @param {number} fromV - Starting V
     * @param {string} edgeDir - Edge direction
     * @param {string} targetFace - Target face
     * @param {*} excludeKey - Key(s) to exclude
     * @param {boolean} allowCubes - Whether unit can walk on cubes
     * @param {Object} ctx - Context
     * @returns {{u: number, v: number, landing: Object}|null} Best edge tile info
     */
    function findBestEdgeTile(face, fromU, fromV, edgeDir, targetFace, excludeKey, allowCubes, ctx) {
        const { minCoord, maxCoord, hasBuildingCube, isTileOccupiedBySprite } = ctx;
        
        const isUEdge = (edgeDir === '+u' || edgeDir === '-u');
        const edgeCoord = (edgeDir === '+u' || edgeDir === '+v') ? maxCoord : minCoord;
        
        // Find the closest valid edge tile using Manhattan distance
        let bestTile = null;
        let bestDist = Infinity;
        
        for (let coord = minCoord; coord <= maxCoord; coord++) {
            const tileU = isUEdge ? edgeCoord : coord;
            const tileV = isUEdge ? coord : edgeCoord;
            
            if (!allowCubes && hasBuildingCube(face, tileU, tileV)) continue;
            if (isTileOccupiedBySprite(face, tileU, tileV, excludeKey)) continue;
            
            const landing = simulateEdgeCrossing(face, tileU, tileV, edgeDir, allowCubes, ctx);
            if (landing.u < minCoord || landing.u > maxCoord ||
                landing.v < minCoord || landing.v > maxCoord) continue;
            if (!allowCubes && hasBuildingCube(targetFace, landing.u, landing.v)) continue;
            if (isTileOccupiedBySprite(targetFace, landing.u, landing.v, excludeKey)) continue;
            
            const dist = Math.abs(tileU - fromU) + Math.abs(tileV - fromV);
            if (dist < bestDist) {
                bestDist = dist;
                bestTile = { u: tileU, v: tileV, landing: landing };
            }
        }
        
        return bestTile;
    }

    // ============ MAIN CROSS-FACE PATHFINDING ============
    /**
     * Find path avoiding cubes, potentially across cube faces.
     * 
     * @param {string} startFace - Starting face
     * @param {number} startU - Start U
     * @param {number} startV - Start V
     * @param {string} endFace - Target face
     * @param {number} endU - End U
     * @param {number} endV - End V
     * @param {*} excludeKey - Key(s) to exclude
     * @param {boolean} allowCubes - Whether unit can walk on cubes
     * @param {Object} ctx - Context
     * @returns {Array<{face: string, u: number, v: number}>} Path
     */
    function findPathAvoidingCubes(startFace, startU, startV, endFace, endU, endV, excludeKey, allowCubes, ctx) {
        startU = Math.round(startU);
        startV = Math.round(startV);
        endU = Math.round(endU);
        endV = Math.round(endV);
        
        // Same face - simple A* pathfinding
        if (startFace === endFace) {
            return findGridPath(startFace, startU, startV, endU, endV, excludeKey, true, allowCubes, ctx);
        }
        
        // Cross-face navigation: find the optimal edge crossing
        // Key insight: we need to find which edge to cross and where on that edge
        
        const facePath = findFacePath(startFace, endFace, ctx.edgeMap);
        if (facePath.length === 0) return [];
        
        // For adjacent faces (most common case), find the optimal crossing point
        if (facePath.length === 2) {
            return findOptimalCrossFacePath(startFace, startU, startV, endFace, endU, endV, excludeKey, allowCubes, ctx);
        }
        
        // For multi-face paths, chain the crossings
        const path = [];
        let currentU = startU, currentV = startV, currentFace = startFace;
        
        for (let i = 1; i < facePath.length; i++) {
            const nextFace = facePath[i];
            const isLastFace = (i === facePath.length - 1);
            const targetU = isLastFace ? endU : 0; // Aim for center on intermediate faces
            const targetV = isLastFace ? endV : 0;
            
            const segmentPath = findOptimalCrossFacePath(currentFace, currentU, currentV, nextFace, targetU, targetV, excludeKey, allowCubes, ctx);
            if (segmentPath.length === 0) return [];
            
            path.push(...segmentPath);
            
            const lastNode = segmentPath[segmentPath.length - 1];
            currentFace = lastNode.face;
            currentU = lastNode.u;
            currentV = lastNode.v;
        }
        
        return path;
    }

    // ============ EXPORT MODULE ============
    window.Pathfinding = {
        // Path reconstruction
        reconstructPathFromCameFrom: reconstructPathFromCameFrom,
        
        // Safe tile finding
        findSafeAdjacentTile: findSafeAdjacentTile,
        safeGetAdjacentTiles: safeGetAdjacentTiles,
        
        // BFS reachability
        computeReachableTiles: computeReachableTiles,
        computeReachableTilesForUnit: computeReachableTilesForUnit,
        
        // Cross-face helpers
        findEdgeToFace: findEdgeToFace,
        findFacePath: findFacePath,
        simulateEdgeCrossing: simulateEdgeCrossing,
        
        // A* pathfinding
        findGridPath: findGridPath,
        findOptimalCrossFacePath: findOptimalCrossFacePath,
        findBestEdgeTile: findBestEdgeTile,
        findPathAvoidingCubes: findPathAvoidingCubes
    };
})();