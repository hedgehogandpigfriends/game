// Grid coordinate utilities for Cube Walker
// Extracted from app.js - pure grid/board coordinate functions
// These handle tile coordinates, neighbor iteration, and coordinate conversions

(function() {
    'use strict';

    // ============ DIRECTION CONSTANTS ============
    // 4-neighborhood directions (cardinal: up, down, left, right)
    const DIRS_4 = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    
    // 8-neighborhood directions (cardinal + diagonal)
    const DIRS_8 = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

    // ============ NEIGHBOR ITERATION ============
    /**
     * Get adjacent tiles using 4-neighborhood or 8-neighborhood.
     * Handles edge transitions between cube faces.
     * 
     * @param {string} face - Current face name (e.g., '+Z', '-X')
     * @param {number} u - U coordinate
     * @param {number} v - V coordinate
     * @param {boolean} includeDiagonals - If true, use 8-neighborhood; otherwise 4-neighborhood
     * @param {Object} gridContext - Grid context containing bounds and edge map
     * @param {number} gridContext.minCoord - Minimum tile coordinate
     * @param {number} gridContext.maxCoord - Maximum tile coordinate
     * @param {Object} gridContext.edgeMap - Edge transition map for cube face wrapping
     * @returns {Array<{face: string, u: number, v: number}>} Array of neighbor tiles
     */
    function getAdjacentTiles(face, u, v, includeDiagonals, gridContext) {
        const neighbors = [];
        const directions = includeDiagonals ? DIRS_8 : DIRS_4;
        const { minCoord, maxCoord, edgeMap } = gridContext;
        
        for (const [du, dv] of directions) {
            let newU = Math.round(u) + du;
            let newV = Math.round(v) + dv;
            let newFace = face;
            
            // Check if we cross an edge
            if (newU < minCoord) {
                const edge = edgeMap[face]['-u'];
                if (edge) {
                    const remapped = edge.remap(newU, Math.round(v));
                    newFace = edge.face;
                    newU = Math.round(remapped.u);
                    newV = Math.round(remapped.v);
                }
            } else if (newU > maxCoord) {
                const edge = edgeMap[face]['+u'];
                if (edge) {
                    const remapped = edge.remap(newU, Math.round(v));
                    newFace = edge.face;
                    newU = Math.round(remapped.u);
                    newV = Math.round(remapped.v);
                }
            } else if (newV < minCoord) {
                const edge = edgeMap[face]['-v'];
                if (edge) {
                    const remapped = edge.remap(Math.round(u), newV);
                    newFace = edge.face;
                    newU = Math.round(remapped.u);
                    newV = Math.round(remapped.v);
                }
            } else if (newV > maxCoord) {
                const edge = edgeMap[face]['+v'];
                if (edge) {
                    const remapped = edge.remap(Math.round(u), newV);
                    newFace = edge.face;
                    newU = Math.round(remapped.u);
                    newV = Math.round(remapped.v);
                }
            }
            
            // Validate bounds on destination face
            if (newU >= minCoord && newU <= maxCoord && 
                newV >= minCoord && newV <= maxCoord) {
                neighbors.push({ face: newFace, u: newU, v: newV });
            }
        }
        
        return neighbors;
    }

    // ============ COORDINATE CONVERSIONS ============
    /**
     * Convert world position on a face back to tile coordinates.
     * Reverses the getWorldPosition calculation.
     * 
     * @param {number} worldU - World U coordinate on face
     * @param {number} worldV - World V coordinate on face
     * @param {Object} gridContext - Grid context containing bounds
     * @param {number} gridContext.minCoord - Minimum tile coordinate
     * @param {number} gridContext.maxCoord - Maximum tile coordinate
     * @returns {{u: number, v: number}} Tile coordinates
     */
    function worldToTileCoords(worldU, worldV, gridContext) {
        // Reverse of getWorldPosition calculation:
        // worldU = (u - coordCenter) * tileSize
        // So: u = worldU / tileSize + coordCenter
        const coordCenter = (gridContext.minCoord + gridContext.maxCoord) / 2;
        const tileSize = 1.0;
        
        const tileU = worldU / tileSize + coordCenter;
        const tileV = worldV / tileSize + coordCenter;
        
        return { u: tileU, v: tileV };
    }

    /**
     * Clamp a coordinate to valid tile bounds.
     * 
     * @param {number} coord - Coordinate to clamp
     * @param {number} minCoord - Minimum tile coordinate
     * @param {number} maxCoord - Maximum tile coordinate
     * @returns {number} Clamped coordinate
     */
    function clampCoord(coord, minCoord, maxCoord) {
        return Math.max(minCoord, Math.min(maxCoord, Math.round(coord)));
    }

    /**
     * Check if a coordinate is within tile bounds.
     * 
     * @param {number} u - U coordinate
     * @param {number} v - V coordinate
     * @param {number} minCoord - Minimum tile coordinate
     * @param {number} maxCoord - Maximum tile coordinate
     * @returns {boolean} True if within bounds
     */
    function inBounds(u, v, minCoord, maxCoord) {
        return u >= minCoord && u <= maxCoord && v >= minCoord && v <= maxCoord;
    }

    // ============ EXPORT MODULE ============
    window.Grid = {
        // Direction constants
        DIRS_4: DIRS_4,
        DIRS_8: DIRS_8,
        
        // Neighbor iteration
        getAdjacentTiles: getAdjacentTiles,
        
        // Coordinate conversions
        worldToTileCoords: worldToTileCoords,
        clampCoord: clampCoord,
        inBounds: inBounds
    };
})();