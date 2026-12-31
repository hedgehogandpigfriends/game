// Procedural Tile Textures - Generates biome-specific textures for cube tiles
// Supports grass, desert, and asphalt biomes with seeded noise for consistency

(function() {
    'use strict';

    // ============ TEXTURE CACHE ============
    // Cache textures by biome+seed+size key to avoid regeneration
    const textureCache = new Map();

    // ============ SEEDED RANDOM NUMBER GENERATOR ============
    // Simple mulberry32 PRNG for deterministic noise
    function seededRandom(seed) {
        return function() {
            let t = seed += 0x6D2B79F5;
            t = Math.imul(t ^ t >>> 15, t | 1);
            t ^= t + Math.imul(t ^ t >>> 7, t | 61);
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    // ============ BIOME COLOR DEFINITIONS ============
    const BIOME_COLORS = {
        grass: {
            base: { r: 86, g: 125, b: 70 },      // Forest green base
            variation: { r: 25, g: 30, b: 20 },  // Color variation range
            speckleColors: [
                { r: 72, g: 108, b: 60 },        // Darker green
                { r: 100, g: 140, b: 80 },       // Lighter green
                { r: 65, g: 95, b: 55 },         // Deep forest
                { r: 110, g: 145, b: 75 }        // Lime tint
            ],
            streakColor: { r: 50, g: 80, b: 45, a: 0.15 }  // Subtle dark streaks
        },
        desert: {
            base: { r: 210, g: 180, b: 140 },    // Sandy tan
            variation: { r: 30, g: 25, b: 20 },  // Color variation range
            speckleColors: [
                { r: 190, g: 160, b: 120 },      // Darker sand
                { r: 225, g: 195, b: 155 },      // Lighter sand
                { r: 200, g: 170, b: 130 },      // Mid sand
                { r: 180, g: 150, b: 115 }       // Shadow sand
            ],
            streakColor: { r: 160, g: 130, b: 100, a: 0.12 }  // Subtle wind patterns
        },
        asphalt: {
            base: { r: 65, g: 65, b: 70 },       // Dark gray
            variation: { r: 15, g: 15, b: 15 },  // Color variation range
            speckleColors: [
                { r: 55, g: 55, b: 60 },         // Darker gray
                { r: 80, g: 80, b: 85 },         // Lighter gray
                { r: 70, g: 70, b: 75 },         // Mid gray
                { r: 50, g: 50, b: 55 }          // Near black
            ],
            streakColor: { r: 40, g: 40, b: 45, a: 0.2 }  // Crack-like patterns
        },
        houseTiles: {
            base: { r: 245, g: 240, b: 235 },    // White/off-white base
            variation: { r: 8, g: 8, b: 8 },     // Subtle variation
            speckleColors: [
                { r: 240, g: 235, b: 230 },      // Slightly darker white
                { r: 250, g: 245, b: 242 },      // Slightly brighter
                { r: 238, g: 233, b: 228 },      // Cream tint
                { r: 248, g: 243, b: 240 }       // Clean white
            ],
            streakColor: { r: 230, g: 225, b: 220, a: 0.1 },  // Very subtle grout lines
            patternColor: { r: 180, g: 70, b: 70, a: 0.35 }   // Red decorative pattern
        },
        swamp: {
            base: { r: 55, g: 70, b: 50 },       // Dark green-brown
            variation: { r: 15, g: 18, b: 12 },  // Murky variation
            speckleColors: [
                { r: 45, g: 55, b: 40 },         // Darker murk
                { r: 65, g: 80, b: 55 },         // Slightly lighter
                { r: 50, g: 60, b: 45 },         // Mid murk
                { r: 40, g: 50, b: 38 }          // Deep murk
            ],
            streakColor: { r: 70, g: 90, b: 60, a: 0.15 },  // Algae streaks
            blotchColor: { r: 35, g: 45, b: 32, a: 0.25 }   // Darker blotches
        },
        linoleumGreen: {
            base: { r: 95, g: 140, b: 100 },     // Smooth green base
            variation: { r: 6, g: 8, b: 6 },     // Very subtle variation (smooth feel)
            speckleColors: [
                { r: 90, g: 135, b: 95 },        // Slightly darker
                { r: 100, g: 145, b: 105 },      // Slightly lighter
                { r: 92, g: 138, b: 98 },        // Mid tone
                { r: 98, g: 142, b: 102 }        // Slight variation
            ],
            streakColor: { r: 80, g: 120, b: 85, a: 0.08 },  // Faint seam lines
            seamColor: { r: 75, g: 115, b: 80, a: 0.12 }     // Grid seams
        },
        cement: {
            base: { r: 180, g: 180, b: 175 },    // Light grey base
            variation: { r: 12, g: 12, b: 10 },  // Noise grain variation
            speckleColors: [
                { r: 165, g: 165, b: 160 },      // Darker aggregate
                { r: 190, g: 190, b: 185 },      // Lighter spot
                { r: 155, g: 155, b: 150 },      // Dark aggregate
                { r: 170, g: 170, b: 165 }       // Mid aggregate
            ],
            streakColor: { r: 140, g: 140, b: 135, a: 0.15 },  // Hairline cracks
            crackColor: { r: 130, g: 130, b: 125, a: 0.12 }    // Subtle cracks
        }
    };

    // ============ TEXTURE GENERATION ============
    function generateBiomeTexture(biome, seed, size) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        const colors = BIOME_COLORS[biome] || BIOME_COLORS.grass;
        const rand = seededRandom(seed);

        // 1) Fill with base color + noise
        const imageData = ctx.createImageData(size, size);
        const data = imageData.data;

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const idx = (y * size + x) * 4;
                
                // Base color with per-pixel noise variation
                const noiseR = (rand() - 0.5) * colors.variation.r * 2;
                const noiseG = (rand() - 0.5) * colors.variation.g * 2;
                const noiseB = (rand() - 0.5) * colors.variation.b * 2;
                
                data[idx]     = Math.max(0, Math.min(255, colors.base.r + noiseR));
                data[idx + 1] = Math.max(0, Math.min(255, colors.base.g + noiseG));
                data[idx + 2] = Math.max(0, Math.min(255, colors.base.b + noiseB));
                data[idx + 3] = 255;
            }
        }
        ctx.putImageData(imageData, 0, 0);

        // 2) Add speckle dots
        const speckleCount = Math.floor(size * size * 0.015); // ~1.5% coverage
        for (let i = 0; i < speckleCount; i++) {
            const x = Math.floor(rand() * size);
            const y = Math.floor(rand() * size);
            const speckleColor = colors.speckleColors[Math.floor(rand() * colors.speckleColors.length)];
            const radius = 1 + Math.floor(rand() * 2); // 1-2 pixel radius
            
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${speckleColor.r}, ${speckleColor.g}, ${speckleColor.b}, ${0.5 + rand() * 0.4})`;
            ctx.fill();
        }

        // 3) Add subtle streaks/cracks (very faint)
        const streakCount = biome === 'asphalt' ? 8 : 4;
        ctx.strokeStyle = `rgba(${colors.streakColor.r}, ${colors.streakColor.g}, ${colors.streakColor.b}, ${colors.streakColor.a})`;
        ctx.lineWidth = biome === 'asphalt' ? 1 : 0.5;
        
        for (let i = 0; i < streakCount; i++) {
            ctx.beginPath();
            let x = rand() * size;
            let y = rand() * size;
            ctx.moveTo(x, y);
            
            const segments = 3 + Math.floor(rand() * 4);
            for (let s = 0; s < segments; s++) {
                x += (rand() - 0.5) * size * 0.3;
                y += (rand() - 0.5) * size * 0.3;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }

        // 4) For asphalt, add some additional crack patterns
        if (biome === 'asphalt') {
            ctx.strokeStyle = `rgba(30, 30, 35, 0.25)`;
            ctx.lineWidth = 0.5;
            for (let i = 0; i < 3; i++) {
                ctx.beginPath();
                const startX = rand() * size;
                const startY = rand() * size;
                ctx.moveTo(startX, startY);
                
                let cx = startX;
                let cy = startY;
                const length = 20 + rand() * 40;
                const angle = rand() * Math.PI * 2;
                
                for (let j = 0; j < length; j += 3) {
                    const wobble = (rand() - 0.5) * 0.3;
                    cx += Math.cos(angle + wobble) * 3;
                    cy += Math.sin(angle + wobble) * 3;
                    ctx.lineTo(cx, cy);
                }
                ctx.stroke();
            }
        }

        // 5) For grass, add some tiny blade hints
        if (biome === 'grass') {
            const bladeCount = Math.floor(size * 0.3);
            for (let i = 0; i < bladeCount; i++) {
                const x = rand() * size;
                const y = rand() * size;
                const bladeHeight = 3 + rand() * 4;
                const bladeAngle = (rand() - 0.5) * 0.5;
                
                ctx.strokeStyle = `rgba(${50 + rand() * 30}, ${80 + rand() * 40}, ${40 + rand() * 20}, 0.3)`;
                ctx.lineWidth = 0.5;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + Math.sin(bladeAngle) * bladeHeight, y - bladeHeight);
                ctx.stroke();
            }
        }

        // 6) For desert, add some wind ripple patterns
        if (biome === 'desert') {
            ctx.strokeStyle = `rgba(180, 150, 110, 0.08)`;
            ctx.lineWidth = 2;
            for (let i = 0; i < 6; i++) {
                ctx.beginPath();
                const startY = rand() * size;
                ctx.moveTo(0, startY);
                for (let x = 0; x <= size; x += 10) {
                    const waveY = startY + Math.sin(x * 0.03 + rand() * 2) * 8;
                    ctx.lineTo(x, waveY);
                }
                ctx.stroke();
            }
        }

        // 7) For houseTiles, add red decorative patterns (diagonal/diamond motif)
        if (biome === 'houseTiles' && colors.patternColor) {
            const pc = colors.patternColor;
            ctx.strokeStyle = `rgba(${pc.r}, ${pc.g}, ${pc.b}, ${pc.a})`;
            ctx.lineWidth = 0.8;
            
            // Create a subtle diagonal diamond/lattice pattern
            const patternSpacing = size / 8;
            
            // Diagonal lines (top-left to bottom-right)
            for (let i = -size; i < size * 2; i += patternSpacing) {
                ctx.beginPath();
                ctx.moveTo(i, 0);
                ctx.lineTo(i + size, size);
                ctx.stroke();
            }
            
            // Diagonal lines (top-right to bottom-left)
            for (let i = -size; i < size * 2; i += patternSpacing) {
                ctx.beginPath();
                ctx.moveTo(size - i, 0);
                ctx.lineTo(-i, size);
                ctx.stroke();
            }
            
            // Add small decorative dots at intersections
            ctx.fillStyle = `rgba(${pc.r}, ${pc.g}, ${pc.b}, ${pc.a * 0.6})`;
            for (let x = 0; x < size; x += patternSpacing / 2) {
                for (let y = 0; y < size; y += patternSpacing / 2) {
                    if ((Math.floor(x / (patternSpacing / 2)) + Math.floor(y / (patternSpacing / 2))) % 2 === 0) {
                        ctx.beginPath();
                        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
        }

        // 8) For swamp, add murky mottled noise and darker blotches
        if (biome === 'swamp' && colors.blotchColor) {
            const bc = colors.blotchColor;
            
            // Add darker blotches
            const blotchCount = 8 + Math.floor(rand() * 6);
            for (let i = 0; i < blotchCount; i++) {
                const x = rand() * size;
                const y = rand() * size;
                const radius = 8 + rand() * 15;
                
                const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
                gradient.addColorStop(0, `rgba(${bc.r}, ${bc.g}, ${bc.b}, ${bc.a})`);
                gradient.addColorStop(1, `rgba(${bc.r}, ${bc.g}, ${bc.b}, 0)`);
                
                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fill();
            }
            
            // Add faint algae streaks
            const sc = colors.streakColor;
            ctx.strokeStyle = `rgba(${sc.r}, ${sc.g}, ${sc.b}, ${sc.a})`;
            ctx.lineWidth = 1.5;
            for (let i = 0; i < 5; i++) {
                ctx.beginPath();
                let x = rand() * size;
                let y = rand() * size;
                ctx.moveTo(x, y);
                
                const segments = 4 + Math.floor(rand() * 4);
                for (let s = 0; s < segments; s++) {
                    x += (rand() - 0.5) * size * 0.25;
                    y += (rand() - 0.5) * size * 0.25;
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        }

        // 9) For linoleumGreen, add subtle speckle and faint seam lines
        if (biome === 'linoleumGreen' && colors.seamColor) {
            const sc = colors.seamColor;
            
            // Add very thin grid seams (like vinyl tile seams)
            ctx.strokeStyle = `rgba(${sc.r}, ${sc.g}, ${sc.b}, ${sc.a})`;
            ctx.lineWidth = 0.5;
            
            // Horizontal seam lines
            const seamSpacing = size / 4;
            for (let y = seamSpacing; y < size; y += seamSpacing) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(size, y);
                ctx.stroke();
            }
            
            // Vertical seam lines
            for (let x = seamSpacing; x < size; x += seamSpacing) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, size);
                ctx.stroke();
            }
            
            // Add subtle speckle
            const speckleCount = Math.floor(size * size * 0.005);
            for (let i = 0; i < speckleCount; i++) {
                const x = rand() * size;
                const y = rand() * size;
                ctx.fillStyle = `rgba(${85 + rand() * 20}, ${130 + rand() * 20}, ${90 + rand() * 20}, 0.3)`;
                ctx.fillRect(x, y, 1, 1);
            }
        }

        // 10) For cement, add grain + aggregate specks + hairline cracks
        if (biome === 'cement' && colors.crackColor) {
            const cc = colors.crackColor;
            
            // Add aggregate specks (small darker/lighter particles)
            const aggregateCount = Math.floor(size * size * 0.008);
            for (let i = 0; i < aggregateCount; i++) {
                const x = rand() * size;
                const y = rand() * size;
                const radius = 1 + rand() * 2;
                const isDark = rand() > 0.5;
                
                if (isDark) {
                    ctx.fillStyle = `rgba(${145 + rand() * 20}, ${145 + rand() * 20}, ${140 + rand() * 20}, 0.4)`;
                } else {
                    ctx.fillStyle = `rgba(${195 + rand() * 20}, ${195 + rand() * 20}, ${190 + rand() * 20}, 0.3)`;
                }
                ctx.beginPath();
                ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fill();
            }
            
            // Add very subtle hairline cracks
            ctx.strokeStyle = `rgba(${cc.r}, ${cc.g}, ${cc.b}, ${cc.a})`;
            ctx.lineWidth = 0.3;
            
            for (let i = 0; i < 3; i++) {
                ctx.beginPath();
                let x = rand() * size;
                let y = rand() * size;
                ctx.moveTo(x, y);
                
                const crackLength = 15 + rand() * 30;
                const angle = rand() * Math.PI * 2;
                
                for (let j = 0; j < crackLength; j += 2) {
                    const wobble = (rand() - 0.5) * 0.4;
                    x += Math.cos(angle + wobble) * 2;
                    y += Math.sin(angle + wobble) * 2;
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        }

        return canvas;
    }

    // ============ PUBLIC API ============
    /**
     * Get a cached THREE.CanvasTexture for the specified biome.
     * @param {string} biome - One of "grass", "desert", "asphalt"
     * @param {number} seed - Seed for deterministic generation (default: 0)
     * @param {number} size - Texture size in pixels (default: 256)
     * @returns {THREE.CanvasTexture} - Cached texture with proper settings
     */
    function getBiomeTexture(biome, seed = 0, size = 256) {
        const cacheKey = `${biome}_${seed}_${size}`;
        
        if (textureCache.has(cacheKey)) {
            return textureCache.get(cacheKey);
        }

        // Generate the texture canvas
        const canvas = generateBiomeTexture(biome, seed, size);
        
        // Create Three.js texture
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.needsUpdate = true;

        // Cache and return
        textureCache.set(cacheKey, texture);
        return texture;
    }

    /**
     * Clear the texture cache (useful when changing levels)
     */
    function clearCache() {
        textureCache.forEach(texture => {
            if (texture.dispose) texture.dispose();
        });
        textureCache.clear();
    }

    /**
     * Get list of supported biome types
     * @returns {string[]}
     */
    function getSupportedBiomes() {
        return Object.keys(BIOME_COLORS);
    }

    // ============ EXPORT TO WINDOW ============
    window.ProceduralTiles = {
        getBiomeTexture: getBiomeTexture,
        clearCache: clearCache,
        getSupportedBiomes: getSupportedBiomes
    };
})();