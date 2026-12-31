// Cube Walker - 3D Tactics/Platformer
// Units walk on the outside of a cube with gravity toward center

/* ============================================================================
SYSTEM MAP (READ THIS FIRST)
This game has TWO navigation systems:

(A) Controlled Unit Navigation (single-unit)
    - Uses global object: `navigation`
    - Stepped by: updatePlayerControlledUnit(entity, entityKey, deltaTime)
    - Used when: player controls one unit normally
    - Key fields: navigation.isNavigating, navigation.path, navigation.currentPathIndex,
                  navigation.isHopping, navigation.hopProgress, etc.

(B) Per-Entity Navigation (AI + Multi-Select + non-controlled units)
    - Uses per-entity fields:
      entity.isNavigating, entity.navigationPath, entity.navigationPathIndex,
      entity.isHopping, entity.hopStart, entity.hopEnd, entity.hopT, etc.
    - Stepped by: updateUnit(entity, key, dt) (per-entity path follower)
    - Used when: multi-select commands multiple units OR AI moves units

IMPORTANT:
- Multi-select MUST write per-entity navigation fields (System B).
- Controlled unit movement MUST use global `navigation` (System A).
- Do NOT mix these systems or units will jitter/freeze.

UPDATE LOOP PIPELINE (see animate() function):
1) Input handling (keyboard -> movement for controlled unit)
2) Unit updates: updateUnit() for all units (branches to A or B internally)
3) Projectile, item, merchant updates
4) Tile markers, health bars, UI updates
5) Camera and rendering

============================================================================ */

(function() {
    'use strict';

    // ============ TEXTURE CACHE ============
    // Centralized texture cache to avoid duplicate TextureLoader().load() calls
    const textureCache = new Map();
    const textureLoader = new THREE.TextureLoader();
    textureLoader.crossOrigin = 'anonymous';
    
    function getCachedTexture(url, onLoad) {
        if (textureCache.has(url)) {
            const cached = textureCache.get(url);
            if (onLoad) onLoad(cached);
            return cached;
        }
        textureLoader.load(url, (texture) => {
            texture.magFilter = THREE.NearestFilter;
            texture.minFilter = THREE.NearestFilter;
            textureCache.set(url, texture);
            if (onLoad) onLoad(texture);
        });
        return null;
    }
    
    // ============ FLAME TEXTURE GENERATOR ============
    // Creates a reusable radial gradient flame texture for fire effects
    let _cachedFlameTexture = null;
    function makeFlameTexture() {
        if (_cachedFlameTexture) return _cachedFlameTexture;
        
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        
        // Radial gradient: white/yellow core -> orange -> transparent
        const gradient = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');      // White hot core
        gradient.addColorStop(0.15, 'rgba(255, 255, 100, 1)');   // Yellow
        gradient.addColorStop(0.4, 'rgba(255, 180, 0, 0.9)');    // Orange
        gradient.addColorStop(0.7, 'rgba(255, 80, 0, 0.5)');     // Deep orange
        gradient.addColorStop(1, 'rgba(255, 50, 0, 0)');         // Transparent edge
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        _cachedFlameTexture = texture;
        return texture;
    }
    
    // ============ PROCEDURAL SKY SYSTEM ============
    // Generates a day/night cycling sky background tied to world rotation
    const ProceduralSky = {
        canvas: null,
        ctx: null,
        texture: null,
        width: 256,
        height: 256,
        cycleDuration: 5000, // 5 seconds per full day/night cycle
        startTime: 0,
        
        // Color palette for sky interpolation
        colors: {
            dayTop: { r: 135, g: 206, b: 235 },      // Light sky blue
            dayBottom: { r: 255, g: 223, b: 186 },   // Warm peach/horizon
            nightTop: { r: 25, g: 25, b: 60 },       // Deep navy
            nightBottom: { r: 70, g: 50, b: 90 }     // Purple-ish horizon
        },
        
        // Current interpolation target for smooth transitions
        currentCycleT: 0,
        targetCycleT: 0,
        
        init() {
            this.canvas = document.createElement('canvas');
            this.canvas.width = this.width;
            this.canvas.height = this.height;
            this.ctx = this.canvas.getContext('2d');
            this.startTime = Date.now();
            this.currentCycleT = 0;
            this.targetCycleT = 0;
            
            // Create initial texture
            this.update(0);
            this.texture = new THREE.CanvasTexture(this.canvas);
            this.texture.colorSpace = THREE.SRGBColorSpace;
            return this.texture;
        },
        
        // Set the target day/night state (called when dialog toggles)
        setNightMode(isNight) {
            this.targetCycleT = isNight ? 1 : 0;
        },
        
        // Lerp between two colors based on t (0-1)
        lerpColor(c1, c2, t) {
            return {
                r: Math.round(c1.r + (c2.r - c1.r) * t),
                g: Math.round(c1.g + (c2.g - c1.g) * t),
                b: Math.round(c1.b + (c2.b - c1.b) * t)
            };
        },
        
        // Update sky texture - called every frame
        // rotationOffset: horizontal shift based on cube Y rotation (0-1 range)
        update(rotationOffset = 0) {
            // Smoothly interpolate toward target (dialog-triggered day/night)
            const lerpSpeed = 0.02;
            this.currentCycleT += (this.targetCycleT - this.currentCycleT) * lerpSpeed;
            const cycleT = this.currentCycleT;
            
            const ctx = this.ctx;
            const w = this.width;
            const h = this.height;
            
            // Calculate current top and bottom colors
            const topColor = this.lerpColor(this.colors.dayTop, this.colors.nightTop, cycleT);
            const bottomColor = this.lerpColor(this.colors.dayBottom, this.colors.nightBottom, cycleT);
            
            // Create vertical gradient with horizontal offset for rotation effect
            // The offset shifts where the "brightest" part of the gradient is
            const shiftX = Math.floor(rotationOffset * w) % w;
            
            // Draw the base gradient
            for (let x = 0; x < w; x++) {
                // Calculate brightness variation based on x position (simulates sun position)
                const xNorm = ((x + shiftX) % w) / w;
                // Brightness peaks at center (0.5), dims at edges
                const brightnessMod = 0.85 + 0.15 * Math.sin(xNorm * Math.PI);
                
                const gradient = ctx.createLinearGradient(x, 0, x, h);
                
                // Modulate colors by brightness (brighter toward "sun" side)
                const modTop = {
                    r: Math.min(255, Math.round(topColor.r * brightnessMod)),
                    g: Math.min(255, Math.round(topColor.g * brightnessMod)),
                    b: Math.min(255, Math.round(topColor.b * brightnessMod))
                };
                const modBottom = {
                    r: Math.min(255, Math.round(bottomColor.r * brightnessMod)),
                    g: Math.min(255, Math.round(bottomColor.g * brightnessMod)),
                    b: Math.min(255, Math.round(bottomColor.b * brightnessMod))
                };
                
                gradient.addColorStop(0, `rgb(${modTop.r},${modTop.g},${modTop.b})`);
                gradient.addColorStop(1, `rgb(${modBottom.r},${modBottom.g},${modBottom.b})`);
                
                ctx.fillStyle = gradient;
                ctx.fillRect(x, 0, 1, h);
            }
            
            // Add subtle noise for texture
            const imageData = ctx.getImageData(0, 0, w, h);
            for (let i = 0; i < imageData.data.length; i += 4) {
                const noise = (Math.random() - 0.5) * 8;
                imageData.data[i] = Math.max(0, Math.min(255, imageData.data[i] + noise));
                imageData.data[i + 1] = Math.max(0, Math.min(255, imageData.data[i + 1] + noise));
                imageData.data[i + 2] = Math.max(0, Math.min(255, imageData.data[i + 2] + noise));
            }
            ctx.putImageData(imageData, 0, 0);
            
            // Mark texture for update if it exists
            if (this.texture) {
                this.texture.needsUpdate = true;
            }
        },
        
        // Get rotation offset from cube group quaternion
        getRotationOffset(cubeGroupQuaternion) {
            // Extract Y-axis rotation from the quaternion
            // Convert quaternion to euler angles and use Y rotation
            const euler = new THREE.Euler().setFromQuaternion(cubeGroupQuaternion, 'YXZ');
            // Normalize Y rotation to 0-1 range
            const yRot = euler.y;
            return ((yRot / (Math.PI * 2)) % 1 + 1) % 1;
        }
    };
    
    // ============ REUSABLE VECTOR/QUATERNION POOL ============
    // Pre-allocated objects for hot paths to reduce per-frame allocations
    const _tempVec3A = new THREE.Vector3();
    const _tempVec3B = new THREE.Vector3();
    const _tempVec3C = new THREE.Vector3();
    const _tempVec3D = new THREE.Vector3();
    const _tempVec3E = new THREE.Vector3();
    const _tempQuat = new THREE.Quaternion();
    const _tempMat4 = new THREE.Matrix4();
    const _upVector = new THREE.Vector3(0, 1, 0);
    const _forwardVector = new THREE.Vector3(0, 0, 1);
    
    // ============ SOUND EFFECTS SYSTEM ============
    const SoundManager = {
        audioContext: null,
        enabled: true,
        volume: 0.3,
        
        init() {
            try {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            } catch (e) {
                console.warn('Web Audio API not supported');
                this.enabled = false;
            }
        },
        
        resume() {
            if (this.audioContext && this.audioContext.state === 'suspended') {
                this.audioContext.resume();
            }
        },
        
        _ready() {
            if (!this.enabled || !this.audioContext) return false;
            this.resume();
            return true;
        },
        
        playTone(frequency, duration, type = 'sine', attackTime = 0.01, decayTime = 0.1) {
            if (!this._ready()) return;
            
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            const now = this.audioContext.currentTime;
            
            osc.type = type;
            osc.frequency.setValueAtTime(frequency, now);
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(this.volume, now + attackTime);
            gain.gain.linearRampToValueAtTime(0, now + duration);
            
            osc.connect(gain);
            gain.connect(this.audioContext.destination);
            osc.start(now);
            osc.stop(now + duration);
        },
        
        playNoise(duration, filterFreq = 1000) {
            if (!this._ready()) return;
            
            const bufferSize = this.audioContext.sampleRate * duration;
            const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
            const output = buffer.getChannelData(0);
            
            for (let i = 0; i < bufferSize; i++) {
                output[i] = Math.random() * 2 - 1;
            }
            
            const noise = this.audioContext.createBufferSource();
            noise.buffer = buffer;
            
            const filter = this.audioContext.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = filterFreq;
            
            const gainNode = this.audioContext.createGain();
            gainNode.gain.setValueAtTime(this.volume * 0.5, this.audioContext.currentTime);
            gainNode.gain.linearRampToValueAtTime(0, this.audioContext.currentTime + duration);
            
            noise.connect(filter);
            filter.connect(gainNode);
            gainNode.connect(this.audioContext.destination);
            
            noise.start();
        },
        
        _playSweep(startFreq, endFreq, duration, type, vol) {
            if (!this._ready()) return;
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            const now = this.audioContext.currentTime;
            osc.type = type;
            osc.frequency.setValueAtTime(startFreq, now);
            osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
            gain.gain.setValueAtTime(vol, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + duration);
            osc.connect(gain);
            gain.connect(this.audioContext.destination);
            osc.start();
            osc.stop(now + duration);
        },
        
        _playSequence(freqs, interval, duration, type) {
            freqs.forEach((freq, i) => setTimeout(() => this.playTone(freq, duration, type, 0.02, duration * 0.8), i * interval));
        },
        
        playShoot() { this._playSweep(800, 200, 0.15, 'sawtooth', this.volume * 0.4); },
        
        playMelee() { this.playNoise(0.12, 2000); this.playTone(150, 0.1, 'sawtooth', 0.01, 0.08); },
        
        playFlip() { [400, 500, 600, 800].forEach((f, i) => setTimeout(() => this.playTone(f, 0.12, 'sine', 0.01, 0.1), i * 50)); },
        
        playHeal() { this._playSequence([440, 554, 659], 100, 0.15, 'sine'); },
        
        playDamage() { this.playTone(80, 0.15, 'sine', 0.01, 0.12); this.playNoise(0.08, 800); },
        
        playSwitchCharacter() { this.playTone(600, 0.06, 'sine', 0.005, 0.05); setTimeout(() => this.playTone(800, 0.08, 'sine', 0.005, 0.06), 50); },
        
        playTurnEnd() { this.playTone(440, 0.1, 'triangle', 0.02, 0.08); setTimeout(() => this.playTone(330, 0.15, 'triangle', 0.02, 0.12), 80); },
        
        playVictory() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => { this.playTone(f, 0.25, 'sine', 0.02, 0.2); this.playTone(f * 0.5, 0.25, 'triangle', 0.02, 0.2); }, i * 150)); },
        
        playDefeat() { [400, 350, 300, 200].forEach((f, i) => setTimeout(() => this.playTone(f, 0.3, 'sawtooth', 0.02, 0.25), i * 200)); },
        
        playCoinCollect() { this.playTone(988, 0.08, 'square', 0.005, 0.06); setTimeout(() => this.playTone(1319, 0.12, 'square', 0.005, 0.1), 60); },
        
        // Firecracker fuse: sizzling ascending sweep during flight
        playBombWhistle() {
            if (!this._ready()) return;
            const now = this.audioContext.currentTime;
            
            // Sizzle/fuse noise (filtered white noise with rising pitch)
            const bufferSize = Math.floor(this.audioContext.sampleRate * 0.5);
            const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
            const output = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                // Crackly fuse noise with random pops
                output[i] = (Math.random() * 2 - 1) * (Math.random() > 0.85 ? 1.5 : 0.4);
            }
            const fuse = this.audioContext.createBufferSource();
            fuse.buffer = buffer;
            
            const fuseFilter = this.audioContext.createBiquadFilter();
            fuseFilter.type = 'highpass';
            fuseFilter.frequency.setValueAtTime(2000, now);
            fuseFilter.frequency.linearRampToValueAtTime(5000, now + 0.5);
            
            const fuseGain = this.audioContext.createGain();
            fuseGain.gain.setValueAtTime(this.volume * 0.15, now);
            fuseGain.gain.linearRampToValueAtTime(this.volume * 0.3, now + 0.35);
            fuseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
            
            fuse.connect(fuseFilter);
            fuseFilter.connect(fuseGain);
            fuseGain.connect(this.audioContext.destination);
            fuse.start(now);
            
            // Rising whistle tone (ascending, like a rocket)
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(400, now);
            osc.frequency.exponentialRampToValueAtTime(2000, now + 0.45);
            gain.gain.setValueAtTime(this.volume * 0.1, now);
            gain.gain.linearRampToValueAtTime(this.volume * 0.2, now + 0.3);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
            osc.connect(gain);
            gain.connect(this.audioContext.destination);
            osc.start(now);
            osc.stop(now + 0.5);
        },
        
        // Firecracker explosion: bright popping crackle + high-pitched firework bursts
        playBombExplosion() {
            if (!this._ready()) return;
            const now = this.audioContext.currentTime;
            
            // Initial sharp POP (high-pitched)
            const popOsc = this.audioContext.createOscillator();
            const popGain = this.audioContext.createGain();
            popOsc.type = 'square';
            popOsc.frequency.setValueAtTime(600, now);
            popOsc.frequency.exponentialRampToValueAtTime(100, now + 0.08);
            popGain.gain.setValueAtTime(this.volume * 0.5, now);
            popGain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
            popOsc.connect(popGain);
            popGain.connect(this.audioContext.destination);
            popOsc.start(now);
            popOsc.stop(now + 0.1);
            
            // Crackle burst (short noise with bandpass)
            const bufferSize = Math.floor(this.audioContext.sampleRate * 0.3);
            const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
            const output = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                output[i] = Math.random() * 2 - 1;
            }
            
            const noise = this.audioContext.createBufferSource();
            noise.buffer = buffer;
            
            const noiseFilter = this.audioContext.createBiquadFilter();
            noiseFilter.type = 'bandpass';
            noiseFilter.frequency.setValueAtTime(4000, now);
            noiseFilter.frequency.exponentialRampToValueAtTime(1000, now + 0.25);
            noiseFilter.Q.value = 2;
            
            const noiseGain = this.audioContext.createGain();
            noiseGain.gain.setValueAtTime(this.volume * 0.55, now);
            noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            
            noise.connect(noiseFilter);
            noiseFilter.connect(noiseGain);
            noiseGain.connect(this.audioContext.destination);
            noise.start(now);
        },
        
        // Fire burn: filtered noise with crackle (~0.4s)
        playFireBurn(shortVersion = false) {
            if (!this._ready()) return;
            const duration = shortVersion ? 0.2 : 0.4;
            const vol = shortVersion ? 0.3 : 0.45;
            const now = this.audioContext.currentTime;
            
            // Crackling noise
            const bufferSize = Math.floor(this.audioContext.sampleRate * duration);
            const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
            const output = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                // Add some random pops/crackle by occasionally spiking the signal
                const crackle = Math.random() < 0.02 ? (Math.random() * 2 - 1) * 0.8 : 0;
                output[i] = (Math.random() * 2 - 1) * 0.6 + crackle;
            }
            
            const noise = this.audioContext.createBufferSource();
            noise.buffer = buffer;
            
            const filter = this.audioContext.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 1200;
            
            const gainNode = this.audioContext.createGain();
            gainNode.gain.setValueAtTime(0, now);
            gainNode.gain.linearRampToValueAtTime(this.volume * vol, now + 0.05);
            gainNode.gain.linearRampToValueAtTime(this.volume * vol * 0.8, now + duration * 0.7);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + duration);
            
            noise.connect(filter);
            filter.connect(gainNode);
            gainNode.connect(this.audioContext.destination);
            noise.start(now);
        }
    };
    
    // Initialize sound manager
    SoundManager.init();
    
    // ============ BACKGROUND MUSIC SYSTEM (Howler.js) ============
    const BackgroundMusic = {
        howl: null,
        isPlaying: false,
        isFading: false,
        
        init() {
            this.howl = new Howl({
                src: ['local_assets/decentricity.github.io/flipsidemusic.mp3'],
                loop: true,
                volume: 0.5,
                preload: true
            });
        },
        
        play() {
            if (!this.howl) this.init();
            if (this.isPlaying) return;
            
            // Reset volume in case it was faded
            this.howl.volume(0.5);
            this.howl.play();
            this.isPlaying = true;
            this.isFading = false;
        },
        
        fadeOut(duration = 1000) {
            if (!this.howl || !this.isPlaying || this.isFading) return;
            
            this.isFading = true;
            this.howl.fade(this.howl.volume(), 0, duration);
            
            // Stop after fade completes
            setTimeout(() => {
                if (this.howl) {
                    this.howl.stop();
                    this.isPlaying = false;
                    this.isFading = false;
                }
            }, duration);
        },
        
        stop() {
            if (!this.howl) return;
            this.howl.stop();
            this.isPlaying = false;
            this.isFading = false;
        }
    };

    // ============ DIALOG MUSIC SYSTEM (Howler.js) - Drums track for dialogue ============
    const DialogMusic = {
        howl: null,
        isPlaying: false,
        isFading: false,
        
        init() {
            this.howl = new Howl({
                src: ['local_assets/decentricity.github.io/flipside_drums_small.mp3'],
                loop: true,
                volume: 0,
                preload: true
            });
        },
        
        fadeIn(duration = 1000) {
            if (!this.howl) this.init();
            
            // If already playing and not fading out, do nothing
            if (this.isPlaying && !this.isFading) return;
            
            // If it was fading out, cancel that and fade back in
            if (this.isFading) {
                this.isFading = false;
            }
            
            // Start playing if not already
            if (!this.isPlaying) {
                this.howl.volume(0);
                this.howl.play();
                this.isPlaying = true;
            }
            
            // Fade in to target volume
            this.howl.fade(this.howl.volume(), 0.5, duration);
        },
        
        fadeOut(duration = 1000) {
            if (!this.howl || !this.isPlaying || this.isFading) return;
            
            this.isFading = true;
            this.howl.fade(this.howl.volume(), 0, duration);
            
            // Stop after fade completes
            setTimeout(() => {
                if (this.howl && this.isFading) {
                    this.howl.stop();
                    this.isPlaying = false;
                    this.isFading = false;
                }
            }, duration);
        },
        
        stop() {
            if (!this.howl) return;
            this.howl.stop();
            this.isPlaying = false;
            this.isFading = false;
        }
    };

    // ============ SPLASH MUSIC SYSTEM (Howler.js) - Plays once on page load ============
    const SplashMusic = {
        howl: null,
        hasPlayed: false,
        
        init() {
            this.howl = new Howl({
                src: ['local_assets/decentricity.github.io/flipside_short.mp3'],
                loop: false,  // Play only once, do NOT loop
                volume: 0.5,
                preload: true
            });
        },
        
        play() {
            if (!this.howl) this.init();
            if (this.hasPlayed) return; // Only play once ever
            
            this.hasPlayed = true;
            this.howl.play();
        },
        
        stop() {
            if (!this.howl) return;
            this.howl.stop();
        }
    };
    
    // ============ ASSET PRELOADER ============
    // Preloads all remote assets during splash screen before game init
    const AssetPreloader = {
        assets: {
            images: [
                'local_assets/decentricity.github.io/flipside_oval_splash.webp',
                'local_assets/decentricity.github.io/grass.webp',
                'local_assets/decentricity.github.io/wall_neutral_books.webp',
                'local_assets/decentricity.github.io/roo.webp',
                'local_assets/decentricity.github.io/nai.webp',
                'local_assets/decentricity.github.io/overmap-small.jpg',
                'local_assets/decentricity.github.io/hedgeywizard_color.webp',
                'local_assets/decentricity.github.io/mousewizard-f.webp',
                'local_assets/decentricity.github.io/roguepig_color.webp',
                'local_assets/decentricity.github.io/rizardrogue.webp',
                'local_assets/decentricity.github.io/boarbarian_color.webp',
                'local_assets/decentricity.github.io/apetank-m.webp',
                'local_assets/decentricity.github.io/medicat-newest.webp'
            ],
            audio: [
                'local_assets/decentricity.github.io/flipsidemusic.mp3',
                'local_assets/decentricity.github.io/flipside_drums_small.mp3',
                'local_assets/decentricity.github.io/flipside_short.mp3'
            ],
            json: [
                'local_assets/decentricity.github.io/town-dialogue.json'
            ]
        },
        
        loadedCount: 0,
        totalCount: 0,
        
        getFilename(url) {
            return url.split('/').pop();
        },
        
        updateUI(filename, percent) {
            const textEl = document.getElementById('splash-loading-text');
            const barEl = document.getElementById('splash-loading-bar');
            if (textEl) textEl.textContent = `Loading ${filename}`;
            if (barEl) barEl.style.width = `${percent}%`;
        },
        
        loadImage(url) {
            return new Promise((resolve) => {
                const filename = this.getFilename(url);
                this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    this.loadedCount++;
                    this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                    resolve();
                };
                img.onerror = () => {
                    console.warn('Failed to preload image:', url);
                    this.loadedCount++;
                    this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                    resolve(); // Continue even on error
                };
                img.src = url;
            });
        },
        
        loadAudio(url) {
            return new Promise((resolve) => {
                const filename = this.getFilename(url);
                this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                
                const audio = new Audio();
                audio.preload = 'auto';
                
                let done = false;
                let timeoutId = null;
                
                const onReady = () => {
                    if (done) return;
                    done = true;
                    if (timeoutId) clearTimeout(timeoutId);
                    this.loadedCount++;
                    this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                    resolve();
                };
                
                audio.addEventListener('canplaythrough', onReady, { once: true });
                audio.addEventListener('error', () => {
                    console.warn('Failed to preload audio:', url);
                    onReady();
                }, { once: true });
                
                // Set a timeout fallback in case canplaythrough never fires
                timeoutId = setTimeout(onReady, 5000);
                
                audio.src = url;
                audio.load();
            });
        },
        
        loadJSON(url) {
            return new Promise((resolve) => {
                const filename = this.getFilename(url);
                this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                
                fetch(url)
                    .then(() => {
                        this.loadedCount++;
                        this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                        resolve();
                    })
                    .catch(() => {
                        console.warn('Failed to preload JSON:', url);
                        this.loadedCount++;
                        this.updateUI(filename, (this.loadedCount / this.totalCount) * 100);
                        resolve(); // Continue even on error
                    });
            });
        },
        
        async preloadAll() {
            this.loadedCount = 0;
            this.totalCount = this.assets.images.length + this.assets.audio.length + this.assets.json.length;
            
            this.updateUI('initializing...', 0);
            
            // Load all assets in parallel batches for better performance
            const imagePromises = this.assets.images.map(url => this.loadImage(url));
            const audioPromises = this.assets.audio.map(url => this.loadAudio(url));
            const jsonPromises = this.assets.json.map(url => this.loadJSON(url));
            
            await Promise.all([...imagePromises, ...audioPromises, ...jsonPromises]);
            
            // Update UI to show completion
            const textEl = document.getElementById('splash-loading-text');
            const barEl = document.getElementById('splash-loading-bar');
            if (textEl) textEl.textContent = 'Ready!';
            if (barEl) barEl.style.width = '100%';
            
            // Small delay to show 100% before hiding
            await new Promise(r => setTimeout(r, 200));
            
            // Hide loading UI
            const loadingContainer = document.getElementById('splash-loading-container');
            if (loadingContainer) loadingContainer.classList.add('hidden');
        }
    };
    
    // Preload assets, then initialize splash music and game
    // This replaces the immediate SplashMusic.init()/play() calls
    let preloadComplete = false;
    
    AssetPreloader.preloadAll().then(() => {
        preloadComplete = true;
        // Start splash music after preload completes
        SplashMusic.init();
        SplashMusic.play();
        // Initialize the game
        init();
    });

    // ============ LEVEL CONFIGURATIONS ============
    // Loaded from levels.json
    let LEVEL_CONFIGS = {};
    let levelsLoaded = false;

    // ============ LEVEL DESIGNS (PRESET PLACEMENTS) ============
    // Loaded from level_designs.json - optional preset cube/asset placements
    // If a level has no design entry, random generation is used as fallback
    let LEVEL_DESIGNS = {};
    let designsLoaded = false;

    // Current level (starts at 0 for intro)
    let currentLevel = 0;
    let maxLevel = 3;
    const launchQueryLevel = (() => {
        const raw = new URLSearchParams(window.location.search).get('level');
        if (raw === null) return null;
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 0) return null;
        return parsed;
    })();
    const launchCampaignParams = new URLSearchParams(window.location.search);
    const launchCampaignId = launchCampaignParams.get('campaign');
    const launchCampaignNodeId = launchCampaignParams.get('node');
    let directLevelLaunchConsumed = false;
    const isAndroidAppAssets = window.location.hostname === 'appassets.androidplatform.net';
    const FLATLAND_SWITCH_URL = isAndroidAppAssets
        ? 'https://appassets.androidplatform.net/assets/flatland/index.html'
        : new URL('../index.html', window.location.href).toString();
    const CUBEWALKER_CAMPAIGN_URL = isAndroidAppAssets
        ? 'https://appassets.androidplatform.net/assets/www/index.html'
        : new URL('./index.html', window.location.href).toString();
    let campaignRouteData = null;
    let activeCampaignDefinition = null;
    let activeCampaignNodeId = null;
    let activeCampaignNode = null;
    if (launchQueryLevel !== null) {
        currentLevel = launchQueryLevel;
    }
    
    // ============ LEVEL 0 INTRO DIALOG STATE ============
    let level0IntroActive = false;
    let level0DialogIndex = 0;
    let level0IntroTimeoutId = null;
    const LEVEL_0_FALLBACK_DIALOG = [
        "Hedgey Mama, where are you?",
        "I found your hat, Hedgey Mama.",
        "Oh no, I think she got flipped."
    ];

    // ============ CONSTANTS ============
    // These will be set after level loads
    let CUBE_SIZE = 3;
    let HALF_SIZE = CUBE_SIZE / 2;
    // Tile coordinate system:
    // For any cube size N, we have N tiles per face axis
    // Tiles are indexed from 0 to N-1 internally, but we use centered coordinates
    // For N=3: coords are -1, 0, 1 (centered at 0)
    // For N=4: coords are -1, 0, 1, 2 (centered at 0.5)
    // For N=5: coords are -2, -1, 0, 1, 2 (centered at 0)
    // 
    // Key insight: tile center positions in world space are at:
    //   pos = (coord + 0.5) - HALF_SIZE  (for a unit-sized tile)
    // This simplifies to: pos = coord - (CUBE_SIZE - 1) / 2
    let MIN_TILE_COORD = 0;
    let MAX_TILE_COORD = 0;
    const PLAYER_SPEED = 3.0;
    const CAMERA_DISTANCE = 8;
    const CAMERA_HEIGHT_OFFSET = 3;
    const CAMERA_SMOOTHING = 0.03;
    const CAMERA_LOOK_SMOOTHING = 0.06;
    const DEFAULT_CAMERA_FOV = 60;
    const BOB_SPEED = 12;
    const BOB_AMOUNT = 0.08;
    const HOP_HEIGHT = 0.4;
    const HOP_DURATION = 0.25;

    // ============ MERCHANT NPC ============
    let merchant = null;
    let merchantMesh = null;
    let naiMerchant = null;
    let naiMerchantMesh = null;
    let merchantMovesRemaining = 0;
    let naiMovesRemaining = 0;
    const MERCHANT_MOVES_PER_TURN = 1;
    let merchantDialogOpen = false;
    let playerCoins = 0;
    let playerBooks = 0;
    
    // Player book inventory system - stores book types (fire/bomb) for selection
    const playerBookInventory = []; // array of bookType strings ('fire','bomb')
    let selectedBookType = null; // currently selected book type for next attack
    let defeatRestartPending = false;
    
    // Merchant trigger delay system - only trigger if unit stays on merchant tile for a bit
    const MERCHANT_TRIGGER_DELAY = 0.5; // seconds
    let pendingMerchantTrigger = null; // { entityKey, merchantType, timer }

    // ============ UNIT MODULE IMPORTS ============
    // Unit classes, mesh types, and helper functions are loaded from units.js
    const UnitClasses = window.UnitModule.UnitClasses;
    const UnitMeshTypes = window.UnitModule.UnitMeshTypes;
    const createUnitState = window.UnitModule.createUnitState;
    const getUnitTeamColor = window.UnitModule.getUnitTeamColor;
    const getUnitGlowColor = window.UnitModule.getUnitGlowColor;
    const isOnBlueTeam = window.UnitModule.isOnBlueTeam;
    const isOnRedTeam = window.UnitModule.isOnRedTeam;

    // ============ FACE DEFINITIONS ============
    const FACES = {
        '+X': { normal: new THREE.Vector3(1, 0, 0), uAxis: new THREE.Vector3(0, 0, -1), vAxis: new THREE.Vector3(0, 1, 0) },
        '-X': { normal: new THREE.Vector3(-1, 0, 0), uAxis: new THREE.Vector3(0, 0, 1), vAxis: new THREE.Vector3(0, 1, 0) },
        '+Y': { normal: new THREE.Vector3(0, 1, 0), uAxis: new THREE.Vector3(1, 0, 0), vAxis: new THREE.Vector3(0, 0, -1) },
        '-Y': { normal: new THREE.Vector3(0, -1, 0), uAxis: new THREE.Vector3(1, 0, 0), vAxis: new THREE.Vector3(0, 0, 1) },
        '+Z': { normal: new THREE.Vector3(0, 0, 1), uAxis: new THREE.Vector3(1, 0, 0), vAxis: new THREE.Vector3(0, 1, 0) },
        '-Z': { normal: new THREE.Vector3(0, 0, -1), uAxis: new THREE.Vector3(-1, 0, 0), vAxis: new THREE.Vector3(0, 1, 0) }
    };

    let EDGE_MAP = {};
    
    function updateEdgeMap() {
        // Edge transitions map to valid tile coordinates on the destination face
        EDGE_MAP = {
            '+Z': {
                '+u': { face: '+X', remap: (u, v) => ({ u: MIN_TILE_COORD, v: v }) },
                '-u': { face: '-X', remap: (u, v) => ({ u: MAX_TILE_COORD, v: v }) },
                '+v': { face: '+Y', remap: (u, v) => ({ u: u, v: MIN_TILE_COORD }) },
                '-v': { face: '-Y', remap: (u, v) => ({ u: u, v: MAX_TILE_COORD }) }
            },
            '-Z': {
                '+u': { face: '-X', remap: (u, v) => ({ u: MIN_TILE_COORD, v: v }) },
                '-u': { face: '+X', remap: (u, v) => ({ u: MAX_TILE_COORD, v: v }) },
                '+v': { face: '+Y', remap: (u, v) => ({ u: -u, v: MAX_TILE_COORD }) },
                '-v': { face: '-Y', remap: (u, v) => ({ u: -u, v: MIN_TILE_COORD }) }
            },
            '+X': {
                '+u': { face: '-Z', remap: (u, v) => ({ u: MIN_TILE_COORD, v: v }) },
                '-u': { face: '+Z', remap: (u, v) => ({ u: MAX_TILE_COORD, v: v }) },
                '+v': { face: '+Y', remap: (u, v) => ({ u: MAX_TILE_COORD, v: u }) },
                '-v': { face: '-Y', remap: (u, v) => ({ u: MAX_TILE_COORD, v: -u }) }
            },
            '-X': {
                '+u': { face: '+Z', remap: (u, v) => ({ u: MIN_TILE_COORD, v: v }) },
                '-u': { face: '-Z', remap: (u, v) => ({ u: MAX_TILE_COORD, v: v }) },
                '+v': { face: '+Y', remap: (u, v) => ({ u: MIN_TILE_COORD, v: -u }) },
                '-v': { face: '-Y', remap: (u, v) => ({ u: MIN_TILE_COORD, v: u }) }
            },
            '+Y': {
                '+u': { face: '+X', remap: (u, v) => ({ u: v, v: MAX_TILE_COORD }) },
                '-u': { face: '-X', remap: (u, v) => ({ u: -v, v: MAX_TILE_COORD }) },
                '+v': { face: '-Z', remap: (u, v) => ({ u: -u, v: MAX_TILE_COORD }) },
                '-v': { face: '+Z', remap: (u, v) => ({ u: u, v: MAX_TILE_COORD }) }
            },
            '-Y': {
                '+u': { face: '+X', remap: (u, v) => ({ u: -v, v: MIN_TILE_COORD }) },
                '-u': { face: '-X', remap: (u, v) => ({ u: v, v: MIN_TILE_COORD }) },
                '+v': { face: '+Z', remap: (u, v) => ({ u: u, v: MIN_TILE_COORD }) },
                '-v': { face: '-Z', remap: (u, v) => ({ u: -u, v: MIN_TILE_COORD }) }
            }
        };
    }
    
    // Helper function to update all size-related constants
    function updateSizeConstants(cubeSize) {
        CUBE_SIZE = cubeSize;
        HALF_SIZE = CUBE_SIZE / 2;
        // Tile coordinates: for N tiles, use 0 to N-1, centered around (N-1)/2
        // This means: MIN = 0, MAX = N-1, and we offset in getWorldPosition
        // 
        // Alternative approach for cleaner math:
        // Use symmetric coordinates: -floor((N-1)/2) to ceil((N-1)/2)
        // N=3: -1 to 1 (3 tiles)
        // N=4: -1 to 2 (4 tiles) -- asymmetric but works
        // N=5: -2 to 2 (5 tiles)
        // N=6: -2 to 3 (6 tiles)
        // N=7: -3 to 3 (7 tiles)
        MIN_TILE_COORD = -Math.floor((CUBE_SIZE - 1) / 2);
        MAX_TILE_COORD = Math.ceil((CUBE_SIZE - 1) / 2);
        
        updateEdgeMap();
    }
    
    // Initialize with default size
    updateSizeConstants(3);

    // ============ UNIT INSTANCES (Generated from Level Config) ============
    // Helper functions imported from units.js
    const getMeshType = window.UnitModule.getMeshType;
    const getUnitClass = window.UnitModule.getUnitClass;
    const generateUnitKey = window.UnitModule.generateUnitKey;

    // Create units from level config
    // Merchant state factory
    function createMerchantState(startFace, startU, startV) {
        return {
            face: startFace,
            u: startU,
            v: startV,
            facingAngle: 0,
            isMoving: false,
            bobTime: 0,
            isHopping: false,
            hopProgress: 0,
            hopStartU: startU,
            hopStartV: startV,
            hopStartFace: startFace,
            hopEndU: startU,
            hopEndV: startV,
            hopEndFace: startFace,
            waitTimer: 0.5
        };
    }

    function createUnitsFromConfig(levelNum) {
        const config = LEVEL_CONFIGS[levelNum];
        const units = [];
        let unitCounts = {};

        // Create blue team units
        config.blueTeam.forEach((unitConfig) => {
            const meshType = getMeshType(unitConfig.meshType);
            const unitClass = getUnitClass(unitConfig.unitClass);
            
            const baseKey = generateUnitKey(meshType, 0);
            unitCounts[baseKey] = (unitCounts[baseKey] || 0);
            const key = unitCounts[baseKey] > 0 ? baseKey + '_' + unitCounts[baseKey] : baseKey;
            unitCounts[baseKey]++;

            const entity = createUnitState(unitClass, meshType, unitConfig.face, unitConfig.u, unitConfig.v, {
                maxHP: unitConfig.maxHP,
                currentHP: unitConfig.maxHP,
                attackPower: unitConfig.attackPower,
                isBlueTeam: true,
                waitTimer: 2.0
            });
            units.push({ entity, key });
        });

        // Create red team units
        config.redTeam.forEach((unitConfig) => {
            const meshType = getMeshType(unitConfig.meshType);
            const unitClass = getUnitClass(unitConfig.unitClass);
            
            const baseKey = generateUnitKey(meshType, 0);
            unitCounts[baseKey] = (unitCounts[baseKey] || 0);
            const key = unitCounts[baseKey] > 0 ? baseKey + '_' + unitCounts[baseKey] : baseKey;
            unitCounts[baseKey]++;

            const entity = createUnitState(unitClass, meshType, unitConfig.face, unitConfig.u, unitConfig.v, {
                maxHP: unitConfig.maxHP,
                currentHP: unitConfig.maxHP,
                attackPower: unitConfig.attackPower,
                isBlueTeam: false,
                waitTimer: 1.8 + Math.random() * 0.4
            });
            units.push({ entity, key });
        });

        return units;
    }

    // All units array for iteration - generated from level config
    let allUnits = [];

    // Get movement limit for a unit class (constant across all levels)
    function getMovementLimitForClass(unitClass) {
        if (unitClass === UnitClasses.WIZARD) return 7;
        if (unitClass === UnitClasses.ROGUE) return 9;
        if (unitClass === UnitClasses.TANK) return 12;
        if (unitClass === UnitClasses.HEALER) return 12;  // Same as boarbarian
        return 7;
    }

    // Initialize movement limits dynamically based on units
    function initializeMovementLimits() {
        const limits = {};
        allUnits.forEach(({ entity, key }) => {
            limits[key] = getMovementLimitForClass(entity.unitClass);
        });
        return limits;
    }

    // ============ NAVIGATION STATE (for currently controlled unit) ============
    // CONTROLLED-UNIT ONLY (System A).
    // Do not use for AI or multi-select - those use per-entity fields (System B).
    const navigation = {
        isNavigating: false,
        path: [],
        currentPathIndex: 0,
        speed: 2.5,
        isHopping: false,
        hopProgress: 0,
        hopStartU: 0,
        hopStartV: 0,
        hopStartFace: '+Z',
        hopEndU: 0,
        hopEndV: 0,
        hopEndFace: '+Z',
        isCrossingEdge: false
    };

    // ============ INPUT STATE ============
    const input = { forward: 0, right: 0 };

    // ============ DEBUG FLAGS ============
    // Set DEBUG_NAV = true to see navigation state in console each frame
    const DEBUG_NAV = false;

    // ============ CAMERA WATCHDOG STATE ============
    // Detects and auto-recovers from broken camera states after player movement
    const cameraWatchdog = {
        lastPlayerMoveCompleteTime: 0,
        debounceMs: 500,  // Minimum time between watchdog triggers
        pendingCheck: false,
        checkDelayMs: 100  // Small delay after move completes to let camera settle
    };

    // ============ NAVIGATION HELPERS ============
    // These helpers provide named anchors for future LLM edits.
    // Use these for readability - they do NOT change logic.
    
    /**
     * Returns true if the entity is the currently controlled unit.
     * Use this to determine which navigation system applies (A vs B).
     */
    function isControlledEntity(entity) {
        const controlled = getControlledEntity();
        return entity === controlled;
    }
    
    /**
     * Returns true if the entity has an active per-entity navigation path (System B).
     * This is used for AI units and multi-select blue units.
     */
    function hasEntityPath(entity) {
        return !!(entity && entity.isNavigating && Array.isArray(entity.navigationPath) && entity.navigationPath.length > 1);
    }

    // ============ GAME MODE SELECTION STATE ============
    let gameModeSelected = false;
    
    // ============ MULTIPLAYER JOIN VIA URL (early detection) ============
    // Computed once at load time to gate startup behavior
    const _mpUrlParams = new URLSearchParams(window.location.search);
    const joinViaMultiplayer = !!_mpUrlParams.get('mp');
    const mpJoinSide = _mpUrlParams.get('side');
    
    // ============ AI DIFFICULTY ============
    // 0 = very random (easy), 1 = no random mistakes (hardest)
    const AI_DIFFICULTY = 1.0;
    
    // Helper: returns true if AI should skip a random/mistake behavior
    // At AI_DIFFICULTY=1, always returns false (never do random mistakes)
    // At AI_DIFFICULTY=0, probability p is fully applied
    function aiShouldSkipRandom(p) {
        return Math.random() < p * (1 - AI_DIFFICULTY);
    }
    
    // ============ TURN-BASED MODE STATE ============
    let turnBasedMode = true;
    let isPlayerTurn = true;
    let playerActionTaken = false;
    let playerMovedThisTurn = false;
    let cpuActionInProgress = false;
    let turnCounter = 0;
    let halfTurnCounter = 0;
    const FLIPSIDE_SINGLEPLAYER_SAVE_KEY = 'flipside_singleplayer_save_v1';
    
    // ============ MULTIPLAYER STATE (GunDB) ============
    let multiplayerEnabled = false;
    let mpGameId = null;
    let mpSide = null; // 'blue' or 'red'
    let gun = null;
    let stateRef = null;
    let mpSeq = 0;
    let lastAppliedSeq = -1;
    let applyingRemoteSnapshot = false;
    let mpReplayKeys = new Set(); // Track remote units currently replaying movement
    let deferInitialLevelSetup = false;
    let mpWaitingForInitialSnapshot = false;
    let mpConnected = false;
    let mpLastAppliedSeq = -1; // Alias for debug display
    let mpJoinRetryInterval = null;
    let mpJoinRetryCount = 0;
    const MP_JOIN_RETRY_MAX = 20;
    const MP_JOIN_RETRY_MS = 750;
    
    // ============ MULTIPLAYER DEBUG OVERLAY (moved to dom.js) ============
    // Wrapper functions that update DOM module state and delegate to DOM functions
    function updateMpDebugState() {
        window.DOM.setMpState({
            multiplayerEnabled: multiplayerEnabled,
            GUN_PEERS: GUN_PEERS,
            mpGameId: mpGameId,
            mpSide: mpSide,
            mpConnected: mpConnected,
            mpWaitingForInitialSnapshot: mpWaitingForInitialSnapshot,
            mpLastAppliedSeq: mpLastAppliedSeq
        });
    }
    
    function setupMpDebugOverlay() {
        updateMpDebugState();
        window.DOM.setupMpDebugOverlay();
    }
    
    function updateMpDebugOverlay() {
        updateMpDebugState();
        window.DOM.updateMpDebugOverlay();
    }
    
    function hideMpDebugOverlay() {
        window.DOM.hideMpDebugOverlay();
    }
    
    function showMpDebugOverlay() {
        window.DOM.showMpDebugOverlay();
    }
    
    const GUN_PEERS = [
        "https://gun-manhattan.herokuapp.com/gun",
        "https://try.axe.eco/gun",
        "https://test.era.eco/gun"
    ];
    
    // Expose GunDB peers for overlay (single source of truth)
    window.MP_GUN_PEERS = GUN_PEERS;
    
    // Multiplayer helper: check if it's local player's turn
    // In singleplayer: returns isPlayerTurn (true on blue's turn, false on CPU turn)
    // In multiplayer: returns true when it's the local player's (mpSide's) turn
    function isLocalTurn() {
        if (!multiplayerEnabled) return isPlayerTurn;
        return (isPlayerTurn && mpSide === 'blue') || (!isPlayerTurn && mpSide === 'red');
    }
    
    // ============ MULTIPLAYER HELPERS ============
    // Get the local player's side (blue/red) - used for unit filtering and control
    function getLocalSide() {
        if (!multiplayerEnabled) return 'blue';
        return mpSide || 'blue';
    }
    
    // Check if a unit is on the local player's team
    function isLocalTeam(entity) {
        const localSide = getLocalSide();
        if (localSide === 'blue') return isOnBlueTeam(entity);
        return isOnRedTeam(entity);
    }
    
    // Helper to check if an entity is the controlled character for the local player
    // In multiplayer, the controlled character belongs to the local side (blue on P1, red on P2)
    // In singleplayer, the controlled character is always blue
    function isControlledByLocalPlayer(entityKey, entity) {
        if (entityKey !== controlledCharacter) return false;
        return multiplayerEnabled ? isLocalTeam(entity) : isOnBlueTeam(entity);
    }
    
    // Get characters for the local player's team
    function getLocalTeamCharacters() {
        const localSide = getLocalSide();
        if (localSide === 'blue') return getBlueTeamCharacters();
        return getRedTeamCharacters();
    }
    
    // Check if the local player can act right now (their turn and not applying remote state)
    function canLocalActNow() {
        if (!turnBasedMode) return true;
        if (multiplayerEnabled) {
            if (!isLocalTurn()) return false;
            if (applyingRemoteSnapshot) return false;
            return true;
        }
        // Singleplayer: can only act during player turn
        return isPlayerTurn;
    }
    
    // ============ LEVEL COMPLETE DIALOG STATE ============
    let levelCompletePhase = null; // null, 'gathering', 'dialog', 'waiting'
    let levelCompleteForLevel = null; // Tracks which currentLevel the sequence is for
    let dialogState = {
        currentNode: 'start',
        currentLineIndex: 0,
        dialogData: null,
        dialogBalloons: [],
        isShowingOptions: false
    };
    
    // Single authoritative reset function for level-complete dialog state
    function resetLevelCompleteDialogState() {
        // Clear all dialog balloons from DOM
        dialogState.dialogBalloons.forEach(({ element }) => {
            if (element && element.parentNode) {
                element.parentNode.removeChild(element);
            }
        });
        
        // Hide skip button when level state is reset
        hideSkipDialogButton();
        
        // Reset levelCompletePhase and level marker
        levelCompletePhase = null;
        levelCompleteForLevel = null;
        level0IntroActive = false;
        level0DialogIndex = 0;
        clearScheduledLevel0IntroDialog();
        
        // Reset all dialogState fields to clean defaults
        dialogState.currentNode = 'start';
        dialogState.currentLineIndex = 0;
        dialogState.dialogData = null;
        dialogState.dialogBalloons = [];
        dialogState.isShowingOptions = false;
    }
    
    // ============ DIALOG DATA LOADING ============
    let townDialogueData = null;
    let dialogueLoaded = false;
    
    async function loadTownDialogue() {
        try {
            const response = await fetch('local_assets/decentricity.github.io/town-dialogue.json');
            townDialogueData = await response.json();
            dialogueLoaded = true;
            console.log('Town dialogue loaded successfully');
            return true;
        } catch (error) {
            console.error('Failed to load town dialogue:', error);
            // Fallback minimal dialog
            townDialogueData = {
                levels: {
                    "1": {
                        nodes: {
                            start: {
                                lines: [
                                    { speaker: "wizard", text: "Level complete! Let's continue our adventure." }
                                ],
                                options: []
                            }
                        }
                    }
                }
            };
            dialogueLoaded = true;
            return true;
        }
    }
    
    let MOVEMENT_LIMITS = {};
    
    function initializeStepTracking() {
        const steps = {};
        const actions = {};
        allUnits.forEach(({ key }) => {
            steps[key] = 0;
            actions[key] = false;
        });
        return { steps, actions };
    }
    
    let stepsTakenThisTurn = {};
    let actionTakenThisTurn = {};
    
    // ============ CHARACTER CONTROL STATE ============
    let controlledCharacter = 'hedgeyWizard';
    
    // ============ MULTI-SELECT STATE ============
    let multiSelectMode = false;
    let selectedUnits = new Set(); // Keys of selected blue team units
    let multiDestinationMarkers = []; // Pink markers for multi-unit destinations
    
    // ============ MULTI-ORDER DISPATCHER STATE ============
    // Persistent per-unit orders for multi-select movement.
    // Map<unitKey, { face, u, v, allowCubes, preferCubeTop, issuedAt, lastHopAttempt }>
    // Orders persist until unit arrives at destination or is manually cleared.
    const multiOrders = new Map();
    
    // ============ MULTI-SELECT MOVEMENT LOCK ============
    // Helper to check if a unit's MOVEMENT is controlled by player (multi-select).
    // This does NOT block:
    //   - attack targeting
    //   - attack animations
    //   - attack cooldowns / timers
    //   - threat detection
    // Only random wander / idle movement is blocked.
    function isMovementLockedByPlayer(unitKey, entity) {
        // Only applies in non-turn-based mode
        if (turnBasedMode) return false;
        // Only applies to blue team (player) units
        if (!entity || !isOnBlueTeam(entity)) return false;
        
        // Lock if unit has a pending multi-order
        if (multiOrders.has(unitKey)) return true;
        
        // Lock if unit is part of current multi-selection and mode is active
        if (multiSelectMode && selectedUnits.has(unitKey)) return true;
        
        return false;
    }
    
    // ============ MOVEMENT RANGE OVERLAY STATE ============
    let moveRangeOverlays = [];
    let moveOverlayGroup = null;
    let currentReachableSet = null;
    let reachableCameFrom = null;
    
    function getBlueTeamCharacters() {
        return allUnits.filter(({ entity }) => isOnBlueTeam(entity)).map(({ key }) => key);
    }
    
    function getRedTeamCharacters() {
        return allUnits.filter(({ entity }) => isOnRedTeam(entity)).map(({ key }) => key);
    }
    
    function switchToNextCharacter() {
        // In multiplayer, switch among local team characters
        const localTeam = getLocalTeamCharacters();
        if (localTeam.length <= 1) return;
        
        const currentIndex = localTeam.indexOf(controlledCharacter);
        const nextIndex = (currentIndex + 1) % localTeam.length;
        const nextCharacter = localTeam[nextIndex];
        
        cancelCurrentNavigation();
        controlledCharacter = nextCharacter;
        initializeCameraForCharacter();
        createSwitchEffect();
        updateSwitchButtonState();
        updateUnitFooterSelection();
        // Show movement range for newly selected unit
        showMoveRangeForControlled();
        
        // Play switch sound
        SoundManager.playSwitchCharacter();
    }
    
    function initializeCameraForCharacter() {
        const entity = getControlledEntity();
        const targetMesh = getUnitMesh(controlledCharacter);
        if (!entity || !targetMesh || !camera) return;
        
        const characterWorldPos = new THREE.Vector3();
        targetMesh.getWorldPosition(characterWorldPos);
        
        const faceData = FACES[entity.face];
        const worldUp = faceData.normal.clone().applyQuaternion(cubeGroup.quaternion).normalize();
        const worldBack = faceData.vAxis.clone().negate().applyQuaternion(cubeGroup.quaternion).normalize();
        
        // Use 45-degree angle for character switching (no intro animation needed)
        const idealCameraPos = characterWorldPos.clone()
            .add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE * 0.707))
            .add(worldBack.clone().multiplyScalar(CAMERA_DISTANCE * 0.707));
        
        smoothCameraTarget.copy(idealCameraPos).add(cameraPanOffset);
        smoothLookTarget.copy(characterWorldPos).add(cameraPanOffset);
        camera.position.copy(smoothCameraTarget);
        camera.lookAt(smoothLookTarget);
        cameraInitialized = true;
        
        // Disable intro animation when switching characters
        cameraIntroActive = false;
    }

    function resetCameraPanOffset() {
        cameraPanOffset.set(0, 0, 0);
    }

    function getTouchCenter(touches) {
        return {
            x: (touches[0].clientX + touches[1].clientX) * 0.5,
            y: (touches[0].clientY + touches[1].clientY) * 0.5
        };
    }

    function panCameraByScreenDelta(deltaX, deltaY) {
        if (!camera || !renderer) return;

        const lookDistance = Math.max(camera.position.distanceTo(smoothLookTarget), 0.001);
        const visibleHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * lookDistance;
        const visibleWidth = visibleHeight * camera.aspect;
        const unitsPerPixelX = visibleWidth / Math.max(renderer.domElement.clientWidth, 1);
        const unitsPerPixelY = visibleHeight / Math.max(renderer.domElement.clientHeight, 1);

        camera.matrixWorld.extractBasis(_cameraPanRight, _cameraPanUp, _cameraPanForward);

        _cameraPanDelta.copy(_cameraPanRight).multiplyScalar(-deltaX * unitsPerPixelX);
        _cameraPanDelta.addScaledVector(_cameraPanUp, deltaY * unitsPerPixelY);
        cameraPanOffset.add(_cameraPanDelta);

        // Apply immediately so two-finger pan is visible even while the follow camera is idle.
        smoothCameraTarget.add(_cameraPanDelta);
        smoothLookTarget.add(_cameraPanDelta);
        camera.position.add(_cameraPanDelta);
        camera.lookAt(smoothLookTarget);
    }
    
    function cancelCurrentNavigation() {
        navigation.isNavigating = false;
        navigation.isHopping = false;
        navigation.path = [];
        destinationMarker.visible = false;
        
        allUnits.forEach(u => {
            u.entity.isNavigating = false;
            u.entity.isHopping = false;
        });
        
        // Clear movement range overlays when navigation is cancelled
        clearMoveRangeOverlays();
        
        // Clear multi-destination markers
        clearMultiDestinationMarkers();
    }
    
    function createSwitchEffect() {
        const entity = getControlledEntity();
        const faceData = FACES[entity.face];
        const pos = getWorldPosition(entity.face, entity.u, entity.v);
        pos.add(faceData.normal.clone().multiplyScalar(0.6));
        
        const ringGeom = new THREE.RingGeometry(0.3, 0.5, 24);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x3399ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeom, ringMat);
        ring.position.copy(pos);
        ring.lookAt(pos.clone().add(faceData.normal));
        cubeGroup.add(ring);
        
        const startTime = Date.now();
        const duration = 400;
        
        function animateSwitch() {
            const elapsed = Date.now() - startTime;
            const t = elapsed / duration;
            if (t >= 1) { cubeGroup.remove(ring); return; }
            ring.scale.set(1 + t * 2, 1 + t * 2, 1);
            ring.material.opacity = 0.9 * (1 - t);
            requestAnimationFrame(animateSwitch);
        }
        animateSwitch();
    }
    
    // Selection aura for controlled character
    let selectionAura = null;
    
    // Selection aura functions now use UIModule
    function updateSelectionAura() {
        const ctx = getUIContext();
        ctx.selectionAura = selectionAura;
        window.UIModule.updateSelectionAura(ctx);
        selectionAura = ctx.selectionAura;
    }
    
    function getControlledEntity() {
        const found = allUnits.find(u => u.key === controlledCharacter);
        return found ? found.entity : null;
    }
    
    function getUnitByKey(key) {
        const found = allUnits.find(u => u.key === key);
        return found ? found.entity : null;
    }
    
    const unitMeshes = {};
    const bookIndicatorMeshes = {};
    
    function createBookIndicatorMesh(bookType) {
        const indicator = createBookMesh(bookType);
        indicator.scale.set(0.45, 0.45, 0.45);
        return indicator;
    }
    
    function getUnitMesh(key) {
        return unitMeshes[key] || unitMeshes.hedgeyWizard;
    }
    
    function getUnitKey(entity) {
        const found = allUnits.find(u => u.entity === entity);
        return found ? found.key : 'hedgeyWizard';
    }
    
    function updateSwitchButtonState() {
        // Center button is always enabled - no need to disable it
        const btn = document.getElementById('switch-character-btn');
        if (!btn) return;
        btn.classList.remove('disabled');
    }

    // ============ CUBE ROTATION STATE ============
    const cubeRotation = {
        isDragging: false,
        previousX: 0,
        previousY: 0,
        quaternion: new THREE.Quaternion()
    };
    
    // ============ PINCH-ZOOM STATE ============
    const pinchZoom = {
        active: false,
        initialDistance: 0,
        previousDistance: 0,
        initialCenterX: 0,
        initialCenterY: 0,
        previousCenterX: 0,
        previousCenterY: 0,
        initialFOV: 60,
        minFOV: 30,  // Prevent over-zoom (clipping into cube)
        maxFOV: 90   // Prevent under-zoom (losing the cube)
    };

    // Persistent world-space translation applied on top of the normal follow camera.
    // This lets touch panning coexist with the existing camera hooks instead of replacing them.
    const cameraPanOffset = new THREE.Vector3();
    const _cameraPanRight = new THREE.Vector3();
    const _cameraPanUp = new THREE.Vector3();
    const _cameraPanForward = new THREE.Vector3();
    const _cameraPanDelta = new THREE.Vector3();
    
    // ============ CAMERA INPUT ARBITER ============
    // Automatically determines intent: UI, unit action, or camera gesture
    // No manual toggle - purely automatic based on interaction patterns
    const inputArbiter = {
        // Thresholds for tap vs drag detection
        TAP_MOVE_THRESHOLD: 10,   // pixels - movement beyond this = drag
        TAP_TIME_THRESHOLD: 300,  // ms - held longer = potential drag
        
        // Current interaction state
        pointerDown: false,
        pointerStartX: 0,
        pointerStartY: 0,
        pointerStartTime: 0,
        isDragConfirmed: false,   // True once movement exceeds threshold
        
        // Intent result (computed)
        currentIntent: 'none',    // 'none', 'ui', 'unit', 'camera'
        
        // Check if camera gestures should be locked out
        isCameraLocked: function() {
            // Lock 0: Controlled unit navigation is active
            // Prevent accidental pinch/rotate input while the player character auto-moves.
            if (navigation.isNavigating || navigation.isHopping) return true;
            
            // Lock 1: Any unit is actively animating (hopping)
            const anyUnitHopping = allUnits.some(({ entity, key }) => {
                const isControlled = isControlledByLocalPlayer(key, entity);
                if (isControlled) {
                    return navigation.isHopping;
                }
                return entity.isHopping;
            });
            if (anyUnitHopping) return true;
            
            // NOTE: Dialog states (merchant dialog, level complete dialog, level 0 intro)
            // no longer lock camera rotation. This allows players to rotate the view
            // during dialogue sequences. Clicks/taps are still blocked by
            // tryAdvanceDialogOnClick() intercepting them before handleTileClick().
            
            // Lock 2: Applying remote snapshot in multiplayer (turn transition)
            if (applyingRemoteSnapshot) return true;
            
            // Lock 3: Merchant hopping animation
            if ((merchant && merchant.isHopping) || (naiMerchant && naiMerchant.isHopping)) return true;
            
            return false;
        },
        
        // Get debug string for overlay
        getDebugString: function() {
            return `Intent: ${this.currentIntent} | CamLock: ${this.isCameraLocked()}`;
        }
    };

    // ============ THREE.JS SETUP ============
    let scene, camera, renderer, cubeGroup;
    let debugVisible = false;
    let clock = new THREE.Clock();
    let raycaster = new THREE.Raycaster();
    let faceMeshes = [];
    let destinationMarker = null;
    let buildingCubes = [];
    let projectiles = [];
    let wizardCubes = [];
    let buildingCubeSideTexture = null;
    let items = [];
    
    const tileMarkers = {};
    const healthBars = {};
    const moveCounters = {};
    const routeMarkers = []; // Pool of route preview markers
    
    // UI Context object for UIModule functions
    function getUIContext() {
        return {
            cubeGroup,
            FACES,
            camera,
            getWorldPosition,
            hasBuildingCube,
            getUnitTeamColor,
            getUnitGlowColor,
            allUnits,
            controlledCharacter,
            navigation,
            tileMarkers,
            healthBars,
            moveCounters,
            routeMarkers,
            MIN_TILE_COORD,
            MAX_TILE_COORD,
            HOP_HEIGHT,
            turnBasedMode,
            stepsTakenThisTurn,
            actionTakenThisTurn,
            MOVEMENT_LIMITS,
            isOnBlueTeam,
            isLocalTeam,
            getControlledEntity,
            getMovementLimitForClass,
            gatherDialogHealthBarsHidden,
            gatherDialogMoveCountersHidden,
            findPathAvoidingCubes,
            isControlledByLocalPlayer,
            destinationMarker,
            multiDestinationMarkers,
            moveOverlayGroup,
            moveRangeOverlays,
            currentReachableSet,
            reachableCameFrom,
            selectionAura
        };
    }
    
    let smoothCameraTarget = new THREE.Vector3();
    let smoothLookTarget = new THREE.Vector3();
    let cameraInitialized = false;
    
    // Camera intro animation state
    let cameraIntroActive = false;
    let cameraIntroStartTime = 0;
    const CAMERA_INTRO_DELAY = 0.5; // seconds before starting transition
    const CAMERA_INTRO_DURATION = 1.0; // seconds for the transition

    // ============ LEVEL LOADING ============
    async function loadLevelConfigs() {
        try {
            const response = await fetch('levels.json');
            LEVEL_CONFIGS = await response.json();
            // Use the highest numeric level key (not count) to avoid off-by-one on sparse or 0-indexed levels.
            const numericLevelKeys = Object.keys(LEVEL_CONFIGS)
                .map(k => Number(k))
                .filter(Number.isFinite);
            maxLevel = numericLevelKeys.length ? Math.max(...numericLevelKeys) : 1;
            if (launchQueryLevel !== null) {
                currentLevel = Math.min(Math.max(launchQueryLevel, 0), maxLevel);
            }
            levelsLoaded = true;
            return true;
        } catch (error) {
            console.error('Failed to load levels.json:', error);
            LEVEL_CONFIGS = {
                "1": {
                    cubeSize: 3,
                    blueTeam: [{ meshType: "HEDGEY_WIZARD", unitClass: "WIZARD", face: "+Z", u: 0, v: 0, maxHP: 60, attackPower: 30 }],
                    redTeam: [{ meshType: "ROGUE_PIG", unitClass: "ROGUE", face: "-Z", u: 0, v: 0, maxHP: 90, attackPower: 20 }],
                    items: { coins: 2, books: 1, potions: 0 }
                }
            };
            maxLevel = 1;
            levelsLoaded = true;
            return true;
        }
    }

    async function loadCampaignRouting() {
        if (!launchCampaignId || !launchCampaignNodeId) return false;
        try {
            const response = await fetch('../campaign_routes.json');
            campaignRouteData = await response.json();
            const campaign = campaignRouteData?.campaigns?.[launchCampaignId];
            const node = campaign?.nodes?.[launchCampaignNodeId];
            if (!campaign || !node || node.engine !== 'cubewalker') return false;
            activeCampaignDefinition = campaign;
            activeCampaignNodeId = launchCampaignNodeId;
            activeCampaignNode = node;
            if (Number.isInteger(node.level)) {
                currentLevel = Math.min(Math.max(0, node.level), maxLevel);
            }
            return true;
        } catch (error) {
            console.warn('Failed to load campaign routing:', error);
            return false;
        }
    }

    function getActiveCampaignNextNode() {
        if (!activeCampaignDefinition || !activeCampaignNode || !activeCampaignNode.next) return null;
        return activeCampaignDefinition.nodes?.[activeCampaignNode.next] || null;
    }

    function buildCampaignNodeUrl(nodeId, node) {
        const baseUrl = node.engine === 'flatland' ? FLATLAND_SWITCH_URL : CUBEWALKER_CAMPAIGN_URL;
        const url = new URL(baseUrl);
        if (Number.isInteger(node.level)) {
            url.searchParams.set('level', String(node.level));
        }
        url.searchParams.set('campaign', launchCampaignId);
        url.searchParams.set('node', nodeId);
        return url.toString();
    }

    function maybeAdvanceCampaignLevel() {
        if (!activeCampaignDefinition || !activeCampaignNode) return false;
        if (activeCampaignNode.engine !== 'cubewalker') return false;
        if (Number.isInteger(activeCampaignNode.level) && activeCampaignNode.level !== currentLevel) return false;

        const nextNodeId = activeCampaignNode.next;
        const nextNode = getActiveCampaignNextNode();
        if (!nextNodeId || !nextNode) return false;

        if (nextNode.engine === 'cubewalker' && Number.isInteger(nextNode.level) && nextNode.level === currentLevel + 1) {
            activeCampaignNodeId = nextNodeId;
            activeCampaignNode = nextNode;
            return false;
        }

        window.location.href = buildCampaignNodeUrl(nextNodeId, nextNode);
        return true;
    }
    
    // Map speaker names from dialogue to unit keys
    function getSpeakerUnitKey(speakerName) {
        const speakerMap = {
            'wizard': 'hedgeyWizard',
            'rogue': 'roguePig',
            'tank': 'boarbarian',
            'mouse_wizard': 'mouseWizard',
            'rizard': 'rizardRogue',
            'ape': 'apeTank',
            'healer': 'medicat',
            'medicat': 'medicat'
        };
        return speakerMap[speakerName.toLowerCase()] || 'hedgeyWizard';
    }
    
    // ============ LEVEL 0 INTRO DIALOG SYSTEM ============
    // Skip dialog button management
    let skipDialogButton = null;
    
    function showSkipDialogButton() {
        if (skipDialogButton) return; // Already showing
        
        skipDialogButton = document.createElement('button');
        skipDialogButton.className = 'skip-dialog-btn';
        skipDialogButton.textContent = 'Skip>>';
        skipDialogButton.addEventListener('click', (e) => {
            e.stopPropagation();
            skipEntireDialog();
        });
        document.body.appendChild(skipDialogButton);
    }
    
    function hideSkipDialogButton() {
        if (skipDialogButton && skipDialogButton.parentNode) {
            skipDialogButton.parentNode.removeChild(skipDialogButton);
        }
        skipDialogButton = null;
    }
    
    function skipEntireDialog() {
        // Handle level 0 intro
        if (level0IntroActive && currentLevel === 0) {
            hideSkipDialogButton();
            finishLevel0Intro();
            return;
        }
        
        // Handle normal level complete dialog
        hideSkipDialogButton();
        restoreGatherDialogState();
        resetLevelCompleteDialogState();
        advanceLevel();
    }
    
    function clearScheduledLevel0IntroDialog() {
        if (level0IntroTimeoutId !== null) {
            clearTimeout(level0IntroTimeoutId);
            level0IntroTimeoutId = null;
        }
    }
    
    function scheduleLevel0IntroDialog(delayMs = 300) {
        clearScheduledLevel0IntroDialog();
        level0IntroTimeoutId = setTimeout(() => {
            level0IntroTimeoutId = null;
            startLevel0IntroDialog();
        }, delayMs);
    }
    
    function startLevel0IntroDialog() {
        clearScheduledLevel0IntroDialog();
        if (currentLevel !== 0) return;
        
        level0IntroActive = true;
        level0DialogIndex = 0;
        levelCompletePhase = 'dialog'; // Reuse dialog phase to block gameplay
        
        // Toggle day/night when dialog starts
        toggleDayNight();
        ProceduralSky.setNightMode(isNightTime);
        
        // Fade out background music when dialog starts (level 0 has no music, but just in case)
        BackgroundMusic.fadeOut(1000);
        
        // Fade in dialog music (drums) for level 0 intro as well
        DialogMusic.fadeIn(1000);
        
        // Show skip button
        showSkipDialogButton();
        
        // Try to get dialog from town dialogue data first
        const level0Dialog = townDialogueData?.levels?.["0"];
        if (level0Dialog && level0Dialog.nodes && level0Dialog.nodes.start && level0Dialog.nodes.start.lines) {
            // Use the existing dialog system
            dialogState.currentNode = 'start';
            dialogState.currentLineIndex = 0;
            dialogState.dialogData = level0Dialog;
            dialogState.dialogBalloons = [];
            dialogState.isShowingOptions = false;
            showCurrentDialogLine();
        } else {
            // Use fallback dialog
            showLevel0FallbackDialog();
        }
    }
    
    function showLevel0FallbackDialog() {
        clearDialogBalloons();
        
        if (level0DialogIndex >= LEVEL_0_FALLBACK_DIALOG.length) {
            // Dialog complete, advance to level 1
            finishLevel0Intro();
            return;
        }
        
        const hedgeyUnit = allUnits.find(u => u.key === 'hedgeyWizard' && u.entity.isBlueTeam);
        if (!hedgeyUnit) {
            finishLevel0Intro();
            return;
        }
        
        const line = LEVEL_0_FALLBACK_DIALOG[level0DialogIndex];
        
        // Focus camera on hedgey
        currentDialogSpeaker = hedgeyUnit;
        focusCameraOnUnit(hedgeyUnit);
        
        // Create dialog balloon
        const balloon = document.createElement('div');
        balloon.className = 'dialog-balloon level0-intro-balloon';
        balloon.innerHTML = `
            <div class="dialog-speaker">Hitomi</div>
            <div class="dialog-text">${line}</div>
        `;
        
        document.body.appendChild(balloon);
        dialogState.dialogBalloons.push({ element: balloon, unitKey: hedgeyUnit.key });
        
        updateDialogBalloonPosition(balloon, hedgeyUnit);
    }
    
    function finishLevel0Intro() {
        level0IntroActive = false;
        clearDialogBalloons();
        resetLevelCompleteDialogState();
        
        // Fade out dialog music (in case it was playing, though it shouldn't be for level 0)
        DialogMusic.fadeOut(1000);

        if (maybeAdvanceCampaignLevel()) {
            return;
        }
        
        // Advance to level 1 - show overworld first
        const fromLevel = 0;
        const toLevel = 1;
        
        // Check if overworld module exists and should show
        if (window.OverworldModule && window.OverworldModule.shouldShowOverworld(fromLevel, toLevel)) {
            window.OverworldModule.show(toLevel, () => {
                currentLevel = toLevel;
                showLevelTransition(currentLevel, () => {
                    rebuildCubeForLevel();
                    // Start background music for level 1+ (after level transition completes)
                    BackgroundMusic.play();
                });
            });
        } else {
            // Fallback: direct transition
            currentLevel = toLevel;
            showLevelTransition(currentLevel, () => {
                rebuildCubeForLevel();
                // Start background music for level 1+ (after level transition completes)
                BackgroundMusic.play();
            });
        }
    }
    
    // Get the current level's dialogue data
    function getCurrentLevelDialogue() {
        if (!townDialogueData || !townDialogueData.levels) return null;
        
        // Use levelCompleteForLevel (the level just won) if set, otherwise currentLevel
        const levelKey = (levelCompleteForLevel !== null ? levelCompleteForLevel : currentLevel).toString();
        
        // Try the target level, then fall back to level 1
        return townDialogueData.levels[levelKey] || 
               townDialogueData.levels["1"] || null;
    }

    function setupLevel(levelNum) {
        const config = LEVEL_CONFIGS[levelNum];
        if (!config) {
            console.error('Level not found:', levelNum);
            return false;
        }

        // Update all size-related constants FIRST
        updateSizeConstants(config.cubeSize);

        // Clear existing units and their meshes
        allUnits.forEach(({ key }) => {
            if (unitMeshes[key]) {
                cubeGroup.remove(unitMeshes[key]);
                if (unitMeshes[key].geometry) unitMeshes[key].geometry.dispose();
                if (unitMeshes[key].material) unitMeshes[key].material.dispose();
                delete unitMeshes[key];
            }
            if (tileMarkers[key]) {
                cubeGroup.remove(tileMarkers[key]);
                delete tileMarkers[key];
            }
            if (healthBars[key]) {
                cubeGroup.remove(healthBars[key]);
                delete healthBars[key];
            }
            if (moveCounters[key]) {
                cubeGroup.remove(moveCounters[key]);
                delete moveCounters[key];
            }
        });

        // Create new units from config
        allUnits = createUnitsFromConfig(levelNum);

        // Reset tracking and movement limits
        const trackingInit = initializeStepTracking();
        stepsTakenThisTurn = trackingInit.steps;
        actionTakenThisTurn = trackingInit.actions;
        MOVEMENT_LIMITS = initializeMovementLimits();

        // Set controlled character to first unit on LOCAL team
        const localTeam = getLocalTeamCharacters();
        if (localTeam.length > 0) {
            controlledCharacter = localTeam[0];
        } else {
            // Fallback: use first blue unit
            const blueUnit = allUnits.find(u => u.entity.isBlueTeam);
            controlledCharacter = blueUnit ? blueUnit.key : 'hedgeyWizard';
        }

        // Create unit meshes and UI elements
        createAllUnits();

        // NOTE: Merchant is created AFTER cubes/items in rebuildCubeForLevel() or init()
        // Do NOT create merchant here - it needs to wait for buildingCubes and items to exist

        // Reset navigation
        cancelCurrentNavigation();
        resetCameraPanOffset();
        cameraInitialized = false;

        // Update UI
        updateSwitchButtonState();
        updateLevelDisplay();
        maybeShowStageOneGestureTutorial(levelNum);

        return true;
    }

    function checkLevelComplete() {
        const hasRedUnits = allUnits.some(({ entity }) => !entity.isBlueTeam);
        return !hasRedUnits;
    }
    
    function checkGameOver() {
        const hasBlueUnits = allUnits.some(({ entity }) => entity.isBlueTeam);
        return !hasBlueUnits;
    }

    function triggerDefeatRestartSequence() {
        if (defeatRestartPending) return;
        defeatRestartPending = true;

        cancelCurrentNavigation();
        closeMerchantDialog();

        if (window.ContextMenuModule) {
            window.ContextMenuModule.close();
        }

        if (window.UIModule && typeof window.UIModule.showFlippedRestartOverlay === 'function') {
            window.UIModule.showFlippedRestartOverlay(() => {
                restartCurrentLevel();
                defeatRestartPending = false;
            });
        } else {
            setTimeout(() => {
                restartCurrentLevel();
                defeatRestartPending = false;
            }, 1200);
        }
    }

    // ============ LEVEL COMPLETE DIALOG SYSTEM ============
    function startLevelCompleteSequence() {
        console.log('startLevelCompleteSequence: currentLevel=' + currentLevel + ', levelCompletePhase=' + levelCompletePhase + ', levelCompleteForLevel=' + levelCompleteForLevel);
        
        // Level-aware guard: if sequence is active for the SAME level, return
        // If sequence leaked from a DIFFERENT level, force reset and continue
        if (levelCompletePhase !== null) {
            if (levelCompleteForLevel === currentLevel) {
                return; // Already in sequence for this level
            } else {
                // Leak detected: sequence from a different level still active
                console.log('levelComplete leak across levels, force reset');
                resetLevelCompleteDialogState();
                // Proceed to start new sequence
            }
        }
        
        // Mark which level this sequence is for
        levelCompleteForLevel = currentLevel;
        levelCompletePhase = 'gathering';
        SoundManager.playVictory();
        
        // Find hedgey (first blue wizard or first blue unit)
        const hedgeyUnit = allUnits.find(u => u.key === 'hedgeyWizard' && u.entity.isBlueTeam);
        const targetUnit = hedgeyUnit || allUnits.find(u => u.entity.isBlueTeam);
        
        if (!targetUnit) {
            // No blue units, just advance
            advanceLevel();
            return;
        }
        
        // Get all other blue units to walk toward hedgey
        const otherBlueUnits = allUnits.filter(u => u.entity.isBlueTeam && u.key !== targetUnit.key);
        
        if (otherBlueUnits.length === 0) {
            // Only one unit, skip to dialog
            startLevelCompleteDialog();
            return;
        }
        
        // Set navigation targets for other units to gather near hedgey
        gatherUnitsNearHedgey(targetUnit, otherBlueUnits);
    }
    
    // Store original mode state for dialog restoration
    let gatherDialogPreviousMode = null;
    let gatherDialogHealthBarsHidden = false;
    let gatherDialogMoveCountersHidden = false;
    
    function gatherUnitsNearHedgey(hedgeyData, otherUnits) {
        const hedgey = hedgeyData.entity;
        const hedgeyFace = hedgey.face;
        const hedgeyU = Math.round(hedgey.u);
        const hedgeyV = Math.round(hedgey.v);
        
        // Store current mode and switch to turn-based mode during dialog
        gatherDialogPreviousMode = turnBasedMode;
        turnBasedMode = true;
        
        // Hide health bars and move counters
        gatherDialogHealthBarsHidden = true;
        gatherDialogMoveCountersHidden = true;
        Object.values(healthBars).forEach(bar => { if (bar) bar.visible = false; });
        Object.values(moveCounters).forEach(counter => { if (counter) counter.visible = false; });
        
        // Hide debug-steps counter
        const stepsElem = document.getElementById('debug-steps');
        if (stepsElem) stepsElem.style.display = 'none';
        
        // Collect all already-occupied tiles on hedgey's face (including hedgey's position)
        const occupiedTiles = new Set();
        occupiedTiles.add(`${hedgeyU},${hedgeyV}`);
        
        // Find all empty tiles on the same face as hedgey
        const emptyTiles = [];
        for (let u = MIN_TILE_COORD; u <= MAX_TILE_COORD; u++) {
            for (let v = MIN_TILE_COORD; v <= MAX_TILE_COORD; v++) {
                if (u === hedgeyU && v === hedgeyV) continue; // Skip hedgey's tile
                if (hasBuildingCube(hedgeyFace, u, v)) continue;
                if (isTileOccupiedBySprite(hedgeyFace, u, v, null)) continue;
                emptyTiles.push({ u, v });
            }
        }
        
        // Shuffle empty tiles for random placement
        for (let i = emptyTiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [emptyTiles[i], emptyTiles[j]] = [emptyTiles[j], emptyTiles[i]];
        }
        
        let tileIndex = 0;
        let teleportDelay = 0;
        const delayIncrement = 150; // Stagger teleports for visual effect
        
        otherUnits.forEach(({ entity, key }) => {
            // Skip if already on hedgey's face and don't need to move
            if (entity.face === hedgeyFace) {
                const dist = Math.abs(entity.u - hedgeyU) + Math.abs(entity.v - hedgeyV);
                if (dist <= 2) {
                    return; // Already close enough on the same face
                }
            }
            
            if (tileIndex < emptyTiles.length) {
                const targetTile = emptyTiles[tileIndex];
                tileIndex++;
                
                // Create departure teleport effect at old position
                const oldFace = entity.face;
                const oldU = entity.u;
                const oldV = entity.v;
                
                setTimeout(() => {
                    // Departure effect (shrinking sparkles)
                    createUnitTeleportEffect(oldFace, oldU, oldV, entity, 'depart');
                    
                    // Teleport this unit to the random empty tile on hedgey's face after brief delay
                    setTimeout(() => {
                        entity.face = hedgeyFace;
                        entity.u = targetTile.u;
                        entity.v = targetTile.v;
                        entity.targetFace = hedgeyFace;
                        entity.targetU = targetTile.u;
                        entity.targetV = targetTile.v;
                        entity.isNavigating = false;
                        entity.isHopping = false;
                        entity.hopProgress = 0;
                        
                        // Arrival effect (expanding sparkles)
                        createUnitTeleportEffect(hedgeyFace, targetTile.u, targetTile.v, entity, 'arrive');
                    }, 200);
                }, teleportDelay);
                
                teleportDelay += delayIncrement;
            }
        });
        
        // No need to check for gathering since teleport is instant
        // Proceed directly to dialog after teleport effects complete
        setTimeout(startLevelCompleteDialog, 500 + teleportDelay + 300);
    }
    
    // Cool teleport effect for unit gathering
    function createUnitTeleportEffect(face, u, v, entity, mode = 'arrive') {
        const faceData = FACES[face];
        const pos = getWorldPosition(face, u, v);
        const onCube = entity.unitClass.canWalkOnCubes && hasBuildingCube(face, Math.round(u), Math.round(v));
        pos.add(faceData.normal.clone().multiplyScalar(0.5 + (onCube ? 0.9 : 0)));
        
        const effectColor = getUnitTeamColor(entity);
        const glowColor = getUnitGlowColor(entity);
        
        // Create multiple expanding/contracting rings
        const ringCount = 3;
        for (let r = 0; r < ringCount; r++) {
            setTimeout(() => {
                const ringGeom = new THREE.RingGeometry(0.05, 0.15, 24);
                const ringMat = new THREE.MeshBasicMaterial({ 
                    color: r % 2 === 0 ? effectColor : glowColor, 
                    transparent: true, 
                    opacity: 0.9, 
                    side: THREE.DoubleSide,
                    blending: THREE.AdditiveBlending
                });
                const ring = new THREE.Mesh(ringGeom, ringMat);
                ring.position.copy(pos);
                ring.lookAt(pos.clone().add(faceData.normal));
                cubeGroup.add(ring);
                
                const startTime = Date.now();
                const duration = 400;
                const isDepart = mode === 'depart';
                
                function animateRing() {
                    const t = (Date.now() - startTime) / duration;
                    if (t >= 1) { 
                        cubeGroup.remove(ring); 
                        ringGeom.dispose();
                        ringMat.dispose();
                        return; 
                    }
                    
                    if (isDepart) {
                        // Shrink inward and fade
                        const scale = 1.5 * (1 - t);
                        ring.scale.set(scale, scale, 1);
                        ring.material.opacity = 0.9 * (1 - t * t);
                    } else {
                        // Expand outward and fade
                        const scale = 0.3 + t * 2.5;
                        ring.scale.set(scale, scale, 1);
                        ring.material.opacity = 0.9 * (1 - t);
                    }
                    requestAnimationFrame(animateRing);
                }
                animateRing();
            }, r * 80);
        }
        
        // Create sparkle particles
        const particleCount = 12;
        const particles = [];
        for (let i = 0; i < particleCount; i++) {
            const particleGeom = new THREE.SphereGeometry(0.06, 6, 6);
            const particleMat = new THREE.MeshBasicMaterial({ 
                color: i % 3 === 0 ? 0xffffff : (i % 3 === 1 ? effectColor : glowColor), 
                transparent: true, 
                opacity: 1.0,
                blending: THREE.AdditiveBlending
            });
            const particle = new THREE.Mesh(particleGeom, particleMat);
            
            const angle = (i / particleCount) * Math.PI * 2;
            const radius = mode === 'depart' ? 0.6 : 0.1;
            const offsetU = Math.cos(angle) * radius;
            const offsetV = Math.sin(angle) * radius;
            
            particle.position.copy(pos)
                .add(faceData.uAxis.clone().multiplyScalar(offsetU))
                .add(faceData.vAxis.clone().multiplyScalar(offsetV));
            
            const speed = 0.8 + Math.random() * 0.4;
            if (mode === 'depart') {
                // Particles converge inward then up
                particle.userData.velocity = faceData.uAxis.clone().multiplyScalar(-Math.cos(angle) * speed)
                    .add(faceData.vAxis.clone().multiplyScalar(-Math.sin(angle) * speed))
                    .add(faceData.normal.clone().multiplyScalar(0.8));
            } else {
                // Particles explode outward
                particle.userData.velocity = faceData.uAxis.clone().multiplyScalar(Math.cos(angle) * speed)
                    .add(faceData.vAxis.clone().multiplyScalar(Math.sin(angle) * speed))
                    .add(faceData.normal.clone().multiplyScalar(0.3 + Math.random() * 0.3));
            }
            
            cubeGroup.add(particle);
            particles.push(particle);
        }
        
        const startTime = Date.now();
        const duration = 500;
        function animateParticles() {
            const t = (Date.now() - startTime) / duration;
            if (t >= 1) { 
                particles.forEach(p => {
                    cubeGroup.remove(p);
                    p.geometry.dispose();
                    p.material.dispose();
                }); 
                return; 
            }
            
            particles.forEach((p, i) => {
                p.position.add(p.userData.velocity.clone().multiplyScalar(0.025));
                p.userData.velocity.multiplyScalar(0.94);
                
                // Twinkle effect
                const twinkle = 0.5 + 0.5 * Math.sin(t * 20 + i * 0.5);
                p.material.opacity = (1 - t) * twinkle;
                
                // Shrink particles as they fade
                const scale = 1 - t * 0.5;
                p.scale.set(scale, scale, scale);
            });
            requestAnimationFrame(animateParticles);
        }
        animateParticles();
        
        // Play a sound effect
        if (mode === 'arrive') {
            SoundManager.playFlip();
        }
    }
    
    function checkGatheringComplete() {
        if (levelCompletePhase !== 'gathering') return;
        
        // Check if any unit is still moving
        const anyMoving = allUnits.some(({ entity }) => {
            if (!entity.isBlueTeam) return false;
            return entity.isNavigating || entity.isHopping;
        });
        
        // Also check player-controlled navigation
        const playerMoving = navigation.isNavigating || navigation.isHopping;
        
        if (anyMoving || playerMoving) {
            setTimeout(checkGatheringComplete, 200);
        } else {
            // All gathered, start dialog
            setTimeout(startLevelCompleteDialog, 500);
        }
    }
    
    function startLevelCompleteDialog() {
        levelCompletePhase = 'dialog';
        
        // Toggle day/night when dialog starts
        toggleDayNight();
        ProceduralSky.setNightMode(isNightTime);
        
        // Fade out background music when dialog starts
        BackgroundMusic.fadeOut(1000);
        
        // Fade in dialog music (drums) for Level 1+
        if (currentLevel >= 1) {
            DialogMusic.fadeIn(1000);
        }
        
        // Show skip button
        showSkipDialogButton();
        
        // === DIAGNOSTIC BLOCK (level-complete dialog start) ===
        const levelKeyToUse = (levelCompleteForLevel !== null ? levelCompleteForLevel : currentLevel).toString();
        const availableLevelKeys = townDialogueData?.levels ? Object.keys(townDialogueData.levels) : [];
        const levelDialogData = townDialogueData?.levels?.[levelKeyToUse];
        console.log('[Dialog Start] currentLevel=' + currentLevel + 
                    ', levelCompleteForLevel=' + levelCompleteForLevel +
                    ', levelKeyToUse=' + levelKeyToUse +
                    ', availableLevels=[' + availableLevelKeys.join(',') + ']' +
                    ', hasLevelData=' + !!levelDialogData +
                    ', hasNodes=' + !!(levelDialogData?.nodes));
        // === END DIAGNOSTIC ===
        
        // Initialize dialog state
        dialogState.currentNode = 'start';
        dialogState.currentLineIndex = 0;
        dialogState.dialogBalloons = [];
        dialogState.isShowingOptions = false;
        
        // Get dialogue for current level
        dialogState.dialogData = getCurrentLevelDialogue();
        
        if (!dialogState.dialogData || !dialogState.dialogData.nodes) {
            // No dialogue data, skip to continue
            console.log('[Dialog Start] SKIPPING - no dialog data or nodes found, showing continue button');
            showContinueButton();
            return;
        }
        
        showCurrentDialogLine();
    }
    
    // Focus camera on a specific unit (for dialog speaker)
    function focusCameraOnUnit(unitData) {
        if (!unitData) return;
        
        const mesh = unitMeshes[unitData.key];
        if (!mesh) return;
        
        const entity = unitData.entity;
        const faceData = FACES[entity.face];
        const pos = getWorldPosition(entity.face, entity.u, entity.v);
        pos.add(faceData.normal.clone().multiplyScalar(0.45));
        
        const worldPos = pos.clone();
        cubeGroup.localToWorld(worldPos);
        
        const worldUp = faceData.normal.clone().applyQuaternion(cubeGroup.quaternion).normalize();
        
        // Use vAxis as a "back" direction to get a 45-degree angle view instead of looking straight down
        // This ensures the flat sprite character is visible rather than appearing as a line
        const worldBack = faceData.vAxis.clone().negate().applyQuaternion(cubeGroup.quaternion).normalize();
        
        // Position camera at ~45 degree angle: combine up and back offsets
        // sin(45°) ≈ cos(45°) ≈ 0.707, so equal parts up and back
        const cameraPos = worldPos.clone()
            .add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE * 0.707))
            .add(worldBack.clone().multiplyScalar(CAMERA_DISTANCE * 0.707));
        smoothCameraTarget.copy(cameraPos).add(cameraPanOffset);
        smoothLookTarget.copy(worldPos).add(cameraPanOffset);
        
        // Smoothly move camera to speaker
        camera.position.lerp(smoothCameraTarget, CAMERA_SMOOTHING * 4);
        camera.lookAt(smoothLookTarget);
    }
    
    // Track current speaker for camera focus during dialog
    let currentDialogSpeaker = null;
    
    function showCurrentDialogLine() {
        // Clear existing balloons
        clearDialogBalloons();
        
        const dialogData = dialogState.dialogData;
        if (!dialogData || !dialogData.nodes) {
            showContinueButton();
            return;
        }
        
        const currentNode = dialogData.nodes[dialogState.currentNode];
        if (!currentNode) {
            showContinueButton();
            return;
        }
        
        const lines = currentNode.lines || [];
        const options = currentNode.options || [];
        
        // Check if we've shown all lines in this node
        if (dialogState.currentLineIndex >= lines.length) {
            // Show options if available
            if (options.length > 0 && !dialogState.isShowingOptions) {
                dialogState.isShowingOptions = true;
                showDialogOptions(options);
                return;
            }
            
            // No options or already shown options, node complete
            if (options.length === 0) {
                // End of dialog branch
                showContinueButton();
            }
            return;
        }
        
        const line = lines[dialogState.currentLineIndex];
        const speakerKey = getSpeakerUnitKey(line.speaker);
        
        // Find the speaker unit
        let speakerUnit = allUnits.find(u => u.key === speakerKey || u.key.startsWith(speakerKey));
        
        if (!speakerUnit) {
            // Fallback to first blue unit
            speakerUnit = allUnits.find(u => u.entity.isBlueTeam);
        }
        
        if (!speakerUnit) {
            // No speaker found, skip this line
            dialogState.currentLineIndex++;
            showCurrentDialogLine();
            return;
        }
        
        // Create dialog balloon with speaker name and text
        createDialogBalloon(speakerUnit, line.text, null, line.speaker);
        
        // Focus camera on the speaking character
        currentDialogSpeaker = speakerUnit;
        focusCameraOnUnit(speakerUnit);
    }
    
    function showDialogOptions(options) {
        clearDialogBalloons();
        
        // Find the wizard/main character for options display
        let speakerUnit = allUnits.find(u => u.key === 'hedgeyWizard' && u.entity.isBlueTeam);
        if (!speakerUnit) {
            speakerUnit = allUnits.find(u => u.entity.isBlueTeam);
        }
        
        if (!speakerUnit) {
            showContinueButton();
            return;
        }
        
        const optionTexts = options.map(opt => opt.text);
        createDialogBalloonWithOptions(speakerUnit, optionTexts, options);
        
        // Focus camera on the options display character
        currentDialogSpeaker = speakerUnit;
        focusCameraOnUnit(speakerUnit);
    }
    
    function createDialogBalloonWithOptions(unitData, optionTexts, options) {
        const balloon = document.createElement('div');
        balloon.className = 'dialog-balloon options-balloon';
        
        balloon.innerHTML = `
            <div class="dialog-speaker">Choose your response:</div>
            <div class="dialog-options">
                ${optionTexts.map((opt, i) => `
                    <button class="dialog-option-btn" data-option="${i}">${opt}</button>
                `).join('')}
            </div>
        `;
        
        balloon.querySelectorAll('.dialog-option-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const optionIndex = parseInt(btn.dataset.option);
                const selectedOption = options[optionIndex];
                
                // Move to the next node
                if (selectedOption.next) {
                    dialogState.currentNode = selectedOption.next;
                    dialogState.currentLineIndex = 0;
                    dialogState.isShowingOptions = false;
                    showCurrentDialogLine();
                } else {
                    // No next node, show continue
                    showContinueButton();
                }
            });
        });
        
        document.body.appendChild(balloon);
        dialogState.dialogBalloons.push({ element: balloon, unitKey: unitData.key });
        
        updateDialogBalloonPosition(balloon, unitData);
    }
    
    function createDialogBalloon(unitData, text, options, speakerName = null) {
        const balloon = document.createElement('div');
        balloon.className = 'dialog-balloon';
        
        // Format speaker name for display (character names, not class ids)
        const speakerDisplayNames = {
            wizard: 'Hitomi',
            rogue: 'Grön the Pig',
            tank: 'Boarbarian'
        };
        const speakerKey = speakerName ? speakerName.toLowerCase() : '';
        const displayName = speakerName
            ? (speakerDisplayNames[speakerKey] || (speakerName.charAt(0).toUpperCase() + speakerName.slice(1)))
            : '';
        
        if (options) {
            // Options dialog
            balloon.innerHTML = `
                <div class="dialog-options">
                    ${options.map((opt, i) => `
                        <button class="dialog-option-btn" data-option="${i}">${opt}</button>
                    `).join('')}
                </div>
            `;
            
            balloon.querySelectorAll('.dialog-option-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const optionIndex = parseInt(btn.dataset.option);
                    dialogState.currentLineIndex++;
                    showCurrentDialogLine();
                });
            });
        } else {
            // Text dialog with speaker name (click anywhere on screen to advance)
            balloon.innerHTML = `
                ${displayName ? `<div class="dialog-speaker">${displayName}</div>` : ''}
                <div class="dialog-text">${text}</div>
            `;
        }
        
        document.body.appendChild(balloon);
        dialogState.dialogBalloons.push({ element: balloon, unitKey: unitData.key });
        
        // Position the balloon
        updateDialogBalloonPosition(balloon, unitData);
    }
    
    function updateDialogBalloonPosition(balloon, unitData) {
        const mesh = unitMeshes[unitData.key];
        if (!mesh) return;
        
        // Get world position of the unit
        const worldPos = new THREE.Vector3();
        mesh.getWorldPosition(worldPos);
        
        // Project to screen coordinates
        const screenPos = worldPos.clone().project(camera);
        
        const rect = renderer.domElement.getBoundingClientRect();
        const x = (screenPos.x * 0.5 + 0.5) * rect.width + rect.left;
        const y = (-screenPos.y * 0.5 + 0.5) * rect.height + rect.top;
        
        // Position balloon above the unit
        balloon.style.left = `${x}px`;
        balloon.style.top = `${y - 80}px`;
    }
    
    function clearDialogBalloons() {
        dialogState.dialogBalloons.forEach(({ element }) => {
            if (element && element.parentNode) {
                element.parentNode.removeChild(element);
            }
        });
        dialogState.dialogBalloons = [];
        currentDialogSpeaker = null;
    }
    
    function showContinueButton() {
        levelCompletePhase = 'waiting';
        
        // Hide skip button when showing continue (dialog is essentially done)
        hideSkipDialogButton();
        
        // Handle level 0 intro - finish intro and go to level 1
        if (level0IntroActive && currentLevel === 0) {
            finishLevel0Intro();
            return;
        }
        
        // Find hedgey for the continue balloon
        const hedgeyUnit = allUnits.find(u => u.key === 'hedgeyWizard' && u.entity.isBlueTeam);
        const targetUnit = hedgeyUnit || allUnits.find(u => u.entity.isBlueTeam);
        
        if (!targetUnit) {
            advanceLevel();
            return;
        }
        
        const balloon = document.createElement('div');
        balloon.className = 'dialog-balloon continue-balloon';
        balloon.innerHTML = `
            <button class="dialog-continue-btn">Continue</button>
        `;
        
        balloon.querySelector('.dialog-continue-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            
            // Restore previous mode and visibility settings
            restoreGatherDialogState();
            
            resetLevelCompleteDialogState();
            advanceLevel();
        });
        
        document.body.appendChild(balloon);
        dialogState.dialogBalloons.push({ element: balloon, unitKey: targetUnit.key });
        
        updateDialogBalloonPosition(balloon, targetUnit);
    }
    
    // Restore the game state after gather dialog ends
    function restoreGatherDialogState() {
        // Restore turn-based mode to previous state
        if (gatherDialogPreviousMode !== null) {
            turnBasedMode = gatherDialogPreviousMode;
            gatherDialogPreviousMode = null;
        }
        
        // Restore health bars visibility
        if (gatherDialogHealthBarsHidden) {
            gatherDialogHealthBarsHidden = false;
            Object.values(healthBars).forEach(bar => { if (bar) bar.visible = true; });
        }
        
        // Restore move counters visibility
        if (gatherDialogMoveCountersHidden) {
            gatherDialogMoveCountersHidden = false;
            // Move counters will show/hide based on turnBasedMode in updateMoveCounters()
        }
    }
    
    function updateDialogBalloons() {
        if (levelCompletePhase !== 'dialog' && levelCompletePhase !== 'waiting') return;
        
        dialogState.dialogBalloons.forEach(({ element, unitKey }) => {
            const unitData = allUnits.find(u => u.key === unitKey);
            if (unitData) {
                updateDialogBalloonPosition(element, unitData);
            }
        });
        
        // NOTE: Camera focusing during dialog is now only done once when a new line starts
        // (in showCurrentDialogLine, showDialogOptions, showLevel0FallbackDialog).
        // This allows free rotation of the scene during dialogue, matching gameplay behavior.
    }

    function advanceLevel() {
        // Ensure dialog state is fully reset before any level transition
        resetLevelCompleteDialogState();
        
        // Fade out dialog music when advancing to next level
        DialogMusic.fadeOut(1000);

        if (maybeAdvanceCampaignLevel()) {
            return;
        }
        
        if (currentLevel < maxLevel) {
            const fromLevel = currentLevel;
            const toLevel = currentLevel + 1;
            
            // Check if overworld module exists and should show
            if (window.OverworldModule && window.OverworldModule.shouldShowOverworld(fromLevel, toLevel)) {
                window.OverworldModule.show(toLevel, () => {
                    currentLevel = toLevel;
                    console.log('advanceLevel (via overworld) -> currentLevel = ' + currentLevel);
                    showLevelTransition(currentLevel, () => {
                        rebuildCubeForLevel();
                        // Start background music for levels > 0
                        if (currentLevel > 0) {
                            BackgroundMusic.play();
                        }
                    });
                });
            } else {
                // Direct transition (for levels > 5 or if overworld disabled)
                currentLevel = toLevel;
                console.log('advanceLevel -> currentLevel = ' + currentLevel);
                showLevelTransition(currentLevel, () => {
                    rebuildCubeForLevel();
                    // Start background music for levels > 0
                    if (currentLevel > 0) {
                        BackgroundMusic.play();
                    }
                });
            }
        } else {
            showVictoryScreen();
        }
    }

    function rebuildCubeForLevel() {
        // Clear all arrays FIRST before removing children
        faceMeshes = [];
        tileMaterials = [];
        buildingCubes = [];
        wizardCubes = [];
        items = [];
        projectiles = [];
        
        // Clear route markers
        routeMarkers.length = 0;
        
        // Clear dialog state - use authoritative reset function
        resetLevelCompleteDialogState();
        
        selectionAura = null;
        
        // Clear merchants
        if (merchantMesh) {
            cubeGroup.remove(merchantMesh);
            merchantMesh = null;
        }
        merchant = null;
        
        if (naiMerchantMesh) {
            cubeGroup.remove(naiMerchantMesh);
            naiMerchantMesh = null;
        }
        naiMerchant = null;
        
        Object.keys(unitMeshes).forEach(key => delete unitMeshes[key]);
        Object.keys(bookIndicatorMeshes).forEach(key => {
            if (bookIndicatorMeshes[key] && bookIndicatorMeshes[key].parent) {
                bookIndicatorMeshes[key].parent.remove(bookIndicatorMeshes[key]);
            }
            delete bookIndicatorMeshes[key];
        });
        Object.keys(tileMarkers).forEach(key => delete tileMarkers[key]);
        Object.keys(healthBars).forEach(key => delete healthBars[key]);
        Object.keys(moveCounters).forEach(key => delete moveCounters[key]);
        
        // Remove ALL children from cube group
        while (cubeGroup.children.length > 0) {
            const child = cubeGroup.children[0];
            cubeGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(m => m.dispose());
                } else {
                    child.material.dispose();
                }
            }
        }

        // Get the new level config and update all size constants BEFORE creating geometry
        const config = LEVEL_CONFIGS[currentLevel];
        if (config) {
            updateSizeConstants(config.cubeSize);
        }

        // Rebuild cube with new size
        createCubeGeometry();
        loadBuildingCubeTexture().then(() => {
            const config = LEVEL_CONFIGS[currentLevel];
            // Check if a preset level design exists
            const design = getLevelDesign(currentLevel);
            
            // Call createRandomBuildingCubes if:
            // 1. Level has no noBuildingCubes flag, OR
            // 2. A preset design exists (even for noBuildingCubes levels), OR
            // 3. This is level 0 (fallback to random so board isn't blank)
            if (!config || !config.noBuildingCubes || design || currentLevel === 0) {
                createRandomBuildingCubes();
            }
            // Skip items if level has none (or intro level)
            if (!config || !config.introLevel) {
                createRandomItems();
            }
            
            // Create merchant AFTER cubes and items exist (skip for intro level)
            if (!config || !config.noMerchants) {
                createMerchant();
            }
            
            // NOTE: Level 0 intro dialog is started after game mode selection in selectGameMode()
        });
        createDestinationMarker();

        // Setup level units (merchant created after cubes/items in promise callback above)
        setupLevel(currentLevel);
        
        // Reset merchant moves
        merchantMovesRemaining = 0;
        naiMovesRemaining = 0;
        
        resetCameraForNewLevel();
    }
    
    function resetCameraForNewLevel() {
        setTimeout(() => {
            const entity = getControlledEntity();
            const targetMesh = getUnitMesh(controlledCharacter);
            
            if (!targetMesh || !entity) return;
            
            const faceData = FACES[entity.face];
            const pos = getWorldPosition(entity.face, entity.u, entity.v);
            pos.add(faceData.normal.clone().multiplyScalar(0.45));
            
            const worldPos = pos.clone();
            cubeGroup.localToWorld(worldPos);
            
            const worldUp = faceData.normal.clone().applyQuaternion(cubeGroup.quaternion).normalize();
            
            // Start camera looking straight down at the character
            const cameraPos = worldPos.clone().add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE));
            camera.position.copy(cameraPos);
            smoothCameraTarget.copy(cameraPos).add(cameraPanOffset);
            smoothLookTarget.copy(worldPos).add(cameraPanOffset);
            camera.position.copy(smoothCameraTarget);
            camera.lookAt(smoothLookTarget);
            
            // Activate the camera intro animation to transition to 45-degree angle
            cameraIntroActive = true;
            cameraIntroStartTime = clock.getElapsedTime();
            
            cameraInitialized = true;
        }, 50);
    }

    // ============ OVERLAY FORWARDING STUBS (implementations moved to ui.js) ============
    function showLevelTransition(level, onComplete) {
        window.UIModule.showLevelTransition(level, onComplete);
    }

    function showYourTurnOverlay() {
        window.UIModule.showYourTurnOverlay();
    }

    function showVictoryScreen() {
        window.UIModule.showVictoryScreen(() => {
            currentLevel = 1;
            rebuildCubeForLevel();
        });
    }

    function updateLevelDisplay() {
        window.UIModule.updateLevelDisplay(currentLevel, mpWaitingForInitialSnapshot);
    }

    // ============ CORE POSITIONING FUNCTION ============
    // This is the critical function that converts tile coordinates to world positions
    function getWorldPosition(face, u, v) {
        const faceData = FACES[face];
        
        // Start at the center of the face (on the cube surface)
        const pos = faceData.normal.clone().multiplyScalar(HALF_SIZE);
        
        // For a cube of size N with N tiles per axis:
        // - Grid lines are at positions: -N/2, -N/2+1, ..., N/2 (N+1 lines total)
        // - Tile centers are BETWEEN grid lines
        // - For tile coordinate i (where i goes from 0 to N-1):
        //   - Tile center is at: -N/2 + 0.5 + i = -N/2 + i + 0.5
        // 
        // Our coordinate system uses MIN_TILE_COORD to MAX_TILE_COORD
        // For N=3: -1, 0, 1 (centered at 0)
        // For N=4: -1, 0, 1, 2 (centered at 0.5)
        // For N=5: -2, -1, 0, 1, 2 (centered at 0)
        //
        // The center of the coordinate range is: (MIN + MAX) / 2
        // For N=3: (-1 + 1) / 2 = 0
        // For N=4: (-1 + 2) / 2 = 0.5
        // For N=5: (-2 + 2) / 2 = 0
        //
        // So tile at coordinate c should be positioned at:
        // worldPos = (c - centerOfCoordRange) * tileSize
        // This naturally centers the grid!
        
        const coordCenter = (MIN_TILE_COORD + MAX_TILE_COORD) / 2;
        const tileSize = 1.0;
        
        // Position relative to the center of the coordinate system
        const worldU = (u - coordCenter) * tileSize;
        const worldV = (v - coordCenter) * tileSize;
        
        pos.add(faceData.uAxis.clone().multiplyScalar(worldU));
        pos.add(faceData.vAxis.clone().multiplyScalar(worldV));
        
        return pos;
    }

    // Grass texture for tiles (fallback)
    let grassTexture = null;
    
    // ============ LEVEL TILE THEME MAPPING ============
    // Single source of truth for level -> tile theme
    function getTileThemeForLevel(levelIndex) {
        switch (levelIndex) {
            case 0: return 'grass';
            case 1: return 'houseTiles';
            case 2: return 'swamp';
            case 3: return 'linoleumGreen';
            case 4: return 'cement';
            default: return 'grass';
        }
    }
    
    // ============ BIOME & DAY/NIGHT TINT SYSTEM ============
    // Current biome for tile textures: "grass", "desert", "asphalt", "houseTiles", "swamp", "linoleumGreen", "cement"
    let currentBiome = "grass";
    // Seed for procedural texture generation (can be set per-level)
    let levelSeed = 0;
    // Store all tile materials for day/night tint updates
    let tileMaterials = [];
    // Last tint update time (throttle to ~10fps)
    let lastTintUpdateTime = 0;
    const TINT_UPDATE_INTERVAL = 100; // ms (~10fps)
    
    // Day/night tint colors
    const DAY_TINT = { r: 1.0, g: 0.98, b: 0.92 };   // Slightly warm
    const NIGHT_TINT = { r: 0.55, g: 0.65, b: 0.85 }; // Cool/dim blue
    // Day/night is now toggled by dialogs, not time-based
    let isNightTime = false; // false = day, true = night
    
    /**
     * Toggle between day and night (called when a dialog starts)
     */
    function toggleDayNight() {
        isNightTime = !isNightTime;
    }
    
    /**
     * Compute the current day/night tint factor (0 = full night, 1 = full day)
     * Now based on toggle state instead of time
     */
    function getDayNightFactor() {
        return isNightTime ? 0 : 1;
    }
    
    /**
     * Interpolate between night and day tint based on factor
     */
    function getTintColor(factor) {
        return {
            r: NIGHT_TINT.r + (DAY_TINT.r - NIGHT_TINT.r) * factor,
            g: NIGHT_TINT.g + (DAY_TINT.g - NIGHT_TINT.g) * factor,
            b: NIGHT_TINT.b + (DAY_TINT.b - NIGHT_TINT.b) * factor
        };
    }
    
    /**
     * Apply day/night tint to all tile materials (throttled)
     */
    function updateTileTint() {
        const now = Date.now();
        if (now - lastTintUpdateTime < TINT_UPDATE_INTERVAL) return;
        lastTintUpdateTime = now;
        
        const factor = getDayNightFactor();
        const tint = getTintColor(factor);
        
        tileMaterials.forEach(mat => {
            if (mat && mat.color) {
                mat.color.setRGB(tint.r, tint.g, tint.b);
            }
        });
    }
    
    /**
     * Get the appropriate tile texture (procedural or fallback)
     * Uses the level-specific theme based on currentLevel
     */
    function getTileTexture() {
        // Get theme for current level (single source of truth)
        const theme = getTileThemeForLevel(currentLevel);
        currentBiome = theme; // Keep currentBiome in sync for any legacy usage
        
        // For grass theme, use the loaded grass.webp asset directly (not procedural)
        if (theme === 'grass') {
            return grassTexture;
        }
        
        // Try procedural tiles for other biomes
        if (window.ProceduralTiles) {
            try {
                return window.ProceduralTiles.getBiomeTexture(theme, currentLevel, 256);
            } catch (e) {
                console.warn('Procedural tile generation failed, using fallback:', e);
            }
        }
        // Fallback to loaded grass texture
        return grassTexture;
    }
    
    function loadGrassTexture() {
        return new Promise((resolve) => {
            getCachedTexture('local_assets/decentricity.github.io/grass.webp', (texture) => {
                grassTexture = texture;
                resolve();
            });
            // Resolve after a timeout as fallback if texture fails to load
            setTimeout(resolve, 5000);
        });
    }
    
    function createCubeGeometry() {
        const faceColors = {
            '+X': 0xf0ebe0, '-X': 0xebe6db, '+Y': 0xf5f0e6,
            '-Y': 0xe8e3d8, '+Z': 0xede8dd, '-Z': 0xeae5da
        };
        
        // Clear tile materials array for new level
        tileMaterials = [];
        
        // Get the current biome texture (procedural or fallback)
        const tileTexture = getTileTexture();

        Object.keys(FACES).forEach(faceName => {
            const face = FACES[faceName];
            
            // Create individual tiles with biome texture
            const coordCenter = (MIN_TILE_COORD + MAX_TILE_COORD) / 2;
            
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    const tileGeometry = new THREE.PlaneGeometry(1, 1);
                    let tileMaterial;
                    
                    if (tileTexture) {
                        tileMaterial = new THREE.MeshBasicMaterial({
                            map: tileTexture.clone(),
                            side: THREE.DoubleSide,
                            transparent: true,
                            opacity: 0.95
                        });
                        tileMaterial.map.needsUpdate = true;
                    } else {
                        tileMaterial = new THREE.MeshBasicMaterial({
                            color: faceColors[faceName],
                            side: THREE.DoubleSide,
                            transparent: true,
                            opacity: 0.95
                        });
                    }
                    
                    // Store material for day/night tint updates
                    tileMaterials.push(tileMaterial);
                    
                    const tileMesh = new THREE.Mesh(tileGeometry, tileMaterial);
                    
                    // Position tile at correct location on face
                    const offsetU = (tileU - coordCenter);
                    const offsetV = (tileV - coordCenter);
                    
                    const tilePos = face.normal.clone().multiplyScalar(HALF_SIZE);
                    tilePos.add(face.uAxis.clone().multiplyScalar(offsetU));
                    tilePos.add(face.vAxis.clone().multiplyScalar(offsetV));
                    
                    tileMesh.position.copy(tilePos);
                    tileMesh.lookAt(tilePos.clone().add(face.normal));
                    
                    tileMesh.userData.faceName = faceName;
                    tileMesh.userData.tileU = tileU;
                    tileMesh.userData.tileV = tileV;
                    
                    faceMeshes.push(tileMesh);
                    cubeGroup.add(tileMesh);
                }
            }

            // Create grid lines
            // For N tiles, we have N+1 grid lines at positions -N/2, -N/2+1, ..., N/2
            // Grid lines form the BOUNDARIES between tiles
            // Tiles are centered BETWEEN these lines
            const gridGroup = new THREE.Group();
            const lineMaterial = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.4 });
            
            // Draw N+1 grid lines at tile boundaries
            for (let i = 0; i <= CUBE_SIZE; i++) {
                // Line position: from -HALF_SIZE to +HALF_SIZE in 1-unit increments
                const linePos = -HALF_SIZE + i;
                
                // Horizontal lines (along X, varying Y)
                const hPoints = [
                    new THREE.Vector3(-HALF_SIZE, linePos, 0), 
                    new THREE.Vector3(HALF_SIZE, linePos, 0)
                ];
                const hGeometry = new THREE.BufferGeometry().setFromPoints(hPoints);
                gridGroup.add(new THREE.Line(hGeometry, lineMaterial));
                
                // Vertical lines (along Y, varying X)
                const vPoints = [
                    new THREE.Vector3(linePos, -HALF_SIZE, 0), 
                    new THREE.Vector3(linePos, HALF_SIZE, 0)
                ];
                const vGeometry = new THREE.BufferGeometry().setFromPoints(vPoints);
                gridGroup.add(new THREE.Line(vGeometry, lineMaterial));
            }
            
            gridGroup.position.copy(face.normal.clone().multiplyScalar(HALF_SIZE + 0.01));
            gridGroup.lookAt(face.normal.clone().multiplyScalar(CUBE_SIZE));
            cubeGroup.add(gridGroup);
        });

        const edgesGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE));
        const edgesMaterial = new THREE.LineBasicMaterial({ color: 0x1a1a1a, opacity: 0.8, transparent: true });
        cubeGroup.add(new THREE.LineSegments(edgesGeometry, edgesMaterial));
        
        // Add cosmetic decorations (grass, flowers, bushes) at tile corners
        if (window.CosmeticElements) {
            window.CosmeticElements.populate(cubeGroup, FACES, CUBE_SIZE, HALF_SIZE, MIN_TILE_COORD, MAX_TILE_COORD);
        }
    }

    // ============ LEVEL DESIGNS LOADING ============
    async function loadLevelDesigns() {
        try {
            const response = await fetch('level_designs.json', { cache: 'no-store' });
            LEVEL_DESIGNS = await response.json();
            designsLoaded = true;
            return true;
        } catch (error) {
            // level_designs.json is optional - empty object fallback is fine
            console.warn('level_designs.json not loaded (optional):', error.message);
            LEVEL_DESIGNS = {};
            designsLoaded = true;
            return true;
        }
    }

    // Get preset level design for a given level number, or null if none exists
    function getLevelDesign(levelNum) {
        const key = String(levelNum);
        if (LEVEL_DESIGNS && LEVEL_DESIGNS[key]) {
            return LEVEL_DESIGNS[key];
        }
        return null;
    }

    async function init() {
        await loadLevelConfigs();
        await loadCampaignRouting();
        await loadLevelDesigns();
        await loadTownDialogue();
        await loadGrassTexture();
        
        // Initialize day/night state (starts as night so first dialog toggle brings day)
        isNightTime = true;

        scene = new THREE.Scene();
        
        // Initialize procedural day/night sky background
        const skyTexture = ProceduralSky.init();
        scene.background = skyTexture;

        camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
        camera.position.set(0, 5, 10);

        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        document.getElementById('scene-container').appendChild(renderer.domElement);

        const ambientLight = new THREE.AmbientLight(0xf5f0e6, 0.7);
        scene.add(ambientLight);
        const directionalLight = new THREE.DirectionalLight(0xfffaf0, 0.5);
        directionalLight.position.set(5, 10, 7);
        scene.add(directionalLight);
        const backLight = new THREE.DirectionalLight(0xe8e0d0, 0.2);
        backLight.position.set(-5, -5, -5);
        scene.add(backLight);

        createCube();
        setupKeyboardControls();
        setupCubeRotation();
        setupTapNavigation();
        setupDoubleClickWizardAbility();
        setupSwitchCharacterButton();
        setupMultiSelectButton();
        setupTurnBasedMode();
        setupGameModeSelection();
        setupMultiplayer();
        setupContextMenu();
        setupCrossGameSwitchShortcut();
        window.addEventListener('resize', onResize);

        // Only setup level immediately if not waiting for multiplayer snapshot
        if (!deferInitialLevelSetup) {
            setupLevel(currentLevel);
        }
        updateLevelDisplay();
        setupHeaderMenu();
        setupLandscapeMode();
        setupFullscreen();

        animate();
    }
    
    // ============ FULLSCREEN SETUP ============
    function setupFullscreen() {
        const fullscreenBtn = document.getElementById('fullscreen-btn');
        const fullscreenBtnFloating = document.getElementById('fullscreen-btn-floating');
        
        // Check if fullscreen API is supported
        const fullscreenEnabled = document.fullscreenEnabled || 
                                   document.webkitFullscreenEnabled || 
                                   document.documentElement.requestFullscreen || 
                                   document.documentElement.webkitRequestFullscreen;
        
        // If fullscreen is not supported (e.g., iOS Safari), hide the buttons
        if (!fullscreenEnabled) {
            console.log('Fullscreen API not supported on this device/browser');
            if (fullscreenBtn) fullscreenBtn.style.display = 'none';
            if (fullscreenBtnFloating) fullscreenBtnFloating.style.display = 'none';
            return;
        }
        
        function toggleFullscreen() {
            if (!document.fullscreenElement && !document.webkitFullscreenElement) {
                // Enter fullscreen
                const elem = document.documentElement;
                const requestMethod = elem.requestFullscreen || elem.webkitRequestFullscreen;
                if (requestMethod) {
                    requestMethod.call(elem).then(() => {
                        console.log('Entered fullscreen');
                    }).catch((err) => {
                        console.warn('Failed to enter fullscreen:', err.message);
                        // Some browsers require user gesture - the click should satisfy this
                    });
                }
            } else {
                // Exit fullscreen
                const exitMethod = document.exitFullscreen || document.webkitExitFullscreen;
                if (exitMethod) {
                    exitMethod.call(document).catch((err) => {
                        console.warn('Failed to exit fullscreen:', err.message);
                    });
                }
            }
        }
        
        function updateFullscreenIcon() {
            const isFullscreen = document.fullscreenElement || document.webkitFullscreenElement;
            // Use different icons for fullscreen vs normal mode
            const icon = isFullscreen ? '⛶' : '⛶'; // Same icon but could change if desired
            const title = isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen';
            if (fullscreenBtn) {
                fullscreenBtn.textContent = icon;
                fullscreenBtn.title = title;
            }
            if (fullscreenBtnFloating) {
                fullscreenBtnFloating.textContent = icon;
                fullscreenBtnFloating.title = title;
            }
        }
        
        if (fullscreenBtn) {
            fullscreenBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFullscreen();
            });
            fullscreenBtn.title = 'Enter Fullscreen';
        }
        
        if (fullscreenBtnFloating) {
            fullscreenBtnFloating.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFullscreen();
            });
            fullscreenBtnFloating.title = 'Enter Fullscreen';
        }
        
        // Listen for fullscreen changes
        document.addEventListener('fullscreenchange', updateFullscreenIcon);
        document.addEventListener('webkitfullscreenchange', updateFullscreenIcon);
        
        // Initial state check
        updateFullscreenIcon();
    }
    
    // ============ LANDSCAPE MODE SETUP ============
    function setupLandscapeMode() {
        const menuBtnFloating = document.getElementById('menu-btn-floating');
        const endTurnBtnSidebar = document.getElementById('end-turn-btn-sidebar');
        const contextMenu = document.getElementById('context-menu');
        const originalEndTurnBtn = document.getElementById('end-turn-btn');
        
        if (!menuBtnFloating || !endTurnBtnSidebar) return;
        
        // Floating menu button - mirrors the original menu button behavior
        menuBtnFloating.addEventListener('click', (e) => {
            e.stopPropagation();
            
            // Check for cheat activation (same as original menu)
            if (typeof checkCheatActivation === 'function' && checkCheatActivation()) {
                return;
            }
            
            if (contextMenu) {
                contextMenu.classList.toggle('hidden');
                // Add landscape class for positioning
                contextMenu.classList.add('landscape-menu');
            }
        });
        
        // Sidebar end turn button - mirrors the original end turn button
        endTurnBtnSidebar.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            endPlayerTurn();
        });
        
        endTurnBtnSidebar.addEventListener('touchend', (e) => {
            e.preventDefault();
            e.stopPropagation();
            endPlayerTurn();
        });
        
        // Sync sidebar button state with original button
        function syncEndTurnButtons() {
            if (originalEndTurnBtn && endTurnBtnSidebar) {
                endTurnBtnSidebar.textContent = originalEndTurnBtn.textContent;
                endTurnBtnSidebar.className = originalEndTurnBtn.className;
                // Maintain display based on CSS media queries
            }
        }
        
        // Observer to sync button states
        if (originalEndTurnBtn) {
            const observer = new MutationObserver(syncEndTurnButtons);
            observer.observe(originalEndTurnBtn, { 
                attributes: true, 
                childList: true, 
                characterData: true,
                subtree: true
            });
        }
        
        // Handle orientation changes to update context menu positioning
        function handleOrientationChange() {
            if (contextMenu) {
                const isLandscape = window.matchMedia('(orientation: landscape)').matches;
                if (isLandscape) {
                    // Remove landscape-menu class when menu closes to reset for next open
                    if (contextMenu.classList.contains('hidden')) {
                        contextMenu.classList.remove('landscape-menu');
                    }
                } else {
                    contextMenu.classList.remove('landscape-menu');
                }
            }
        }
        
        window.matchMedia('(orientation: landscape)').addEventListener('change', handleOrientationChange);
        
        // Close context menu when clicking elsewhere (same as header menu)
        document.addEventListener('click', () => {
            if (contextMenu) {
                contextMenu.classList.add('hidden');
                contextMenu.classList.remove('landscape-menu');
            }
        });
    }
    
    // ============ CONTEXT MENU SETUP ============
    function setupContextMenu() {
        if (!window.ContextMenuModule) {
            console.warn('ContextMenuModule not loaded');
            return;
        }
        
        // Initialize the context menu element
        window.ContextMenuModule.init();
        
        // Set up the action handler for context menu choices
        window.ContextMenuModule.setActionHandler((action, contextData) => {
            handleContextMenuAction(action, contextData);
        });
    }
    
    // ============ WIZARD TILE CONTEXT MENU ============
    // Shows when a wizard clicks a tile that is valid for both movement AND cube creation
    function showWizardTileContextMenu(event, faceName, tileU, tileV, controlledEntity, controlledKey) {
        if (!window.ContextMenuModule) return;
        
        // Close any existing context menu
        window.ContextMenuModule.close();
        
        // Build options
        const options = [
            { label: 'Move Here', action: 'wizard_move', icon: '🚶' },
            { label: 'Create Cube', action: 'wizard_cube', icon: '🧊' },
            { label: 'Cancel', action: 'wizard_cancel', icon: '✖' }
        ];
        
        // Show menu at click position
        window.ContextMenuModule.show(event.clientX, event.clientY, options, {
            sourceEntity: controlledEntity,
            sourceKey: controlledKey,
            targetFace: faceName,
            targetU: tileU,
            targetV: tileV
        });
    }
    
    // Check if a tile is valid for wizard cube creation
    // (same face, not occupied by cube or unit)
    function canWizardCreateCubeAt(entity, faceName, tileU, tileV) {
        if (!entity || !entity.unitClass.canCreateCubes) return false;
        if (entity.face !== faceName) return false;
        if (hasBuildingCube(faceName, tileU, tileV)) return false;
        if (isTileOccupiedBySprite(faceName, tileU, tileV, null)) return false;
        return true;
    }
    
    // Check if a tile is reachable for movement by the controlled unit
    function isTileReachableForMovement(faceName, tileU, tileV) {
        if (!currentReachableSet) return false;
        const key = tileKey(faceName, tileU, tileV);
        return currentReachableSet.has(key);
    }
    
    function showHealerContextMenu(event, sourceEntity, sourceKey, targetEntity, targetKey) {
        if (!window.ContextMenuModule) return;
        
        // Close any existing context menu
        window.ContextMenuModule.close();
        
        // Build options
        const options = [
            { label: 'Select Unit', action: 'select', icon: '👆' },
        ];
        
        // Only show Heal option if:
        // 1. Target needs healing
        // 2. Healer hasn't already acted this turn (in turn-based mode)
        const canHealThisTurn = !turnBasedMode || !actionTakenThisTurn[sourceKey];
        if (targetEntity.currentHP < targetEntity.maxHP) {
            if (canHealThisTurn) {
                options.push({ label: 'Heal Unit', action: 'heal', icon: '💚' });
            } else {
                // Show disabled option so players understand why they can't heal
                options.push({ label: 'Heal Unit (Used)', action: 'heal', icon: '💚', disabled: true });
            }
        }
        
        // Show menu at click position
        window.ContextMenuModule.show(event.clientX, event.clientY, options, {
            sourceEntity: sourceEntity,
            sourceKey: sourceKey,
            targetEntity: targetEntity,
            targetKey: targetKey
        });
    }
    
    function handleContextMenuAction(action, contextData) {
        const { sourceEntity, sourceKey, targetEntity, targetKey, targetFace, targetU, targetV } = contextData;
        
        if (action === 'select') {
            // Switch control to the target unit
            cancelCurrentNavigation();
            controlledCharacter = targetKey;
            initializeCameraForCharacter();
            createSwitchEffect();
            updateSwitchButtonState();
            updateUnitFooterSelection();
            // Show movement range for newly selected unit
            showMoveRangeForControlled();
        } else if (action === 'wizard_move') {
            // Move wizard to the tile
            if (targetFace !== undefined && targetU !== undefined && targetV !== undefined) {
                startNavigationForControlled(targetFace, targetU, targetV, { useCachedReachability: true });
            }
        } else if (action === 'wizard_cube') {
            // Create cube at the tile
            if (targetFace !== undefined && targetU !== undefined && targetV !== undefined) {
                // Verify the wizard can still create a cube (hasn't acted, tile still valid)
                if (turnBasedMode && !canPlayerAct()) return;
                if (!canWizardCreateCubeAt(sourceEntity, targetFace, targetU, targetV)) return;
                
                createWizardCube(targetFace, targetU, targetV);
                if (turnBasedMode) markActionTaken();
            }
        } else if (action === 'wizard_cancel') {
            // Do nothing, menu will close automatically
        } else if (action === 'heal') {
            // Check if we can act
            if (turnBasedMode && !canPlayerAct()) return;
            
            const fromU = Math.round(sourceEntity.u);
            const fromV = Math.round(sourceEntity.v);
            const toU = Math.round(targetEntity.u);
            const toV = Math.round(targetEntity.v);
            
            // Don't heal self
            if (fromU === toU && fromV === toV) return;
            
            // Only heal if target needs healing
            if (targetEntity.currentHP < targetEntity.maxHP) {
                // Use actual team of source entity (fixes bug where red healer couldn't heal red team)
                createHealProjectile(sourceEntity.face, fromU, fromV, targetEntity.face, toU, toV, isOnBlueTeam(sourceEntity), sourceEntity.unitClass);
                if (turnBasedMode) markActionTaken();
            }
        }
    }
    
    // ============ MULTIPLAYER SETUP ============
    function setupMultiplayer() {
        const mpBtn = document.getElementById('mp-btn');
        if (!mpBtn) return;
        
        // Use early-detected URL params for MP join
        const mpParam = _mpUrlParams.get('mp');
        const sideParam = mpJoinSide;
        
        // Parse lvl from URL for multiplayer join
        const mpJoinLvlParam = _mpUrlParams.get('lvl');
        const mpJoinLevelFromUrl = mpJoinLvlParam ? parseInt(mpJoinLvlParam, 10) : NaN;
        
        if (mpParam && (sideParam === 'blue' || sideParam === 'red')) {
            // Join existing session
            multiplayerEnabled = true;
            mpGameId = mpParam;
            mpSide = sideParam;
            turnBasedMode = true;
            
            // Set current level from URL if valid (will be overwritten by snapshot, but good for initial state)
            if (Number.isFinite(mpJoinLevelFromUrl) && mpJoinLevelFromUrl >= 0) {
                currentLevel = mpJoinLevelFromUrl;
                console.log('[MP JOIN] Setting initial level from URL:', currentLevel);
            }
            
            // Defer initial level setup - wait for snapshot to provide the correct level
            if (sideParam === 'red') {
                deferInitialLevelSetup = true;
                mpWaitingForInitialSnapshot = true;
            }
            
            // Mark game mode as selected (dialog already skipped in setupGameModeSelection)
            gameModeSelected = true;
            
            // Hide turn mode toggle
            const turnContainer = document.getElementById('turn-mode-container');
            if (turnContainer) turnContainer.style.display = 'none';
            
            // Force turn-based mode toggle
            const toggle = document.getElementById('turn-mode-toggle');
            if (toggle) {
                toggle.checked = true;
                toggle.disabled = true;
            }
            
            // Show end turn button
            const endTurnBtn = document.getElementById('end-turn-btn');
            if (endTurnBtn) endTurnBtn.style.display = 'block';
            
            // Hide multi-select (turn-based only)
            const multiSelectBtn = document.getElementById('multi-select-btn');
            if (multiSelectBtn) multiSelectBtn.style.display = 'none';
            
            // Initialize GunDB and subscribe
            initGunDB();
            setupMpDebugOverlay();
            subscribeToMultiplayerState();
            
            updateMpStatus();
            mpBtn.classList.add('active');
        }
        
        mpBtn.addEventListener('click', handleMpButtonClick);
        mpBtn.addEventListener('touchend', (e) => {
            e.preventDefault();
            handleMpButtonClick();
        });
    }
    
    function handleMpButtonClick() {
        if (!multiplayerEnabled) {
            // Start hosting a new session
            startMultiplayerHost();
        } else {
            // Copy invite link
            copyInviteLink();
        }
    }
    
    function startMultiplayerHost() {
        multiplayerEnabled = true;
        mpSide = 'blue';
        mpGameId = generateMpGameId();
        mpSeq = 0;
        lastAppliedSeq = -1;
        
        // Force turn-based mode
        turnBasedMode = true;
        isPlayerTurn = true;
        
        // Hide turn mode toggle
        const turnContainer = document.getElementById('turn-mode-container');
        if (turnContainer) turnContainer.style.display = 'none';
        
        const toggle = document.getElementById('turn-mode-toggle');
        if (toggle) {
            toggle.checked = true;
            toggle.disabled = true;
        }
        
        // Show end turn button
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) {
            endTurnBtn.style.display = 'block';
            endTurnBtn.textContent = 'End Turn';
            endTurnBtn.classList.remove('disabled');
        }
        
        // Hide multi-select
        const multiSelectBtn = document.getElementById('multi-select-btn');
        if (multiSelectBtn) multiSelectBtn.style.display = 'none';
        
        // Update URL without reload
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.set('mp', mpGameId);
        newUrl.searchParams.set('side', 'blue');
        newUrl.searchParams.set('lvl', String(currentLevel));
        window.history.replaceState({}, '', newUrl.toString());
        
        // Initialize GunDB
        initGunDB();
        setupMpDebugOverlay();
        subscribeToMultiplayerState();
        
        // Publish initial snapshot (only blue host publishes on load)
        if (mpSide === 'blue') {
            publishMultiplayerSnapshot();
        }
        
        // Show QR code modal with invite link
        showQRCodeModal();
        
        updateMpStatus();
        
        const mpBtn = document.getElementById('mp-btn');
        if (mpBtn) mpBtn.classList.add('active');
    }
    
    // generateMpGameId moved to pure.js
    const generateMpGameId = window.Pure.generateMpGameId;
    
    function copyInviteLink() {
        const inviteUrl = new URL(window.location.href);
        inviteUrl.searchParams.set('mp', mpGameId);
        inviteUrl.searchParams.set('side', mpSide === 'blue' ? 'red' : 'blue');
        inviteUrl.searchParams.set('lvl', String(currentLevel));
        
        navigator.clipboard.writeText(inviteUrl.toString()).then(() => {
            console.log('Invite link copied:', inviteUrl.toString());
        }).catch(err => {
            console.error('Failed to copy invite link:', err);
            prompt('Copy this invite link:', inviteUrl.toString());
        });
    }
    
    function getInviteUrl() {
        const inviteUrl = new URL(window.location.href);
        inviteUrl.searchParams.set('mp', mpGameId);
        inviteUrl.searchParams.set('side', mpSide === 'blue' ? 'red' : 'blue');
        inviteUrl.searchParams.set('lvl', String(currentLevel));
        return inviteUrl.toString();
    }
    
    function showQRCodeModal() {
        const inviteUrl = getInviteUrl();
        
        // Create modal overlay
        const modal = document.createElement('div');
        modal.id = 'qr-modal';
        modal.innerHTML = `
            <div class="qr-modal-content">
                <h2 class="qr-title">📱 Invite Player</h2>
                <p class="qr-instructions">Scan this QR code with your opponent's phone to join the game</p>
                <div class="qr-code-container">
                    <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(inviteUrl)}" 
                         alt="QR Code" class="qr-code-img">
                </div>
                <p class="qr-or">— or —</p>
                <label class="qr-url-label">Copy this link and send it to your opponent:</label>
                <input type="text" class="qr-url-input" readonly value="${inviteUrl}">
                <p class="qr-url-hint">Tip: long-press to copy</p>
                <button class="qr-ok-btn">OK, Got it!</button>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        const urlInput = modal.querySelector('.qr-url-input');
        
        // Auto-select URL when modal opens
        requestAnimationFrame(() => {
            if (urlInput) {
                urlInput.focus();
                urlInput.setSelectionRange(0, urlInput.value.length);
            }
        });
        
        // Select all on click/tap
        urlInput.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
        });
        urlInput.addEventListener('click', (e) => {
            e.stopPropagation();
            urlInput.focus();
            urlInput.setSelectionRange(0, urlInput.value.length);
        });
        urlInput.addEventListener('focus', () => {
            urlInput.setSelectionRange(0, urlInput.value.length);
        });
        
        // OK button handler
        modal.querySelector('.qr-ok-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            closeQRCodeModal();
        });
        
        // Click outside to close
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeQRCodeModal();
            }
        });
    }
    
    function closeQRCodeModal() {
        const modal = document.getElementById('qr-modal');
        if (modal) {
            modal.remove();
        }
    }
    
    function initGunDB() {
        if (gun) return; // Already initialized
        const peersString = GUN_PEERS.join(', ');
        console.log('GunDB: init peers=' + peersString);
        gun = Gun({ peers: GUN_PEERS });
        console.log('GunDB: connect attempt peers=' + peersString);
        stateRef = gun.get('cubewalker').get(mpGameId).get('state');
        mpConnected = true;
        console.log('GunDB: initialized successfully');
    }
    
    // Helper to parse snapshot from data (handles blob, snapshotJson, and legacy snapshot)
    function parseSnapshotFromData(data) {
        if (!data) return null;
        
        // New atomic blob format (preferred)
        if (data.blob) {
            try {
                const payload = JSON.parse(data.blob);
                if (payload.seq === undefined || !payload.snapshotJson) {
                    console.warn('[MP] Blob missing seq or snapshotJson');
                    return null;
                }
                const snapshot = JSON.parse(payload.snapshotJson);
                console.log('[MP] Parsed blob, seq:', payload.seq, 'snapshotJson length:', payload.snapshotJson.length);
                return { seq: payload.seq, by: payload.by, snapshot: snapshot };
            } catch (e) {
                console.error('[MP] Failed to parse blob:', e.message);
                return null;
            }
        }
        
        // Fallback: old format with separate seq + snapshotJson fields
        if (data.seq === undefined) return null;
        
        let snapshot = null;
        
        // Try snapshotJson first (new format)
        if (data.snapshotJson) {
            try {
                snapshot = JSON.parse(data.snapshotJson);
                console.log('[MP] Parsed snapshotJson, length:', data.snapshotJson.length);
            } catch (e) {
                console.error('[MP] Failed to parse snapshotJson:', e.message);
                return null;
            }
        } 
        // Fallback to legacy snapshot object
        else if (data.snapshot) {
            snapshot = data.snapshot;
            console.log('[MP] Using legacy snapshot object');
        }
        
        return snapshot;
    }
    
    // Apply snapshot and clear waiting state if needed
    function applySnapshotAndClearWaiting(snapshot, seq, source, by = null) {
        if (!snapshot) return false;
        
        // Determine if we should preserve camera (all updates AFTER initial snapshot)
        const preserveCamera = !mpWaitingForInitialSnapshot;
        const isInitial = mpWaitingForInitialSnapshot || source === 'Initial snapshot';
        console.log('GunDB: applied snapshot seq=' + seq + ' turn=' + (snapshot.isPlayerTurn ? 'blue' : 'red') + ' units=' + (snapshot.units ? snapshot.units.length : 0));
        console.log(`[MP APPLY] preserveCamera=${preserveCamera ? "Y" : "N"} isInitial=${isInitial ? "Y" : "N"}`);
        
        lastAppliedSeq = seq;
        mpLastAppliedSeq = seq;
        mpSeq = seq;
        applyMultiplayerSnapshot(snapshot, { preserveCamera, isInitial, by });
        
        console.log('[MP] ' + source + ' applied, seq:', seq);
        
        if (mpWaitingForInitialSnapshot) {
            deferInitialLevelSetup = false;
            mpWaitingForInitialSnapshot = false;
            updateLevelDisplay();
            console.log('[MP] Initial snapshot applied, sync complete');
            stopJoinRetryWatchdog();
        }
        
        return true;
    }
    
    // Join retry watchdog for red side
    function startJoinRetryWatchdog() {
        if (mpJoinRetryInterval) return;
        if (mpSide !== 'red') return;
        
        mpJoinRetryCount = 0;
        console.log('[MP] Starting join retry watchdog');
        
        mpJoinRetryInterval = setInterval(() => {
            if (!mpWaitingForInitialSnapshot) {
                stopJoinRetryWatchdog();
                return;
            }
            
            mpJoinRetryCount++;
            console.log('GunDB: join retry attempt ' + mpJoinRetryCount + ' of ' + MP_JOIN_RETRY_MAX);
            
            if (mpJoinRetryCount >= MP_JOIN_RETRY_MAX) {
                console.warn('[MP] Join retry max reached, giving up');
                stopJoinRetryWatchdog();
                return;
            }
            
            // Try to fetch snapshot again
            if (stateRef) {
                stateRef.once((data) => {
                    if (!mpWaitingForInitialSnapshot) return; // Already got it
                    
                    console.log('[MP] Retry once() received data:', data ? 'yes' : 'no');
                    
                    if (!data || data.seq === undefined) {
                        console.warn('[MP] Retry: no valid data');
                        return;
                    }
                    
                    const parsed = parseSnapshotFromData(data);
                    if (!parsed) {
                        console.warn('[MP] Retry: state update missing snapshot', data);
                        return;
                    }
                    
                    if (parsed.seq > lastAppliedSeq) {
                        lastAppliedSeq = parsed.seq - 1; // Allow this one to apply
                        applySnapshotAndClearWaiting(parsed.snapshot, parsed.seq, 'Retry snapshot');
                    }
                });
            }
        }, MP_JOIN_RETRY_MS);
    }
    
    function stopJoinRetryWatchdog() {
        if (mpJoinRetryInterval) {
            clearInterval(mpJoinRetryInterval);
            mpJoinRetryInterval = null;
            console.log('[MP] Join retry watchdog stopped');
        }
    }
    
    // Reset multiplayer state when switching back to singleplayer
    // Prevents sticky multiplayerEnabled from disabling CPU AI
    function resetMultiplayerState(reason = '') {
        console.log('[MP] resetMultiplayerState called, reason:', reason);
        
        // Stop any pending retry watchdog
        stopJoinRetryWatchdog();
        
        // Clear core MP flags
        multiplayerEnabled = false;
        mpGameId = null;
        mpSide = null;
        mpSeq = 0;
        lastAppliedSeq = -1;
        mpLastAppliedSeq = -1;
        mpConnected = false;
        mpWaitingForInitialSnapshot = false;
        deferInitialLevelSetup = false;
        applyingRemoteSnapshot = false;
        mpReplayKeys.clear();
        
        // Clear GunDB references (do not call gun.off() - just null the refs)
        stateRef = null;
        gun = null;
        
        // Hide MP debug overlay
        hideMpDebugOverlay();
        
        // Update MP status display
        updateMpStatus();
        
        // Reset End Turn button to normal state
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) {
            endTurnBtn.textContent = 'End Turn';
            endTurnBtn.classList.remove('disabled');
        }
        
        // Remove 'active' class from MP button
        const mpBtn = document.getElementById('mp-btn');
        if (mpBtn) {
            mpBtn.classList.remove('active');
        }
    }
    
    function subscribeToMultiplayerState() {
        if (!stateRef) return;
        
        const gunPath = 'cubewalker/' + mpGameId + '/state';
        console.log('GunDB: subscribe path=' + gunPath);
        console.log('[MP] Subscribing to multiplayer state, side:', mpSide);
        
        // First, load latest state if joining as red
        if (mpSide === 'red') {
            stateRef.once((data) => {
                console.log('[MP] Red once() callback, data:', data ? 'received' : 'null');
                
                if (!data || data.seq === undefined) {
                    console.warn('[MP] Red once(): no valid data, waiting for on() or retry');
                    return;
                }
                
                const parsed = parseSnapshotFromData(data);
                if (!parsed) {
                    console.warn('[MP] Red once(): state update missing snapshot', data);
                    return;
                }
                
                console.log('[MP] Loading initial state, seq:', parsed.seq);
                lastAppliedSeq = parsed.seq - 1; // Allow this one to apply
                applySnapshotAndClearWaiting(parsed.snapshot, parsed.seq, 'Initial snapshot');
            });
            
            // Start retry watchdog in case once() fails or returns empty
            startJoinRetryWatchdog();
        }
        
        // Subscribe to updates
        stateRef.on((data) => {
            console.log('[MP] on() callback, data:', data ? 'received' : 'null');
            
            // Parse using blob-aware parser
            const parsed = parseSnapshotFromData(data);
            if (!parsed) {
                console.warn('GunDB: on() - state update missing valid snapshot');
                return;
            }
            
            const { seq, by, snapshot } = parsed;
            const payloadBytes = data && data.blob ? data.blob.length : 0;
            console.log('GunDB: received payload bytes=' + payloadBytes + ' by=' + by + ' seq=' + seq);
            
            if (seq <= lastAppliedSeq) {
                console.log('GunDB: [MP] on(): seq', seq, 'already applied (last:', lastAppliedSeq, ')');
                return;
            }
            
            if (by === mpSide) {
                console.log('GunDB: [MP] on(): ignoring own write, seq:', seq);
                return;
            }
            
            console.log('GunDB: Received state update, seq:', seq, 'by:', by);
            applySnapshotAndClearWaiting(snapshot, seq, 'State update', by);
        });
        
        // For blue side joining (host reconnecting), also load latest state
        if (mpSide === 'blue') {
            stateRef.once((data) => {
                console.log('[MP] Blue once() callback, data:', data ? 'received' : 'null');
                
                if (!data || data.seq === undefined) {
                    console.log('[MP] Blue once(): no saved state');
                    return;
                }
                
                const parsed = parseSnapshotFromData(data);
                if (!parsed) {
                    console.warn('[MP] Blue once(): state update missing snapshot', data);
                    return;
                }
                
                if (parsed.seq > lastAppliedSeq) {
                    console.log('[MP] Host loading saved state, seq:', parsed.seq);
                    lastAppliedSeq = parsed.seq - 1;
                    applySnapshotAndClearWaiting(parsed.snapshot, parsed.seq, 'Host saved state');
                }
            });
        }
    }
    
    function updateMpStatus() {
        const statusElem = document.getElementById('mp-status');
        if (!statusElem) return;
        
        if (!multiplayerEnabled) {
            statusElem.textContent = 'MP: off';
        } else if (mpGameId) {
            const shortId = mpGameId.substring(0, 8);
            if (mpWaitingForInitialSnapshot) {
                statusElem.textContent = 'MP: ' + shortId + ' (' + mpSide + ', syncing...)';
            } else {
                statusElem.textContent = 'MP: ' + shortId + ' (' + mpSide + ')';
            }
        }
    }
    
    // ============ MULTIPLAYER SNAPSHOT EXPORT ============
    // Pure serializer - does NOT mutate any entity or navigation state.
    // All position commits happen in commitAllMovementForMultiplayerSnapshot() before calling this.
    function sanitizeSnapshotFace(face, fallback = '+Z') {
        if (face && FACES[face]) return face;
        if (fallback && FACES[fallback]) return fallback;
        return '+Z';
    }
    
    function sanitizeSnapshotCoord(value, fallback = 0) {
        const numericValue = Number(value);
        const base = Number.isFinite(numericValue) ? Math.round(numericValue) : Math.round(Number(fallback) || 0);
        return Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, base));
    }
    
    function sanitizeSnapshotUnitData(rawEntity = {}) {
        const face = sanitizeSnapshotFace(rawEntity.face, rawEntity.gridFace);
        const u = sanitizeSnapshotCoord(rawEntity.u, rawEntity.gridU);
        const v = sanitizeSnapshotCoord(rawEntity.v, rawEntity.gridV);
        const gridFace = sanitizeSnapshotFace(rawEntity.gridFace, face);
        const gridU = sanitizeSnapshotCoord(rawEntity.gridU, u);
        const gridV = sanitizeSnapshotCoord(rawEntity.gridV, v);
        const facingAngle = Number(rawEntity.facingAngle);
        
        return {
            face,
            u,
            v,
            gridFace,
            gridU,
            gridV,
            facingAngle: Number.isFinite(facingAngle) ? facingAngle : 0
        };
    }
    
    function exportMultiplayerSnapshot() {
        // Build snapshot using live positions (not stale grid positions)
        const snapshot = {
            version: 1,
            currentLevel: currentLevel,
            cubeSize: CUBE_SIZE,
            isPlayerTurn: isPlayerTurn,
            halfTurnCounter: halfTurnCounter,
            turnCounter: turnCounter,
            stepsTakenThisTurn: JSON.parse(JSON.stringify(stepsTakenThisTurn)),
            actionTakenThisTurn: JSON.parse(JSON.stringify(actionTakenThisTurn)),
            units: allUnits.map(({ entity, key }) => {
                // Always sanitize position for serialization to avoid invalid load states.
                const snapFace = sanitizeSnapshotFace(entity.face, entity.gridFace);
                const snapU = sanitizeSnapshotCoord(entity.u, entity.gridU);
                const snapV = sanitizeSnapshotCoord(entity.v, entity.gridV);
                return {
                    key: key,
                    entity: {
                        unitClassName: entity.unitClass.name,
                        meshType: entity.meshType,
                        isBlueTeam: entity.isBlueTeam,
                        face: snapFace,
                        u: snapU,
                        v: snapV,
                        gridFace: snapFace,
                        gridU: snapU,
                        gridV: snapV,
                        currentHP: entity.currentHP,
                        maxHP: entity.maxHP,
                        attackPower: entity.attackPower,
                        facingAngle: entity.facingAngle
                    }
                };
            }),
            buildingCubes: buildingCubes.map(c => ({
                face: c.face,
                u: c.u,
                v: c.v
            })),
            wizardCubes: wizardCubes.map(c => ({
                face: c.face,
                u: c.u,
                v: c.v,
                createdAtHalfTurn: c.createdAtHalfTurn,
                createdDuringPlayerTurn: c.createdDuringPlayerTurn
            })),
            playerCoins: playerCoins,
            playerBooks: playerBooks,
            playerBookInventory: [...playerBookInventory],
            selectedBookType: selectedBookType
        };
        
        return snapshot;
    }
    
    // ============ MULTIPLAYER SNAPSHOT APPLY ============
    function applyMultiplayerSnapshot(snapshot, opts = {}) {
        if (!snapshot || snapshot.version !== 1) {
            console.warn('[MP] Invalid snapshot version');
            return;
        }
        
        // Debug log: compact summary of incoming snapshot content
        const incomingCtrlUnit = snapshot.units && snapshot.units.length > 0 ? snapshot.units[0] : null;
        const ctrlSummary = incomingCtrlUnit 
            ? `unit0:${incomingCtrlUnit.entity.face}/${incomingCtrlUnit.entity.gridU}/${incomingCtrlUnit.entity.gridV}`
            : 'unit0:none';
        console.log(`[MP APPLY] lvl=${snapshot.currentLevel} turn=${snapshot.isPlayerTurn?'blue':'red'} ${ctrlSummary} units=${snapshot.units?.length || 0}`);
        
        // Track if it was already local turn BEFORE applying snapshot
        const wasLocalTurnBefore = isLocalTurn();
        
        applyingRemoteSnapshot = true;
        
        // Ensure gameModeSelected is true to prevent any mode dialog / level 0 reset
        gameModeSelected = true;
        
        try {
            // Force turn-based mode
            turnBasedMode = true;
            
            // Apply game state - use snapshot level, do NOT reset to 0
            currentLevel = snapshot.currentLevel;
            isPlayerTurn = snapshot.isPlayerTurn;
            halfTurnCounter = snapshot.halfTurnCounter;
            turnCounter = snapshot.turnCounter || 0;
            stepsTakenThisTurn = snapshot.stepsTakenThisTurn || {};
            actionTakenThisTurn = snapshot.actionTakenThisTurn || {};
            playerCoins = snapshot.playerCoins || 0;
            playerBooks = snapshot.playerBooks || 0;
            // Restore book inventory if present in snapshot
            playerBookInventory.length = 0;
            if (snapshot.playerBookInventory && Array.isArray(snapshot.playerBookInventory)) {
                snapshot.playerBookInventory.forEach(b => playerBookInventory.push(b));
            }
            selectedBookType = snapshot.selectedBookType || null;
            
            // Update size constants
            if (snapshot.cubeSize && snapshot.cubeSize !== CUBE_SIZE) {
                updateSizeConstants(snapshot.cubeSize);
            }
            
            // Rebuild scene from snapshot
            rebuildCubeFromSnapshot(snapshot, { preserveCamera: !!opts.preserveCamera });
            
            // Update UI
            updateLevelDisplay();
            updateCoinDisplay();
            updateBookDisplay();
            updateMpEndTurnButton();
            updateMpStatus();
            
            // Show movement range if it's our turn
            if (isLocalTurn()) {
                showMoveRangeForControlled();
                
                // Show "YOUR TURN" overlay if local turn just started (wasn't local before, now is)
                if (!wasLocalTurnBefore && !opts.isInitial) {
                    showYourTurnOverlay();
                }
            } else {
                clearMoveRangeOverlays();
            }
            
        } finally {
            applyingRemoteSnapshot = false;
        }
    }
    
    function rebuildCubeFromSnapshot(snapshot, opts = {}) {
        // Clear all arrays
        faceMeshes = [];
        tileMaterials = [];
        wizardCubes = [];
        items = [];
        projectiles = [];
        routeMarkers.length = 0;
        resetLevelCompleteDialogState();
        selectionAura = null;
        
        // Clear merchants (disabled in multiplayer)
        if (merchantMesh) {
            cubeGroup.remove(merchantMesh);
            merchantMesh = null;
        }
        merchant = null;
        if (naiMerchantMesh) {
            cubeGroup.remove(naiMerchantMesh);
            naiMerchantMesh = null;
        }
        naiMerchant = null;
        
        // Clear unit meshes
        Object.keys(unitMeshes).forEach(key => {
            if (unitMeshes[key] && unitMeshes[key].parent) {
                unitMeshes[key].parent.remove(unitMeshes[key]);
            }
            delete unitMeshes[key];
        });
        // Clear book indicator meshes
        Object.keys(bookIndicatorMeshes).forEach(key => {
            if (bookIndicatorMeshes[key] && bookIndicatorMeshes[key].parent) {
                bookIndicatorMeshes[key].parent.remove(bookIndicatorMeshes[key]);
            }
            delete bookIndicatorMeshes[key];
        });
        Object.keys(tileMarkers).forEach(key => delete tileMarkers[key]);
        Object.keys(healthBars).forEach(key => {
            if (healthBars[key] && healthBars[key].parent) {
                healthBars[key].parent.remove(healthBars[key]);
            }
            delete healthBars[key];
        });
        Object.keys(moveCounters).forEach(key => {
            if (moveCounters[key] && moveCounters[key].parent) {
                moveCounters[key].parent.remove(moveCounters[key]);
            }
            delete moveCounters[key];
        });
        
        // Clear building cubes meshes
        buildingCubes.forEach(c => {
            if (c.mesh && c.mesh.parent) {
                c.mesh.parent.remove(c.mesh);
            }
        });
        buildingCubes = [];
        
        // Remove all children from cube group
        while (cubeGroup.children.length > 0) {
            const child = cubeGroup.children[0];
            cubeGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(m => m.dispose());
                } else {
                    child.material.dispose();
                }
            }
        }
        
        // Rebuild cube geometry
        createCubeGeometry();
        
        // Rebuild building cubes from snapshot
        loadBuildingCubeTexture().then(() => {
            const buildingColors = [0x3a3a3a, 0x4a4a4a, 0x5a5a5a, 0x2a2a2a];
            snapshot.buildingCubes.forEach((cubeData, idx) => {
                const color = buildingColors[idx % buildingColors.length];
                const materials = createBuildingCubeMaterials(color);
                const geometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
                const cube = new THREE.Mesh(geometry, materials);
                
                const faceData = FACES[cubeData.face];
                const pos = getWorldPosition(cubeData.face, cubeData.u, cubeData.v);
                cube.position.copy(pos.add(faceData.normal.clone().multiplyScalar(0.45)));
                cube.lookAt(cube.position.clone().add(faceData.normal));
                
                const edgesGeometry = new THREE.EdgesGeometry(geometry);
                const edgesMaterial = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.6 });
                cube.add(new THREE.LineSegments(edgesGeometry, edgesMaterial));
                
                cubeGroup.add(cube);
                buildingCubes.push({ mesh: cube, face: cubeData.face, u: cubeData.u, v: cubeData.v });
            });
            
            // Rebuild wizard cubes from snapshot
            snapshot.wizardCubes.forEach(cubeData => {
                const geometry = new THREE.BoxGeometry(0.85, 0.85, 0.85);
                const material = new THREE.MeshBasicMaterial({ 
                    color: cubeData.createdDuringPlayerTurn ? 0x3399ff : 0xcc3333, 
                    transparent: true, 
                    opacity: 0.7 
                });
                const cube = new THREE.Mesh(geometry, material);
                
                const faceData = FACES[cubeData.face];
                const pos = getWorldPosition(cubeData.face, cubeData.u, cubeData.v);
                cube.position.copy(pos.add(faceData.normal.clone().multiplyScalar(0.425)));
                cube.lookAt(cube.position.clone().add(faceData.normal));
                
                cubeGroup.add(cube);
                wizardCubes.push({
                    mesh: cube,
                    face: cubeData.face,
                    u: cubeData.u,
                    v: cubeData.v,
                    createdAt: Date.now(),
                    lifetime: 2000,
                    createdAtHalfTurn: cubeData.createdAtHalfTurn,
                    createdDuringPlayerTurn: cubeData.createdDuringPlayerTurn
                });
            });
        });
        
        // Rebuild units from snapshot
        allUnits = snapshot.units.map(unitData => {
            const unitSnapshot = sanitizeSnapshotUnitData(unitData.entity || {});
            const unitClass = Object.values(UnitClasses).find(c => c.name === unitData.entity.unitClassName) || UnitClasses.WIZARD;
            const entity = createUnitState(
                unitClass,
                unitData.entity.meshType,
                unitSnapshot.face,
                unitSnapshot.u,
                unitSnapshot.v,
                {
                    maxHP: unitData.entity.maxHP,
                    currentHP: unitData.entity.currentHP,
                    attackPower: unitData.entity.attackPower,
                    isBlueTeam: unitData.entity.isBlueTeam
                }
            );
            entity.gridFace = unitSnapshot.gridFace;
            entity.gridU = unitSnapshot.gridU;
            entity.gridV = unitSnapshot.gridV;
            entity.face = unitSnapshot.face;
            entity.u = unitSnapshot.u;
            entity.v = unitSnapshot.v;
            entity.targetFace = unitSnapshot.face;
            entity.targetU = unitSnapshot.u;
            entity.targetV = unitSnapshot.v;
            entity.facingAngle = unitSnapshot.facingAngle;
            return { entity, key: unitData.key };
        });
        
        // Re-initialize movement limits
        MOVEMENT_LIMITS = initializeMovementLimits();
        
        // Set controlled character to first unit on LOCAL team
        const localTeam = getLocalTeamCharacters();
        if (localTeam.length > 0) {
            controlledCharacter = localTeam[0];
        } else {
            // Fallback: use first blue unit (shouldn't happen)
            const blueUnit = allUnits.find(u => u.entity.isBlueTeam);
            controlledCharacter = blueUnit ? blueUnit.key : 'hedgeyWizard';
        }
        
        // Create unit meshes
        createAllUnits();
        
        // Create destination marker
        createDestinationMarker();
        
        // Reset camera (only on initial load, not during MP updates)
        if (!opts.preserveCamera) {
            resetCameraForNewLevel();
        }
        
        // Rebuild unit footer
        rebuildUnitFooter();
    }
    
    // ============ COMMIT MOVEMENT FOR MULTIPLAYER ============
    // Commits all in-flight movement to final grid positions before snapshot export.
    // This ensures the published snapshot is deterministic and includes any pending moves.
    function commitCanonicalUnitPosition(entity, face, u, v) {
        const fallbackFace = FACES[entity.gridFace] ? entity.gridFace : entity.face;
        const fallbackU = Number.isFinite(entity.gridU) ? entity.gridU : entity.u;
        const fallbackV = Number.isFinite(entity.gridV) ? entity.gridV : entity.v;
        const canonical = {
            face: FACES[face] ? face : fallbackFace,
            u: Number.isFinite(u) ? u : fallbackU,
            v: Number.isFinite(v) ? v : fallbackV
        };

        if (canonical.u > MAX_TILE_COORD + 0.5 || canonical.u < MIN_TILE_COORD - 0.5 ||
            canonical.v > MAX_TILE_COORD + 0.5 || canonical.v < MIN_TILE_COORD - 0.5) {
            handleUnitEdgeTransition(canonical);
        }

        canonical.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(canonical.u)));
        canonical.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(canonical.v)));

        entity.face = canonical.face;
        entity.u = canonical.u;
        entity.v = canonical.v;
        entity.gridFace = canonical.face;
        entity.gridU = canonical.u;
        entity.gridV = canonical.v;
    }

    function commitAllMovementForMultiplayerSnapshot() {
        // Commit controlled unit's movement (System A: global navigation)
        const controlledEntity = getControlledEntity();
        if (controlledEntity) {
            if (navigation.isNavigating && navigation.path && navigation.path.length > 0) {
                // Commit to final destination in path
                const last = navigation.path[navigation.path.length - 1];
                commitCanonicalUnitPosition(controlledEntity, last.face, last.u, last.v);
            } else if (navigation.isHopping) {
                // Commit to a legal hop destination, resolving transient edge endpoints first.
                commitCanonicalUnitPosition(
                    controlledEntity,
                    navigation.hopEndFace,
                    navigation.hopEndU,
                    navigation.hopEndV
                );
            } else {
                commitCanonicalUnitPosition(
                    controlledEntity,
                    controlledEntity.face,
                    controlledEntity.u,
                    controlledEntity.v
                );
            }
            // Clear global navigation state
            navigation.isNavigating = false;
            navigation.path = [];
            navigation.currentPathIndex = 0;
            navigation.isHopping = false;
            navigation.hopProgress = 0;
            navigation.isCrossingEdge = false;
        }
        
        // Commit all units' per-entity movement (System B: entity.isNavigating, etc.)
        allUnits.forEach(({ entity }) => {
            if (entity.isNavigating && entity.navigationPath && entity.navigationPath.length > 0) {
                // Commit to final destination in path
                const last = entity.navigationPath[entity.navigationPath.length - 1];
                commitCanonicalUnitPosition(entity, last.face, last.u, last.v);
            } else if (entity.isHopping) {
                // Commit to a legal hop destination, resolving transient edge endpoints first.
                commitCanonicalUnitPosition(entity, entity.hopEndFace, entity.hopEndU, entity.hopEndV);
            } else {
                commitCanonicalUnitPosition(entity, entity.face, entity.u, entity.v);
            }
            // Clear per-entity navigation flags
            entity.isNavigating = false;
            entity.navigationPath = null;
            entity.navigationPathIndex = 0;
            entity.isHopping = false;
            entity.hopProgress = 0;
            entity.isMoving = false;
        });
        
        // Update destination marker visibility
        if (typeof destinationMarker !== 'undefined' && destinationMarker) {
            destinationMarker.visible = false;
        }
    }
    
    function publishMultiplayerSnapshot() {
        if (!multiplayerEnabled || !stateRef) return;
        
        // Safety: red joiner should never publish on load
        // (This is called from endLocalTurnMultiplayer which is gated, but double-check)
        
        // Commit all movement before exporting (ensures snapshot has final positions)
        commitAllMovementForMultiplayerSnapshot();
        
        mpSeq++;
        const snapshot = exportMultiplayerSnapshot();
        
        // Debug log: compact summary of snapshot content
        const controlledEntity = getControlledEntity();
        const ctrlSummary = controlledEntity 
            ? `ctrl:${controlledEntity.face}/${controlledEntity.gridU}/${controlledEntity.gridV}`
            : 'ctrl:none';
        console.log(`[MP PUBLISH] lvl=${snapshot.currentLevel} turn=${snapshot.isPlayerTurn?'blue':'red'} ${ctrlSummary} units=${snapshot.units.length} seq=${mpSeq} by=${mpSide}`);
        const snapshotJson = JSON.stringify(snapshot);
        
        // Warn if snapshot is very large (>500KB)
        if (snapshotJson.length > 500000) {
            console.warn('[MP] Snapshot very large:', snapshotJson.length, 'bytes - may cause issues');
        }
        
        // Build atomic payload as a single blob to avoid partial updates in GunDB
        const payload = {
            seq: mpSeq,
            by: mpSide,
            snapshotJson: snapshotJson,
            updatedAt: Date.now(),
            reason: 'turn_end'
        };
        
        const jsonLength = payload.snapshotJson.length;
        console.log('GunDB: publish start seq=' + payload.seq + ' bytes=' + jsonLength);
        
        stateRef.put({ blob: JSON.stringify(payload) }, (ack) => {
            console.log('GunDB: ack ' + JSON.stringify(ack));
            if (ack.err) {
                console.error('GunDB: Put failed:', ack.err);
            } else {
                console.log('GunDB: Published seq:', payload.seq);
            }
        });
        
        mpLastAppliedSeq = mpSeq;
        updateMpDebugOverlay();
    }
    
    function updateMpEndTurnButton() {
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (!endTurnBtn) return;
        
        if (!multiplayerEnabled) return;
        
        if (isLocalTurn()) {
            endTurnBtn.textContent = 'End Turn';
            endTurnBtn.classList.remove('disabled');
        } else {
            endTurnBtn.textContent = 'Waiting...';
            endTurnBtn.classList.add('disabled');
        }
    }
    
    function clearMoveRangeOverlays() {
        // Remove existing overlays
        for (let i = cubeGroup.children.length - 1; i >= 0; i--) {
            const child = cubeGroup.children[i];
            if (child.userData && child.userData.isMoveRangeOverlay) {
                cubeGroup.remove(child);
            }
        }
    }

    function createCube() {
        cubeGroup = new THREE.Group();
        scene.add(cubeGroup);
        
        // Update size constants based on current level config BEFORE creating geometry
        const config = LEVEL_CONFIGS[currentLevel];
        if (config && config.cubeSize) {
            updateSizeConstants(config.cubeSize);
        }
        
        updateEdgeMap();

        createCubeGeometry();

        loadBuildingCubeTexture().then(() => {
            const config = LEVEL_CONFIGS[currentLevel];
            // Check if a preset level design exists
            const design = getLevelDesign(currentLevel);
            
            // Call createRandomBuildingCubes if:
            // 1. Level has no noBuildingCubes flag, OR
            // 2. A preset design exists (even for noBuildingCubes levels), OR
            // 3. This is level 0 (fallback to random so board isn't blank)
            if (!config || !config.noBuildingCubes || design || currentLevel === 0) {
                createRandomBuildingCubes();
            }
            // Skip items if level has none (or intro level)
            if (!config || !config.introLevel) {
                createRandomItems();
            }
            
            // Create merchant AFTER cubes and items exist on initial load (skip for intro level)
            if (!config || !config.noMerchants) {
                createMerchant();
            }
            
            // NOTE: Level 0 intro dialog is started after game mode selection in selectGameMode()
        });

        createDestinationMarker();
    }

    // Health bars, move counters, and orientToFace now use UIModule
    function createPlaneMesh(w, h, color, opacity = 0.9) {
        return window.UIModule.createPlaneMesh(w, h, color, opacity);
    }
    
    function orientToFace(obj, faceData) {
        window.UIModule.orientToFace(obj, faceData);
    }
    
    function createMoveCounters() {
        window.UIModule.createMoveCounters(getUIContext());
    }
    
    function updateMoveCounters() {
        window.UIModule.updateMoveCounters(getUIContext());
    }
    
    function createHealthBars() {
        window.UIModule.createHealthBars(getUIContext());
    }
    
    function updateHealthBars() {
        window.UIModule.updateHealthBars(getUIContext());
    }
    
    function dealDamage(target, attackPower) {
        target.currentHP = Math.max(0, target.currentHP - attackPower);
        SoundManager.playDamage();
        if (target.currentHP <= 0) {
            flipUnit(target);
        }
    }
    
    function flipUnit(entity) {
        entity.isBlueTeam = !entity.isBlueTeam;
        entity.currentHP = entity.maxHP;
        
        // Play flip sound
        SoundManager.playFlip();
        
        const key = getUnitKey(entity);
        
        if (turnBasedMode) {
            stepsTakenThisTurn[key] = 0;
            actionTakenThisTurn[key] = false;
        }
        // If controlled character was killed and it was on our local team, switch to another local team unit
        if (controlledCharacter === key && isLocalTeam(entity)) {
            const localTeam = getLocalTeamCharacters();
            controlledCharacter = localTeam.length > 0 ? localTeam[0] : 'hedgeyWizard';
            initializeCameraForCharacter();
        }
        
        updateSwitchButtonState();
        rebuildUnitFooter();

        // Check for game over (all players red) or level complete (all enemies blue)
        setTimeout(() => {
            if (checkLevelComplete()) {
                startLevelCompleteSequence();
            } else if (checkGameOver()) {
                SoundManager.playDefeat();
                triggerDefeatRestartSequence();
            }
        }, 500);
        
        const newColor = getUnitTeamColor(entity);
        const newGlowColor = getUnitGlowColor(entity);
        
        const marker = tileMarkers[key];
        if (marker) {
            marker.material.color.setHex(newColor);
            if (marker.children.length > 0) marker.children[0].material.color.setHex(newGlowColor);
        }
        
        const healthBar = healthBars[key];
        if (healthBar) {
            if (healthBar.userData.fillBar) healthBar.userData.fillBar.material.color.setHex(newColor);
            if (healthBar.userData.glowBar) healthBar.userData.glowBar.material.color.setHex(newGlowColor);
        }
        
        createFlipEffect(entity);
        entity.isNavigating = false;
        entity.waitTimer = 0.5;
        
        if (key === controlledCharacter) {
            navigation.isNavigating = false;
            navigation.path = [];
            destinationMarker.visible = false;
        }
    }
    
    function createFlipEffect(entity) {
        const faceData = FACES[entity.face];
        const pos = getWorldPosition(entity.face, entity.u, entity.v);
        pos.add(faceData.normal.clone().multiplyScalar(0.5));
        const effectColor = getUnitTeamColor(entity);
        
        const ringGeom = new THREE.RingGeometry(0.2, 0.4, 16);
        const ringMat = new THREE.MeshBasicMaterial({ color: effectColor, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeom, ringMat);
        ring.position.copy(pos);
        ring.lookAt(pos.clone().add(faceData.normal));
        cubeGroup.add(ring);
        
        const particles = [];
        for (let i = 0; i < 8; i++) {
            const particleGeom = new THREE.SphereGeometry(0.08, 8, 8);
            const particleMat = new THREE.MeshBasicMaterial({ color: effectColor, transparent: true, opacity: 0.9 });
            const particle = new THREE.Mesh(particleGeom, particleMat);
            particle.position.copy(pos);
            const angle = (i / 8) * Math.PI * 2;
            particle.userData.velocity = faceData.uAxis.clone().multiplyScalar(Math.cos(angle) * 1.0)
                .add(faceData.vAxis.clone().multiplyScalar(Math.sin(angle) * 1.0))
                .add(faceData.normal.clone().multiplyScalar(0.5));
            cubeGroup.add(particle);
            particles.push(particle);
        }
        
        const startTime = Date.now();
        function animateFlip() {
            const t = (Date.now() - startTime) / 500;
            if (t >= 1) { cubeGroup.remove(ring); particles.forEach(p => cubeGroup.remove(p)); return; }
            ring.scale.set(1 + t * 3, 1 + t * 3, 1);
            ring.material.opacity = 0.9 * (1 - t);
            particles.forEach(p => {
                p.position.add(p.userData.velocity.clone().multiplyScalar(0.03));
                p.userData.velocity.multiplyScalar(0.92);
                p.material.opacity = 0.9 * (1 - t);
            });
            requestAnimationFrame(animateFlip);
        }
        animateFlip();
    }

    // Tile markers, route markers now use UIModule
    function createTileMarkers() {
        window.UIModule.createTileMarkers(getUIContext());
    }

    function updateTileMarkers() {
        window.UIModule.updateTileMarkers(getUIContext());
    }

    // ============ ROUTE PREVIEW MARKERS ============
    function updateRoutePreview() {
        window.UIModule.updateRoutePreview(getUIContext());
    }

    function clearRoutePreview() {
        window.UIModule.clearRoutePreview(getUIContext());
    }

    // ============ PROJECTILE SYSTEM ============
    // projectileType: 'wizard' = beam with particles, 'rogue' = neon arrow, default = sphere
    // specialType: 'fire' = fiery projectile, 'bomb' = bomb emoji projectile (visual only)
    function createProjectile(startFace, startU, startV, endFace, endU, endV, isFromRedTeam = false, skipActionCheck = false, unitClass = null, specialType = null) {
        if (!skipActionCheck && !isFromRedTeam && turnBasedMode) {
            if (!canPlayerAct()) return null;
            markActionTaken();
        }
        
        // Play shoot sound (or special sound for bomb/fire)
        if (specialType === 'bomb') {
            SoundManager.playBombWhistle();
        } else if (specialType === 'fire') {
            SoundManager.playFireBurn();
        } else {
            SoundManager.playShoot();
        }
        
        let projectileColor = isFromRedTeam ? 0xcc3333 : 0x3366cc;
        let glowColor = isFromRedTeam ? 0xff4444 : 0x4488ff;
        let trailColor = isFromRedTeam ? 0xaa2222 : 0x2255aa;
        
        // Override colors for special fire projectile
        if (specialType === 'fire') {
            projectileColor = 0xff6600;
            glowColor = 0xff4400;
            trailColor = 0xff3300;
        }
        
        // Determine projectile type based on unit class
        const projectileType = unitClass ? unitClass.name : 'default';
        
        let projectileMesh;
        let trailGroup = new THREE.Group();
        let particleGroup = null;
        
        // Special firecracker projectile (emoji-based)
        if (specialType === 'bomb') {
            // Create firecracker emoji sprite using canvas texture
            const bombCanvas = document.createElement('canvas');
            bombCanvas.width = 64;
            bombCanvas.height = 64;
            const bombCtx = bombCanvas.getContext('2d');
            bombCtx.font = '48px Arial';
            bombCtx.textAlign = 'center';
            bombCtx.textBaseline = 'middle';
            bombCtx.fillText('🧨', 32, 32);
            
            const bombTexture = new THREE.CanvasTexture(bombCanvas);
            bombTexture.needsUpdate = true;
            
            const bombGroup = new THREE.Group();
            const spriteMat = new THREE.SpriteMaterial({ 
                map: bombTexture, 
                transparent: true,
                depthTest: false
            });
            const bombSprite = new THREE.Sprite(spriteMat);
            bombSprite.scale.set(0.4, 0.4, 1);
            bombGroup.add(bombSprite);
            
            // Add colorful spark glow (alternating warm colors)
            bombGroup.add(new THREE.PointLight(0xff4444, 0.5, 1.5));
            projectileMesh = bombGroup;
            
            // Sparky colorful trail for firecracker
            const sparkColors = [0xff4444, 0xffaa00, 0xff66cc, 0x44ff44, 0x4488ff];
            for (let i = 0; i < 5; i++) {
                const trailGeom = new THREE.SphereGeometry(0.035 - i * 0.005, 6, 6);
                const trailMat = new THREE.MeshBasicMaterial({ 
                    color: sparkColors[i % sparkColors.length], 
                    transparent: true, 
                    opacity: 0.5 - i * 0.08,
                    blending: THREE.AdditiveBlending
                });
                trailGroup.add(new THREE.Mesh(trailGeom, trailMat));
            }
            
        } else if (specialType === 'fire') {
            // Realistic fiery projectile with billboarded flame sprites
            const fireGroup = new THREE.Group();
            const flameTexture = makeFlameTexture();
            
            // Create 7 billboarded flame sprites in a cluster
            const fireSprites = [];
            for (let i = 0; i < 7; i++) {
                const spriteMat = new THREE.SpriteMaterial({
                    map: flameTexture,
                    transparent: true,
                    opacity: 0.9,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending
                });
                const sprite = new THREE.Sprite(spriteMat);
                // Vary sizes for organic look
                const baseScale = 0.18 + Math.random() * 0.12;
                sprite.scale.set(baseScale, baseScale * 1.3, 1); // Flames are taller than wide
                // Cluster positions
                sprite.position.set(
                    (Math.random() - 0.5) * 0.15,
                    (Math.random() - 0.5) * 0.15,
                    (Math.random() - 0.5) * 0.15
                );
                sprite.userData.baseScale = baseScale;
                sprite.userData.flickerOffset = Math.random() * Math.PI * 2;
                sprite.userData.flickerSpeed = 8 + Math.random() * 6;
                sprite.userData.baseX = sprite.position.x;
                sprite.userData.baseY = sprite.position.y;
                sprite.userData.baseZ = sprite.position.z;
                fireGroup.add(sprite);
                fireSprites.push(sprite);
            }
            
            // Strong orange point light for vivid glow
            const fireLight = new THREE.PointLight(0xff6600, 1.2, 3.5);
            fireGroup.add(fireLight);
            
            projectileMesh = fireGroup;
            projectileMesh.userData.fireSprites = fireSprites;
            projectileMesh.userData.fireLight = fireLight;
            
            // Fire trail with flame sprites
            for (let i = 0; i < 5; i++) {
                const trailMat = new THREE.SpriteMaterial({
                    map: flameTexture,
                    transparent: true,
                    opacity: 0.5 - i * 0.08,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending
                });
                const trailSprite = new THREE.Sprite(trailMat);
                const trailScale = 0.12 - i * 0.015;
                trailSprite.scale.set(trailScale, trailScale * 1.2, 1);
                trailGroup.add(trailSprite);
            }
            
        } else if (projectileType === 'rogue') {
            // ROGUE: Neon arrow / light arrow effect
            const arrowColor = isFromRedTeam ? 0xff3366 : 0x00ffff;
            const arrowGlow = isFromRedTeam ? 0xff6699 : 0x66ffff;
            
            // Create arrow shape (elongated triangle/cone)
            const arrowGroup = new THREE.Group();
            
            // Arrow head (cone)
            const headGeom = new THREE.ConeGeometry(0.08, 0.25, 8);
            const headMat = new THREE.MeshBasicMaterial({ color: arrowColor, transparent: true, opacity: 0.95 });
            const arrowHead = new THREE.Mesh(headGeom, headMat);
            arrowHead.rotation.x = Math.PI / 2;
            arrowHead.position.z = 0.12;
            arrowGroup.add(arrowHead);
            
            // Arrow shaft (cylinder)
            const shaftGeom = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8);
            const shaftMat = new THREE.MeshBasicMaterial({ color: arrowGlow, transparent: true, opacity: 0.9 });
            const arrowShaft = new THREE.Mesh(shaftGeom, shaftMat);
            arrowShaft.rotation.x = Math.PI / 2;
            arrowShaft.position.z = -0.1;
            arrowGroup.add(arrowShaft);
            
            // Neon glow effect (outer glow)
            const glowGeom = new THREE.ConeGeometry(0.15, 0.35, 8);
            const glowMat = new THREE.MeshBasicMaterial({ color: arrowGlow, transparent: true, opacity: 0.3 });
            const glowMesh = new THREE.Mesh(glowGeom, glowMat);
            glowMesh.rotation.x = Math.PI / 2;
            glowMesh.position.z = 0.12;
            arrowGroup.add(glowMesh);
            
            arrowGroup.add(new THREE.PointLight(arrowGlow, 0.8, 2.5));
            projectileMesh = arrowGroup;
            
            // Neon trail (streaky light particles)
            for (let i = 0; i < 8; i++) {
                const trailGeom = new THREE.PlaneGeometry(0.04, 0.15 - i * 0.015);
                const trailMat = new THREE.MeshBasicMaterial({ 
                    color: arrowGlow, transparent: true, opacity: 0.7 - i * 0.08, side: THREE.DoubleSide 
                });
                const trail = new THREE.Mesh(trailGeom, trailMat);
                trailGroup.add(trail);
            }
            
        } else if (projectileType === 'wizard') {
            // WIZARD: Beam with particle effects
            const beamColor = isFromRedTeam ? 0xff4466 : 0x4488ff;
            const particleColor = isFromRedTeam ? 0xffaacc : 0xaaddff;
            
            // Main beam core
            const beamGroup = new THREE.Group();
            
            // Core beam (elongated sphere / capsule effect)
            const coreGeom = new THREE.SphereGeometry(0.1, 16, 8);
            coreGeom.scale(1, 1, 2.5);
            const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
            const beamCore = new THREE.Mesh(coreGeom, coreMat);
            beamGroup.add(beamCore);
            
            // Outer beam glow
            const outerGeom = new THREE.SphereGeometry(0.18, 16, 8);
            outerGeom.scale(1, 1, 2);
            const outerMat = new THREE.MeshBasicMaterial({ color: beamColor, transparent: true, opacity: 0.5 });
            const outerBeam = new THREE.Mesh(outerGeom, outerMat);
            beamGroup.add(outerBeam);
            
            // Energy rings around beam
            for (let i = 0; i < 3; i++) {
                const ringGeom = new THREE.TorusGeometry(0.12 + i * 0.04, 0.02, 8, 16);
                const ringMat = new THREE.MeshBasicMaterial({ color: beamColor, transparent: true, opacity: 0.6 - i * 0.15 });
                const ring = new THREE.Mesh(ringGeom, ringMat);
                ring.rotation.y = Math.PI / 2;
                ring.position.z = -0.1 * i;
                beamGroup.add(ring);
            }
            
            beamGroup.add(new THREE.PointLight(beamColor, 1.0, 3));
            projectileMesh = beamGroup;
            
            // Particle effect group (orbiting sparkles)
            particleGroup = new THREE.Group();
            for (let i = 0; i < 12; i++) {
                const sparkGeom = new THREE.SphereGeometry(0.03 + Math.random() * 0.02, 6, 6);
                const sparkMat = new THREE.MeshBasicMaterial({ color: particleColor, transparent: true, opacity: 0.8 });
                const spark = new THREE.Mesh(sparkGeom, sparkMat);
                spark.userData.angle = (i / 12) * Math.PI * 2;
                spark.userData.radius = 0.15 + Math.random() * 0.1;
                spark.userData.speed = 8 + Math.random() * 4;
                spark.userData.zOffset = (Math.random() - 0.5) * 0.4;
                particleGroup.add(spark);
            }
            cubeGroup.add(particleGroup);
            
            // Beam trail (energy wisps)
            for (let i = 0; i < 6; i++) {
                const trailGeom = new THREE.SphereGeometry(0.06 - i * 0.008, 8, 8);
                const trailMat = new THREE.MeshBasicMaterial({ color: beamColor, transparent: true, opacity: 0.5 - i * 0.07 });
                trailGroup.add(new THREE.Mesh(trailGeom, trailMat));
            }
            
        } else {
            // DEFAULT: Original sphere projectile
            const geometry = new THREE.SphereGeometry(0.15, 16, 16);
            const material = new THREE.MeshBasicMaterial({ color: projectileColor, transparent: true, opacity: 0.85 });
            projectileMesh = new THREE.Mesh(geometry, material);
            projectileMesh.add(new THREE.PointLight(glowColor, 0.5, 2));
            
            for (let i = 0; i < 5; i++) {
                const trailGeom = new THREE.SphereGeometry(0.08 - i * 0.01, 8, 8);
                const trailMat = new THREE.MeshBasicMaterial({ color: trailColor, transparent: true, opacity: 0.5 - i * 0.08 });
                trailGroup.add(new THREE.Mesh(trailGeom, trailMat));
            }
        }
        
        cubeGroup.add(projectileMesh);
        cubeGroup.add(trailGroup);
        
        const startOnCube = hasBuildingCube(startFace, Math.round(startU), Math.round(startV));
        const endOnCube = hasBuildingCube(endFace, Math.round(endU), Math.round(endV));
        
        const projectile = {
            mesh: projectileMesh, trailGroup, particleGroup, trailPositions: [], face: startFace, endFace,
            startU, startV, endU, endV, progress: 0, speed: projectileType === 'rogue' ? 5.5 : 4.0, 
            active: true, blocked: false, blockPosition: null, isFromRedTeam, startOnCube, endOnCube,
            projectileType, specialType: specialType || null
        };
        
        if (startFace === endFace && !startOnCube && !endOnCube) {
            const blockInfo = findBlockingCube(startFace, startU, startV, endU, endV);
            if (blockInfo) { projectile.blocked = true; projectile.blockPosition = blockInfo; }
        }
        
        projectiles.push(projectile);
        return projectile;
    }
    
    function findBlockingCube(face, startU, startV, endU, endV) {
        const du = endU - startU;
        const dv = endV - startV;
        const steps = Math.max(Math.abs(du), Math.abs(dv));
        if (steps === 0) return null;
        
        const stepU = du / steps;
        const stepV = dv / steps;
        
        for (let i = 1; i < steps; i++) {
            const checkU = Math.round(startU + stepU * i);
            const checkV = Math.round(startV + stepV * i);
            if (hasBuildingCube(face, checkU, checkV)) {
                return { u: checkU, v: checkV, progress: (i / steps) * 0.9 };
            }
        }
        return null;
    }
    
    let doubleTapState = { lastTapTime: 0, lastTapX: 0, lastTapY: 0, pendingTapTimeout: null, pendingTapEvent: null };
    
    function setupDoubleClickWizardAbility() {
        renderer.domElement.addEventListener('dblclick', handleDoubleClick);
    }

    function handleDoubleClick(event) {
        if (turnBasedMode && !canPlayerAct()) return;
        
        const controlledEntity = getControlledEntity();
        if (!controlledEntity || !controlledEntity.unitClass.canCreateCubes) return;
        
        const rect = renderer.domElement.getBoundingClientRect();
        const mouse = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(faceMeshes);
        
        if (intersects.length > 0) {
            const hit = intersects[0];
            const faceName = hit.object.userData.faceName;
            const faceData = FACES[faceName];
            
            if (controlledEntity.face !== faceName) return;
            
            const localPoint = hit.point.clone();
            cubeGroup.worldToLocal(localPoint);
            
            // Convert click point from world space to tile coordinates
            const worldU = localPoint.dot(faceData.uAxis);
            const worldV = localPoint.dot(faceData.vAxis);
            const tileCoords = worldToTileCoords(worldU, worldV);
            const clampedU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(tileCoords.u)));
            const clampedV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(tileCoords.v)));
            
            if (hasBuildingCube(faceName, clampedU, clampedV)) return;
            if (isTileOccupiedBySprite(faceName, clampedU, clampedV, null)) return;
            
            createWizardCube(faceName, clampedU, clampedV);
            if (turnBasedMode) markActionTaken();
        }
    }

    function updateProjectiles(deltaTime) {
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const proj = projectiles[i];
            if (!proj.active) continue;
            
            const faceData = FACES[proj.face];
            const du = proj.endU - proj.startU;
            const dv = proj.endV - proj.startV;
            const totalDist = Math.sqrt(du * du + dv * dv);
            
            proj.progress += (proj.speed * deltaTime) / Math.max(totalDist, 0.5);
            const maxProgress = proj.blocked ? proj.blockPosition.progress : 1.0;
            
            if (proj.progress >= maxProgress) {
                proj.active = false;
                if (!proj.blocked) {
                    // Check if this is a heal projectile
                    if (proj.isHealProjectile) {
                        // Heal friendly units at target location
                        allUnits.forEach(({ entity }) => {
                            // Heal same team units (red healer heals red, blue healer heals blue)
                            const isTargetSameTeam = proj.isFromRedTeam ? isOnRedTeam(entity) : isOnBlueTeam(entity);
                            if (isTargetSameTeam && proj.endFace === entity.face &&
                                Math.round(proj.endU) === Math.round(entity.u) &&
                                Math.round(proj.endV) === Math.round(entity.v)) {
                                // Heal by percentage of max HP
                                const healAmount = Math.floor(entity.maxHP * (proj.healAmount || 0.15));
                                entity.currentHP = Math.min(entity.maxHP, entity.currentHP + healAmount);
                                SoundManager.playHeal();
                            }
                        });
                    } else if (proj.isFromRedTeam) {
                        const damage = computeSpecialDamage(20, proj.specialType);
                        allUnits.forEach(({ entity }) => {
                            if (isOnBlueTeam(entity) && proj.endFace === entity.face &&
                                Math.round(proj.endU) === Math.round(entity.u) &&
                                Math.round(proj.endV) === Math.round(entity.v)) {
                                dealDamage(entity, damage);
                                // Bomb pushback for red projectile hitting blue unit
                                if (proj.specialType === 'bomb' && entity.currentHP > 0) {
                                    pushTargetByBomb(proj.face, proj.startU, proj.startV, entity);
                                }
                            }
                        });
                        // Bomb splash damage for red projectile
                        if (proj.specialType === 'bomb') {
                            applyBombSplashDamage(true, proj.endFace, proj.endU, proj.endV, damage);
                        }
                    } else {
                        const attacker = getControlledEntity();
                        const baseDamage = attacker ? attacker.attackPower : 20;
                        const damage = computeSpecialDamage(baseDamage, proj.specialType);
                        allUnits.forEach(({ entity }) => {
                            if (isOnRedTeam(entity) && proj.endFace === entity.face &&
                                Math.round(proj.endU) === Math.round(entity.u) &&
                                Math.round(proj.endV) === Math.round(entity.v)) {
                                dealDamage(entity, damage);
                                // Bomb pushback for blue projectile hitting red unit
                                if (proj.specialType === 'bomb' && entity.currentHP > 0) {
                                    pushTargetByBomb(proj.face, proj.startU, proj.startV, entity);
                                }
                            }
                        });
                        // Bomb splash damage for blue projectile
                        if (proj.specialType === 'bomb') {
                            applyBombSplashDamage(false, proj.endFace, proj.endU, proj.endV, damage);
                        }
                    }
                }
                createImpactEffect(proj, proj.blocked);
                cubeGroup.remove(proj.mesh);
                cubeGroup.remove(proj.trailGroup);
                if (proj.particleGroup) cubeGroup.remove(proj.particleGroup);
                projectiles.splice(i, 1);
                continue;
            }
            
            const currentU = proj.startU + du * proj.progress;
            const currentV = proj.startV + dv * proj.progress;
            const pos = getWorldPosition(proj.face, currentU, currentV);
            const startHeight = proj.startOnCube ? 0.9 : 0;
            const endHeight = proj.endOnCube ? 0.9 : 0;
            const baseHeight = startHeight + (endHeight - startHeight) * proj.progress;
            const arcHeight = 0.4 * Math.sin(proj.progress * Math.PI);
            pos.add(faceData.normal.clone().multiplyScalar(0.5 + baseHeight + arcHeight));
            
            proj.mesh.position.copy(pos);
            
            // Different visual updates based on projectile type
            if (proj.projectileType === 'rogue') {
                // Rogue arrow: orient toward target and pulse neon glow
                const direction = new THREE.Vector3(du, 0, dv).normalize();
                if (direction.length() > 0.01) {
                    proj.mesh.lookAt(pos.clone().add(new THREE.Vector3(du, 0, dv)));
                }
                const pulse = 0.8 + 0.2 * Math.sin(Date.now() * 0.02);
                proj.mesh.children.forEach(child => {
                    if (child.material) child.material.opacity = child.material.opacity * pulse;
                });
                // Streaky trail effect
                proj.trailPositions.unshift(pos.clone());
                if (proj.trailPositions.length > 8) proj.trailPositions.pop();
                proj.trailGroup.children.forEach((trail, idx) => {
                    if (proj.trailPositions[idx]) { 
                        trail.position.copy(proj.trailPositions[idx]); 
                        trail.lookAt(pos);
                        trail.visible = true; 
                    } else trail.visible = false;
                });
                
            } else if (proj.projectileType === 'wizard') {
                // Wizard beam: rotate rings and update orbiting particles
                const pulse = 0.7 + 0.3 * Math.sin(Date.now() * 0.015);
                proj.mesh.children.forEach((child, i) => {
                    if (child.geometry && child.geometry.type === 'TorusGeometry') {
                        child.rotation.z += 0.15 + i * 0.05;
                    }
                    if (child.material) {
                        child.material.opacity = Math.min(1, (child.material.opacity || 0.5) * (0.8 + 0.2 * pulse));
                    }
                });
                // Orient beam toward target
                if (Math.abs(du) > 0.01 || Math.abs(dv) > 0.01) {
                    proj.mesh.lookAt(pos.clone().add(new THREE.Vector3(du, dv, 0).normalize()));
                }
                // Update orbiting particles
                if (proj.particleGroup) {
                    proj.particleGroup.position.copy(pos);
                    proj.particleGroup.children.forEach(spark => {
                        spark.userData.angle += spark.userData.speed * 0.016;
                        const r = spark.userData.radius;
                        spark.position.set(
                            Math.cos(spark.userData.angle) * r,
                            Math.sin(spark.userData.angle) * r,
                            spark.userData.zOffset
                        );
                        spark.material.opacity = 0.5 + 0.3 * Math.sin(spark.userData.angle * 2);
                    });
                }
                // Trail
                proj.trailPositions.unshift(pos.clone());
                if (proj.trailPositions.length > 6) proj.trailPositions.pop();
                proj.trailGroup.children.forEach((trail, idx) => {
                    if (proj.trailPositions[idx]) { trail.position.copy(proj.trailPositions[idx]); trail.visible = true; }
                    else trail.visible = false;
                });
                
            } else if (proj.specialType === 'fire' && proj.mesh.userData.fireSprites) {
                // Fire projectile: animate flame sprites with flickering
                const now = Date.now() * 0.001;
                const fireSprites = proj.mesh.userData.fireSprites;
                const fireLight = proj.mesh.userData.fireLight;
                
                fireSprites.forEach(sprite => {
                    // Fast flicker using sin + randomness
                    const flicker = Math.sin(now * sprite.userData.flickerSpeed + sprite.userData.flickerOffset);
                    const scaleMultiplier = 0.85 + 0.3 * flicker + Math.random() * 0.1;
                    const baseScale = sprite.userData.baseScale;
                    sprite.scale.set(
                        baseScale * scaleMultiplier,
                        baseScale * 1.3 * scaleMultiplier,
                        1
                    );
                    
                    // Jitter position slightly
                    sprite.position.x = sprite.userData.baseX + (Math.random() - 0.5) * 0.04;
                    sprite.position.y = sprite.userData.baseY + (Math.random() - 0.5) * 0.04;
                    sprite.position.z = sprite.userData.baseZ + (Math.random() - 0.5) * 0.04;
                    
                    // Vary opacity
                    sprite.material.opacity = 0.6 + 0.4 * (0.5 + 0.5 * flicker);
                });
                
                // Flicker the light intensity
                if (fireLight) {
                    fireLight.intensity = 1.0 + 0.4 * Math.sin(now * 12) + Math.random() * 0.2;
                }
                
                // Trail positioning
                proj.trailPositions.unshift(pos.clone());
                if (proj.trailPositions.length > 5) proj.trailPositions.pop();
                proj.trailGroup.children.forEach((trail, idx) => {
                    if (proj.trailPositions[idx]) { 
                        trail.position.copy(proj.trailPositions[idx]); 
                        trail.visible = true; 
                    } else trail.visible = false;
                });
                
            } else {
                // Default projectile behavior
                const pulse = 0.7 + 0.3 * Math.sin(Date.now() * 0.01);
                if (proj.mesh.material) proj.mesh.material.opacity = pulse;
                if (proj.mesh.children[0] && proj.mesh.children[0].intensity !== undefined) {
                    proj.mesh.children[0].intensity = pulse * 1.5;
                }
                proj.trailPositions.unshift(pos.clone());
                if (proj.trailPositions.length > 5) proj.trailPositions.pop();
                proj.trailGroup.children.forEach((trail, idx) => {
                    if (proj.trailPositions[idx]) { trail.position.copy(proj.trailPositions[idx]); trail.visible = true; }
                    else trail.visible = false;
                });
            }
        }
    }
    
    function createRingEffect(pos, faceNormal, color, duration, expandScale = 3, startOpacity = 0.8) {
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.1, 0.2, 16),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: startOpacity, side: THREE.DoubleSide })
        );
        ring.position.copy(pos);
        ring.lookAt(pos.clone().add(faceNormal));
        cubeGroup.add(ring);
        
        const start = Date.now();
        (function animate() {
            const t = (Date.now() - start) / duration;
            if (t >= 1) { cubeGroup.remove(ring); return; }
            ring.scale.set(1 + t * expandScale, 1 + t * expandScale, 1);
            ring.material.opacity = startOpacity * (1 - t);
            requestAnimationFrame(animate);
        })();
    }
    
    // Debug blink effect - blinks a tile or cube PINK when clicked
    function createDebugBlinkEffect(face, u, v, isCube = false) {
        const faceData = FACES[face];
        const heightOffset = isCube ? 0.9 : 0;
        
        // Create a square plane for the tile blink
        const blinkGeometry = new THREE.PlaneGeometry(0.9, 0.9);
        const blinkMaterial = new THREE.MeshBasicMaterial({ 
            color: 0xff69b4, // Hot pink
            transparent: true, 
            opacity: 0.8, 
            side: THREE.DoubleSide,
            depthTest: false
        });
        const blinkMesh = new THREE.Mesh(blinkGeometry, blinkMaterial);
        
        const pos = getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.05 + heightOffset));
        blinkMesh.position.copy(pos);
        blinkMesh.lookAt(pos.clone().add(faceData.normal));
        cubeGroup.add(blinkMesh);
        
        // Animate the blink - flash on then fade out
        const duration = 300;
        const start = Date.now();
        (function animate() {
            const elapsed = Date.now() - start;
            const t = elapsed / duration;
            if (t >= 1) { 
                cubeGroup.remove(blinkMesh); 
                blinkMaterial.dispose();
                blinkGeometry.dispose();
                return; 
            }
            // Pulse effect: flash bright then fade
            const pulse = Math.sin(t * Math.PI);
            blinkMaterial.opacity = 0.8 * pulse;
            requestAnimationFrame(animate);
        })();
        
        console.log(`[DEBUG BLINK] ${isCube ? 'CUBE' : 'TILE'} clicked at face=${face}, u=${u}, v=${v}`);
    }

    function createImpactEffect(proj, wasBlocked) {
        const faceData = FACES[proj.face];
        const p = wasBlocked ? proj.blockPosition.progress : 1;
        const impactPos = getWorldPosition(proj.face, proj.startU + (proj.endU - proj.startU) * p, proj.startV + (proj.endV - proj.startV) * p);
        impactPos.add(faceData.normal.clone().multiplyScalar(0.5 + (proj.endOnCube ? 0.9 : 0)));
        
        // Check for special impact types from book pickups
        if (proj.specialType === 'fire') {
            createFireImpactEffect(impactPos, faceData.normal);
            return;
        }
        if (proj.specialType === 'bomb') {
            createBombImpactEffect(impactPos, faceData.normal);
            return;
        }
        
        const color = wasBlocked ? (proj.isFromRedTeam ? 0x882222 : 0x224488) : (proj.isFromRedTeam ? 0xcc3333 : 0x3366cc);
        createRingEffect(impactPos, faceData.normal, color, 300, 2, 1);
    }
    
    // Fire impact effect: dramatic flame burst with sprites + flash rings
    function createFireImpactEffect(pos, faceNormal) {
        // Play brief fire crackle at impact
        SoundManager.playFireBurn(true);
        
        const flameTexture = makeFlameTexture();
        
        // Bright white/yellow flash ring (instant impact feel)
        createRingEffect(pos, faceNormal, 0xffffcc, 150, 3.5, 1);
        
        // Orange expanding ring
        createRingEffect(pos, faceNormal, 0xff6600, 400, 3, 0.9);
        
        // Deep orange secondary ring
        setTimeout(() => {
            createRingEffect(pos, faceNormal, 0xff4400, 350, 2.5, 0.7);
        }, 50);
        
        // Flame burst with 14 flame sprites
        const flameGroup = new THREE.Group();
        flameGroup.position.copy(pos);
        cubeGroup.add(flameGroup);
        
        const flames = [];
        const numFlames = 14;
        
        for (let i = 0; i < numFlames; i++) {
            const spriteMat = new THREE.SpriteMaterial({
                map: flameTexture,
                transparent: true,
                opacity: 0.95,
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });
            const sprite = new THREE.Sprite(spriteMat);
            
            // Varied sizes
            const baseScale = 0.15 + Math.random() * 0.15;
            sprite.scale.set(baseScale, baseScale * 1.4, 1);
            sprite.userData.baseScale = baseScale;
            
            // Starting position - small random offset
            sprite.position.set(
                (Math.random() - 0.5) * 0.25,
                (Math.random() - 0.5) * 0.25,
                (Math.random() - 0.5) * 0.25
            );
            
            // Velocity: mostly upward along face normal with some spread
            const spreadAngle = (Math.random() - 0.5) * 1.2;
            const spreadAngle2 = (Math.random() - 0.5) * 1.2;
            const velocity = faceNormal.clone().multiplyScalar(2.0 + Math.random() * 1.5);
            velocity.x += spreadAngle;
            velocity.y += spreadAngle2;
            velocity.z += (Math.random() - 0.5) * 0.8;
            sprite.userData.velocity = velocity;
            sprite.userData.flickerOffset = Math.random() * Math.PI * 2;
            
            flameGroup.add(sprite);
            flames.push(sprite);
        }
        
        // Brief bright point light flash
        const flashLight = new THREE.PointLight(0xffaa44, 2.5, 4);
        flashLight.position.copy(pos);
        cubeGroup.add(flashLight);
        
        const startTime = Date.now();
        const duration = 500;
        
        function animateFlames() {
            const elapsed = Date.now() - startTime;
            const t = elapsed / duration;
            
            if (t >= 1) {
                cubeGroup.remove(flameGroup);
                cubeGroup.remove(flashLight);
                flames.forEach(f => {
                    if (f.material) {
                        f.material.dispose();
                    }
                });
                return;
            }
            
            // Fade out the flash light quickly
            flashLight.intensity = 2.5 * Math.max(0, 1 - t * 3);
            
            flames.forEach(sprite => {
                // Move along velocity
                sprite.position.add(sprite.userData.velocity.clone().multiplyScalar(0.018));
                sprite.userData.velocity.multiplyScalar(0.94); // Drag
                
                // Add upward drift (fire rises)
                sprite.position.y += 0.008;
                
                // Flicker
                const flicker = Math.sin(elapsed * 0.015 + sprite.userData.flickerOffset);
                const scaleT = 1 - t * 0.6; // Shrink over time
                const flickerScale = 0.9 + 0.2 * flicker;
                const baseScale = sprite.userData.baseScale;
                sprite.scale.set(
                    baseScale * scaleT * flickerScale,
                    baseScale * 1.4 * scaleT * flickerScale,
                    1
                );
                
                // Fade out
                sprite.material.opacity = 0.95 * (1 - t * t);
            });
            
            requestAnimationFrame(animateFlames);
        }
        animateFlames();
    }
    
    // Firecracker impact effect: Real GPU particle-system fireworks burst using BufferGeometry + Points
    function createBombImpactEffect(pos, faceNormal) {
        // Play firecracker explosion sound
        SoundManager.playBombExplosion();
        
        // --- Firework color palette (10 vivid hues) ---
        const fireworkPalette = [
            new THREE.Color(0xff1744), // Red
            new THREE.Color(0x00e5ff), // Cyan
            new THREE.Color(0x76ff03), // Lime
            new THREE.Color(0xffea00), // Yellow
            new THREE.Color(0xd500f9), // Magenta
            new THREE.Color(0xff6d00), // Orange
            new THREE.Color(0x2979ff), // Blue
            new THREE.Color(0xf50057), // Hot pink
            new THREE.Color(0x00e676), // Green
            new THREE.Color(0xffd600), // Gold
        ];
        
        // Quaternion to orient the "up = +Z" hemisphere along faceNormal
        const orientQuat = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 0, 1), faceNormal
        );

        // === 1. BRIGHT WHITE FLASH (unchanged, no emoji) ===
        const flashGeom = new THREE.SphereGeometry(0.2, 12, 12);
        const flashMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1.0,
            blending: THREE.AdditiveBlending, depthWrite: false
        });
        const flashSphere = new THREE.Mesh(flashGeom, flashMat);
        flashSphere.position.copy(pos);
        flashSphere.position.add(faceNormal.clone().multiplyScalar(0.05));
        cubeGroup.add(flashSphere);
        
        const flashStart = Date.now();
        const flashDuration = 120;
        (function animateFlash() {
            const t = (Date.now() - flashStart) / flashDuration;
            if (t >= 1) {
                cubeGroup.remove(flashSphere);
                flashMat.dispose(); flashGeom.dispose();
                return;
            }
            flashSphere.scale.setScalar(1 + t * 4);
            flashMat.opacity = 1 - t;
            requestAnimationFrame(animateFlash);
        })();

        // === 2. MAIN FIREWORK SHELL – BufferGeometry + Points particle system ===
        // ~600 particles for a convincing shell burst
        const PARTICLE_COUNT = 600;
        const totalDuration = 1000; // ~1 second fade-out

        // Allocate typed arrays
        const positions  = new Float32Array(PARTICLE_COUNT * 3);
        const colors     = new Float32Array(PARTICLE_COUNT * 3);
        const sizes      = new Float32Array(PARTICLE_COUNT);
        // Per-particle velocity & metadata (JS-side, not in shader)
        const velocities = new Float32Array(PARTICLE_COUNT * 3);
        const twinkleSpeeds  = new Float32Array(PARTICLE_COUNT);
        const twinkleOffsets = new Float32Array(PARTICLE_COUNT);

        // Shell radius parameters
        const shellSpeed    = 2.8;  // base outward speed (world units/sec)
        const shellSpread   = 0.35; // proportion of speed variance
        const jitterAmount  = 0.15; // small random offset so it isn't a perfect ball

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;

            // --- origin: all start at impact position ---
            positions[i3]     = pos.x + faceNormal.x * 0.08;
            positions[i3 + 1] = pos.y + faceNormal.y * 0.08;
            positions[i3 + 2] = pos.z + faceNormal.z * 0.08;

            // --- spherical direction with shell bias ---
            // theta uniform [0, 2π], phi biased toward equator for "shell" feel
            const theta = Math.random() * Math.PI * 2;
            // Bias phi: cube-root mapping pushes most particles toward outer ring
            const rawPhi = Math.random();
            const phi = Math.acos(1 - 1.6 * Math.pow(rawPhi, 0.45)); // cluster near ~60-80°

            const dir = new THREE.Vector3(
                Math.sin(phi) * Math.cos(theta),
                Math.sin(phi) * Math.sin(theta),
                Math.cos(phi)
            );
            // Orient hemisphere along face normal
            dir.applyQuaternion(orientQuat);

            // Add jitter so it doesn't look like a perfect sphere
            dir.x += (Math.random() - 0.5) * jitterAmount;
            dir.y += (Math.random() - 0.5) * jitterAmount;
            dir.z += (Math.random() - 0.5) * jitterAmount;
            dir.normalize();

            // Speed: mostly near shellSpeed, small variance
            const speed = shellSpeed * (1.0 - shellSpread * 0.5 + Math.random() * shellSpread);
            velocities[i3]     = dir.x * speed;
            velocities[i3 + 1] = dir.y * speed;
            velocities[i3 + 2] = dir.z * speed;

            // --- color: pick from palette, slight per-particle variation ---
            const baseColor = fireworkPalette[i % fireworkPalette.length];
            const variation = 0.9 + Math.random() * 0.2; // subtle brightness jitter
            colors[i3]     = Math.min(1, baseColor.r * variation);
            colors[i3 + 1] = Math.min(1, baseColor.g * variation);
            colors[i3 + 2] = Math.min(1, baseColor.b * variation);

            // --- size: small variance ---
            sizes[i] = 0.04 + Math.random() * 0.04;

            // --- twinkle ---
            twinkleSpeeds[i]  = 6 + Math.random() * 12;
            twinkleOffsets[i] = Math.random() * Math.PI * 2;
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geom.setAttribute('color',    new THREE.BufferAttribute(colors, 3));
        geom.setAttribute('size',     new THREE.BufferAttribute(sizes, 1));

        // Custom ShaderMaterial: soft radial dot, per-vertex color, alpha uniform
        const particleMat = new THREE.ShaderMaterial({
            uniforms: {
                uAlpha: { value: 1.0 },
                uTime:  { value: 0.0 }
            },
            vertexShader: [
                'attribute float size;',
                'varying vec3 vColor;',
                'void main() {',
                '  vColor = color;',
                '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
                '  gl_PointSize = size * (300.0 / -mvPos.z);',
                '  gl_PointSize = clamp(gl_PointSize, 1.0, 64.0);',
                '  gl_Position = projectionMatrix * mvPos;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uAlpha;',
                'uniform float uTime;',
                'varying vec3 vColor;',
                'void main() {',
                '  float d = length(gl_PointCoord - vec2(0.5));',
                '  if (d > 0.5) discard;',
                '  // soft radial falloff',
                '  float strength = 1.0 - smoothstep(0.0, 0.5, d);',
                '  // hot white core, colored rim',
                '  vec3 core = mix(vColor, vec3(1.0), strength * 0.4);',
                '  gl_FragColor = vec4(core, strength * uAlpha);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexColors: true
        });

        const points = new THREE.Points(geom, particleMat);
        cubeGroup.add(points);

        // Gravity-like drag toward face (simulates "droop" of sparks)
        const gravity = faceNormal.clone().multiplyScalar(-0.5); // subtle inward pull

        const burstStart = Date.now();
        (function animateBurst() {
            const elapsed = Date.now() - burstStart;
            const t = elapsed / totalDuration; // 0→1 over ~1 sec
            if (t >= 1) {
                cubeGroup.remove(points);
                geom.dispose();
                particleMat.dispose();
                return;
            }

            const dt = 0.016; // ~60fps timestep for velocity integration
            const drag = 0.965; // per-frame drag
            const posAttr = geom.attributes.position;
            const sizeAttr = geom.attributes.size;

            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const i3 = i * 3;
                // Apply drag
                velocities[i3]     = velocities[i3]     * drag + gravity.x * dt;
                velocities[i3 + 1] = velocities[i3 + 1] * drag + gravity.y * dt;
                velocities[i3 + 2] = velocities[i3 + 2] * drag + gravity.z * dt;

                // Integrate position
                posAttr.array[i3]     += velocities[i3]     * dt;
                posAttr.array[i3 + 1] += velocities[i3 + 1] * dt;
                posAttr.array[i3 + 2] += velocities[i3 + 2] * dt;

                // Twinkle the size
                const twinkle = 0.5 + 0.5 * Math.sin(elapsed * 0.001 * twinkleSpeeds[i] + twinkleOffsets[i]);
                sizeAttr.array[i] = (0.04 + Math.random() * 0.02) * twinkle * (1 - t * 0.6);
            }
            posAttr.needsUpdate = true;
            sizeAttr.needsUpdate = true;

            // Global alpha fade: fast hold then rapid tail-off
            // Holds bright for first 30%, then smooth fade
            const alpha = t < 0.3 ? 1.0 : Math.max(0, 1.0 - ((t - 0.3) / 0.7));
            particleMat.uniforms.uAlpha.value = alpha;
            particleMat.uniforms.uTime.value = elapsed * 0.001;

            requestAnimationFrame(animateBurst);
        })();

        // === 3. COLORFUL SHOCKWAVE RINGS ===
        createRingEffect(pos, faceNormal, 0xff1744, 400, 6, 1.0);
        setTimeout(() => createRingEffect(pos, faceNormal, 0x00e5ff, 450, 5, 0.8), 50);
        setTimeout(() => createRingEffect(pos, faceNormal, 0xffea00, 350, 4, 0.7), 100);

        // === 4. SECONDARY SHELL (delayed, smaller, different palette slice) ===
        setTimeout(() => {
            const COUNT2 = 300;
            const dur2 = 800;
            const pos2   = new Float32Array(COUNT2 * 3);
            const col2   = new Float32Array(COUNT2 * 3);
            const sz2    = new Float32Array(COUNT2);
            const vel2   = new Float32Array(COUNT2 * 3);

            for (let i = 0; i < COUNT2; i++) {
                const i3 = i * 3;
                pos2[i3]     = pos.x + faceNormal.x * 0.12;
                pos2[i3 + 1] = pos.y + faceNormal.y * 0.12;
                pos2[i3 + 2] = pos.z + faceNormal.z * 0.12;

                const theta2 = Math.random() * Math.PI * 2;
                const phi2 = Math.acos(1 - 1.4 * Math.pow(Math.random(), 0.5));
                const d2 = new THREE.Vector3(
                    Math.sin(phi2) * Math.cos(theta2),
                    Math.sin(phi2) * Math.sin(theta2),
                    Math.cos(phi2)
                ).applyQuaternion(orientQuat);
                d2.x += (Math.random() - 0.5) * 0.12;
                d2.y += (Math.random() - 0.5) * 0.12;
                d2.z += (Math.random() - 0.5) * 0.12;
                d2.normalize();
                const spd2 = 1.8 * (0.85 + Math.random() * 0.3);
                vel2[i3]     = d2.x * spd2;
                vel2[i3 + 1] = d2.y * spd2;
                vel2[i3 + 2] = d2.z * spd2;

                // Use offset palette for variety
                const c2 = fireworkPalette[(i + 5) % fireworkPalette.length];
                col2[i3]     = c2.r;
                col2[i3 + 1] = c2.g;
                col2[i3 + 2] = c2.b;
                sz2[i] = 0.03 + Math.random() * 0.03;
            }

            const g2 = new THREE.BufferGeometry();
            g2.setAttribute('position', new THREE.BufferAttribute(pos2, 3));
            g2.setAttribute('color',    new THREE.BufferAttribute(col2, 3));
            g2.setAttribute('size',     new THREE.BufferAttribute(sz2, 1));

            const m2 = new THREE.ShaderMaterial({
                uniforms: { uAlpha: { value: 1.0 }, uTime: { value: 0.0 } },
                vertexShader: [
                    'attribute float size;',
                    'varying vec3 vColor;',
                    'void main() {',
                    '  vColor = color;',
                    '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
                    '  gl_PointSize = size * (300.0 / -mvPos.z);',
                    '  gl_PointSize = clamp(gl_PointSize, 1.0, 48.0);',
                    '  gl_Position = projectionMatrix * mvPos;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'uniform float uAlpha;',
                    'varying vec3 vColor;',
                    'void main() {',
                    '  float d = length(gl_PointCoord - vec2(0.5));',
                    '  if (d > 0.5) discard;',
                    '  float strength = 1.0 - smoothstep(0.0, 0.5, d);',
                    '  vec3 core = mix(vColor, vec3(1.0), strength * 0.3);',
                    '  gl_FragColor = vec4(core, strength * uAlpha);',
                    '}'
                ].join('\n'),
                transparent: true, depthWrite: false,
                blending: THREE.AdditiveBlending, vertexColors: true
            });

            const pts2 = new THREE.Points(g2, m2);
            cubeGroup.add(pts2);

            const start2 = Date.now();
            (function anim2() {
                const el = Date.now() - start2;
                const t2 = el / dur2;
                if (t2 >= 1) {
                    cubeGroup.remove(pts2);
                    g2.dispose(); m2.dispose();
                    return;
                }
                const dt2 = 0.016;
                const pA2 = g2.attributes.position;
                const sA2 = g2.attributes.size;
                for (let i = 0; i < COUNT2; i++) {
                    const i3 = i * 3;
                    vel2[i3]     = vel2[i3]     * 0.96 + gravity.x * dt2;
                    vel2[i3 + 1] = vel2[i3 + 1] * 0.96 + gravity.y * dt2;
                    vel2[i3 + 2] = vel2[i3 + 2] * 0.96 + gravity.z * dt2;
                    pA2.array[i3]     += vel2[i3]     * dt2;
                    pA2.array[i3 + 1] += vel2[i3 + 1] * dt2;
                    pA2.array[i3 + 2] += vel2[i3 + 2] * dt2;
                    sA2.array[i] = (0.03 + Math.random() * 0.015) * (1 - t2 * 0.5);
                }
                pA2.needsUpdate = true;
                sA2.needsUpdate = true;
                const a2 = t2 < 0.25 ? 1.0 : Math.max(0, 1.0 - ((t2 - 0.25) / 0.75));
                m2.uniforms.uAlpha.value = a2;
                requestAnimationFrame(anim2);
            })();
        }, 100);

        // === 5. POINT LIGHTS (color cycling for firework glow) ===
        const glowLight = new THREE.PointLight(0xff1744, 2.0, 4);
        glowLight.position.copy(pos);
        glowLight.position.add(faceNormal.clone().multiplyScalar(0.2));
        cubeGroup.add(glowLight);
        
        const lightStart = Date.now();
        const lightDuration = 1000;
        const lightColors = [0xff1744, 0x00e5ff, 0xffea00, 0xd500f9, 0x76ff03];
        (function animateLight() {
            const elapsed = Date.now() - lightStart;
            const t = elapsed / lightDuration;
            if (t >= 1) {
                cubeGroup.remove(glowLight);
                return;
            }
            const colorIdx = Math.floor((elapsed / 50)) % lightColors.length;
            glowLight.color.setHex(lightColors[colorIdx]);
            glowLight.intensity = 2.0 * (1 - t * t);
            requestAnimationFrame(animateLight);
        })();
    }

    // Forwarder: findSafeAdjacentTile (moved to pathfinding.js)
    function findSafeAdjacentTile(face, u, v) {
        const ctx = { minCoord: MIN_TILE_COORD, maxCoord: MAX_TILE_COORD, hasBuildingCube: hasBuildingCube };
        return window.Pathfinding.findSafeAdjacentTile(face, u, v, ctx);
    }

    function hasBuildingCube(face, u, v) {
        const tileU = Math.round(u);
        const tileV = Math.round(v);
        return buildingCubes.some(c => c.face === face && c.u === tileU && c.v === tileV) ||
               wizardCubes.some(c => c.face === face && c.u === tileU && c.v === tileV);
    }
    
    // Helper to check if a tile is blocked for a specific entity
    // Respects entity.unitClass.canWalkOnCubes
    function isBlockedForEntity(entity, face, u, v, entityKey) {
        if (isTileOccupiedBySprite(face, u, v, entityKey)) return true;
        if (hasBuildingCube(face, u, v) && !entity.unitClass.canWalkOnCubes) return true;
        return false;
    }

    // ============ MOVEMENT RANGE COMPUTATION (BFS, NO DIAGONALS) ============
    // tileKey and parseTileKey moved to pure.js
    const tileKey = window.Pure.tileKey;
    const parseTileKey = window.Pure.parseTileKey;
    
    // Pathfinding functions moved to pathfinding.js
    // Forwarder: reconstructPathFromCameFrom
    function reconstructPathFromCameFrom(cameFrom, startKey, endKey) {
        return window.Pathfinding.reconstructPathFromCameFrom(cameFrom, startKey, endKey);
    }
    
    // Forwarder: safeGetAdjacentTiles
    function safeGetAdjacentTiles(face, u, v, includeDiagonals = false) {
        const ctx = { minCoord: MIN_TILE_COORD, maxCoord: MAX_TILE_COORD, edgeMap: EDGE_MAP };
        return window.Pathfinding.safeGetAdjacentTiles(face, u, v, includeDiagonals, ctx);
    }
    
    // Forwarder: computeReachableTiles
    function computeReachableTiles(controlledEntity) {
        const ctx = {
            entityKey: controlledCharacter,
            minCoord: MIN_TILE_COORD,
            maxCoord: MAX_TILE_COORD,
            edgeMap: EDGE_MAP,
            turnBasedMode: turnBasedMode,
            isPlayerTurn: isPlayerTurn,
            getRemainingSteps: getRemainingSteps,
            hasBuildingCube: hasBuildingCube,
            isTileOccupiedBySprite: isTileOccupiedBySprite
        };
        return window.Pathfinding.computeReachableTiles(controlledEntity, ctx);
    }
    
    // ============ MOVEMENT RANGE OVERLAY RENDERING ============
    function clearMoveRangeOverlays() {
        const ctx = getUIContext();
        window.UIModule.clearMoveRangeOverlays(ctx);
        moveOverlayGroup = ctx.moveOverlayGroup;
        currentReachableSet = ctx.currentReachableSet;
        reachableCameFrom = ctx.reachableCameFrom;
    }
    
    function showMoveRangeOverlays(reachableSet, cameFrom) {
        const ctx = getUIContext();
        window.UIModule.showMoveRangeOverlays(reachableSet, cameFrom, ctx);
        moveOverlayGroup = ctx.moveOverlayGroup;
        currentReachableSet = ctx.currentReachableSet;
        reachableCameFrom = ctx.reachableCameFrom;
    }
    
    // Update overlays with subtle animation
    function updateMoveRangeOverlays(deltaTime) {
        const ctx = getUIContext();
        window.UIModule.updateMoveRangeOverlays(deltaTime, ctx);
    }

    function createWizardCube(face, u, v) {
        const faceData = FACES[face];
        const cubeGeometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
        const cubeMaterial = new THREE.MeshBasicMaterial({ color: 0x3366cc, transparent: true, opacity: 0.85 });
        const cube = new THREE.Mesh(cubeGeometry, cubeMaterial);

        const tilePos = getWorldPosition(face, u, v);
        cube.position.copy(tilePos).add(faceData.normal.clone().multiplyScalar(0.45));

        const quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
        cube.quaternion.copy(quaternion);

        // Add userData to mesh for click detection
        cube.userData.isBuildingCube = true;
        cube.userData.face = face;
        cube.userData.u = u;
        cube.userData.v = v;

        const cubeEdges = new THREE.EdgesGeometry(cubeGeometry);
        const edges = new THREE.LineSegments(cubeEdges, new THREE.LineBasicMaterial({ color: 0x1a3366, transparent: true, opacity: 0.9 }));
        // Add same userData to edges for click detection
        edges.userData.isBuildingCube = true;
        edges.userData.face = face;
        edges.userData.u = u;
        edges.userData.v = v;
        cube.add(edges);
        cube.add(new THREE.PointLight(0x4488ff, 0.3, 2));
        cubeGroup.add(cube);
        
        wizardCubes.push({ mesh: cube, face, u, v, createdAt: Date.now(), lifetime: 2000, createdAtHalfTurn: halfTurnCounter, createdDuringPlayerTurn: isPlayerTurn });
        createWizardCubeSpawnEffect(face, u, v);
        return wizardCubes[wizardCubes.length - 1];
    }

    function createWizardCubeSpawnEffect(face, u, v) {
        const faceData = FACES[face];
        const pos = getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.5));
        createRingEffect(pos, faceData.normal, 0x4488ff, 300, 2);
    }

    function updateWizardCubes(deltaTime) {
        const now = Date.now();
        for (let i = wizardCubes.length - 1; i >= 0; i--) {
            const cube = wizardCubes[i];
            const elapsed = now - cube.createdAt;
            let shouldExpire = false;
            let fadeProgress = 1.0;
            
            if (turnBasedMode) {
                const halfTurnsSinceCreation = halfTurnCounter - cube.createdAtHalfTurn;
                if (halfTurnsSinceCreation >= 2) { shouldExpire = true; fadeProgress = 0; }
                else if (halfTurnsSinceCreation >= 1) fadeProgress = 0.5;
            } else {
                const remaining = cube.lifetime - elapsed;
                if (remaining < 500) fadeProgress = remaining / 500;
                if (elapsed >= cube.lifetime) shouldExpire = true;
            }
            
            if (fadeProgress < 1.0) {
                cube.mesh.material.opacity = 0.85 * Math.max(0.3, fadeProgress);
                if (cube.mesh.children.length > 1) cube.mesh.children[1].intensity = 0.3 * fadeProgress * (0.5 + 0.5 * Math.sin(elapsed * 0.02));
            } else if (cube.mesh.children.length > 1) {
                cube.mesh.children[1].intensity = 0.3 * (0.7 + 0.3 * Math.sin(elapsed * 0.005));
            }
            
            if (shouldExpire) {
                createWizardCubeFadeEffect(cube.face, cube.u, cube.v);
                cubeGroup.remove(cube.mesh);
                wizardCubes.splice(i, 1);
            }
        }
    }
    
    function createWizardCubeFadeEffect(face, u, v) {
        const faceData = FACES[face];
        const pos = getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.5));
        
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.3, 0.5, 16),
            new THREE.MeshBasicMaterial({ color: 0x4488ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
        );
        ring.position.copy(pos);
        ring.lookAt(pos.clone().add(faceData.normal));
        cubeGroup.add(ring);
        
        const start = Date.now();
        (function animate() {
            const t = (Date.now() - start) / 300;
            if (t >= 1) { cubeGroup.remove(ring); return; }
            ring.scale.set(1 - t * 0.8, 1 - t * 0.8, 1);
            ring.material.opacity = 0.7 * (1 - t);
            requestAnimationFrame(animate);
        })();
    }

    function loadBuildingCubeTexture() {
        return new Promise((resolve) => {
            getCachedTexture('local_assets/decentricity.github.io/wall_neutral_books.webp', (texture) => {
                buildingCubeSideTexture = texture;
                resolve();
            });
            setTimeout(resolve, 5000);
        });
    }

    function createBuildingCubeMaterials(baseColor) {
        const solidMaterial = new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0.85 });
        const sideMaterial = buildingCubeSideTexture ? new THREE.MeshBasicMaterial({ map: buildingCubeSideTexture, transparent: true, opacity: 0.95 }) : solidMaterial;
        return [sideMaterial, sideMaterial, solidMaterial, solidMaterial, sideMaterial, sideMaterial];
    }

    // ============ ITEM SYSTEM ============
    function createRandomItems() {
        items.forEach(item => {
            if (item.mesh && item.mesh.parent) {
                item.mesh.parent.remove(item.mesh);
            }
        });
        items = [];
        
        const config = LEVEL_CONFIGS[currentLevel];
        const itemCounts = config.items;
        
        const itemsToPlace = [];
        for (let i = 0; i < itemCounts.potions; i++) itemsToPlace.push('potion');
        for (let i = 0; i < itemCounts.coins; i++) itemsToPlace.push('coin');
        // Books have visual variants (fire/bomb) but are functionally the same
        const bookTypes = ['fire', 'bomb'];
        for (let i = 0; i < itemCounts.books; i++) {
            itemsToPlace.push({ type: 'book', bookType: bookTypes[Math.floor(Math.random() * bookTypes.length)] });
        }
        
        const validTiles = [];
        
        // Calculate the center of the coordinate system for spawn area avoidance
        const coordCenter = (MIN_TILE_COORD + MAX_TILE_COORD) / 2;
        
        Object.keys(FACES).forEach(faceName => {
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    if (hasBuildingCubeOnly(faceName, tileU, tileV)) continue;
                    // Avoid spawn areas - check distance from center of coordinate system
                    const distFromCenter = Math.abs(tileU - coordCenter) + Math.abs(tileV - coordCenter);
                    if (faceName === '+Z' && distFromCenter <= 1.5) continue;
                    if (faceName === '-Z' && distFromCenter <= 1.5) continue;
                    if (faceName === '+X' && distFromCenter <= 1.5) continue;
                    validTiles.push({ face: faceName, u: tileU, v: tileV });
                }
            }
        });
        
        // Shuffle valid tiles
        for (let i = validTiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [validTiles[i], validTiles[j]] = [validTiles[j], validTiles[i]];
        }
        
        // Place items
        for (let i = 0; i < Math.min(itemsToPlace.length, validTiles.length); i++) {
            createItem(validTiles[i].face, validTiles[i].u, validTiles[i].v, itemsToPlace[i]);
        }
    }
    
    function createItem(face, u, v, type) {
        const faceData = FACES[face];
        const itemGroup = new THREE.Group();
        
        // Allow type to be a string or an object
        const itemSpec = (typeof type === 'string') ? { type: type } : type;
        
        let itemMesh;
        switch (itemSpec.type) {
            case 'potion': itemMesh = createPotionMesh(); break;
            case 'coin': itemMesh = createCoinMesh(); break;
            case 'book': itemMesh = createBookMesh(itemSpec.bookType); break;
        }
        itemGroup.add(itemMesh);
        
        const tilePos = getWorldPosition(face, u, v);
        itemGroup.position.copy(tilePos).add(faceData.normal.clone().multiplyScalar(0.01));
        
        const quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
        itemGroup.quaternion.copy(quaternion);
        
        cubeGroup.add(itemGroup);
        items.push({ mesh: itemGroup, face, u, v, type: itemSpec.type, bookType: itemSpec.bookType || null, bobTime: Math.random() * Math.PI * 2, active: true });
    }
    
    function createPotionMesh() {
        const group = new THREE.Group();
        
        // Glass bottle base (rounded bottom)
        const baseGeom = new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
        const glassMaterial = new THREE.MeshBasicMaterial({ color: 0xd4e6f1, transparent: true, opacity: 0.4 });
        const base = new THREE.Mesh(baseGeom, glassMaterial);
        base.position.y = 0.08;
        group.add(base);
        
        // Glass bottle body (cylinder connecting to neck)
        const bodyGeom = new THREE.CylinderGeometry(0.14, 0.16, 0.22, 12);
        const body = new THREE.Mesh(bodyGeom, glassMaterial);
        body.position.y = 0.24;
        group.add(body);
        
        // Glass bottle neck (narrower)
        const neckGeom = new THREE.CylinderGeometry(0.06, 0.10, 0.18, 10);
        const neck = new THREE.Mesh(neckGeom, glassMaterial);
        neck.position.y = 0.44;
        group.add(neck);
        
        // Purple liquid inside (slightly smaller than bottle)
        const liquidBaseGeom = new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
        const liquidMaterial = new THREE.MeshBasicMaterial({ color: 0x9b59b6, transparent: true, opacity: 0.85 });
        const liquidBase = new THREE.Mesh(liquidBaseGeom, liquidMaterial);
        liquidBase.position.y = 0.08;
        group.add(liquidBase);
        
        const liquidBodyGeom = new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10);
        const liquidBody = new THREE.Mesh(liquidBodyGeom, liquidMaterial);
        liquidBody.position.y = 0.22;
        group.add(liquidBody);
        
        // Liquid surface (top of the liquid in the neck area)
        const liquidTopGeom = new THREE.CylinderGeometry(0.07, 0.11, 0.06, 10);
        const liquidTop = new THREE.Mesh(liquidTopGeom, liquidMaterial);
        liquidTop.position.y = 0.34;
        group.add(liquidTop);
        
        // Cork stopper
        const corkGeom = new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8);
        const corkMaterial = new THREE.MeshBasicMaterial({ color: 0x8b5a2b });
        const cork = new THREE.Mesh(corkGeom, corkMaterial);
        cork.position.y = 0.56;
        group.add(cork);
        
        // Purple glow effect
        const glow = new THREE.PointLight(0x9b59b6, 0.4, 1.8);
        glow.position.y = 0.2;
        group.add(glow);
        
        return group;
    }
    
    function createCoinMesh() {
        const group = new THREE.Group();
        const coinGeom = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16);
        const coin = new THREE.Mesh(coinGeom, new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.95 }));
        coin.position.y = 0.2;
        coin.rotation.z = Math.PI / 2;
        group.add(coin);
        const glow = new THREE.PointLight(0xffd700, 0.25, 1.2);
        glow.position.y = 0.2;
        group.add(glow);
        return group;
    }
    
    function createBookMesh(bookType) {
        const group = new THREE.Group();
        
        // Default to 'fire' if bookType not specified
        const type = bookType || 'fire';
        const emoji = type === 'bomb' ? '🧨' : '🔥';
        
        // Generate a random light color (not white)
        // Use HSL: random hue, high saturation (40-70%), high lightness (70-90%)
        const hue = Math.random(); // 0-1
        const saturation = 0.4 + Math.random() * 0.3; // 0.4-0.7
        const lightness = 0.7 + Math.random() * 0.2; // 0.7-0.9
        const coverColor = new THREE.Color().setHSL(hue, saturation, lightness);
        
        // Convert to hex string for canvas background
        const coverHex = '#' + coverColor.getHexString();
        
        // Create canvas texture with emoji for front/back faces
        const canvasSize = 128;
        const canvas = document.createElement('canvas');
        canvas.width = canvasSize;
        canvas.height = canvasSize;
        const ctx = canvas.getContext('2d');
        
        // Light color background (matching cover)
        ctx.fillStyle = coverHex;
        ctx.fillRect(0, 0, canvasSize, canvasSize);
        
        // Draw centered emoji
        ctx.font = `${canvasSize * 0.6}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, canvasSize / 2, canvasSize / 2);
        
        const emojiTexture = new THREE.CanvasTexture(canvas);
        emojiTexture.magFilter = THREE.NearestFilter;
        emojiTexture.minFilter = THREE.NearestFilter;
        
        // Cover materials
        const coverMaterial = new THREE.MeshBasicMaterial({ color: coverColor, transparent: true, opacity: 0.95 });
        const emojiMaterial = new THREE.MeshBasicMaterial({ map: emojiTexture, transparent: true, opacity: 0.95 });
        
        // Front cover (thin box with emoji on front and back)
        const frontCoverGeom = new THREE.BoxGeometry(0.36, 0.46, 0.02);
        const frontCover = new THREE.Mesh(frontCoverGeom, emojiMaterial);
        frontCover.position.set(0, 0.25, 0.06);
        group.add(frontCover);
        
        // Back cover (thin box with emoji on front and back)
        const backCoverGeom = new THREE.BoxGeometry(0.36, 0.46, 0.02);
        const backCover = new THREE.Mesh(backCoverGeom, emojiMaterial);
        backCover.position.set(0, 0.25, -0.06);
        group.add(backCover);
        
        // Spine (left edge of the book)
        const spineGeom = new THREE.BoxGeometry(0.04, 0.46, 0.10);
        const spine = new THREE.Mesh(spineGeom, coverMaterial);
        spine.position.set(-0.16, 0.25, 0);
        group.add(spine);
        
        // Pages block (slightly smaller than cover footprint, slightly taller so top/bottom edges show)
        const pagesGeom = new THREE.BoxGeometry(0.30, 0.44, 0.08);
        const pages = new THREE.Mesh(pagesGeom, new THREE.MeshBasicMaterial({ color: 0xfff8dc }));
        pages.position.set(0.04, 0.25, 0);
        group.add(pages);
        
        return group;
    }
    
    function hasBuildingCubeOnly(face, u, v) {
        return buildingCubes.some(c => c.face === face && c.u === Math.round(u) && c.v === Math.round(v));
    }
    
    function updateItems(deltaTime) {
        for (let i = items.length - 1; i >= 0; i--) {
            const item = items[i];
            if (!item.active) continue;
            
            const faceData = FACES[item.face];
            item.bobTime += deltaTime * 2;
            const bobOffset = Math.sin(item.bobTime) * 0.05;
            item.mesh.children[0].rotation.y += deltaTime * 0.5;
            
            const basePos = getWorldPosition(item.face, item.u, item.v);
            item.mesh.position.copy(basePos).add(faceData.normal.clone().multiplyScalar(0.01 + bobOffset));
            
            if (checkSpriteOnTile(item.face, item.u, item.v)) collectItem(item, i);
        }
    }
    
    function checkSpriteOnTile(face, u, v) {
        const tileU = Math.round(u);
        const tileV = Math.round(v);
        return allUnits.some(({ entity, key }) => {
            const isControlled = isControlledByLocalPlayer(key, entity);
            const nav = isControlled ? navigation : entity;
            let entityFace, entityU, entityV;
            if (nav.isHopping) {
                entityFace = nav.hopEndFace;
                entityU = Math.round(nav.hopEndU);
                entityV = Math.round(nav.hopEndV);
            } else {
                entityFace = entity.face;
                entityU = Math.round(entity.u);
                entityV = Math.round(entity.v);
            }
            return face === entityFace && tileU === entityU && tileV === entityV;
        });
    }
    
    function getSpriteOnTile(face, u, v) {
        const tileU = Math.round(u);
        const tileV = Math.round(v);
        for (const { entity, key } of allUnits) {
            const isControlled = isControlledByLocalPlayer(key, entity);
            const nav = isControlled ? navigation : entity;
            let entityFace, entityU, entityV;
            if (nav.isHopping) {
                entityFace = nav.hopEndFace;
                entityU = Math.round(nav.hopEndU);
                entityV = Math.round(nav.hopEndV);
            } else {
                entityFace = entity.face;
                entityU = Math.round(entity.u);
                entityV = Math.round(entity.v);
            }
            if (face === entityFace && tileU === entityU && tileV === entityV) return key;
        }
        return null;
    }
    
    function collectItem(item, index) {
        item.active = false;
        const collector = getSpriteOnTile(item.face, item.u, item.v);
        
        if (item.type === 'potion' && collector) {
            const entity = getUnitByKey(collector);
            if (entity) {
                entity.currentHP = Math.min(entity.maxHP, entity.currentHP + Math.floor(entity.maxHP * 0.5));
                SoundManager.playHeal();
            }
            spawnReplacementPotion(item.face);
        }
        
        // Coins add to player's coin count (collected by any blue team unit)
        if (item.type === 'coin' && collector) {
            const entity = getUnitByKey(collector);
            if (entity && isOnBlueTeam(entity)) {
                playerCoins++;
                updateCoinDisplay();
                SoundManager.playCoinCollect();
            }
        }
        
        // Books: Blue player gets inventory choice, Red AI auto-consumes on next attack
        if (item.type === 'book' && collector) {
            const entity = getUnitByKey(collector);
            if (entity) {
                const bookType = item.bookType || 'fire';
                if (isOnBlueTeam(entity)) {
                    // Blue team: add to inventory for player selection
                    playerBookInventory.push(bookType);
                    playerBooks = playerBookInventory.length;
                    updateBookDisplay();
                    renderBookInventory();
                    SoundManager.playCoinCollect();
                } else {
                    // Red team: old auto-consume behavior (set nextAttackType on pickup)
                    entity.nextAttackType = bookType;
                }
            }
        }
        
        createItemCollectEffect(item.face, item.u, item.v, item.type);
        cubeGroup.remove(item.mesh);
        items.splice(index, 1);
    }
    
    // Check if blue team unit passes through a coin tile during hop
    function checkCoinPassThrough(entityKey, fromFace, fromU, fromV, toFace, toU, toV) {
        const entity = getUnitByKey(entityKey);
        if (!entity || !isOnBlueTeam(entity)) return;
        
        // Only check same-face movement for pass-through
        if (fromFace !== toFace) return;
        
        // Check intermediate tiles along the path
        const du = toU - fromU;
        const dv = toV - fromV;
        const steps = Math.max(Math.abs(du), Math.abs(dv));
        
        if (steps <= 1) return; // No intermediate tiles
        
        for (let i = 1; i < steps; i++) {
            const checkU = Math.round(fromU + (du / steps) * i);
            const checkV = Math.round(fromV + (dv / steps) * i);
            
            // Check for coins at this position
            for (let j = items.length - 1; j >= 0; j--) {
                const item = items[j];
                if (!item.active || item.type !== 'coin') continue;
                if (item.face === fromFace && Math.round(item.u) === checkU && Math.round(item.v) === checkV) {
                    // Collect this coin
                    playerCoins++;
                    updateCoinDisplay();
                    createItemCollectEffect(item.face, item.u, item.v, 'coin');
                    cubeGroup.remove(item.mesh);
                    item.active = false;
                    items.splice(j, 1);
                }
            }
        }
    }
    
    function updateCoinDisplay() {
        updateResourcesDisplay();
    }
    
    function updateBookDisplay() {
        updateResourcesDisplay();
        renderBookInventory();
    }
    
    // Book inventory container management - creates/retrieves the UI container
    function ensureBookInventoryContainer() {
        let el = document.getElementById('book-inventory');
        if (!el) {
            el = document.createElement('div');
            el.id = 'book-inventory';
            const footer = document.getElementById('unit-footer');
            const resources = document.getElementById('resources-display');
            if (footer && resources) {
                footer.insertBefore(el, resources.nextSibling); // right of resources, left of unit cards
            } else if (footer) {
                footer.insertBefore(el, footer.firstChild);
            }
        }
        return el;
    }
    
    // Render the book inventory chips for player selection
    function renderBookInventory() {
        const el = ensureBookInventoryContainer();
        if (!el) return;
        el.innerHTML = '';
        playerBookInventory.forEach((type, idx) => {
            const chip = document.createElement('button');
            chip.className = 'book-chip' + (selectedBookType === type ? ' selected' : '');
            chip.dataset.bookType = type;
            chip.textContent = (type === 'bomb') ? '🧨' : '🔥';
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectedBookType = type;
                renderBookInventory();
            });
            el.appendChild(chip);
        });
    }
    
    // Consume the selected book for player attack
    function consumeSelectedBookForAttack() {
        if (!selectedBookType) return null;
        const idx = playerBookInventory.indexOf(selectedBookType);
        if (idx === -1) return null;
        const t = selectedBookType;
        playerBookInventory.splice(idx, 1);
        selectedBookType = null;
        playerBooks = playerBookInventory.length;
        updateBookDisplay();
        renderBookInventory();
        return t;
    }
    
    function updateResourcesDisplay() {
        let resourcesDisplay = document.getElementById('resources-display');
        if (!resourcesDisplay) {
            resourcesDisplay = document.createElement('div');
            resourcesDisplay.id = 'resources-display';
            const footer = document.getElementById('unit-footer');
            if (footer) {
                footer.insertBefore(resourcesDisplay, footer.firstChild);
            }
        }
        resourcesDisplay.innerHTML = `<span class="resource-line">🪙 ${playerCoins}</span><span class="resource-line">📚 ${playerBooks}</span>`;
    }
    
    function spawnReplacementPotion(excludeFace) {
        const otherFaces = Object.keys(FACES).filter(f => f !== excludeFace);
        const validTiles = [];
        otherFaces.forEach(faceName => {
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    if (hasBuildingCubeOnly(faceName, tileU, tileV)) continue;
                    if (isTileOccupiedBySprite(faceName, tileU, tileV, null)) continue;
                    if (items.some(i => i.active && i.face === faceName && Math.round(i.u) === tileU && Math.round(i.v) === tileV)) continue;
                    validTiles.push({ face: faceName, u: tileU, v: tileV });
                }
            }
        });
        if (validTiles.length === 0) return;
        const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
        createItem(tile.face, tile.u, tile.v, 'potion');
    }
    
    function createItemCollectEffect(face, u, v, type) {
        const faceData = FACES[face];
        const pos = getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.3));
        createRingEffect(pos, faceData.normal, { potion: 0xcc44ff, coin: 0xffd700, book: 0x8b0000 }[type], 400, 3, 0.9);
    }

    function createRandomBuildingCubes() {
        buildingCubes.forEach(c => {
            if (c.mesh && c.mesh.parent) {
                c.mesh.parent.remove(c.mesh);
            }
        });
        buildingCubes = [];
        
        const buildingColors = [0x3a3a3a, 0x4a4a4a, 0x5a5a5a, 0x2a2a2a, 0x6a6a6a, 0x454545, 0x555555, 0x353535];
        
        // Check for preset level design
        const design = getLevelDesign(currentLevel);
        
        // If preset exists, use it; otherwise fall back to random generation
        if (design) {
            // Place preset building cubes
            if (design.buildingCubes && Array.isArray(design.buildingCubes)) {
                design.buildingCubes.forEach(function(item) {
                    const faceData = FACES[item.face];
                    if (!faceData) return;
                    
                    const cube = createPresetBuildingCube(item, faceData, buildingColors);
                    cubeGroup.add(cube);
                    buildingCubes.push({ mesh: cube, face: item.face, u: item.u, v: item.v });
                });
            }
            
            // Place preset alt cubes (trees/rocks)
            if (design.altCubes && Array.isArray(design.altCubes)) {
                design.altCubes.forEach(function(item) {
                    const faceData = FACES[item.face];
                    if (!faceData) return;
                    
                    const cube = createPresetAltCube(item, faceData);
                    cubeGroup.add(cube);
                    buildingCubes.push({ mesh: cube, face: item.face, u: item.u, v: item.v });
                });
            }
            return;
        }
        
        // === RANDOM GENERATION FALLBACK (unchanged logic) ===
        const allTiles = [];
        
        Object.keys(FACES).forEach(faceName => {
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    allTiles.push({ face: faceName, u: tileU, v: tileV });
                }
            }
        });

        const numCubes = Math.floor(allTiles.length * (0.2 + Math.random() * 0.1));
        for (let i = allTiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [allTiles[i], allTiles[j]] = [allTiles[j], allTiles[i]];
        }

        // Calculate the center of the coordinate system for spawn area avoidance
        const coordCenter = (MIN_TILE_COORD + MAX_TILE_COORD) / 2;

        for (let i = 0; i < numCubes; i++) {
            const tile = allTiles[i];
            const faceData = FACES[tile.face];
            
            // Avoid spawn areas - check distance from center of coordinate system
            const distFromCenter = Math.abs(tile.u - coordCenter) + Math.abs(tile.v - coordCenter);
            if (tile.face === '+Z' && distFromCenter <= 1.5) continue;
            if (tile.face === '-Z' && distFromCenter <= 1.5) continue;

            let cube;
            
            // Check if we should use an alternative cube mesh (tree or rock)
            if (window.AltCubes && window.AltCubes.shouldReplace()) {
                // Create alternative mesh (tree or rock)
                cube = window.AltCubes.createAltCube(tile.face, tile.u, tile.v, faceData, faceData.normal);
                
                // Position on the tile surface
                const tilePos = getWorldPosition(tile.face, tile.u, tile.v);
                cube.position.copy(tilePos);
                
                // Orient to face normal
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
                cube.quaternion.copy(quaternion);
            } else {
                // Create standard cube
                const cubeGeometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
                cube = new THREE.Mesh(cubeGeometry, createBuildingCubeMaterials(buildingColors[Math.floor(Math.random() * buildingColors.length)]));
                
                // getWorldPosition now correctly centers tiles
                const tilePos = getWorldPosition(tile.face, tile.u, tile.v);
                cube.position.copy(tilePos).add(faceData.normal.clone().multiplyScalar(0.45));
                
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
                cube.quaternion.copy(quaternion);
                
                // Add userData to mesh for click detection
                cube.userData.isBuildingCube = true;
                cube.userData.face = tile.face;
                cube.userData.u = tile.u;
                cube.userData.v = tile.v;
                
                const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cubeGeometry), new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.9 }));
                // Add same userData to edges for click detection
                edges.userData.isBuildingCube = true;
                edges.userData.face = tile.face;
                edges.userData.u = tile.u;
                edges.userData.v = tile.v;
                cube.add(edges);
            }
            
            cubeGroup.add(cube);
            buildingCubes.push({ mesh: cube, face: tile.face, u: tile.u, v: tile.v });
        }
    }

    // Helper: create a building cube from preset data
    function createPresetBuildingCube(item, faceData, buildingColors) {
        const cubeGeometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
        const cube = new THREE.Mesh(cubeGeometry, createBuildingCubeMaterials(buildingColors[Math.floor(Math.random() * buildingColors.length)]));
        
        const tilePos = getWorldPosition(item.face, item.u, item.v);
        cube.position.copy(tilePos).add(faceData.normal.clone().multiplyScalar(0.45));
        
        const quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
        cube.quaternion.copy(quaternion);
        
        cube.userData.isBuildingCube = true;
        cube.userData.face = item.face;
        cube.userData.u = item.u;
        cube.userData.v = item.v;
        
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cubeGeometry), new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.9 }));
        edges.userData.isBuildingCube = true;
        edges.userData.face = item.face;
        edges.userData.u = item.u;
        edges.userData.v = item.v;
        cube.add(edges);
        
        return cube;
    }

    // Helper: create an alt cube (tree/rock) from preset data
    function createPresetAltCube(item, faceData) {
        var type = item.type || 'tree';
        var cube;
        
        if (window.AltCubes) {
            cube = window.AltCubes.createAltCubeMesh(type);
            cube.userData.isBuildingCube = true;
            cube.userData.isAltCube = true;  // Mark as alt cube for wireframe visibility control
            cube.userData.face = item.face;
            cube.userData.u = item.u;
            cube.userData.v = item.v;
            
            // Add edge outline box for click detection (matches AltCubes.createAltCube)
            // Wireframes start hidden and are shown only when a rogue is selected
            var outlineGeom = new THREE.BoxGeometry(0.9, 0.9, 0.9);
            var edgesMaterial = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.3 });
            var edges = new THREE.LineSegments(new THREE.EdgesGeometry(outlineGeom), edgesMaterial);
            edges.userData.isBuildingCube = true;
            edges.userData.face = item.face;
            edges.userData.u = item.u;
            edges.userData.v = item.v;
            edges.position.y = 0.45;
            edges.visible = false;  // Hidden by default, shown when rogue selected
            cube.add(edges);
        } else {
            // Fallback to simple placeholder if AltCubes not available
            var geom = new THREE.BoxGeometry(0.9, 0.9, 0.9);
            var mat = new THREE.MeshBasicMaterial({ color: 0x228b22, transparent: true, opacity: 0.8 });
            cube = new THREE.Mesh(geom, mat);
            cube.userData.isBuildingCube = true;
            cube.userData.face = item.face;
            cube.userData.u = item.u;
            cube.userData.v = item.v;
        }
        
        var tilePos = getWorldPosition(item.face, item.u, item.v);
        cube.position.copy(tilePos);
        
        var quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
        cube.quaternion.copy(quaternion);
        
        return cube;
    }

    // Update alt cube (tree/rock) wireframe visibility based on controlled unit
    // Wireframes are only shown when a rogue (canWalkOnCubes) is selected
    function updateAltCubeWireframes() {
        const controlledEntity = getControlledEntity();
        const showWireframes = controlledEntity && controlledEntity.unitClass && controlledEntity.unitClass.canWalkOnCubes;
        
        buildingCubes.forEach(cubeData => {
            const mesh = cubeData.mesh;
            if (!mesh || !mesh.userData.isAltCube) return;
            
            // Find LineSegments children (wireframe edges)
            mesh.children.forEach(child => {
                if (child instanceof THREE.LineSegments) {
                    child.visible = showWireframes;
                }
            });
        });
    }

    function createDestinationMarker() {
        const ctx = getUIContext();
        window.UIModule.createDestinationMarker(ctx);
        destinationMarker = ctx.destinationMarker;
    }

    // ============ UNIT MESH CREATION ============
    function createUnitMesh(textureUrl) {
        const geometry = new THREE.PlaneGeometry(0.9, 0.9);
        const material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 });
        const mesh = new THREE.Mesh(geometry, material);
        
        getCachedTexture(textureUrl, (texture) => {
            mesh.material.map = texture;
            mesh.material.needsUpdate = true;
        });
        
        cubeGroup.add(mesh);
        return mesh;
    }

    // ============ MERCHANT CREATION ============
    // Helper to check if a tile is blocked for merchant (cube, item, or unit)
    function isTileBlockedForMerchant(face, u, v) {
        const tileU = Math.round(u);
        const tileV = Math.round(v);
        
        // Check for building cubes (including wizard cubes)
        if (hasBuildingCube(face, tileU, tileV)) return true;
        
        // Check for units
        if (isTileOccupiedBySprite(face, tileU, tileV, null)) return true;
        
        // Check for items
        for (const item of items) {
            if (!item.active) continue;
            if (item.face === face && Math.round(item.u) === tileU && Math.round(item.v) === tileV) {
                return true;
            }
        }
        
        return false;
    }

    function createMerchant() {
        // Find valid spawn positions away from units, cubes, and items
        const validTiles = [];
        
        Object.keys(FACES).forEach(faceName => {
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    if (isTileBlockedForMerchant(faceName, tileU, tileV)) continue;
                    validTiles.push({ face: faceName, u: tileU, v: tileV });
                }
            }
        });
        
        // Shuffle tiles
        for (let i = validTiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [validTiles[i], validTiles[j]] = [validTiles[j], validTiles[i]];
        }
        
        // Spawn Roo merchant
        const rooSpawnTile = validTiles[0] || { face: '+X', u: 0, v: 0 };
        merchant = createMerchantState(rooSpawnTile.face, rooSpawnTile.u, rooSpawnTile.v);
        
        // Create Roo merchant mesh
        const geometry = new THREE.PlaneGeometry(0.9, 0.9);
        const material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 });
        merchantMesh = new THREE.Mesh(geometry, material);
        
        getCachedTexture('local_assets/decentricity.github.io/roo.webp', (texture) => {
            merchantMesh.material.map = texture;
            merchantMesh.material.needsUpdate = true;
        });
        
        cubeGroup.add(merchantMesh);
        
        // Spawn Nai merchant on a different tile
        const naiSpawnTile = validTiles[1] || validTiles[0] || { face: '-X', u: 0, v: 0 };
        naiMerchant = createMerchantState(naiSpawnTile.face, naiSpawnTile.u, naiSpawnTile.v);
        
        // Create Nai merchant mesh
        const naiGeometry = new THREE.PlaneGeometry(0.9, 0.9);
        const naiMaterial = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 });
        naiMerchantMesh = new THREE.Mesh(naiGeometry, naiMaterial);
        
        getCachedTexture('local_assets/decentricity.github.io/nai.webp', (texture) => {
            naiMerchantMesh.material.map = texture;
            naiMerchantMesh.material.needsUpdate = true;
        });
        
        cubeGroup.add(naiMerchantMesh);
    }

    // easeInOutQuad moved to pure.js
    const easeInOutQuad = window.Pure.easeInOutQuad;

    function getDisplayCoords(entity, nav) {
        if (nav.isHopping) {
            const e = easeInOutQuad(nav.hopProgress);
            return { u: nav.hopStartU + (nav.hopEndU - nav.hopStartU) * e, v: nav.hopStartV + (nav.hopEndV - nav.hopStartV) * e };
        }
        return { u: Math.round(entity.u), v: Math.round(entity.v) };
    }

    function billboardToCamera(mesh, faceNormal) {
        // Reuse pre-allocated vectors to avoid per-frame allocations
        const worldUp = _tempVec3A.copy(faceNormal).applyQuaternion(cubeGroup.quaternion).normalize();
        mesh.getWorldPosition(_tempVec3B);
        camera.getWorldPosition(_tempVec3C);
        
        const toCamera = _tempVec3C.sub(_tempVec3B);
        toCamera.sub(_tempVec3D.copy(worldUp).multiplyScalar(toCamera.dot(worldUp)));
        
        if (toCamera.lengthSq() > 0.0001) {
            toCamera.normalize();
            const worldRight = _tempVec3D.crossVectors(worldUp, toCamera).normalize();
            const worldForward = _tempVec3E.crossVectors(worldRight, worldUp).normalize();
            const worldQuat = _tempQuat.setFromRotationMatrix(_tempMat4.makeBasis(worldRight, worldUp, worldForward));
            mesh.quaternion.copy(cubeGroup.quaternion).invert().multiply(worldQuat);
        }
    }

    function updateMerchantMesh(deltaTime) {
        if (merchant && merchantMesh) updateSingleMerchantMesh(merchant, merchantMesh, deltaTime);
        if (naiMerchant && naiMerchantMesh) updateSingleMerchantMesh(naiMerchant, naiMerchantMesh, deltaTime);
    }
    
    function updateSingleMerchantMesh(m, mesh, deltaTime) {
        const faceData = FACES[m.face];
        const { u, v } = getDisplayCoords(m, m);
        const pos = getWorldPosition(m.face, u, v);
        
        const hopH = m.isHopping ? HOP_HEIGHT * 4 * m.hopProgress * (1 - m.hopProgress) : 0;
        if (m.isMoving && !m.isHopping) m.bobTime += deltaTime * BOB_SPEED;
        const bob = (m.isMoving && !m.isHopping) ? Math.sin(m.bobTime) * BOB_AMOUNT : 0;
        
        pos.add(faceData.normal.clone().multiplyScalar(0.45 + bob + hopH));
        mesh.position.copy(pos);
        billboardToCamera(mesh, faceData.normal);
    }

    function updateMerchant(deltaTime) {
        if (merchant && !merchantDialogOpen) updateSingleMerchant(merchant, deltaTime);
        if (naiMerchant && !merchantDialogOpen) updateSingleMerchant(naiMerchant, deltaTime);
        
        // Resolve merchant overlap with any unit (blue or red)
        resolveMerchantOverlap(merchant);
        resolveMerchantOverlap(naiMerchant);
    }
    
    // Helper to move merchant if any unit lands on its tile
    function resolveMerchantOverlap(merchantData) {
        if (!merchantData) return;
        // Don't move if already hopping
        if (merchantData.isHopping) return;
        
        // Find any unit on the merchant tile
        const mFace = merchantData.face;
        const mU = Math.round(merchantData.u);
        const mV = Math.round(merchantData.v);
        
        const overlap = allUnits.some(({ entity }) => 
            entity.face === mFace && 
            Math.round(entity.u) === mU && 
            Math.round(entity.v) === mV
        );
        
        if (!overlap) return;
        
        // Try adjacent tiles first
        const candidates = [
            { face: mFace, u: mU + 1, v: mV },
            { face: mFace, u: mU - 1, v: mV },
            { face: mFace, u: mU, v: mV + 1 },
            { face: mFace, u: mU, v: mV - 1 }
        ].filter(t => 
            t.u >= MIN_TILE_COORD && t.u <= MAX_TILE_COORD && 
            t.v >= MIN_TILE_COORD && t.v <= MAX_TILE_COORD
        );
        
        const valid = candidates.filter(t => !isTileBlockedForMerchant(t.face, t.u, t.v));
        
        if (valid.length > 0) {
            const dest = valid[Math.floor(Math.random() * valid.length)];
            startMerchantHopFor(merchantData, mFace, mU, mV, dest.face, dest.u, dest.v);
            return;
        }
        
        // No adjacent space: teleport to a random tile
        teleportMerchantToRandomTile(merchantData);
    }
    
    function updateSingleMerchant(merchantData, deltaTime) {
        // Handle hopping
        if (merchantData.isHopping) {
            merchantData.hopProgress += deltaTime / HOP_DURATION;
            if (merchantData.hopProgress >= 1) {
                merchantData.face = merchantData.hopEndFace;
                merchantData.u = merchantData.hopEndU;
                merchantData.v = merchantData.hopEndV;
                merchantData.isHopping = false;
                merchantData.hopProgress = 0;
                
                // Handle edge transition
                if (merchantData.u > MAX_TILE_COORD + 0.5 || merchantData.u < MIN_TILE_COORD - 0.5 || 
                    merchantData.v > MAX_TILE_COORD + 0.5 || merchantData.v < MIN_TILE_COORD - 0.5) {
                    handleUnitEdgeTransition(merchantData);
                    merchantData.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(merchantData.u)));
                    merchantData.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(merchantData.v)));
                }
            }
            return;
        }
        
        // In turn-based mode, only move during merchant phase
        if (turnBasedMode) {
            return;
        }
        
        // Real-time mode: wander randomly
        merchantData.waitTimer -= deltaTime;
        if (merchantData.waitTimer <= 0) {
            pickMerchantDestinationFor(merchantData);
            merchantData.waitTimer = 1.0 + Math.random() * 2.0;
        }
    }
    
    function pickMerchantDestinationFor(merchantData) {
        const bestMove = findMerchantBestMoveFor(merchantData);
        if (bestMove) {
            startMerchantHopFor(merchantData, merchantData.face, merchantData.u, merchantData.v, bestMove.face, bestMove.u, bestMove.v);
        }
    }
    
    function findMerchantBestMoveFor(merchantData) {
        const currentU = Math.round(merchantData.u);
        const currentV = Math.round(merchantData.v);
        const currentFace = merchantData.face;
        
        const possibleMoves = [
            { face: currentFace, u: currentU + 1, v: currentV },
            { face: currentFace, u: currentU - 1, v: currentV },
            { face: currentFace, u: currentU, v: currentV + 1 },
            { face: currentFace, u: currentU, v: currentV - 1 }
        ].filter(move => {
            if (move.u < MIN_TILE_COORD || move.u > MAX_TILE_COORD || 
                move.v < MIN_TILE_COORD || move.v > MAX_TILE_COORD) return false;
            if (isTileBlockedForMerchant(move.face, move.u, move.v)) return false;
            // Also check if other merchant is there
            if (merchant && move.face === merchant.face && 
                move.u === Math.round(merchant.u) && move.v === Math.round(merchant.v)) return false;
            if (naiMerchant && move.face === naiMerchant.face && 
                move.u === Math.round(naiMerchant.u) && move.v === Math.round(naiMerchant.v)) return false;
            return true;
        });
        
        if (possibleMoves.length === 0) return null;
        
        let bestMove = null;
        let bestScore = -Infinity;
        
        for (const move of possibleMoves) {
            let minDist = Infinity;
            
            for (const { entity } of allUnits) {
                if (entity.face === move.face) {
                    const dist = Math.abs(move.u - entity.u) + Math.abs(move.v - entity.v);
                    minDist = Math.min(minDist, dist);
                }
            }
            
            const score = minDist + Math.random() * 0.5;
            
            if (score > bestScore) {
                bestScore = score;
                bestMove = move;
            }
        }
        
        return bestMove;
    }
    
    function startMerchantHopFor(merchantData, fromFace, fromU, fromV, toFace, toU, toV) {
        merchantData.isHopping = true;
        merchantData.isMoving = true;
        merchantData.hopProgress = 0;
        merchantData.hopStartFace = fromFace;
        merchantData.hopStartU = fromU;
        merchantData.hopStartV = fromV;
        merchantData.hopEndFace = toFace;
        merchantData.hopEndU = toU;
        merchantData.hopEndV = toV;
        
        const du = toU - fromU;
        const dv = toV - fromV;
        if (Math.abs(du) > 0.01 || Math.abs(dv) > 0.01) {
            merchantData.facingAngle = Math.atan2(du, dv);
        }
    }

    function executeMerchantTurn() {
        if (!turnBasedMode) return;
        
        merchantMovesRemaining = merchant ? MERCHANT_MOVES_PER_TURN : 0;
        naiMovesRemaining = naiMerchant ? MERCHANT_MOVES_PER_TURN : 0;
        executeMerchantStep();
    }

    function executeMerchantStep() {
        const rooMoving = merchant && merchantMovesRemaining > 0;
        const naiMoving = naiMerchant && naiMovesRemaining > 0;
        
        if (!rooMoving && !naiMoving) return;
        
        // Wait for any hopping to finish
        if ((merchant && merchant.isHopping) || (naiMerchant && naiMerchant.isHopping)) {
            setTimeout(executeMerchantStep, 100);
            return;
        }
        
        // Move Roo
        if (rooMoving) {
            const bestMove = findMerchantBestMoveFor(merchant);
            if (bestMove) {
                startMerchantHopFor(merchant, merchant.face, merchant.u, merchant.v, bestMove.face, bestMove.u, bestMove.v);
                merchantMovesRemaining--;
            } else {
                merchantMovesRemaining = 0;
            }
        }
        
        // Move Nai
        if (naiMoving) {
            const bestMove = findMerchantBestMoveFor(naiMerchant);
            if (bestMove) {
                startMerchantHopFor(naiMerchant, naiMerchant.face, naiMerchant.u, naiMerchant.v, bestMove.face, bestMove.u, bestMove.v);
                naiMovesRemaining--;
            } else {
                naiMovesRemaining = 0;
            }
        }
        
        // Schedule next step if either still has moves
        if (merchantMovesRemaining > 0 || naiMovesRemaining > 0) {
            setTimeout(executeMerchantStep, 350);
        }
    }



    function checkMerchantCollisionOnLanding(entityKey) {
        if (merchantDialogOpen) return;
        
        const unitData = allUnits.find(u => u.key === entityKey);
        if (!unitData || !isOnBlueTeam(unitData.entity)) return;
        
        const entity = unitData.entity;
        const entityFace = entity.face;
        const entityU = Math.round(entity.u);
        const entityV = Math.round(entity.v);
        
        // Determine which merchant (if any) the unit is standing on
        let triggeredMerchantType = null;
        
        // Check Roo merchant
        if (merchant) {
            const merchantU = Math.round(merchant.u);
            const merchantV = Math.round(merchant.v);
            
            if (merchant.face === entityFace && merchantU === entityU && merchantV === entityV) {
                triggeredMerchantType = 'roo';
            }
        }
        
        // Check Nai merchant
        if (!triggeredMerchantType && naiMerchant) {
            const naiU = Math.round(naiMerchant.u);
            const naiV = Math.round(naiMerchant.v);
            
            if (naiMerchant.face === entityFace && naiU === entityU && naiV === entityV) {
                triggeredMerchantType = 'nai';
            }
        }
        
        // If unit is on a merchant tile, start or continue the trigger timer
        if (triggeredMerchantType) {
            // If there's already a pending trigger for this same entity and merchant, don't reset
            if (pendingMerchantTrigger && 
                pendingMerchantTrigger.entityKey === entityKey && 
                pendingMerchantTrigger.merchantType === triggeredMerchantType) {
                // Timer is already running, do nothing
                return;
            }
            
            // Start a new pending trigger
            pendingMerchantTrigger = {
                entityKey: entityKey,
                merchantType: triggeredMerchantType,
                timer: MERCHANT_TRIGGER_DELAY
            };
        } else {
            // Unit is not on a merchant tile, cancel any pending trigger for this entity
            if (pendingMerchantTrigger && pendingMerchantTrigger.entityKey === entityKey) {
                pendingMerchantTrigger = null;
            }
        }
    }
    
    // Update pending merchant trigger (called every frame)
    function updatePendingMerchantTrigger(deltaTime) {
        if (!pendingMerchantTrigger || merchantDialogOpen) return;
        
        const unitData = allUnits.find(u => u.key === pendingMerchantTrigger.entityKey);
        if (!unitData) {
            pendingMerchantTrigger = null;
            return;
        }
        
        const entity = unitData.entity;
        const isControlled = isControlledByLocalPlayer(pendingMerchantTrigger.entityKey, entity);
        
        // If the unit is hopping or navigating, cancel the trigger (they're moving)
        const isHopping = isControlled ? navigation.isHopping : entity.isHopping;
        const isNavigating = isControlled ? navigation.isNavigating : entity.isNavigating;
        
        if (isHopping) {
            // Unit is mid-hop, cancel trigger
            pendingMerchantTrigger = null;
            return;
        }
        
        // Check if the entity is still on the merchant tile
        const entityFace = entity.face;
        const entityU = Math.round(entity.u);
        const entityV = Math.round(entity.v);
        
        let stillOnMerchant = false;
        if (pendingMerchantTrigger.merchantType === 'roo' && merchant) {
            const merchantU = Math.round(merchant.u);
            const merchantV = Math.round(merchant.v);
            if (merchant.face === entityFace && merchantU === entityU && merchantV === entityV) {
                stillOnMerchant = true;
            }
        } else if (pendingMerchantTrigger.merchantType === 'nai' && naiMerchant) {
            const naiU = Math.round(naiMerchant.u);
            const naiV = Math.round(naiMerchant.v);
            if (naiMerchant.face === entityFace && naiU === entityU && naiV === entityV) {
                stillOnMerchant = true;
            }
        }
        
        if (!stillOnMerchant) {
            // Unit moved off the merchant tile
            pendingMerchantTrigger = null;
            return;
        }
        
        // Decrement timer
        pendingMerchantTrigger.timer -= deltaTime;
        
        if (pendingMerchantTrigger.timer <= 0) {
            // Timer expired, trigger the merchant dialog
            const merchantType = pendingMerchantTrigger.merchantType;
            pendingMerchantTrigger = null;
            
            if (merchantType === 'roo') {
                showMerchantDialog();
            } else if (merchantType === 'nai') {
                showNaiDialog();
            }
        }
    }
    
    function checkMerchantCollision() {
        // Kept for backwards compatibility but no longer used for dialog trigger
        // Dialog only shows on landing now
    }

    function showMerchantDialog() {
        merchantDialogOpen = true;
        
        // Toggle day/night when dialog starts
        toggleDayNight();
        ProceduralSky.setNightMode(isNightTime);
        
        // Fade out background music when dialog starts
        BackgroundMusic.fadeOut(1000);
        
        // Fade in dialog music (drums) for Level 1+
        if (currentLevel >= 1) {
            DialogMusic.fadeIn(1000);
        }
        
        // Create dialog overlay
        const overlay = document.createElement('div');
        overlay.id = 'merchant-dialog';
        overlay.innerHTML = `
            <div class="merchant-dialog-content">
                <h1 class="merchant-title">You Alnost Stepd On Me</h1>
                <div class="merchant-emoji">😢</div>
                <img src="local_assets/decentricity.github.io/roo.webp" class="merchant-image" alt="Merchant">
                <p class="merchant-text">I'm just a lil bera selling upgrades.<br>Would u like sum?</p>
                <p class="merchant-coins">You have: ${playerCoins} Coins</p>
                <div class="merchant-buttons">
                    <button class="merchant-btn" data-action="heal" data-cost="3">Full Health For All: 3 Coins</button>
                    <button class="merchant-btn" data-action="maxhp" data-cost="10">Higher Max Health for All: 10 Coins</button>
                    <button class="merchant-btn" data-action="attack" data-cost="10">Higher Attack Power for All: 10 Coins</button>
                    <button class="merchant-btn merchant-btn-close" data-action="close">No thanks</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(overlay);
        
        // Update button states based on coins
        updateMerchantButtons();
        
        // Add event listeners
        overlay.querySelectorAll('.merchant-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const action = e.target.dataset.action;
                const cost = parseInt(e.target.dataset.cost) || 0;
                handleMerchantAction(action, cost);
            });
        });
    }

    function updateMerchantButtons() {
        const dialog = document.getElementById('merchant-dialog');
        if (!dialog) return;
        
        dialog.querySelectorAll('.merchant-btn[data-cost]').forEach(btn => {
            const cost = parseInt(btn.dataset.cost);
            if (playerCoins < cost) {
                btn.classList.add('disabled');
            } else {
                btn.classList.remove('disabled');
            }
        });
        
        const coinsDisplay = dialog.querySelector('.merchant-coins');
        if (coinsDisplay) {
            coinsDisplay.textContent = `You have: ${playerCoins} Coins`;
        }
    }

    function handleMerchantAction(action, cost) {
        if (action === 'close') {
            closeMerchantDialog();
            teleportMerchantToRandomTile(merchant);
            return;
        }
        
        if (playerCoins < cost) return;
        
        playerCoins -= cost;
        updateCoinDisplay();
        
        switch (action) {
            case 'heal':
                allUnits.forEach(({ entity }) => {
                    if (isOnBlueTeam(entity)) {
                        entity.currentHP = entity.maxHP;
                    }
                });
                createMerchantEffect('heal');
                SoundManager.playHeal();
                break;
                
            case 'maxhp':
                allUnits.forEach(({ entity }) => {
                    if (isOnBlueTeam(entity)) {
                        const increase = Math.floor(entity.maxHP * 0.2);
                        entity.maxHP += increase;
                        entity.currentHP += increase;
                    }
                });
                createMerchantEffect('maxhp');
                break;
                
            case 'attack':
                allUnits.forEach(({ entity }) => {
                    if (isOnBlueTeam(entity)) {
                        const increase = Math.floor(entity.attackPower * 0.2);
                        entity.attackPower += increase;
                    }
                });
                createMerchantEffect('attack');
                break;
        }
        
        updateMerchantButtons();
        closeMerchantDialog();
        teleportMerchantToRandomTile(merchant);
    }
    
    // ============ NAI MERCHANT DIALOG ============
    function showNaiDialog() {
        merchantDialogOpen = true;
        
        // Toggle day/night when dialog starts
        toggleDayNight();
        ProceduralSky.setNightMode(isNightTime);
        
        // Fade out background music when dialog starts
        BackgroundMusic.fadeOut(1000);
        
        // Fade in dialog music (drums) for Level 1+
        if (currentLevel >= 1) {
            DialogMusic.fadeIn(1000);
        }
        
        const bookSellPrice = Math.floor(Math.random() * 3) + 1; // Random 1-3
        
        const overlay = document.createElement('div');
        overlay.id = 'merchant-dialog';
        
        if (playerBookInventory.length >= 1) {
            overlay.innerHTML = `
                <div class="merchant-dialog-content nai-dialog">
                    <h1 class="merchant-title">Hi I'm Nai!</h1>
                    <img src="local_assets/decentricity.github.io/nai.webp" class="merchant-image" alt="Nai">
                    <p class="merchant-text">Let me buy a book from you!</p>
                    <p class="merchant-coins">You have: ${playerBookInventory.length} Books</p>
                    <div class="merchant-buttons">
                        <button class="merchant-btn nai-btn" data-action="sell" data-price="${bookSellPrice}">Sell 1 book for ${bookSellPrice} coins</button>
                        <button class="merchant-btn merchant-btn-close" data-action="close">Cancel</button>
                    </div>
                </div>
            `;
        } else {
            overlay.innerHTML = `
                <div class="merchant-dialog-content nai-dialog">
                    <h1 class="merchant-title">Hi I'm Nai!</h1>
                    <img src="local_assets/decentricity.github.io/nai.webp" class="merchant-image" alt="Nai">
                    <p class="merchant-text">Let me buy a book from you!</p>
                    <p class="merchant-no-books">Ah you don't have any books? Well come back later!</p>
                    <div class="merchant-buttons">
                        <button class="merchant-btn merchant-btn-close" data-action="close">Cancel</button>
                    </div>
                </div>
            `;
        }
        
        document.body.appendChild(overlay);
        
        overlay.querySelectorAll('.merchant-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const action = e.target.dataset.action;
                const price = parseInt(e.target.dataset.price) || 0;
                handleNaiAction(action, price);
            });
        });
    }
    
    function handleNaiAction(action, price) {
        if (action === 'close') {
            closeMerchantDialog();
            teleportMerchantToRandomTile(naiMerchant);
            return;
        }
        
        if (action === 'sell' && playerBookInventory.length >= 1) {
            // Remove the last book from inventory (most recent)
            playerBookInventory.pop();
            playerBooks = playerBookInventory.length;
            // Clear selection if no more books of that type
            if (selectedBookType && !playerBookInventory.includes(selectedBookType)) {
                selectedBookType = null;
            }
            playerCoins += price;
            updateBookDisplay();
            updateCoinDisplay();
            SoundManager.playCoinCollect();
            createMerchantEffect('coin');
        }
        
        closeMerchantDialog();
        teleportMerchantToRandomTile(naiMerchant);
    }
    
    function teleportMerchantToRandomTile(merchantData) {
        if (!merchantData) return;
        
        const validTiles = [];
        
        Object.keys(FACES).forEach(faceName => {
            for (let tileU = MIN_TILE_COORD; tileU <= MAX_TILE_COORD; tileU++) {
                for (let tileV = MIN_TILE_COORD; tileV <= MAX_TILE_COORD; tileV++) {
                    if (isTileBlockedForMerchant(faceName, tileU, tileV)) continue;
                    if (faceName === merchantData.face && tileU === Math.round(merchantData.u) && tileV === Math.round(merchantData.v)) continue;
                    // Don't teleport to other merchant's tile
                    if (merchant && faceName === merchant.face && tileU === Math.round(merchant.u) && tileV === Math.round(merchant.v)) continue;
                    if (naiMerchant && faceName === naiMerchant.face && tileU === Math.round(naiMerchant.u) && tileV === Math.round(naiMerchant.v)) continue;
                    validTiles.push({ face: faceName, u: tileU, v: tileV });
                }
            }
        });
        
        if (validTiles.length === 0) return;
        
        const randomTile = validTiles[Math.floor(Math.random() * validTiles.length)];
        
        createMerchantTeleportEffect(merchantData.face, merchantData.u, merchantData.v);
        
        merchantData.face = randomTile.face;
        merchantData.u = randomTile.u;
        merchantData.v = randomTile.v;
        merchantData.isHopping = false;
        merchantData.hopProgress = 0;
        
        setTimeout(() => {
            createMerchantTeleportEffect(merchantData.face, merchantData.u, merchantData.v);
        }, 100);
    }
    
    function createMerchantTeleportEffect(face, u, v) {
        const faceData = FACES[face];
        const pos = getWorldPosition(face, u, v);
        pos.add(faceData.normal.clone().multiplyScalar(0.5));
        createRingEffect(pos, faceData.normal, 0xffd700, 400, 2, 0.9);
    }

    function createMerchantEffect(type) {
        const color = { heal: 0x44ff44, maxhp: 0xff44ff, attack: 0xff8800, coin: 0xffd700 }[type] || 0xffd700;
        allUnits.forEach(({ entity }) => {
            if (!isOnBlueTeam(entity)) return;
            const faceData = FACES[entity.face];
            const pos = getWorldPosition(entity.face, entity.u, entity.v);
            pos.add(faceData.normal.clone().multiplyScalar(0.5));
            createRingEffect(pos, faceData.normal, color, 500, 2, 0.9);
        });
    }

    function closeMerchantDialog() {
        const dialog = document.getElementById('merchant-dialog');
        if (dialog) {
            document.body.removeChild(dialog);
        }
        merchantDialogOpen = false;
        
        // Fade out dialog music when merchant dialog closes
        DialogMusic.fadeOut(1000);
    }

    function createAllUnits() {
        const textureUrls = {
            [UnitMeshTypes.HEDGEY_WIZARD]: 'local_assets/decentricity.github.io/hedgeywizard_color.webp',
            [UnitMeshTypes.MOUSE_WIZARD]: 'local_assets/decentricity.github.io/mousewizard-f.webp',
            [UnitMeshTypes.ROGUE_PIG]: 'local_assets/decentricity.github.io/roguepig_color.webp',
            [UnitMeshTypes.RIZARD_ROGUE]: 'local_assets/decentricity.github.io/rizardrogue.webp',
            [UnitMeshTypes.BOARBARIAN]: 'local_assets/decentricity.github.io/boarbarian_color.webp',
            [UnitMeshTypes.APE_TANK]: 'local_assets/decentricity.github.io/apetank-m.webp',
            [UnitMeshTypes.MEDICAT]: 'local_assets/decentricity.github.io/medicat-newest.webp'
        };
        
        allUnits.forEach(({ entity, key }) => {
            const textureUrl = textureUrls[entity.meshType];
            unitMeshes[key] = createUnitMesh(textureUrl);
        });
        
        createTileMarkers();
        createHealthBars();
        createMoveCounters();
        createUnitFooter();
    }

    // ============ UNIFIED UNIT MOVEMENT HELPERS ============
    function handleUnitEdgeTransition(entity) {
        let transitioned = true;
        let iterations = 0;
        while (transitioned && iterations < 4) {
            transitioned = false;
            iterations++;
            if (entity.u > MAX_TILE_COORD + 0.5) {
                const edge = EDGE_MAP[entity.face]['+u'];
                const newCoords = edge.remap(entity.u, entity.v);
                entity.face = edge.face; entity.u = newCoords.u; entity.v = newCoords.v;
                transitioned = true;
            } else if (entity.u < MIN_TILE_COORD - 0.5) {
                const edge = EDGE_MAP[entity.face]['-u'];
                const newCoords = edge.remap(entity.u, entity.v);
                entity.face = edge.face; entity.u = newCoords.u; entity.v = newCoords.v;
                transitioned = true;
            } else if (entity.v > MAX_TILE_COORD + 0.5) {
                const edge = EDGE_MAP[entity.face]['+v'];
                const newCoords = edge.remap(entity.u, entity.v);
                entity.face = edge.face; entity.u = newCoords.u; entity.v = newCoords.v;
                transitioned = true;
            } else if (entity.v < MIN_TILE_COORD - 0.5) {
                const edge = EDGE_MAP[entity.face]['-v'];
                const newCoords = edge.remap(entity.u, entity.v);
                entity.face = edge.face; entity.u = newCoords.u; entity.v = newCoords.v;
                transitioned = true;
            }
        }
    }

    function isUnitAtEdge(entity, edgeDir) {
        const threshold = 0.1;
        switch (edgeDir) {
            case '+u': return entity.u >= MAX_TILE_COORD - threshold;
            case '-u': return entity.u <= MIN_TILE_COORD + threshold;
            case '+v': return entity.v >= MAX_TILE_COORD - threshold;
            case '-v': return entity.v <= MIN_TILE_COORD + threshold;
        }
        return false;
    }

    function startUnitHop(entity, fromFace, fromU, fromV, toFace, toU, toV) {
        entity.isHopping = true;
        entity.hopProgress = 0;
        entity.hopStartFace = fromFace;
        entity.hopStartU = fromU;
        entity.hopStartV = fromV;
        entity.hopEndFace = toFace;
        entity.hopEndU = toU;
        entity.hopEndV = toV;
    }

    function startUnitHopTowardsEdge(entity, edgeDir, excludeKey = null) {
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        
        let targetU = currentU;
        let targetV = currentV;
        
        switch (edgeDir) {
            case '+u': targetU = Math.min(currentU + 1, MAX_TILE_COORD); break;
            case '-u': targetU = Math.max(currentU - 1, MIN_TILE_COORD); break;
            case '+v': targetV = Math.min(currentV + 1, MAX_TILE_COORD); break;
            case '-v': targetV = Math.max(currentV - 1, MIN_TILE_COORD); break;
        }
        
        const canWalkOnCubes = entity.unitClass.canWalkOnCubes;
        
        // Check if direct path is blocked
        if (!canWalkOnCubes && hasBuildingCube(entity.face, targetU, targetV)) {
            // Try to find alternate path to edge
            let edgeU = currentU, edgeV = currentV;
            switch (edgeDir) {
                case '+u': edgeU = MAX_TILE_COORD; break;
                case '-u': edgeU = MIN_TILE_COORD; break;
                case '+v': edgeV = MAX_TILE_COORD; break;
                case '-v': edgeV = MIN_TILE_COORD; break;
            }
            
            const allowCubes = !!entity.unitClass.canWalkOnCubes;
            const path = findGridPath(entity.face, currentU, currentV, edgeU, edgeV, excludeKey, true, allowCubes);
            if (path.length > 0) {
                const nextStep = path[0];
                if (!isTileOccupiedBySprite(entity.face, nextStep.u, nextStep.v, excludeKey)) {
                    startUnitHop(entity, entity.face, currentU, currentV, entity.face, nextStep.u, nextStep.v);
                    entity.facingAngle = Math.atan2(nextStep.u - currentU, nextStep.v - currentV);
                    return;
                }
            }
            
            // Blocked by cube and no alternate path - wait and retry next frame
            // Do NOT cancel navigation; conditions may change
            return;
        }
        
        if (isTileOccupiedBySprite(entity.face, targetU, targetV, excludeKey)) {
            // Blocked by another unit - wait and retry next frame
            // Do NOT cancel navigation; the blocking unit will move
            return;
        }
        
        startUnitHop(entity, entity.face, currentU, currentV, entity.face, targetU, targetV);
        const du = targetU - currentU;
        const dv = targetV - currentV;
        if (Math.abs(du) > 0.01 || Math.abs(dv) > 0.01) entity.facingAngle = Math.atan2(du, dv);
    }

    function startUnitHopAcrossEdge(entity, edgeDir) {
        let targetU = entity.u;
        let targetV = entity.v;
        switch (edgeDir) {
            case '+u': targetU = MAX_TILE_COORD + 1; break;
            case '-u': targetU = MIN_TILE_COORD - 1; break;
            case '+v': targetV = MAX_TILE_COORD + 1; break;
            case '-v': targetV = MIN_TILE_COORD - 1; break;
        }
        startUnitHop(entity, entity.face, entity.u, entity.v, entity.face, targetU, targetV);
        const du = targetU - entity.u;
        const dv = targetV - entity.v;
        if (Math.abs(du) > 0.01 || Math.abs(dv) > 0.01) entity.facingAngle = Math.atan2(du, dv);
    }

    function getUnitHopHeight(entity) {
        if (!entity.isHopping) return 0;
        const t = entity.hopProgress;
        // Higher arc for bomb-thrown units (2.5x normal height)
        const heightMultiplier = entity.isBombThrown ? 2.5 : 1;
        return HOP_HEIGHT * 4 * t * (1 - t) * heightMultiplier;
    }

    // ============ UNIFIED CPU AI UPDATE ============
    // PER-ENTITY NAVIGATION (AI + multi-select) is stepped here (System B).
    // Multi-select MUST use entity.isNavigating, entity.navigationPath, etc.
    // Do NOT use global `navigation` for AI or multi-select units.
    function updateUnit(entity, entityKey, deltaTime) {
        const unitClass = entity.unitClass;
        const isBlue = isOnBlueTeam(entity);
        const isLocal = isLocalTeam(entity);
        const isControlled = isControlledByLocalPlayer(entityKey, entity);
        
        // 1) Controlled unit uses global `navigation` (System A)
        if (isControlled) {
            updatePlayerControlledUnit(entity, entityKey, deltaTime);
            return;
        }
        
        // ----------------------------------------------------------------
        // NOTE: Everything below is for NON-controlled units (System B).
        // Never run AI decision-making while entity is actively navigating.
        // Navigation stepping must be exclusive to avoid jitter / overwritten targets.
        // ----------------------------------------------------------------
        
        // 2) FIRST: per-entity navigation (AI + multi-select)
        // If an entity has a per-entity navigation path, nothing else is allowed to short-circuit its update.
        // MUST run before any blue-team idle logic.
        if (entity.isNavigating && Array.isArray(entity.navigationPath)) {
            // Handle hop animation for per-unit path navigation
            if (entity.isHopping) {
                entity.hopProgress += deltaTime / HOP_DURATION;
                if (entity.hopProgress >= 1) {
                    entity.face = entity.hopEndFace;
                    entity.u = entity.hopEndU;
                    entity.v = entity.hopEndV;
                    entity.isHopping = false;
                    entity.hopProgress = 0;
                    // Clear bomb thrown flag when hop completes
                    entity.isBombThrown = false;
                    
                    // Increment steps for this unit (only matters in turn-based)
                    if (turnBasedMode) {
                        incrementSteps(entityKey);
                    }
                    
                    if (Math.abs(entity.u) > MAX_TILE_COORD + 0.5 || Math.abs(entity.v) > MAX_TILE_COORD + 0.5) {
                        handleUnitEdgeTransition(entity);
                        entity.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
                        entity.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
                        if (!unitClass.canWalkOnCubes && hasBuildingCube(entity.face, entity.u, entity.v)) {
                            const safePos = findSafeAdjacentTile(entity.face, entity.u, entity.v);
                            if (safePos) { entity.u = safePos.u; entity.v = safePos.v; }
                        }
                    }
                    
                    // Update authoritative grid coords after hop completes
                    entity.gridFace = entity.face;
                    entity.gridU = Math.round(entity.u);
                    entity.gridV = Math.round(entity.v);
                    
                    // Check if we've reached our destination
                    if (entity.navigationPath && entity.navigationPathIndex !== undefined) {
                        entity.navigationPathIndex++;
                        
                        // Check movement limit - enforce in turn-based mode for local team
                        if (turnBasedMode && isLocalTurn() && isLocalTeam(entity)) {
                            incrementSteps(entityKey);
                            if (stepsTakenThisTurn[entityKey] >= getMovementLimitForClass(entity.unitClass)) {
                                entity.isNavigating = false;
                                entity.navigationPath = null;
                                entity.navigationPathIndex = 0;
                            }
                        }
                        // Check if path is complete
                        if (entity.navigationPath && entity.navigationPathIndex >= entity.navigationPath.length) {
                            entity.isNavigating = false;
                            entity.navigationPath = null;
                            entity.navigationPathIndex = 0;
                        }
                    } else {
                        // No path, stop navigating
                        entity.isNavigating = false;
                    }
                }
                return;
            }
            
            // Handle attack animation
            if (entity.isAttacking) {
                entity.attackProgress += deltaTime * 4;
                if (entity.attackProgress >= 1) { entity.isAttacking = false; entity.attackProgress = 0; }
                return;
            }
            
            // Continue following the path
            // Use authoritative grid coords (fixes phantom edge tile loop bug in multiselect)
            const pathIndex = entity.navigationPathIndex || 0;
            const currentFace = entity.gridFace !== undefined ? entity.gridFace : entity.face;
            const currentU = entity.gridU !== undefined ? entity.gridU : Math.round(entity.u);
            const currentV = entity.gridV !== undefined ? entity.gridV : Math.round(entity.v);
            
            if (pathIndex < entity.navigationPath.length) {
                const nextStep = entity.navigationPath[pathIndex];
                
                // Validate nextStep is a legitimate tile (order fuse helper)
                if (nextStep.u < MIN_TILE_COORD || nextStep.u > MAX_TILE_COORD ||
                    nextStep.v < MIN_TILE_COORD || nextStep.v > MAX_TILE_COORD) {
                    // Invalid next step - cancel navigation to prevent infinite loop
                    entity.isNavigating = false;
                    entity.navigationPath = null;
                    entity.navigationPathIndex = 0;
                    return;
                }
                
                // Check if we need to cross faces
                if (nextStep.face !== currentFace) {
                    // Cross-face movement
                    const edgeDir = findEdgeToFace(currentFace, nextStep.face);
                    if (edgeDir) {
                        if (isUnitAtEdge(entity, edgeDir)) {
                            // Check if landing tile on the other face is occupied
                            const landing = simulateEdgeCrossing(currentFace, currentU, currentV, edgeDir, !!unitClass.canWalkOnCubes);
                            if (isTileOccupiedBySprite(landing.face, landing.u, landing.v, entityKey)) {
                                // Landing tile is blocked by another unit - wait and retry next frame
                                return;
                            }
                            startUnitHopAcrossEdge(entity, edgeDir);
                        } else {
                            startUnitHopTowardsEdge(entity, edgeDir, entityKey);
                        }
                    } else {
                        entity.isNavigating = false;
                        entity.navigationPath = null;
                    }
                } else {
                    // Same-face movement - hop to the next tile in path
                    if (!isTileOccupiedBySprite(currentFace, nextStep.u, nextStep.v, entityKey)) {
                        startUnitHop(entity, currentFace, currentU, currentV, currentFace, nextStep.u, nextStep.v);
                        entity.facingAngle = Math.atan2(nextStep.u - currentU, nextStep.v - currentV);
                    } else {
                        // Tile is blocked by another unit - wait and retry next frame
                        // Do NOT recalculate path or cancel navigation; the blocking unit will move
                        return;
                    }
                }
            } else {
                // Path complete
                entity.isNavigating = false;
                entity.navigationPath = null;
                entity.navigationPathIndex = 0;
            }
            return;
        }
        
        // Handle non-controlled blue team units in turn-based mode (idle state)
        if (isBlue && turnBasedMode) {
            // Handle attack animation
            if (entity.isAttacking) {
                entity.attackProgress += deltaTime * 4;
                if (entity.attackProgress >= 1) { entity.isAttacking = false; entity.attackProgress = 0; }
                return;
            }
            
            // Handle any residual hop animation (shouldn't normally happen, but for safety)
            if (entity.isHopping) {
                entity.hopProgress += deltaTime / HOP_DURATION;
                if (entity.hopProgress >= 1) {
                    entity.face = entity.hopEndFace;
                    entity.u = entity.hopEndU;
                    entity.v = entity.hopEndV;
                    entity.isHopping = false;
                    entity.hopProgress = 0;
                }
                return;
            }
            
            // No navigation active for this blue unit during player's turn - just idle
            entity.isMoving = false;
            return;
        }
        
        if (turnBasedMode && isLocalTurn()) {
            if (entity.isHopping) {
                entity.hopProgress += deltaTime / HOP_DURATION;
                if (entity.hopProgress >= 1) {
                    entity.face = entity.hopEndFace;
                    entity.u = entity.hopEndU;
                    entity.v = entity.hopEndV;
                    entity.isHopping = false;
                    entity.hopProgress = 0;
                    if (Math.abs(entity.u) > MAX_TILE_COORD + 0.5 || Math.abs(entity.v) > MAX_TILE_COORD + 0.5) {
                        handleUnitEdgeTransition(entity);
                        entity.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
                        entity.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
                    }
                }
            }
            if (entity.isAttacking) {
                entity.attackProgress += deltaTime * 4;
                if (entity.attackProgress >= 1) { entity.isAttacking = false; entity.attackProgress = 0; }
            }
            return;
        }
        
        // In turn-based mode and/or multiplayer, we never run System B AI (no random movement, no auto-combat).
        // Units only move when explicitly commanded (local player input) or when applying a remote snapshot.
        // EXCEPTION: In singleplayer turn-based mode, allow CPU (red) units to move during CPU turn.
        if (multiplayerEnabled) {
            // In multiplayer, both sides are human - no AI movement at all
            return;
        }
        if (turnBasedMode) {
            // In singleplayer turn-based:
            // - During player's turn (isPlayerTurn=true): block AI movement
            // - During CPU's turn (isPlayerTurn=false): allow red team to move
            if (isPlayerTurn) {
                return; // Player's turn - no CPU movement
            }
            // It's CPU's turn - only let red team units proceed
            if (isBlue) {
                return; // Blue units don't auto-move during CPU turn
            }
            // Red team during CPU turn - continue to navigation code below
        }
        
        const canActThisTurn = !turnBasedMode || !actionTakenThisTurn[entityKey];
        
        if (unitClass.canShootProjectiles) {
            entity.shootTimer -= deltaTime;
            if (entity.shootTimer <= 0) {
                // AI_DIFFICULTY: at max, always shoot (skip the 30% miss chance)
                const shootChance = 0.7 + 0.3 * AI_DIFFICULTY;
                if (canActThisTurn && Math.random() < shootChance) tryUnitShoot(entity, isBlue);
                entity.shootTimer = 1.5 + Math.random() * 2.5;
            }
        }
        
        // Healer AI: heal friendly units
        if (unitClass.canHealAllies) {
            entity.shootTimer -= deltaTime;
            if (entity.shootTimer <= 0) {
                // AI_DIFFICULTY: at max, always heal (skip the 20% miss chance)
                const healChance = 0.8 + 0.2 * AI_DIFFICULTY;
                if (canActThisTurn && Math.random() < healChance) tryUnitHeal(entity, isBlue);
                entity.shootTimer = 2.0 + Math.random() * 2.0;
            }
        }
        
        if (unitClass.canMeleeAttack) {
            entity.meleeTimer -= deltaTime;
            if (entity.meleeTimer <= 0) {
                if (canActThisTurn) tryUnitMeleeAttack(entity, isBlue);
                entity.meleeTimer = 2.0 + Math.random() * 3.0;
            }
            
            if (unitClass.canPushCubes) {
                entity.destroyTimer -= deltaTime;
                if (entity.destroyTimer <= 0) {
                    if (canActThisTurn) tryUnitPushCube(entity);
                    entity.destroyTimer = 4.0 + Math.random() * 6.0;
                }
                
                // Turn-based AI tank push: attempt push once per CPU turn when no adjacent melee target
                // This ensures AI tanks push cubes strategically even though destroyTimer may not trigger in short turns
                if (turnBasedMode && !isPlayerTurn && isOnRedTeam(entity) && canActThisTurn) {
                    const adjacentEnemies = getEnemyTargets(entity, isBlue, true, 1.5);
                    if (adjacentEnemies.length === 0) {
                        // No adjacent enemy to melee - try to push a cube instead
                        tryUnitPushCube(entity);
                    }
                }
            }
        }
        
        if (entity.isAttacking) {
            entity.attackProgress += deltaTime * 4;
            if (entity.attackProgress >= 1) { entity.isAttacking = false; entity.attackProgress = 0; }
            return;
        }
        
        if (entity.isHopping) {
            entity.hopProgress += deltaTime / HOP_DURATION;
            if (entity.hopProgress >= 1) {
                entity.face = entity.hopEndFace;
                entity.u = entity.hopEndU;
                entity.v = entity.hopEndV;
                entity.isHopping = false;
                entity.hopProgress = 0;
                
                if (entity.u > MAX_TILE_COORD + 0.5 || entity.u < MIN_TILE_COORD - 0.5 || 
                    entity.v > MAX_TILE_COORD + 0.5 || entity.v < MIN_TILE_COORD - 0.5) {
                    handleUnitEdgeTransition(entity);
                    entity.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
                    entity.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
                    if (!unitClass.canWalkOnCubes && hasBuildingCube(entity.face, entity.u, entity.v)) {
                        const safePos = findSafeAdjacentTile(entity.face, entity.u, entity.v);
                        if (safePos) { entity.u = safePos.u; entity.v = safePos.v; }
                    }
                }
                
                // Increment steps for CPU units in turn-based mode (matches player unit behavior)
                if (turnBasedMode && !isPlayerTurn && isOnRedTeam(entity)) {
                    incrementSteps(entityKey);
                    // Check if movement limit reached - if so, stop navigating
                    const limit = MOVEMENT_LIMITS[entityKey] ?? getMovementLimitForClass(entity.unitClass);
                    const steps = stepsTakenThisTurn[entityKey] ?? 0;
                    if (steps >= limit) {
                        entity.isNavigating = false;
                        entity.isMoving = false;
                        entity.waitTimer = 1.0; // Wait for rest of CPU turn
                        return;
                    }
                }
                
                if (entity.face === entity.targetFace && Math.abs(entity.u - entity.targetU) < 0.5 && Math.abs(entity.v - entity.targetV) < 0.5) {
                    entity.isNavigating = false;
                    entity.isMoving = false;
                }
            }
            return;
        }
        
        if (!entity.isNavigating && !entity.isHopping) {
            entity.waitTimer -= deltaTime;
            entity.isMoving = false;
            if (entity.waitTimer <= 0) {
                // Gate random movement for multi-select units.
                // If player has issued a multi-select order, do NOT assign random destinations.
                // Auto-attack logic (shootTimer, meleeTimer above) still runs regardless.
                if (!turnBasedMode && isMovementLockedByPlayer(entityKey, entity)) {
                    // Player has issued a group movement order:
                    // Do NOT assign random movement destinations.
                    // Just reset wait timer and stay idle.
                    if (window.DEBUG_MULTI) console.log("[wander-blocked]", entityKey, "locked=true");
                    entity.waitTimer = 0.5 + Math.random() * 0.5;
                } else {
                    pickRandomUnitDestination(entity, entityKey, isBlue);
                    entity.waitTimer = 0.8 + Math.random() * 1.5;
                }
            }
            return;
        }
        
        entity.isMoving = true;
        
        const sameFace = entity.targetFace === entity.face;
        if (!sameFace) {
            // Cross-face navigation for CPU
            const currentU = Math.round(entity.u);
            const currentV = Math.round(entity.v);
            const allowCubes = !!unitClass.canWalkOnCubes;
            const fullPath = findPathAvoidingCubes(
                entity.face, currentU, currentV,
                entity.targetFace, entity.targetU, entity.targetV,
                entityKey, allowCubes
            );

            if (fullPath.length === 0) {
                entity.isNavigating = false;
                entity.waitTimer = 0.5;
                return;
            }

            // Follow the crossing selected by the full pathfinder for every CPU class.
            // canWalkOnCubes controls traversability only, not which executor is used.
            const firstStep = fullPath[0];
            if (firstStep.face === entity.face) {
                const stepIsLegal = firstStep.u >= MIN_TILE_COORD && firstStep.u <= MAX_TILE_COORD &&
                    firstStep.v >= MIN_TILE_COORD && firstStep.v <= MAX_TILE_COORD &&
                    !isBlockedForEntity(entity, entity.face, firstStep.u, firstStep.v, entityKey);
                if (!stepIsLegal) {
                    entity.isNavigating = false;
                    entity.waitTimer = 0.5;
                    return;
                }

                startUnitHop(entity, entity.face, currentU, currentV, entity.face, firstStep.u, firstStep.v);
                entity.facingAngle = Math.atan2(firstStep.u - currentU, firstStep.v - currentV);
                return;
            }

            const edgeDir = findEdgeToFace(entity.face, firstStep.face);
            const landing = edgeDir
                ? simulateEdgeCrossing(entity.face, currentU, currentV, edgeDir, allowCubes)
                : null;
            const landingMatchesPath = landing &&
                landing.face === firstStep.face &&
                landing.u === firstStep.u &&
                landing.v === firstStep.v;
            const landingIsLegal = landingMatchesPath &&
                landing.u >= MIN_TILE_COORD && landing.u <= MAX_TILE_COORD &&
                landing.v >= MIN_TILE_COORD && landing.v <= MAX_TILE_COORD &&
                !isBlockedForEntity(entity, landing.face, landing.u, landing.v, entityKey);

            if (!edgeDir || !isUnitAtEdge(entity, edgeDir) || !landingIsLegal) {
                entity.isNavigating = false;
                entity.waitTimer = 0.5;
                return;
            }

            startUnitHopAcrossEdge(entity, edgeDir);
            return;
        }
        
        // Same-face navigation
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        const du = entity.targetU - currentU;
        const dv = entity.targetV - currentV;
        const distance = Math.abs(du) + Math.abs(dv);
        
        if (distance < 1) {
            entity.isNavigating = false;
            entity.isMoving = false;
            return;
        }
        
        // Use A* to find path, avoiding other units
        const allowCubes = !!entity.unitClass.canWalkOnCubes;
        const path = findGridPath(entity.face, currentU, currentV, entity.targetU, entity.targetV, entityKey, true, allowCubes);
        
        if (path.length === 0) {
            // No valid path, pick new destination
            entity.isNavigating = false;
            entity.waitTimer = 0.3 + Math.random() * 0.3;
            return;
        }
        
        const nextTile = path[0];
        
        // Double-check the next tile is not occupied (in case things changed)
        if (isTileOccupiedBySprite(entity.face, nextTile.u, nextTile.v, entityKey)) {
            // Path was blocked, try to recalculate
            entity.isNavigating = false;
            entity.waitTimer = 0.2 + Math.random() * 0.2;
            return;
        }
        
        startUnitHop(entity, entity.face, currentU, currentV, entity.face, nextTile.u, nextTile.v);
        entity.facingAngle = Math.atan2(nextTile.u - currentU, nextTile.v - currentV);
    }

    // CONTROLLED-UNIT ONLY (System A).
    // This function steps the global `navigation` object for the player's controlled unit.
    // Do not use for AI or multi-select - those are handled in updateUnit() above.
    function updatePlayerControlledUnit(entity, entityKey, deltaTime) {
        if (entity.isAttacking) {
            entity.attackProgress += deltaTime * 4;
            if (entity.attackProgress >= 1) { entity.isAttacking = false; entity.attackProgress = 0; }
            return;
        }
        
        if (navigation.isHopping) {
            navigation.hopProgress += deltaTime / HOP_DURATION;
            if (navigation.hopProgress >= 1) {
                entity.face = navigation.hopEndFace;
                entity.u = navigation.hopEndU;
                entity.v = navigation.hopEndV;
                navigation.isHopping = false;
                navigation.hopProgress = 0;
                
                if (turnBasedMode && isLocalTurn()) {
                    incrementSteps(entityKey);
                    if (!canControlledCharacterMove() && navigation.isNavigating) {
                        navigation.isNavigating = false;
                        navigation.path = [];
                        entity.isMoving = false;
                        destinationMarker.visible = false;
                        
                        // Show final position with no remaining moves
                        showMoveRangeForControlled();
                    }
                }
                
                // Check for coin pass-through
                checkCoinPassThrough(entityKey, navigation.hopStartFace, navigation.hopStartU, navigation.hopStartV, 
                                     navigation.hopEndFace, navigation.hopEndU, navigation.hopEndV);
                
                // Check merchant collision on landing
                checkMerchantCollisionOnLanding(entityKey);
                
                if (entity.u > MAX_TILE_COORD + 0.5 || entity.u < MIN_TILE_COORD - 0.5 || 
                    entity.v > MAX_TILE_COORD + 0.5 || entity.v < MIN_TILE_COORD - 0.5) {
                    handleUnitEdgeTransition(entity);
                    entity.u = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
                    entity.v = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
                    if (!entity.unitClass.canWalkOnCubes && hasBuildingCube(entity.face, entity.u, entity.v)) {
                        const safePos = findSafeAdjacentTile(entity.face, entity.u, entity.v);
                        if (safePos) { entity.u = safePos.u; entity.v = safePos.v; }
                    }
                }
                
                // Keep grid position in sync with live position after hop completes (for internal consistency)
                entity.gridFace = entity.face;
                entity.gridU = Math.round(entity.u);
                entity.gridV = Math.round(entity.v);
                
                const finalTarget = navigation.path[navigation.path.length - 1];
                if (finalTarget && entity.face === finalTarget.face && Math.abs(entity.u - finalTarget.u) < 0.5 && Math.abs(entity.v - finalTarget.v) < 0.5) {
                    navigation.isNavigating = false;
                    navigation.path = [];
                    entity.isMoving = false;
                    destinationMarker.visible = false;
                    
                    // Refresh movement range if unit can still move
                    if (isLocalTurn() && canControlledCharacterMove()) {
                        showMoveRangeForControlled();
                    }
                    
                    // Schedule camera watchdog check for player move completion
                    schedulePlayerMoveCameraWatchdog();
                }
                
                // Advance to next path node if we've reached current target
                if (navigation.isNavigating && navigation.path.length > 0) {
                    const currentTarget = navigation.path[navigation.currentPathIndex];
                    if (currentTarget && entity.face === currentTarget.face && 
                        Math.round(entity.u) === Math.round(currentTarget.u) && 
                        Math.round(entity.v) === Math.round(currentTarget.v)) {
                        navigation.currentPathIndex++;
                    }
                }
            }
            return;
        }
        
        if (!navigation.isNavigating) {
            entity.isMoving = false;
            return;
        }
        
        entity.isMoving = true;
        
        // Check if we've completed the path
        if (navigation.currentPathIndex >= navigation.path.length) {
            navigation.isNavigating = false;
            navigation.path = [];
            entity.isMoving = false;
            destinationMarker.visible = false;
            
            // Refresh movement range if unit can still move
            if (isLocalTurn() && canControlledCharacterMove()) {
                showMoveRangeForControlled();
            }
            
            // Schedule camera watchdog check for player move completion
            schedulePlayerMoveCameraWatchdog();
            return;
        }
        
        const target = navigation.path[navigation.currentPathIndex];
        if (!target) {
            navigation.isNavigating = false;
            entity.isMoving = false;
            return;
        }
        
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        const targetU = Math.round(target.u);
        const targetV = Math.round(target.v);
        
        // Check if we're already at this target
        if (entity.face === target.face && currentU === targetU && currentV === targetV) {
            navigation.currentPathIndex++;
            return; // Will process next target on next frame
        }
        
        const sameFace = target.face === entity.face;
        
        if (!sameFace) {
            // Need to cross to another face - the path already includes the landing tile
            // We just need to hop to the edge and across
            const edgeDir = findEdgeToFace(entity.face, target.face);
            if (edgeDir) {
                if (isAtEdge(entity, edgeDir)) {
                    // We're at the edge, hop across
                    // The target tile in path IS the landing position
                    if (isTileOccupiedBySprite(target.face, targetU, targetV, entityKey)) {
                        // Landing blocked by a unit - recalculate
                        recalculateNavigation(entity, entityKey);
                        return;
                    }
                    startHopAcrossEdge(entity, edgeDir);
                } else {
                    // Move toward the edge - find the edge tile we need
                    const isUEdge = (edgeDir === '+u' || edgeDir === '-u');
                    const edgeCoord = (edgeDir === '+u' || edgeDir === '+v') ? MAX_TILE_COORD : MIN_TILE_COORD;
                    
                    // The edge tile we need is the one that lands at target
                    // For now, move directly toward the edge coordinate
                    let nextU = currentU;
                    let nextV = currentV;
                    
                    if (isUEdge) {
                        // Move in U direction toward edge
                        nextU = currentU + Math.sign(edgeCoord - currentU);
                    } else {
                        // Move in V direction toward edge
                        nextV = currentV + Math.sign(edgeCoord - currentV);
                    }
                    
                    nextU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, nextU));
                    nextV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, nextV));
                    
                    // Check if blocked
                    if (isBlockedForEntity(entity, entity.face, nextU, nextV, entityKey)) {
                        // Direct path blocked, use A* to find alternate
                        const edgeTileU = isUEdge ? edgeCoord : currentU;
                        const edgeTileV = isUEdge ? currentV : edgeCoord;
                        const allowCubes = !!entity.unitClass.canWalkOnCubes;
                        const pathToEdge = findGridPath(entity.face, currentU, currentV, edgeTileU, edgeTileV, entityKey, true, allowCubes);
                        
                        if (pathToEdge.length === 0) {
                            recalculateNavigation(entity, entityKey);
                            return;
                        }
                        
                        const step = pathToEdge[0];
                        nextU = step.u;
                        nextV = step.v;
                    }
                    
                    startHop(entity, entity.face, currentU, currentV, entity.face, nextU, nextV);
                    entity.facingAngle = Math.atan2(nextU - currentU, nextV - currentV);
                }
            } else {
                navigation.isNavigating = false;
                navigation.path = [];
                entity.isMoving = false;
                destinationMarker.visible = false;
            }
            return;
        }
        
        // Same face movement - move directly toward target, one tile at a time
        let nextU = currentU;
        let nextV = currentV;
        
        // Determine direction to target
        const du = targetU - currentU;
        const dv = targetV - currentV;
        
        // Move one step toward target (prefer larger difference first)
        if (Math.abs(du) >= Math.abs(dv) && du !== 0) {
            nextU = currentU + Math.sign(du);
        } else if (dv !== 0) {
            nextV = currentV + Math.sign(dv);
        }
        
        // Check if direct path is blocked
        if (isBlockedForEntity(entity, entity.face, nextU, nextV, entityKey)) {
            // Use A* to find alternate path
            const allowCubes = !!entity.unitClass.canWalkOnCubes;
            const pathToTarget = findGridPath(entity.face, currentU, currentV, targetU, targetV, entityKey, true, allowCubes);
            
            if (pathToTarget.length === 0) {
                recalculateNavigation(entity, entityKey);
                return;
            }
            
            const step = pathToTarget[0];
            nextU = step.u;
            nextV = step.v;
        }
        
        startHop(entity, entity.face, currentU, currentV, entity.face, nextU, nextV);
        entity.facingAngle = Math.atan2(nextU - currentU, nextV - currentV);
    }
    
    // Helper to get the tile position at an edge
    function getEdgeTilePosition(entity, edgeDir) {
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        
        switch (edgeDir) {
            case '+u': return { u: MAX_TILE_COORD, v: currentV };
            case '-u': return { u: MIN_TILE_COORD, v: currentV };
            case '+v': return { u: currentU, v: MAX_TILE_COORD };
            case '-v': return { u: currentU, v: MIN_TILE_COORD };
        }
        return null;
    }
    
    // Recalculate navigation when path is blocked
    function recalculateNavigation(entity, entityKey) {
        if (!navigation.isNavigating || navigation.path.length === 0) {
            navigation.isNavigating = false;
            navigation.path = [];
            entity.isMoving = false;
            destinationMarker.visible = false;
            return;
        }
        
        const finalTarget = navigation.path[navigation.path.length - 1];
        const startU = Math.round(entity.u);
        const startV = Math.round(entity.v);
        
        // Check if we're already at the destination
        if (entity.face === finalTarget.face && startU === Math.round(finalTarget.u) && startV === Math.round(finalTarget.v)) {
            navigation.isNavigating = false;
            navigation.path = [];
            entity.isMoving = false;
            destinationMarker.visible = false;
            return;
        }
        
        // Try to find a new path to the destination, avoiding other units
        const allowCubes = !!entity.unitClass.canWalkOnCubes;
        let newPath = findPathAvoidingCubes(entity.face, startU, startV, finalTarget.face, finalTarget.u, finalTarget.v, entityKey, allowCubes);
        
        if (newPath.length === 0) {
            // No direct path available - try to find alternate destination near target
            const alternateDest = findAlternateDestination(finalTarget.face, finalTarget.u, finalTarget.v, entityKey);
            if (alternateDest) {
                newPath = findPathAvoidingCubes(entity.face, startU, startV, alternateDest.face, alternateDest.u, alternateDest.v, entityKey, allowCubes);
            }
            
            if (newPath.length === 0) {
                // Still no path - cancel navigation
                navigation.isNavigating = false;
                navigation.path = [];
                entity.isMoving = false;
                destinationMarker.visible = false;
                return;
            }
        }
        
        // Apply step limit if in turn-based mode
        if (turnBasedMode && isPlayerTurn) {
            const remaining = getRemainingSteps();
            if (remaining > 0 && newPath.length > remaining) {
                newPath = newPath.slice(0, remaining);
            }
        }
        
        navigation.path = newPath;
        navigation.currentPathIndex = 0;
        
        // Update destination marker
        const dest = newPath[newPath.length - 1];
        updateDestinationMarker(dest.face, dest.u, dest.v);
    }
    
    // Find an alternate destination near the target when the target is blocked
    function findAlternateDestination(targetFace, targetU, targetV, excludeKey) {
        const adjacentTiles = [
            { u: targetU + 1, v: targetV },
            { u: targetU - 1, v: targetV },
            { u: targetU, v: targetV + 1 },
            { u: targetU, v: targetV - 1 },
            { u: targetU + 1, v: targetV + 1 },
            { u: targetU - 1, v: targetV + 1 },
            { u: targetU + 1, v: targetV - 1 },
            { u: targetU - 1, v: targetV - 1 }
        ].filter(tile => {
            if (tile.u < MIN_TILE_COORD || tile.u > MAX_TILE_COORD) return false;
            if (tile.v < MIN_TILE_COORD || tile.v > MAX_TILE_COORD) return false;
            if (hasBuildingCube(targetFace, tile.u, tile.v)) return false;
            if (isTileOccupiedBySprite(targetFace, tile.u, tile.v, excludeKey)) return false;
            return true;
        });
        
        if (adjacentTiles.length === 0) return null;
        
        // Return the first valid adjacent tile
        return { face: targetFace, u: adjacentTiles[0].u, v: adjacentTiles[0].v };
    }

    function getEnemyTargets(entity, isBlue, sameFaceOnly = true, maxDist = Infinity) {
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        return allUnits.filter(({ entity: e }) => {
            if (!(isBlue ? isOnRedTeam(e) : isOnBlueTeam(e))) return false;
            if (sameFaceOnly && entity.face !== e.face) return false;
            return Math.abs(eU - Math.round(e.u)) + Math.abs(eV - Math.round(e.v)) <= maxDist;
        }).map(({ entity: e }) => ({ entity: e, u: Math.round(e.u), v: Math.round(e.v) }));
    }

    // Get friendly targets that need healing (same team, not at full HP, excluding self)
    function getFriendlyHealTargets(entity, isBlue, sameFaceOnly = true, maxDist = Infinity) {
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        return allUnits.filter(({ entity: e }) => {
            // Same team only
            if (!(isBlue ? isOnBlueTeam(e) : isOnRedTeam(e))) return false;
            // Don't target self
            if (e === entity) return false;
            // Only heal units that need healing
            if (e.currentHP >= e.maxHP) return false;
            if (sameFaceOnly && entity.face !== e.face) return false;
            return Math.abs(eU - Math.round(e.u)) + Math.abs(eV - Math.round(e.v)) <= maxDist;
        }).map(({ entity: e }) => ({ entity: e, u: Math.round(e.u), v: Math.round(e.v) }));
    }

    // Healer AI: try to heal a friendly unit
    function tryUnitHeal(entity, isBlue) {
        const key = getUnitKey(entity);
        if (turnBasedMode && actionTakenThisTurn[key]) return;
        
        // Get friendly targets that need healing
        const targets = getFriendlyHealTargets(entity, isBlue);
        if (targets.length === 0) return;
        
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        const t = targets[Math.floor(Math.random() * targets.length)];
        if (Math.abs(eU - t.u) + Math.abs(eV - t.v) >= 1) {
            // Create a heal projectile (marked as isHealProjectile)
            createHealProjectile(entity.face, eU, eV, entity.face, t.u, t.v, isBlue, entity.unitClass);
            if (turnBasedMode) actionTakenThisTurn[key] = true;
        }
    }

    // Create a heal projectile that heals friendly units instead of damaging enemies
    function createHealProjectile(startFace, startU, startV, endFace, endU, endV, isFromBlueTeam, unitClass) {
        SoundManager.playHeal();
        
        // Green/pink healing colors
        const projectileColor = isFromBlueTeam ? 0x44ff88 : 0xff88cc;
        const glowColor = isFromBlueTeam ? 0x88ffcc : 0xffaadd;
        
        // Create heart-shaped or cross-shaped healing projectile
        const projectileGroup = new THREE.Group();
        
        // Main healing orb
        const orbGeom = new THREE.SphereGeometry(0.12, 8, 8);
        const orbMat = new THREE.MeshBasicMaterial({ color: projectileColor, transparent: true, opacity: 0.9 });
        const orb = new THREE.Mesh(orbGeom, orbMat);
        projectileGroup.add(orb);
        
        // Healing cross
        const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.04), crossMat);
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.04), crossMat);
        projectileGroup.add(crossV);
        projectileGroup.add(crossH);
        
        // Glow ring
        const glowGeom = new THREE.RingGeometry(0.15, 0.2, 16);
        const glowMat = new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
        const glow = new THREE.Mesh(glowGeom, glowMat);
        projectileGroup.add(glow);
        
        cubeGroup.add(projectileGroup);
        
        // Trail
        const trailGroup = new THREE.Group();
        cubeGroup.add(trailGroup);
        
        // Check for building cubes blocking the path
        let blocked = false;
        let blockPosition = null;
        const du = endU - startU;
        const dv = endV - startV;
        const steps = Math.max(Math.abs(du), Math.abs(dv)) * 4;
        
        for (let i = 1; i < steps; i++) {
            const progress = i / steps;
            const checkU = Math.round(startU + du * progress);
            const checkV = Math.round(startV + dv * progress);
            if (hasBuildingCube(startFace, checkU, checkV)) {
                blocked = true;
                blockPosition = { u: checkU, v: checkV, progress: progress };
                break;
            }
        }
        
        const startOnCube = hasBuildingCube(startFace, startU, startV);
        const endOnCube = hasBuildingCube(endFace, endU, endV);
        
        projectiles.push({
            mesh: projectileGroup,
            trailGroup: trailGroup,
            particleGroup: null,
            face: startFace,
            startU: startU,
            startV: startV,
            endU: endU,
            endV: endV,
            endFace: endFace,
            progress: 0,
            speed: 3.5,
            active: true,
            isFromRedTeam: !isFromBlueTeam,
            isHealProjectile: true,  // Mark as heal projectile
            healAmount: 0.15,  // Heal 15% of max HP
            blocked: blocked,
            blockPosition: blockPosition,
            startOnCube: startOnCube,
            endOnCube: endOnCube,
            projectileType: 'healer'
        });
    }

    // Helper to consume special attack type from entity (for fire/bomb visuals)
    // For BLUE player units: use inventory system (consumeSelectedBookForAttack)
    // For RED AI units: use entity.nextAttackType (old auto-consume behavior)
    function consumeSpecialAttack(entity) {
        if (!entity) return null;
        
        // Blue team uses inventory selection system
        if (isOnBlueTeam(entity)) {
            return consumeSelectedBookForAttack();
        }
        
        // Red team uses old auto-consume behavior
        if (!entity.nextAttackType) return null;
        const t = entity.nextAttackType;
        entity.nextAttackType = null;
        return t;
    }
    
    // ============ SPECIAL ATTACK DAMAGE BONUSES ============
    // Fire attack: +20% damage, Bomb attack: +30% damage
    function computeSpecialDamage(baseDamage, specialType) {
        if (specialType === 'fire') return Math.ceil(baseDamage * 1.2);
        if (specialType === 'bomb') return Math.ceil(baseDamage * 1.3);
        return baseDamage;
    }
    
    // ============ BOMB SPLASH DAMAGE ============
    // Deals 10% of main hit damage to enemy units adjacent to bomb impact (Manhattan distance <= 1)
    function applyBombSplashDamage(attackerIsRed, face, u, v, mainDamage) {
        const splash = Math.max(1, Math.floor(mainDamage * 0.1));
        const targetU = Math.round(u);
        const targetV = Math.round(v);
        
        allUnits.forEach(({ entity }) => {
            // Enemy check: if attacker is red, target must be blue; if attacker is blue, target must be red
            const isEnemy = attackerIsRed ? isOnBlueTeam(entity) : isOnRedTeam(entity);
            if (!isEnemy) return;
            
            // Must be on same face
            if (entity.face !== face) return;
            
            // Calculate Manhattan distance
            const du = Math.abs(Math.round(entity.u) - targetU);
            const dv = Math.abs(Math.round(entity.v) - targetV);
            
            // Skip primary target (du + dv == 0) to avoid double-hit
            if (du + dv === 0) return;
            
            // Only affect adjacent tiles (Manhattan distance <= 1)
            if (du + dv <= 1) {
                dealDamage(entity, splash);
            }
        });
    }
    
    // ============ BOMB PUSHBACK SYSTEM ============
    // Pushes target 2 tiles away from attacker with a thrown animation
    function pushTargetByBomb(attackerFace, attackerU, attackerV, targetEntity) {
        // Skip if target is dead or invalid
        if (!targetEntity || targetEntity.currentHP <= 0) return;
        
        const targetKey = getUnitKey(targetEntity);
        
        // Compute push direction on the cube surface
        // We work on the target's face for simplicity
        const targetFace = targetEntity.face;
        let tu = Math.round(targetEntity.u);
        let tv = Math.round(targetEntity.v);
        
        // Determine push direction
        let pushDirU = 0;
        let pushDirV = 0;
        
        if (attackerFace === targetFace) {
            // Same face: push direction is from attacker to target, normalized to steps of 1
            const au = Math.round(attackerU);
            const av = Math.round(attackerV);
            const du = tu - au;
            const dv = tv - av;
            
            // Normalize to unit direction (-1, 0, or 1)
            if (Math.abs(du) >= Math.abs(dv)) {
                pushDirU = du > 0 ? 1 : (du < 0 ? -1 : 0);
                pushDirV = 0;
            } else {
                pushDirU = 0;
                pushDirV = dv > 0 ? 1 : (dv < 0 ? -1 : 0);
            }
        } else {
            // Different face: push away from the edge the attack came from
            // Fallback: push along positive U axis if no clear direction
            const faceData = FACES[targetFace];
            if (faceData && faceData.uAxis) {
                pushDirU = 1;
                pushDirV = 0;
            } else {
                pushDirU = 0;
                pushDirV = 1;
            }
        }
        
        // If no valid direction, skip
        if (pushDirU === 0 && pushDirV === 0) return;
        
        // Calculate final position after 2 steps of push
        let finalU = tu;
        let finalV = tv;
        let finalFace = targetFace;
        let stepsCompleted = 0;
        
        for (let step = 1; step <= 2; step++) {
            const nextU = finalU + pushDirU;
            const nextV = finalV + pushDirV;
            
            // Check bounds and handle edge crossing
            if (nextU < MIN_TILE_COORD || nextU > MAX_TILE_COORD || 
                nextV < MIN_TILE_COORD || nextV > MAX_TILE_COORD) {
                // Would go off-grid - try edge transition
                let edgeDir = null;
                if (nextU > MAX_TILE_COORD) edgeDir = '+u';
                else if (nextU < MIN_TILE_COORD) edgeDir = '-u';
                else if (nextV > MAX_TILE_COORD) edgeDir = '+v';
                else if (nextV < MIN_TILE_COORD) edgeDir = '-v';
                
                if (edgeDir && EDGE_MAP[finalFace] && EDGE_MAP[finalFace][edgeDir]) {
                    // Simulate edge crossing
                    const edge = EDGE_MAP[finalFace][edgeDir];
                    const newCoords = edge.remap(nextU, nextV);
                    const newFace = edge.face;
                    const clampedU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(newCoords.u)));
                    const clampedV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(newCoords.v)));
                    
                    // Check if new position is blocked
                    if (hasBuildingCube(newFace, clampedU, clampedV) || 
                        isTileOccupiedBySprite(newFace, clampedU, clampedV, targetKey)) {
                        break; // Stop early - blocked
                    }
                    
                    finalFace = newFace;
                    finalU = clampedU;
                    finalV = clampedV;
                    stepsCompleted++;
                    
                    // Recalculate push direction for the new face (keep same general direction)
                    // This is simplified - just continue in same grid direction
                } else {
                    break; // No valid edge transition
                }
            } else {
                // Check if destination tile is blocked by building cube or another unit
                if (hasBuildingCube(finalFace, nextU, nextV) || 
                    isTileOccupiedBySprite(finalFace, nextU, nextV, targetKey)) {
                    break; // Stop early - blocked
                }
                
                finalU = nextU;
                finalV = nextV;
                stepsCompleted++;
            }
        }
        
        // Only animate if we actually moved
        if (stepsCompleted === 0) return;
        
        // Start "thrown" hop animation with higher arc
        targetEntity.isHopping = true;
        targetEntity.hopProgress = 0;
        targetEntity.hopStartFace = targetEntity.face;
        targetEntity.hopStartU = targetEntity.u;
        targetEntity.hopStartV = targetEntity.v;
        targetEntity.hopEndFace = finalFace;
        targetEntity.hopEndU = finalU;
        targetEntity.hopEndV = finalV;
        // Mark this as a bomb throw for higher arc (will be checked in rendering)
        targetEntity.isBombThrown = true;
        
        // Cancel any active navigation since we're being thrown
        targetEntity.isNavigating = false;
        targetEntity.navigationPath = null;
        targetEntity.navigationPathIndex = 0;
        
        // Also update facing angle to show being thrown back
        const throwDirU = finalU - Math.round(targetEntity.u);
        const throwDirV = finalV - Math.round(targetEntity.v);
        if (Math.abs(throwDirU) > 0.01 || Math.abs(throwDirV) > 0.01) {
            targetEntity.facingAngle = Math.atan2(throwDirU, throwDirV);
        }
    }

    function tryUnitShoot(entity, isBlue) {
        const key = getUnitKey(entity);
        if (turnBasedMode && actionTakenThisTurn[key]) return;
        
        const targets = getEnemyTargets(entity, isBlue);
        if (targets.length === 0) return;
        
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        const t = targets[Math.floor(Math.random() * targets.length)];
        if (Math.abs(eU - t.u) + Math.abs(eV - t.v) >= 1) {
            // Check for special attack type from collected book (any team can use)
            const special = entity.nextAttackType || null;
            createProjectile(entity.face, eU, eV, entity.face, t.u, t.v, !isBlue, true, entity.unitClass, special);
            if (special) entity.nextAttackType = null; // Consume the special attack
            if (turnBasedMode) actionTakenThisTurn[key] = true;
        }
    }

    function tryUnitMeleeAttack(entity, isBlue) {
        const key = getUnitKey(entity);
        if (turnBasedMode && actionTakenThisTurn[key]) return;
        
        const targets = getEnemyTargets(entity, isBlue, true, 1.5);
        if (targets.length === 0) return;
        
        const t = targets[Math.floor(Math.random() * targets.length)];
        entity.isAttacking = true;
        entity.attackProgress = 0;
        entity.facingAngle = Math.atan2(t.u - entity.u, t.v - entity.v);
        createMeleeAttackEffect(entity.face, entity.u, entity.v, t.u, t.v, isBlue);
        
        // Check for special attack type from collected book (any team can use)
        const special = entity.nextAttackType || null;
        
        // Apply special damage bonus (fire: +20%, bomb: +30%)
        const damage = computeSpecialDamage(entity.attackPower, special);
        dealDamage(t.entity, damage);
        
        if (special) {
            // Create special impact effect at target position
            const faceData = FACES[entity.face];
            const targetPos = getWorldPosition(entity.face, t.u, t.v);
            targetPos.add(faceData.normal.clone().multiplyScalar(0.5));
            if (special === 'fire') {
                createFireImpactEffect(targetPos, faceData.normal);
            } else if (special === 'bomb') {
                createBombImpactEffect(targetPos, faceData.normal);
                // Bomb pushback - push target 2 tiles away with thrown animation
                if (t.entity.currentHP > 0) {
                    pushTargetByBomb(entity.face, entity.u, entity.v, t.entity);
                }
                // Bomb splash damage to adjacent enemies
                applyBombSplashDamage(!isBlue, entity.face, t.u, t.v, damage);
            }
            entity.nextAttackType = null; // Consume the special attack
        }
        
        if (turnBasedMode) actionTakenThisTurn[key] = true;
    }

    function tryUnitPushCube(entity) {
        const key = getUnitKey(entity);
        if (turnBasedMode && actionTakenThisTurn[key]) return;
        
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        const cubes = buildingCubes.filter(c => c.face === entity.face && 
            ((Math.abs(c.u - eU) === 1 && c.v === eV) || (Math.abs(c.v - eV) === 1 && c.u === eU)));
        
        for (let i = cubes.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cubes[i], cubes[j]] = [cubes[j], cubes[i]];
        }
        
        for (const c of cubes) {
            const dU = c.u + (c.u - eU), dV = c.v + (c.v - eV);
            if (dU < MIN_TILE_COORD || dU > MAX_TILE_COORD || dV < MIN_TILE_COORD || dV > MAX_TILE_COORD) continue;
            if (hasBuildingCube(c.face, dU, dV) || isTileOccupiedBySprite(c.face, dU, dV, null)) continue;
            pushCubeWithEffect(c, dU, dV);
            if (turnBasedMode) actionTakenThisTurn[key] = true;
            return;
        }
    }

    // ============ DETERMINISTIC FLEE LOGIC FOR ROGUES ============
    // Checks if a unit should flee: low HP only
    // No randomness - purely deterministic conditions
    // Note: Adjacency alone does NOT trigger flee - rogues should hold ground and attack
    function shouldFlee(entity, isBlue) {
        const hpPercent = entity.currentHP / entity.maxHP;
        if (hpPercent < 0.4) return true;
        return false;
    }
    
    // Finds the best flee destination for a unit (deterministic, no randomness)
    // Returns null if no valid flee tile found
    // Rogues can use cube tiles if canWalkOnCubes is true
    function findFleeDestination(entity, entityKey, isBlue) {
        const canWalkOnCubes = entity.unitClass.canWalkOnCubes;
        
        // Build context for computeReachableTilesForUnit
        const ctx = {
            minCoord: MIN_TILE_COORD,
            maxCoord: MAX_TILE_COORD,
            edgeMap: EDGE_MAP,
            turnBasedMode: turnBasedMode,
            isPlayerTurn: isPlayerTurn,
            getMovementLimitForClass: getMovementLimitForClass,
            getMovementLimit: (key) => MOVEMENT_LIMITS[key],
            getStepsTaken: (key) => stepsTakenThisTurn[key] || 0,
            hasBuildingCube: hasBuildingCube,
            isTileOccupiedBySprite: isTileOccupiedBySprite
        };
        
        // Compute reachable tiles (ignoreTurnLimits so we get full movement range for flee planning)
        const { reachable } = window.Pathfinding.computeReachableTilesForUnit(
            entity, entityKey, null, { ignoreTurnLimits: true }, ctx
        );
        
        if (reachable.size === 0) return null;
        
        // Find nearest enemy using existing helper
        const nearestEnemy = isBlue ? findNearestRedTeamCharacter(entity) : findNearestBlueTeamCharacter(entity);
        if (!nearestEnemy) return null; // No enemy to flee from
        
        // Score each reachable tile by distance from nearest enemy
        // Pick the tile with MAX distance (deterministic: if ties, pick first in iteration order)
        let bestTile = null;
        let bestDistance = -1;
        
        const parseTileKey = window.Pure.parseTileKey;
        
        for (const tileKeyStr of reachable) {
            const parsed = parseTileKey(tileKeyStr);
            if (!parsed) continue;
            
            const { face, u, v } = parsed;
            
            // Skip current tile (we want to move)
            if (face === entity.face && u === Math.round(entity.u) && v === Math.round(entity.v)) {
                continue;
            }
            
            // Calculate distance from this tile to nearest enemy using face distance
            let distance;
            if (face === nearestEnemy.face) {
                // Same face: Manhattan distance
                distance = Math.abs(u - Math.round(nearestEnemy.u)) + Math.abs(v - Math.round(nearestEnemy.v));
            } else {
                // Different face: face path length * 5 + Manhattan distance on target face
                const facePath = findFacePath(face, nearestEnemy.face);
                distance = (facePath.length - 1) * 5 + Math.abs(u) + Math.abs(v);
            }
            
            // Deterministic tie-break: pick first tile with max distance
            if (distance > bestDistance) {
                bestDistance = distance;
                bestTile = { face, u, v };
            }
        }
        
        return bestTile;
    }

    function pickRandomUnitDestination(entity, entityKey, isBlue) {
        if (turnBasedMode && !isPlayerTurn && isOnRedTeam(entity)) {
            const steps = stepsTakenThisTurn[entityKey] ?? 0;
            const limit = MOVEMENT_LIMITS[entityKey] ?? getMovementLimitForClass(entity.unitClass);
            const remaining = limit - steps;
            if (remaining <= 0) { entity.waitTimer = 1.0; return; }
        }
        
        // Deterministic flee behavior for rogue units (canWalkOnCubes = true)
        // Triggers when HP < 40% (low health only - adjacency does NOT trigger flee)
        // Overrides normal chase logic without any randomness
        if (entity.unitClass.canWalkOnCubes && shouldFlee(entity, isBlue)) {
            const fleeDest = findFleeDestination(entity, entityKey, isBlue);
            if (fleeDest) {
                entity.targetFace = fleeDest.face;
                entity.targetU = fleeDest.u;
                entity.targetV = fleeDest.v;
                entity.isNavigating = true;
                return;
            }
            // If no flee destination found, fall through to normal behavior
        }
        
        let targetFace, targetU, targetV;
        let attempts = 0;
        const maxAttempts = 20;
        const canWalkOnCubes = entity.unitClass.canWalkOnCubes;
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        
        const hpPercent = entity.currentHP / entity.maxHP;
        if (hpPercent < 0.5) {
            const nearestPotion = findNearestPotion(entity);
            if (nearestPotion && (canWalkOnCubes || !hasBuildingCube(nearestPotion.face, nearestPotion.u, nearestPotion.v))) {
                // Verify we can actually path there
                const potionPath = findPathAvoidingCubes(entity.face, currentU, currentV, nearestPotion.face, nearestPotion.u, nearestPotion.v, entityKey, canWalkOnCubes);
                if (potionPath.length > 0) {
                    entity.targetFace = nearestPotion.face;
                    entity.targetU = nearestPotion.u;
                    entity.targetV = nearestPotion.v;
                    entity.isNavigating = true;
                    return;
                }
            }
        }
        
        // AI_DIFFICULTY: at max, always prefer chasing target (no random wandering)
        const basePreferChance = entity.unitClass.canMeleeAttack ? 0.8 : 0.6;
        const preferNearTarget = Math.random() < (basePreferChance + (1 - basePreferChance) * AI_DIFFICULTY);
        if (preferNearTarget) {
            const nearestTarget = isBlue ? findNearestRedTeamCharacter(entity) : findNearestBlueTeamCharacter(entity);
            if (nearestTarget) {
                // AI_DIFFICULTY: at max, offsetScale=0 means the target tile itself will be picked,
                // which is occupied. Use findAdjacentTileToTarget to get a reachable adjacent tile.
                const offsetScale = 1 - AI_DIFFICULTY;
                const targetTileOccupied = isTileOccupiedBySprite(nearestTarget.face, Math.round(nearestTarget.u), Math.round(nearestTarget.v), entityKey);
                
                // For melee units OR when offsetScale is 0 (max difficulty) OR target tile is occupied,
                // use adjacent tile approach to ensure we pick a reachable tile near the target
                if (entity.unitClass.canMeleeAttack || offsetScale === 0 || targetTileOccupied) {
                    const adjacentTile = findAdjacentTileToTarget(entity, nearestTarget.entity, entityKey);
                    if (adjacentTile) {
                        // Verify we can actually path there
                        const adjPath = findPathAvoidingCubes(entity.face, currentU, currentV, adjacentTile.face, adjacentTile.u, adjacentTile.v, entityKey, canWalkOnCubes);
                        if (adjPath.length > 0) {
                            entity.targetFace = adjacentTile.face;
                            entity.targetU = adjacentTile.u;
                            entity.targetV = adjacentTile.v;
                            entity.isNavigating = true;
                            return;
                        }
                    }
                }
                
                // Try to find a reachable tile near the target (fallback for ranged units with offsetScale > 0)
                let foundValidPath = false;
                do {
                    targetFace = nearestTarget.face;
                    const tU = Math.round(nearestTarget.u);
                    const tV = Math.round(nearestTarget.v);
                    const range = entity.unitClass.canMeleeAttack ? 1 : 2;
                    // AI_DIFFICULTY: at max, go directly to target (no random offset)
                    const offsetScale = 1 - AI_DIFFICULTY;
                    const offsetU = Math.floor(Math.random() * (range * 2 + 1) * offsetScale) - Math.floor(range * offsetScale);
                    const offsetV = Math.floor(Math.random() * (range * 2 + 1) * offsetScale) - Math.floor(range * offsetScale);
                    targetU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, tU + offsetU));
                    targetV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, tV + offsetV));
                    attempts++;
                    
                    // Check basic validity
                    if ((!canWalkOnCubes && hasBuildingCube(targetFace, targetU, targetV)) ||
                        isTileOccupiedBySprite(targetFace, targetU, targetV, entityKey)) {
                        continue;
                    }
                    
                    // Verify we can actually path there
                    const testPath = findPathAvoidingCubes(entity.face, currentU, currentV, targetFace, targetU, targetV, entityKey, canWalkOnCubes);
                    if (testPath.length > 0) {
                        foundValidPath = true;
                        break;
                    }
                } while (attempts < maxAttempts);
                
                if (foundValidPath) {
                    entity.targetFace = targetFace;
                    entity.targetU = targetU;
                    entity.targetV = targetV;
                    entity.isNavigating = true;
                    return;
                }
            }
        }
        
        // AI_DIFFICULTY: at max, always stay on face (no random face-crossing wander)
        const stayOnFace = Math.random() > (0.3 * (1 - AI_DIFFICULTY));
        const tileRange = MAX_TILE_COORD - MIN_TILE_COORD + 1;
        attempts = 0;
        let foundValidPath = false;
        
        do {
            if (stayOnFace || attempts >= 8) {
                targetFace = entity.face;
                targetU = Math.floor(Math.random() * tileRange) + MIN_TILE_COORD;
                targetV = Math.floor(Math.random() * tileRange) + MIN_TILE_COORD;
            } else {
                const edges = Object.keys(EDGE_MAP[entity.face]);
                const randomEdge = edges[Math.floor(Math.random() * edges.length)];
                targetFace = EDGE_MAP[entity.face][randomEdge].face;
                targetU = Math.floor(Math.random() * tileRange) + MIN_TILE_COORD;
                targetV = Math.floor(Math.random() * tileRange) + MIN_TILE_COORD;
            }
            attempts++;
            
            // Check basic validity
            if ((!canWalkOnCubes && hasBuildingCube(targetFace, targetU, targetV)) ||
                isTileOccupiedBySprite(targetFace, targetU, targetV, entityKey)) {
                continue;
            }
            
            // Skip if it's the same tile we're on
            if (targetFace === entity.face && targetU === currentU && targetV === currentV) {
                continue;
            }
            
            // Verify we can actually path there
            const testPath = findPathAvoidingCubes(entity.face, currentU, currentV, targetFace, targetU, targetV, entityKey, canWalkOnCubes);
            if (testPath.length > 0) {
                foundValidPath = true;
                break;
            }
        } while (attempts < maxAttempts);
        
        if (foundValidPath) {
            entity.targetFace = targetFace;
            entity.targetU = targetU;
            entity.targetV = targetV;
            entity.isNavigating = true;
        } else {
            // Couldn't find any valid path, just wait
            entity.waitTimer = 0.5 + Math.random() * 0.5;
            entity.isNavigating = false;
        }
    }

    function findNearestPotion(entity) {
        let nearestPotion = null;
        let nearestDistance = Infinity;
        for (const item of items) {
            if (!item.active || item.type !== 'potion') continue;
            let distance = item.face === entity.face ?
                Math.abs(item.u - entity.u) + Math.abs(item.v - entity.v) :
                (findFacePath(entity.face, item.face).length - 1) * 5 + Math.abs(item.u) + Math.abs(item.v);
            if (distance < nearestDistance) { nearestDistance = distance; nearestPotion = item; }
        }
        return nearestPotion;
    }

    function findNearestBlueTeamCharacter(entity) {
        return findNearestTeamCharacter(entity, true);
    }

    function findNearestRedTeamCharacter(entity) {
        return findNearestTeamCharacter(entity, false);
    }

    function findNearestTeamCharacter(entity, findBlue) {
        const targets = allUnits.filter(({ entity: e }) => e !== entity && (findBlue ? isOnBlueTeam(e) : isOnRedTeam(e)))
            .map(({ entity: e }) => ({ entity: e, face: e.face, u: e.u, v: e.v }));
        if (targets.length === 0) return null;
        
        let nearestTarget = null;
        let nearestDistance = Infinity;
        for (const target of targets) {
            const distance = target.face === entity.face ?
                Math.abs(target.u - entity.u) + Math.abs(target.v - entity.v) :
                (findFacePath(entity.face, target.face).length - 1) * 5 + Math.abs(target.u) + Math.abs(target.v);
            if (distance < nearestDistance) { nearestDistance = distance; nearestTarget = target; }
        }
        return nearestTarget;
    }

    function findAdjacentTileToTarget(fromEntity, targetEntity, excludeKey = null) {
        const targetFace = targetEntity.face;
        const targetU = Math.round(targetEntity.u);
        const targetV = Math.round(targetEntity.v);
        const fromU = Math.round(fromEntity.u);
        const fromV = Math.round(fromEntity.v);
        const allowCubes = !!fromEntity.unitClass.canWalkOnCubes;
        
        const adjacentTiles = [
            { u: targetU + 1, v: targetV }, { u: targetU - 1, v: targetV },
            { u: targetU, v: targetV + 1 }, { u: targetU, v: targetV - 1 }
        ].filter(tile => {
            if (tile.u < MIN_TILE_COORD || tile.u > MAX_TILE_COORD || tile.v < MIN_TILE_COORD || tile.v > MAX_TILE_COORD) return false;
            if (!allowCubes && hasBuildingCube(targetFace, tile.u, tile.v)) return false;
            if (isTileOccupiedBySprite(targetFace, tile.u, tile.v, excludeKey)) return false;
            return true;
        });
        
        if (adjacentTiles.length === 0) return null;
        
        // Find the closest tile that we can actually path to
        let closestTile = null;
        let closestDist = Infinity;
        for (const tile of adjacentTiles) {
            // Verify we can actually path there
            const testPath = findPathAvoidingCubes(fromEntity.face, fromU, fromV, targetFace, tile.u, tile.v, excludeKey, allowCubes);
            if (testPath.length === 0) continue;
            
            const distance = testPath.length;
            if (distance < closestDist) { 
                closestDist = distance; 
                closestTile = { face: targetFace, u: tile.u, v: tile.v }; 
            }
        }
        return closestTile;
    }

    function createMeleeAttackEffect(face, fromU, fromV, toU, toV, isBlue = false) {
        // Play melee sound
        SoundManager.playMelee();
        
        const faceData = FACES[face];
        const slashGeom = new THREE.RingGeometry(0.2, 0.5, 8, 1, 0, Math.PI);
        const slashMat = new THREE.MeshBasicMaterial({
            color: isBlue ? 0x3366cc : 0xcc6600, transparent: true, opacity: 0.9, side: THREE.DoubleSide
        });
        const slash = new THREE.Mesh(slashGeom, slashMat);
        
        const midU = (fromU + toU) / 2;
        const midV = (fromV + toV) / 2;
        const pos = getWorldPosition(face, midU, midV);
        pos.add(faceData.normal.clone().multiplyScalar(0.5));
        slash.position.copy(pos);
        slash.lookAt(pos.clone().add(faceData.normal));
        slash.rotateZ(-Math.atan2(toU - fromU, toV - fromV) + Math.PI / 2);
        cubeGroup.add(slash);
        
        const startTime = Date.now();
        function animate() {
            const t = (Date.now() - startTime) / 250;
            if (t >= 1) { cubeGroup.remove(slash); return; }
            slash.scale.set(1 + t, 1 + t * 0.5, 1);
            slash.material.opacity = 0.9 * (1 - t);
            slash.rotateZ(0.1);
            requestAnimationFrame(animate);
        }
        animate();
    }

    function pushCubeWithEffect(cubeData, destU, destV) {
        const faceData = FACES[cubeData.face];
        const startPos = cubeData.mesh.position.clone();
        const destTilePos = getWorldPosition(cubeData.face, destU, destV);
        const destPos = destTilePos.clone().add(faceData.normal.clone().multiplyScalar(0.45));
        
        cubeData.u = destU;
        cubeData.v = destV;
        createPushDustEffect(cubeData.face, cubeData.mesh.position.clone(), faceData);
        
        const startTime = Date.now();
        const cubeMesh = cubeData.mesh;
        function animate() {
            const t = Math.min((Date.now() - startTime) / 200, 1);
            const easeT = 1 - (1 - t) * (1 - t);
            cubeMesh.position.lerpVectors(startPos, destPos, easeT);
            if (t > 0.8) {
                const bounceT = (t - 0.8) / 0.2;
                cubeMesh.position.add(faceData.normal.clone().multiplyScalar(Math.sin(bounceT * Math.PI) * 0.05));
            }
            if (t < 1) requestAnimationFrame(animate);
        }
        animate();
    }

    function createPushDustEffect(face, position, faceData) {
        const dustParticles = [];
        for (let i = 0; i < 6; i++) {
            const particleGeom = new THREE.SphereGeometry(0.06, 6, 6);
            const particleMat = new THREE.MeshBasicMaterial({ color: 0x8b7355, transparent: true, opacity: 0.7 });
            const particle = new THREE.Mesh(particleGeom, particleMat);
            particle.position.copy(position);
            const angle = (i / 6) * Math.PI * 2;
            const speed = 0.3 + Math.random() * 0.2;
            particle.userData.velocity = new THREE.Vector3(
                faceData.uAxis.x * Math.cos(angle) * speed + faceData.vAxis.x * Math.sin(angle) * speed,
                faceData.uAxis.y * Math.cos(angle) * speed + faceData.vAxis.y * Math.sin(angle) * speed,
                faceData.uAxis.z * Math.cos(angle) * speed + faceData.vAxis.z * Math.sin(angle) * speed
            ).add(faceData.normal.clone().multiplyScalar(0.1));
            cubeGroup.add(particle);
            dustParticles.push(particle);
        }
        
        const startTime = Date.now();
        function animate() {
            const t = (Date.now() - startTime) / 400;
            if (t >= 1) { dustParticles.forEach(p => cubeGroup.remove(p)); return; }
            dustParticles.forEach(p => {
                p.position.add(p.userData.velocity.clone().multiplyScalar(0.03));
                p.userData.velocity.multiplyScalar(0.92);
                p.material.opacity = 0.7 * (1 - t);
                p.scale.setScalar(1 + t * 0.5);
            });
            requestAnimationFrame(animate);
        }
        animate();
    }

    // ============ UNIFIED MESH UPDATE ============
    function updateUnitMesh(entity, mesh, entityKey, deltaTime) {
        const faceData = FACES[entity.face];
        const isControlled = isControlledByLocalPlayer(entityKey, entity);
        const nav = isControlled ? navigation : entity;
        
        const { u: displayU, v: displayV } = getDisplayCoords(entity, nav);
        if (!nav.isHopping) { entity.u = displayU; entity.v = displayV; }
        
        const pos = getWorldPosition(entity.face, displayU, displayV);
        const hopH = isControlled ? getHopHeight() : getUnitHopHeight(entity);
        
        if (entity.isMoving && !nav.isHopping) entity.bobTime += deltaTime * BOB_SPEED;
        const bob = (entity.isMoving && !nav.isHopping) ? Math.sin(entity.bobTime) * BOB_AMOUNT : 0;
        const cubeH = entity.unitClass.canWalkOnCubes && hasBuildingCube(entity.face, displayU, displayV) ? 0.9 : 0;
        
        // Differentiated attack animation based on unit class
        let shake = 0;
        let lunge = 0;
        let scale = 1;
        
        if (entity.isAttacking) {
            const isTank = entity.unitClass.canMeleeAttack && entity.unitClass.canPushCubes;
            
            if (isTank) {
                // TANK/BARBARIAN: Exaggerated melee attack - heavy shake and forward lunge
                const attackT = entity.attackProgress;
                
                // Intense shake that builds up and releases
                const shakeIntensity = Math.sin(attackT * Math.PI) * 0.25;
                shake = Math.sin(attackT * Math.PI * 12) * shakeIntensity * (1 - attackT * 0.5);
                
                // Forward lunge toward target - quick jab forward then return
                const lungePhase = attackT < 0.3 ? attackT / 0.3 : (1 - attackT) / 0.7;
                lunge = Math.sin(lungePhase * Math.PI) * 0.35;
                
                // Scale effect - bulk up during attack
                const bulge = Math.sin(attackT * Math.PI);
                scale = 1 + bulge * 0.35;
                
                // Add lateral wobble for extra impact feel
                const wobble = Math.sin(attackT * Math.PI * 6) * 0.08 * (1 - attackT);
                shake += wobble;
            } else {
                // Other units: standard attack animation
                shake = Math.sin(entity.attackProgress * Math.PI * 8) * 0.1 * (1 - entity.attackProgress);
                scale = 1 + Math.sin(entity.attackProgress * Math.PI) * 0.2;
            }
        }
        
        // Apply lunge in facing direction for tanks (reuse temp vectors)
        let lungeX = 0, lungeY = 0, lungeZ = 0;
        if (lunge > 0 && entity.isAttacking) {
            // Calculate lunge direction based on facing angle
            const lungeDirX = Math.sin(entity.facingAngle) * lunge;
            const lungeDirY = Math.cos(entity.facingAngle) * lunge;
            // Transform lunge into face's local coordinate system (inline math avoids allocations)
            lungeX = faceData.uAxis.x * lungeDirX + faceData.vAxis.x * lungeDirY;
            lungeY = faceData.uAxis.y * lungeDirX + faceData.vAxis.y * lungeDirY;
            lungeZ = faceData.uAxis.z * lungeDirX + faceData.vAxis.z * lungeDirY;
        }
        
        pos.addScaledVector(faceData.normal, 0.45 + bob + hopH + cubeH + shake);
        pos.x += lungeX;
        pos.y += lungeY;
        pos.z += lungeZ;
        mesh.position.copy(pos);
        billboardToCamera(mesh, faceData.normal);
        
        mesh.scale.set(scale, scale, 1);
        
        // Book indicator management for active special attacks
        // For BLUE player-controlled unit: use selectedBookType from inventory
        // For RED AI units: use entity.nextAttackType
        const isBlueUnit = isOnBlueTeam(entity);
        const isControlledBlue = isBlueUnit && entityKey === controlledCharacter;
        const activeBookType = isControlledBlue ? selectedBookType : entity.nextAttackType;
        
        if (activeBookType) {
            // Create or update indicator
            const existingIndicator = bookIndicatorMeshes[entityKey];
            // Check if we need to create a new indicator (missing or different book type)
            if (!existingIndicator || existingIndicator.userData.bookType !== activeBookType) {
                // Remove old indicator if exists
                if (existingIndicator) {
                    cubeGroup.remove(existingIndicator);
                }
                const indicator = createBookIndicatorMesh(activeBookType);
                indicator.userData.bookType = activeBookType; // Track which book type this indicator is for
                bookIndicatorMeshes[entityKey] = indicator;
                cubeGroup.add(indicator);
            }
            // Position indicator above the unit
            const indicator = bookIndicatorMeshes[entityKey];
            indicator.position.copy(mesh.position);
            indicator.position.addScaledVector(faceData.normal, 0.5);
            indicator.quaternion.copy(mesh.quaternion);
            indicator.scale.set(0.45, 0.45, 0.45);
        } else {
            // Remove indicator if no active book type
            if (bookIndicatorMeshes[entityKey]) {
                cubeGroup.remove(bookIndicatorMeshes[entityKey]);
                delete bookIndicatorMeshes[entityKey];
            }
        }
    }

    // ============ KEYBOARD MOVEMENT (for controlled unit) ============
    function handleKeyboardMovement(deltaTime) {
        const entity = getControlledEntity();
        if (!entity) return;
        
        if (navigation.isNavigating) return;
        if (Math.abs(input.forward) < 0.01 && Math.abs(input.right) < 0.01) {
            entity.isMoving = false;
            return;
        }

        navigation.isNavigating = false;
        navigation.path = [];
        destinationMarker.visible = false;

        entity.isMoving = true;
        const faceData = FACES[entity.face];
        // Reuse temp vectors to avoid per-frame allocations
        const up = _tempVec3A.copy(faceData.normal);
        camera.getWorldDirection(_tempVec3B);
        
        const forwardOnSurface = _tempVec3B.sub(_tempVec3C.copy(up).multiplyScalar(_tempVec3B.dot(up))).normalize();
        const rightOnSurface = _tempVec3C.crossVectors(up, forwardOnSurface).normalize();
        
        const moveDir = _tempVec3D.set(0, 0, 0).addScaledVector(forwardOnSurface, input.forward).addScaledVector(rightOnSurface, -input.right);

        if (moveDir.length() > 0.01) {
            moveDir.normalize();
            const du = moveDir.dot(faceData.uAxis);
            const dv = moveDir.dot(faceData.vAxis);
            entity.u += du * PLAYER_SPEED * deltaTime;
            entity.v += dv * PLAYER_SPEED * deltaTime;
            entity.facingAngle = Math.atan2(du, dv);
            handleUnitEdgeTransition(entity);
        }
    }

    function getHopHeight() {
        if (!navigation.isHopping) return 0;
        const t = navigation.hopProgress;
        return HOP_HEIGHT * 4 * t * (1 - t);
    }

    function isAtEdge(entity, edgeDir) {
        const threshold = 0.1;
        switch (edgeDir) {
            case '+u': return entity.u >= MAX_TILE_COORD - threshold;
            case '-u': return entity.u <= MIN_TILE_COORD + threshold;
            case '+v': return entity.v >= MAX_TILE_COORD - threshold;
            case '-v': return entity.v <= MIN_TILE_COORD + threshold;
        }
        return false;
    }

    function startHopTowardsEdge(entity, edgeDir) {
        const currentU = Math.round(entity.u);
        const currentV = Math.round(entity.v);
        const key = getUnitKey(entity);
        
        let targetU = currentU;
        let targetV = currentV;
        
        switch (edgeDir) {
            case '+u': targetU = Math.min(currentU + 1, MAX_TILE_COORD); break;
            case '-u': targetU = Math.max(currentU - 1, MIN_TILE_COORD); break;
            case '+v': targetV = Math.min(currentV + 1, MAX_TILE_COORD); break;
            case '-v': targetV = Math.max(currentV - 1, MIN_TILE_COORD); break;
        }
        
        if (!entity.unitClass.canWalkOnCubes && hasBuildingCube(entity.face, targetU, targetV)) {
            // Try to find alternate path
            recalculateNavigation(entity, key);
            return;
        }
        
        if (isTileOccupiedBySprite(entity.face, targetU, targetV, key)) {
            // Wait for unit to move
            return;
        }
        
        startHop(entity, entity.face, currentU, currentV, entity.face, targetU, targetV);
        entity.facingAngle = Math.atan2(targetU - currentU, targetV - currentV);
    }

    function startHopAcrossEdge(entity, edgeDir) {
        let targetU = entity.u;
        let targetV = entity.v;
        switch (edgeDir) {
            case '+u': targetU = MAX_TILE_COORD + 1; break;
            case '-u': targetU = MIN_TILE_COORD - 1; break;
            case '+v': targetV = MAX_TILE_COORD + 1; break;
            case '-v': targetV = MIN_TILE_COORD - 1; break;
        }
        startHop(entity, entity.face, entity.u, entity.v, entity.face, targetU, targetV);
        navigation.isCrossingEdge = true;
        entity.facingAngle = Math.atan2(targetU - entity.u, targetV - entity.v);
    }

    function startHop(entity, fromFace, fromU, fromV, toFace, toU, toV) {
        navigation.isHopping = true;
        navigation.hopProgress = 0;
        navigation.hopStartFace = fromFace;
        navigation.hopStartU = fromU;
        navigation.hopStartV = fromV;
        navigation.hopEndFace = toFace;
        navigation.hopEndU = toU;
        navigation.hopEndV = toV;
        navigation.isCrossingEdge = false;
    }

    // Forwarder: findEdgeToFace (moved to pathfinding.js)
    function findEdgeToFace(fromFace, toFace) {
        return window.Pathfinding.findEdgeToFace(fromFace, toFace, EDGE_MAP);
    }

    // Forwarder: findFacePath (moved to pathfinding.js)
    function findFacePath(startFace, endFace) {
        return window.Pathfinding.findFacePath(startFace, endFace, EDGE_MAP);
    }
    
    // Helper to build pathfinding context
    function getPathfindingContext() {
        return {
            minCoord: MIN_TILE_COORD,
            maxCoord: MAX_TILE_COORD,
            edgeMap: EDGE_MAP,
            cubeSize: CUBE_SIZE,
            hasBuildingCube: hasBuildingCube,
            isTileOccupiedBySprite: isTileOccupiedBySprite
        };
    }

    // Forwarder: findPathAvoidingCubes (moved to pathfinding.js)
    function findPathAvoidingCubes(startFace, startU, startV, endFace, endU, endV, excludeKey = null, allowCubes = false) {
        return window.Pathfinding.findPathAvoidingCubes(startFace, startU, startV, endFace, endU, endV, excludeKey, allowCubes, getPathfindingContext());
    }
    
    // Forwarder: findOptimalCrossFacePath (moved to pathfinding.js)
    function findOptimalCrossFacePath(startFace, startU, startV, endFace, endU, endV, excludeKey = null, allowCubes = false) {
        return window.Pathfinding.findOptimalCrossFacePath(startFace, startU, startV, endFace, endU, endV, excludeKey, allowCubes, getPathfindingContext());
    }
    
    // Forwarder: findBestEdgeTile (moved to pathfinding.js)
    function findBestEdgeTile(face, fromU, fromV, edgeDir, targetFace, excludeKey = null, allowCubes = false) {
        return window.Pathfinding.findBestEdgeTile(face, fromU, fromV, edgeDir, targetFace, excludeKey, allowCubes, getPathfindingContext());
    }

    // Forwarder: simulateEdgeCrossing (moved to pathfinding.js)
    function simulateEdgeCrossing(fromFace, edgeU, edgeV, edgeDir, allowCubes = false) {
        return window.Pathfinding.simulateEdgeCrossing(fromFace, edgeU, edgeV, edgeDir, allowCubes, getPathfindingContext());
    }

    // Forwarder: findGridPath (moved to pathfinding.js)
    function findGridPath(face, startU, startV, endU, endV, excludeKey = null, avoidUnits = true, allowCubes = false) {
        return window.Pathfinding.findGridPath(face, startU, startV, endU, endV, excludeKey, avoidUnits, allowCubes, getPathfindingContext());
    }

    function isTileOccupiedBySprite(face, u, v, excludeKeys = null) {
        const tileU = Math.round(u);
        const tileV = Math.round(v);
        
        // Support excludeKeys as a single key (string), Set, or Array
        const isExcluded = (key) => {
            if (!excludeKeys) return false;
            if (typeof excludeKeys === 'string') return excludeKeys === key;
            if (excludeKeys instanceof Set) return excludeKeys.has(key);
            if (Array.isArray(excludeKeys)) return excludeKeys.includes(key);
            return false;
        };
        
        for (const { entity, key } of allUnits) {
            if (isExcluded(key)) continue;
            // Also check entity.navExcludeKeys for remote replay collision exclusion
            if (entity.navExcludeKeys && entity.navExcludeKeys.has(key)) continue;
            
            const isControlled = isControlledByLocalPlayer(key, entity);
            const nav = isControlled ? navigation : entity;
            let entityFace, entityU, entityV;
            if (nav.isHopping) {
                entityFace = nav.hopEndFace;
                entityU = Math.round(nav.hopEndU);
                entityV = Math.round(nav.hopEndV);
            } else {
                entityFace = entity.face;
                entityU = Math.round(entity.u);
                entityV = Math.round(entity.v);
            }
            if (face === entityFace && tileU === entityU && tileV === entityV) return true;
        }
        return false;
    }

    // Convert world position on a face back to tile coordinates
    // Wrapper around Grid.worldToTileCoords that passes current grid context
    function worldToTileCoords(worldU, worldV) {
        const gridContext = {
            minCoord: MIN_TILE_COORD,
            maxCoord: MAX_TILE_COORD
        };
        return window.Grid.worldToTileCoords(worldU, worldV, gridContext);
    }

    function handleTileClick(event) {
        if (cubeRotation.isDragging) return;
        
        // Block all game input while splash screen is visible
        if (!splashFadeTriggered) return;
        
        const rect = renderer.domElement.getBoundingClientRect();
        const mouse = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(mouse, camera);
        
        const controlledEntity = getControlledEntity();
        if (!controlledEntity) return;
        
        const controlledFace = controlledEntity.face;
        const controlledKey = controlledCharacter;
        
        const unitMeshList = allUnits.map(({ entity, key }) => ({ mesh: unitMeshes[key], entity, key }));

        function handleTappedUnit(unitData) {
            const { entity, key } = unitData;

            // Allow clicking on LOCAL team units to switch control OR heal (if healer)
            if (isLocalTeam(entity) && controlledCharacter !== key) {
                // Check if controlled unit is a healer - show context menu
                if (controlledEntity.unitClass.canHealAllies && controlledFace === entity.face) {
                    // In multiplayer, only allow when it's our turn
                    if (multiplayerEnabled && !canLocalActNow()) {
                        return true;
                    }

                    // Show context menu with Select Unit and Heal Unit options
                    showHealerContextMenu(event, controlledEntity, controlledKey, entity, key);
                    return true;
                }

                // In multiplayer, only allow switching when it's our turn
                if (multiplayerEnabled && !canLocalActNow()) {
                    // Can still click to center camera, but don't switch control
                    return true;
                }
                cancelCurrentNavigation();
                controlledCharacter = key;
                initializeCameraForCharacter();
                createSwitchEffect();
                updateSwitchButtonState();
                updateUnitFooterSelection();
                // Show movement range for newly selected unit
                showMoveRangeForControlled();
                return true;
            }

            // Clicking on ENEMY units (for attacks)
            if (!isLocalTeam(entity) && controlledFace === entity.face) {
                if (turnBasedMode && !canPlayerAct()) return true;

                const fromU = Math.round(controlledEntity.u);
                const fromV = Math.round(controlledEntity.v);
                const toU = Math.round(entity.u);
                const toV = Math.round(entity.v);

                if (controlledEntity.unitClass.canMeleeAttack) {
                    const du = Math.abs(fromU - toU);
                    const dv = Math.abs(fromV - toV);
                    if (du + dv <= 1.5) {
                        controlledEntity.isAttacking = true;
                        controlledEntity.attackProgress = 0;
                        controlledEntity.facingAngle = Math.atan2(toU - fromU, toV - fromV);
                        createMeleeAttackEffect(controlledFace, fromU, fromV, toU, toV, true);
                        const special = consumeSpecialAttack(controlledEntity);
                        const damage = computeSpecialDamage(controlledEntity.attackPower, special);
                        dealDamage(entity, damage);
                        if (special) {
                            const faceData = FACES[controlledFace];
                            const targetPos = getWorldPosition(controlledFace, toU, toV);
                            targetPos.add(faceData.normal.clone().multiplyScalar(0.5));
                            if (special === 'fire') {
                                createFireImpactEffect(targetPos, faceData.normal);
                            } else if (special === 'bomb') {
                                createBombImpactEffect(targetPos, faceData.normal);
                                if (entity.currentHP > 0) {
                                    pushTargetByBomb(controlledFace, fromU, fromV, entity);
                                }
                            }
                        }
                        if (turnBasedMode) markActionTaken();
                    }
                    return true;
                }

                if (controlledEntity.unitClass.canShootProjectiles) {
                    const special = consumeSpecialAttack(controlledEntity);
                    createProjectile(controlledFace, fromU, fromV, entity.face, toU, toV, false, false, controlledEntity.unitClass, special);
                    return true;
                }
            }

            // Clicking on FRIENDLY units (for healer healing) - this handles clicking on SELF
            // Note: clicking on OTHER friendly units is handled above via context menu
            if (isLocalTeam(entity) && controlledFace === entity.face && controlledEntity.unitClass.canHealAllies) {
                if (turnBasedMode && !canPlayerAct()) return true;

                const fromU = Math.round(controlledEntity.u);
                const fromV = Math.round(controlledEntity.v);
                const toU = Math.round(entity.u);
                const toV = Math.round(entity.v);

                // Don't heal self (clicking on self does nothing)
                if (fromU === toU && fromV === toV) return true;
            }

            return false;
        }

        function findUnitTapFallback() {
            const tapThresholdPx = 52;
            let best = null;

            for (const unitData of unitMeshList) {
                const { mesh, entity, key } = unitData;
                if (!mesh || !entity) continue;
                if (key === controlledKey) continue;
                if (entity.face !== controlledFace) continue;

                const worldPos = new THREE.Vector3();
                mesh.getWorldPosition(worldPos);
                const screenPos = worldPos.clone().project(camera);
                const screenX = ((screenPos.x + 1) * 0.5) * rect.width + rect.left;
                const screenY = ((-screenPos.y + 1) * 0.5) * rect.height + rect.top;
                const dx = screenX - event.clientX;
                const dy = screenY - event.clientY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > tapThresholdPx) continue;

                if (!best || dist < best.dist) {
                    best = { unitData, dist };
                }
            }

            return best ? best.unitData : null;
        }

        for (const { mesh, entity, key } of unitMeshList) {
            if (!mesh) continue;
            const intersects = raycaster.intersectObject(mesh, true);
            if (intersects.length > 0) {
                if (handleTappedUnit({ mesh, entity, key })) return;
            }
        }

        const fallbackUnit = findUnitTapFallback();
        if (fallbackUnit && handleTappedUnit(fallbackUnit)) {
            return;
        }
        
        // Check for clicks on move range overlays first (for rogue cube-top navigation)
        if (moveRangeOverlays.length > 0) {
            const overlayIntersects = raycaster.intersectObjects(moveRangeOverlays, false);
            if (overlayIntersects.length > 0) {
                const overlayHit = overlayIntersects[0];
                if (overlayHit.object.userData && overlayHit.object.userData.type === 'moveRange') {
                    const overlayData = overlayHit.object.userData;
                    
                    // Check if this is a wizard and tile is valid for both movement AND cube creation
                    // If so, show context menu instead of directly navigating
                    if (controlledEntity.unitClass.canCreateCubes && 
                        controlledEntity.face === overlayData.face &&
                        canWizardCreateCubeAt(controlledEntity, overlayData.face, overlayData.u, overlayData.v)) {
                        // Show wizard context menu instead of directly navigating
                        showWizardTileContextMenu(event, overlayData.face, overlayData.u, overlayData.v, controlledEntity, controlledKey);
                        return;
                    }
                    
                    // Navigate directly to this tile (for non-wizard units or tiles where wizard can't create cubes)
                    startNavigationForControlled(overlayData.face, overlayData.u, overlayData.v);
                    return;
                }
            }
        }
        
        const allRaycastObjects = [...faceMeshes, ...buildingCubes.map(c => c.mesh), ...wizardCubes.map(c => c.mesh)];
        // Use recursive=true to detect clicks on child objects (edges)
        const allIntersects = raycaster.intersectObjects(allRaycastObjects, true);
        
        let faceHit = null;
        let buildingCubeHit = null;
        
        // Helper to find building cube userData by traversing up parent chain
        function findBuildingCubeUserData(obj) {
            let current = obj;
            while (current) {
                if (current.userData && current.userData.isBuildingCube) {
                    return current.userData;
                }
                current = current.parent;
            }
            return null;
        }
        
        for (const hit of allIntersects) {
            if (hit.object.userData.faceName && !faceHit) faceHit = hit;
            // Check if hit object or its parent has isBuildingCube userData
            const cubeUserData = findBuildingCubeUserData(hit.object);
            if (cubeUserData && !buildingCubeHit) {
                buildingCubeHit = hit;
                buildingCubeHit.cubeUserData = cubeUserData; // Store cube's tile data
            }
        }
        
        // ============ TILE PICKING WITH CUBE SUPPORT ============
        // Priority rules:
        // 1. If we have a faceHit, use it as the source of truth (prevents cube-vampire bug)
        // 2. If we ONLY have a buildingCubeHit (no faceHit), derive tile from cube's userData
        // 3. When both exist and cube is at the same tile, treat as "click on cube at tile"
        
        let faceName = null;
        let clampedU = null;
        let clampedV = null;
        let clickedOnCubeDirectly = false; // True if cube was the primary click target (no face behind it)
        
        if (faceHit) {
            // Primary case: use face hit as source of truth
            faceName = faceHit.object.userData.faceName;
            const faceData = FACES[faceName];
            const localPoint = faceHit.point.clone();
            cubeGroup.worldToLocal(localPoint);
            
            // Convert click point from world space to tile coordinates
            const worldU = localPoint.dot(faceData.uAxis);
            const worldV = localPoint.dot(faceData.vAxis);
            const tileCoords = worldToTileCoords(worldU, worldV);
            clampedU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(tileCoords.u)));
            clampedV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(tileCoords.v)));
            
            // Check if buildingCubeHit corresponds to this same tile (cube-top click confirmation)
            if (buildingCubeHit && buildingCubeHit.cubeUserData) {
                const cubeData = buildingCubeHit.cubeUserData;
                if (cubeData.face === faceName && cubeData.u === clampedU && cubeData.v === clampedV) {
                    clickedOnCubeDirectly = true;
                }
            }
        } else if (buildingCubeHit && buildingCubeHit.cubeUserData) {
            // Fallback: no face hit, but we hit a cube (e.g., angled view where cube top is visible but face isn't)
            // Use the cube's stored tile coordinates
            const cubeData = buildingCubeHit.cubeUserData;
            faceName = cubeData.face;
            clampedU = cubeData.u;
            clampedV = cubeData.v;
            clickedOnCubeDirectly = true;
        }
        
        // If we determined a valid tile, proceed with click handling
        if (faceName !== null && clampedU !== null && clampedV !== null) {
            // Check if there's a building cube on the clicked tile - resolve cube-related actions logically
            const cubeOnTile = hasBuildingCube(faceName, clampedU, clampedV);
            
            // DEBUG: Blink the tile (pink for base tile, elevated if cube-top click)
            // Show elevated blink if we clicked directly on a cube AND there's a cube at this tile
            const showCubeTopBlink = clickedOnCubeDirectly && cubeOnTile;
            createDebugBlinkEffect(faceName, clampedU, clampedV, showCubeTopBlink);
            
            // Debug log for picked tile (can be removed in production)
            if (debugVisible) {
                console.log(`Picked: ${faceName},${clampedU},${clampedV} (${cubeOnTile ? (showCubeTopBlink ? 'cube-top' : 'cube-base') : 'base'})`);
            }
            
            if (cubeOnTile) {
                // Find the actual cube object for push operations
                const hitCube = buildingCubes.find(c => c.face === faceName && c.u === clampedU && c.v === clampedV) || 
                               wizardCubes.find(c => c.face === faceName && c.u === clampedU && c.v === clampedV);
                
                // Rogues can walk directly onto cube tops
                if (controlledEntity.unitClass.canWalkOnCubes) {
                    startNavigationForControlled(faceName, clampedU, clampedV);
                    return;
                }
                
                // Tanks can push cubes if adjacent
                if (controlledEntity.unitClass.canPushCubes && faceName === controlledEntity.face && hitCube) {
                    const entityU = Math.round(controlledEntity.u);
                    const entityV = Math.round(controlledEntity.v);
                    const du = Math.abs(clampedU - entityU);
                    const dv = Math.abs(clampedV - entityV);
                    
                    if ((du === 1 && dv === 0) || (du === 0 && dv === 1)) {
                        const pushDirU = clampedU - entityU;
                        const pushDirV = clampedV - entityV;
                        const destU = clampedU + pushDirU;
                        const destV = clampedV + pushDirV;
                        
                        if (destU >= MIN_TILE_COORD && destU <= MAX_TILE_COORD && destV >= MIN_TILE_COORD && destV <= MAX_TILE_COORD &&
                            !hasBuildingCube(faceName, destU, destV) &&
                            !isTileOccupiedBySprite(faceName, destU, destV, null)) {
                            pushCubeWithEffect(hitCube, destU, destV);
                            return;
                        }
                    }
                }
                
                // For other units clicking on a cube, don't navigate (tile is blocked)
                return;
            }
            
            for (const { entity } of allUnits) {
                if (isOnRedTeam(entity) && faceName === entity.face &&
                    clampedU === Math.round(entity.u) && clampedV === Math.round(entity.v) &&
                    controlledFace === entity.face) {
                    if (turnBasedMode && !canPlayerAct()) return;
                    
                    const fromU = Math.round(controlledEntity.u);
                    const fromV = Math.round(controlledEntity.v);
                    
                    if (controlledEntity.unitClass.canMeleeAttack) {
                        const du = Math.abs(fromU - clampedU);
                        const dv = Math.abs(fromV - clampedV);
                        if (du + dv <= 1.5) {
                            controlledEntity.isAttacking = true;
                            controlledEntity.attackProgress = 0;
                            controlledEntity.facingAngle = Math.atan2(clampedU - fromU, clampedV - fromV);
                            createMeleeAttackEffect(faceName, fromU, fromV, clampedU, clampedV, true);
                            // Get special attack type BEFORE dealing damage to calculate bonus
                            const special = consumeSpecialAttack(controlledEntity);
                            // Apply special damage bonus (fire: +20%, bomb: +30%)
                            const damage = computeSpecialDamage(controlledEntity.attackPower, special);
                            dealDamage(entity, damage);
                            // Apply special attack visual for melee
                            if (special) {
                                const faceData = FACES[faceName];
                                const targetPos = getWorldPosition(faceName, clampedU, clampedV);
                                targetPos.add(faceData.normal.clone().multiplyScalar(0.5));
                                if (special === 'fire') {
                                    createFireImpactEffect(targetPos, faceData.normal);
                                } else if (special === 'bomb') {
                                    createBombImpactEffect(targetPos, faceData.normal);
                                    // Bomb pushback - push target 2 tiles away with thrown animation
                                    if (entity.currentHP > 0) {
                                        pushTargetByBomb(faceName, fromU, fromV, entity);
                                    }
                                }
                            }
                            if (turnBasedMode) markActionTaken();
                        }
                        return;
                    }
                    
                    if (controlledEntity.unitClass.canShootProjectiles) {
                        const special = consumeSpecialAttack(controlledEntity);
                        createProjectile(controlledFace, fromU, fromV, entity.face, clampedU, clampedV, false, false, controlledEntity.unitClass, special);
                        return;
                    }
                }
            }
            
            // Check if this is a wizard and tile is valid for both movement AND cube creation
            // If so, show context menu to let player choose
            if (controlledEntity.unitClass.canCreateCubes && 
                controlledEntity.face === faceName &&
                isTileReachableForMovement(faceName, clampedU, clampedV) &&
                canWizardCreateCubeAt(controlledEntity, faceName, clampedU, clampedV)) {
                // Show wizard context menu instead of directly navigating
                showWizardTileContextMenu(event, faceName, clampedU, clampedV, controlledEntity, controlledCharacter);
                return;
            }
            
            startNavigationForControlled(faceName, clampedU, clampedV);
        }
    }
    
    // Show movement range for currently controlled unit
    function showMoveRangeForControlled() {
        const controlledEntity = getControlledEntity();
        if (!controlledEntity) return;
        
        // Only show when it's the local player's turn
        if (turnBasedMode && !canLocalActNow()) return;
        
        const { reachable, cameFrom } = computeReachableTiles(controlledEntity);
        showMoveRangeOverlays(reachable, cameFrom);
    }

    function beginControlledNavigationFromPath(path, reachable, cameFrom) {
        if (!Array.isArray(path) || path.length === 0) return false;

        navigation.isNavigating = true;
        navigation.isHopping = false;
        navigation.hopProgress = 0;
        navigation.path = path;
        navigation.currentPathIndex = 0;
        const finalDest = path[path.length - 1];
        updateDestinationMarker(finalDest.face, finalDest.u, finalDest.v);

        currentReachableSet = reachable;
        reachableCameFrom = cameFrom;
        return true;
    }

    function startNavigationForControlled(targetFace, targetU, targetV, options = {}) {
        // If in multi-select mode with multiple units, navigate each selected unit
        if (multiSelectMode && selectedUnits.size > 1) {
            startMultiUnitNavigation(targetFace, targetU, targetV);
            return;
        }
        
        const entity = getControlledEntity();
        if (!entity) return;
        
        const key = controlledCharacter;
        
        targetU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetU)));
        targetV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetV)));
        
        if (!entity.unitClass.canWalkOnCubes && hasBuildingCube(targetFace, targetU, targetV)) return;
        if (turnBasedMode && isPlayerTurn && !canControlledCharacterMove()) return;
        if (isTileOccupiedBySprite(targetFace, targetU, targetV, key)) return;
        
        const startU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
        const startV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
        entity.u = startU;
        entity.v = startV;

        const startKey = tileKey(entity.face, startU, startV);
        const endKey = tileKey(targetFace, targetU, targetV);

        let reachable = null;
        let cameFrom = null;
        let path = null;

        // For taps coming from an already-rendered move overlay, trust the cached BFS first.
        if (options.useCachedReachability && currentReachableSet && reachableCameFrom) {
            if (currentReachableSet.has(endKey)) {
                reachable = currentReachableSet;
                cameFrom = reachableCameFrom;
                path = reconstructPathFromCameFrom(cameFrom, startKey, endKey);
            }
        }

        // Fallback to a fresh BFS recompute when no cached path exists.
        if (!path || path.length === 0) {
            ({ reachable, cameFrom } = computeReachableTiles(entity));

            // If target is not reachable, do nothing
            if (!reachable.has(endKey)) return;

            // Build path ONLY from BFS (no A* fallback for player moves)
            path = reconstructPathFromCameFrom(cameFrom, startKey, endKey);
        }
        
        if (turnBasedMode && isPlayerTurn) {
            const remaining = getRemainingSteps();
            if (remaining > 0 && path.length > remaining) path.splice(remaining);
        }
        if (path.length > 0) {
            beginControlledNavigationFromPath(path, reachable, cameFrom);
        }
    }
    
    // Clear multi-destination pink markers
    function clearMultiDestinationMarkers() {
        const ctx = getUIContext();
        window.UIModule.clearMultiDestinationMarkers(ctx);
    }
    
    // Create a pink destination marker for multi-unit navigation
    function createMultiDestinationMarker(face, u, v) {
        const ctx = getUIContext();
        return window.UIModule.createMultiDestinationMarker(face, u, v, ctx);
    }
    
    // Check if a tile is valid for multi-unit destination (no cubes, items, or units)
    function isTileValidForDestination(face, u, v, excludeKeys = [], allowCubes = false) {
        u = Math.round(u);
        v = Math.round(v);
        
        // Check bounds
        if (u < MIN_TILE_COORD || u > MAX_TILE_COORD || v < MIN_TILE_COORD || v > MAX_TILE_COORD) {
            return false;
        }
        
        // Check for building cubes (unless allowCubes)
        if (!allowCubes && hasBuildingCube(face, u, v)) {
            return false;
        }
        
        // Check for items
        if (items.some(i => i.active && i.face === face && Math.round(i.u) === u && Math.round(i.v) === v)) {
            return false;
        }
        
        // Check for units (excluding specified keys)
        for (const { entity, key } of allUnits) {
            if (excludeKeys.includes(key)) continue;
            
            const entityFace = entity.face;
            const entityU = Math.round(entity.u);
            const entityV = Math.round(entity.v);
            
            if (face === entityFace && u === entityU && v === entityV) {
                return false;
            }
        }
        
        return true;
    }
    
    // Find n-1 random valid tiles near a target tile for multi-unit navigation
    function findNearbyDestinations(targetFace, targetU, targetV, count, excludeKeys = [], allowCubes = false) {
        const destinations = [];
        const usedTiles = new Set();
        usedTiles.add(`${targetFace}|${targetU}|${targetV}`);
        
        // Search in expanding rings around the target
        const maxRadius = 4;
        const candidates = [];
        
        for (let radius = 1; radius <= maxRadius; radius++) {
            // Collect all tiles at this radius (Manhattan distance)
            for (let du = -radius; du <= radius; du++) {
                for (let dv = -radius; dv <= radius; dv++) {
                    if (Math.abs(du) + Math.abs(dv) !== radius) continue; // Only exact distance
                    
                    const testU = targetU + du;
                    const testV = targetV + dv;
                    
                    const tileKeyStr = `${targetFace}|${testU}|${testV}`;
                    if (usedTiles.has(tileKeyStr)) continue;
                    
                    if (isTileValidForDestination(targetFace, testU, testV, excludeKeys, allowCubes)) {
                        candidates.push({ face: targetFace, u: testU, v: testV, dist: radius });
                    }
                }
            }
        }
        
        // Shuffle candidates and pick up to 'count' destinations
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }
        
        // Sort by distance (closer first) then pick randomly from close ones
        candidates.sort((a, b) => a.dist - b.dist);
        
        for (const candidate of candidates) {
            if (destinations.length >= count) break;
            
            const tileKeyStr = `${candidate.face}|${candidate.u}|${candidate.v}`;
            if (usedTiles.has(tileKeyStr)) continue;
            
            usedTiles.add(tileKeyStr);
            destinations.push(candidate);
        }
        
        return destinations;
    }
    
    // =========================================================================
    // Multi-select glossary:
    // - "target tile": the clicked intended tile coords (where user clicked)
    // - "assigned destination": per-unit randomized/offset tile (spread units around target)
    // - "reachable/cameFrom": BFS output used for per-unit path build
    // - "navigationPath": per-unit final path used by updateUnit() (System B)
    //
    // IMPORTANT: Multi-select MUST write to per-entity navigation fields:
    //   entity.isNavigating, entity.navigationPath, entity.navigationPathIndex
    // Do NOT use global `navigation` for non-controlled units.
    //
    // NEW: Multi-select now uses the brute-force dispatcher (multiOrders).
    // Instead of trying to start navigation immediately, we set persistent orders
    // and let pumpMultiOrders() re-issue navigation attempts every frame until success.
    // =========================================================================
    function startMultiUnitNavigation(targetFace, targetU, targetV) {
        // Clear any existing pink destination markers
        clearMultiDestinationMarkers();
        
        // Get all selected units that can move
        const unitsToMove = Array.from(selectedUnits)
            .map(unitKey => {
                const unitData = allUnits.find(u => u.key === unitKey);
                if (!unitData) return null;
                if (!isOnBlueTeam(unitData.entity)) return null;
                return { key: unitKey, entity: unitData.entity };
            })
            .filter(u => u !== null);
        
        if (unitsToMove.length === 0) return;
        
        targetU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetU)));
        targetV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetV)));
        
        // Check if any unit can walk on cubes (for finding nearby tiles)
        const anyCanWalkOnCubes = unitsToMove.some(u => u.entity.unitClass.canWalkOnCubes);
        
        // The first unit (leftmost in selection order) gets the primary destination
        // Other units get nearby random tiles
        const numUnits = unitsToMove.length;
        const excludeKeys = unitsToMove.map(u => u.key);
        
        // Find n-1 nearby destinations for other units
        const nearbyDestinations = findNearbyDestinations(
            targetFace, targetU, targetV, 
            numUnits - 1, 
            excludeKeys, 
            anyCanWalkOnCubes
        );
        
        // Build assignment: first unit gets primary target, others get nearby tiles
        const assignments = [];
        assignments.push({ 
            key: unitsToMove[0].key, 
            entity: unitsToMove[0].entity, 
            dest: { face: targetFace, u: targetU, v: targetV } 
        });
        
        for (let i = 1; i < unitsToMove.length; i++) {
            const nearbyDest = nearbyDestinations[i - 1];
            if (nearbyDest) {
                assignments.push({
                    key: unitsToMove[i].key,
                    entity: unitsToMove[i].entity,
                    dest: nearbyDest
                });
            }
        }
        
        // Create pink markers for the secondary destinations
        for (let i = 1; i < assignments.length; i++) {
            const dest = assignments[i].dest;
            createMultiDestinationMarker(dest.face, dest.u, dest.v);
        }
        
        // STEP 1: Set persistent orders for each unit (brute-force dispatcher)
        // Instead of immediately trying to start navigation, we set orders
        // and let pumpMultiOrders() handle the actual movement initiation.
        const now = Date.now();
        for (const assignment of assignments) {
            const { key: unitKey, entity, dest } = assignment;
            
            const allowCubes = entity.unitClass.canWalkOnCubes;
            
            // Set the order in multiOrders map
            const order = {
                face: dest.face,
                u: dest.u,
                v: dest.v,
                allowCubes: allowCubes,
                preferCubeTop: false, // Can be enhanced later
                issuedAt: now,
                lastAttemptAt: 0 // For throttling (per-unit cooldown)
            };
            
            multiOrders.set(unitKey, order);
            if (window.DEBUG_MULTI) console.log(`[multiOrders] set ${unitKey} -> (${dest.face},${dest.u},${dest.v})`);
        }
        
        // Defer first pump to next frame to avoid blocking the click handler
        requestAnimationFrame(() => pumpMultiOrders());
        
        // Clear the pink markers after a delay (or when units finish moving)
        setTimeout(() => {
            clearMultiDestinationMarkers();
        }, 3000);
    }
    
    // Forwarder: computeReachableTilesForUnit (moved to pathfinding.js)
    function computeReachableTilesForUnit(entity, unitKey, excludeKeys = null, options = {}) {
        const ctx = {
            minCoord: MIN_TILE_COORD,
            maxCoord: MAX_TILE_COORD,
            edgeMap: EDGE_MAP,
            turnBasedMode: turnBasedMode,
            isPlayerTurn: isPlayerTurn,
            getMovementLimitForClass: getMovementLimitForClass,
            getMovementLimit: (key) => MOVEMENT_LIMITS[key],
            getStepsTaken: (key) => stepsTakenThisTurn[key] || 0,
            hasBuildingCube: hasBuildingCube,
            isTileOccupiedBySprite: isTileOccupiedBySprite
        };
        return window.Pathfinding.computeReachableTilesForUnit(entity, unitKey, excludeKeys, options, ctx);
    }
    
    // =========================================================================
    // STEP 2: Unified helper to start navigation for ANY unit.
    // Works for both controlled (System A) and non-controlled (System B) units.
    // Returns true if navigation was actually started, false otherwise.
    // =========================================================================
    function startNavigationForUnit(unitKey, targetFace, targetU, targetV, options = {}) {
        const unitData = allUnits.find(u => u.key === unitKey);
        if (!unitData) {
            console.log(`[multiOrders] startNavigationForUnit(${unitKey}) -> unit not found`);
            return false;
        }
        
        const entity = unitData.entity;
        const isBlue = isOnBlueTeam(entity);
        const isControlled = unitKey === controlledCharacter && isBlue;
        
        // Clamp/round target position
        targetU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetU)));
        targetV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(targetV)));
        
        const allowCubes = options.allowCubes !== undefined ? options.allowCubes : entity.unitClass.canWalkOnCubes;
        const ignoreTurnLimits = options.ignoreTurnLimits || false;
        
        // excludeKeys: for multi-select BFS planning, treat other selected units as passable
        const excludeKeys = options.excludeKeys || null;
        
        // Check if destination has a cube and unit can't walk on cubes
        if (!allowCubes && hasBuildingCube(targetFace, targetU, targetV)) {
            return false;
        }
        
        // Check turn-based movement limits (skip if ignoreTurnLimits is true, e.g. for replay)
        if (!ignoreTurnLimits && turnBasedMode && isPlayerTurn && isBlue) {
            const limit = MOVEMENT_LIMITS[unitKey];
            const steps = stepsTakenThisTurn[unitKey] || 0;
            if (limit !== undefined && steps >= limit) {
                return false;
            }
        }
        
        // Check if destination is occupied (by someone else)
        // For multi-select, we exclude all selected units from the occupancy check (they're moving too)
        const destExcludeKeys = excludeKeys ? excludeKeys : unitKey;
        if (isTileOccupiedBySprite(targetFace, targetU, targetV, destExcludeKeys)) {
            return false;
        }
        
        // Clamp/round start position
        const startU = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.u)));
        const startV = Math.max(MIN_TILE_COORD, Math.min(MAX_TILE_COORD, Math.round(entity.v)));
        entity.u = startU;
        entity.v = startV;
        
        // Compute BFS using unit-scoped BFS, passing excludeKeys for multi-select planning
        const { reachable, cameFrom } = computeReachableTilesForUnit(entity, unitKey, excludeKeys, { ignoreTurnLimits });
        
        const startKey = tileKey(entity.face, startU, startV);
        const endKey = tileKey(targetFace, targetU, targetV);
        
        // If target is not reachable, return false
        if (!reachable.has(endKey)) {
            return false;
        }
        
        // Reconstruct path from BFS
        let path = reconstructPathFromCameFrom(cameFrom, startKey, endKey);
        
        // Truncate path based on turn-based movement limit (skip if ignoreTurnLimits)
        if (!ignoreTurnLimits && turnBasedMode && isPlayerTurn && isBlue) {
            const limit = MOVEMENT_LIMITS[unitKey];
            const steps = stepsTakenThisTurn[unitKey] || 0;
            const remaining = Math.max(0, (limit || 7) - steps);
            if (remaining > 0 && path.length > remaining) {
                path = path.slice(0, remaining);
            }
        }
        
        if (path.length === 0) {
            return false;
        }
        
        // Apply navigation state
        if (isControlled) {
            // System A: use global navigation object
            navigation.isNavigating = true;
            navigation.isHopping = false;
            navigation.hopProgress = 0;
            navigation.path = path;
            navigation.currentPathIndex = 0;
            const finalDest = path[path.length - 1];
            updateDestinationMarker(finalDest.face, finalDest.u, finalDest.v);
            currentReachableSet = reachable;
            reachableCameFrom = cameFrom;
        } else {
            // System B: use per-entity navigation fields
            // Prepend start node so path[0] = current position, path[1..] = steps
            // This matches what updateUnit() expects: navigationPathIndex starts at 1
            const startNode = { 
                face: entity.face, 
                u: startU, 
                v: startV, 
                cubeTop: !!entity.isOnCubeTop 
            };
            const fullPath = [startNode, ...path];
            
            entity.isNavigating = true;
            entity.isHopping = false;
            entity.hopProgress = 0;
            entity.navigationPath = fullPath;
            entity.navigationPathIndex = 1; // Start at first real step (skip start node at index 0)
            const finalDest = fullPath[fullPath.length - 1];
            entity.targetFace = finalDest.face;
            entity.targetU = finalDest.u;
            entity.targetV = finalDest.v;
        }
        
        return true;
    }
    
    // =========================================================================
    // STEP 3: Brute-force dispatcher that re-issues orders until movement starts.
    // Called once per frame from animate().
    // For each unit with an order: if not hopping and not navigating, re-issue startNavigationForUnit.
    // THROTTLED: Per-unit cooldown (200ms) and per-frame cap (MAX_STARTS_PER_FRAME).
    // ORDER FUSE: If failCount >= MAX_ORDER_FAILS, order is cleared to prevent infinite loops.
    // =========================================================================
    const MULTI_ORDER_COOLDOWN_MS = 200; // Per-unit cooldown between attempts
    const MAX_STARTS_PER_FRAME = 2; // Max BFS/navigation starts per frame
    const MAX_ORDER_FAILS = 8; // Fuse: max consecutive failed attempts before giving up
    
    function pumpMultiOrders() {
        const now = Date.now();
        let startsThisFrame = 0;
        
        for (const [unitKey, order] of multiOrders.entries()) {
            // Stop if we've hit the per-frame cap
            if (startsThisFrame >= MAX_STARTS_PER_FRAME) {
                break;
            }
            
            const unitData = allUnits.find(u => u.key === unitKey);
            if (!unitData) {
                // Unit no longer exists, remove order
                multiOrders.delete(unitKey);
                continue;
            }
            
            const entity = unitData.entity;
            const isBlue = isOnBlueTeam(entity);
            const isControlled = unitKey === controlledCharacter && isBlue;
            
            // Use authoritative grid coords for destination check (fixes phantom edge tile bug)
            const currentFace = entity.gridFace !== undefined ? entity.gridFace : entity.face;
            const currentU = entity.gridU !== undefined ? entity.gridU : Math.round(entity.u);
            const currentV = entity.gridV !== undefined ? entity.gridV : Math.round(entity.v);
            
            // Check if unit is already at destination using grid coords
            const atDestFace = currentFace === order.face;
            const atDestU = currentU === order.u;
            const atDestV = currentV === order.v;
            
            if (atDestFace && atDestU && atDestV) {
                // Unit has arrived, clear the order
                if (window.DEBUG_MULTI) console.log(`[multiOrders] ${unitKey} arrived at (${order.face},${order.u},${order.v}) -> clearing order`);
                multiOrders.delete(unitKey);
                continue;
            }
            
            // Determine if unit is actively moving
            let isHopping, isNavigating;
            if (isControlled) {
                isHopping = navigation.isHopping;
                isNavigating = navigation.isNavigating;
            } else {
                isHopping = entity.isHopping;
                isNavigating = entity.isNavigating;
            }
            
            // If already hopping, do nothing (let it finish) - reset fail count on successful hop
            if (isHopping) {
                order.failCount = 0;
                continue;
            }
            
            // If already navigating, check for stuck condition (Step 4)
            if (isNavigating) {
                // Simple stuck detection: if no attempt in 500ms, force re-plan
                if (order.lastAttemptAt && (now - order.lastAttemptAt) > 500) {
                    // Unit is stuck, try to re-issue navigation
                    if (window.DEBUG_MULTI) console.log(`[multiOrders] ${unitKey} stuck (no hop in 500ms) -> re-issuing`);
                } else {
                    // Still navigating normally, skip
                    continue;
                }
            }
            
            // Per-unit cooldown: skip if last attempt was too recent
            if (order.lastAttemptAt && (now - order.lastAttemptAt) < MULTI_ORDER_COOLDOWN_MS) {
                continue;
            }
            
            // Re-issue navigation for this unit
            // Pass all selected unit keys as excludeKeys so BFS ignores clustered teammates
            order.lastAttemptAt = now;
            const multiExcludeKeys = new Set(multiOrders.keys());
            const result = startNavigationForUnit(unitKey, order.face, order.u, order.v, {
                allowCubes: order.allowCubes,
                preferCubeTop: order.preferCubeTop,
                excludeKeys: multiExcludeKeys
            });
            
            if (window.DEBUG_MULTI) console.log(`[multiOrders] pump ${unitKey} navigating=${isNavigating} hopping=${isHopping} -> startNavigationForUnit() returned ${result}`);
            
            // Count successful starts toward per-frame cap
            if (result) {
                startsThisFrame++;
                order.failCount = 0; // Reset fail count on success
            } else {
                // Track failed attempts (order fuse)
                order.failCount = (order.failCount || 0) + 1;
                if (order.failCount >= MAX_ORDER_FAILS) {
                    // Fuse blown - give up on this order to prevent infinite loop
                    if (window.DEBUG_MULTI) console.log(`[multiOrders] ${unitKey} fuse blown (${order.failCount} failures) -> clearing order`);
                    multiOrders.delete(unitKey);
                    // Also clear any stale navigation state (System B)
                    entity.isNavigating = false;
                    entity.navigationPath = null;
                    entity.navigationPathIndex = 0;
                    entity.isHopping = false;
                    
                    // If this unit is the controlled character for the local player, also clear System A (global navigation)
                    const isControlledLocal = isControlledByLocalPlayer(unitKey, entity);
                    if (isControlledLocal) {
                        navigation.isNavigating = false;
                        navigation.path = [];
                        navigation.currentPathIndex = 0;
                        navigation.isHopping = false;
                    }
                }
            }
        }
    }
    
    // =========================================================================
    // STEP 5: Clear an order for a specific unit (called when unit arrives).
    // Also exposed for external use if needed.
    // =========================================================================
    function clearMultiOrder(unitKey) {
        if (multiOrders.has(unitKey)) {
            console.log(`[multiOrders] clearing order for ${unitKey}`);
            multiOrders.delete(unitKey);
        }
    }
    
    function clearAllMultiOrders() {
        multiOrders.clear();
    }

    function updateDestinationMarker(face, u, v) {
        const ctx = getUIContext();
        window.UIModule.updateDestinationMarker(face, u, v, ctx);
    }

    function updateCamera(deltaTime) {
        const targetMesh = getUnitMesh(controlledCharacter);
        const targetEntity = getControlledEntity();
        if (!targetMesh || !targetEntity) return;
        
        const characterWorldPos = new THREE.Vector3();
        targetMesh.getWorldPosition(characterWorldPos);
        
        const faceData = FACES[targetEntity.face];
        const worldUp = faceData.normal.clone().applyQuaternion(cubeGroup.quaternion).normalize();
        
        // Calculate the "back" direction for 45-degree angle view
        // This ensures the flat sprite character is visible rather than appearing as a line
        const worldBack = faceData.vAxis.clone().negate().applyQuaternion(cubeGroup.quaternion).normalize();
        
        if (!cameraInitialized) {
            // Start looking straight down
            smoothCameraTarget.copy(characterWorldPos).add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE)).add(cameraPanOffset);
            smoothLookTarget.copy(characterWorldPos).add(cameraPanOffset);
            camera.position.copy(smoothCameraTarget);
            cameraInitialized = true;
            
            // Activate intro animation
            cameraIntroActive = true;
            cameraIntroStartTime = clock.getElapsedTime();
        }
        
        // Handle camera intro animation: transition from looking down to 45-degree angle
        if (cameraIntroActive) {
            const elapsed = clock.getElapsedTime() - cameraIntroStartTime;
            
            if (elapsed >= CAMERA_INTRO_DELAY) {
                // Calculate transition progress (0 to 1)
                const transitionTime = elapsed - CAMERA_INTRO_DELAY;
                const t = Math.min(transitionTime / CAMERA_INTRO_DURATION, 1);
                
                // Smooth easing function (ease-out cubic)
                const easeT = 1 - Math.pow(1 - t, 3);
                
                // Interpolate from straight up (1, 0) to 45-degree angle (0.707, 0.707)
                // At t=0: upFactor=1, backFactor=0 (looking straight down)
                // At t=1: upFactor=0.707, backFactor=0.707 (45-degree angle)
                const upFactor = 1 - easeT * (1 - 0.707);
                const backFactor = easeT * 0.707;
                
                const targetCameraPos = characterWorldPos.clone()
                    .add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE * upFactor))
                    .add(worldBack.clone().multiplyScalar(CAMERA_DISTANCE * backFactor))
                    .add(cameraPanOffset);
                const targetLookPos = characterWorldPos.clone().add(cameraPanOffset);
                
                smoothCameraTarget.lerp(targetCameraPos, 0.08);
                smoothLookTarget.lerp(targetLookPos, 0.1);
                camera.position.lerp(smoothCameraTarget, 0.08);
                camera.lookAt(smoothLookTarget);
                
                // End intro animation when complete
                if (t >= 1) {
                    cameraIntroActive = false;
                }
                return; // Skip normal camera update during intro
            }
        }
        
        // Normal camera behavior: follow character at 45-degree angle
        const isControlled = isOnBlueTeam(targetEntity);
        let characterIsMoving = false;
        if (isControlled) {
            characterIsMoving = targetEntity.isMoving || navigation.isNavigating || navigation.isHopping;
        } else {
            characterIsMoving = targetEntity.isMoving || targetEntity.isHopping;
        }
        
        if (characterIsMoving) {
            // Use 45-degree angle for normal following too
            const idealCameraPos = characterWorldPos.clone()
                .add(worldUp.clone().multiplyScalar(CAMERA_DISTANCE * 0.707))
                .add(worldBack.clone().multiplyScalar(CAMERA_DISTANCE * 0.707))
                .add(cameraPanOffset);
            const idealLookPos = characterWorldPos.clone().add(cameraPanOffset);
            smoothCameraTarget.lerp(idealCameraPos, CAMERA_SMOOTHING);
            smoothLookTarget.lerp(idealLookPos, CAMERA_LOOK_SMOOTHING);
            camera.position.lerp(smoothCameraTarget, CAMERA_SMOOTHING * 2);
            camera.lookAt(smoothLookTarget);
        }
    }

    // ============ CAMERA WATCHDOG (PLAYER MOVE) ============
    // Detects broken camera state after player movement and auto-recovers
    // using the same reframe logic as selecting a unit or clicking a tile.
    
    function schedulePlayerMoveCameraWatchdog() {
        const now = Date.now();
        
        // Debounce: don't retrigger if we just ran
        if (now - cameraWatchdog.lastPlayerMoveCompleteTime < cameraWatchdog.debounceMs) {
            return;
        }
        
        // Don't schedule if already pending
        if (cameraWatchdog.pendingCheck) {
            return;
        }
        
        cameraWatchdog.pendingCheck = true;
        
        // Small delay to let camera settle before checking
        setTimeout(() => {
            cameraWatchdog.pendingCheck = false;
            cameraWatchdog.lastPlayerMoveCompleteTime = Date.now();
            checkAndRecoverCameraState();
        }, cameraWatchdog.checkDelayMs);
    }
    
    function checkAndRecoverCameraState() {
        const entity = getControlledEntity();
        const targetMesh = getUnitMesh(controlledCharacter);
        if (!entity || !targetMesh) return;
        
        // Don't interfere if camera intro is active
        if (cameraIntroActive) return;
        
        // Don't interfere if unit is still moving
        if (navigation.isNavigating || navigation.isHopping) return;
        
        // Get current character world position
        const characterWorldPos = new THREE.Vector3();
        targetMesh.getWorldPosition(characterWorldPos);
        
        // Calculate expected camera distance (based on CAMERA_DISTANCE constant and 45-deg angle)
        // At 45 degrees: distance = CAMERA_DISTANCE * sqrt(0.707^2 + 0.707^2) = CAMERA_DISTANCE
        const expectedDistance = CAMERA_DISTANCE;
        
        // Get actual camera distance from character
        const actualDistance = camera.position.distanceTo(characterWorldPos);
        
        // Detection threshold: camera is "broken" if distance is significantly wrong
        // Allow reasonable tolerance for zoom variations (pinch zoom changes FOV, not position)
        // But position-based issues will show as wrong distance
        const minAcceptableDistance = expectedDistance * 0.6;  // Too close = over-zoom
        const maxAcceptableDistance = expectedDistance * 2.0;  // Too far = under-zoom
        
        let isBroken = false;
        let reason = '';
        
        if (actualDistance < minAcceptableDistance) {
            isBroken = true;
            reason = `too close (${actualDistance.toFixed(2)} < ${minAcceptableDistance.toFixed(2)})`;
        } else if (actualDistance > maxAcceptableDistance) {
            isBroken = true;
            reason = `too far (${actualDistance.toFixed(2)} > ${maxAcceptableDistance.toFixed(2)})`;
        }
        
        // Additional check: camera should be looking roughly at character
        // Calculate where camera is looking vs where character is
        const cameraDirection = new THREE.Vector3();
        camera.getWorldDirection(cameraDirection);
        const toCharacter = characterWorldPos.clone().sub(camera.position).normalize();
        const lookAlignment = cameraDirection.dot(toCharacter);
        
        // If camera is pointing away from character (dot < 0.5), that's broken
        if (lookAlignment < 0.3) {
            isBroken = true;
            reason = `camera not looking at character (alignment: ${lookAlignment.toFixed(2)})`;
        }
        
        if (isBroken) {
            // Log if debug is enabled
            if (debugVisible || DEBUG_NAV) {
                console.log(`Camera watchdog (player move): detected invalid framing - ${reason}, applying reframe`);
            }
            
            // Reframe immediately and restore baseline zoom in case a pinch/gesture slipped through.
            camera.fov = DEFAULT_CAMERA_FOV;
            camera.updateProjectionMatrix();
            initializeCameraForCharacter();
        }
    }
    
    function updateDebugOverlay() {
        if (!debugVisible) return;
        const entity = getControlledEntity();
        if (!entity) return;
        
        const pos = getWorldPosition(entity.face, entity.u, entity.v);
        document.getElementById('debug-face').textContent = `Face: ${entity.face}`;
        document.getElementById('debug-uv').textContent = `UV: (${entity.u.toFixed(2)}, ${entity.v.toFixed(2)})`;
        document.getElementById('debug-world').textContent = `World: (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)})`;
        
        const navElem = document.getElementById('debug-nav');
        if (navigation.isNavigating) {
            navElem.textContent = `Nav: ${navigation.currentPathIndex + 1}/${navigation.path.length} waypoints`;
            navElem.style.display = 'block';
        } else {
            navElem.style.display = 'none';
        }
        
        // Debug: show input arbiter state (intent + camera lock)
        let arbiterElem = document.getElementById('debug-arbiter');
        if (!arbiterElem) {
            arbiterElem = document.createElement('div');
            arbiterElem.id = 'debug-arbiter';
            arbiterElem.style.color = '#9966cc';
            const debugOverlay = document.getElementById('debug-overlay');
            if (debugOverlay) {
                debugOverlay.appendChild(arbiterElem);
            }
        }
        arbiterElem.textContent = inputArbiter.getDebugString();
        arbiterElem.style.display = 'block';
        
        const stepsElem = document.getElementById('debug-steps');
        if (stepsElem) {
            if (turnBasedMode && isPlayerTurn) {
                const remaining = getRemainingSteps();
                stepsElem.textContent = `Steps: ${remaining}/${MOVEMENT_LIMITS[controlledCharacter] || 0}`;
                stepsElem.style.display = 'block';
            } else {
                stepsElem.style.display = 'none';
            }
        }
    }

    // Splash screen state
    let splashFadeTriggered = false;
    let firstStableRender = false;
    let splashNewGameReady = false;
    let stageOneGestureTutorialShown = false;
    let stageOneGestureTutorialTimer = null;
    
    function loadSingleplayerSavePayload() {
        try {
            const raw = localStorage.getItem(FLIPSIDE_SINGLEPLAYER_SAVE_KEY);
            if (!raw) return null;
            const payload = JSON.parse(raw);
            if (!payload || !payload.snapshot || payload.snapshot.version !== 1) {
                return null;
            }
            return payload;
        } catch (err) {
            console.warn('[SP SAVE] Failed to parse local save:', err);
            return null;
        }
    }
    
    function hasSingleplayerSave() {
        if (joinViaMultiplayer) return false;
        return !!loadSingleplayerSavePayload();
    }
    
    function clearSingleplayerSave() {
        try {
            localStorage.removeItem(FLIPSIDE_SINGLEPLAYER_SAVE_KEY);
        } catch (err) {
            console.warn('[SP SAVE] Failed to clear local save:', err);
        }
    }
    
    function saveSingleplayerSnapshot(reason = 'unspecified') {
        if (joinViaMultiplayer) return false;
        if (multiplayerEnabled) return false;
        if (!turnBasedMode) return false;
        if (!isPlayerTurn) return false;
        if (applyingRemoteSnapshot) return false;
        
        try {
            commitAllMovementForMultiplayerSnapshot();
            const snapshot = exportMultiplayerSnapshot();
            const payload = {
                version: 1,
                savedAt: Date.now(),
                reason: reason,
                snapshot: snapshot
            };
            localStorage.setItem(FLIPSIDE_SINGLEPLAYER_SAVE_KEY, JSON.stringify(payload));
            return true;
        } catch (err) {
            console.warn('[SP SAVE] Failed to persist local save:', err);
            return false;
        }
    }
    
    function continueFromSingleplayerSave() {
        const payload = loadSingleplayerSavePayload();
        if (!payload || !payload.snapshot) return false;
        
        try {
            clearScheduledLevel0IntroDialog();
            applyMultiplayerSnapshot(payload.snapshot, { preserveCamera: false, isInitial: true });
            
            // Keep singleplayer state canonical after applying snapshot serializer
            if (multiplayerEnabled) {
                resetMultiplayerState('continue-singleplayer-save');
            }
            gameModeSelected = true;
            turnBasedMode = true;
            updateMpStatus();
            
            return true;
        } catch (err) {
            console.warn('[SP SAVE] Failed to continue from save:', err);
            return false;
        }
    }
    
    function startNewGameFromSplash() {
        clearSingleplayerSave();
    }
    
    function showSplashNewGameButton() {
        const newGameBtn = document.getElementById('splash-new-game-btn');
        const continueBtn = document.getElementById('splash-continue-btn');
        if (!newGameBtn || splashNewGameReady) return;
        
        splashNewGameReady = true;
        newGameBtn.classList.add('visible');
        
        if (continueBtn && hasSingleplayerSave()) {
            continueBtn.classList.add('visible');
        }
        
        const onNewGame = () => {
            SoundManager.resume();
            startNewGameFromSplash();
            hideSplashOverlay();
        };
        
        const onNewGameTouch = (e) => {
            e.preventDefault();
            onNewGame();
        };
        
        newGameBtn.addEventListener('click', onNewGame);
        newGameBtn.addEventListener('touchend', onNewGameTouch);
        
        if (continueBtn) {
            const onContinue = () => {
                SoundManager.resume();
                const loaded = continueFromSingleplayerSave();
                if (!loaded) {
                    startNewGameFromSplash();
                }
                hideSplashOverlay();
            };
            
            const onContinueTouch = (e) => {
                e.preventDefault();
                onContinue();
            };
            
            continueBtn.addEventListener('click', onContinue);
            continueBtn.addEventListener('touchend', onContinueTouch);
        }
    }
    
    function hideSplashOverlay() {
        if (splashFadeTriggered) return;
        splashFadeTriggered = true;
        
        const splash = document.getElementById('splash-overlay');
        if (!splash) return;
        
        // Stop particle animation
        if (window.stopSplashParticles) {
            window.stopSplashParticles();
        }
        
        // Fade out immediately when button is clicked
        splash.classList.add('fade-out');
        // Remove from DOM after fade completes
        setTimeout(() => {
            splash.classList.add('hidden');
        }, 800);
    }

    function maybeAutoLaunchLevelFromQuery() {
        if (launchQueryLevel === null || directLevelLaunchConsumed || deferInitialLevelSetup) return;
        directLevelLaunchConsumed = true;
        clearSingleplayerSave();
        hideSplashOverlay();
    }

    function getCrossGameSwitchLevelForFlatland() {
        if (!Number.isInteger(currentLevel)) return null;
        return Math.max(1, currentLevel);
    }

    function closeCrossGameSwitchDialog() {
        const overlay = document.getElementById('cross-game-switch-overlay');
        if (overlay && overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
        }
    }

    function showCrossGameSwitchDialog() {
        if (joinViaMultiplayer || multiplayerEnabled) return;

        const targetLevel = getCrossGameSwitchLevelForFlatland();
        if (targetLevel === null) return;

        closeCrossGameSwitchDialog();

        const overlay = document.createElement('div');
        overlay.id = 'cross-game-switch-overlay';
        overlay.innerHTML = `
            <div class="cross-game-switch-card">
                <div class="cross-game-switch-title">
                    <span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span>
                </div>
                <div class="cross-game-switch-body">Restart this level in Flatland?</div>
                <button class="cross-game-switch-btn">switch to Flatland</button>
            </div>
        `;

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeCrossGameSwitchDialog();
            }
        });

        const switchBtn = overlay.querySelector('.cross-game-switch-btn');
        switchBtn.addEventListener('click', () => {
            window.location.href = `${FLATLAND_SWITCH_URL}?level=${targetLevel}`;
        });

        document.body.appendChild(overlay);
    }

    function setupCrossGameSwitchShortcut() {
        const levelDisplay = document.getElementById('level-display');
        if (levelDisplay) {
            levelDisplay.style.cursor = 'pointer';
            levelDisplay.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                showCrossGameSwitchDialog();
            });
            levelDisplay.addEventListener('touchend', (e) => {
                e.preventDefault();
                e.stopPropagation();
                showCrossGameSwitchDialog();
            }, { passive: false });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const overlay = document.getElementById('cross-game-switch-overlay');
            if (overlay) {
                closeCrossGameSwitchDialog();
                return;
            }
            const contextMenu = document.getElementById('context-menu');
            if (contextMenu && !contextMenu.classList.contains('hidden')) return;
            showCrossGameSwitchDialog();
        });
    }

    function removeStageOneGestureTutorial(immediate = false) {
        if (stageOneGestureTutorialTimer) {
            clearTimeout(stageOneGestureTutorialTimer);
            stageOneGestureTutorialTimer = null;
        }
        const existing = document.getElementById('gesture-tutorial-overlay');
        if (!existing) return;
        if (immediate) {
            existing.remove();
            return;
        }
        existing.classList.add('fade-out');
        setTimeout(() => {
            if (existing.parentNode) existing.parentNode.removeChild(existing);
        }, 300);
    }

    function maybeShowStageOneGestureTutorial(levelNum) {
        if (levelNum !== 0) {
            removeStageOneGestureTutorial(true);
            return;
        }
        if (stageOneGestureTutorialShown) return;

        if (!splashFadeTriggered) {
            if (stageOneGestureTutorialTimer) clearTimeout(stageOneGestureTutorialTimer);
            stageOneGestureTutorialTimer = setTimeout(() => {
                maybeShowStageOneGestureTutorial(levelNum);
            }, 1000);
            return;
        }

        stageOneGestureTutorialShown = true;
        if (stageOneGestureTutorialTimer) {
            clearTimeout(stageOneGestureTutorialTimer);
            stageOneGestureTutorialTimer = null;
        }

        const existing = document.getElementById('gesture-tutorial-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'gesture-tutorial-overlay';
        overlay.innerHTML = `
            <div class="gesture-tutorial-title">Tutorial</div>
            <div class="gesture-tutorial-list">
                <div class="gesture-tutorial-row">
                    <div class="gesture-demo pinch">
                        <span class="gesture-finger gesture-finger-left"></span>
                        <span class="gesture-finger gesture-finger-right"></span>
                    </div>
                    <div class="gesture-label"><strong>pinch to zoom</strong>Pinch and unpinch with two fingers.</div>
                </div>
                <div class="gesture-tutorial-row">
                    <div class="gesture-demo pan">
                        <span class="gesture-finger gesture-finger-left"></span>
                        <span class="gesture-finger gesture-finger-right"></span>
                    </div>
                    <div class="gesture-label"><strong>drag 2 fingers to pan</strong>Slide both fingers together across the scene.</div>
                </div>
                <div class="gesture-tutorial-row">
                    <div class="gesture-demo rotate">
                        <span class="gesture-finger"></span>
                    </div>
                    <div class="gesture-label"><strong>drag to rotate cube</strong>Use one finger to rotate the view.</div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        stageOneGestureTutorialTimer = setTimeout(() => {
            removeStageOneGestureTutorial(false);
        }, 3600);
    }
    
    function animate() {
        requestAnimationFrame(animate);
        const deltaTime = Math.min(clock.getDelta(), 0.1);

        // ----------------------------------------------------------------
        // 0) Block all gameplay if game mode not yet selected
        // ----------------------------------------------------------------
        if (!gameModeSelected) {
            // Center camera on the cube and spin it (reuse temp vectors)
            const spinSpeed = 0.3; // radians per second
            const spinAxis = _tempVec3A.set(0.5, 1, 0.3).normalize();
            const spinRotation = _tempQuat.setFromAxisAngle(spinAxis, spinSpeed * deltaTime);
            cubeGroup.quaternion.premultiply(spinRotation);
            
            // Position camera to see the whole cube centered
            const cubeViewDistance = CUBE_SIZE * 2.5;
            camera.position.set(0, cubeViewDistance * 0.5, cubeViewDistance);
            camera.lookAt(0, 0, 0);
            
            renderer.render(scene, camera);
            return;
        }

        // ----------------------------------------------------------------
        // 1) Input handling (keyboard -> tile movement for controlled unit)
        // ----------------------------------------------------------------
        const controlledEntity = getControlledEntity();
        if (controlledEntity && isOnBlueTeam(controlledEntity) && !navigation.isNavigating) {
            handleKeyboardMovement(deltaTime);
        }
        
        // ----------------------------------------------------------------
        // 1.5) Pump multi-select orders (brute-force dispatcher)
        // Re-issues navigation for units with pending orders that aren't moving yet.
        // ----------------------------------------------------------------
        if (multiOrders.size > 0) {
            pumpMultiOrders();
        }

        // ----------------------------------------------------------------
        // 2) Unit updates (navigation stepping):
        //    - A) updatePlayerControlledUnit() for controlled unit (uses global `navigation`)
        //    - B) updateUnit() per-entity path follower for AI + multi-select
        // ----------------------------------------------------------------
        allUnits.forEach(({ entity, key }) => {
            updateUnit(entity, key, deltaTime);
            if (unitMeshes[key]) {
                updateUnitMesh(entity, unitMeshes[key], key, deltaTime);
            }
        });
        
        // ----------------------------------------------------------------
        // 2.5) Check if multiplayer replay is complete
        // ----------------------------------------------------------------
        if (multiplayerEnabled && applyingRemoteSnapshot && mpReplayKeys.size > 0) {
            checkMpReplayComplete();
        }
        
        // ----------------------------------------------------------------
        // 3) Projectiles, items, merchants, wizard cubes
        // ----------------------------------------------------------------
        updateProjectiles(deltaTime);
        updateWizardCubes(deltaTime);
        updateItems(deltaTime);
        updateMerchant(deltaTime);
        updateMerchantMesh(deltaTime);
        updatePendingMerchantTrigger(deltaTime);
        
        // ----------------------------------------------------------------
        // 4) UI updates: markers, health bars, overlays
        // ----------------------------------------------------------------
        updateTileMarkers();
        updateHealthBars();
        updateMoveCounters();
        updateRoutePreview();
        updateUnitFooterHP();
        updateSelectionAura();
        updateDialogBalloons();
        updateCubeRotationAnimation(deltaTime);
        updateCamera(deltaTime);
        updateDebugOverlay();
        
        // ----------------------------------------------------------------
        // 5) Debug: Navigation state overlay (when DEBUG_NAV is enabled)
        // ----------------------------------------------------------------
        if (DEBUG_NAV) {
            debugLogNavigationState();
        }

        // Update procedural sky (day/night cycle + rotation sync)
        if (typeof cubeGroup !== 'undefined' && cubeGroup) {
            const rotOffset = ProceduralSky.getRotationOffset(cubeGroup.quaternion);
            ProceduralSky.update(rotOffset);
        }
        
        // Update tile day/night tint (throttled to ~10fps)
        updateTileTint();
        
        // Update alt cube wireframe visibility based on controlled unit
        updateAltCubeWireframes();
        
        renderer.render(scene, camera);
        
        // Show "New Game" button on splash after first stable render (level 0 ready)
        if (!firstStableRender) {
            firstStableRender = true;
            showSplashNewGameButton();
            maybeAutoLaunchLevelFromQuery();
        }
    }
    
    /**
     * Debug helper: logs navigation state for controlled unit and selected entities.
     * Only called when DEBUG_NAV = true. Does not spam console otherwise.
     */
    function debugLogNavigationState() {
        const controlled = getControlledEntity();
        const controlledKey = controlledCharacter;
        
        // Log controlled unit's navigation state (System A)
        console.log(`[NAV DEBUG] Controlled (${controlledKey}): nav.isNavigating=${navigation.isNavigating}, nav.path.length=${navigation.path ? navigation.path.length : 0}, nav.isHopping=${navigation.isHopping}`);
        
        // Log selected units' per-entity navigation state (System B)
        if (typeof selectedUnits !== 'undefined' && selectedUnits.size > 0) {
            selectedUnits.forEach(unitKey => {
                const unitData = allUnits.find(u => u.key === unitKey);
                if (unitData && unitData.entity) {
                    const e = unitData.entity;
                    console.log(`[NAV DEBUG] Selected (${unitKey}): entity.isNavigating=${e.isNavigating}, entity.navigationPath.length=${e.navigationPath ? e.navigationPath.length : 0}, entity.navigationPathIndex=${e.navigationPathIndex || 0}, entity.isHopping=${e.isHopping}`);
                }
            });
        }
    }

    function onResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function setupKeyboardControls() {
        const keys = {};
        window.addEventListener('keydown', (e) => {
            keys[e.code] = true;
            if (e.code === 'Space') {
                debugVisible = !debugVisible;
                document.getElementById('debug-overlay').style.display = debugVisible ? 'block' : 'none';
                e.preventDefault();
            }
            updateInputFromKeys();
        });
        window.addEventListener('keyup', (e) => { keys[e.code] = false; updateInputFromKeys(); });
        
        function updateInputFromKeys() {
            input.forward = input.right = 0;
            if (keys['KeyW'] || keys['ArrowUp']) input.forward += 1;
            if (keys['KeyS'] || keys['ArrowDown']) input.forward -= 1;
            if (keys['KeyA'] || keys['ArrowLeft']) input.right -= 1;
            if (keys['KeyD'] || keys['ArrowRight']) input.right += 1;
        }
    }

    function setupSwitchCharacterButton() {
        const btn = document.getElementById('switch-character-btn');
        if (!btn) return;
        btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); centerOnControlledCharacter(); });
        btn.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); centerOnControlledCharacter(); });
        // Button is always enabled for centering
        btn.classList.remove('disabled');
    }
    
    // State for smooth cube rotation animation
    let cubeRotationAnimation = {
        active: false,
        startQuaternion: new THREE.Quaternion(),
        targetQuaternion: new THREE.Quaternion(),
        progress: 0,
        duration: 0.5 // seconds
    };
    
    function centerOnControlledCharacter() {
        const entity = getControlledEntity();
        if (!entity) return;
        
        const targetMesh = getUnitMesh(controlledCharacter);
        if (!targetMesh) return;
        
        // Get character's world position
        const characterWorldPos = new THREE.Vector3();
        targetMesh.getWorldPosition(characterWorldPos);
        
        // Check if character is visible (facing camera)
        const faceData = FACES[entity.face];
        const worldNormal = faceData.normal.clone().applyQuaternion(cubeGroup.quaternion).normalize();
        
        // Camera direction FROM the scene center TO the camera (toward the viewer)
        const toCamera = new THREE.Vector3().subVectors(camera.position, new THREE.Vector3(0, 0, 0)).normalize();
        
        // If the character's face normal is pointing toward camera (dot > 0), they're visible
        // The face normal should align with the direction toward the camera for visibility
        const dotProduct = worldNormal.dot(toCamera);
        const isVisible = dotProduct > 0.1; // Small threshold for "visible enough"
        
        if (isVisible) {
            // Already visible - no need to rotate, character can be seen
            return;
        }
        
        // Need to rotate the cube to make the character visible
        // Calculate target rotation that puts the character's face toward camera
        
        // Store starting quaternion
        cubeRotationAnimation.startQuaternion.copy(cubeGroup.quaternion);
        
        // Calculate target quaternion - we want the face normal to point toward camera
        // The ideal orientation is where the face normal aligns with toCamera direction
        const targetNormal = toCamera.clone();
        
        // Calculate rotation from current face normal (in local space) to target normal
        const localFaceNormal = faceData.normal.clone();
        
        // We need to find the quaternion that rotates localFaceNormal to align with targetNormal
        // in world space. Since cubeGroup.quaternion transforms local to world:
        // targetNormal = rotation * localFaceNormal
        // So rotation = quaternion that aligns localFaceNormal with targetNormal
        
        // First, get current world normal
        const currentWorldNormal = localFaceNormal.clone().applyQuaternion(cubeGroup.quaternion);
        
        // Calculate rotation needed in world space
        const rotationAxis = new THREE.Vector3().crossVectors(currentWorldNormal, targetNormal);
        
        if (rotationAxis.lengthSq() < 0.0001) {
            // Normals are parallel or anti-parallel
            if (currentWorldNormal.dot(targetNormal) < 0) {
                // 180 degree rotation needed - pick an arbitrary perpendicular axis
                rotationAxis.set(0, 1, 0);
                if (Math.abs(currentWorldNormal.dot(rotationAxis)) > 0.9) {
                    rotationAxis.set(1, 0, 0);
                }
                const rot180 = new THREE.Quaternion().setFromAxisAngle(rotationAxis, Math.PI);
                cubeRotationAnimation.targetQuaternion.copy(rot180.multiply(cubeGroup.quaternion));
            } else {
                // Already aligned
                cubeRotationAnimation.targetQuaternion.copy(cubeGroup.quaternion);
            }
        } else {
            rotationAxis.normalize();
            const angle = Math.acos(Math.max(-1, Math.min(1, currentWorldNormal.dot(targetNormal))));
            const rotationQuat = new THREE.Quaternion().setFromAxisAngle(rotationAxis, angle);
            cubeRotationAnimation.targetQuaternion.copy(rotationQuat.multiply(cubeGroup.quaternion));
        }
        
        // Start the animation
        cubeRotationAnimation.active = true;
        cubeRotationAnimation.progress = 0;
        
        SoundManager.playSwitchCharacter();
    }
    
    function updateCubeRotationAnimation(deltaTime) {
        if (!cubeRotationAnimation.active) return;
        
        cubeRotationAnimation.progress += deltaTime / cubeRotationAnimation.duration;
        
        if (cubeRotationAnimation.progress >= 1) {
            cubeRotationAnimation.progress = 1;
            cubeRotationAnimation.active = false;
            cubeGroup.quaternion.copy(cubeRotationAnimation.targetQuaternion);
            // Re-initialize camera after rotation completes
            initializeCameraForCharacter();
            createSwitchEffect();
        } else {
            // Smooth easing
            const t = easeInOutQuad(cubeRotationAnimation.progress);
            cubeGroup.quaternion.slerpQuaternions(
                cubeRotationAnimation.startQuaternion,
                cubeRotationAnimation.targetQuaternion,
                t
            );
        }
    }

    // Unit Footer Cards
    const unitCardTextureUrls = {
        [UnitMeshTypes.HEDGEY_WIZARD]: 'local_assets/decentricity.github.io/hedgeywizard_color.webp',
        [UnitMeshTypes.MOUSE_WIZARD]: 'local_assets/decentricity.github.io/mousewizard-f.webp',
        [UnitMeshTypes.ROGUE_PIG]: 'local_assets/decentricity.github.io/roguepig_color.webp',
        [UnitMeshTypes.RIZARD_ROGUE]: 'local_assets/decentricity.github.io/rizardrogue.webp',
        [UnitMeshTypes.BOARBARIAN]: 'local_assets/decentricity.github.io/boarbarian_color.webp',
        [UnitMeshTypes.APE_TANK]: 'local_assets/decentricity.github.io/apetank-m.webp',
        [UnitMeshTypes.MEDICAT]: 'local_assets/decentricity.github.io/medicat-newest.webp'
    };

    const unitDisplayNames = {
        'hedgeyWizard': 'Hedgey Wizard',
        'roguePig': 'Grön',
        'boarbarian': 'Boarbarian',
        'mouseWizard': 'Mouse Wiz',
        'rizardRogue': 'Rizard',
        'apeTank': 'Ape Tank',
        'medicat': 'Medicat'
    };

    function createUnitFooter() {
        const container = document.getElementById('unit-cards-container');
        if (!container) return;
        
        container.innerHTML = '';
        
        // Update displays
        updateCoinDisplay();
        updateBookDisplay();
        
        // In multiplayer, show local team units; in singleplayer, show blue team
        allUnits.filter(({ entity }) => isLocalTeam(entity)).forEach(({ entity, key }) => {
            const card = document.createElement('div');
            card.className = 'unit-card';
            card.dataset.unitKey = key;
            
            if (key === controlledCharacter) {
                card.classList.add('selected');
            }
            
            const imageDiv = document.createElement('div');
            imageDiv.className = 'unit-card-image';
            imageDiv.style.backgroundImage = `url(${unitCardTextureUrls[entity.meshType]})`;
            
            const nameDiv = document.createElement('div');
            nameDiv.className = 'unit-card-name';
            nameDiv.textContent = unitDisplayNames[key] || key;
            
            const hpBar = document.createElement('div');
            hpBar.className = 'unit-card-hp';
            
            const hpFill = document.createElement('div');
            hpFill.className = 'unit-card-hp-fill';
            const hpPercent = (entity.currentHP / entity.maxHP) * 100;
            hpFill.style.width = `${hpPercent}%`;
            if (hpPercent <= 25) hpFill.classList.add('low');
            else if (hpPercent <= 50) hpFill.classList.add('medium');
            
            hpBar.appendChild(hpFill);
            card.appendChild(imageDiv);
            card.appendChild(nameDiv);
            card.appendChild(hpBar);
            
            // Long-click detection state for this card
            let longClickTimer = null;
            let isLongClick = false;
            const LONG_CLICK_DURATION = 500; // ms
            
            const startLongClickTimer = () => {
                isLongClick = false;
                longClickTimer = setTimeout(() => {
                    isLongClick = true;
                }, LONG_CLICK_DURATION);
            };
            
            const cancelLongClickTimer = () => {
                if (longClickTimer) {
                    clearTimeout(longClickTimer);
                    longClickTimer = null;
                }
            };
            
            const handleCardSelect = (e, wasLongClick) => {
                e.preventDefault();
                e.stopPropagation();
                
                // If in multi-select mode and this was a long-click, turn off multi-select
                if (wasLongClick && multiSelectMode && !turnBasedMode) {
                    multiSelectMode = false;
                    const btn = document.getElementById('multi-select-btn');
                    if (btn) btn.classList.remove('active');
                    selectedUnits.clear();
                    // Switch to the long-clicked unit
                    if (controlledCharacter !== key) {
                        cancelCurrentNavigation();
                        controlledCharacter = key;
                        initializeCameraForCharacter();
                        createSwitchEffect();
                        updateSwitchButtonState();
                    }
                    updateUnitFooterSelection();
                    showMoveRangeForControlled();
                    SoundManager.playSwitchCharacter();
                    return;
                }
                
                // If NOT in multi-select mode and this was a long-click, turn ON multi-select
                // and select the long-pressed unit
                if (wasLongClick && !multiSelectMode && !turnBasedMode) {
                    multiSelectMode = true;
                    const btn = document.getElementById('multi-select-btn');
                    if (btn) btn.classList.add('active');
                    selectedUnits.clear();
                    selectedUnits.add(key);
                    // Also switch controlled character to this unit
                    if (controlledCharacter !== key) {
                        cancelCurrentNavigation();
                        controlledCharacter = key;
                        initializeCameraForCharacter();
                        createSwitchEffect();
                        updateSwitchButtonState();
                    }
                    updateUnitFooterSelection();
                    showMoveRangeForControlled();
                    SoundManager.playSwitchCharacter();
                    return;
                }
                
                selectUnitFromFooter(key);
            };
            
            // Mouse events for long-click detection
            card.addEventListener('mousedown', (e) => {
                startLongClickTimer();
            });
            
            card.addEventListener('mouseup', (e) => {
                const wasLongClick = isLongClick;
                cancelLongClickTimer();
                handleCardSelect(e, wasLongClick);
            });
            
            card.addEventListener('mouseleave', (e) => {
                cancelLongClickTimer();
                isLongClick = false;
            });
            
            // Touch events for long-click detection
            card.addEventListener('touchstart', (e) => {
                startLongClickTimer();
            }, { passive: true });
            
            card.addEventListener('touchend', (e) => {
                const wasLongClick = isLongClick;
                cancelLongClickTimer();
                handleCardSelect(e, wasLongClick);
            });
            
            card.addEventListener('touchcancel', (e) => {
                cancelLongClickTimer();
                isLongClick = false;
            });
            
            container.appendChild(card);
        });
    }

    function selectUnitFromFooter(key) {
        // Verify this unit is on our local team (safety check)
        const unitData = allUnits.find(u => u.key === key);
        if (!unitData || !isLocalTeam(unitData.entity)) return;
        
        // In multiplayer, only allow selection when it's our turn
        if (multiplayerEnabled && !canLocalActNow()) return;
        
        if (multiSelectMode) {
            // Toggle selection in multi-select mode
            if (selectedUnits.has(key)) {
                selectedUnits.delete(key);
            } else {
                selectedUnits.add(key);
            }
            updateUnitFooterSelection();
            // Play switch sound for feedback
            SoundManager.playSwitchCharacter();
            return;
        }
        
        if (controlledCharacter === key) return;
        
        cancelCurrentNavigation();
        controlledCharacter = key;
        initializeCameraForCharacter();
        createSwitchEffect();
        updateSwitchButtonState();
        updateUnitFooterSelection();
        // Show movement range for newly selected unit
        showMoveRangeForControlled();
        
        // Play switch sound
        SoundManager.playSwitchCharacter();
    }

    function updateUnitFooterSelection() {
        const container = document.getElementById('unit-cards-container');
        if (!container) return;
        
        const cards = container.querySelectorAll('.unit-card');
        cards.forEach(card => {
            const key = card.dataset.unitKey;
            if (multiSelectMode) {
                // In multi-select mode, show selected state for all selected units
                if (selectedUnits.has(key)) {
                    card.classList.add('selected');
                } else {
                    card.classList.remove('selected');
                }
            } else {
                // Normal mode: only show controlled character as selected
                if (key === controlledCharacter) {
                    card.classList.add('selected');
                } else {
                    card.classList.remove('selected');
                }
            }
        });
    }
    
    function setupMultiSelectButton() {
        const btn = document.getElementById('multi-select-btn');
        if (!btn) return;
        
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleMultiSelectMode();
        });
        
        btn.addEventListener('touchend', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleMultiSelectMode();
        });
    }
    
    function toggleMultiSelectMode() {
        multiSelectMode = !multiSelectMode;
        const btn = document.getElementById('multi-select-btn');
        
        if (multiSelectMode) {
            btn.classList.add('active');
            // Add currently controlled character to selection
            selectedUnits.clear();
            selectedUnits.add(controlledCharacter);
        } else {
            btn.classList.remove('active');
            // Clear selection when exiting multi-select mode
            selectedUnits.clear();
        }
        
        updateUnitFooterSelection();
        SoundManager.playSwitchCharacter();
    }

    function updateUnitFooterHP() {
        const container = document.getElementById('unit-cards-container');
        if (!container) return;
        
        // In multiplayer, update local team units; in singleplayer, update blue team
        allUnits.filter(({ entity }) => isLocalTeam(entity)).forEach(({ entity, key }) => {
            const card = container.querySelector(`[data-unit-key="${key}"]`);
            if (!card) return;
            
            const hpFill = card.querySelector('.unit-card-hp-fill');
            if (hpFill) {
                const hpPercent = (entity.currentHP / entity.maxHP) * 100;
                hpFill.style.width = `${hpPercent}%`;
                hpFill.classList.remove('low', 'medium');
                if (hpPercent <= 25) hpFill.classList.add('low');
                else if (hpPercent <= 50) hpFill.classList.add('medium');
            }
        });
    }

    function rebuildUnitFooter() {
        createUnitFooter();
    }

    // Custom level state
    let isCustomLevel = false;
    let customLevelConfig = null;

    // Cheat code tracking for dev purposes
    let cheatClickTimes = [];
    const CHEAT_CLICKS_REQUIRED = 7;
    const CHEAT_WINDOW_MS = 5000;

    function checkCheatActivation() {
        const now = Date.now();
        cheatClickTimes.push(now);
        
        // Remove clicks outside the time window
        cheatClickTimes = cheatClickTimes.filter(t => now - t < CHEAT_WINDOW_MS);
        
        // Check if we have enough clicks within the window
        if (cheatClickTimes.length >= CHEAT_CLICKS_REQUIRED) {
            activateEnemyWeakenCheat();
            cheatClickTimes = []; // Reset after activation
            return true;
        }
        return false;
    }

    function activateEnemyWeakenCheat() {
        // Set all enemy (red team) units to 1 HP
        let weakenedCount = 0;
        allUnits.forEach(({ entity }) => {
            if (isOnRedTeam(entity) && entity.currentHP > 1) {
                entity.currentHP = 1;
                weakenedCount++;
            }
        });
        
        if (weakenedCount > 0) {
            console.log(`🎮 CHEAT ACTIVATED: ${weakenedCount} enemy unit(s) set to 1 HP`);
            // Play a distinctive sound
            SoundManager.playDamage();
            // Update health bars immediately
            updateHealthBars();
        }
    }

    function setupHeaderMenu() {
        const menuBtn = document.getElementById('menu-btn');
        const contextMenu = document.getElementById('context-menu');
        const restartBtn = document.getElementById('restart-level-btn');
        const nextLevelBtn = document.getElementById('next-level-btn');
        const nextLevelDialogueTestBtn = document.getElementById('next-level-dialogue-test-btn');
        const customLevelBtn = document.getElementById('custom-level-btn');
        const toggleModeBtn = document.getElementById('toggle-mode-btn');
        
        if (!menuBtn || !contextMenu) return;
        
        // Update toggle mode button text based on current mode
        function updateToggleModeButtonText() {
            if (toggleModeBtn) {
                toggleModeBtn.textContent = turnBasedMode ? 'RTS (Experimental)' : 'Back To Turn-Based';
            }
        }
        
        // Toggle context menu (also tracks cheat clicks)
        menuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            
            // Check for cheat activation
            if (checkCheatActivation()) {
                // Cheat activated, don't toggle menu
                return;
            }
            
            // Update toggle mode button text before showing menu
            updateToggleModeButtonText();
            
            contextMenu.classList.toggle('hidden');
        });
        
        // Close menu when clicking elsewhere
        document.addEventListener('click', () => {
            contextMenu.classList.add('hidden');
        });
        
        // Restart level
        restartBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            contextMenu.classList.add('hidden');
            restartCurrentLevel();
        });
        
        // Next level (debug option; may be absent in production builds)
        if (nextLevelBtn) {
            nextLevelBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                contextMenu.classList.add('hidden');
                goToNextLevel();
            });
        }

        // Next level + auto-trigger end-of-level dialog (debug test helper)
        if (nextLevelDialogueTestBtn) {
            nextLevelDialogueTestBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                contextMenu.classList.add('hidden');
                goToNextLevelDialogueTest();
            });
        }
        
        // Custom level
        if (customLevelBtn) {
            customLevelBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                contextMenu.classList.add('hidden');
                showCustomLevelDialog();
            });
        }
        
        // Toggle game mode (RTS <-> Turn-Based)
        if (toggleModeBtn) {
            toggleModeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                contextMenu.classList.add('hidden');
                
                // Switch to the opposite mode and restart from level 0
                const switchToRTS = turnBasedMode; // If currently turn-based, switch to RTS
                
                // Update mode
                turnBasedMode = !switchToRTS;
                
                // Reset to level 0
                currentLevel = 0;
                
                // Reset game state
                isPlayerTurn = true;
                playerActionTaken = false;
                playerMovedThisTurn = false;
                cpuActionInProgress = false;
                turnCounter = 0;
                halfTurnCounter = 0;
                playerCoins = 0;
                playerBooks = 0;
                playerBookInventory.length = 0;
                selectedBookType = null;
                
                // Cancel any ongoing navigation
                cancelCurrentNavigation();
                
                // Close merchant dialog if open
                closeMerchantDialog();
                
                // Update UI elements for the new mode
                const endTurnBtn = document.getElementById('end-turn-btn');
                const multiSelectBtn = document.getElementById('multi-select-btn');
                const toggle = document.getElementById('turn-mode-toggle');
                
                if (endTurnBtn) {
                    endTurnBtn.style.display = turnBasedMode ? 'block' : 'none';
                }
                if (multiSelectBtn) {
                    multiSelectBtn.style.display = turnBasedMode ? 'none' : 'flex';
                }
                if (toggle) {
                    toggle.checked = turnBasedMode;
                }
                
                // Initialize turn state if turn-based
                if (turnBasedMode) {
                    Object.keys(stepsTakenThisTurn).forEach(k => { stepsTakenThisTurn[k] = 0; actionTakenThisTurn[k] = false; });
                }
                
                // Rebuild the level from scratch
                rebuildCubeForLevel();
                
                // Stop background music when resetting to level 0
                BackgroundMusic.stop();
                
                // Reset UI displays
                updateCoinDisplay();
                updateBookDisplay();
                
                // Start level 0 intro dialog if in turn-based mode and level has intro
                if (turnBasedMode) {
                    const config = LEVEL_CONFIGS[currentLevel];
                    if (currentLevel === 0 && config && config.introLevel) {
                        scheduleLevel0IntroDialog(300);
                    }
                    // Show move range for controlled unit
                    showMoveRangeForControlled();
                }
                
                // Update button text for next time
                updateToggleModeButtonText();
            });
        }
        
        setupCustomLevelDialog();
    }
    
    function showCustomLevelDialog() {
        const dialog = document.getElementById('custom-level-dialog');
        if (dialog) {
            dialog.classList.remove('hidden');
        }
    }
    
    function hideCustomLevelDialog() {
        const dialog = document.getElementById('custom-level-dialog');
        if (dialog) {
            dialog.classList.add('hidden');
        }
    }
    
    function setupCustomLevelDialog() {
        const dialog = document.getElementById('custom-level-dialog');
        const startBtn = document.getElementById('custom-level-start');
        const cancelBtn = document.getElementById('custom-level-cancel');
        
        if (!dialog || !startBtn || !cancelBtn) return;
        
        // Start custom level
        startBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const xInput = document.getElementById('custom-x');
            const yInput = document.getElementById('custom-y');
            const zInput = document.getElementById('custom-z');
            
            const x = parseInt(xInput.value) || 3;
            const y = parseInt(yInput.value) || 3;
            const z = parseInt(zInput.value) || 3;
            
            // Clamp values
            const sizeX = Math.max(2, Math.min(10, x));
            const sizeY = Math.max(2, Math.min(10, y));
            const sizeZ = Math.max(2, Math.min(10, z));
            
            hideCustomLevelDialog();
            startCustomLevel(sizeX, sizeY, sizeZ);
            
            // After custom level starts, automatically trigger multiplayer mode
            // (like clicking the multiplayer button)
            setTimeout(() => {
                handleMpButtonClick();
            }, 100);
        });
        
        // Cancel
        cancelBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideCustomLevelDialog();
        });
        
        // Close on background click
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) {
                hideCustomLevelDialog();
            }
        });
    }
    
    function getRandomRedUnits(cubeSize) {
        // Get 3 random units for red team
        const allMeshTypes = [
            { meshType: 'MOUSE_WIZARD', unitClass: 'WIZARD' },
            { meshType: 'HEDGEY_WIZARD', unitClass: 'WIZARD' },
            { meshType: 'ROGUE_PIG', unitClass: 'ROGUE' },
            { meshType: 'RIZARD_ROGUE', unitClass: 'ROGUE' },
            { meshType: 'BOARBARIAN', unitClass: 'TANK' },
            { meshType: 'APE_TANK', unitClass: 'TANK' }
        ];
        
        // Shuffle and pick 3
        const shuffled = [...allMeshTypes].sort(() => Math.random() - 0.5);
        const selected = shuffled.slice(0, 3);
        
        // Calculate valid positions on -Z face
        const minCoord = -Math.floor((cubeSize - 1) / 2);
        const maxCoord = Math.ceil((cubeSize - 1) / 2);
        
        const positions = [];
        // Generate unique positions
        while (positions.length < 3) {
            const u = minCoord + Math.floor(Math.random() * (maxCoord - minCoord + 1));
            const v = minCoord + Math.floor(Math.random() * (maxCoord - minCoord + 1));
            const posKey = `${u},${v}`;
            if (!positions.some(p => `${p.u},${p.v}` === posKey)) {
                positions.push({ u, v });
            }
        }
        
        return selected.map((unit, i) => ({
            meshType: unit.meshType,
            unitClass: unit.unitClass,
            face: '-Z',
            u: positions[i].u,
            v: positions[i].v,
            maxHP: unit.unitClass === 'TANK' ? 120 : (unit.unitClass === 'WIZARD' ? 70 : 90),
            attackPower: unit.unitClass === 'TANK' ? 35 : (unit.unitClass === 'WIZARD' ? 25 : 20)
        }));
    }
    
    function startCustomLevel(sizeX, sizeY, sizeZ) {
        // For now, we use the largest dimension as the cube size
        // The game currently only supports cubic levels, so we use the max
        const cubeSize = Math.max(sizeX, sizeY, sizeZ);
        
        // Calculate valid positions for blue team
        const minCoord = -Math.floor((cubeSize - 1) / 2);
        const maxCoord = Math.ceil((cubeSize - 1) / 2);
        
        // Generate blue team positions (spread them out)
        const bluePositions = [
            { u: 0, v: 0 },
            { u: Math.min(1, maxCoord), v: Math.min(1, maxCoord) },
            { u: Math.max(-1, minCoord), v: Math.min(1, maxCoord) }
        ];
        
        // Create custom level config
        // Blue team: Hitomi / Hedgey Wizard, Grön the Pig, Boarbarian
        // Red team: 3 random units
        customLevelConfig = {
            cubeSize: cubeSize,
            blueTeam: [
                { meshType: 'HEDGEY_WIZARD', unitClass: 'WIZARD', face: '+Z', u: bluePositions[0].u, v: bluePositions[0].v, maxHP: 60, attackPower: 30 },
                { meshType: 'ROGUE_PIG', unitClass: 'ROGUE', face: '+Z', u: bluePositions[1].u, v: bluePositions[1].v, maxHP: 90, attackPower: 20 },
                { meshType: 'BOARBARIAN', unitClass: 'TANK', face: '+Z', u: bluePositions[2].u, v: bluePositions[2].v, maxHP: 120, attackPower: 35 }
            ],
            redTeam: getRandomRedUnits(cubeSize),
            items: {
                coins: Math.floor(cubeSize * 1.5),
                books: Math.floor(cubeSize / 2),
                potions: cubeSize
            }
        };
        
        isCustomLevel = true;
        
        // Show multiplayer button and status after deploying custom level
        const mpBtn = document.getElementById('mp-btn');
        if (mpBtn) {
            mpBtn.style.display = 'flex';
        }
        const mpStatus = document.getElementById('mp-status');
        if (mpStatus) {
            mpStatus.style.display = 'block';
        }
        
        // Temporarily add to LEVEL_CONFIGS
        LEVEL_CONFIGS['custom'] = customLevelConfig;
        currentLevel = 'custom';
        
        // Reset game state
        isPlayerTurn = true;
        playerActionTaken = false;
        playerMovedThisTurn = false;
        cpuActionInProgress = false;
        turnCounter = 0;
        halfTurnCounter = 0;
        playerCoins = 0;
        playerBooks = 0;
        playerBookInventory.length = 0;
        selectedBookType = null;
        
        // Cancel any ongoing navigation
        cancelCurrentNavigation();
        
        // Close merchant dialog if open
        closeMerchantDialog();
        
        // Rebuild the level
        rebuildCubeForLevel();
        
        // Start background music for custom levels (treated as level > 0)
        BackgroundMusic.play();
        
        // Update level display
        const levelDisplay = document.getElementById('level-display');
        if (levelDisplay) {
            levelDisplay.innerHTML = `<span class="flipside-wordmark">Flipside</span><span class="flipside-punct">!</span> Custom ${sizeX}×${sizeY}×${sizeZ}`;
        }
        
        // Reset UI
        updateCoinDisplay();
        updateBookDisplay();
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) {
            endTurnBtn.textContent = 'End Turn';
            endTurnBtn.classList.remove('disabled');
        }
    }
    
    function restartCurrentLevel() {
        // Reset all game state for a clean restart
        isPlayerTurn = true;
        playerActionTaken = false;
        playerMovedThisTurn = false;
        cpuActionInProgress = false;
        turnCounter = 0;
        halfTurnCounter = 0;
        playerCoins = 0;
        playerBooks = 0;
        
        // Cancel any ongoing navigation
        cancelCurrentNavigation();
        
        // Close merchant dialog if open
        closeMerchantDialog();
        
        // Rebuild the level
        rebuildCubeForLevel();
        
        // Start background music if restarting a level > 0
        if (currentLevel > 0) {
            BackgroundMusic.play();
        } else {
            BackgroundMusic.stop();
        }
        
        // Reset UI
        updateCoinDisplay();
        updateBookDisplay();
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) {
            endTurnBtn.textContent = 'End Turn';
            endTurnBtn.classList.remove('disabled');
        }
    }
    
    function goToNextLevel() {
        // Clear multi-select state to prevent movement stalls persisting across levels
        multiOrders.clear();
        selectedUnits.clear();
        cancelCurrentNavigation();
        
        // Clear all per-entity navigation/hop flags (System B) for every unit
        for (const { entity } of allUnits) {
            entity.isNavigating = false;
            entity.navigationPath = null;
            entity.navigationPathIndex = 0;
            entity.isHopping = false;
        }
        
        if (currentLevel < maxLevel) {
            currentLevel++;
            showLevelTransition(currentLevel, () => {
                rebuildCubeForLevel();
                // Start background music for levels > 0
                if (currentLevel > 0) {
                    BackgroundMusic.play();
                }
            });
        } else {
            // Wrap around to level 1 or show message
            currentLevel = 1;
            showLevelTransition(currentLevel, () => {
                rebuildCubeForLevel();
                // Start background music for level 1
                BackgroundMusic.play();
            });
        }
    }

    function goToNextLevelDialogueTest() {
        // Clear multi-select state to prevent movement stalls persisting across levels
        multiOrders.clear();
        selectedUnits.clear();
        cancelCurrentNavigation();

        // Clear all per-entity navigation/hop flags (System B) for every unit
        for (const { entity } of allUnits) {
            entity.isNavigating = false;
            entity.navigationPath = null;
            entity.navigationPathIndex = 0;
            entity.isHopping = false;
        }

        const afterRebuild = () => {
            // Give the new level a short moment to settle before forcing level-complete state
            setTimeout(() => {
                const redUnits = allUnits.filter(({ entity }) => isOnRedTeam(entity));
                redUnits.forEach(({ entity }) => flipUnit(entity));
            }, 500);
        };

        if (currentLevel < maxLevel) {
            currentLevel++;
            showLevelTransition(currentLevel, () => {
                rebuildCubeForLevel();
                // Start background music for levels > 0
                if (currentLevel > 0) {
                    BackgroundMusic.play();
                }
                afterRebuild();
            });
        } else {
            // Wrap around to level 1 when manually testing from the end
            currentLevel = 1;
            showLevelTransition(currentLevel, () => {
                rebuildCubeForLevel();
                BackgroundMusic.play();
                afterRebuild();
            });
        }
    }
    
    function setupGameModeSelection() {
        const dialog = document.getElementById('game-mode-dialog');
        const rtsBtn = document.getElementById('mode-rts-btn');
        const turnBasedBtn = document.getElementById('mode-turnbased-btn');
        const toggle = document.getElementById('turn-mode-toggle');
        const turnModeContainer = document.getElementById('turn-mode-container');
        const endTurnBtn = document.getElementById('end-turn-btn');
        const multiSelectBtn = document.getElementById('multi-select-btn');
        
        if (!dialog || !rtsBtn || !turnBasedBtn) return;
        
        // ========== MULTIPLAYER JOIN: SKIP MODE DIALOG ENTIRELY ==========
        // If joining via multiplayer URL, bypass mode selection completely.
        // Force turn-based mode and mark as selected - do NOT show dialog.
        if (joinViaMultiplayer && (mpJoinSide === 'blue' || mpJoinSide === 'red')) {
            gameModeSelected = true;
            turnBasedMode = true;
            
            // Keep dialog hidden (it's already hidden by default)
            dialog.classList.add('hidden');
            
            // Hide the turn mode toggle
            if (turnModeContainer) turnModeContainer.style.display = 'none';
            if (toggle) toggle.checked = true;
            
            // Show End Turn button, hide multi-select
            if (endTurnBtn) endTurnBtn.style.display = 'block';
            if (multiSelectBtn) multiSelectBtn.style.display = 'none';
            
            // Do NOT initialize turn state here - let GunDB snapshot handle it
            // Do NOT start level 0 intro dialog
            console.log('[MP JOIN] Skipping mode dialog - will load state from GunDB');
            return;
        }
        
        // ========== SINGLEPLAYER: AUTO-SELECT TURN-BASED MODE ==========
        // Skip the game mode dialog entirely and start in turn-based mode at level 0
        selectGameMode(false); // false = turn-based mode (not RTS)
        
        function selectGameMode(isRTS) {
            // Reset multiplayer state if we clicked MP but never joined a real session
            // This prevents sticky multiplayerEnabled from disabling CPU in singleplayer
            if (multiplayerEnabled && !joinViaMultiplayer) {
                resetMultiplayerState('selectGameMode');
            }
            
            gameModeSelected = true;
            turnBasedMode = !isRTS;
            
            // Hide the dialog
            dialog.classList.add('hidden');
            
            // Hide the turn mode toggle permanently
            if (turnModeContainer) {
                turnModeContainer.style.display = 'none';
            }
            
            // Update toggle to match (in case it's shown later)
            if (toggle) {
                toggle.checked = turnBasedMode;
            }
            
            // Update End Turn button visibility
            if (endTurnBtn) {
                endTurnBtn.style.display = turnBasedMode ? 'block' : 'none';
            }
            
            // Update multi-select button visibility (only in RTS mode)
            if (multiSelectBtn) {
                multiSelectBtn.style.display = turnBasedMode ? 'none' : 'flex';
            }
            
            // Initialize turn state
            if (turnBasedMode) {
                isPlayerTurn = true;
                playerActionTaken = false;
                playerMovedThisTurn = false;
                cpuActionInProgress = false;
                turnCounter = halfTurnCounter = 0;
                Object.keys(stepsTakenThisTurn).forEach(k => { stepsTakenThisTurn[k] = 0; actionTakenThisTurn[k] = false; });
                showMoveRangeForControlled();
            }
            
            // Resume audio context on interaction
            SoundManager.resume();
            
            // Start level 0 intro dialog after game mode is selected
            const config = LEVEL_CONFIGS[currentLevel];
            if (currentLevel === 0 && config && config.introLevel) {
                scheduleLevel0IntroDialog(300);
            }
        }
        
        rtsBtn.addEventListener('click', () => selectGameMode(true));
        turnBasedBtn.addEventListener('click', () => selectGameMode(false));
        
        // Touch support
        rtsBtn.addEventListener('touchend', (e) => { e.preventDefault(); selectGameMode(true); });
        turnBasedBtn.addEventListener('touchend', (e) => { e.preventDefault(); selectGameMode(false); });
    }
    
    function setupTurnBasedMode() {
        const toggle = document.getElementById('turn-mode-toggle');
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (!toggle || !endTurnBtn) return;
        
        toggle.checked = true;
        isPlayerTurn = true;
        playerActionTaken = false;
        playerMovedThisTurn = false;
        cpuActionInProgress = false;
        turnCounter = halfTurnCounter = 0;
        Object.keys(stepsTakenThisTurn).forEach(k => { stepsTakenThisTurn[k] = 0; actionTakenThisTurn[k] = false; });
        
        // Sync sidebar end turn button initial state
        const endTurnBtnSidebar = document.getElementById('end-turn-btn-sidebar');
        if (endTurnBtnSidebar) {
            endTurnBtnSidebar.textContent = endTurnBtn.textContent;
        }
        
        // Hide multi-select button at startup since turn-based mode is on by default
        const multiSelectBtnInit = document.getElementById('multi-select-btn');
        if (multiSelectBtnInit) {
            multiSelectBtnInit.style.display = 'none';
        }
        
        toggle.addEventListener('change', (e) => {
            turnBasedMode = e.target.checked;
            endTurnBtn.style.display = turnBasedMode ? 'block' : 'none';
            
            // Also sync sidebar end turn button visibility
            const endTurnBtnSidebar = document.getElementById('end-turn-btn-sidebar');
            if (endTurnBtnSidebar) {
                endTurnBtnSidebar.style.display = turnBasedMode ? '' : 'none';
            }
            
            // Hide/show multi-select button based on turn-based mode
            const multiSelectBtn = document.getElementById('multi-select-btn');
            if (multiSelectBtn) {
                multiSelectBtn.style.display = turnBasedMode ? 'none' : 'flex';
            }
            
            if (turnBasedMode) {
                isPlayerTurn = true;
                playerActionTaken = false;
                playerMovedThisTurn = false;
                cpuActionInProgress = false;
                turnCounter = halfTurnCounter = 0;
                Object.keys(stepsTakenThisTurn).forEach(k => { stepsTakenThisTurn[k] = 0; actionTakenThisTurn[k] = false; });
                
                // Clear persistent multi-select orders when switching to turn-based mode
                multiOrders.clear();
                
                // Also disable multi-select mode if it was active
                if (multiSelectMode) {
                    multiSelectMode = false;
                    if (multiSelectBtn) multiSelectBtn.classList.remove('active');
                    selectedUnits.clear();
                    updateUnitFooterSelection();
                }
            }
        });
        
        endTurnBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); endPlayerTurn(); });
        endTurnBtn.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); endPlayerTurn(); });
    }

    function endPlayerTurn() {
        if (!turnBasedMode) return;
        
        // In multiplayer, use the multiplayer end turn flow (works for both blue and red)
        if (multiplayerEnabled) {
            if (!isLocalTurn()) return;
            endLocalTurnMultiplayer();
            return;
        }
        
        // Singleplayer: require isPlayerTurn (blue's turn)
        if (!isPlayerTurn) return;
        
        // Singleplayer flow
        isPlayerTurn = false;
        playerActionTaken = playerMovedThisTurn = false;
        halfTurnCounter++;
        resetPlayerStepsToMax();
        resetCPUSteps();
        
        // Play turn end sound
        SoundManager.playTurnEnd();
        
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) { endTurnBtn.textContent = 'CPU Turn...'; endTurnBtn.classList.add('disabled'); }
        
        cpuActionInProgress = false;
        executeCPUTurn();
    }
    
    // ============ MULTIPLAYER END TURN ============
    function endLocalTurnMultiplayer() {
        if (!turnBasedMode || !multiplayerEnabled) return;
        if (!isLocalTurn()) return;
        if (applyingRemoteSnapshot) return;
        
        // Commit all movement to final positions before snapshot
        // (This is now handled inside publishMultiplayerSnapshot via commitAllMovementForMultiplayerSnapshot)
        
        // Clear selection highlights
        selectedUnits.clear();
        clearMoveRangeOverlays();
        
        // Clear destination marker
        if (typeof destinationMarker !== 'undefined' && destinationMarker) {
            destinationMarker.visible = false;
        }
        
        // Toggle turn
        isPlayerTurn = !isPlayerTurn;
        halfTurnCounter++;
        playerActionTaken = false;
        playerMovedThisTurn = false;
        
        // Reset steps for the side that will act next
        if (isPlayerTurn) {
            // Blue's turn next
            resetPlayerSteps();
        } else {
            // Red's turn next
            resetCPUSteps();
        }
        
        // Play turn end sound
        SoundManager.playTurnEnd();
        
        // Publish snapshot to GunDB
        publishMultiplayerSnapshot();
        
        // Update UI
        updateMpEndTurnButton();
        
        // Show/hide movement range
        if (isLocalTurn()) {
            showMoveRangeForControlled();
        } else {
            clearMoveRangeOverlays();
        }
    }

    // executeMerchantPhase is no longer needed - merchants now move during CPU turn
    // Keeping function stub for any potential external calls
    function executeMerchantPhase() {
        // Merchants now move during CPU turn, not in a separate phase
        endCPUTurn();
    }

    function executeCPUTurn() {
        if (!turnBasedMode || isPlayerTurn) return;
        
        // In multiplayer, BOTH sides are human-controlled - do NOT run CPU AI at all
        // Only skip CPU if there's an actual active MP session (stateRef and mpGameId exist)
        if (multiplayerEnabled && stateRef && mpGameId) {
            console.log('[MP] executeCPUTurn blocked - both sides are human in multiplayer');
            // Do not auto-end turn or do anything - wait for remote player's input via snapshot
            return;
        }
        
        const cpuCharacters = allUnits.filter(({ entity }) => isOnRedTeam(entity)).map(({ entity, key }) => ({ entity, key }));
        if (cpuCharacters.length === 0) { 
            // No CPU units, end CPU turn directly (merchants move during CPU units' turns)
            endCPUTurn();
            return; 
        }
        
        // Start merchant moves at the beginning of CPU turn (they move during CPU turn, not after)
        merchantMovesRemaining = merchant ? MERCHANT_MOVES_PER_TURN : 0;
        naiMovesRemaining = naiMerchant ? MERCHANT_MOVES_PER_TURN : 0;
        
        let currentIndex = 0;
        function processNextCPU() {
            if (currentIndex >= cpuCharacters.length) { 
                // After all CPU units are done, wait for merchants to finish then end turn
                waitForMerchantsThenEndCPUTurn();
                return; 
            }
            const cpuChar = cpuCharacters[currentIndex++];
            
            // Execute a merchant step alongside CPU unit (merchants move DURING CPU turn)
            executeMerchantStepNonBlocking();
            
            executeSingleCPUCharacterTurn(cpuChar, (fast) => setTimeout(processNextCPU, fast ? 0 : 100));
        }
        setTimeout(processNextCPU, 50);
    }
    
    // Execute merchant step without blocking (non-recursive, for concurrent movement)
    function executeMerchantStepNonBlocking() {
        // Wait for any hopping to finish before starting new hop
        if ((merchant && merchant.isHopping) || (naiMerchant && naiMerchant.isHopping)) {
            return; // Will be called again on next CPU unit
        }
        
        // Move Roo if has moves remaining
        if (merchant && merchantMovesRemaining > 0) {
            const bestMove = findMerchantBestMoveFor(merchant);
            if (bestMove) {
                startMerchantHopFor(merchant, merchant.face, merchant.u, merchant.v, bestMove.face, bestMove.u, bestMove.v);
                merchantMovesRemaining--;
            } else {
                merchantMovesRemaining = 0;
            }
        }
        
        // Move Nai if has moves remaining
        if (naiMerchant && naiMovesRemaining > 0) {
            const bestMove = findMerchantBestMoveFor(naiMerchant);
            if (bestMove) {
                startMerchantHopFor(naiMerchant, naiMerchant.face, naiMerchant.u, naiMerchant.v, bestMove.face, bestMove.u, bestMove.v);
                naiMovesRemaining--;
            } else {
                naiMovesRemaining = 0;
            }
        }
    }
    
    // Wait for merchants to finish their hops then end CPU turn
    function waitForMerchantsThenEndCPUTurn() {
        // Fast-path: no merchants at all, end immediately
        if (!merchant && !naiMerchant) {
            endCPUTurn();
            return;
        }
        
        // Fast-path: no remaining moves and no active hops, end immediately
        if (merchantMovesRemaining <= 0 && naiMovesRemaining <= 0 &&
            !(merchant && merchant.isHopping) && !(naiMerchant && naiMerchant.isHopping)) {
            endCPUTurn();
            return;
        }
        
        const checkMerchantsDoneInterval = setInterval(() => {
            if (checkMerchantsDone()) {
                clearInterval(checkMerchantsDoneInterval);
                setTimeout(endCPUTurn, 100);
            }
        }, 100);
        
        // Timeout safety
        setTimeout(() => {
            clearInterval(checkMerchantsDoneInterval);
            merchantMovesRemaining = 0;
            naiMovesRemaining = 0;
            endCPUTurn();
        }, 5000);
    }

    function executeSingleCPUCharacterTurn(cpuChar, onComplete) {
        const entity = cpuChar.entity;
        const key = cpuChar.key;
        let completed = false;
        let checkComplete = null;
        let completionDelay = null;
        let movementWatchdog = null;

        function finishOnce(fast) {
            if (completed) return;
            completed = true;
            if (checkComplete !== null) clearInterval(checkComplete);
            if (completionDelay !== null) clearTimeout(completionDelay);
            if (movementWatchdog !== null) clearTimeout(movementWatchdog);
            onComplete(fast);
        }

        function abortMovementAtLegalTile() {
            if (entity.isHopping) {
                commitCanonicalUnitPosition(entity, entity.hopEndFace, entity.hopEndU, entity.hopEndV);
            } else {
                commitCanonicalUnitPosition(entity, entity.face, entity.u, entity.v);
            }
            entity.isNavigating = false;
            entity.navigationPath = null;
            entity.navigationPathIndex = 0;
            entity.isHopping = false;
            entity.hopProgress = 0;
            entity.isMoving = false;
        }
        
        if (actionTakenThisTurn[key]) {
            finishOnce(true);
            return;
        }
        
        pickRandomUnitDestination(entity, key, false);
        
        // Helper function to perform actions (shoot/heal/melee/push/create)
        function performActions() {
            if (!actionTakenThisTurn[key]) {
                if (entity.unitClass.canShootProjectiles) {
                    tryUnitShootTurnBased(entity, key, false);
                } else if (entity.unitClass.canHealAllies) {
                    tryUnitHealTurnBased(entity, key, false);
                } else if (entity.unitClass.canMeleeAttack) {
                    // AI_DIFFICULTY: at max, always melee attack (skip cube pushing detour)
                    const meleeChance = 0.6 + 0.4 * AI_DIFFICULTY;
                    if (Math.random() < meleeChance) tryUnitMeleeAttackTurnBased(entity, key, false);
                    else tryUnitPushCubeTurnBased(entity, key);
                } else if (entity.unitClass.canCreateCubes) {
                    tryUnitCreateCubeTurnBased(entity, key);
                }
            }
        }
        
        // Fast-path: if unit didn't start any movement, perform action immediately and skip wait
        if (!entity.isNavigating && !entity.isHopping) {
            performActions();
            finishOnce(true);
            return;
        }
        
        // Movement path: poll for navigation to finish, then perform actions
        // Stall detection: if unit is navigating but not moving, treat as done
        let lastFace = entity.face;
        let lastU = entity.u;
        let lastV = entity.v;
        let stallTime = 0;
        const STALL_THRESHOLD = 300; // 0.3 seconds
        const CHECK_INTERVAL = 100;
        
        checkComplete = setInterval(() => {
            if (!entity.isNavigating && !entity.isHopping) {
                clearInterval(checkComplete);
                checkComplete = null;
                performActions();
                completionDelay = setTimeout(() => finishOnce(false), 100);
                return;
            }
            
            // Stall detection: unit is navigating but not hopping and position hasn't changed
            if (!entity.isHopping && entity.isNavigating) {
                if (entity.face === lastFace && entity.u === lastU && entity.v === lastV) {
                    stallTime += CHECK_INTERVAL;
                    if (stallTime >= STALL_THRESHOLD) {
                        // Unit is stalled (blocked), treat as done
                        abortMovementAtLegalTile();
                        performActions();
                        finishOnce(true);
                        return;
                    }
                } else {
                    // Unit moved, reset stall timer
                    lastFace = entity.face;
                    lastU = entity.u;
                    lastV = entity.v;
                    stallTime = 0;
                }
            } else {
                // Unit is hopping, reset stall timer
                stallTime = 0;
            }
        }, CHECK_INTERVAL);
        
        // Safety watchdog: never advance the turn with an unresolved hop. If movement
        // cannot settle normally, abort it onto a legal canonical tile first.
        movementWatchdog = setTimeout(() => {
            abortMovementAtLegalTile();
            performActions();
            finishOnce(false);
        }, 5000);
    }
    
    // Turn-based versions now just call the unified functions (which check actionTakenThisTurn)
    function tryUnitShootTurnBased(entity, key, isBlue) { tryUnitShoot(entity, isBlue); }
    function tryUnitMeleeAttackTurnBased(entity, key, isBlue) { tryUnitMeleeAttack(entity, isBlue); }
    function tryUnitPushCubeTurnBased(entity, key) { tryUnitPushCube(entity); }
    function tryUnitHealTurnBased(entity, key, isBlue) { tryUnitHeal(entity, isBlue); }
    
    function tryUnitCreateCubeTurnBased(entity, key) {
        if (actionTakenThisTurn[key]) return;
        const eU = Math.round(entity.u), eV = Math.round(entity.v);
        
        for (const [du, dv] of [[0,1], [0,-1], [1,0], [-1,0]]) {
            const tU = eU + du, tV = eV + dv;
            if (tU < MIN_TILE_COORD || tU > MAX_TILE_COORD || tV < MIN_TILE_COORD || tV > MAX_TILE_COORD) continue;
            if (hasBuildingCube(entity.face, tU, tV) || isTileOccupiedBySprite(entity.face, tU, tV, null)) continue;
            createWizardCube(entity.face, tU, tV);
            actionTakenThisTurn[key] = true;
            return;
        }
    }

    function endCPUTurn() {
        if (!turnBasedMode) return;
        isPlayerTurn = true;
        playerActionTaken = playerMovedThisTurn = false;
        halfTurnCounter++;
        turnCounter++;
        resetCPUStepsToMax();
        resetPlayerSteps();
        
        // Play turn end sound
        SoundManager.playTurnEnd();
        
        const endTurnBtn = document.getElementById('end-turn-btn');
        if (endTurnBtn) { endTurnBtn.textContent = 'End Turn'; endTurnBtn.classList.remove('disabled'); }
        
        // Show movement range for controlled unit at start of player turn
        showMoveRangeForControlled();
        
        // Persist only at stable player-turn boundaries for Continue support.
        saveSingleplayerSnapshot('cpu-turn-complete');
    }

    function canPlayerAct() {
        if (!turnBasedMode) return true;
        if (applyingRemoteSnapshot) return false;
        // In multiplayer, acting is based on isLocalTurn()
        if (multiplayerEnabled) {
            if (!isLocalTurn()) return false;
        } else {
            // Singleplayer: only act during player turn
            if (!isPlayerTurn) return false;
        }
        return !actionTakenThisTurn[controlledCharacter];
    }

    function markActionTaken() {
        if (!turnBasedMode) return;
        actionTakenThisTurn[controlledCharacter] = true;
        playerActionTaken = true;
    }

    function canControlledCharacterMove() {
        if (!turnBasedMode) return true;
        if (applyingRemoteSnapshot) return false;
        // In multiplayer, moving is based on isLocalTurn()
        if (multiplayerEnabled) {
            if (!isLocalTurn()) return false;
        } else {
            // Singleplayer: only move during player turn
            if (!isPlayerTurn) return false;
        }
        const limit = MOVEMENT_LIMITS[controlledCharacter];
        const steps = stepsTakenThisTurn[controlledCharacter];
        if (limit === undefined || steps === undefined) return true;
        return steps < limit;
    }

    function getRemainingSteps() {
        if (!turnBasedMode) return Infinity;
        const limit = MOVEMENT_LIMITS[controlledCharacter];
        const steps = stepsTakenThisTurn[controlledCharacter];
        if (limit === undefined || steps === undefined) {
            const entity = getControlledEntity();
            return entity ? getMovementLimitForClass(entity.unitClass) : 7;
        }
        return Math.max(0, limit - steps);
    }

    function incrementSteps(charKey) {
        if (turnBasedMode) {
            if (stepsTakenThisTurn[charKey] === undefined) stepsTakenThisTurn[charKey] = 0;
            stepsTakenThisTurn[charKey]++;
        }
    }

    function resetTeamSteps(isBlue, resetActions = true) {
        allUnits.filter(({ entity }) => isBlue ? isOnBlueTeam(entity) : isOnRedTeam(entity)).forEach(({ key }) => {
            stepsTakenThisTurn[key] = 0;
            if (resetActions) actionTakenThisTurn[key] = false;
        });
    }

    function resetPlayerSteps() { resetTeamSteps(true); }
    function resetCPUSteps() { resetTeamSteps(false); }
    function resetPlayerStepsToMax() { resetTeamSteps(true, false); }
    function resetCPUStepsToMax() { resetTeamSteps(false, false); }

    // Check if we should advance dialog on viewport click (only for "Next" button dialogs)
    function tryAdvanceDialogOnClick() {
        // Block dialog advancement while splash screen is visible
        if (!splashFadeTriggered) return false;
        
        if (levelCompletePhase !== 'dialog') return false;
        if (dialogState.isShowingOptions) return false; // Options require explicit button click
        
        // Handle level 0 intro dialog with fallback
        if (level0IntroActive && currentLevel === 0) {
            // Check if we're using fallback dialog
            if (!dialogState.dialogData || !dialogState.dialogData.nodes) {
                level0DialogIndex++;
                showLevel0FallbackDialog();
                return true;
            }
        }
        
        // Check if there are any dialog balloons (that aren't options or continue)
        const hasDialogBalloon = dialogState.dialogBalloons.some(({ element }) => {
            return element && !element.querySelector('.dialog-options') && !element.querySelector('.dialog-continue-btn');
        });
        
        if (hasDialogBalloon) {
            // Advance to next dialog line (click anywhere to continue)
            dialogState.currentLineIndex++;
            dialogState.isShowingOptions = false;
            showCurrentDialogLine();
            return true;
        }
        
        return false;
    }
    
    function setupTapNavigation() {
        const canvas = renderer.domElement;
        let tapStart = { x: 0, y: 0, time: 0 };
        let isTap = false;
        
        canvas.addEventListener('mousedown', (e) => { tapStart = { x: e.clientX, y: e.clientY, time: Date.now() }; isTap = true; });
        canvas.addEventListener('mousemove', (e) => {
            if (isTap && Math.sqrt((e.clientX - tapStart.x) ** 2 + (e.clientY - tapStart.y) ** 2) > 10) isTap = false;
        });
        canvas.addEventListener('mouseup', (e) => { 
            if (isTap && Date.now() - tapStart.time < 300) {
                // Try to advance dialog first, otherwise handle as tile click
                if (!tryAdvanceDialogOnClick()) {
                    handleTileClick(e);
                }
            }
            isTap = false; 
        });
        
        canvas.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) {
                isTap = false;
                return;
            }
            const touch = e.touches[0];
            const switchBtn = document.getElementById('switch-character-btn');
            if (switchBtn) {
                const btnRect = switchBtn.getBoundingClientRect();
                if (touch.clientX >= btnRect.left && touch.clientX <= btnRect.right && touch.clientY >= btnRect.top && touch.clientY <= btnRect.bottom) return;
            }
            tapStart = { x: touch.clientX, y: touch.clientY, time: Date.now() };
            isTap = true;
        }, { passive: true });
        
        canvas.addEventListener('touchend', (e) => {
            if (e.changedTouches.length !== 1) {
                isTap = false;
                return;
            }
            const elapsed = Date.now() - tapStart.time;
            const touch = e.changedTouches[0];
            const dist = Math.sqrt((touch.clientX - tapStart.x) ** 2 + (touch.clientY - tapStart.y) ** 2);
            
            if (!isTap || elapsed >= 300 || dist >= 20) { isTap = false; return; }
            isTap = false;
            
            const now = Date.now();
            const doubleTapDist = Math.sqrt((touch.clientX - doubleTapState.lastTapX) ** 2 + (touch.clientY - doubleTapState.lastTapY) ** 2);
            
            if (now - doubleTapState.lastTapTime < 300 && doubleTapDist < 30) {
                if (doubleTapState.pendingTapTimeout) { clearTimeout(doubleTapState.pendingTapTimeout); doubleTapState.pendingTapTimeout = null; doubleTapState.pendingTapEvent = null; }
                doubleTapState.lastTapTime = doubleTapState.lastTapX = doubleTapState.lastTapY = 0;
                handleDoubleClick({ clientX: touch.clientX, clientY: touch.clientY });
            } else {
                doubleTapState.lastTapTime = now;
                doubleTapState.lastTapX = touch.clientX;
                doubleTapState.lastTapY = touch.clientY;
                if (doubleTapState.pendingTapTimeout) clearTimeout(doubleTapState.pendingTapTimeout);
                doubleTapState.pendingTapEvent = { clientX: touch.clientX, clientY: touch.clientY };
                doubleTapState.pendingTapTimeout = setTimeout(() => {
                    if (doubleTapState.pendingTapEvent) { 
                        // Try to advance dialog first, otherwise handle as tile click
                        if (!tryAdvanceDialogOnClick()) {
                            handleTileClick(doubleTapState.pendingTapEvent); 
                        }
                        doubleTapState.pendingTapEvent = null; 
                    }
                    doubleTapState.pendingTapTimeout = null;
                }, 300);
            }
        });
    }

    function setupCubeRotation() {
        const canvas = renderer.domElement;
        // Resume audio context on first user interaction
        canvas.addEventListener('mousedown', () => SoundManager.resume(), { once: true });
        canvas.addEventListener('touchstart', () => SoundManager.resume(), { once: true });
        canvas.addEventListener('mousedown', onDragStart);
        canvas.addEventListener('mousemove', onDragMove);
        canvas.addEventListener('mouseup', onDragEnd);
        canvas.addEventListener('mouseleave', onDragEnd);
        canvas.addEventListener('touchstart', onTouchDragStart, { passive: false });
        canvas.addEventListener('touchmove', onTouchDragMove, { passive: false });
        canvas.addEventListener('touchend', onTouchDragEnd);
        canvas.addEventListener('touchcancel', onTouchDragEnd);
    }

    function onDragStart(e) {
        // Block input while splash screen is visible
        if (!splashFadeTriggered) return;
        
        // Record start position for intent detection
        inputArbiter.pointerDown = true;
        inputArbiter.pointerStartX = e.clientX;
        inputArbiter.pointerStartY = e.clientY;
        inputArbiter.pointerStartTime = Date.now();
        inputArbiter.isDragConfirmed = false;
        inputArbiter.currentIntent = 'none';
        
        // Don't immediately start dragging - wait for movement threshold
        cubeRotation.previousX = e.clientX;
        cubeRotation.previousY = e.clientY;
    }
    
    function onDragMove(e) {
        if (!inputArbiter.pointerDown) return;
        
        // Calculate movement from start
        const dx = e.clientX - inputArbiter.pointerStartX;
        const dy = e.clientY - inputArbiter.pointerStartY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        // If we haven't confirmed drag intent yet, check threshold
        if (!inputArbiter.isDragConfirmed) {
            if (dist > inputArbiter.TAP_MOVE_THRESHOLD) {
                // Check if camera is locked - if so, reject the drag entirely
                if (inputArbiter.isCameraLocked()) {
                    inputArbiter.currentIntent = 'none';
                    return;
                }
                inputArbiter.isDragConfirmed = true;
                inputArbiter.currentIntent = 'camera';
                cubeRotation.isDragging = true;
            } else {
                return; // Not enough movement yet
            }
        }
        
        // Camera is locked - don't rotate
        if (inputArbiter.isCameraLocked()) {
            return;
        }
        
        if (!cubeRotation.isDragging) return;
        rotateCube(e.clientX - cubeRotation.previousX, e.clientY - cubeRotation.previousY);
        cubeRotation.previousX = e.clientX;
        cubeRotation.previousY = e.clientY;
    }
    
    function onDragEnd() {
        cubeRotation.isDragging = false;
        inputArbiter.pointerDown = false;
        inputArbiter.isDragConfirmed = false;
        inputArbiter.currentIntent = 'none';
    }

    function getTouchDistance(touches) {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function onTouchDragStart(e) {
        // Block input while splash screen is visible
        if (!splashFadeTriggered) {
            e.preventDefault();
            return;
        }
        
        // Handle pinch-zoom (two fingers)
        if (e.touches.length === 2) {
            // Check camera lock before allowing pinch
            if (inputArbiter.isCameraLocked()) {
                e.preventDefault();
                return;
            }
            cubeRotation.isDragging = false; // Cancel rotation if transitioning to pinch
            pinchZoom.active = true;
            pinchZoom.initialDistance = getTouchDistance(e.touches);
            pinchZoom.previousDistance = pinchZoom.initialDistance;
            pinchZoom.initialFOV = camera.fov;
            const center = getTouchCenter(e.touches);
            pinchZoom.initialCenterX = center.x;
            pinchZoom.initialCenterY = center.y;
            pinchZoom.previousCenterX = center.x;
            pinchZoom.previousCenterY = center.y;
            inputArbiter.pointerDown = false;
            inputArbiter.isDragConfirmed = false;
            inputArbiter.currentIntent = 'camera';
            e.preventDefault();
            return;
        }
        
        // Single finger - record start for intent detection
        const touch = e.touches[0];
        const switchBtn = document.getElementById('switch-character-btn');
        if (switchBtn) {
            const btnRect = switchBtn.getBoundingClientRect();
            if (touch.clientX >= btnRect.left && touch.clientX <= btnRect.right && touch.clientY >= btnRect.top && touch.clientY <= btnRect.bottom) return;
        }
        
        // Record start position for intent detection (same as mouse)
        inputArbiter.pointerDown = true;
        inputArbiter.pointerStartX = touch.clientX;
        inputArbiter.pointerStartY = touch.clientY;
        inputArbiter.pointerStartTime = Date.now();
        inputArbiter.isDragConfirmed = false;
        inputArbiter.currentIntent = 'none';
        
        cubeRotation.previousX = touch.clientX;
        cubeRotation.previousY = touch.clientY;
        e.preventDefault();
    }
    
    function onTouchDragMove(e) {
        // Handle pinch-zoom (two fingers)
        if (e.touches.length === 2 && pinchZoom.active) {
            // Check camera lock
            if (inputArbiter.isCameraLocked()) {
                e.preventDefault();
                return;
            }
            const center = getTouchCenter(e.touches);
            const deltaCenterX = center.x - pinchZoom.previousCenterX;
            const deltaCenterY = center.y - pinchZoom.previousCenterY;
            panCameraByScreenDelta(deltaCenterX, deltaCenterY);
            pinchZoom.previousCenterX = center.x;
            pinchZoom.previousCenterY = center.y;

            const currentDistance = getTouchDistance(e.touches);
            const scale = pinchZoom.initialDistance / currentDistance;
            const newFOV = pinchZoom.initialFOV * scale;
            camera.fov = Math.max(pinchZoom.minFOV, Math.min(pinchZoom.maxFOV, newFOV));
            camera.updateProjectionMatrix();
            e.preventDefault();
            return;
        }
        
        // If we were pinching but now only have one finger, stop
        if (pinchZoom.active && e.touches.length < 2) {
            pinchZoom.active = false;
            return;
        }
        
        // Single finger - check intent before rotating
        if (!inputArbiter.pointerDown) return;
        const touch = e.touches[0];
        
        // Calculate movement from start
        const dx = touch.clientX - inputArbiter.pointerStartX;
        const dy = touch.clientY - inputArbiter.pointerStartY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        // If we haven't confirmed drag intent yet, check threshold
        if (!inputArbiter.isDragConfirmed) {
            if (dist > inputArbiter.TAP_MOVE_THRESHOLD) {
                // Check if camera is locked - if so, reject the drag entirely
                if (inputArbiter.isCameraLocked()) {
                    inputArbiter.currentIntent = 'none';
                    e.preventDefault();
                    return;
                }
                inputArbiter.isDragConfirmed = true;
                inputArbiter.currentIntent = 'camera';
                cubeRotation.isDragging = true;
            } else {
                e.preventDefault();
                return; // Not enough movement yet
            }
        }
        
        // Camera is locked - don't rotate
        if (inputArbiter.isCameraLocked()) {
            e.preventDefault();
            return;
        }
        
        if (!cubeRotation.isDragging) {
            e.preventDefault();
            return;
        }
        rotateCube(touch.clientX - cubeRotation.previousX, touch.clientY - cubeRotation.previousY);
        cubeRotation.previousX = touch.clientX;
        cubeRotation.previousY = touch.clientY;
        e.preventDefault();
    }
    
    function onTouchDragEnd(e) { 
        // If all fingers lifted, end both states
        if (e.touches.length === 0) {
            cubeRotation.isDragging = false;
            pinchZoom.active = false;
            inputArbiter.pointerDown = false;
            inputArbiter.isDragConfirmed = false;
            inputArbiter.currentIntent = 'none';
        }
        // If one finger still down after pinch, don't start rotation
        else if (e.touches.length === 1 && pinchZoom.active) {
            pinchZoom.active = false;
            inputArbiter.pointerDown = false;
            inputArbiter.isDragConfirmed = false;
            inputArbiter.currentIntent = 'none';
            // Don't start rotation - require a fresh touch
        }
    }

    // Cached vectors for rotateCube to avoid per-drag allocations
    const _rotateCubeRight = new THREE.Vector3();
    const _rotateCubeUp = new THREE.Vector3();
    const _rotateCubeTemp = new THREE.Vector3();
    const _rotateCubeQuatUp = new THREE.Quaternion();
    const _rotateCubeQuatRight = new THREE.Quaternion();
    
    function rotateCube(deltaX, deltaY) {
        const rotationSpeed = 0.005;
        camera.matrixWorld.extractBasis(_rotateCubeRight, _rotateCubeUp, _rotateCubeTemp);
        
        _rotateCubeQuatUp.setFromAxisAngle(_rotateCubeUp, deltaX * rotationSpeed);
        _rotateCubeQuatRight.setFromAxisAngle(_rotateCubeRight, deltaY * rotationSpeed);
        
        cubeGroup.quaternion.premultiply(_rotateCubeQuatUp.multiply(_rotateCubeQuatRight));
    }

    // init() is now called after preload completes (see AssetPreloader.preloadAll())
})();
