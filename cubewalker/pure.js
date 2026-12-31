// Pure helper functions for Cube Walker
// These are pure functions that don't touch DOM, Three.js, or globals
// Extracted from app.js for better organization

(function() {
    'use strict';

    /**
     * Safely stringify any value for debug logging.
     * Handles objects that may have circular references.
     * @param {*} arg - Any value to stringify
     * @returns {string} String representation
     */
    function safeStringify(arg) {
        if (typeof arg === 'object' && arg !== null) {
            try {
                return JSON.stringify(arg);
            } catch (e) {
                return String(arg);
            }
        }
        return String(arg);
    }

    /**
     * Quadratic ease-in-out function for smooth animations.
     * @param {number} t - Progress value from 0 to 1
     * @returns {number} Eased value from 0 to 1
     */
    function easeInOutQuad(t) {
        return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }

    /**
     * Create a consistent string key for a tile position.
     * Used for BFS path-finding and tile lookups.
     * @param {string} face - Face name (e.g., '+Z', '-X')
     * @param {number} u - U coordinate
     * @param {number} v - V coordinate
     * @returns {string} Tile key in format "face|u|v"
     */
    function tileKey(face, u, v) {
        return `${face}|${Math.round(u)}|${Math.round(v)}`;
    }

    /**
     * Parse a tile key back to face and coordinates.
     * @param {string} key - Tile key in format "face|u|v"
     * @returns {{face: string, u: number, v: number}} Parsed tile position
     */
    function parseTileKey(key) {
        const parts = key.split('|');
        return {
            face: parts[0],
            u: parseInt(parts[1], 10),
            v: parseInt(parts[2], 10)
        };
    }

    /**
     * Generate a unique multiplayer game ID.
     * @returns {string} Game ID starting with 'cw'
     */
    function generateMpGameId() {
        return 'cw' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
    }

    // Attach to window for use by app.js
    window.Pure = {
        safeStringify: safeStringify,
        easeInOutQuad: easeInOutQuad,
        tileKey: tileKey,
        parseTileKey: parseTileKey,
        generateMpGameId: generateMpGameId
    };
})();