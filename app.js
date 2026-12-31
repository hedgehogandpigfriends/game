// Supabase Configuration
window.__SUPABASE_URL = "https://lscharbklfuywzdvulkl.supabase.co";

// Fanfare sound for multiplayer turn end
let fanfareAudio = null;

// Background music
let backgroundMusic = null;
let backgroundMusicStarted = false;

function preloadBackgroundMusic() {
    backgroundMusic = new Audio('https://decentricity.github.io/flipsidemusic.mp3');
    backgroundMusic.loop = true;
    backgroundMusic.volume = 0.5;
    backgroundMusic.preload = 'auto';
    // Force the browser to start loading
    backgroundMusic.load();
}

function startBackgroundMusic() {
    if (backgroundMusicStarted || !backgroundMusic) return;
    
    backgroundMusic.play().then(() => {
        backgroundMusicStarted = true;
    }).catch((e) => {
        console.log('Background music autoplay blocked, will retry on next interaction:', e);
        // Set up a one-time click handler to start music if autoplay was blocked
        const startOnInteraction = () => {
            if (!backgroundMusicStarted && backgroundMusic) {
                backgroundMusic.play().then(() => {
                    backgroundMusicStarted = true;
                }).catch(() => {});
            }
            document.removeEventListener('click', startOnInteraction);
            document.removeEventListener('touchstart', startOnInteraction);
        };
        document.addEventListener('click', startOnInteraction, { once: true });
        document.addEventListener('touchstart', startOnInteraction, { once: true });
    });
}

function initFanfareSound() {
    // Create a simple fanfare using Web Audio API
    fanfareAudio = {
        play: function() {
            try {
                const audioContext = new (window.AudioContext || window.webkitAudioContext)();
                const now = audioContext.currentTime;
                
                // Play a quick triumphant chord progression
                const notes = [
                    { freq: 523.25, start: 0, duration: 0.15 },     // C5
                    { freq: 659.25, start: 0.08, duration: 0.15 },  // E5
                    { freq: 783.99, start: 0.16, duration: 0.2 },   // G5
                    { freq: 1046.50, start: 0.24, duration: 0.3 }   // C6
                ];
                
                notes.forEach(note => {
                    const oscillator = audioContext.createOscillator();
                    const gainNode = audioContext.createGain();
                    
                    oscillator.connect(gainNode);
                    gainNode.connect(audioContext.destination);
                    
                    oscillator.type = 'triangle';
                    oscillator.frequency.value = note.freq;
                    
                    gainNode.gain.setValueAtTime(0, now + note.start);
                    gainNode.gain.linearRampToValueAtTime(0.15, now + note.start + 0.02);
                    gainNode.gain.linearRampToValueAtTime(0, now + note.start + note.duration);
                    
                    oscillator.start(now + note.start);
                    oscillator.stop(now + note.start + note.duration + 0.1);
                });
            } catch (e) {
                console.log('Could not play fanfare:', e);
            }
        }
    };
}

function playTurnEndFanfare() {
    if (fanfareAudio) {
        fanfareAudio.play();
    }
}
window.__SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxzY2hhcmJrbGZ1eXd6ZHZ1bGtsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY2ODQ0NzgsImV4cCI6MjA4MjI2MDQ3OH0.GAkZ3TzDeRRyU9CtUDdY7tQe3qFMpmsr7IHVkqJ0M2U";

// Supabase client (initialized after DOM ready)
let sb = null;

// Instructions Overlay State
let overlayActive = false;
let overlayPage = 1;

// Global overlay handlers
let overlayPointerHandler = null;
let overlayTouchHandler = null;

// Debug overlay visibility state
let debugOverlayVisible = false;

// Cheat mode state (dev only)
let logoClickCount = 0;
let lastLogoClickTime = 0;

function initInstructionsOverlay() {
    const overlay = document.getElementById('instructions-overlay');
    const page1 = document.getElementById('instructions-page-1');
    const page2 = document.getElementById('instructions-page-2');
    
    // Start hidden
    overlay.classList.add('hidden');
    overlayActive = false;
    
    // Add click handler to logo for cheat mode and debug overlay
    const logo = document.getElementById('game-logo');
    if (logo) {
        logo.style.cursor = 'pointer';
        logo.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleLogoClick();
        });
    }
    
    // Create global handlers that prevent all events from reaching the game
    overlayPointerHandler = function(e) {
        if (!overlayActive) return;
        
        e.preventDefault();
        e.stopPropagation();
        
        advanceOverlay();
    };
    
    overlayTouchHandler = function(e) {
        if (!overlayActive) return;
        
        e.preventDefault();
        e.stopPropagation();
        
        advanceOverlay();
    };
    
    function advanceOverlay() {
        if (overlayPage === 1) {
            // Page 1 -> Page 2
            page1.style.display = 'none';
            page2.style.display = 'block';
            overlayPage = 2;
        } else if (overlayPage === 2) {
            // Page 2 -> Close overlay (don't start new game)
            closeInstructions();
        }
    }
}

function showInstructions() {
    const overlay = document.getElementById('instructions-overlay');
    const page1 = document.getElementById('instructions-page-1');
    const page2 = document.getElementById('instructions-page-2');
    
    // Reset to page 1
    page1.style.display = 'block';
    page2.style.display = 'none';
    overlayPage = 1;
    
    // Show overlay
    overlay.classList.remove('hidden');
    overlayActive = true;
    
    // Attach global handlers in capture phase
    window.addEventListener('pointerdown', overlayPointerHandler, { capture: true });
    window.addEventListener('touchstart', overlayTouchHandler, { capture: true, passive: false });
}

function closeInstructions() {
    const overlay = document.getElementById('instructions-overlay');
    
    overlay.classList.add('hidden');
    overlayActive = false;
    
    // Remove global handlers
    window.removeEventListener('pointerdown', overlayPointerHandler, { capture: true });
    window.removeEventListener('touchstart', overlayTouchHandler, { capture: true });
}

// Handle logo click - cheat mode detection and debug overlay toggle
function handleLogoClick() {
    const now = Date.now();
    
    // Reset counter if more than 2 seconds since last click
    if (now - lastLogoClickTime > 2000) {
        logoClickCount = 0;
    }
    
    lastLogoClickTime = now;
    logoClickCount++;
    
    // Check for cheat mode activation (7 clicks) - only allowed in Story Mode
    if (logoClickCount === 7) {
        if (selectedGameMode === 'story') {
            activateCheatMode();
        } else {
            logEvent('Cheat mode is only available in Story Mode!');
        }
        logoClickCount = 0; // Reset after activation attempt
        return;
    }
    
    // Normal behavior: toggle debug overlay on single click (if not building up to cheat)
    // Only toggle debug if this is a fresh click (not part of a rapid sequence)
    if (logoClickCount === 1) {
        // Delay the debug toggle slightly to see if more clicks are coming
        setTimeout(() => {
            if (logoClickCount === 1 && Date.now() - lastLogoClickTime >= 400) {
                toggleDebugOverlay();
            }
        }, 400);
    }
}

// Activate cheat mode - switch all units to blue and trigger win condition
function activateCheatMode() {
    if (gameState.gameOver || gameState.isAnimating) return;
    
    logEvent('🍓 CHEAT MODE ACTIVATED - ALL UNITS TO BLUE! 🍓', 'victory');
    
    // Find all non-blue units and flip them to blue
    const unitsToFlip = gameState.units.filter(u => u.team !== 'blue');
    
    unitsToFlip.forEach(unit => {
        const oldTeam = unit.team;
        unit.team = 'blue';
        unit.hp = unit.maxHP; // Restore to full HP
        
        // Play flip VFX
        VFXManager.spawnFlipFX(unit.mesh, oldTeam, 'blue');
        displayFlipPhrase(unit);
        
        // Update visual representation
        disposeObject3D(unit.mesh);
        
        const newColor = inkColors.blue;
        let newMesh;
        
        if (unit.className === 'rogue') {
            newMesh = createRogueSprite(newColor, unit.isRoguePig);
            const onWall = isWall(unit.gridX, unit.gridY);
            const tileTopY = onWall ? WALL_HEIGHT : 0.0;
            newMesh.position.set(unit.gridX + 0.5, tileTopY + 0.01, unit.gridY + 0.5);
        } else if (unit.className === 'tank') {
            newMesh = createTankSprite(newColor, unit.tankGender, unit.isBoarbarian);
            newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
        } else if (unit.className === 'wizard') {
            newMesh = createWizardSprite(newColor, unit.wizardGender, unit.isHedgeyWizard);
            newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
        } else if (unit.className === 'healer') {
            newMesh = createHealerSprite(newColor, unit.healerGender);
            newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
        }
        
        newMesh.castShadow = true;
        newMesh.userData.unitId = unit.id;
        if (newMesh.userData.baseSprite) {
            newMesh.userData.baseSprite.userData.unitId = unit.id;
        }
        if (newMesh.userData.tintSprite) {
            newMesh.userData.tintSprite.userData.unitId = unit.id;
        }
        
        scene.add(newMesh);
        unit.mesh = newMesh;
        
        // Remove old team upgrades and apply blue team upgrades
        removeClassUpgrades(unit);
        applyClassUpgrades(unit);
        
        updateUnitAura(unit, true);
        updateUnitStatusRing(unit);
        updateUnitHealthBar(unit);
    });
    
    // Update UI
    updateUI();
    updateUnitCardsFooter();
    
    // Trigger game over check - this will handle the win condition properly
    // (arcade: board doubles, story: town spawns, multiplayer: win dialog + board doubling)
    safeTimeout(() => checkGameOver(), 500);
}

// Toggle debug overlay visibility
function toggleDebugOverlay() {
    const el = document.getElementById('mp-debug');
    if (!el) return;
    
    debugOverlayVisible = !debugOverlayVisible;
    
    if (debugOverlayVisible) {
        el.style.display = 'block';
    } else {
        el.style.display = 'none';
    }
}

// Wizard Names
let wizardNames = {
    male: [],
    female: [],
    unisex: []
};
let wizardNameIndex = 0;

// Tank Names
let tankNames = {
    male: [],
    female: [],
    unisex: []
};
let tankNameIndex = 0;

// Rogue Names
let rogueNames = [];

// Healer Names
let healerNames = {
    male: [],
    female: [],
    unisex: []
};
let healerNameIndex = 0;

// Battle Phrases
let battlePhrases = {
    wizard_battle_phrases: [],
    tank_battle_phrases: [],
    rogue_battle_phrases: [],
    healer_battle_phrases: []
};

// Flip Phrases
let flipPhrases = [];

// Track first wizard created per run
let firstWizardId = null;

// Campfire state for Roam Mode
let roamModeCampfire = null;

// Track first rogue created per run
let firstRogueId = null;

// Track first tank created per run
let firstTankId = null;

// Generic JSON loader
async function loadJsonData(url, fallback, transformer = data => data) {
    try {
        const response = await fetch(url);
        return transformer(await response.json());
    } catch (error) {
        console.error(`Failed to load ${url}:`, error);
        return fallback;
    }
}

async function loadWizardNames() {
    wizardNames = await loadJsonData('https://decentricity.github.io/wizard-names.json',
        { male: ["Aldric", "Alaric", "Alastor"], female: ["Aelia", "Aeliana", "Althea"], unisex: ["Arden", "Ash", "Aspen"] });
}

async function loadTankNames() {
    tankNames = await loadJsonData('https://decentricity.github.io/tank-names.json',
        { male: ["Ragnar", "Bjorn", "Ulf"], female: ["Freydis", "Sigrid", "Astrid"], unisex: ["Rowan", "Raven", "Storm"] });
}

async function loadRogueNames() {
    rogueNames = await loadJsonData('https://decentricity.github.io/rogue-names.json',
        ["Ghost", "Shadow", "Blade", "Whisper", "Cipher"], data => data.codenames || []);
}

async function loadHealerNames() {
    healerNames = await loadJsonData('https://decentricity.github.io/healer-names.json',
        { male: ["Aelric", "Benedicto", "Caspian"], female: ["Alina", "Celeste", "Elena"], unisex: ["River", "Sage", "Phoenix"] });
}

async function loadBattlePhrases() {
    battlePhrases = await loadJsonData('https://decentricity.github.io/phrases.json', {
        wizard_battle_phrases: ["hold fast", "stand firm", "take heart"],
        tank_battle_phrases: ["front and center", "follow my roar", "hold my ale"],
        rogue_battle_phrases: ["stay quiet", "hold breath", "no footsteps"],
        healer_battle_phrases: ["breathe steady", "stay calm", "you are safe"]
    });
}

async function loadFlipPhrases() {
    flipPhrases = await loadJsonData('https://decentricity.github.io/flip-phrases.json',
        ["i am switching", "switching sides now", "new side chosen", "allegiance shifts now", "team swap now"],
        data => data.switch_or_transform_phrases || []);
}

// Generic name getter helper
function getNextGenericName(namesObj, indexRef, categories, fallbackName) {
    const category = categories[indexRef.value % categories.length];
    indexRef.value++;
    const names = namesObj[category];
    if (!names || names.length === 0) return { name: fallbackName, gender: "unisex" };
    return { name: names[Math.floor(Math.random() * names.length)], gender: category };
}

// Name index wrappers for the generic function
const wizardNameIndexRef = { get value() { return wizardNameIndex; }, set value(v) { wizardNameIndex = v; } };
const tankNameIndexRef = { get value() { return tankNameIndex; }, set value(v) { tankNameIndex = v; } };
const healerNameIndexRef = { get value() { return healerNameIndex; }, set value(v) { healerNameIndex = v; } };

function getNextWizardName() { return getNextGenericName(wizardNames, wizardNameIndexRef, ['female', 'unisex', 'male'], "Wizard"); }
function getNextTankName() { return getNextGenericName(tankNames, tankNameIndexRef, ['male', 'female', 'unisex'], "Tank"); }
function getNextHealerName() { return getNextGenericName(healerNames, healerNameIndexRef, ['female', 'unisex', 'male'], "Healer"); }
function getRandomRogueName() { return (!rogueNames || rogueNames.length === 0) ? "Rogue" : rogueNames[Math.floor(Math.random() * rogueNames.length)]; }

// Game Mode: 'arcade', 'story', or 'multiplayer' (null = not selected yet)
let selectedGameMode = null;

// Game State
const gameState = {
    units: [],
    currentTurn: 'blue',
    // Multiplayer state
    isMultiplayer: false,
    playerRole: null, // 'blue' or 'red'
    matchId: null,
    matchToken: null,
    matchSeq: null, // Sequence number for polling sync
    // Multiplayer win/loss tracking
    blueWins: 0,
    blueLosses: 0,
    redWins: 0,
    redLosses: 0,
    round: 1,
    selectedUnit: null,
    actionLog: [],
    eventLog: [],
    gameOver: false,
    showRanges: true,
    selectedAttackType: 'ranged',
    isAnimating: false,
    walls: new Set(),
    wallMeshes: [],
    potions: [],
    maxPotions: 6,
    coins: [],
    books: [],
    teamInventory: {
        coinCount: 0,
        books: [] // Array of {color: string, count: number}
    },
    redTeamInventory: {
        coinCount: 0,
        books: [] // Array of {color: string, count: number}
    },
    inventoryOpen: false,
    lastClickedTile: null,
    lastClickTime: 0,
    pendingMoveTimer: null,
    pendingMove: null,
    boardWidth: 10,
    boardHeight: 10,
    runId: 0,
    stage: 1,
    showHealthBars: true,
    loadingEffects: [],
    activePhrases: [],
    healModeActive: false,
    merchantFrok: null,
    town: null, // Town sprite (single player only)
    classUpgradesBlue: {}, // Track class upgrades for blue team { className: { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 } }
    classUpgradesRed: {} // Track class upgrades for red team { className: { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 } }
};

// Initialize class upgrades for all unit classes
function initClassUpgrades() {
    const classes = ['wizard', 'tank', 'rogue', 'healer'];
    classes.forEach(className => {
        if (!gameState.classUpgradesBlue[className]) {
            gameState.classUpgradesBlue[className] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
        }
        if (!gameState.classUpgradesRed[className]) {
            gameState.classUpgradesRed[className] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
        }
    });
}

// Apply class upgrades to a unit (called when unit is created or flips to a team)
function applyClassUpgrades(unit) {
    const upgrades = unit.team === 'blue' 
        ? gameState.classUpgradesBlue[unit.className]
        : gameState.classUpgradesRed[unit.className];
    if (!upgrades) return;
    
    const baseConfig = unitClasses[unit.className];
    
    // Calculate upgraded stats from base values with multipliers
    const newMaxHP = Math.floor(baseConfig.maxHP * upgrades.maxHpMult);
    const newMeleeDamage = Math.floor(baseConfig.meleeDamage * upgrades.atkMult);
    const newRangedDamage = Math.floor(baseConfig.rangedDamage * upgrades.atkMult);
    
    // Preserve HP ratio when changing maxHP
    const hpRatio = unit.hp / unit.maxHP;
    unit.maxHP = newMaxHP;
    unit.hp = Math.floor(unit.maxHP * hpRatio);
    
    unit.meleeDamage = newMeleeDamage;
    unit.rangedDamage = newRangedDamage;
    
    updateUnitHealthBar(unit);
}

// Remove class upgrades from a unit (called when unit flips teams)
function removeClassUpgrades(unit) {
    const baseConfig = unitClasses[unit.className];
    
    // Revert to base stats
    const hpRatio = unit.hp / unit.maxHP;
    unit.maxHP = baseConfig.maxHP;
    unit.hp = Math.floor(unit.maxHP * hpRatio);
    
    unit.meleeDamage = baseConfig.meleeDamage;
    unit.rangedDamage = baseConfig.rangedDamage;
    
    updateUnitHealthBar(unit);
}

function displayMerchantFrokEffect(units, effectText) {
    if (!units || units.length === 0) return;
    units.forEach(unit => displayPhraseAboveUnit(unit, effectText, 'unit-phrase merchant-frok-effect', 1000));
}

// Phrase display system
let phraseIntervalId = null;

function startPhraseSystem() {
    if (phraseIntervalId) clearInterval(phraseIntervalId);
    (function scheduleNextPhrase() {
        phraseIntervalId = setTimeout(() => { displayRandomPhrase(); scheduleNextPhrase(); }, 3000 + Math.random() * 4000);
    })();
}

function stopPhraseSystem() {
    if (phraseIntervalId) { clearTimeout(phraseIntervalId); phraseIntervalId = null; }
    gameState.activePhrases.forEach(p => { if (p.element?.parentNode) p.element.parentNode.removeChild(p.element); });
    gameState.activePhrases = [];
}

// Unified phrase display helper
function displayPhraseAboveUnit(unit, text, className = 'unit-phrase', duration = 1000) {
    const phraseEl = document.createElement('div');
    phraseEl.className = className;
    phraseEl.textContent = text;
    
    const worldPos = new THREE.Vector3();
    unit.mesh.getWorldPosition(worldPos);
    worldPos.y += 2.2;
    
    const screenPos = worldPos.clone().project(camera);
    const container = document.getElementById('scene-container');
    const rect = container.getBoundingClientRect();
    
    phraseEl.style.left = (rect.left + (screenPos.x * 0.5 + 0.5) * rect.width) + 'px';
    phraseEl.style.top = (rect.top + (screenPos.y * -0.5 + 0.5) * rect.height) + 'px';
    
    document.body.appendChild(phraseEl);
    
    const phraseObj = { element: phraseEl, unit, startTime: Date.now() };
    gameState.activePhrases.push(phraseObj);
    
    setTimeout(() => {
        phraseEl.classList.add('fade-out');
        setTimeout(() => {
            if (phraseEl.parentNode) phraseEl.parentNode.removeChild(phraseEl);
            const index = gameState.activePhrases.indexOf(phraseObj);
            if (index > -1) gameState.activePhrases.splice(index, 1);
        }, 300);
    }, duration);
}

function displayRandomPhrase() {
    if (gameState.units.length === 0) return;
    const unit = gameState.units[Math.floor(Math.random() * gameState.units.length)];
    const phrases = battlePhrases[unit.className + '_battle_phrases'];
    if (!phrases || phrases.length === 0) return;
    displayPhraseAboveUnit(unit, phrases[Math.floor(Math.random() * phrases.length)], 'unit-phrase', 1000);
}

function displayRangedPenaltyMessage(unit) {
    displayPhraseAboveUnit(unit, 'TOO CLOSE! 50% attack penalty', 'unit-phrase ranged-penalty-phrase', 1500);
}

function displayFlipPhrase(unit) {
    if (!flipPhrases || flipPhrases.length === 0) return;
    displayPhraseAboveUnit(unit, flipPhrases[Math.floor(Math.random() * flipPhrases.length)], 'unit-phrase flip-phrase', 1500);
}

function updateActivePhrasePositions() {
    const container = document.getElementById('scene-container');
    const rect = container.getBoundingClientRect();
    
    gameState.activePhrases.forEach(phraseObj => {
        if (!phraseObj.element || !phraseObj.unit || !phraseObj.unit.mesh) return;
        
        const worldPos = new THREE.Vector3();
        phraseObj.unit.mesh.getWorldPosition(worldPos);
        worldPos.y += 2.2;
        
        const screenPos = worldPos.clone().project(camera);
        
        const x = (screenPos.x * 0.5 + 0.5) * rect.width;
        const y = (screenPos.y * -0.5 + 0.5) * rect.height;
        
        phraseObj.element.style.left = (rect.left + x) + 'px';
        phraseObj.element.style.top = (rect.top + y) + 'px';
    });
}

// Joystick state
const joystickState = {
    active: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    deltaX: 0,
    deltaY: 0
};

// Movement cost constants
const ORTH_COST = 1000;
const DIAG_COST = 1414;

// Unit health bar registry
const unitHealthBars = new Map();

// Wall height constant
const WALL_HEIGHT = 1.0;

// SHARED GEOMETRY & MATERIAL POOLS
const SHARED_RESOURCES = {
    highlightPlaneGeom: null,
    moveHighlightMat: null,
    attackHighlightMat: null,
    attackReachMat: null,
    wallClimbMat: null,
    wallBreakMat: null,
    healHighlightMat: null,
    wallBoxGeom: null,
    wallMat: null,
    wallOutlineMat: null,
    rogueTexture: null,
    tankMaleTexture: null,
    tankFemaleTexture: null,
    wizardMaleTexture: null,
    wizardFemaleTexture: null,
    healerTexture: null,
    merchantFrokTexture: null,
    hedgeyWizardTexture: null,
    initialized: false
};

// ICON RENDERER SYSTEM
const IconRenderer = {
    renderer: null,
    scene: null,
    camera: null,
    iconCache: new Map(), // key: "itemType-variant" -> dataURL
    pendingRenders: new Map(), // key -> Promise
    initialized: false,
    
    init() {
        if (this.initialized) return;
        
        // Create offscreen renderer
        this.renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true,
            preserveDrawingBuffer: true
        });
        this.renderer.setPixelRatio(2); // Higher quality icons
        this.renderer.setClearColor(0x000000, 0);
        
        // Create dedicated scene
        this.scene = new THREE.Scene();
        
        // Orthographic camera for consistent icon sizing
        this.camera = new THREE.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.1, 10);
        this.camera.position.set(0.5, 0.8, 1);
        this.camera.lookAt(0, 0.2, 0);
        
        // Add lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
        this.scene.add(ambientLight);
        
        const directionalLight = new THREE.DirectionalLight(0xfff8e7, 0.8);
        directionalLight.position.set(1, 2, 1.5);
        this.scene.add(directionalLight);
        
        this.initialized = true;
    },
    
    getCacheKey(itemType, variant) {
        return `${itemType}-${variant || 'default'}`;
    },
    
    async getIcon(itemType, variant, size = 64) {
        this.init();
        
        const cacheKey = this.getCacheKey(itemType, variant) + `-${size}`;
        
        // Return cached icon if available
        if (this.iconCache.has(cacheKey)) {
            return this.iconCache.get(cacheKey);
        }
        
        // Check if already rendering
        if (this.pendingRenders.has(cacheKey)) {
            return this.pendingRenders.get(cacheKey);
        }
        
        // Create render promise
        const renderPromise = this._renderIcon(itemType, variant, size, cacheKey);
        this.pendingRenders.set(cacheKey, renderPromise);
        
        try {
            const dataURL = await renderPromise;
            this.iconCache.set(cacheKey, dataURL);
            return dataURL;
        } finally {
            this.pendingRenders.delete(cacheKey);
        }
    },
    
    async _renderIcon(itemType, variant, size, cacheKey) {
        return new Promise((resolve) => {
            // Set renderer size
            this.renderer.setSize(size, size);
            
            // Clear scene of previous models
            while (this.scene.children.length > 2) { // Keep lights
                const child = this.scene.children[2];
                this.scene.remove(child);
            }
            
            // Create the appropriate model
            let model = null;
            
            switch (itemType) {
                case 'book':
                    model = this._createBookModel(variant);
                    break;
                case 'coin':
                    model = this._createCoinModel();
                    break;
                case 'potion':
                    model = this._createPotionModel();
                    break;
                default:
                    model = this._createBookModel(variant);
            }
            
            if (model) {
                this.scene.add(model);
                
                // Render
                this.renderer.render(this.scene, this.camera);
                
                // Extract data URL
                const dataURL = this.renderer.domElement.toDataURL('image/png');
                
                // Cleanup model
                this.scene.remove(model);
                model.traverse(child => {
                    if (child.geometry) child.geometry.dispose();
                    if (child.material) {
                        if (Array.isArray(child.material)) {
                            child.material.forEach(m => m.dispose());
                        } else {
                            child.material.dispose();
                        }
                    }
                });
                
                resolve(dataURL);
            } else {
                resolve(null);
            }
        });
    },
    
    _createBookModel(colorName) {
        const group = new THREE.Group();
        
        const bookWidth = 0.3;
        const bookHeight = 0.4;
        const bookThickness = 0.12;
        
        const bookGeometry = new THREE.BoxGeometry(bookWidth, bookHeight, bookThickness);
        
        const bookColor = BOOK_COLORS[colorName] || 0x888888;
        
        const coverMaterial = new THREE.MeshToonMaterial({
            color: bookColor,
            flatShading: true
        });
        
        const pageEdgeMaterial = new THREE.MeshToonMaterial({
            color: 0xfffef0,
            flatShading: true
        });
        
        const bookMaterials = [
            coverMaterial,    // +x: spine
            pageEdgeMaterial, // -x: fore-edge
            pageEdgeMaterial, // +y: top
            pageEdgeMaterial, // -y: bottom
            coverMaterial,    // +z: front cover
            coverMaterial     // -z: back cover
        ];
        
        const book = new THREE.Mesh(bookGeometry, bookMaterials);
        book.position.y = 0.2;
        book.rotation.y = 0.3; // Slight angle for visual interest
        
        // Add outline
        const outlineGeometry = bookGeometry.clone();
        const outlineMaterial = new THREE.MeshBasicMaterial({
            color: 0x111111,
            side: THREE.BackSide
        });
        const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
        outline.scale.multiplyScalar(1.08);
        outline.position.copy(book.position);
        outline.rotation.copy(book.rotation);
        
        group.add(outline);
        group.add(book);
        
        return group;
    },
    
    _createCoinModel() {
        const group = new THREE.Group();
        
        const coinGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 24);
        const coinMaterial = new THREE.MeshToonMaterial({
            color: 0xffd700,
            flatShading: true
        });
        const coin = new THREE.Mesh(coinGeometry, coinMaterial);
        coin.rotation.x = Math.PI / 6; // Tilt for visual interest
        coin.rotation.z = 0.2;
        coin.position.y = 0.2;
        
        // Add outline
        const outlineGeometry = coinGeometry.clone();
        const outlineMaterial = new THREE.MeshBasicMaterial({
            color: 0x111111,
            side: THREE.BackSide
        });
        const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
        outline.scale.multiplyScalar(1.1);
        outline.position.copy(coin.position);
        outline.rotation.copy(coin.rotation);
        
        group.add(outline);
        group.add(coin);
        
        return group;
    },
    
    _createPotionModel() {
        const group = new THREE.Group();
        
        // Body
        const bodyGeometry = new THREE.CylinderGeometry(0.15, 0.18, 0.35, 12);
        const glassMaterial = new THREE.MeshToonMaterial({
            color: 0x9966ff,
            transparent: true,
            opacity: 0.7,
            flatShading: true
        });
        const body = new THREE.Mesh(bodyGeometry, glassMaterial);
        body.position.y = 0.175;
        
        // Liquid
        const liquidGeometry = new THREE.CylinderGeometry(0.13, 0.16, 0.3, 12);
        const liquidMaterial = new THREE.MeshToonMaterial({
            color: 0xaa55ff,
            transparent: true,
            opacity: 0.9,
            flatShading: true
        });
        const liquid = new THREE.Mesh(liquidGeometry, liquidMaterial);
        liquid.position.y = 0.15;
        
        // Neck
        const neckGeometry = new THREE.CylinderGeometry(0.08, 0.12, 0.15, 8);
        const neck = new THREE.Mesh(neckGeometry, glassMaterial);
        neck.position.y = 0.425;
        
        // Cap
        const capGeometry = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 8);
        const capMaterial = new THREE.MeshToonMaterial({
            color: 0x2a2a2a,
            flatShading: true
        });
        const cap = new THREE.Mesh(capGeometry, capMaterial);
        cap.position.y = 0.54;
        
        // Outline for body
        const outlineGeometry = bodyGeometry.clone();
        const outlineMaterial = new THREE.MeshBasicMaterial({
            color: 0x111111,
            side: THREE.BackSide
        });
        const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
        outline.scale.multiplyScalar(1.08);
        outline.position.copy(body.position);
        
        group.add(outline);
        group.add(body);
        group.add(liquid);
        group.add(neck);
        group.add(cap);
        
        // Shift everything down a bit
        group.position.y = -0.1;
        
        return group;
    },
    
    clearCache() {
        this.iconCache.clear();
    }
};

function initSharedResources() {
    if (SHARED_RESOURCES.initialized) return;
    
    SHARED_RESOURCES.highlightPlaneGeom = new THREE.PlaneGeometry(0.9, 0.9);
    
    SHARED_RESOURCES.moveHighlightMat = new THREE.MeshBasicMaterial({ 
        color: 0x166534,
        transparent: true, 
        opacity: 0.25,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.attackHighlightMat = new THREE.MeshBasicMaterial({ 
        color: 0x991b1b,
        transparent: true, 
        opacity: 0.35,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.attackReachMat = new THREE.MeshBasicMaterial({
        color: 0x581c87,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.wallClimbMat = new THREE.MeshBasicMaterial({ 
        color: 0x166534,
        transparent: true, 
        opacity: 0.45,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.wallBreakMat = new THREE.MeshBasicMaterial({ 
        color: 0xfbbf24,
        transparent: true, 
        opacity: 0.4,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.healHighlightMat = new THREE.MeshBasicMaterial({ 
        color: 0x22c55e,
        transparent: true, 
        opacity: 0.35,
        side: THREE.DoubleSide
    });
    
    SHARED_RESOURCES.wallBoxGeom = new THREE.BoxGeometry(0.95, WALL_HEIGHT, 0.95);
    SHARED_RESOURCES.wallMat = new THREE.MeshToonMaterial({ 
        color: inkColors.wall,
        flatShading: true
    });
    SHARED_RESOURCES.wallOutlineMat = new THREE.MeshBasicMaterial({
        color: inkColors.outline,
        side: THREE.BackSide
    });
    
    const textureLoader = new THREE.TextureLoader();
    SHARED_RESOURCES.rogueTexture = textureLoader.load('https://decentricity.github.io/rizardrogue.png');
    SHARED_RESOURCES.roguePigTexture = textureLoader.load('https://decentricity.github.io/roguepig_color.png');
    SHARED_RESOURCES.tankMaleTexture = textureLoader.load('https://decentricity.github.io/apetank-m.png');
    SHARED_RESOURCES.tankFemaleTexture = textureLoader.load('https://decentricity.github.io/apetank-f.png');
    SHARED_RESOURCES.wizardMaleTexture = textureLoader.load('https://decentricity.github.io/mousewizard-m.png');
    SHARED_RESOURCES.wizardFemaleTexture = textureLoader.load('https://decentricity.github.io/mousewizard-f.png');
    SHARED_RESOURCES.healerTexture = textureLoader.load('https://decentricity.github.io/medicat-newest.png');
    SHARED_RESOURCES.merchantFrokTexture = textureLoader.load('https://decentricity.github.io/merchantfrok.png');
    SHARED_RESOURCES.merchantMaruTexture = textureLoader.load('https://decentricity.github.io/merchantmaru.png');
    SHARED_RESOURCES.hedgeyWizardTexture = textureLoader.load('https://decentricity.github.io/hedgeywizard_color.png');
    SHARED_RESOURCES.boarbarianTexture = textureLoader.load('https://decentricity.github.io/boarbarian_color.png');
    // Town texture is loaded dynamically per stage, so we just store the fallback here
    SHARED_RESOURCES.townTextureFallback = 'https://decentricity.github.io/town.png';
    
    // Wall textures by team affinity
    SHARED_RESOURCES.wallTexturesRed = [
        textureLoader.load('https://decentricity.github.io/wall_red_books.png'),
        textureLoader.load('https://decentricity.github.io/wall_red.png')
    ];
    SHARED_RESOURCES.wallTexturesNeutral = [
        textureLoader.load('https://decentricity.github.io/wall_neutral_books.png')
    ];
    SHARED_RESOURCES.wallTexturesBlue = [
        textureLoader.load('https://decentricity.github.io/wall_blue_books.png'),
        textureLoader.load('https://decentricity.github.io/wall_blue.png')
    ];
    
    SHARED_RESOURCES.initialized = true;
}

// SAFE DISPOSE HELPER
function disposeObject3D(obj) {
    if (!obj) return;
    
    if (obj.parent) {
        obj.parent.remove(obj);
    }
    
    obj.traverse(child => {
        if (child.geometry && !isSharedGeometry(child.geometry)) {
            child.geometry.dispose();
        }
        
        if (child.material) {
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach(mat => {
                if (!isSharedMaterial(mat)) {
                    if (mat.map && !isSharedTexture(mat.map)) mat.map.dispose();
                    if (mat.alphaMap) mat.alphaMap.dispose();
                    if (mat.emissiveMap) mat.emissiveMap.dispose();
                    if (mat.normalMap) mat.normalMap.dispose();
                    if (mat.roughnessMap) mat.roughnessMap.dispose();
                    if (mat.metalnessMap) mat.metalnessMap.dispose();
                    
                    mat.dispose();
                }
            });
        }
    });
}

function isSharedGeometry(geom) {
    return geom === SHARED_RESOURCES.highlightPlaneGeom ||
           geom === SHARED_RESOURCES.wallBoxGeom;
}

function isSharedMaterial(mat) {
    return mat === SHARED_RESOURCES.moveHighlightMat ||
           mat === SHARED_RESOURCES.attackHighlightMat ||
           mat === SHARED_RESOURCES.attackReachMat ||
           mat === SHARED_RESOURCES.wallClimbMat ||
           mat === SHARED_RESOURCES.wallBreakMat ||
           mat === SHARED_RESOURCES.healHighlightMat ||
           mat === SHARED_RESOURCES.wallMat ||
           mat === SHARED_RESOURCES.wallOutlineMat;
}

function isSharedTexture(tex) {
    return tex === SHARED_RESOURCES.rogueTexture ||
           tex === SHARED_RESOURCES.roguePigTexture ||
           tex === SHARED_RESOURCES.tankMaleTexture ||
           tex === SHARED_RESOURCES.tankFemaleTexture ||
           tex === SHARED_RESOURCES.wizardMaleTexture ||
           tex === SHARED_RESOURCES.wizardFemaleTexture ||
           tex === SHARED_RESOURCES.healerTexture ||
           tex === SHARED_RESOURCES.merchantFrokTexture ||
           tex === SHARED_RESOURCES.hedgeyWizardTexture ||
           tex === SHARED_RESOURCES.boarbarianTexture ||
           tex === SHARED_RESOURCES.townTexture;
}

// LOADING EFFECTS SYSTEM
function createLoadingEffect(x, y, onWall = false) {
    const group = new THREE.Group();
    
    const tileY = onWall ? WALL_HEIGHT : 0.0;
    group.position.set(x + 0.5, tileY + 0.5, y + 0.5);
    
    group.renderOrder = 5;
    
    const particleCount = 20;
    const particles = [];
    
    for (let i = 0; i < particleCount; i++) {
        const geometry = new THREE.SphereGeometry(0.04, 8, 8);
        const material = new THREE.MeshBasicMaterial({
            color: new THREE.Color().setHSL(Math.random() * 0.3 + 0.5, 0.8, 0.6),
            transparent: true,
            opacity: 0.8
        });
        const particle = new THREE.Mesh(geometry, material);
        
        particle.renderOrder = 5;
        
        const angle = (i / particleCount) * Math.PI * 2;
        const radius = 0.3;
        particle.position.set(
            Math.cos(angle) * radius,
            (Math.random() - 0.5) * 0.6,
            Math.sin(angle) * radius
        );
        
        particle.userData = {
            angle: angle,
            radius: radius,
            baseY: particle.position.y,
            speed: 0.5 + Math.random() * 0.5
        };
        
        group.add(particle);
        particles.push(particle);
    }
    
    const glowGeometry = new THREE.SphereGeometry(0.15, 16, 16);
    const glowMaterial = new THREE.MeshBasicMaterial({
        color: 0xffd700,
        transparent: true,
        opacity: 0.5
    });
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    
    glow.renderOrder = 5;
    
    group.add(glow);
    
    group.userData = {
        particles: particles,
        glow: glow,
        time: 0
    };
    
    return group;
}

function updateLoadingEffect(effect, deltaTime) {
    if (!effect || !effect.userData) return;
    
    effect.userData.time += deltaTime;
    const time = effect.userData.time;
    
    effect.userData.particles.forEach((particle, i) => {
        const data = particle.userData;
        const newAngle = data.angle + time * data.speed;
        
        particle.position.x = Math.cos(newAngle) * data.radius;
        particle.position.z = Math.sin(newAngle) * data.radius;
        particle.position.y = data.baseY + Math.sin(time * 3 + i * 0.5) * 0.1;
        
        particle.material.opacity = 0.6 + Math.sin(time * 4 + i * 0.3) * 0.2;
    });
    
    const glow = effect.userData.glow;
    const scale = 1.0 + Math.sin(time * 2) * 0.3;
    glow.scale.set(scale, scale, scale);
    glow.material.opacity = 0.4 + Math.sin(time * 3) * 0.2;
}

function spawnLoadingEffects() {
    clearLoadingEffects();
    
    gameState.units.forEach(unit => {
        const onWall = unit.className === 'rogue' && isWall(unit.gridX, unit.gridY);
        const effect = createLoadingEffect(unit.gridX, unit.gridY, onWall);
        scene.add(effect);
        gameState.loadingEffects.push(effect);
    });
    
    setTimeout(() => {
        clearLoadingEffects();
    }, 3000);
}

function clearLoadingEffects() {
    gameState.loadingEffects.forEach(effect => {
        disposeObject3D(effect);
    });
    gameState.loadingEffects = [];
}

// VFX Manager
const VFXManager = {
    activeEffects: [],
    
    update() {
        const now = Date.now();
        this.activeEffects = this.activeEffects.filter(fx => {
            const elapsed = now - fx.startTime;
            if (elapsed >= fx.duration) {
                fx.cleanup();
                return false;
            }
            if (fx.update) {
                fx.update(elapsed / fx.duration);
            }
            return true;
        });
    },
    
    spawnWizardBolt(attackerPos, targetPos) {
        const duration = 450;
        const startTime = Date.now();
        const meshes = [];
        
        const sigilGeometry = new THREE.TorusGeometry(0.35, 0.05, 16, 32);
        const sigilMaterial = new THREE.MeshBasicMaterial({
            color: 0x9333ea,
            transparent: true,
            opacity: 0
        });
        const sigil = new THREE.Mesh(sigilGeometry, sigilMaterial);
        sigil.rotation.x = -Math.PI / 2;
        sigil.position.set(attackerPos.x, 0.02, attackerPos.z);
        scene.add(sigil);
        meshes.push(sigil);
        
        const boltGeometry = new THREE.SphereGeometry(0.08, 16, 16);
        const boltMaterial = new THREE.MeshStandardMaterial({
            color: 0x9333ea,
            emissive: 0x9333ea,
            emissiveIntensity: 0.8,
            transparent: true,
            opacity: 0
        });
        const bolt = new THREE.Mesh(boltGeometry, boltMaterial);
        bolt.position.copy(attackerPos);
        bolt.position.y += 0.5;
        scene.add(bolt);
        meshes.push(bolt);
        
        const trailGeometry = new THREE.PlaneGeometry(0.3, 0.08);
        const trailMaterial = new THREE.MeshBasicMaterial({
            color: 0x9333ea,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide
        });
        const trail = new THREE.Mesh(trailGeometry, trailMaterial);
        scene.add(trail);
        meshes.push(trail);
        
        // Lightning bolt segments
        const lightningSegments = [];
        const segmentCount = 8;
        for (let i = 0; i < segmentCount; i++) {
            const segGeom = new THREE.CylinderGeometry(0.015, 0.02, 0.15, 6);
            const segMat = new THREE.MeshBasicMaterial({
                color: 0xc084fc,
                transparent: true,
                opacity: 0
            });
            const seg = new THREE.Mesh(segGeom, segMat);
            scene.add(seg);
            lightningSegments.push(seg);
            meshes.push(seg);
        }
        
        // Lightning glow core
        const glowGeom = new THREE.SphereGeometry(0.12, 8, 8);
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0
        });
        const glowCore = new THREE.Mesh(glowGeom, glowMat);
        scene.add(glowCore);
        meshes.push(glowCore);
        
        const impactGeometry = new THREE.SphereGeometry(0.2, 16, 16);
        const impactMaterial = new THREE.MeshBasicMaterial({
            color: 0x9333ea,
            transparent: true,
            opacity: 0
        });
        const impact = new THREE.Mesh(impactGeometry, impactMaterial);
        impact.position.copy(targetPos);
        impact.position.y += 0.5;
        scene.add(impact);
        meshes.push(impact);
        
        const particles = [];
        for (let i = 0; i < 18; i++) {
            const pGeometry = new THREE.PlaneGeometry(0.06, 0.06);
            const pMaterial = new THREE.MeshBasicMaterial({
                color: 0xc084fc,
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeometry, pMaterial);
            particle.position.copy(targetPos);
            particle.position.y += 0.5;
            
            const angle = (i / 18) * Math.PI * 2;
            particle.userData.velocity = new THREE.Vector3(
                Math.cos(angle) * 0.8,
                Math.random() * 0.3,
                Math.sin(angle) * 0.8
            );
            
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        const startPos = attackerPos.clone();
        startPos.y += 0.5;
        const endPos = targetPos.clone();
        endPos.y += 0.5;
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                if (progress < 0.15) {
                    const t = progress / 0.15;
                    sigil.scale.set(0.2 + t * 0.8, 1, 0.2 + t * 0.8);
                    sigil.material.opacity = t < 0.5 ? t * 1.6 : (1 - t) * 1.6;
                    sigil.rotation.z = t * Math.PI * 2;
                } else {
                    sigil.material.opacity = 0;
                }
                
                if (progress >= 0.15 && progress < 0.6) {
                    const t = (progress - 0.15) / 0.45;
                    const eased = t * t * (3 - 2 * t);
                    
                    bolt.position.lerpVectors(startPos, endPos, eased);
                    bolt.position.y += Math.sin(eased * Math.PI) * 0.2;
                    bolt.material.opacity = 1;
                    
                    // Animate lightning segments along path
                    const direction = new THREE.Vector3().subVectors(endPos, startPos);
                    const totalDist = direction.length();
                    direction.normalize();
                    
                    lightningSegments.forEach((seg, i) => {
                        const segProgress = (i / segmentCount);
                        const segT = Math.max(0, Math.min(1, eased - segProgress * 0.3));
                        
                        if (segT > 0 && segT < 1) {
                            const segPos = startPos.clone().add(direction.clone().multiplyScalar(totalDist * segT));
                            // Add jitter for lightning effect
                            segPos.x += (Math.random() - 0.5) * 0.1;
                            segPos.y += (Math.random() - 0.5) * 0.1;
                            segPos.z += (Math.random() - 0.5) * 0.1;
                            seg.position.copy(segPos);
                            seg.lookAt(endPos);
                            seg.rotateX(Math.PI / 2);
                            seg.material.opacity = 0.8 * Math.sin(segT * Math.PI);
                        } else {
                            seg.material.opacity = 0;
                        }
                    });
                    
                    // Glow core follows bolt
                    glowCore.position.copy(bolt.position);
                    glowCore.material.opacity = 0.6 + Math.sin(progress * 40) * 0.3;
                    glowCore.scale.setScalar(1 + Math.sin(progress * 30) * 0.3);
                    
                    const trailPos = bolt.position.clone();
                    const trailDir = new THREE.Vector3().subVectors(endPos, startPos).normalize();
                    trailPos.sub(trailDir.multiplyScalar(0.2));
                    trail.position.copy(trailPos);
                    trail.lookAt(bolt.position);
                    trail.material.opacity = 0.6;
                } else if (progress >= 0.6) {
                    bolt.material.opacity = 0;
                    trail.material.opacity = 0;
                    glowCore.material.opacity = 0;
                    lightningSegments.forEach(seg => seg.material.opacity = 0);
                }
                
                if (progress >= 0.6 && progress < 0.75) {
                    const t = (progress - 0.6) / 0.15;
                    impact.scale.setScalar(1 + t * 2);
                    impact.material.opacity = 1 - t;
                } else if (progress >= 0.75) {
                    impact.material.opacity = 0;
                }
                
                if (progress >= 0.6) {
                    const t = (progress - 0.6) / 0.4;
                    particles.forEach(particle => {
                        particle.position.add(particle.userData.velocity.clone().multiplyScalar(0.02));
                        particle.userData.velocity.y -= 0.01;
                        particle.material.opacity = Math.max(0, 1 - t);
                        particle.lookAt(camera.position);
                    });
                }
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnWizardWallStream(casterPos, targetPos) {
        const duration = 300;
        const startTime = Date.now();
        const meshes = [];
        
        // Create stream particles
        const particleCount = 15;
        const particles = [];
        
        for (let i = 0; i < particleCount; i++) {
            const pGeom = new THREE.SphereGeometry(0.04, 8, 8);
            const pMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.75 + Math.random() * 0.1, 0.8, 0.6),
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeom, pMat);
            particle.position.copy(casterPos);
            particle.userData.delay = i * 0.03;
            particle.userData.offset = new THREE.Vector3(
                (Math.random() - 0.5) * 0.15,
                (Math.random() - 0.5) * 0.15,
                (Math.random() - 0.5) * 0.15
            );
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                particles.forEach((particle, i) => {
                    const delay = particle.userData.delay;
                    const adjustedProgress = Math.max(0, (progress - delay) / (1 - delay));
                    
                    if (adjustedProgress > 0 && adjustedProgress < 1) {
                        const eased = adjustedProgress * adjustedProgress * (3 - 2 * adjustedProgress);
                        particle.position.lerpVectors(casterPos, targetPos, eased);
                        particle.position.add(particle.userData.offset.clone().multiplyScalar(Math.sin(eased * Math.PI)));
                        particle.material.opacity = Math.sin(adjustedProgress * Math.PI) * 0.8;
                        particle.scale.setScalar(1 + Math.sin(adjustedProgress * Math.PI) * 0.5);
                    } else {
                        particle.material.opacity = 0;
                    }
                });
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnFlipItemStream(sourcePos, targetPos, itemType) {
        const duration = 400;
        const startTime = Date.now();
        const meshes = [];
        
        // Choose color based on item type
        let baseHue, saturation;
        if (itemType === 'coin') {
            baseHue = 0.12; // Gold/yellow
            saturation = 0.9;
        } else if (itemType === 'book') {
            baseHue = 0.55; // Cyan/teal for magical books
            saturation = 0.7;
        } else {
            baseHue = 0.3; // Green default
            saturation = 0.8;
        }
        
        // Create stream particles with sparkle effect
        const particleCount = 18;
        const particles = [];
        
        for (let i = 0; i < particleCount; i++) {
            const pGeom = new THREE.SphereGeometry(0.05, 8, 8);
            const pMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(baseHue + (Math.random() - 0.5) * 0.1, saturation, 0.5 + Math.random() * 0.3),
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeom, pMat);
            particle.position.copy(sourcePos);
            particle.userData.delay = i * 0.02;
            particle.userData.offset = new THREE.Vector3(
                (Math.random() - 0.5) * 0.2,
                (Math.random() - 0.5) * 0.2 + 0.1, // Slight upward bias
                (Math.random() - 0.5) * 0.2
            );
            particle.userData.sparklePhase = Math.random() * Math.PI * 2;
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        // Add trailing sparkles
        const sparkleCount = 8;
        const sparkles = [];
        for (let i = 0; i < sparkleCount; i++) {
            const sGeom = new THREE.PlaneGeometry(0.08, 0.08);
            const sMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(baseHue, 1.0, 0.8),
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide
            });
            const sparkle = new THREE.Mesh(sGeom, sMat);
            sparkle.userData.delay = i * 0.04 + 0.1;
            sparkle.userData.offset = new THREE.Vector3(
                (Math.random() - 0.5) * 0.3,
                (Math.random() - 0.5) * 0.3,
                (Math.random() - 0.5) * 0.3
            );
            scene.add(sparkle);
            sparkles.push(sparkle);
            meshes.push(sparkle);
        }
        
        // Impact burst at destination
        const burstGeom = new THREE.SphereGeometry(0.15, 16, 16);
        const burstMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color().setHSL(baseHue, saturation, 0.7),
            transparent: true,
            opacity: 0
        });
        const burst = new THREE.Mesh(burstGeom, burstMat);
        burst.position.copy(targetPos);
        scene.add(burst);
        meshes.push(burst);
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                // Animate main particles
                particles.forEach((particle, i) => {
                    const delay = particle.userData.delay;
                    const adjustedProgress = Math.max(0, (progress - delay) / (1 - delay));
                    
                    if (adjustedProgress > 0 && adjustedProgress < 1) {
                        const eased = adjustedProgress * adjustedProgress * (3 - 2 * adjustedProgress);
                        particle.position.lerpVectors(sourcePos, targetPos, eased);
                        
                        // Arc motion
                        const arcHeight = 0.4;
                        particle.position.y += Math.sin(eased * Math.PI) * arcHeight;
                        
                        // Add offset with spiral motion
                        const spiralAngle = eased * Math.PI * 2 + particle.userData.sparklePhase;
                        const spiralRadius = (1 - eased) * 0.15;
                        particle.position.x += Math.cos(spiralAngle) * spiralRadius;
                        particle.position.z += Math.sin(spiralAngle) * spiralRadius;
                        
                        particle.material.opacity = Math.sin(adjustedProgress * Math.PI) * 0.9;
                        
                        // Sparkle size pulsing
                        const pulseScale = 1 + Math.sin(adjustedProgress * 20 + particle.userData.sparklePhase) * 0.3;
                        particle.scale.setScalar(pulseScale * (1 - adjustedProgress * 0.5));
                    } else {
                        particle.material.opacity = 0;
                    }
                });
                
                // Animate trailing sparkles
                sparkles.forEach((sparkle, i) => {
                    const delay = sparkle.userData.delay;
                    const adjustedProgress = Math.max(0, (progress - delay) / (1 - delay));
                    
                    if (adjustedProgress > 0 && adjustedProgress < 1) {
                        const eased = adjustedProgress * adjustedProgress * (3 - 2 * adjustedProgress);
                        sparkle.position.lerpVectors(sourcePos, targetPos, eased);
                        sparkle.position.add(sparkle.userData.offset.clone().multiplyScalar(Math.sin(eased * Math.PI)));
                        sparkle.position.y += Math.sin(eased * Math.PI) * 0.3;
                        sparkle.material.opacity = Math.sin(adjustedProgress * Math.PI) * 0.7;
                        sparkle.lookAt(camera.position);
                        
                        // Rotate sparkle
                        sparkle.rotation.z = adjustedProgress * Math.PI * 4;
                    } else {
                        sparkle.material.opacity = 0;
                    }
                });
                
                // Animate impact burst
                if (progress >= 0.7) {
                    const burstProgress = (progress - 0.7) / 0.3;
                    const burstScale = 1 + burstProgress * 1.5;
                    burst.scale.set(burstScale, burstScale, burstScale);
                    burst.material.opacity = Math.max(0, 0.8 * (1 - burstProgress));
                }
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnArrow(attackerPos, targetPos) {
        const duration = 400;
        const startTime = Date.now();
        const meshes = [];
        
        const arrowGroup = new THREE.Group();
        
        const shaftGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8);
        const shaftMaterial = new THREE.MeshStandardMaterial({
            color: 0x8b6f47,
            roughness: 0.8
        });
        const shaft = new THREE.Mesh(shaftGeometry, shaftMaterial);
        shaft.rotation.z = Math.PI / 2;
        arrowGroup.add(shaft);
        
        const headGeometry = new THREE.ConeGeometry(0.04, 0.1, 8);
        const headMaterial = new THREE.MeshStandardMaterial({
            color: 0x888888,
            metalness: 0.3
        });
        const head = new THREE.Mesh(headGeometry, headMaterial);
        head.rotation.z = -Math.PI / 2;
        head.position.x = 0.25;
        arrowGroup.add(head);
        
        const fletchGeometry = new THREE.PlaneGeometry(0.08, 0.06);
        const fletchMaterial = new THREE.MeshBasicMaterial({
            color: 0xdc2626,
            side: THREE.DoubleSide
        });
        const fletch1 = new THREE.Mesh(fletchGeometry, fletchMaterial);
        fletch1.position.x = -0.15;
        fletch1.position.y = 0.03;
        arrowGroup.add(fletch1);
        
        const fletch2 = new THREE.Mesh(fletchGeometry, fletchMaterial);
        fletch2.position.x = -0.15;
        fletch2.position.y = -0.03;
        arrowGroup.add(fletch2);
        
        arrowGroup.position.copy(attackerPos);
        arrowGroup.position.y += 0.5;
        scene.add(arrowGroup);
        meshes.push(arrowGroup);
        
        const blurGeometry = new THREE.PlaneGeometry(0.3, 0.04);
        const blurMaterial = new THREE.MeshBasicMaterial({
            color: 0x888888,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide
        });
        const blur = new THREE.Mesh(blurGeometry, blurMaterial);
        scene.add(blur);
        meshes.push(blur);
        
        const impactParticles = [];
        for (let i = 0; i < 8; i++) {
            const pGeometry = new THREE.PlaneGeometry(0.04, 0.04);
            const pMaterial = new THREE.MeshBasicMaterial({
                color: 0xd4a574,
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeometry, pMaterial);
            particle.position.copy(targetPos);
            particle.position.y += 0.5;
            
            const angle = (i / 8) * Math.PI * 2;
            particle.userData.velocity = new THREE.Vector3(
                Math.cos(angle) * 0.3,
                Math.random() * 0.2,
                Math.sin(angle) * 0.3
            );
            
            scene.add(particle);
            impactParticles.push(particle);
            meshes.push(particle);
        }
        
        const startPos = attackerPos.clone();
        startPos.y += 0.5;
        const endPos = targetPos.clone();
        endPos.y += 0.5;
        
        const direction = new THREE.Vector3().subVectors(endPos, startPos);
        // Point arrow towards target properly
        arrowGroup.lookAt(endPos);
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                if (progress < 0.75) {
                    const t = progress / 0.75;
                    const eased = t * t * (3 - 2 * t);
                    
                    arrowGroup.position.lerpVectors(startPos, endPos, eased);
                    arrowGroup.position.y += Math.sin(eased * Math.PI) * 0.15;
                    
                    // Keep arrow pointing towards target during flight
                    const currentTarget = endPos.clone();
                    currentTarget.y = arrowGroup.position.y;
                    arrowGroup.lookAt(currentTarget);
                    
                    blur.position.copy(arrowGroup.position);
                    blur.position.sub(direction.clone().normalize().multiplyScalar(0.15));
                    blur.lookAt(arrowGroup.position);
                    blur.material.opacity = 0.4;
                } else {
                    arrowGroup.visible = false;
                    blur.material.opacity = 0;
                }
                
                if (progress >= 0.75) {
                    const t = (progress - 0.75) / 0.25;
                    impactParticles.forEach(particle => {
                        particle.position.add(particle.userData.velocity.clone().multiplyScalar(0.015));
                        particle.userData.velocity.y -= 0.008;
                        particle.material.opacity = Math.max(0, 1 - t);
                        particle.lookAt(camera.position);
                    });
                }
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnTankHitSparks(hitPos) {
        const duration = 400;
        const startTime = Date.now();
        const meshes = [];
        
        const sparkCount = 12;
        const sparks = [];
        
        for (let i = 0; i < sparkCount; i++) {
            const sparkGeom = new THREE.PlaneGeometry(0.06, 0.06);
            const sparkMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.1 + Math.random() * 0.1, 1, 0.6),
                transparent: true,
                opacity: 1
            });
            const spark = new THREE.Mesh(sparkGeom, sparkMat);
            spark.position.copy(hitPos);
            spark.position.y += 0.3;
            
            const angle = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.5;
            const speed = 0.8 + Math.random() * 0.6;
            spark.userData.velocity = new THREE.Vector3(
                Math.cos(angle) * speed,
                0.5 + Math.random() * 0.5,
                Math.sin(angle) * speed
            );
            
            scene.add(spark);
            sparks.push(spark);
            meshes.push(spark);
        }
        
        // Central flash
        const flashGeom = new THREE.SphereGeometry(0.2, 8, 8);
        const flashMat = new THREE.MeshBasicMaterial({
            color: 0xffaa00,
            transparent: true,
            opacity: 0.8
        });
        const flash = new THREE.Mesh(flashGeom, flashMat);
        flash.position.copy(hitPos);
        flash.position.y += 0.3;
        scene.add(flash);
        meshes.push(flash);
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                // Flash fades quickly
                if (progress < 0.2) {
                    const t = progress / 0.2;
                    flash.scale.setScalar(1 + t * 0.5);
                    flash.material.opacity = 0.8 * (1 - t);
                } else {
                    flash.material.opacity = 0;
                }
                
                // Sparks fly outward
                sparks.forEach(spark => {
                    spark.position.add(spark.userData.velocity.clone().multiplyScalar(0.02));
                    spark.userData.velocity.y -= 0.025;
                    spark.material.opacity = Math.max(0, 1 - progress);
                    spark.lookAt(camera.position);
                    
                    // Flicker effect
                    spark.material.opacity *= 0.7 + Math.sin(progress * 50) * 0.3;
                });
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnGameLoadEffect() {
        const duration = 1500;
        const startTime = Date.now();
        const meshes = [];
        
        // Burst particles from center
        const burstCount = 30;
        for (let i = 0; i < burstCount; i++) {
            const pGeom = new THREE.SphereGeometry(0.08, 8, 8);
            const pMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(Math.random() * 0.3 + 0.5, 0.8, 0.6),
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeom, pMat);
            
            const centerX = gameState.boardWidth / 2;
            const centerY = gameState.boardHeight / 2;
            particle.position.set(centerX, 1, centerY);
            
            const angle = (i / burstCount) * Math.PI * 2;
            const speed = 2 + Math.random() * 2;
            particle.userData.velocity = new THREE.Vector3(
                Math.cos(angle) * speed,
                1 + Math.random() * 2,
                Math.sin(angle) * speed
            );
            particle.userData.delay = Math.random() * 0.2;
            
            scene.add(particle);
            meshes.push(particle);
        }
        
        // Spark effects scattered around board
        const sparkCount = 20;
        for (let i = 0; i < sparkCount; i++) {
            const sparkGeom = new THREE.PlaneGeometry(0.1, 0.1);
            const sparkMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.1 + Math.random() * 0.1, 1, 0.7),
                transparent: true,
                opacity: 0
            });
            const spark = new THREE.Mesh(sparkGeom, sparkMat);
            
            spark.position.set(
                Math.random() * gameState.boardWidth,
                0.1,
                Math.random() * gameState.boardHeight
            );
            spark.userData.delay = Math.random() * 0.5;
            spark.userData.riseSpeed = 0.5 + Math.random() * 1;
            
            scene.add(spark);
            meshes.push(spark);
        }
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                // Burst particles
                meshes.slice(0, burstCount).forEach(particle => {
                    const adjustedProgress = Math.max(0, progress - particle.userData.delay);
                    if (adjustedProgress > 0 && adjustedProgress < 1) {
                        particle.position.add(particle.userData.velocity.clone().multiplyScalar(0.015));
                        particle.userData.velocity.y -= 0.03;
                        particle.material.opacity = Math.sin(adjustedProgress * Math.PI) * 0.8;
                        particle.scale.setScalar(1 - adjustedProgress * 0.5);
                    }
                });
                
                // Rising sparks
                meshes.slice(burstCount).forEach(spark => {
                    const adjustedProgress = Math.max(0, progress - spark.userData.delay);
                    if (adjustedProgress > 0 && adjustedProgress < 0.8) {
                        const t = adjustedProgress / 0.8;
                        spark.position.y += spark.userData.riseSpeed * 0.02;
                        spark.material.opacity = Math.sin(t * Math.PI) * 0.9;
                        spark.lookAt(camera.position);
                        
                        // Flicker
                        spark.material.opacity *= 0.6 + Math.sin(adjustedProgress * 30) * 0.4;
                    }
                });
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnHealEffect(healerPos, targetPos) {
        const duration = 500;
        const startTime = Date.now();
        const meshes = [];
        
        const auraGeometry = new THREE.TorusGeometry(0.4, 0.08, 16, 32);
        const auraMaterial = new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            transparent: true,
            opacity: 0
        });
        const aura = new THREE.Mesh(auraGeometry, auraMaterial);
        aura.rotation.x = -Math.PI / 2;
        aura.position.set(healerPos.x, 0.02, healerPos.z);
        scene.add(aura);
        meshes.push(aura);
        
        const particles = [];
        for (let i = 0; i < 12; i++) {
            const pGeometry = new THREE.SphereGeometry(0.05, 8, 8);
            const pMaterial = new THREE.MeshBasicMaterial({
                color: 0x86efac,
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeometry, pMaterial);
            particle.position.copy(healerPos);
            particle.position.y += 0.5;
            
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        const glowGeometry = new THREE.SphereGeometry(0.3, 16, 16);
        const glowMaterial = new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            transparent: true,
            opacity: 0
        });
        const glow = new THREE.Mesh(glowGeometry, glowMaterial);
        glow.position.copy(targetPos);
        glow.position.y += 0.5;
        scene.add(glow);
        meshes.push(glow);
        
        const startPos = healerPos.clone();
        startPos.y += 0.5;
        const endPos = targetPos.clone();
        endPos.y += 0.5;
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                if (progress < 0.3) {
                    const t = progress / 0.3;
                    aura.scale.set(1 + t * 0.3, 1, 1 + t * 0.3);
                    aura.material.opacity = 0.6 * (1 - t);
                    aura.rotation.z = t * Math.PI;
                } else {
                    aura.material.opacity = 0;
                }
                
                if (progress >= 0.2 && progress < 0.8) {
                    const t = (progress - 0.2) / 0.6;
                    particles.forEach((particle, i) => {
                        const offset = (i / particles.length) * Math.PI * 2;
                        const spiral = new THREE.Vector3(
                            Math.cos(t * Math.PI * 2 + offset) * 0.2,
                            t * 0.3,
                            Math.sin(t * Math.PI * 2 + offset) * 0.2
                        );
                        particle.position.lerpVectors(startPos, endPos, t);
                        particle.position.add(spiral);
                        particle.material.opacity = Math.sin(t * Math.PI) * 0.8;
                    });
                } else if (progress >= 0.8) {
                    particles.forEach(p => p.material.opacity = 0);
                }
                
                if (progress >= 0.6) {
                    const t = (progress - 0.6) / 0.4;
                    const scale = 1 + Math.sin(t * Math.PI) * 0.3;
                    glow.scale.set(scale, scale, scale);
                    glow.material.opacity = Math.max(0, 0.6 * (1 - t));
                }
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnWallShatter(worldPos) {
        const duration = 800;
        const startTime = Date.now();
        const meshes = [];
        
        const chunkCount = 10;
        for (let i = 0; i < chunkCount; i++) {
            const size = 0.2 + Math.random() * 0.2;
            const chunkGeometry = new THREE.BoxGeometry(size, size, size);
            const chunkMaterial = new THREE.MeshStandardMaterial({
                color: inkColors.wall,
                roughness: 0.95
            });
            const chunk = new THREE.Mesh(chunkGeometry, chunkMaterial);
            
            chunk.position.set(
                worldPos.x + (Math.random() - 0.5) * 0.4,
                worldPos.y + (Math.random() - 0.5) * 0.4,
                worldPos.z + (Math.random() - 0.5) * 0.4
            );
            
            chunk.userData.velocity = new THREE.Vector3(
                (Math.random() - 0.5) * 1.2,
                0.5 + Math.random() * 0.8,
                (Math.random() - 0.5) * 1.2
            );
            
            chunk.userData.rotationVelocity = new THREE.Vector3(
                (Math.random() - 0.5) * 0.1,
                (Math.random() - 0.5) * 0.1,
                (Math.random() - 0.5) * 0.1
            );
            
            scene.add(chunk);
            meshes.push(chunk);
        }
        
        const originalCameraPos = camera.position.clone();
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                meshes.forEach(chunk => {
                    chunk.position.add(chunk.userData.velocity.clone().multiplyScalar(0.016));
                    chunk.userData.velocity.y -= 0.025;
                    
                    chunk.rotation.x += chunk.userData.rotationVelocity.x;
                    chunk.rotation.y += chunk.userData.rotationVelocity.y;
                    chunk.rotation.z += chunk.userData.rotationVelocity.z;
                    
                    chunk.material.opacity = Math.max(0, 1 - progress);
                    chunk.material.transparent = true;
                });
                
                if (progress < 0.1) {
                    const intensity = (1 - progress / 0.1) * 0.08;
                    camera.position.set(
                        originalCameraPos.x + (Math.random() - 0.5) * intensity,
                        originalCameraPos.y + (Math.random() - 0.5) * intensity,
                        originalCameraPos.z + (Math.random() - 0.5) * intensity
                    );
                } else {
                    camera.position.copy(originalCameraPos);
                }
            },
            cleanup: () => {
                camera.position.copy(originalCameraPos);
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnPoofEffect(worldPos) {
        const duration = 400;
        const startTime = Date.now();
        const meshes = [];
        
        // Create poof particles
        const particleCount = 12;
        const particles = [];
        
        for (let i = 0; i < particleCount; i++) {
            const angle = (i / particleCount) * Math.PI * 2;
            const pGeom = new THREE.SphereGeometry(0.06, 8, 8);
            const pMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color().setHSL(0.1 + Math.random() * 0.1, 0.6, 0.7),
                transparent: true,
                opacity: 0.9
            });
            const particle = new THREE.Mesh(pGeom, pMat);
            particle.position.copy(worldPos);
            
            particle.userData.velocity = new THREE.Vector3(
                Math.cos(angle) * (0.8 + Math.random() * 0.4),
                0.5 + Math.random() * 0.8,
                Math.sin(angle) * (0.8 + Math.random() * 0.4)
            );
            
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        // Central poof cloud
        const cloudGeom = new THREE.SphereGeometry(0.25, 12, 12);
        const cloudMat = new THREE.MeshBasicMaterial({
            color: 0xf5ebe0,
            transparent: true,
            opacity: 0.8
        });
        const cloud = new THREE.Mesh(cloudGeom, cloudMat);
        cloud.position.copy(worldPos);
        scene.add(cloud);
        meshes.push(cloud);
        
        // Sparkle ring
        const ringGeom = new THREE.RingGeometry(0.1, 0.3, 16);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xffd700,
            transparent: true,
            opacity: 0.7,
            side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeom, ringMat);
        ring.position.copy(worldPos);
        ring.rotation.x = -Math.PI / 2;
        scene.add(ring);
        meshes.push(ring);
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                // Animate particles outward and upward
                particles.forEach(particle => {
                    particle.position.add(particle.userData.velocity.clone().multiplyScalar(0.015));
                    particle.userData.velocity.y -= 0.02; // gravity
                    particle.material.opacity = Math.max(0, 0.9 * (1 - progress));
                    particle.scale.setScalar(1 - progress * 0.5);
                });
                
                // Animate cloud expanding and fading
                const cloudScale = 1 + progress * 1.5;
                cloud.scale.set(cloudScale, cloudScale, cloudScale);
                cloud.material.opacity = Math.max(0, 0.8 * (1 - progress));
                
                // Animate ring expanding
                const ringScale = 1 + progress * 2;
                ring.scale.set(ringScale, ringScale, ringScale);
                ring.material.opacity = Math.max(0, 0.7 * (1 - progress));
            },
            cleanup: () => {
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },
    
    spawnFlipFX(unitMesh, oldTeam, newTeam) {
        const duration = 500;
        const startTime = Date.now();
        const meshes = [];
        
        const worldPos = new THREE.Vector3();
        unitMesh.getWorldPosition(worldPos);
        
        const ringGeometry = new THREE.TorusGeometry(0.5, 0.08, 16, 32);
        const ringColor = newTeam === 'blue' ? inkColors.blue : inkColors.red;
        const ringMaterial = new THREE.MeshBasicMaterial({
            color: ringColor,
            transparent: true,
            opacity: 0
        });
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(worldPos.x, 0.02, worldPos.z);
        scene.add(ring);
        meshes.push(ring);
        
        const particles = [];
        const particleCount = 24;
        for (let i = 0; i < particleCount; i++) {
            const pGeometry = new THREE.PlaneGeometry(0.08, 0.08);
            const pMaterial = new THREE.MeshBasicMaterial({
                color: ringColor,
                transparent: true,
                opacity: 0
            });
            const particle = new THREE.Mesh(pGeometry, pMaterial);
            
            const angle = (i / particleCount) * Math.PI * 2;
            const radius = 0.3;
            particle.position.set(
                worldPos.x + Math.cos(angle) * radius,
                worldPos.y + 0.2,
                worldPos.z + Math.sin(angle) * radius
            );
            
            particle.userData.angle = angle;
            particle.userData.baseY = worldPos.y + 0.2;
            
            scene.add(particle);
            particles.push(particle);
            meshes.push(particle);
        }
        
        let glow;
        if (unitMesh.userData.isRogueSprite || unitMesh.userData.isTankSprite || unitMesh.userData.isWizardSprite || unitMesh.userData.isHealerSprite) {
            let glowTexture;
            if (unitMesh.userData.isRogueSprite) {
                glowTexture = unitMesh.userData.isRoguePig ? SHARED_RESOURCES.roguePigTexture : SHARED_RESOURCES.rogueTexture;
            } else if (unitMesh.userData.isTankSprite) {
                glowTexture = unitMesh.userData.tankGender === 'female' ? 
                    SHARED_RESOURCES.tankFemaleTexture : SHARED_RESOURCES.tankMaleTexture;
            } else if (unitMesh.userData.isWizardSprite) {
                if (unitMesh.userData.isHedgeyWizard) {
                    glowTexture = SHARED_RESOURCES.hedgeyWizardTexture;
                } else {
                    glowTexture = unitMesh.userData.wizardGender === 'female' ? 
                        SHARED_RESOURCES.wizardFemaleTexture : SHARED_RESOURCES.wizardMaleTexture;
                }
            } else if (unitMesh.userData.isHealerSprite) {
                glowTexture = SHARED_RESOURCES.healerTexture;
            }
            
            const glowMaterial = new THREE.SpriteMaterial({
                map: glowTexture,
                color: ringColor,
                transparent: true,
                opacity: 0
            });
            glow = new THREE.Sprite(glowMaterial);
            glow.scale.copy(unitMesh.scale).multiplyScalar(1.2);
            glow.position.copy(unitMesh.position);
            glow.position.z -= 0.01;
        }
        scene.add(glow);
        meshes.push(glow);
        
        const originalY = unitMesh.position.y;
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                if (progress < 0.2) {
                    const t = progress / 0.2;
                    ring.scale.setScalar(1 + t * 0.5);
                    ring.material.opacity = 0.8 * (1 - t);
                } else {
                    ring.material.opacity = 0;
                }
                
                if (progress < 0.5) {
                    const t = progress / 0.5;
                    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                    const jumpHeight = 0.35;
                    unitMesh.position.y = originalY + Math.sin(eased * Math.PI) * jumpHeight;
                } else {
                    unitMesh.position.y = originalY;
                }
                
                if (progress >= 0.2) {
                    const t = (progress - 0.2) / 0.8;
                    particles.forEach(particle => {
                        const rotationSpeed = 0.1;
                        const currentAngle = particle.userData.angle + t * Math.PI * 4;
                        const radius = 0.3 + t * 0.1;
                        
                        particle.position.x = worldPos.x + Math.cos(currentAngle) * radius;
                        particle.position.z = worldPos.z + Math.sin(currentAngle) * radius;
                        particle.position.y = particle.userData.baseY + t * 0.8;
                        
                        particle.material.opacity = Math.max(0, 1 - t);
                        particle.lookAt(camera.position);
                    });
                }
                
                if (progress >= 0.5) {
                    const t = (progress - 0.5) / 0.5;
                    glow.position.copy(unitMesh.position);
                    glow.material.opacity = Math.max(0, 0.4 * (1 - t));
                }
            },
            cleanup: () => {
                unitMesh.position.y = originalY;
                meshes.forEach(mesh => disposeObject3D(mesh));
            }
        });
    },

    spawnHPBarChunkShrink(healthBar, damage) {
        const duration = 150;
        const startTime = Date.now();
        
        const fillBar = healthBar.querySelector('.hp-bar-missing');
        const originalWidth = parseFloat(fillBar.style.width);
        
        this.activeEffects.push({
            startTime,
            duration,
            update: (progress) => {
                const eased = 1 - Math.pow(1 - progress, 3);
            },
            cleanup: () => {
            }
        });
    }
};

// Safe timeout helper
function safeTimeout(fn, ms) {
    const runIdAtSchedule = gameState.runId;
    return setTimeout(() => {
        if (gameState.runId !== runIdAtSchedule) return;
        fn();
    }, ms);
}

// Unit Classes Configuration
const unitClasses = {
    wizard: {
        shape: 'sprite',
        maxHP: 60,
        moveRange: 2,
        meleeRange: 1,
        meleeDamage: 10,
        rangedRange: 4,
        rangedDamage: 30,
        attackRange: 4,
        value: 3
    },
    tank: {
        shape: 'sprite',
        maxHP: 120,
        moveRange: 3,
        meleeRange: 1,
        meleeDamage: 35,
        rangedRange: 0,
        rangedDamage: 0,
        attackRange: 1,
        value: 1
    },
    rogue: {
        shape: 'sprite',
        maxHP: 90,
        moveRange: 3,
        meleeRange: 1,
        meleeDamage: 20,
        rangedRange: 3,
        rangedDamage: 20,
        attackRange: 3,
        value: 2
    },
    healer: {
        shape: 'sprite',
        maxHP: 25,
        moveRange: 3,
        meleeRange: 0,
        meleeDamage: 0,
        rangedRange: 4,
        rangedDamage: 0,
        attackRange: 4,
        value: 2
    }
};

// Ink color palette
const inkColors = {
    blue: 0x3a8bff,
    red: 0xff3a3a,
    wall: 0x3a3a3a,
    paper: 0xe8ddd0,
    outline: 0x111111
};

// Three.js Scene Setup
let scene, camera, renderer, raycaster, mouse;
let gridHelper, groundPlane;
let moveIndicators = [];
let attackIndicators = [];
let attackRangeIndicators = [];
let wallClimbIndicators = [];
let wallBreakIndicators = [];
let healIndicators = [];
let controls;
let paperTexture;

// Camera animation state
let cameraAnimating = false;
let cameraAnimationStart = 0;
let cameraAnimationDuration = 300;
let cameraStartPos = new THREE.Vector3();
let cameraTargetPos = new THREE.Vector3();
let cameraStartTarget = new THREE.Vector3();
let cameraTargetTarget = new THREE.Vector3();

// Default camera state
let defaultCameraState = null;

// Helper functions
function key(x, y) {
    return `${x},${y}`;
}

function isWall(x, y) {
    return gameState.walls.has(key(x, y));
}

function inBounds(x, y) {
    return x >= 0 && x < gameState.boardWidth && y >= 0 && y < gameState.boardHeight;
}

function isPotionTile(x, y) {
    return gameState.potions.some(p => p.x === x && p.y === y);
}

function getPotionAt(x, y) {
    return gameState.potions.find(p => p.x === x && p.y === y);
}

// Check if tile has merchant frok
function isMerchantFrokTile(x, y) {
    return gameState.merchantFrok && gameState.merchantFrok.x === x && gameState.merchantFrok.y === y;
}

// Check if tile has town (town occupies 2x2 tiles, with x,y being bottom-left)
function isTownTile(x, y) {
    if (!gameState.town) return false;
    const tx = gameState.town.x;
    const ty = gameState.town.y;
    // Town occupies tiles: (tx, ty), (tx+1, ty), (tx, ty+1), (tx+1, ty+1)
    return (x >= tx && x <= tx + 1 && y >= ty && y <= ty + 1);
}

// Check if Town movement bonus is active (Story Mode only, Town must exist and be visible)
function isTownMovementBonusActive() {
    // Only in Story Mode
    if (selectedGameMode !== 'story') return false;
    // Town must exist
    if (!gameState.town) return false;
    // Town mesh must exist and be visible
    if (!gameState.town.mesh) return false;
    if (gameState.town.mesh.visible === false) return false;
    return true;
}

// Check if we're in "roam mode" - Story Mode with town visible on board
function isRoamModeActive() {
    return isTownMovementBonusActive();
}

// Check if tile has a campfire
function isCampfireTile(x, y) {
    return roamModeCampfire && roamModeCampfire.x === x && roamModeCampfire.y === y;
}

// Get the hedgey wizard unit (first wizard created)
function getHedgeyWizard() {
    if (!firstWizardId) return null;
    return gameState.units.find(u => u.id === firstWizardId && u.isHedgeyWizard);
}

// Ensure hedgey wizard is selected in roam mode
function ensureHedgeyWizardSelectedInRoamMode() {
    if (!isRoamModeActive()) return;
    
    const hedgey = getHedgeyWizard();
    if (!hedgey) return;
    
    // Only auto-select if no unit is currently selected or if selected unit isn't hedgey
    if (!gameState.selectedUnit || gameState.selectedUnit.id !== hedgey.id) {
        // Reset hedgey's action state so they can always be controlled
        hedgey.hasMoved = false;
        hedgey.hasAttacked = false;
        hedgey.hasActed = false;
        updateUnitStatusRing(hedgey);
        
        selectUnit(hedgey);
    }
}

// Get effective movement range for a unit (considers Town bonus)
function getEffectiveMoveRange(unit) {
    if (isTownMovementBonusActive()) {
        return 20; // All units get 20 movement when Town is on the board in Story Mode
    }
    return unit.moveRange;
}

// Helper for RPC calls that return arrays for table-returning functions
function firstRow(data) {
    return Array.isArray(data) ? data[0] : data;
}

// Unified RPC row parser
function rpcRow(data) {
    return Array.isArray(data) ? data[0] : data;
}

// Build a plain object from an error for safe serialization
function extractErrorFields(obj) {
    if (!obj) return null;
    const plain = {};
    // Standard error fields
    if (obj.message !== undefined) plain.message = obj.message;
    if (obj.code !== undefined) plain.code = obj.code;
    if (obj.details !== undefined) plain.details = obj.details;
    if (obj.hint !== undefined) plain.hint = obj.hint;
    if (obj.status !== undefined) plain.status = obj.status;
    if (obj.name !== undefined) plain.name = obj.name;
    if (obj.stack !== undefined) plain.stack = obj.stack;
    // Supabase/PostgREST specific
    if (obj.statusCode !== undefined) plain.statusCode = obj.statusCode;
    if (obj.error !== undefined) plain.error = obj.error;
    // If obj is a plain object, copy top-level keys we might have missed
    if (typeof obj === 'object') {
        for (const k of Object.keys(obj)) {
            if (plain[k] === undefined) {
                try {
                    plain[k] = obj[k];
                } catch (e) { /* ignore */ }
            }
        }
    }
    return plain;
}

// Guess likely cause from error fields
function guessErrorCause(errObj) {
    if (!errObj) return null;
    const msg = (errObj.message || '').toLowerCase();
    const code = (errObj.code || '').toLowerCase();
    const hint = (errObj.hint || '').toLowerCase();
    const details = (errObj.details || '').toLowerCase();
    const status = errObj.status || errObj.statusCode;
    
    if (msg.includes('function') && (msg.includes('not exist') || msg.includes('does not exist'))) {
        return 'LIKELY: function not found / signature mismatch (check rpc name and arg names match sql function)';
    }
    if (msg.includes('could not find') || code === '42883') {
        return 'LIKELY: function not found / signature mismatch';
    }
    if (msg.includes('permission denied') || code === '42501' || status === 403) {
        return 'LIKELY: permission denied / anon cannot execute (check RLS and GRANT EXECUTE)';
    }
    if (msg.includes('payload too large') || msg.includes('body') && msg.includes('size') || status === 413) {
        return 'LIKELY: payload too large';
    }
    if (msg.includes('network') || msg.includes('cors') || msg.includes('failed to fetch') || msg.includes('load failed')) {
        return 'LIKELY: network/cors issue';
    }
    if (code === 'PGRST') {
        return 'LIKELY: PostgREST error - check function exists and is exposed';
    }
    return null;
}

// Multiplayer error helper - loud on-screen errors with full details
function mpErr(msg, obj) {
    const el = document.getElementById('mp-debug');
    const extracted = extractErrorFields(obj);
    const cause = guessErrorCause(extracted);
    
    // Build alert text with key error fields
    let alertText = `[MP] ${msg}`;
    if (extracted) {
        if (extracted.message) alertText += `\nmessage: ${extracted.message}`;
        if (extracted.code) alertText += `\ncode: ${extracted.code}`;
        if (extracted.details) alertText += `\ndetails: ${extracted.details}`;
        if (extracted.hint) alertText += `\nhint: ${extracted.hint}`;
        if (extracted.status || extracted.statusCode) alertText += `\nstatus: ${extracted.status || extracted.statusCode}`;
    }
    if (cause) {
        alertText += `\n\n${cause}`;
    }
    
    // Log to event log
    logEvent(`[MP ERROR] ${msg}`);
    if (extracted) logEvent(`[MP DATA] ${JSON.stringify(extracted)}`.slice(0, 800));
    
    // Write verbose block to #mp-debug overlay
    if (el) {
        // Only show if debug overlay is toggled visible
        if (debugOverlayVisible) {
            el.style.display = 'block';
        }
        let block = `\n========== MP ERROR ==========\n`;
        block += `msg: ${msg}\n`;
        block += `time: ${new Date().toISOString()}\n`;
        if (extracted) {
            block += `--- error fields ---\n`;
            block += JSON.stringify(extracted, null, 2) + '\n';
        }
        if (cause) {
            block += `--- likely cause ---\n${cause}\n`;
        }
        block += `==============================\n`;
        el.textContent = (el.textContent + block).slice(-12000);
    }
    
    try { alert(alertText); } catch(e) {}
}

// Multiplayer debug helpers
function mpDebug(msg, obj) {
    const el = document.getElementById('mp-debug');
    const extra = obj ? ("\n" + JSON.stringify(obj, null, 2)) : "";
    const line = `[mp] ${msg}${extra}\n`;
    logEvent(`[MP] ${msg}`);
    if (el) {
        // Only show if debug overlay is toggled visible
        if (debugOverlayVisible) {
            el.style.display = 'block';
        }
        el.textContent = (el.textContent + line).slice(-12000);
    }
}

function mpFail(msg, obj) {
    mpErr(msg, obj);
}

function isCoinTile(x, y) {
    return gameState.coins.some(c => c.x === x && c.y === y);
}

function getCoinAt(x, y) {
    return gameState.coins.find(c => c.x === x && c.y === y);
}

function isBookTile(x, y) {
    return gameState.books.some(b => b.x === x && b.y === y);
}

function getBookAt(x, y) {
    return gameState.books.find(b => b.x === x && b.y === y);
}

function isAnyItemTile(x, y) {
    return isPotionTile(x, y) || isMerchantFrokTile(x, y) || isCoinTile(x, y) || isBookTile(x, y) || isTownTile(x, y) || isCampfireTile(x, y);
}

function isOccupied(x, y) {
    return gameState.units.some(u => u.gridX === x && u.gridY === y);
}

// Get available attack types for a unit class
function getAvailableAttacks(unitClass) {
    switch(unitClass) {
        case 'tank': return ['melee'];
        case 'wizard': return ['ranged'];
        case 'rogue': return ['melee', 'ranged'];
        case 'healer': return ['heal'];
        default: return ['melee'];
    }
}

// Fix attack selection for current unit
function fixAttackSelection(unit) {
    const available = getAvailableAttacks(unit.className);
    
    if (!available.includes(gameState.selectedAttackType)) {
        if (unit.className === 'tank') {
            gameState.selectedAttackType = 'melee';
        } else if (unit.className === 'wizard') {
            gameState.selectedAttackType = 'ranged';
        } else if (unit.className === 'rogue') {
            gameState.selectedAttackType = 'ranged';
        } else if (unit.className === 'healer') {
            gameState.selectedAttackType = 'heal';
        }
    }
}

// Bresenham supercover for line-of-sight
function getLineCells(ax, ay, bx, by) {
    const cells = [];
    const dx = Math.abs(bx - ax);
    const dy = Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx - dy;
    
    let x = ax;
    let y = ay;
    
    while (true) {
        cells.push({x, y});
        
        if (x === bx && y === by) break;
        
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            x += sx;
        }
        if (e2 < dx) {
            err += dx;
            y += sy;
        }
    }
    
    return cells;
}

// True line-of-sight: walls and units block, but exclude endpoints
function hasLineOfSight(ax, ay, bx, by) {
    const cells = getLineCells(ax, ay, bx, by);
    
    for (let i = 1; i < cells.length - 1; i++) {
        const cell = cells[i];
        
        if (isWall(cell.x, cell.y)) {
            return false;
        }
        
        if (isOccupied(cell.x, cell.y)) {
            return false;
        }
    }
    
    return true;
}

// Dijkstra pathfinding with unit collision
function dijkstraReachable(unit) {
    const effectiveMoveRange = getEffectiveMoveRange(unit);
    const moveBudget = effectiveMoveRange * ORTH_COST;
    const startKey = key(unit.gridX, unit.gridY);
    
    const costs = new Map();
    costs.set(startKey, 0);
    
    const prev = new Map();
    prev.set(startKey, null);
    
    const queue = [[0, unit.gridX, unit.gridY]];
    
    const occupied = new Set();
    gameState.units.forEach(u => {
        if (u.id !== unit.id) {
            occupied.add(key(u.gridX, u.gridY));
        }
    });
    
    const neighbors = [
        {dx: 1, dy: 0, cost: ORTH_COST},
        {dx: -1, dy: 0, cost: ORTH_COST},
        {dx: 0, dy: 1, cost: ORTH_COST},
        {dx: 0, dy: -1, cost: ORTH_COST},
        {dx: 1, dy: 1, cost: DIAG_COST},
        {dx: 1, dy: -1, cost: DIAG_COST},
        {dx: -1, dy: 1, cost: DIAG_COST},
        {dx: -1, dy: -1, cost: DIAG_COST}
    ];
    
    while (queue.length > 0) {
        queue.sort((a, b) => a[0] - b[0]);
        const [currentCost, x, y] = queue.shift();
        
        const currentKey = key(x, y);
        
        if (currentCost > costs.get(currentKey)) {
            continue;
        }
        
        for (const {dx, dy, cost} of neighbors) {
            const nx = x + dx;
            const ny = y + dy;
            const nKey = key(nx, ny);
            
            if (!inBounds(nx, ny)) continue;
            
            if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
                const corner1 = key(x + dx, y);
                const corner2 = key(x, y + dy);
                
                const corner1Blocked = isWall(x + dx, y) || occupied.has(corner1);
                const corner2Blocked = isWall(x, y + dy) || occupied.has(corner2);
                
                if (corner1Blocked || corner2Blocked) {
                    continue;
                }
            }
            
            if (unit.className !== 'rogue' && isWall(nx, ny)) continue;
            
            if (occupied.has(nKey)) continue;
            
            const newCost = currentCost + cost;
            
            if (newCost > moveBudget) continue;
            
            const oldCost = costs.get(nKey);
            if (oldCost === undefined || newCost < oldCost) {
                costs.set(nKey, newCost);
                prev.set(nKey, {x, y});
                queue.push([newCost, nx, ny]);
            }
        }
    }
    
    const reachable = [];
    for (const [tileKey, cost] of costs.entries()) {
        if (tileKey === startKey) continue;
        const [x, y] = tileKey.split(',').map(Number);
        reachable.push({x, y, cost});
    }
    
    return {reachable, prev, costs};
}

function reconstructPath(prev, startX, startY, endX, endY) {
    const path = [];
    let current = {x: endX, y: endY};
    
    while (current) {
        path.unshift(current);
        const prevTile = prev.get(key(current.x, current.y));
        if (!prevTile) break;
        if (prevTile.x === startX && prevTile.y === startY) break;
        current = prevTile;
    }
    
    return path;
}

function createPaperTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    
    ctx.fillStyle = '#e8ddd0';
    ctx.fillRect(0, 0, 512, 512);
    
    const imageData = ctx.getImageData(0, 0, 512, 512);
    const data = imageData.data;
    
    for (let i = 0; i < data.length; i += 4) {
        const noise = (Math.random() - 0.5) * 15;
        data[i] += noise;
        data[i + 1] += noise;
        data[i + 2] += noise;
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1);
    
    return texture;
}

function createOutline(geometry, scale = 1.06) {
    const outlineGeometry = geometry.clone();
    const outlineMaterial = new THREE.MeshBasicMaterial({
        color: inkColors.outline,
        side: THREE.BackSide
    });
    const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
    outline.scale.multiplyScalar(scale);
    return outline;
}

// Unified sprite creation helper
function createUnitSprite(texture, teamColor, userData) {
    const baseSpriteMaterial = new THREE.SpriteMaterial({
        map: texture, transparent: true, alphaTest: 0.3, depthWrite: false, color: 0xffffff, opacity: 1.0
    });
    const baseSprite = new THREE.Sprite(baseSpriteMaterial);
    baseSprite.scale.set(1.0, 1.0, 1.0);
    baseSprite.center.set(0.5, 0.0);
    baseSprite.renderOrder = 10;
    
    const tintSpriteMaterial = new THREE.SpriteMaterial({
        map: texture, transparent: true, alphaTest: 0.3, depthWrite: false,
        color: teamColor, opacity: 0.35, blending: THREE.AdditiveBlending
    });
    const tintSprite = new THREE.Sprite(tintSpriteMaterial);
    tintSprite.scale.set(1.0, 1.0, 1.0);
    tintSprite.center.set(0.5, 0.0);
    tintSprite.position.y = 0.001;
    tintSprite.renderOrder = 11;
    
    const group = new THREE.Group();
    group.add(baseSprite);
    group.add(tintSprite);
    group.userData = { ...userData, baseSprite, tintSprite };
    return group;
}

function createRogueSprite(teamColor, isRoguePig = false) {
    const texture = isRoguePig ? SHARED_RESOURCES.roguePigTexture : SHARED_RESOURCES.rogueTexture;
    return createUnitSprite(texture, teamColor, { isRogueSprite: true, isRoguePig });
}

function createTankSprite(teamColor, gender, isBoarbarian = false) {
    const texture = isBoarbarian ? SHARED_RESOURCES.boarbarianTexture :
        (gender === 'female' ? SHARED_RESOURCES.tankFemaleTexture : SHARED_RESOURCES.tankMaleTexture);
    return createUnitSprite(texture, teamColor, { isTankSprite: true, tankGender: gender, isBoarbarian });
}

function createWizardSprite(teamColor, gender, isHedgeyWizard = false) {
    const texture = isHedgeyWizard ? SHARED_RESOURCES.hedgeyWizardTexture :
        (gender === 'female' ? SHARED_RESOURCES.wizardFemaleTexture : SHARED_RESOURCES.wizardMaleTexture);
    return createUnitSprite(texture, teamColor, { isWizardSprite: true, wizardGender: gender, isHedgeyWizard });
}

function createHealerSprite(teamColor, gender) {
    return createUnitSprite(SHARED_RESOURCES.healerTexture, teamColor, { isHealerSprite: true, healerGender: gender });
}

// Get the town texture URL for the current stage, with fallback
function getTownTextureUrl(stage) {
    return `https://decentricity.github.io/town/${stage}.png`;
}

// Create town sprite (2x tile size, no team color)
function createTownSprite() {
    const textureLoader = new THREE.TextureLoader();
    const stageUrl = getTownTextureUrl(gameState.stage);
    const fallbackUrl = SHARED_RESOURCES.townTextureFallback;
    
    // Create sprite material with a placeholder - we'll update it when texture loads
    const spriteMaterial = new THREE.SpriteMaterial({
        transparent: true,
        alphaTest: 0.3,
        depthWrite: false,
        color: 0xffffff,
        opacity: 1.0
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    // Town is 2x the size of a normal tile (normal sprites are 1.0, so town is 2.0)
    sprite.scale.set(2.0, 2.0, 2.0);
    sprite.center.set(0.5, 0.0);
    sprite.renderOrder = 10;
    
    const group = new THREE.Group();
    group.add(sprite);
    
    group.userData.isTownSprite = true;
    group.userData.baseSprite = sprite;
    
    // Try to load the stage-specific texture, fall back to default on error
    textureLoader.load(
        stageUrl,
        // onLoad success
        (texture) => {
            spriteMaterial.map = texture;
            spriteMaterial.needsUpdate = true;
        },
        // onProgress (not used)
        undefined,
        // onError - load fallback
        (error) => {
            console.log(`Failed to load town texture for stage ${gameState.stage}, using fallback`);
            textureLoader.load(
                fallbackUrl,
                (fallbackTexture) => {
                    spriteMaterial.map = fallbackTexture;
                    spriteMaterial.needsUpdate = true;
                }
            );
        }
    );
    
    return group;
}

// Create merchant frok sprite (no team color)
// Uses merchantfrok.png when Roam Mode is OFF, merchantmaru.png when Roam Mode is ON
function createMerchantFrokSprite() {
    // Check if roam mode is active to determine which texture to use
    const useMaruSprite = isRoamModeActive();
    
    // Load appropriate texture
    let texture;
    if (useMaruSprite && SHARED_RESOURCES.merchantMaruTexture) {
        texture = SHARED_RESOURCES.merchantMaruTexture;
    } else {
        texture = SHARED_RESOURCES.merchantFrokTexture;
    }
    
    const spriteMaterial = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.3,
        depthWrite: false,
        color: 0xffffff,
        opacity: 1.0
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.scale.set(1.0, 1.0, 1.0);
    sprite.center.set(0.5, 0.0);
    sprite.renderOrder = 10;
    
    const group = new THREE.Group();
    group.add(sprite);
    
    group.userData.isMerchantFrokSprite = true;
    group.userData.isMerchantMaru = useMaruSprite;
    group.userData.baseSprite = sprite;
    
    return group;
}

function createPotionMesh() {
    const group = new THREE.Group();
    
    const bodyGeometry = new THREE.CylinderGeometry(0.15, 0.18, 0.35, 12);
    const glassMaterial = new THREE.MeshToonMaterial({
        color: 0x9966ff,
        transparent: true,
        opacity: 0.6,
        flatShading: true
    });
    const body = new THREE.Mesh(bodyGeometry, glassMaterial);
    body.position.y = 0.175;
    
    const bodyOutline = createOutline(bodyGeometry, 1.08);
    bodyOutline.position.copy(body.position);
    group.add(bodyOutline);
    group.add(body);
    
    const liquidGeometry = new THREE.CylinderGeometry(0.13, 0.16, 0.3, 12);
    const liquidMaterial = new THREE.MeshToonMaterial({
        color: 0xaa55ff,
        transparent: true,
        opacity: 0.9,
        flatShading: true
    });
    const liquid = new THREE.Mesh(liquidGeometry, liquidMaterial);
    liquid.position.y = 0.15;
    group.add(liquid);
    
    const neckGeometry = new THREE.CylinderGeometry(0.08, 0.12, 0.15, 8);
    const neck = new THREE.Mesh(neckGeometry, glassMaterial);
    neck.position.y = 0.425;
    
    const neckOutline = createOutline(neckGeometry, 1.1);
    neckOutline.position.copy(neck.position);
    group.add(neckOutline);
    group.add(neck);
    
    const capGeometry = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 8);
    const capMaterial = new THREE.MeshToonMaterial({
        color: 0x2a2a2a,
        flatShading: true
    });
    const cap = new THREE.Mesh(capGeometry, capMaterial);
    cap.position.y = 0.54;
    
    const capOutline = createOutline(capGeometry, 1.1);
    capOutline.position.copy(cap.position);
    group.add(capOutline);
    group.add(cap);
    
    const labelGeometry = new THREE.CylinderGeometry(0.16, 0.17, 0.08, 12);
    const labelMaterial = new THREE.MeshToonMaterial({
        color: 0xf5ebe0,
        flatShading: true
    });
    const label = new THREE.Mesh(labelGeometry, labelMaterial);
    label.position.y = 0.25;
    group.add(label);
    
    group.userData = {
        baseY: 0,
        time: Math.random() * Math.PI * 2
    };
    
    return group;
}

function spawnPotion() {
    if (gameState.potions.length >= gameState.maxPotions) return;
    
    const validTiles = [];
    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isPotionTile(x, y) && !isMerchantFrokTile(x, y)) {
                validTiles.push({x, y});
            }
        }
    }
    
    if (validTiles.length === 0) return;
    
    const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
    const meshGroup = createPotionMesh();
    meshGroup.position.set(tile.x + 0.5, 0, tile.y + 0.5);
    meshGroup.userData.baseY = 0;
    scene.add(meshGroup);
    
    const potion = {
        id: `potion-${Date.now()}-${Math.random()}`,
        x: tile.x,
        y: tile.y,
        meshGroup
    };
    
    gameState.potions.push(potion);
    logEvent(`AN INKWELL APPEARS AT (${tile.x}, ${tile.y})`);
}

// Spawn town at a corner of the map (single player only, 2x2 tile footprint)
function spawnTown() {
    // Only spawn in single player mode
    if (gameState.isMultiplayer) return;
    
    if (gameState.town) {
        disposeObject3D(gameState.town.mesh);
        gameState.town = null;
    }
    
    // After spawning town, ensure hedgey wizard is selected for roam mode
    // (scheduled after town is fully created below)
    
    // Define corner positions (bottom-left of the 2x2 town area)
    // Corners: (0,0), (0, height-2), (width-2, 0), (width-2, height-2)
    const corners = [
        { x: 0, y: 0 },
        { x: 0, y: gameState.boardHeight - 2 },
        { x: gameState.boardWidth - 2, y: 0 },
        { x: gameState.boardWidth - 2, y: gameState.boardHeight - 2 }
    ];
    
    // Find a valid corner (check all 4 tiles of 2x2 area)
    const validCorners = corners.filter(corner => {
        for (let dx = 0; dx <= 1; dx++) {
            for (let dy = 0; dy <= 1; dy++) {
                const tx = corner.x + dx;
                const ty = corner.y + dy;
                if (!inBounds(tx, ty)) return false;
                if (isWall(tx, ty) || isOccupied(tx, ty) || isPotionTile(tx, ty) || 
                    isMerchantFrokTile(tx, ty) || isCoinTile(tx, ty) || isBookTile(tx, ty)) {
                    return false;
                }
            }
        }
        return true;
    });
    
    if (validCorners.length === 0) {
        // Fallback: clear walls/items at first corner to make room
        const fallbackCorner = corners[0];
        for (let dx = 0; dx <= 1; dx++) {
            for (let dy = 0; dy <= 1; dy++) {
                const tx = fallbackCorner.x + dx;
                const ty = fallbackCorner.y + dy;
                if (inBounds(tx, ty)) {
                    // Remove wall if present
                    const wallKey = key(tx, ty);
                    if (gameState.walls.has(wallKey)) {
                        gameState.walls.delete(wallKey);
                        const meshesToRemove = gameState.wallMeshes.filter(m => 
                            m.userData.gx === tx && m.userData.gy === ty
                        );
                        meshesToRemove.forEach(mesh => disposeObject3D(mesh));
                        gameState.wallMeshes = gameState.wallMeshes.filter(m => 
                            !(m.userData.gx === tx && m.userData.gy === ty)
                        );
                    }
                    // Remove potion if present
                    const potion = getPotionAt(tx, ty);
                    if (potion) {
                        disposeObject3D(potion.meshGroup);
                        gameState.potions = gameState.potions.filter(p => p.id !== potion.id);
                    }
                    // Remove coin if present
                    const coin = getCoinAt(tx, ty);
                    if (coin) {
                        disposeObject3D(coin.mesh);
                        gameState.coins = gameState.coins.filter(c => c.id !== coin.id);
                    }
                    // Remove book if present
                    const book = getBookAt(tx, ty);
                    if (book) {
                        disposeObject3D(book.mesh);
                        gameState.books = gameState.books.filter(b => b.id !== book.id);
                    }
                }
            }
        }
        validCorners.push(fallbackCorner);
    }
    
    // Pick a random valid corner
    const tile = validCorners[Math.floor(Math.random() * validCorners.length)];
    const mesh = createTownSprite();
    // Position town at center of the 2x2 area (tile.x + 1, tile.y + 1 is the center)
    mesh.position.set(tile.x + 1, 0.01, tile.y + 1);
    mesh.castShadow = true;
    scene.add(mesh);
    
    gameState.town = {
        x: tile.x,
        y: tile.y,
        mesh
    };
    
    logEvent(`TOWN APPEARS AT CORNER (${tile.x}, ${tile.y})!`);
    
    // Clear potions and books from the board when entering Roam Mode (coins stay)
    clearPotionsAndBooksForRoamMode();
    
    // Update merchant sprite to use Maru texture in Roam Mode
    updateMerchantSpriteForRoamMode();
    
    // Spawn campfire for Roam Mode
    safeTimeout(() => {
        spawnCampfire();
    }, 200);
    
    // In story mode, auto-select hedgey wizard for roam mode
    safeTimeout(() => {
        ensureHedgeyWizardSelectedInRoamMode();
    }, 100);
}

// Remove town from the game board
function removeTown() {
    if (gameState.town) {
        disposeObject3D(gameState.town.mesh);
        gameState.town = null;
        logEvent(`TOWN REMOVED FROM BOARD`);
    }
    // Also remove campfire when town is removed (Roam Mode ends)
    removeCampfire();
    
    // Revert merchant sprite back to Frok texture when leaving Roam Mode
    revertMerchantSpriteFromRoamMode();
}

// Update merchant sprite to use Maru texture when entering Roam Mode
function updateMerchantSpriteForRoamMode() {
    if (!gameState.merchantFrok) return;
    
    // Already using Maru sprite
    if (gameState.merchantFrok.mesh && gameState.merchantFrok.mesh.userData.isMerchantMaru) return;
    
    const oldMesh = gameState.merchantFrok.mesh;
    const oldX = gameState.merchantFrok.x;
    const oldY = gameState.merchantFrok.y;
    
    // Spawn poof effect at old position
    VFXManager.spawnPoofEffect(new THREE.Vector3(oldX + 0.5, 0.5, oldY + 0.5));
    
    // Dispose old mesh
    disposeObject3D(oldMesh);
    
    // Find a new valid position that doesn't overlap with anything
    const newPos = findValidMerchantPosition(oldX, oldY);
    
    // Create new mesh with Maru texture (isRoamModeActive() will return true now)
    const newMesh = createMerchantFrokSprite();
    newMesh.position.set(newPos.x + 0.5, 0.01, newPos.y + 0.5);
    newMesh.castShadow = true;
    scene.add(newMesh);
    
    gameState.merchantFrok.x = newPos.x;
    gameState.merchantFrok.y = newPos.y;
    gameState.merchantFrok.mesh = newMesh;
    
    // Spawn poof effect at new position (slightly delayed for effect)
    safeTimeout(() => {
        VFXManager.spawnPoofEffect(new THREE.Vector3(newPos.x + 0.5, 0.5, newPos.y + 0.5));
    }, 150);
    
    logEvent(`MERCHANT TRANSFORMS INTO MARU AT (${newPos.x}, ${newPos.y})!`);
}

// Revert merchant sprite back to Frok texture when leaving Roam Mode
function revertMerchantSpriteFromRoamMode() {
    if (!gameState.merchantFrok) return;
    
    // Already using Frok sprite
    if (gameState.merchantFrok.mesh && !gameState.merchantFrok.mesh.userData.isMerchantMaru) return;
    
    const oldMesh = gameState.merchantFrok.mesh;
    const oldX = gameState.merchantFrok.x;
    const oldY = gameState.merchantFrok.y;
    
    // Spawn poof effect at old position
    VFXManager.spawnPoofEffect(new THREE.Vector3(oldX + 0.5, 0.5, oldY + 0.5));
    
    // Dispose old mesh
    disposeObject3D(oldMesh);
    
    // Find a new valid position that doesn't overlap with anything
    const newPos = findValidMerchantPosition(oldX, oldY);
    
    // Create new mesh with Frok texture (isRoamModeActive() will return false now)
    const newMesh = createMerchantFrokSprite();
    newMesh.position.set(newPos.x + 0.5, 0.01, newPos.y + 0.5);
    newMesh.castShadow = true;
    scene.add(newMesh);
    
    gameState.merchantFrok.x = newPos.x;
    gameState.merchantFrok.y = newPos.y;
    gameState.merchantFrok.mesh = newMesh;
    
    // Spawn poof effect at new position (slightly delayed for effect)
    safeTimeout(() => {
        VFXManager.spawnPoofEffect(new THREE.Vector3(newPos.x + 0.5, 0.5, newPos.y + 0.5));
    }, 150);
    
    logEvent(`MERCHANT REVERTS TO FROK AT (${newPos.x}, ${newPos.y})!`);
}

// Find a valid position for merchant that doesn't overlap with anything
function findValidMerchantPosition(excludeX, excludeY) {
    const validTiles = [];
    
    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            // Skip the excluded position (current position)
            if (x === excludeX && y === excludeY) continue;
            
            // Check all blocking conditions
            if (isWall(x, y)) continue;
            if (isOccupied(x, y)) continue;
            if (isPotionTile(x, y)) continue;
            if (isCoinTile(x, y)) continue;
            if (isBookTile(x, y)) continue;
            if (isTownTile(x, y)) continue;
            if (isCampfireTile(x, y)) continue;
            
            validTiles.push({x, y});
        }
    }
    
    if (validTiles.length === 0) {
        // Fallback to original position if no valid tiles found
        return { x: excludeX, y: excludeY };
    }
    
    // Pick a random valid tile
    return validTiles[Math.floor(Math.random() * validTiles.length)];
}

// Clear potions and books from the board with poof effect (called when entering Roam Mode)
// NOTE: Coins are NOT removed during roam mode
function clearPotionsAndBooksForRoamMode() {
    // Remove all potions (inkwells) with poof effect
    gameState.potions.forEach(p => {
        // Spawn poof effect at potion position
        VFXManager.spawnPoofEffect(new THREE.Vector3(p.x + 0.5, 0.3, p.y + 0.5));
        disposeObject3D(p.meshGroup);
    });
    const potionCount = gameState.potions.length;
    gameState.potions = [];
    
    // Remove all books with poof effect
    gameState.books.forEach(b => {
        // Spawn poof effect at book position
        VFXManager.spawnPoofEffect(new THREE.Vector3(b.x + 0.5, 0.3, b.y + 0.5));
        disposeObject3D(b.mesh);
    });
    const bookCount = gameState.books.length;
    gameState.books = [];
    
    if (potionCount > 0 || bookCount > 0) {
        logEvent(`ROAM MODE: CLEARED ${potionCount} INKWELLS AND ${bookCount} BOOKS FROM BOARD`);
    }
}

// Create campfire mesh with 3D model and light particle effects
function createCampfireMesh() {
    const group = new THREE.Group();
    
    // Base logs - crossed wooden logs
    const logGeometry = new THREE.CylinderGeometry(0.06, 0.08, 0.5, 8);
    const logMaterial = new THREE.MeshToonMaterial({
        color: 0x5c4033,
        flatShading: true
    });
    
    // Log 1 (diagonal)
    const log1 = new THREE.Mesh(logGeometry, logMaterial);
    log1.rotation.z = Math.PI / 2;
    log1.rotation.y = Math.PI / 4;
    log1.position.y = 0.05;
    group.add(log1);
    
    // Log 2 (crossed)
    const log2 = new THREE.Mesh(logGeometry, logMaterial);
    log2.rotation.z = Math.PI / 2;
    log2.rotation.y = -Math.PI / 4;
    log2.position.y = 0.08;
    group.add(log2);
    
    // Log 3 (upright support)
    const log3 = new THREE.Mesh(logGeometry, logMaterial);
    log3.rotation.z = Math.PI / 6;
    log3.position.set(0.1, 0.15, 0);
    log3.scale.set(0.7, 0.7, 0.7);
    group.add(log3);
    
    // Stone ring base
    const stoneCount = 8;
    const stoneGeometry = new THREE.SphereGeometry(0.08, 6, 6);
    const stoneMaterial = new THREE.MeshToonMaterial({
        color: 0x555555,
        flatShading: true
    });
    
    for (let i = 0; i < stoneCount; i++) {
        const angle = (i / stoneCount) * Math.PI * 2;
        const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
        stone.position.set(
            Math.cos(angle) * 0.25,
            0.04,
            Math.sin(angle) * 0.25
        );
        stone.scale.set(1 + Math.random() * 0.3, 0.7, 1 + Math.random() * 0.3);
        group.add(stone);
    }
    
    // Fire core (glowing ember)
    const emberGeometry = new THREE.SphereGeometry(0.12, 12, 12);
    const emberMaterial = new THREE.MeshBasicMaterial({
        color: 0xff4400,
        transparent: true,
        opacity: 0.9
    });
    const ember = new THREE.Mesh(emberGeometry, emberMaterial);
    ember.position.y = 0.12;
    group.add(ember);
    
    // Fire flames (cone shapes)
    const flameGeometry = new THREE.ConeGeometry(0.1, 0.35, 8);
    const flameMaterial = new THREE.MeshBasicMaterial({
        color: 0xff6600,
        transparent: true,
        opacity: 0.85
    });
    
    const flame1 = new THREE.Mesh(flameGeometry, flameMaterial);
    flame1.position.set(0, 0.3, 0);
    group.add(flame1);
    
    const flame2Material = new THREE.MeshBasicMaterial({
        color: 0xffaa00,
        transparent: true,
        opacity: 0.7
    });
    const flame2 = new THREE.Mesh(flameGeometry, flame2Material);
    flame2.position.set(0.05, 0.25, 0.03);
    flame2.scale.set(0.7, 0.8, 0.7);
    group.add(flame2);
    
    const flame3Material = new THREE.MeshBasicMaterial({
        color: 0xffcc00,
        transparent: true,
        opacity: 0.6
    });
    const flame3 = new THREE.Mesh(flameGeometry, flame3Material);
    flame3.position.set(-0.04, 0.22, -0.02);
    flame3.scale.set(0.6, 0.7, 0.6);
    group.add(flame3);
    
    // Light particles (sparks and embers floating up)
    const particleCount = 15;
    const particles = [];
    
    for (let i = 0; i < particleCount; i++) {
        const particleGeom = new THREE.SphereGeometry(0.02 + Math.random() * 0.02, 6, 6);
        const particleMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color().setHSL(0.05 + Math.random() * 0.1, 1, 0.5 + Math.random() * 0.3),
            transparent: true,
            opacity: 0.8
        });
        const particle = new THREE.Mesh(particleGeom, particleMat);
        
        // Random starting position around fire
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 0.15;
        particle.position.set(
            Math.cos(angle) * radius,
            0.2 + Math.random() * 0.3,
            Math.sin(angle) * radius
        );
        
        particle.userData = {
            baseY: particle.position.y,
            angle: angle,
            radius: radius,
            speed: 0.3 + Math.random() * 0.5,
            phase: Math.random() * Math.PI * 2,
            lifetime: 0
        };
        
        group.add(particle);
        particles.push(particle);
    }
    
    // Point light for glow effect
    const fireLight = new THREE.PointLight(0xff6600, 1.5, 3);
    fireLight.position.set(0, 0.4, 0);
    group.add(fireLight);
    
    group.userData = {
        particles: particles,
        flames: [flame1, flame2, flame3],
        ember: ember,
        fireLight: fireLight,
        time: 0
    };
    
    return group;
}

// Update campfire animation (call in animate loop)
function updateCampfireAnimation(campfire, deltaTime) {
    if (!campfire || !campfire.mesh || !campfire.mesh.userData) return;
    
    const data = campfire.mesh.userData;
    data.time += deltaTime;
    const time = data.time;
    
    // Animate flames (flickering)
    if (data.flames) {
        data.flames.forEach((flame, i) => {
            const flicker = 0.9 + Math.sin(time * 8 + i * 2) * 0.1;
            const sway = Math.sin(time * 3 + i) * 0.05;
            flame.scale.y = flicker;
            flame.position.x = flame.position.x * 0.95 + sway * 0.05;
            flame.material.opacity = 0.6 + Math.sin(time * 10 + i) * 0.2;
        });
    }
    
    // Animate ember glow
    if (data.ember) {
        const glowPulse = 0.8 + Math.sin(time * 4) * 0.2;
        data.ember.material.opacity = glowPulse;
        data.ember.scale.setScalar(1 + Math.sin(time * 5) * 0.1);
    }
    
    // Animate light intensity
    if (data.fireLight) {
        data.fireLight.intensity = 1.2 + Math.sin(time * 6) * 0.4;
    }
    
    // Animate particles (rising sparks)
    if (data.particles) {
        data.particles.forEach(particle => {
            const pData = particle.userData;
            pData.lifetime += deltaTime;
            
            // Rise upward with slight spiral
            particle.position.y += pData.speed * deltaTime;
            const spiralAngle = pData.angle + pData.lifetime * 2;
            const spiralRadius = pData.radius * (1 - pData.lifetime * 0.5);
            particle.position.x = Math.cos(spiralAngle) * Math.max(0, spiralRadius);
            particle.position.z = Math.sin(spiralAngle) * Math.max(0, spiralRadius);
            
            // Fade out as they rise
            particle.material.opacity = Math.max(0, 0.8 - pData.lifetime * 0.8);
            
            // Reset particle when it fades or rises too high
            if (pData.lifetime > 1.0 || particle.position.y > 0.8) {
                pData.lifetime = 0;
                pData.angle = Math.random() * Math.PI * 2;
                pData.radius = Math.random() * 0.15;
                particle.position.set(
                    Math.cos(pData.angle) * pData.radius,
                    pData.baseY,
                    Math.sin(pData.angle) * pData.radius
                );
                particle.material.opacity = 0.8;
            }
        });
    }
}

// Spawn campfire at a valid location
function spawnCampfire() {
    // Only spawn in Roam Mode
    if (!isRoamModeActive()) return;
    
    // Remove existing campfire if any
    removeCampfire();
    
    // Find valid tiles (not wall, not occupied, not any item, not town)
    const validTiles = [];
    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y)) {
                validTiles.push({x, y});
            }
        }
    }
    
    if (validTiles.length === 0) {
        logEvent('NO VALID TILE FOR CAMPFIRE');
        return;
    }
    
    // Pick a random valid tile
    const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
    const mesh = createCampfireMesh();
    mesh.position.set(tile.x + 0.5, 0, tile.y + 0.5);
    scene.add(mesh);
    
    roamModeCampfire = {
        x: tile.x,
        y: tile.y,
        mesh: mesh
    };
    
    logEvent(`🔥 CAMPFIRE APPEARS AT (${tile.x}, ${tile.y})`);
}

// Remove campfire from the board
function removeCampfire() {
    if (roamModeCampfire) {
        disposeObject3D(roamModeCampfire.mesh);
        roamModeCampfire = null;
    }
}

// Handle campfire interaction - show image, heal all player units
function handleCampfireInteraction(unit) {
    if (!roamModeCampfire) return;
    if (unit.gridX !== roamModeCampfire.x || unit.gridY !== roamModeCampfire.y) return;
    
    logEvent(`🔥 ${unit.displayName} WARMS BY THE CAMPFIRE!`);
    
    // Show campfire image with fade-in
    showCampfireImage(() => {
        // After image fades out, heal all player-controlled units to full HP
        const playerTeam = gameState.isMultiplayer ? gameState.playerRole : 'blue';
        const playerUnits = gameState.units.filter(u => u.team === playerTeam);
        
        playerUnits.forEach(u => {
            const oldHP = u.hp;
            u.hp = u.maxHP;
            if (u.hp > oldHP) {
                logEvent(`💚 ${u.displayName} FULLY HEALED! (${oldHP} → ${u.maxHP})`);
                flashUnitCard(u.id, 'heal');
                updateUnitHealthBar(u);
            }
        });
        
        // Display "HP Restored After Campfire Rest" above all player units
        displayCampfireRestMessage(playerUnits);
        
        // Remove campfire from board
        removeCampfire();
        logEvent('🔥 CAMPFIRE FADES AWAY...');
        
        updateUI();
    });
}

function displayCampfireRestMessage(units) {
    if (!units || units.length === 0) return;
    units.forEach(unit => displayPhraseAboveUnit(unit, 'HP Restored After Campfire Rest', 'unit-phrase campfire-rest-phrase', 2000));
}

// Show campfire image overlay with fade in/out
function showCampfireImage(onComplete) {
    const container = document.getElementById('scene-container');
    if (!container) {
        if (onComplete) onComplete();
        return;
    }
    
    // Create frame container
    const frame = document.createElement('div');
    frame.className = 'campfire-frame';
    frame.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: #f5ebe0;
        border: 4px solid #4a3520;
        border-radius: 12px;
        padding: 20px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
        z-index: 200;
        opacity: 0;
        transition: opacity 0.5s ease-in-out;
        pointer-events: none;
    `;
    
    // Create image
    const img = document.createElement('img');
    img.src = 'https://decentricity.github.io/campfire.png';
    img.alt = 'Campfire';
    img.style.cssText = `
        max-width: 250px;
        max-height: 250px;
        display: block;
        image-rendering: auto;
    `;
    
    frame.appendChild(img);
    container.appendChild(frame);
    
    // Fade in
    requestAnimationFrame(() => {
        frame.style.opacity = '1';
    });
    
    // After 1 second, fade out
    setTimeout(() => {
        frame.style.opacity = '0';
        
        // After fade out completes, remove and callback
        setTimeout(() => {
            if (frame.parentNode) {
                frame.parentNode.removeChild(frame);
            }
            if (onComplete) onComplete();
        }, 500);
    }, 1000);
}

// Spawn merchant frok
function spawnMerchantFrok() {
    if (gameState.merchantFrok) {
        disposeObject3D(gameState.merchantFrok.mesh);
        gameState.merchantFrok = null;
    }
    
    const validTiles = [];
    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isPotionTile(x, y) && !isTownTile(x, y)) {
                validTiles.push({x, y});
            }
        }
    }
    
    if (validTiles.length === 0) return;
    
    const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
    const mesh = createMerchantFrokSprite();
    mesh.position.set(tile.x + 0.5, 0.01, tile.y + 0.5);
    mesh.castShadow = true;
    scene.add(mesh);
    
    gameState.merchantFrok = {
        x: tile.x,
        y: tile.y,
        mesh
    };
    
    logEvent(`MERCHANT FROK APPEARS AT (${tile.x}, ${tile.y})`);
}

// Helper for team inventory access
function getTeamInventory(team) {
    return team === 'blue' ? gameState.teamInventory : gameState.redTeamInventory;
}

function handlePotionPickup(unit) {
    const potion = getPotionAt(unit.gridX, unit.gridY);
    if (!potion) return;
    disposeObject3D(potion.meshGroup);
    gameState.potions = gameState.potions.filter(p => p.id !== potion.id);
    const healAmount = Math.floor(unit.maxHP * 0.5);
    const oldHP = unit.hp;
    unit.hp = Math.min(unit.maxHP, unit.hp + healAmount);
    updateUnitHealthBar(unit);
    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} DRINKS INKWELL +${unit.hp - oldHP} HP (HP NOW ${unit.hp}/${unit.maxHP})`);
    flashUnitCard(unit.id, 'heal');
}

function handleCoinPickup(unit) {
    const coin = getCoinAt(unit.gridX, unit.gridY);
    if (!coin) return;
    disposeObject3D(coin.mesh);
    gameState.coins = gameState.coins.filter(c => c.id !== coin.id);
    
    if (unit.team === 'blue' || gameState.isMultiplayer) {
        getTeamInventory(unit.team).coinCount++;
        logEvent(`${unit.team.toUpperCase()} ${unit.displayName} PICKS UP COIN (TOTAL: ${getTeamInventory(unit.team).coinCount})`);
        updateInventoryUI();
    } else {
        logEvent(`${unit.team.toUpperCase()} ${unit.displayName} DESTROYS COIN`);
    }
}

function handleBookPickup(unit) {
    const book = getBookAt(unit.gridX, unit.gridY);
    if (!book) return;
    disposeObject3D(book.mesh);
    gameState.books = gameState.books.filter(b => b.id !== book.id);
    
    if (unit.team === 'blue' || gameState.isMultiplayer) {
        const inv = getTeamInventory(unit.team);
        const existingBook = inv.books.find(b => b.color === book.color);
        if (existingBook) existingBook.count++; else inv.books.push({ color: book.color, count: 1 });
        logEvent(`${unit.team.toUpperCase()} ${unit.displayName} PICKS UP ${book.color.toUpperCase()} BOOK`);
        updateInventoryUI();
    } else {
        logEvent(`${unit.team.toUpperCase()} ${unit.displayName} DESTROYS ${book.color.toUpperCase()} BOOK`);
    }
}

function createCoinMesh() {
    const group = new THREE.Group();
    
    const coinGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 24);
    const coinMaterial = new THREE.MeshToonMaterial({
        color: 0xffd700,
        flatShading: true
    });
    const coin = new THREE.Mesh(coinGeometry, coinMaterial);
    coin.rotation.x = Math.PI / 2;
    
    const coinOutline = createOutline(coinGeometry, 1.1);
    coinOutline.rotation.x = Math.PI / 2;
    group.add(coinOutline);
    group.add(coin);
    
    group.userData = {
        baseY: 0.3,
        time: Math.random() * Math.PI * 2
    };
    
    return group;
}

// Generic item spawning helper
function findValidSpawnTiles(nearX, nearY, extraCheck = () => true) {
    const validTiles = [];
    if (nearX !== undefined && nearY !== undefined) {
        for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
                const x = nearX + dx, y = nearY + dy;
                if (inBounds(x, y) && !isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y) && extraCheck(x, y)) {
                    validTiles.push({x, y});
                }
            }
        }
    } else {
        for (let x = 0; x < gameState.boardWidth; x++) {
            for (let y = 0; y < gameState.boardHeight; y++) {
                if (!isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y) && extraCheck(x, y)) {
                    validTiles.push({x, y});
                }
            }
        }
    }
    return validTiles;
}

function spawnCoin(nearX, nearY) {
    const validTiles = findValidSpawnTiles(nearX, nearY, (x, y) => !isCoinTile(x, y));
    if (validTiles.length === 0) return null;
    
    const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
    const mesh = createCoinMesh();
    mesh.position.set(tile.x + 0.5, 0.3, tile.y + 0.5);
    scene.add(mesh);
    
    gameState.coins.push({ id: `coin-${Date.now()}-${Math.random()}`, x: tile.x, y: tile.y, mesh });
    logEvent(`A COIN APPEARS AT (${tile.x}, ${tile.y})`);
    return { x: tile.x, y: tile.y };
}

const BOOK_COLORS = {
    GREEN: 0x22c55e,
    PURPLE: 0x9333ea,
    YELLOW: 0xfbbf24,
    ORANGE: 0xf97316,
    WHITE: 0xf5f5f5,
    BLACK: 0x1a1a1a
};

function createBookMesh(colorName) {
    const group = new THREE.Group();
    
    // Book dimensions: width (x), height (y), thickness (z)
    // where thickness << width and thickness << height
    const bookWidth = 0.3;   // x dimension
    const bookHeight = 0.4;  // y dimension  
    const bookThickness = 0.12; // z dimension (thin)
    
    const bookGeometry = new THREE.BoxGeometry(bookWidth, bookHeight, bookThickness);
    
    // Cover color for: spine (+x), front (+z), back (-z)
    const coverMaterial = new THREE.MeshToonMaterial({
        color: BOOK_COLORS[colorName],
        flatShading: true
    });
    
    // Page-edge color (off-white) for: fore-edge (-x), top (+y), bottom (-y)
    const pageEdgeMaterial = new THREE.MeshToonMaterial({
        color: 0xfffef0,
        flatShading: true
    });
    
    // BoxGeometry face order: [+x, -x, +y, -y, +z, -z]
    // +x = spine (cover), -x = fore-edge (pages)
    // +y = top (pages), -y = bottom (pages)
    // +z = front cover (cover), -z = back cover (cover)
    const bookMaterials = [
        coverMaterial,    // +x: spine (cover)
        pageEdgeMaterial, // -x: fore-edge (pages)
        pageEdgeMaterial, // +y: top (pages)
        pageEdgeMaterial, // -y: bottom (pages)
        coverMaterial,    // +z: front cover (cover)
        coverMaterial     // -z: back cover (cover)
    ];
    
    const book = new THREE.Mesh(bookGeometry, bookMaterials);
    
    const bookOutline = createOutline(bookGeometry, 1.08);
    group.add(bookOutline);
    group.add(book);
    
    group.userData = {
        baseY: 0.25,
        time: Math.random() * Math.PI * 2
    };
    
    return group;
}

function spawnBook(nearX, nearY) {
    const colorNames = Object.keys(BOOK_COLORS);
    const colorName = colorNames[Math.floor(Math.random() * colorNames.length)];
    const validTiles = findValidSpawnTiles(nearX, nearY);
    if (validTiles.length === 0) return null;
    
    const tile = validTiles[Math.floor(Math.random() * validTiles.length)];
    const mesh = createBookMesh(colorName);
    mesh.position.set(tile.x + 0.5, 0.25, tile.y + 0.5);
    scene.add(mesh);
    
    gameState.books.push({ id: `book-${Date.now()}-${Math.random()}`, x: tile.x, y: tile.y, color: colorName, mesh });
    logEvent(`A ${colorName} BOOK APPEARS AT (${tile.x}, ${tile.y})`);
    return { x: tile.x, y: tile.y };
}

async function updateInventoryUI() {
    const inventoryBox = document.getElementById('inventory-box');
    if (!inventoryBox) return;
    
    // Determine which inventory to display based on player role in multiplayer
    const isRedPlayer = gameState.isMultiplayer && gameState.playerRole === 'red';
    const activeInventory = isRedPlayer ? gameState.redTeamInventory : gameState.teamInventory;
    
    // Update inventory title to show team
    const titleEl = inventoryBox.querySelector('.inventory-title');
    if (titleEl) {
        if (gameState.isMultiplayer) {
            titleEl.textContent = isRedPlayer ? 'RED TEAM INVENTORY' : 'BLUE TEAM INVENTORY';
            titleEl.style.color = isRedPlayer ? '#7f1d1d' : '#1e3a8a';
        } else {
            titleEl.textContent = 'TEAM INVENTORY';
            titleEl.style.color = '#4a3520';
        }
    }
    
    const coinCountEl = inventoryBox.querySelector('.inventory-coin-count');
    if (coinCountEl) {
        coinCountEl.textContent = activeInventory.coinCount;
    }
    
    const bookGrid = inventoryBox.querySelector('.inventory-book-grid');
    if (bookGrid) {
        const slots = bookGrid.querySelectorAll('.book-slot');
        slots.forEach(slot => {
            slot.innerHTML = '';
            slot.style.backgroundColor = 'rgba(139, 115, 85, 0.1)';
            slot.style.backgroundImage = '';
            slot.style.backgroundSize = '';
            slot.style.backgroundPosition = '';
        });
        
        let slotIndex = 0;
        
        // Render book icons asynchronously
        for (const bookEntry of activeInventory.books) {
            if (slotIndex >= 10) break;
            
            const slot = slots[slotIndex];
            
            // Get or generate the book icon
            try {
                const iconDataURL = await IconRenderer.getIcon('book', bookEntry.color, 64);
                if (iconDataURL) {
                    slot.style.backgroundImage = `url(${iconDataURL})`;
                    slot.style.backgroundSize = 'contain';
                    slot.style.backgroundPosition = 'center';
                    slot.style.backgroundRepeat = 'no-repeat';
                    slot.style.backgroundColor = 'transparent';
                } else {
                    // Fallback to color square
                    slot.style.backgroundColor = getBookColorHex(bookEntry.color);
                }
            } catch (e) {
                // Fallback to color square on error
                slot.style.backgroundColor = getBookColorHex(bookEntry.color);
            }
            
            if (bookEntry.count > 1) {
                const countBadge = document.createElement('span');
                countBadge.className = 'book-slot-count';
                countBadge.textContent = bookEntry.count;
                slot.appendChild(countBadge);
            }
            
            slotIndex++;
        }
    }
}

function getBookColorHex(colorName) {
    const colors = {
        GREEN: '#22c55e',
        PURPLE: '#9333ea',
        YELLOW: '#fbbf24',
        ORANGE: '#f97316',
        WHITE: '#f5f5f5',
        BLACK: '#1a1a1a'
    };
    return colors[colorName] || '#888888';
}

function toggleInventory() {
    const inventoryBox = document.getElementById('inventory-box');
    if (!inventoryBox) return;
    
    gameState.inventoryOpen = !gameState.inventoryOpen;
    inventoryBox.style.display = gameState.inventoryOpen ? 'block' : 'none';
    
    if (gameState.inventoryOpen) {
        updateInventoryUI();
    }
}

function hideInventoryBox() {
    const inventoryBox = document.getElementById('inventory-box');
    if (!inventoryBox) return;
    
    gameState.inventoryOpen = false;
    inventoryBox.style.display = 'none';
}

// Handle merchant frok interaction (player only)
function handleMerchantFrokInteraction(unit) {
    if (!gameState.merchantFrok) return;
    if (unit.gridX !== gameState.merchantFrok.x || unit.gridY !== gameState.merchantFrok.y) return;
    
    // In single player, only blue team can interact
    if (!gameState.isMultiplayer && unit.team !== 'blue') return;
    
    // In multiplayer, only the current player's team can interact
    if (gameState.isMultiplayer && unit.team !== gameState.playerRole) return;
    
    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} ENCOUNTERS MERCHANT FROK!`);
    openMinigame(unit);
}

// Handle town interaction (player only, single player only)
function handleTownInteraction(unit) {
    // Town only exists in single player mode
    if (gameState.isMultiplayer) return;
    if (!gameState.town) return;
    
    // Check if unit is on one of the four tiles under the Town sprite
    // Town is 2x2, occupying tiles: (tx, ty), (tx+1, ty), (tx, ty+1), (tx+1, ty+1)
    const tx = gameState.town.x;
    const ty = gameState.town.y;
    const isOnTownTile = (unit.gridX >= tx && unit.gridX <= tx + 1 && 
                          unit.gridY >= ty && unit.gridY <= ty + 1);
    
    if (!isOnTownTile) return;
    
    // Only blue team can interact with town
    if (unit.team !== 'blue') return;
    
    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} ENTERS THE TOWN!`);
    openTown(unit);
}

// Town iframe control
function openTown(activeUnit) {
    const iframe = document.getElementById('town-iframe');
    if (!iframe) return;
    
    // Get character names - prioritize the special named characters (first created of each type)
    // These are the story protagonists: Hitomi / Hedgey Wizard (wizard), Grön the Pig (rogue), Boarbarian (tank)
    const characterNames = {
        tank: 'Boarbarian',
        wizard: 'Hitomi',
        rogue: 'Grön the Pig'
    };
    
    // In Story Mode, always use the canonical protagonist names
    // These names are set when the first unit of each type is created
    if (selectedGameMode === 'story') {
        // The special characters always have these names in Story Mode
        characterNames.wizard = 'Hitomi';
        characterNames.rogue = 'Grön the Pig';
        characterNames.tank = 'Boarbarian';
    } else {
        // For non-story modes, find blue team units and get their display names
        gameState.units.forEach(u => {
            if (u.team === 'blue') {
                if (u.className === 'tank') characterNames.tank = u.displayName;
                if (u.className === 'wizard') characterNames.wizard = u.displayName;
                if (u.className === 'rogue') characterNames.rogue = u.displayName;
            }
        });
    }
    
    // Send initialization data to iframe including current stage
    iframe.contentWindow.postMessage({
        type: 'init-town',
        activeUnitId: activeUnit.id,
        activeUnitName: activeUnit.displayName,
        characterNames: characterNames,
        currentLevel: gameState.stage
    }, '*');
    
    iframe.style.display = 'block';
    gameState.isAnimating = true;
}

function closeTown() {
    const iframe = document.getElementById('town-iframe');
    if (!iframe) return;
    
    iframe.style.display = 'none';
    gameState.isAnimating = false;
}

// Relocate Merchant Frok to a new valid tile after minigame encounter
function relocateMerchantFrok() {
    if (!gameState.merchantFrok) return;
    
    // Find all valid tiles that don't overlap with anything
    const validTiles = [];
    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            // Skip current position
            if (x === gameState.merchantFrok.x && y === gameState.merchantFrok.y) continue;
            
            // Check all blocking conditions
            if (isWall(x, y)) continue;           // No walls
            if (isOccupied(x, y)) continue;       // No units
            if (isPotionTile(x, y)) continue;     // No inkwells
            if (isCoinTile(x, y)) continue;       // No coins
            if (isBookTile(x, y)) continue;       // No books
            
            validTiles.push({x, y});
        }
    }
    
    if (validTiles.length === 0) {
        logEvent(`MERCHANT FROK VANISHES - NO VALID TILES!`);
        disposeObject3D(gameState.merchantFrok.mesh);
        gameState.merchantFrok = null;
        return;
    }
    
    // Pick a random valid tile
    const newTile = validTiles[Math.floor(Math.random() * validTiles.length)];
    
    // Update position
    gameState.merchantFrok.x = newTile.x;
    gameState.merchantFrok.y = newTile.y;
    gameState.merchantFrok.mesh.position.set(newTile.x + 0.5, 0.01, newTile.y + 0.5);
    
    logEvent(`MERCHANT FROK RELOCATES TO (${newTile.x}, ${newTile.y})`);
}

// Minigame iframe control
function openMinigame(activeUnit) {
    const iframe = document.getElementById('minigame-iframe');
    if (!iframe) return;
    
    // Pick random risk percentage [25, 33, 50]
    const RISK_CHOICES = [25, 33, 50];
    const riskPercent = RISK_CHOICES[Math.floor(Math.random() * RISK_CHOICES.length)];
    
    // Determine which team is interacting
    const interactingTeam = activeUnit.team;
    
    // Prepare roster data for iframe (same team as active unit for selection)
    const rosterData = gameState.units
        .filter(u => u.team === interactingTeam)
        .map(u => ({
            id: u.id,
            name: u.displayName,
            className: u.className,
            team: u.team,
            hp: u.hp,
            maxHP: u.maxHP
        }));
    
    // Use the appropriate team's inventory
    const activeInventory = interactingTeam === 'blue' 
        ? gameState.teamInventory 
        : gameState.redTeamInventory;
    
    // Check if roam mode is active (determines which merchant UI to show)
    const roamModeActive = isRoamModeActive();
    
    // Send initialization data to iframe
    iframe.contentWindow.postMessage({
        type: 'init',
        activeUnitId: activeUnit.id,
        activeUnitName: activeUnit.displayName,
        activeUnitTeam: interactingTeam,
        roster: rosterData,
        riskPercent: riskPercent,
        inventory: activeInventory,
        roamModeActive: roamModeActive
    }, '*');
    
    iframe.style.display = 'block';
    gameState.isAnimating = true;
}

function closeMinigame() {
    const iframe = document.getElementById('minigame-iframe');
    if (!iframe) return;
    
    iframe.style.display = 'none';
    gameState.isAnimating = false;
}

// Listen for messages from minigame and town
window.addEventListener('message', (event) => {
    if (event.data === 'close-minigame') {
        closeMinigame();
        return;
    }
    
    // Handle town close - this triggers stage advancement in single player
    if (event.data === 'close-town') {
        closeTown();
        // In single player mode, advance stage after leaving town
        if (!gameState.isMultiplayer) {
            logEvent('LEAVING TOWN... ADVANCING TO NEXT STAGE!', 'round');
            safeTimeout(() => advanceStage(), 500);
        }
        return;
    }
    
    // Handle merchant frok trade (book/coin trades)
    if (event.data.type === 'merchant-frok-trade') {
        const { tradeType, cost, targetClassName, bookColor, activeUnitTeam } = event.data;
        
        // Determine which team's inventory and upgrades to use
        const tradingTeam = activeUnitTeam || 'blue';
        const activeInventory = tradingTeam === 'blue' ? gameState.teamInventory : gameState.redTeamInventory;
        const classUpgrades = tradingTeam === 'blue' ? gameState.classUpgradesBlue : gameState.classUpgradesRed;
        
        // Validate and consume cost
        if (cost.type === 'coin') {
            if (activeInventory.coinCount < cost.amount) {
                closeMinigame();
                return;
            }
            activeInventory.coinCount -= cost.amount;
        } else if (cost.type === 'book') {
            const bookEntry = activeInventory.books.find(b => b.color === cost.color);
            if (!bookEntry || bookEntry.count < cost.amount) {
                closeMinigame();
                return;
            }
            bookEntry.count -= cost.amount;
            if (bookEntry.count <= 0) {
                activeInventory.books = activeInventory.books.filter(b => b.color !== cost.color);
            }
        }
        
        // Apply the upgrade based on trade type
        if (tradeType === 'universal-coin') {
            // +5% attack and +5% max HP to all units of the trading team
            const classes = ['wizard', 'tank', 'rogue', 'healer'];
            classes.forEach(className => {
                if (!classUpgrades[className]) {
                    classUpgrades[className] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
                }
                classUpgrades[className].atkMult *= 1.05;
                classUpgrades[className].maxHpMult *= 1.05;
                if (className === 'healer') {
                    classUpgrades[className].healMult *= 1.05;
                }
            });
            
            const affectedUnits = gameState.units.filter(u => u.team === tradingTeam);
            displayMerchantFrokEffect(affectedUnits, '+5% ATK & HP');
            affectedUnits.forEach(u => {
                applyClassUpgrades(u);
                flashUnitCard(u.id, 'upgrade');
            });
            
            logEvent(`MERCHANT FROK: ${tradingTeam.toUpperCase()} UNIVERSAL +5% ATTACK & +5% MAX HP! (10 COINS)`, 'victory');
            
        } else if (tradeType === 'book-class-upgrade') {
            // +25% power & +25% max HP to specific class
            if (!classUpgrades[targetClassName]) {
                classUpgrades[targetClassName] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
            }
            classUpgrades[targetClassName].atkMult *= 1.25;
            classUpgrades[targetClassName].maxHpMult *= 1.25;
            if (targetClassName === 'healer') {
                classUpgrades[targetClassName].healMult *= 1.25;
            }
            
            const affectedUnits = gameState.units.filter(u => u.team === tradingTeam && u.className === targetClassName);
            displayMerchantFrokEffect(affectedUnits, '+25% ATK & HP');
            affectedUnits.forEach(u => {
                applyClassUpgrades(u);
                flashUnitCard(u.id, 'upgrade');
            });
            
            logEvent(`MERCHANT FROK: ${tradingTeam.toUpperCase()} ${targetClassName.toUpperCase()} +25% ATTACK & +25% MAX HP! (${bookColor} BOOK)`, 'victory');
            
        } else if (tradeType === 'universal-maxhp') {
            // +10% max HP to all units of the trading team (WHITE book)
            const classes = ['wizard', 'tank', 'rogue', 'healer'];
            classes.forEach(className => {
                if (!classUpgrades[className]) {
                    classUpgrades[className] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
                }
                classUpgrades[className].maxHpMult *= 1.10;
            });
            
            const affectedUnits = gameState.units.filter(u => u.team === tradingTeam);
            displayMerchantFrokEffect(affectedUnits, '+10% MAX HP');
            affectedUnits.forEach(u => {
                applyClassUpgrades(u);
                flashUnitCard(u.id, 'upgrade');
            });
            
            logEvent(`MERCHANT FROK: ${tradingTeam.toUpperCase()} UNIVERSAL +10% MAX HP! (WHITE BOOK)`, 'victory');
            
        } else if (tradeType === 'universal-power') {
            // +10% Power to all units of the trading team (BLACK book)
            const classes = ['wizard', 'tank', 'rogue', 'healer'];
            classes.forEach(className => {
                if (!classUpgrades[className]) {
                    classUpgrades[className] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
                }
                classUpgrades[className].atkMult *= 1.10;
                if (className === 'healer') {
                    classUpgrades[className].healMult *= 1.10;
                }
            });
            
            const affectedUnits = gameState.units.filter(u => u.team === tradingTeam);
            displayMerchantFrokEffect(affectedUnits, '+10% POWER');
            affectedUnits.forEach(u => {
                applyClassUpgrades(u);
                flashUnitCard(u.id, 'upgrade');
            });
            
            logEvent(`MERCHANT FROK: ${tradingTeam.toUpperCase()} UNIVERSAL +10% POWER! (BLACK BOOK)`, 'victory');
        }
        
        updateInventoryUI();
        closeMinigame();
        relocateMerchantFrok();
        updateUI();
        return;
    }
    
    // Handle merchant frok result
    if (event.data.type === 'merchant-frok-result') {
        const { won, targetClassName, upgradeType, riskPercent, activeUnitId, activeUnitTeam } = event.data;
        
        const activeUnit = gameState.units.find(u => u.id === activeUnitId);
        
        if (!activeUnit) {
            closeMinigame();
            return;
        }
        
        // Determine which team's upgrades to use
        const tradingTeam = activeUnitTeam || activeUnit.team;
        const classUpgrades = tradingTeam === 'blue' ? gameState.classUpgradesBlue : gameState.classUpgradesRed;
        
        if (won) {
            // Apply class upgrade - stacks with existing multipliers
            if (!classUpgrades[targetClassName]) {
                classUpgrades[targetClassName] = { atkMult: 1.0, maxHpMult: 1.0, healMult: 1.0 };
            }
            
            if (upgradeType === 'attack') {
                if (targetClassName === 'healer') {
                    // For healers, upgrade the heal multiplier instead of attack
                    classUpgrades[targetClassName].healMult *= 1.5;
                    logEvent(`MERCHANT FROK: ${targetClassName.toUpperCase()} HEAL POWER x1.5! (${tradingTeam.toUpperCase()} TEAM)`, 'victory');
                } else {
                    // For other classes, upgrade attack multiplier
                    classUpgrades[targetClassName].atkMult *= 1.5;
                    logEvent(`MERCHANT FROK: ${targetClassName.toUpperCase()} ATTACK x1.5! (${tradingTeam.toUpperCase()} TEAM)`, 'victory');
                }
            } else if (upgradeType === 'maxhp') {
                classUpgrades[targetClassName].maxHpMult *= 1.5;
                logEvent(`MERCHANT FROK: ${targetClassName.toUpperCase()} MAX HP x1.5! (${tradingTeam.toUpperCase()} TEAM)`, 'victory');
            }
            
            // Get all affected units and display effect text
            const affectedUnits = gameState.units.filter(u => 
                u.team === tradingTeam && u.className === targetClassName
            );
            
            let effectText = '';
            if (upgradeType === 'attack') {
                if (targetClassName === 'healer') {
                    effectText = '1.5x heal';
                } else {
                    effectText = '1.5x attack';
                }
            } else if (upgradeType === 'maxhp') {
                effectText = '1.5x max HP';
            }
            
            // Show effect text above all affected units
            displayMerchantFrokEffect(affectedUnits, effectText);
            
            // Apply upgrades to all units of this class on the trading team
            // and flash their cards green
            gameState.units.forEach(u => {
                if (u.team === tradingTeam && u.className === targetClassName) {
                    applyClassUpgrades(u);
                    flashUnitCard(u.id, 'upgrade');
                }
            });
        } else {
            // Loss: subtract HP from active unit
            const hpLoss = Math.max(1, Math.floor(activeUnit.hp * riskPercent / 100));
            activeUnit.hp = Math.max(0, activeUnit.hp - hpLoss);
            
            logEvent(`MERCHANT FROK: ${activeUnit.displayName} LOSES ${hpLoss} HP (HP NOW ${activeUnit.hp}/${activeUnit.maxHP})`, 'flip');
            
            // Show HP loss effect text
            displayMerchantFrokEffect([activeUnit], `-${riskPercent}% HP`);
            
            // Flash the active unit's card orange (damage/HP loss)
            flashUnitCard(activeUnit.id, 'damage');
            
            updateUnitHealthBar(activeUnit);
            
            // Check if unit died
            if (activeUnit.hp <= 0) {
                // Find a random enemy to be the "killer"
                const enemies = gameState.units.filter(u => u.team !== activeUnit.team);
                const killer = enemies.length > 0 ? enemies[Math.floor(Math.random() * enemies.length)] : null;
                flipUnit(activeUnit, killer);
            }
        }
        
        closeMinigame();
        relocateMerchantFrok();
        updateUI();
    }
});

// Get wall side texture based on proximity to team sprites with added randomness
function getWallSideTexture(wallX, wallY) {
    const blueUnits = gameState.units.filter(u => u.team === 'blue');
    const redUnits = gameState.units.filter(u => u.team === 'red');
    
    let minBlueDist = Infinity;
    let minRedDist = Infinity;
    
    blueUnits.forEach(u => {
        const dist = Math.sqrt(Math.pow(u.gridX - wallX, 2) + Math.pow(u.gridY - wallY, 2));
        if (dist < minBlueDist) minBlueDist = dist;
    });
    
    redUnits.forEach(u => {
        const dist = Math.sqrt(Math.pow(u.gridX - wallX, 2) + Math.pow(u.gridY - wallY, 2));
        if (dist < minRedDist) minRedDist = dist;
    });
    
    // Determine dominant team based on proximity
    let dominantTeam = 'neutral';
    if (minBlueDist < minRedDist) {
        dominantTeam = 'blue';
    } else if (minRedDist < minBlueDist) {
        dominantTeam = 'red';
    }
    
    // Apply randomness: even if one team is closer, there's still chance for other textures
    // 1/3 chance (~33%) for neutral texture
    // 1/5 chance (20%) for opposite team texture
    // Remaining chance for dominant team texture
    const neutralChance = 1 / 3;  // ~33%
    const oppositeChance = 1 / 5; // 20%
    
    const roll = Math.random();
    
    let textures;
    if (roll < neutralChance) {
        // Neutral texture (1/3 chance)
        textures = SHARED_RESOURCES.wallTexturesNeutral;
    } else if (roll < neutralChance + oppositeChance) {
        // Opposite team texture (1/5 chance)
        if (dominantTeam === 'blue') {
            textures = SHARED_RESOURCES.wallTexturesRed;
        } else if (dominantTeam === 'red') {
            textures = SHARED_RESOURCES.wallTexturesBlue;
        } else {
            // If neutral dominant, pick randomly between red and blue
            textures = Math.random() < 0.5 ? SHARED_RESOURCES.wallTexturesRed : SHARED_RESOURCES.wallTexturesBlue;
        }
    } else {
        // Dominant team texture (remaining ~47% chance)
        if (dominantTeam === 'blue') {
            textures = SHARED_RESOURCES.wallTexturesBlue;
        } else if (dominantTeam === 'red') {
            textures = SHARED_RESOURCES.wallTexturesRed;
        } else {
            textures = SHARED_RESOURCES.wallTexturesNeutral;
        }
    }
    
    return textures[Math.floor(Math.random() * textures.length)];
}

// Create wall mesh with team-proximity-based side textures
function createWallMeshWithTexture(x, y) {
    const sideTexture = getWallSideTexture(x, y);
    
    // Create materials array: [+x, -x, +y (top), -y (bottom), +z, -z]
    const topBottomMat = SHARED_RESOURCES.wallMat;
    const sideMat = new THREE.MeshToonMaterial({
        map: sideTexture,
        flatShading: true
    });
    
    const materials = [
        sideMat,      // +x (right)
        sideMat,      // -x (left)
        topBottomMat, // +y (top) - unchanged
        topBottomMat, // -y (bottom) - unchanged
        sideMat,      // +z (front)
        sideMat       // -z (back)
    ];
    
    const wallMesh = new THREE.Mesh(SHARED_RESOURCES.wallBoxGeom, materials);
    wallMesh.position.set(x + 0.5, WALL_HEIGHT / 2, y + 0.5);
    wallMesh.castShadow = true;
    wallMesh.userData.type = 'wall';
    wallMesh.userData.gx = x;
    wallMesh.userData.gy = y;
    wallMesh.visible = true;
    
    return wallMesh;
}

function generateWalls() {
    gameState.wallMeshes.forEach(mesh => disposeObject3D(mesh));
    gameState.wallMeshes = [];
    gameState.walls.clear();
    
    const targetCount = 10 + Math.floor(Math.random() * 7);
    const forbiddenTiles = new Set();
    
    [
        [1, 2], [1, 5], [1, 8],
        [9, 2], [9, 5], [9, 8]
    ].forEach(([x, y]) => {
        forbiddenTiles.add(key(x, y));
    });
    
    const seedCount = 2 + Math.floor(Math.random() * 2);
    
    for (let s = 0; s < seedCount && gameState.walls.size < targetCount; s++) {
        let sx, sy;
        let attempts = 0;
        do {
            sx = 2 + Math.floor(Math.random() * 6);
            sy = 2 + Math.floor(Math.random() * 6);
            attempts++;
        } while ((forbiddenTiles.has(key(sx, sy)) || gameState.walls.has(key(sx, sy))) && attempts < 100);
        
        if (attempts >= 100) continue;
        
        let x = sx, y = sy;
        const walkLength = 3 + Math.floor(Math.random() * 4);
        
        for (let i = 0; i < walkLength && gameState.walls.size < targetCount; i++) {
            if (inBounds(x, y) && !forbiddenTiles.has(key(x, y)) && !gameState.walls.has(key(x, y))) {
                gameState.walls.add(key(x, y));
                
                const wallMesh = createWallMeshWithTexture(x, y);
                
                const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
                const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
                wallOutline.scale.multiplyScalar(1.06);
                wallOutline.position.copy(wallMesh.position);
                wallOutline.userData.type = 'wall';
                wallOutline.userData.gx = x;
                wallOutline.userData.gy = y;
                wallOutline.visible = true;
                
                scene.add(wallOutline);
                scene.add(wallMesh);
                
                gameState.wallMeshes.push(wallMesh);
                gameState.wallMeshes.push(wallOutline);
            }
            
            const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            const dir = directions[Math.floor(Math.random() * directions.length)];
            x += dir[0];
            y += dir[1];
        }
    }
}

function spawnNewAreaWalls(xStart, xEnd, yStart, yEnd) {
    const newRectArea = (xEnd - xStart + 1) * (yEnd - yStart + 1);
    const targetCount = Math.round(newRectArea * 0.15);
    const maxAttempts = 500;
    let spawnedCount = 0;
    let attempts = 0;
    
    const forbiddenTiles = new Set();
    gameState.units.forEach(u => {
        forbiddenTiles.add(key(u.gridX, u.gridY));
    });
    gameState.walls.forEach(wallKey => {
        forbiddenTiles.add(wallKey);
    });
    gameState.potions.forEach(p => {
        forbiddenTiles.add(key(p.x, p.y));
    });
    
    while (spawnedCount < targetCount && attempts < maxAttempts) {
        attempts++;
        
        const x = xStart + Math.floor(Math.random() * (xEnd - xStart + 1));
        const y = yStart + Math.floor(Math.random() * (yEnd - yStart + 1));
        const tileKey = key(x, y);
        
        if (forbiddenTiles.has(tileKey)) continue;
        
        gameState.walls.add(tileKey);
        forbiddenTiles.add(tileKey);
        
        const wallMesh = createWallMeshWithTexture(x, y);
        
        const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
        const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
        wallOutline.scale.multiplyScalar(1.06);
        wallOutline.position.copy(wallMesh.position);
        wallOutline.userData.type = 'wall';
        wallOutline.userData.gx = x;
        wallOutline.userData.gy = y;
        wallOutline.visible = true;
        
        scene.add(wallOutline);
        scene.add(wallMesh);
        
        gameState.wallMeshes.push(wallMesh);
        gameState.wallMeshes.push(wallOutline);
        
        spawnedCount++;
    }
    
    logEvent(`SPAWNED ${spawnedCount} WALL CUBES IN NEW AREA`);
}

function breakWall(x, y, breakerUnit = null) {
    return new Promise((resolve) => {
        const wallKey = key(x, y);
        if (!gameState.walls.has(wallKey)) {
            resolve();
            return;
        }
        
        gameState.walls.delete(wallKey);
        
        const meshesToRemove = gameState.wallMeshes.filter(m => 
            m.userData.gx === x && m.userData.gy === y
        );
        
        if (meshesToRemove.length === 0) {
            resolve();
            return;
        }
        
        VFXManager.spawnWallShatter(new THREE.Vector3(x + 0.5, WALL_HEIGHT / 2, y + 0.5));
        
        // Tank breaking wall sparks
        if (breakerUnit && breakerUnit.className === 'tank') {
            VFXManager.spawnTankHitSparks(new THREE.Vector3(x + 0.5, WALL_HEIGHT / 2, y + 0.5));
        }
        
        gameState.isAnimating = true;
        
        meshesToRemove.forEach(mesh => disposeObject3D(mesh));
        gameState.wallMeshes = gameState.wallMeshes.filter(m => 
            !(m.userData.gx === x && m.userData.gy === y)
        );
        
        setTimeout(() => {
            gameState.isAnimating = false;
            resolve();
        }, 100);
    });
}

function spawnWall(x, y, casterUnit = null) {
    return new Promise((resolve) => {
        const wallKey = key(x, y);
        gameState.walls.add(wallKey);
        
        const wallMesh = createWallMeshWithTexture(x, y);
        wallMesh.scale.set(0, 0, 0);
        
        const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
        const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
        wallOutline.scale.set(0, 0, 0);
        wallOutline.position.copy(wallMesh.position);
        wallOutline.userData.type = 'wall';
        wallOutline.userData.gx = x;
        wallOutline.userData.gy = y;
        wallOutline.visible = true;
        
        scene.add(wallOutline);
        scene.add(wallMesh);
        
        gameState.wallMeshes.push(wallMesh);
        gameState.wallMeshes.push(wallOutline);
        
        const loadingEffect = createLoadingEffect(x, y, false);
        scene.add(loadingEffect);
        gameState.loadingEffects.push(loadingEffect);
        
        setTimeout(() => {
            const index = gameState.loadingEffects.indexOf(loadingEffect);
            if (index > -1) {
                gameState.loadingEffects.splice(index, 1);
                disposeObject3D(loadingEffect);
            }
        }, 3000);
        
        // Spawn wizard wall creation particle stream if caster provided
        if (casterUnit && casterUnit.className === 'wizard') {
            const casterPos = new THREE.Vector3(casterUnit.gridX + 0.5, 0.5, casterUnit.gridY + 0.5);
            const targetPos = new THREE.Vector3(x + 0.5, 0.5, y + 0.5);
            VFXManager.spawnWizardWallStream(casterPos, targetPos);
        }
        
        gameState.isAnimating = true;
        const duration = 250;
        const startTime = Date.now();
        
        const animateSpawn = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            wallMesh.scale.set(progress, progress, progress);
            wallOutline.scale.set(progress * 1.06, progress * 1.06, progress * 1.06);
            
            if (progress < 1) {
                requestAnimationFrame(animateSpawn);
            } else {
                wallMesh.scale.set(1, 1, 1);
                wallOutline.scale.set(1.06, 1.06, 1.06);
                gameState.isAnimating = false;
                resolve();
            }
        };
        
        animateSpawn();
    });
}

function showThanksOverlay() {
    const overlay = document.getElementById('thanks-overlay');
    if (!overlay) return;

    overlay.classList.remove('hidden');

    const handler = (e) => {
        e.preventDefault();
        e.stopPropagation();

        overlay.classList.add('hidden');

        initGame();

        const stage1Pos = new THREE.Vector3(12, 16, 18);
        const stage1Target = new THREE.Vector3(5, 0, 5);
        animateCameraTo(stage1Pos, stage1Target, 450);

        safeTimeout(() => {
            captureDefaultCameraState();
        }, 520);
    };

    overlay.addEventListener('pointerdown', handler, { once: true });
    overlay.addEventListener('touchstart', handler, { once: true, passive: false });
}

function triggerBlueLoss() {
    if (gameState.gameOver) return;

    gameState.gameOver = true;
    selectUnit(null);
    clearIndicators();
    updateUI();

    stopPhraseSystem();

    showThanksOverlay();
}

// Show game mode selection dialog
function showGameModeDialog() {
    const dialog = document.getElementById('game-mode-dialog');
    if (dialog) {
        dialog.classList.remove('hidden');
    }
}

// Hide game mode selection dialog
function hideGameModeDialog() {
    const dialog = document.getElementById('game-mode-dialog');
    if (dialog) {
        dialog.classList.add('hidden');
    }
}

// Load Cubewalker experimental mode
function loadCubewalker() {
    stopPhraseSystem();
    if (mpPollingInterval) {
        clearInterval(mpPollingInterval);
        mpPollingInterval = null;
    }
    window.location.href = './cubewalker/';
}

// Handle game mode selection
function selectGameMode(mode) {
    selectedGameMode = mode;
    hideGameModeDialog();
    
    // Start background music after game mode is selected
    startBackgroundMusic();
    
    // Update add friend button visibility based on mode
    const addFriendBtn = document.getElementById('add-friend-btn');
    if (addFriendBtn) {
        if (mode === 'story') {
            addFriendBtn.classList.add('story-mode');
        } else {
            addFriendBtn.classList.remove('story-mode');
        }
    }
    
    if (mode === 'multiplayer') {
        // Trigger the same flow as clicking the Add Friend button
        if (addFriendBtn) {
            addFriendBtn.click();
        }
    } else if (mode === 'story') {
        // Story mode starts with a 5x5 board and different unit setup
        initStoryMode();
    }
    // For 'arcade', the game continues normally with the already-initialized 10x10 board
    
    logEvent(`GAME MODE: ${mode.toUpperCase()} SELECTED`);
}

// Initialize Story mode with 5x5 board and stage 1 units
function initStoryMode() {
    gameState.runId++;
    
    stopPhraseSystem();
    
    // Clear existing units
    gameState.units.forEach(unit => {
        disposeObject3D(unit.mesh);
        disposeObject3D(unit.ring);
    });
    gameState.units = [];
    
    clearAllHealthBars();
    
    // Clear walls
    gameState.wallMeshes.forEach(mesh => disposeObject3D(mesh));
    gameState.wallMeshes = [];
    gameState.walls.clear();
    
    // Clear items
    gameState.potions.forEach(p => disposeObject3D(p.meshGroup));
    gameState.potions = [];
    
    gameState.coins.forEach(c => disposeObject3D(c.mesh));
    gameState.coins = [];
    
    gameState.books.forEach(b => disposeObject3D(b.mesh));
    gameState.books = [];
    
    // Reset inventories
    gameState.teamInventory = {
        coinCount: 9,
        books: []
    };
    gameState.redTeamInventory = {
        coinCount: 0,
        books: []
    };
    gameState.inventoryOpen = true;
    updateInventoryUI();
    
    const inventoryBox = document.getElementById('inventory-box');
    if (inventoryBox) {
        inventoryBox.style.display = 'block';
    }
    
    if (gameState.merchantFrok) {
        disposeObject3D(gameState.merchantFrok.mesh);
        gameState.merchantFrok = null;
    }
    
    if (gameState.town) {
        disposeObject3D(gameState.town.mesh);
        gameState.town = null;
    }
    
    clearLoadingEffects();
    
    // Reset game state
    gameState.actionLog = [];
    gameState.eventLog = [];
    gameState.currentTurn = 'blue';
    gameState.round = 1;
    gameState.selectedUnit = null;
    gameState.gameOver = false;
    gameState.selectedAttackType = 'ranged';
    gameState.isAnimating = false;
    gameState.lastClickedTile = null;
    gameState.lastClickTime = 0;
    gameState.pendingMoveTimer = null;
    gameState.pendingMove = null;
    
    // Story mode starts with 5x5 board
    gameState.boardWidth = 5;
    gameState.boardHeight = 5;
    gameState.stage = 1;
    gameState.showHealthBars = true;
    gameState.healModeActive = false;
    gameState.classUpgradesBlue = {};
    gameState.classUpgradesRed = {};
    
    // Reset name indices
    wizardNameIndex = 0;
    tankNameIndex = 0;
    healerNameIndex = 0;
    
    // Reset first unit trackers
    firstWizardId = null;
    firstRogueId = null;
    firstTankId = null;
    
    initClassUpgrades();
    
    updateBoardSize();
    
    // Generate walls for smaller board
    generateStoryModeWalls();
    
    // Spawn fewer items for smaller board
    spawnPotion();
    spawnCoin();
    
    // Spawn merchant frok
    spawnMerchantFrok();
    
    // Story Mode Stage 1: 1 wizard (blue) vs 1 rogue (red)
    createUnit('wizard', 'blue', 1, 2);
    createUnit('rogue', 'red', 3, 2);
    
    clearIndicators();
    updateUI();
    updateAttackModeUI();
    
    gameState.units.forEach(updateUnitStatusRing);
    
    spawnLoadingEffects();
    
    startPhraseSystem();
    
    VFXManager.spawnGameLoadEffect();
    spawnHedgeyWizardFadeIn();
    
    logEvent('STORY MODE STARTED! STAGE 1 - BLUE GOES FIRST.');
    
    // Adjust camera for smaller board
    const stage1Pos = new THREE.Vector3(6, 10, 10);
    const stage1Target = new THREE.Vector3(2.5, 0, 2.5);
    animateCameraTo(stage1Pos, stage1Target, 450);
    
    safeTimeout(() => {
        captureDefaultCameraState();
    }, 520);
}

// Generate walls for story mode (smaller board)
function generateStoryModeWalls() {
    gameState.wallMeshes.forEach(mesh => disposeObject3D(mesh));
    gameState.wallMeshes = [];
    gameState.walls.clear();
    
    // Fewer walls for 5x5 board
    const targetCount = 2 + Math.floor(Math.random() * 3);
    const forbiddenTiles = new Set();
    
    // Protect spawn positions
    forbiddenTiles.add(key(1, 2)); // blue wizard
    forbiddenTiles.add(key(3, 2)); // red rogue
    
    let spawnedCount = 0;
    let attempts = 0;
    
    while (spawnedCount < targetCount && attempts < 50) {
        attempts++;
        const x = Math.floor(Math.random() * gameState.boardWidth);
        const y = Math.floor(Math.random() * gameState.boardHeight);
        
        if (forbiddenTiles.has(key(x, y)) || gameState.walls.has(key(x, y))) continue;
        
        gameState.walls.add(key(x, y));
        
        const wallMesh = createWallMeshWithTexture(x, y);
        
        const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
        const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
        wallOutline.scale.multiplyScalar(1.06);
        wallOutline.position.copy(wallMesh.position);
        wallOutline.userData.type = 'wall';
        wallOutline.userData.gx = x;
        wallOutline.userData.gy = y;
        wallOutline.visible = true;
        
        scene.add(wallOutline);
        scene.add(wallMesh);
        
        gameState.wallMeshes.push(wallMesh);
        gameState.wallMeshes.push(wallOutline);
        
        spawnedCount++;
    }
}

async function initGame() {
    gameState.runId++;
    
    stopPhraseSystem();
    
    gameState.units.forEach(unit => {
        disposeObject3D(unit.mesh);
        disposeObject3D(unit.ring);
    });
    gameState.units = [];
    
    clearAllHealthBars();
    
    gameState.wallMeshes.forEach(mesh => disposeObject3D(mesh));
    gameState.wallMeshes = [];
    gameState.walls.clear();
    
    gameState.potions.forEach(p => disposeObject3D(p.meshGroup));
    gameState.potions = [];
    
    gameState.coins.forEach(c => disposeObject3D(c.mesh));
    gameState.coins = [];
    
    gameState.books.forEach(b => disposeObject3D(b.mesh));
    gameState.books = [];
    
    gameState.teamInventory = {
        coinCount: 9,
        books: []
    };
    gameState.redTeamInventory = {
        coinCount: 0,
        books: []
    };
    gameState.inventoryOpen = true;
    updateInventoryUI();
    
    // Show inventory box at game start
    const inventoryBox = document.getElementById('inventory-box');
    if (inventoryBox) {
        inventoryBox.style.display = 'block';
    }
    
    if (gameState.merchantFrok) {
        disposeObject3D(gameState.merchantFrok.mesh);
        gameState.merchantFrok = null;
    }
    
    if (gameState.town) {
        disposeObject3D(gameState.town.mesh);
        gameState.town = null;
    }
    
    clearLoadingEffects();
    
    gameState.actionLog = [];
    gameState.eventLog = [];
    gameState.currentTurn = 'blue';
    gameState.round = 1;
    gameState.selectedUnit = null;
    gameState.gameOver = false;
    gameState.selectedAttackType = 'ranged';
    gameState.isAnimating = false;
    gameState.lastClickedTile = null;
    gameState.lastClickTime = 0;
    gameState.pendingMoveTimer = null;
    gameState.pendingMove = null;
    gameState.boardWidth = 10;
    gameState.boardHeight = 10;
    gameState.stage = 1;
    gameState.showHealthBars = true;
    gameState.healModeActive = false;
    gameState.classUpgradesBlue = {};
    gameState.classUpgradesRed = {};

    wizardNameIndex = 0;
    tankNameIndex = 0;
    healerNameIndex = 0;
    
    // Reset first wizard tracker
    firstWizardId = null;
    
    // Reset first rogue tracker
    firstRogueId = null;
    
    // Reset first tank tracker
    firstTankId = null;
    
    initClassUpgrades();

    updateBoardSize();
    generateWalls();
    
    for (let i = 0; i < 3; i++) {
        spawnPotion();
    }
    
    for (let i = 0; i < 2; i++) {
        spawnCoin();
    }
    
    for (let i = 0; i < 1; i++) {
        spawnBook();
    }
    
    spawnMerchantFrok();
    
    // Town is NOT spawned at game start in single player
    // It spawns after player wins (all units flip to blue) - only in Story mode

    createUnit('wizard', 'blue', 1, 2);
    createUnit('tank', 'blue', 1, 5);
    createUnit('rogue', 'blue', 1, 8);
    
    createUnit('wizard', 'red', 9, 2);
    createUnit('tank', 'red', 9, 5);
    createUnit('rogue', 'red', 9, 8);
    
    const validHealerTiles = [];
    for (let x = 2; x < gameState.boardWidth - 2; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isMerchantFrokTile(x, y)) {
                validHealerTiles.push({x, y});
            }
        }
    }
    
    if (validHealerTiles.length > 0) {
        const healerTile = validHealerTiles[Math.floor(Math.random() * validHealerTiles.length)];
        createUnit('healer', 'red', healerTile.x, healerTile.y);
    }

    clearIndicators();
    updateUI();
    updateAttackModeUI();
    
    gameState.units.forEach(updateUnitStatusRing);
    
    spawnLoadingEffects();
    
    startPhraseSystem();
    
    // Trigger game load effects and wizard fade-in
    VFXManager.spawnGameLoadEffect();
    spawnHedgeyWizardFadeIn();
    
    logEvent('GAME STARTED! BLUE GOES FIRST.');
    
    // Show game mode dialog 1 second after game loads (only if not in multiplayer already)
    if (!gameState.isMultiplayer && selectedGameMode === null) {
        safeTimeout(() => {
            showGameModeDialog();
        }, 1000);
    }
}

// Hedgey wizard fade-in effect on game load
function spawnHedgeyWizardFadeIn() {
    const container = document.getElementById('scene-container');
    if (!container) return;
    
    const fadeImg = document.createElement('img');
    fadeImg.src = 'https://decentricity.github.io/hedgeywizard_color.png';
    fadeImg.className = 'hedgey-fade-in';
    fadeImg.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 150px;
        height: 150px;
        object-fit: contain;
        image-rendering: pixelated;
        pointer-events: none;
        z-index: 200;
        opacity: 0;
        animation: hedgeyFadeInOut 1.2s ease-in-out forwards;
    `;
    
    container.appendChild(fadeImg);
    
    setTimeout(() => {
        if (fadeImg.parentNode) {
            fadeImg.parentNode.removeChild(fadeImg);
        }
    }, 1300);
}

function selectUnit(unit) {
    if (gameState.gameOver || gameState.isAnimating) return;
    
    // In roam mode, always keep hedgey wizard selected
    if (isRoamModeActive() && unit === null) {
        const hedgey = getHedgeyWizard();
        if (hedgey) {
            // Don't deselect - keep hedgey selected
            // Refresh their movement state
            hedgey.hasMoved = false;
            hedgey.hasAttacked = false;
            hedgey.hasActed = false;
            updateUnitStatusRing(hedgey);
            refreshSelectedOverlays();
            updateAttackModeUI();
            return;
        }
    }
    
    // In roam mode, only allow selecting hedgey wizard
    if (isRoamModeActive() && unit) {
        const hedgey = getHedgeyWizard();
        if (hedgey && unit.id !== hedgey.id) {
            // Redirect selection to hedgey wizard
            unit = hedgey;
        }
    }
    
    if (gameState.selectedUnit) {
        updateUnitStatusRing(gameState.selectedUnit);
    }
    
    clearIndicators();
    
    if (!unit || unit.className !== 'healer') {
        gameState.healModeActive = false;
    }
    
    // In multiplayer, only allow selecting units of your team AND it must be your turn
    if (unit && gameState.isMultiplayer) {
        if (unit.team !== gameState.playerRole) {
            mpDebug(`cannot select enemy unit`, { unitTeam: unit.team, role: gameState.playerRole });
            gameState.selectedUnit = null;
            updateAttackModeUI();
            return;
        }
        if (gameState.currentTurn !== gameState.playerRole) {
            mpDebug(`cannot select - not your turn`, { currentTurn: gameState.currentTurn, role: gameState.playerRole });
            gameState.selectedUnit = null;
            updateAttackModeUI();
            return;
        }
    }
    
    if (unit && unit.team === gameState.currentTurn && !unit.hasActed) {
        gameState.selectedUnit = unit;
        updateUnitStatusRing(unit);
        
        fixAttackSelection(unit);
        
        if (unit.className === 'healer') {
            gameState.healModeActive = false;
        }
        
        refreshSelectedOverlays();
        updateAttackModeUI();
        
        centerCameraOnUnit(unit);
    } else if (isRoamModeActive() && unit && unit.isHedgeyWizard) {
        // In roam mode, hedgey wizard can always be selected regardless of hasActed
        unit.hasMoved = false;
        unit.hasAttacked = false;
        unit.hasActed = false;
        updateUnitStatusRing(unit);
        
        gameState.selectedUnit = unit;
        
        fixAttackSelection(unit);
        
        refreshSelectedOverlays();
        updateAttackModeUI();
        
        centerCameraOnUnit(unit);
    } else {
        gameState.selectedUnit = null;
        updateAttackModeUI();
    }
    
    updateAllHealthBarPositions();
}

function showMoveRange(unit) {
    const {reachable, prev} = dijkstraReachable(unit);
    
    const reachableFloorTiles = [];
    const reachableWallTiles = [];
    
    reachable.forEach(tile => {
        if (isWall(tile.x, tile.y)) {
            reachableWallTiles.push(tile);
        } else {
            reachableFloorTiles.push(tile);
        }
    });
    
    reachableFloorTiles.forEach(tile => {
        const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.moveHighlightMat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(tile.x + 0.5, 0.02, tile.y + 0.5);
        
        const path = reconstructPath(prev, unit.gridX, unit.gridY, tile.x, tile.y);
        plane.userData = { type: 'move', x: tile.x, y: tile.y, path };
        
        scene.add(plane);
        moveIndicators.push(plane);
    });
    
    reachableWallTiles.forEach(tile => {
        const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.wallClimbMat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(tile.x + 0.5, WALL_HEIGHT, tile.y + 0.5);
        
        const path = reconstructPath(prev, unit.gridX, unit.gridY, tile.x, tile.y);
        plane.userData = { type: 'wall-climb', x: tile.x, y: tile.y, path };
        
        scene.add(plane);
        wallClimbIndicators.push(plane);
        
        const borderGeometry = new THREE.EdgesGeometry(SHARED_RESOURCES.highlightPlaneGeom);
        const borderMaterial = new THREE.LineBasicMaterial({ 
            color: 0x22c55e,
            linewidth: 2,
            transparent: true,
            opacity: 0.8
        });
        const border = new THREE.LineSegments(borderGeometry, borderMaterial);
        border.rotation.x = -Math.PI / 2;
        border.position.set(tile.x + 0.5, WALL_HEIGHT + 0.01, tile.y + 0.5);
        border.userData = { type: 'wall-climb-border', isPulsing: true, time: 0 };
        
        scene.add(border);
        wallClimbIndicators.push(border);
    });
}

function showAttackReach(unit) {
    const range = unit.attackRange;
    
    const isRanged = (unit.className === 'wizard') || 
                     (unit.className === 'rogue' && gameState.selectedAttackType === 'ranged') ||
                     (unit.className === 'healer');

    for (let x = 0; x < gameState.boardWidth; x++) {
        for (let y = 0; y < gameState.boardHeight; y++) {
            const dx = x - unit.gridX;
            const dy = y - unit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > 0 && dist <= range) {
                if (isRanged && !hasLineOfSight(unit.gridX, unit.gridY, x, y)) {
                    continue;
                }
                
                const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.attackReachMat);
                plane.rotation.x = -Math.PI / 2;
                plane.position.set(x + 0.5, 0.015, y + 0.5);
                plane.userData = { type: 'attack-reach' };
                scene.add(plane);
                attackRangeIndicators.push(plane);
            }
        }
    }
}

function showAttackRange(unit) {
    if (unit.className === 'healer') {
        const allies = gameState.units.filter(u => 
            u.team === unit.team && 
            u.id !== unit.id && 
            u.hp < u.maxHP
        );
        
        allies.forEach(ally => {
            const dx = ally.gridX - unit.gridX;
            const dy = ally.gridY - unit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist <= unit.attackRange && hasLineOfSight(unit.gridX, unit.gridY, ally.gridX, ally.gridY)) {
                const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.healHighlightMat);
                plane.rotation.x = -Math.PI / 2;
                plane.position.set(ally.gridX + 0.5, 0.03, ally.gridY + 0.5);
                plane.userData = { type: 'heal', unit: ally };
                scene.add(plane);
                healIndicators.push(plane);
            }
        });
        
        return;
    }
    
    const enemies = gameState.units.filter(u => u.team !== unit.team);
    
    enemies.forEach(enemy => {
        const dx = enemy.gridX - unit.gridX;
        const dy = enemy.gridY - unit.gridY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        let canAttack = false;
        
        if (unit.className === 'rogue') {
            if (gameState.selectedAttackType === 'melee') {
                canAttack = dist <= 1.5;
            } else {
                canAttack = dist <= unit.attackRange && 
                           hasLineOfSight(unit.gridX, unit.gridY, enemy.gridX, enemy.gridY);
            }
        } else if (unit.className === 'wizard') {
            canAttack = dist <= unit.attackRange && 
                       hasLineOfSight(unit.gridX, unit.gridY, enemy.gridX, enemy.gridY);
        } else {
            canAttack = dist <= 1.5;
        }
        
        if (canAttack) {
            const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.attackHighlightMat);
            plane.rotation.x = -Math.PI / 2;
            plane.position.set(enemy.gridX + 0.5, 0.03, enemy.gridY + 0.5);
            plane.userData = { type: 'attack', unit: enemy };
            scene.add(plane);
            attackIndicators.push(plane);
        }
    });
    
    if (unit.className === 'tank' && !unit.hasAttacked) {
        for (let x = 0; x < gameState.boardWidth; x++) {
            for (let y = 0; y < gameState.boardHeight; y++) {
                if (!isWall(x, y)) continue;
                
                const dx = x - unit.gridX;
                const dy = y - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist <= 1.5) {
                    const plane = new THREE.Mesh(SHARED_RESOURCES.highlightPlaneGeom, SHARED_RESOURCES.wallBreakMat);
                    plane.rotation.x = -Math.PI / 2;
                    plane.position.set(x + 0.5, WALL_HEIGHT, y + 0.5);
                    plane.userData = { type: 'wall-break', x, y };
                    
                    scene.add(plane);
                    wallBreakIndicators.push(plane);
                    
                    const borderGeometry = new THREE.EdgesGeometry(SHARED_RESOURCES.highlightPlaneGeom);
                    const borderMaterial = new THREE.LineBasicMaterial({ 
                        color: 0xfbbf24,
                        linewidth: 3,
                        transparent: true,
                        opacity: 0.9
                    });
                    const border = new THREE.LineSegments(borderGeometry, borderMaterial);
                    border.rotation.x = -Math.PI / 2;
                    border.position.set(x + 0.5, WALL_HEIGHT + 0.01, y + 0.5);
                    border.userData = { type: 'wall-break-border' };
                    
                    scene.add(border);
                    wallBreakIndicators.push(border);
                }
            }
        }
    }
}

function refreshSelectedOverlays() {
    clearIndicators();
    const u = gameState.selectedUnit;
    if (!u || !gameState.showRanges) return;

    if (!u.hasMoved) showMoveRange(u);

    if (!u.hasAttacked) {
        showAttackReach(u);
        
        if (u.className === 'healer') {
            if (gameState.healModeActive) {
                showAttackRange(u);
            }
        } else {
            showAttackRange(u);
        }
    }
    
    updateAllHealthBarPositions();
}

function euclideanDistance(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
}

function manhattanDistance(x1, y1, x2, y2) {
    return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

function moveUnit(unit, targetX, targetY, path) {
    if (!path || path.length === 0) {
        path = [{x: targetX, y: targetY}];
    }
    
    gameState.isAnimating = true;
    updateUI();
    
    if (unit.className === 'healer') {
        gameState.healModeActive = false;
        updateAttackModeUI();
    }
    
    let currentStep = 0;
    const stepDuration = 150;
    
    // Check if this is a selected local team unit that should be followed
    const localTeam = gameState.isMultiplayer ? gameState.playerRole : 'blue';
    const shouldFollowUnit = unit.team === localTeam && gameState.selectedUnit && gameState.selectedUnit.id === unit.id;
    
    // Store initial camera offset for smooth following
    let cameraOffset = null;
    if (shouldFollowUnit) {
        const unitWorldPos = new THREE.Vector3(unit.gridX + 0.5, 0, unit.gridY + 0.5);
        cameraOffset = new THREE.Vector3().subVectors(camera.position, unitWorldPos);
    }
    
    const animateStep = () => {
        if (currentStep >= path.length) {
            unit.gridX = targetX;
            unit.gridY = targetY;
            
            const onWall = unit.className === 'rogue' && isWall(targetX, targetY);
            const tileTopY = onWall ? WALL_HEIGHT : 0.0;
            unit.mesh.position.set(targetX + 0.5, tileTopY + 0.01, targetY + 0.5);
            unit.ring.position.set(targetX + 0.5, 0.05, targetY + 0.5);
            
            // Handle item pickups - potions, coins, books work in both modes
            handlePotionPickup(unit);
            handleCoinPickup(unit);
            handleBookPickup(unit);
            
            // Campfire interaction - heals all player units
            handleCampfireInteraction(unit);
            
            // Merchant Frok interaction - works in both single player and multiplayer
            handleMerchantFrokInteraction(unit);
            
            // Town interaction - single player only
            handleTownInteraction(unit);
            
            unit.hasMoved = true;
            recomputeActed(unit);
            gameState.isAnimating = false;
            
            if (onWall) {
                logEvent(`${unit.team.toUpperCase()} ${unit.displayName} CLIMBS WALL AT (${targetX}, ${targetY})`);
            } else {
                logEvent(`${unit.team.toUpperCase()} ${unit.displayName} MOVES TO (${targetX}, ${targetY})`);
            }
            
            // In roam mode, refresh hedgey wizard's movement after completing a move
            if (isRoamModeActive() && unit.isHedgeyWizard && unit.id === firstWizardId) {
                // Refresh movement - as if the unit has never moved
                unit.hasMoved = false;
                unit.hasActed = false;
                updateUnitStatusRing(unit);
                
                // Keep hedgey selected and refresh overlays
                gameState.selectedUnit = unit;
                refreshSelectedOverlays();
                updateAttackModeUI();
                updateUI();
                return;
            }
            
            if (unit.hasActed) {
                selectUnit(null);
            } else {
                gameState.selectedUnit = unit;
                updateUnitStatusRing(unit);
                refreshSelectedOverlays();
                updateAttackModeUI();
            }
            
            updateUI();
            return;
        }
        
        const tile = path[currentStep];
        const startPos = unit.mesh.position.clone();
        const startRingPos = unit.ring.position.clone();
        
        const onWall = unit.className === 'rogue' && isWall(tile.x, tile.y);
        const tileTopY = onWall ? WALL_HEIGHT : 0.0;
        const endPos = new THREE.Vector3(tile.x + 0.5, tileTopY + 0.01, tile.y + 0.5);
        const endRingPos = new THREE.Vector3(tile.x + 0.5, 0.05, tile.y + 0.5);
        
        const startTime = Date.now();
        
        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / stepDuration, 1);
            const eased = easeInOutQuad(progress);
            
            unit.mesh.position.lerpVectors(startPos, endPos, eased);
            unit.ring.position.lerpVectors(startRingPos, endRingPos, eased);
            
            // Follow the unit with camera if it's a selected blue team unit
            if (shouldFollowUnit && cameraOffset) {
                const currentUnitPos = new THREE.Vector3(
                    unit.mesh.position.x,
                    0,
                    unit.mesh.position.z
                );
                const newCameraPos = currentUnitPos.clone().add(cameraOffset);
                camera.position.copy(newCameraPos);
                controls.target.copy(currentUnitPos);
            }
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            } else {
                unit.mesh.position.copy(endPos);
                unit.ring.position.copy(endRingPos);
                currentStep++;
                animateStep();
            }
        };
        
        animate();
    };
    
    animateStep();
}

function moveUnitToWall(unit, targetX, targetY, path) {
    moveUnit(unit, targetX, targetY, path);
}

async function attackUnit(attacker, target) {
    fixAttackSelection(attacker);
    
    const dx = target.gridX - attacker.gridX;
    const dy = target.gridY - attacker.gridY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    let damage = 0;
    let attackType = 'melee';
    let rangedTooClose = false; // Track if ranged attack is at close range
    
    if (attacker.className === 'rogue') {
        if (gameState.selectedAttackType === 'melee' && dist <= 1.5) {
            damage = attacker.meleeDamage;
            attackType = 'melee';
        } else if (gameState.selectedAttackType === 'ranged' && dist <= attacker.attackRange) {
            if (hasLineOfSight(attacker.gridX, attacker.gridY, target.gridX, target.gridY)) {
                damage = attacker.rangedDamage;
                attackType = 'ranged';
                // Check if ranged attack is at melee range (too close penalty)
                if (dist <= 1.5) {
                    rangedTooClose = true;
                    damage = Math.floor(damage * 0.5);
                }
            }
        }
    } else if (attacker.className === 'tank') {
        if (dist <= 1.5) {
            damage = attacker.meleeDamage;
            attackType = 'melee';
        }
    } else if (attacker.className === 'wizard') {
        if (dist <= attacker.attackRange && hasLineOfSight(attacker.gridX, attacker.gridY, target.gridX, target.gridY)) {
            damage = attacker.rangedDamage;
            attackType = 'ranged';
            // Check if ranged attack is at melee range (too close penalty)
            if (dist <= 1.5) {
                rangedTooClose = true;
                damage = Math.floor(damage * 0.5);
            }
        }
    }
    
    if (damage === 0) return;
    
    // Display "TOO CLOSE!" penalty message above attacker if applicable
    if (rangedTooClose) {
        displayRangedPenaltyMessage(attacker);
    }
    
    if (attackType === 'melee') {
        await animateMeleeRam(attacker, target);
    } else {
        await animateRangedShot(attacker, target);
    }
    
    target.hp -= damage;
    logEvent(`${attacker.team.toUpperCase()} ${attacker.displayName} ${attackType.toUpperCase()} ATTACKS ${target.team.toUpperCase()} ${target.displayName} FOR ${damage} DAMAGE (HP NOW ${Math.max(0, target.hp)}/${target.maxHP})`);
    
    // Flash the target's unit card orange (attack)
    flashUnitCard(target.id, 'attack');
    
    const flashed = new Map();

    if (target.mesh.userData.isRogueSprite || target.mesh.userData.isTankSprite || target.mesh.userData.isWizardSprite || target.mesh.userData.isHealerSprite) {
        if (target.mesh.userData.baseSprite) {
            const mat = target.mesh.userData.baseSprite.material;
            if (mat && mat.color) {
                flashed.set(mat, mat.color.clone());
                mat.color.setHex(0xffffff);
            }
        }
        if (target.mesh.userData.tintSprite) {
            const mat = target.mesh.userData.tintSprite.material;
            if (mat && mat.color) {
                flashed.set(mat, mat.color.clone());
                mat.color.setHex(0xffffff);
            }
        }
    }

    setTimeout(() => {
      flashed.forEach((origColor, mat) => {
        if (mat && mat.color) mat.color.copy(origColor);
      });
      flashed.clear();
    }, 200);
    
    const targetBar = unitHealthBars.get(target.id);
    if (targetBar) {
        VFXManager.spawnHPBarChunkShrink(targetBar, damage);
    }
    
    if (target.hp <= 0) {
        flipUnit(target, attacker);
    }
    
    updateUnitHealthBar(target);
    
    attacker.hasAttacked = true;
    recomputeActed(attacker);
    
    updateUI();
    checkGameOver();
    
    if (attacker.hasActed) {
        selectUnit(null);
    } else {
        gameState.selectedUnit = attacker;
        updateUnitStatusRing(attacker);
        refreshSelectedOverlays();
        updateAttackModeUI();
    }
}

async function healUnit(healer, target) {
    if (healer.id === target.id) return;
    
    if (healer.team !== target.team) return;
    
    if (target.hp >= target.maxHP) return;
    
    const dx = target.gridX - healer.gridX;
    const dy = target.gridY - healer.gridY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist > healer.attackRange) return;
    if (!hasLineOfSight(healer.gridX, healer.gridY, target.gridX, target.gridY)) return;
    
    const healerPos = new THREE.Vector3(healer.gridX + 0.5, 0, healer.gridY + 0.5);
    const targetPos = new THREE.Vector3(target.gridX + 0.5, 0, target.gridY + 0.5);
    VFXManager.spawnHealEffect(healerPos, targetPos);
    
    gameState.isAnimating = true;
    
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Base heal is 10% of target's max HP
    let healPercent = 0.1;
    
    // Apply healer upgrade multiplier if healer is on blue team
    if (healer.team === 'blue' && gameState.classUpgradesBlue.healer) {
        healPercent *= gameState.classUpgradesBlue.healer.healMult;
    }
    
    const healAmount = Math.floor(target.maxHP * healPercent);
    const oldHP = target.hp;
    target.hp = Math.min(target.maxHP, target.hp + healAmount);
    const actualHeal = target.hp - oldHP;
    
    logEvent(`${healer.team.toUpperCase()} ${healer.displayName} HEALS ${target.team.toUpperCase()} ${target.displayName} FOR ${actualHeal} HP (HP NOW ${target.hp}/${target.maxHP})`);
    
    // Flash the target's unit card green (heal)
    flashUnitCard(target.id, 'heal');
    
    const flashed = new Map();
    if (target.mesh.userData.isRogueSprite || target.mesh.userData.isTankSprite || target.mesh.userData.isWizardSprite || target.mesh.userData.isHealerSprite) {
        if (target.mesh.userData.baseSprite) {
            const mat = target.mesh.userData.baseSprite.material;
            if (mat && mat.color) {
                flashed.set(mat, mat.color.clone());
                mat.color.setHex(0x22c55e);
            }
        }
        if (target.mesh.userData.tintSprite) {
            const mat = target.mesh.userData.tintSprite.material;
            if (mat && mat.color) {
                flashed.set(mat, mat.color.clone());
                mat.color.setHex(0x86efac);
            }
        }
    }

    setTimeout(() => {
        flashed.forEach((origColor, mat) => {
            if (mat && mat.color) mat.color.copy(origColor);
        });
        flashed.clear();
    }, 300);
    
    updateUnitHealthBar(target);
    
    healer.hasAttacked = true;
    recomputeActed(healer);
    
    gameState.isAnimating = false;
    
    gameState.healModeActive = false;
    
    updateUI();
    
    if (healer.hasActed) {
        selectUnit(null);
    } else {
        gameState.selectedUnit = healer;
        updateUnitStatusRing(healer);
        refreshSelectedOverlays();
        updateAttackModeUI();
    }
}

function flipUnit(unit, killer) {
    const oldTeam = unit.team;
    const newTeam = oldTeam === 'blue' ? 'red' : 'blue';
    
    unit.team = newTeam;
    unit.hp = unit.maxHP;
    
    if (killer) {
        killer.killCount = (killer.killCount || 0) + 1;
        
        const oldMaxHP = killer.maxHP;
        killer.maxHP = Math.floor(killer.maxHP * 1.1);
        killer.hp = Math.min(killer.hp + (killer.maxHP - oldMaxHP), killer.maxHP);
        
        if (killer.meleeDamage > 0) {
            killer.meleeDamage = Math.floor(killer.meleeDamage * 1.1);
        }
        if (killer.rangedDamage > 0) {
            killer.rangedDamage = Math.floor(killer.rangedDamage * 1.1);
        }
        
        logEvent(`${killer.team.toUpperCase()} ${killer.displayName} POWER-UP! MaxHP: ${oldMaxHP}→${killer.maxHP}, Melee: ${Math.floor(killer.meleeDamage / 1.1)}→${killer.meleeDamage}, Ranged: ${Math.floor(killer.rangedDamage / 1.1)}→${killer.rangedDamage}`, 'victory');
        
        updateUnitHealthBar(killer);
    }
    
    VFXManager.spawnFlipFX(unit.mesh, oldTeam, newTeam);
    
    displayFlipPhrase(unit);
    
    disposeObject3D(unit.mesh);
    
    const newColor = newTeam === 'blue' ? inkColors.blue : inkColors.red;
    let newMesh;
    
    if (unit.className === 'rogue') {
        newMesh = createRogueSprite(newColor, unit.isRoguePig);
        const onWall = isWall(unit.gridX, unit.gridY);
        const tileTopY = onWall ? WALL_HEIGHT : 0.0;
        newMesh.position.set(unit.gridX + 0.5, tileTopY + 0.01, unit.gridY + 0.5);
    } else if (unit.className === 'tank') {
        newMesh = createTankSprite(newColor, unit.tankGender, unit.isBoarbarian);
        newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
    } else if (unit.className === 'wizard') {
        newMesh = createWizardSprite(newColor, unit.wizardGender, unit.isHedgeyWizard);
        newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
    } else if (unit.className === 'healer') {
        newMesh = createHealerSprite(newColor, unit.healerGender);
        newMesh.position.set(unit.gridX + 0.5, 0.01, unit.gridY + 0.5);
    }
    
    newMesh.castShadow = true;
    
    newMesh.userData.unitId = unit.id;
    if (newMesh.userData.baseSprite) {
        newMesh.userData.baseSprite.userData.unitId = unit.id;
    }
    if (newMesh.userData.tintSprite) {
        newMesh.userData.tintSprite.userData.unitId = unit.id;
    }
    
    scene.add(newMesh);
    unit.mesh = newMesh;
    
    // Remove old team upgrades and apply new team upgrades
    removeClassUpgrades(unit);
    applyClassUpgrades(unit);
    
    updateUnitAura(unit, true);
    updateUnitStatusRing(unit);
    
    logEvent(`${oldTeam.toUpperCase()} ${unit.displayName} FLIPS TO ${newTeam.toUpperCase()} AT (${unit.gridX}, ${unit.gridY}) AND REFILLS TO ${unit.hp}/${unit.maxHP}`, 'flip');
    
    updateUnitHealthBar(unit);
    
    spawnPotion();
    
    // Get unit position for particle effects
    const unitPos = new THREE.Vector3(unit.gridX + 0.5, 0.5, unit.gridY + 0.5);
    
    // Spawn coin near flipped unit and create particle stream
    const coinSpawn = spawnCoin(unit.gridX, unit.gridY);
    if (coinSpawn) {
        const coinPos = new THREE.Vector3(coinSpawn.x + 0.5, 0.3, coinSpawn.y + 0.5);
        VFXManager.spawnFlipItemStream(unitPos, coinPos, 'coin');
    }
    
    // 50% chance to spawn book near flipped unit with particle stream
    if (Math.random() < 0.5) {
        const bookSpawn = spawnBook(unit.gridX, unit.gridY);
        if (bookSpawn) {
            const bookPos = new THREE.Vector3(bookSpawn.x + 0.5, 0.25, bookSpawn.y + 0.5);
            VFXManager.spawnFlipItemStream(unitPos, bookPos, 'book');
        }
    }
}

function clearIndicators() {
    [moveIndicators, attackIndicators, attackRangeIndicators, wallClimbIndicators, wallBreakIndicators, healIndicators]
        .forEach(arr => arr.forEach(ind => disposeObject3D(ind)));
    moveIndicators = []; attackIndicators = []; attackRangeIndicators = [];
    wallClimbIndicators = []; wallBreakIndicators = []; healIndicators = [];
    updateAllHealthBarPositions();
}

async function endTurn() {
    if (gameState.gameOver || gameState.isAnimating) return;
    
    // In multiplayer, only allow ending turn if it's your turn
    if (gameState.isMultiplayer && gameState.currentTurn !== gameState.playerRole) {
        mpDebug('cannot end turn - not your turn', { currentTurn: gameState.currentTurn, role: gameState.playerRole });
        return;
    }
    
    // Play fanfare sound in multiplayer mode
    if (gameState.isMultiplayer) {
        playTurnEndFanfare();
    }
    
    selectUnit(null);
    
    gameState.units.forEach(u => {
        u.hasActed = false;
        u.hasMoved = false;
        u.hasAttacked = false;
        updateUnitStatusRing(u);
    });
    
    if (gameState.currentTurn === 'blue') {
        animateCameraToDefault();
        
        gameState.currentTurn = 'red';
        logEvent('RED TURN BEGINS', 'round');
        updateUI();
        
        gameState.units.forEach(updateUnitStatusRing);
        
        // In multiplayer, sync state to server instead of running AI
        if (gameState.isMultiplayer) {
            await syncMultiplayerEndTurn();
        } else {
            safeTimeout(() => executeAITurn(), 500);
        }
    } else {
        gameState.currentTurn = 'blue';
        gameState.round++;
        logEvent(`ROUND ${gameState.round} - BLUE TURN BEGINS`, 'round');
        updateUI();
        
        gameState.units.forEach(updateUnitStatusRing);
        
        // In multiplayer, sync state to server
        if (gameState.isMultiplayer) {
            await syncMultiplayerEndTurn();
        }
    }
}

// Sync state to server at end of turn (multiplayer only)
async function syncMultiplayerEndTurn() {
    if (!sb || !gameState.isMultiplayer) return;
    
    const snapshot = exportMatchSnapshot();
    
    mpDebug(`calling flipside_apply_state`, { 
        match_id: gameState.matchId, 
        expected_seq: gameState.matchSeq,
        advance_turn: true 
    });
    
    try {
        const { data, error } = await sb.rpc('flipside_apply_state', {
            match_id: gameState.matchId,
            token: gameState.matchToken,
            expected_seq: gameState.matchSeq,
            new_state: snapshot,
            advance_turn: true
        });
        
        if (error) {
            mpErr('flipside_apply_state failed', error);
            return;
        }
        
        const row = rpcRow(data);
        if (!row) {
            mpErr('apply_state returned no row', data);
            return;
        }
        
        // Update local state from server response
        if (row.seq !== undefined) {
            gameState.matchSeq = row.seq;
        }
        if (row.turn) {
            gameState.currentTurn = row.turn;
        }
        
        updateUI();
        updateMultiplayerTurnIndicator();
        
        // Big success message in debug overlay (only if visible)
        const el = document.getElementById('mp-debug');
        if (el) {
            if (debugOverlayVisible) {
                el.style.display = 'block';
            }
            const successBlock = `\n========== SYNC SUCCESS ==========\n` +
                `turn ended and synced!\n` +
                `new seq: ${gameState.matchSeq}\n` +
                `new turn: ${gameState.currentTurn}\n` +
                `time: ${new Date().toISOString()}\n` +
                `==================================\n`;
            el.textContent = (el.textContent + successBlock).slice(-12000);
        }
        
        mpDebug(`apply_state success`, { seq: gameState.matchSeq, turn: gameState.currentTurn });
        logEvent(`[MP] Turn synced - now ${gameState.currentTurn.toUpperCase()}'s turn`);
        
    } catch (err) {
        mpErr('Error in syncMultiplayerEndTurn: ' + err.message, err);
    }
}

async function executeAITurn() {
    if (gameState.gameOver) return;
    
    // Disable AI turn execution in multiplayer mode
    if (gameState.isMultiplayer) {
        logEvent('WAITING FOR OTHER PLAYER...');
        return;
    }
    
    const aiUnits = gameState.units.filter(u => u.team === 'red' && !u.hasActed);
    
    for (let i = 0; i < aiUnits.length && !gameState.gameOver; i++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        await executeAIUnitTurn(aiUnits[i]);
    }
    
    safeTimeout(() => endTurn(), 1000);
}

async function executeAIUnitTurn(unit) {
    let didMove = false;
    let didNonMove = false;

    const enemies = gameState.units.filter(u => u.team !== unit.team);
    const allies = gameState.units.filter(u => u.team === unit.team && u.id !== unit.id);

    if (unit.className === 'healer') {
        const injuredAllies = allies.filter(a => a.hp < a.maxHP);
        
        if (injuredAllies.length > 0) {
            injuredAllies.sort((a, b) => (a.hp / a.maxHP) - (b.hp / b.maxHP));
            
            const mostInjured = injuredAllies[0];
            const dx = mostInjured.gridX - unit.gridX;
            const dy = mostInjured.gridY - unit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist <= unit.attackRange && hasLineOfSight(unit.gridX, unit.gridY, mostInjured.gridX, mostInjured.gridY)) {
                await healUnit(unit, mostInjured);
                didNonMove = true;
            } else if (!didMove) {
                const {reachable, prev} = dijkstraReachable(unit);
                
                if (reachable.length > 0) {
                    const bestMove = reachable.sort((a, b) => {
                        const distA = euclideanDistance(a.x, a.y, mostInjured.gridX, mostInjured.gridY);
                        const distB = euclideanDistance(b.x, b.y, mostInjured.gridX, mostInjured.gridY);
                        return distA - distB;
                    })[0];
                    
                    const path = reconstructPath(prev, unit.gridX, unit.gridY, bestMove.x, bestMove.y);
                    moveUnit(unit, bestMove.x, bestMove.y, path);
                    
                    await new Promise(resolve => {
                        const checkAnimation = () => {
                            if (!gameState.isAnimating) resolve();
                            else setTimeout(checkAnimation, 50);
                        };
                        checkAnimation();
                    });
                    
                    didMove = true;
                    unit.hasMoved = true;
                    
                    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} MOVES TOWARD INJURED ${mostInjured.displayName}`);
                    
                    if (!didNonMove) {
                        const newDx = mostInjured.gridX - bestMove.x;
                        const newDy = mostInjured.gridY - bestMove.y;
                        const newDist = Math.sqrt(newDx * newDx + newDy * newDy);
                        
                        if (newDist <= unit.attackRange && hasLineOfSight(bestMove.x, bestMove.y, mostInjured.gridX, mostInjured.gridY)) {
                            await new Promise(resolve => setTimeout(resolve, 500));
                            await healUnit(unit, mostInjured);
                            didNonMove = true;
                        }
                    }
                }
            }
        } else if (!didMove) {
            const {reachable, prev} = dijkstraReachable(unit);
            
            if (reachable.length > 0 && allies.length > 0) {
                const centerX = allies.reduce((sum, a) => sum + a.gridX, 0) / allies.length;
                const centerY = allies.reduce((sum, a) => sum + a.gridY, 0) / allies.length;
                
                const bestMove = reachable.sort((a, b) => {
                    const distA = euclideanDistance(a.x, a.y, centerX, centerY);
                    const distB = euclideanDistance(b.x, b.y, centerX, centerY);
                    return distA - distB;
                })[0];
                
                const path = reconstructPath(prev, unit.gridX, unit.gridY, bestMove.x, bestMove.y);
                moveUnit(unit, bestMove.x, bestMove.y, path);
                
                await new Promise(resolve => {
                    const checkAnimation = () => {
                        if (!gameState.isAnimating) resolve();
                        else setTimeout(checkAnimation, 50);
                    };
                    checkAnimation();
                });
                
                didMove = true;
                unit.hasMoved = true;
                
                logEvent(`${unit.team.toUpperCase()} ${unit.displayName} MOVES TOWARD TEAM CENTER`);
            }
        }
        
        unit.hasActed = true;
        updateUnitStatusRing(unit);
        updateUI();
        return;
    }

    const hpRatio = unit.hp / unit.maxHP;
    const potionSeekChance = 0.35;
    
    if (hpRatio < 0.60 && gameState.potions.length > 0 && Math.random() < potionSeekChance) {
        let nearestPotion = null;
        let minDist = Infinity;
        
        for (const potion of gameState.potions) {
            const dist = euclideanDistance(unit.gridX, unit.gridY, potion.x, potion.y);
            if (dist < minDist) {
                minDist = dist;
                nearestPotion = potion;
            }
        }
        
        if (nearestPotion) {
            const {reachable, prev} = dijkstraReachable(unit);
            
            const potionReachable = reachable.find(t => t.x === nearestPotion.x && t.y === nearestPotion.y);
            
            if (potionReachable) {
                const path = reconstructPath(prev, unit.gridX, unit.gridY, nearestPotion.x, nearestPotion.y);
                moveUnit(unit, nearestPotion.x, nearestPotion.y, path);
                
                await new Promise(resolve => {
                    const checkAnimation = () => {
                        if (!gameState.isAnimating) resolve();
                        else setTimeout(checkAnimation, 50);
                    };
                    checkAnimation();
                });
                
                didMove = true;
                unit.hasMoved = true;
                
                logEvent(`${unit.team.toUpperCase()} ${unit.displayName} MOVES TOWARD INKWELL AT (${nearestPotion.x}, ${nearestPotion.y})`);
            } else {
                const bestMove = reachable.sort((a, b) => {
                    const distA = euclideanDistance(a.x, a.y, nearestPotion.x, nearestPotion.y);
                    const distB = euclideanDistance(b.x, b.y, nearestPotion.x, nearestPotion.y);
                    return distA - distB;
                })[0];
                
                if (bestMove) {
                    const path = reconstructPath(prev, unit.gridX, unit.gridY, bestMove.x, bestMove.y);
                    moveUnit(unit, bestMove.x, bestMove.y, path);
                    
                    await new Promise(resolve => {
                        const checkAnimation = () => {
                            if (!gameState.isAnimating) resolve();
                            else setTimeout(checkAnimation, 50);
                        };
                        checkAnimation();
                    });
                    
                    didMove = true;
                    unit.hasMoved = true;
                    
                    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} MOVES CLOSER TO INKWELL`);
                }
            }
        }
    }
    
    if (unit.className === 'wizard' && !didNonMove && Math.random() < 0.30) {
        const validTiles = [];
        
        for (let x = 0; x < gameState.boardWidth; x++) {
            for (let y = 0; y < gameState.boardHeight; y++) {
                const dx = x - unit.gridX;
                const dy = y - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist <= unit.attackRange && 
                    !isWall(x, y) && 
                    !isOccupied(x, y) && 
                    !isPotionTile(x, y) &&
                    !isMerchantFrokTile(x, y) &&
                    inBounds(x, y)) {
                    validTiles.push({x, y});
                }
            }
        }
        
        if (validTiles.length > 0) {
            const tilesAdjacentToEnemy = validTiles.filter(tile => {
                return enemies.some(e => {
                    return Math.abs(e.gridX - tile.x) + Math.abs(e.gridY - tile.y) === 1;
                });
            });
            
            const tilesAdjacentToWizard = validTiles.filter(tile => {
                return Math.abs(unit.gridX - tile.x) + Math.abs(unit.gridY - tile.y) === 1;
            });
            
            let chosenTile;
            if (tilesAdjacentToEnemy.length > 0) {
                chosenTile = tilesAdjacentToEnemy[Math.floor(Math.random() * tilesAdjacentToEnemy.length)];
            } else if (tilesAdjacentToWizard.length > 0) {
                chosenTile = tilesAdjacentToWizard[Math.floor(Math.random() * tilesAdjacentToWizard.length)];
            } else {
                chosenTile = validTiles[Math.floor(Math.random() * validTiles.length)];
            }
            
            await spawnWall(chosenTile.x, chosenTile.y);
            didNonMove = true;
            unit.hasAttacked = true;
            recomputeActed(unit);
            
            logEvent(`${unit.team.toUpperCase()} ${unit.displayName} BUILDS WALL AT (${chosenTile.x}, ${chosenTile.y})`);
        }
    }
    
    if (unit.className === 'tank' && !didNonMove && Math.random() < 0.15) {
        const wallsInRange = [];
        
        for (let x = 0; x < gameState.boardWidth; x++) {
            for (let y = 0; y < gameState.boardHeight; y++) {
                if (!isWall(x, y)) continue;
                
                const dx = x - unit.gridX;
                const dy = y - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist <= 1.5) {
                    wallsInRange.push({x, y});
                }
            }
        }
        
        if (wallsInRange.length > 0) {
            const wallsAdjacentToEnemy = wallsInRange.filter(wall => {
                return enemies.some(e => {
                    return Math.abs(e.gridX - wall.x) + Math.abs(e.gridY - wall.y) === 1;
                });
            });
            
            let chosenWall;
            if (wallsAdjacentToEnemy.length > 0) {
                chosenWall = wallsAdjacentToEnemy[Math.floor(Math.random() * wallsAdjacentToEnemy.length)];
            } else {
                chosenWall = wallsInRange[Math.floor(Math.random() * wallsInRange.length)];
            }
            
            await breakWall(chosenWall.x, chosenWall.y, unit);
            didNonMove = true;
            unit.hasAttacked = true;
            recomputeActed(unit);
            
            logEvent(`${unit.team.toUpperCase()} ${unit.displayName} DESTROYS WALL AT (${chosenWall.x}, ${chosenWall.y})`);
        }
    }
    
    if (!didNonMove) {
        const attackTargets = enemies.filter(e => {
            const dx = e.gridX - unit.gridX;
            const dy = e.gridY - unit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const inMeleeRange = dist <= 1.5;
            const inRangedRange = dist <= unit.attackRange;
            
            if (inMeleeRange) return true;
            if (inRangedRange && hasLineOfSight(unit.gridX, unit.gridY, e.gridX, e.gridY)) return true;
            return false;
        });
        
        if (attackTargets.length > 0) {
            const killingBlows = attackTargets.filter(e => {
                const dx = e.gridX - unit.gridX;
                const dy = e.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const damage = dist <= 1.5 ? unit.meleeDamage : unit.rangedDamage;
                return e.hp <= damage;
            });
            
            let target;
            if (killingBlows.length > 0) {
                target = killingBlows.sort((a, b) => b.value - a.value)[0];
            } else {
                target = attackTargets.sort((a, b) => {
                    if (a.hp !== b.hp) return a.hp - b.hp;
                    return b.value - a.value;
                })[0];
            }
            
            if (unit.className === 'rogue') {
                const dx = target.gridX - unit.gridX;
                const dy = target.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= 1.5) {
                    gameState.selectedAttackType = 'melee';
                } else {
                    gameState.selectedAttackType = 'ranged';
                }
            }
            
            await attackUnit(unit, target);
            didNonMove = true;
        }
    }
    
    if (!didMove) {
        const target = enemies.sort((a, b) => {
            if (a.hp !== b.hp) return a.hp - b.hp;
            return b.value - a.value;
        })[0];
        
        const {reachable, prev} = dijkstraReachable(unit);
        
        if (reachable.length > 0) {
            const bestMove = reachable.sort((a, b) => {
                const distA = euclideanDistance(a.x, a.y, target.gridX, target.gridY);
                const distB = euclideanDistance(b.x, b.y, target.gridX, target.gridY);
                if (Math.abs(distA - distB) > 0.1) return distA - distB;
                if (a.x !== b.x) return a.x - b.x;
                return a.y - b.y;
            })[0];
            
            const path = reconstructPath(prev, unit.gridX, unit.gridY, bestMove.x, bestMove.y);
            
            moveUnit(unit, bestMove.x, bestMove.y, path);
            await new Promise(resolve => {
                const checkAnimation = () => {
                    if (!gameState.isAnimating) {
                        resolve();
                    } else {
                        setTimeout(checkAnimation, 50);
                    }
                };
                checkAnimation();
            });
            
            didMove = true;
            unit.hasMoved = true;
            
            if (!didNonMove) {
                const newAttackTargets = enemies.filter(e => {
                    const dx = e.gridX - bestMove.x;
                    const dy = e.gridY - bestMove.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    
                    const inMeleeRange = dist <= 1.5;
                    const inRangedRange = dist <= unit.attackRange;
                    
                    if (inMeleeRange) return true;
                    if (inRangedRange && hasLineOfSight(bestMove.x, bestMove.y, e.gridX, e.gridY)) return true;
                    return false;
                });
                
                if (newAttackTargets.length > 0) {
                    const attackTarget = newAttackTargets.sort((a, b) => {
                        if (a.hp !== b.hp) return a.hp - b.hp;
                        return b.value - a.value;
                    })[0];
                    
                    if (unit.className === 'rogue') {
                        const dx = attackTarget.gridX - bestMove.x;
                        const dy = attackTarget.gridY - bestMove.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist <= 1.5) {
                            gameState.selectedAttackType = 'melee';
                        } else {
                            gameState.selectedAttackType = 'ranged';
                        }
                    }
                    
                    await new Promise(resolve => setTimeout(resolve, 500));
                    await attackUnit(unit, attackTarget);
                    didNonMove = true;
                }
            }
        }
    }
    
    unit.hasActed = true;
    updateUnitStatusRing(unit);
    updateUI();
}

function checkGameOver() {
    const redCount = gameState.units.filter(u => u.team === 'red').length;
    const blueCount = gameState.units.filter(u => u.team === 'blue').length;

    if (blueCount === 0) {
        // In multiplayer mode, show win/loss dialog then continue
        if (gameState.isMultiplayer) {
            logEvent('BLUE TEAM HAS BEEN ELIMINATED! Game continues...', 'flip');
            
            // Determine if current player won or lost
            if (gameState.playerRole === 'blue') {
                // Blue player lost
                gameState.blueLosses++;
                showMultiplayerResultDialog(false, () => {
                    // After dialog, end turn if it's blue's turn
                    if (gameState.currentTurn === 'blue') {
                        safeTimeout(() => endTurn(), 100);
                    }
                });
            } else {
                // Red player won
                gameState.redWins++;
                showMultiplayerResultDialog(true, () => {
                    // After dialog, end turn if it's blue's turn
                    if (gameState.currentTurn === 'blue') {
                        safeTimeout(() => endTurn(), 100);
                    }
                });
            }
            return;
        }
        // Single player mode - show thanks overlay
        triggerBlueLoss();
        return;
    }

    if (redCount === 0) {
        // In multiplayer mode, show win/loss dialog then continue
        if (gameState.isMultiplayer) {
            logEvent('RED TEAM HAS BEEN ELIMINATED! Game continues...', 'flip');
            
            // Determine if current player won or lost
            if (gameState.playerRole === 'red') {
                // Red player lost
                gameState.redLosses++;
                showMultiplayerResultDialog(false, () => {
                    // After dialog, end turn if it's red's turn
                    if (gameState.currentTurn === 'red') {
                        safeTimeout(() => endTurn(), 100);
                    }
                });
            } else {
                // Blue player won
                gameState.blueWins++;
                showMultiplayerResultDialog(true, () => {
                    // After dialog, end turn if it's red's turn
                    if (gameState.currentTurn === 'red') {
                        safeTimeout(() => endTurn(), 100);
                    }
                });
            }
            return;
        }
        
        // Single player mode - behavior depends on game mode
        if (selectedGameMode === 'arcade' || selectedGameMode === 'multiplayer') {
            // Arcade/Multiplayer mode: Town never shown, auto-advance stage immediately
            logEvent('ALL UNITS ARE NOW BLUE! ADVANCING TO NEXT STAGE!', 'victory');
            safeTimeout(() => advanceStage(), 500);
        } else {
            // Story mode (or default): spawn town at corner, wait for player to visit and leave
            // Stage advances when player presses LEAVE TOWN
            logEvent('ALL UNITS ARE NOW BLUE! A TOWN APPEARS...', 'victory');
            spawnTown();
        }
    }
}

// Show multiplayer win/loss result dialog
function showMultiplayerResultDialog(won, onContinue) {
    const dialog = document.getElementById('mp-result-dialog');
    const title = document.getElementById('mp-result-title');
    const image = document.getElementById('mp-result-image');
    const text = document.getElementById('mp-result-text');
    const continueBtn = document.getElementById('mp-result-continue-btn');
    
    if (!dialog) {
        // Fallback if dialog doesn't exist
        if (onContinue) onContinue();
        return;
    }
    
    // Determine which team won (the team that controls all units)
    const winningTeam = gameState.units.length > 0 ? gameState.units[0].team : gameState.playerRole;
    const losingTeam = winningTeam === 'blue' ? 'red' : 'blue';
    
    // Set content based on win/loss
    if (won) {
        title.textContent = 'YOU WON!';
        title.className = 'won';
        image.src = 'https://decentricity.github.io/roguepig_color.png';
        image.alt = 'Grön the Pig';
        text.textContent = `Wins: ${gameState.playerRole === 'blue' ? gameState.blueWins : gameState.redWins}`;
    } else {
        title.textContent = 'YOU LOST!';
        title.className = 'lost';
        image.src = 'https://decentricity.github.io/boarbarian_color.png';
        image.alt = 'Boarbarian';
        text.textContent = `Losses: ${gameState.playerRole === 'blue' ? gameState.blueLosses : gameState.redLosses}`;
    }
    
    // Show dialog
    dialog.classList.remove('hidden');
    gameState.isAnimating = true;
    
    // Handle continue button
    const handleContinue = () => {
        dialog.classList.add('hidden');
        gameState.isAnimating = false;
        continueBtn.removeEventListener('click', handleContinue);
        
        // Perform the board doubling and mirror spawn for BOTH win and loss
        performMultiplayerBoardDoubling(winningTeam, losingTeam);
        
        // For YOU WIN: also act as END TURN
        if (won) {
            // End the current player's turn
            safeTimeout(() => endTurn(), 100);
        }
        
        if (onContinue) onContinue();
    };
    
    continueBtn.addEventListener('click', handleContinue);
}

// Perform board doubling and mirror spawn for multiplayer continuation
function performMultiplayerBoardDoubling(winningTeam, losingTeam) {
    gameState.runId++;
    gameState.isAnimating = true;
    
    gameState.stage++;
    
    // Store old dimensions
    const oldWidth = gameState.boardWidth;
    const oldHeight = gameState.boardHeight;
    
    // Double the width (left-right expansion)
    const newWidth = oldWidth * 2;
    const newHeight = oldHeight;
    
    logEvent(`STAGE ${gameState.stage}: BOARD DOUBLING TO ${newWidth}x${newHeight}!`, 'victory');
    
    gameState.boardWidth = newWidth;
    gameState.boardHeight = newHeight;
    
    updateBoardSize();
    
    // Reset all units' turn state
    gameState.units.forEach(u => {
        u.hasActed = false;
        u.hasMoved = false;
        u.hasAttacked = false;
        updateUnitStatusRing(u);
    });
    
    // Mirror walls (excluding any that might overlap)
    const wallsToMirror = [];
    gameState.walls.forEach(wallKey => {
        const [x, y] = wallKey.split(',').map(Number);
        // Mirror x position: new_x = newWidth - 1 - x
        const mirrorX = newWidth - 1 - x;
        const mirrorKey = key(mirrorX, y);
        // Only add if not already a wall
        if (!gameState.walls.has(mirrorKey)) {
            wallsToMirror.push({ x: mirrorX, y: y });
        }
    });
    
    // Add mirrored walls
    wallsToMirror.forEach(w => {
        gameState.walls.add(key(w.x, w.y));
        
        const wallMesh = createWallMeshWithTexture(w.x, w.y);
        
        const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
        const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
        wallOutline.scale.multiplyScalar(1.06);
        wallOutline.position.copy(wallMesh.position);
        wallOutline.userData.type = 'wall';
        wallOutline.userData.gx = w.x;
        wallOutline.userData.gy = w.y;
        wallOutline.visible = true;
        
        scene.add(wallOutline);
        scene.add(wallMesh);
        
        gameState.wallMeshes.push(wallMesh);
        gameState.wallMeshes.push(wallOutline);
    });
    
    // Mirror potions
    const potionsToMirror = [];
    gameState.potions.forEach(p => {
        const mirrorX = newWidth - 1 - p.x;
        // Check if position is valid (not wall, not occupied, not already has item)
        if (!isWall(mirrorX, p.y) && !isPotionTile(mirrorX, p.y)) {
            potionsToMirror.push({ x: mirrorX, y: p.y });
        }
    });
    
    potionsToMirror.forEach(tile => {
        const meshGroup = createPotionMesh();
        meshGroup.position.set(tile.x + 0.5, 0, tile.y + 0.5);
        meshGroup.userData.baseY = 0;
        scene.add(meshGroup);
        
        const potion = {
            id: `potion-${Date.now()}-${Math.random()}`,
            x: tile.x,
            y: tile.y,
            meshGroup
        };
        
        gameState.potions.push(potion);
    });
    
    // Mirror coins
    const coinsToMirror = [];
    gameState.coins.forEach(c => {
        const mirrorX = newWidth - 1 - c.x;
        if (!isWall(mirrorX, c.y) && !isCoinTile(mirrorX, c.y) && !isPotionTile(mirrorX, c.y)) {
            coinsToMirror.push({ x: mirrorX, y: c.y });
        }
    });
    
    coinsToMirror.forEach(tile => {
        const mesh = createCoinMesh();
        mesh.position.set(tile.x + 0.5, 0.3, tile.y + 0.5);
        scene.add(mesh);
        
        const coin = {
            id: `coin-${Date.now()}-${Math.random()}`,
            x: tile.x,
            y: tile.y,
            mesh
        };
        
        gameState.coins.push(coin);
    });
    
    // Mirror books
    const booksToMirror = [];
    gameState.books.forEach(b => {
        const mirrorX = newWidth - 1 - b.x;
        if (!isWall(mirrorX, b.y) && !isBookTile(mirrorX, b.y) && !isCoinTile(mirrorX, b.y) && !isPotionTile(mirrorX, b.y)) {
            booksToMirror.push({ x: mirrorX, y: b.y, color: b.color });
        }
    });
    
    booksToMirror.forEach(tile => {
        const mesh = createBookMesh(tile.color);
        mesh.position.set(tile.x + 0.5, 0.25, tile.y + 0.5);
        scene.add(mesh);
        
        const book = {
            id: `book-${Date.now()}-${Math.random()}`,
            x: tile.x,
            y: tile.y,
            color: tile.color,
            mesh
        };
        
        gameState.books.push(book);
    });
    
    // Mirror units: create losing team units as mirrors of winning team units
    // Store winning team unit data first
    const winningUnits = gameState.units.filter(u => u.team === winningTeam);
    
    winningUnits.forEach(u => {
        const mirrorX = newWidth - 1 - u.gridX;
        const mirrorY = u.gridY;
        
        // Check if position is valid
        if (isWall(mirrorX, mirrorY) || isOccupied(mirrorX, mirrorY)) {
            // Try to find a nearby valid position
            let foundPos = null;
            for (let dx = -1; dx <= 1 && !foundPos; dx++) {
                for (let dy = -1; dy <= 1 && !foundPos; dy++) {
                    const tryX = mirrorX + dx;
                    const tryY = mirrorY + dy;
                    if (inBounds(tryX, tryY) && !isWall(tryX, tryY) && !isOccupied(tryX, tryY)) {
                        foundPos = { x: tryX, y: tryY };
                    }
                }
            }
            if (foundPos) {
                createUnit(u.className, losingTeam, foundPos.x, foundPos.y);
            }
        } else {
            createUnit(u.className, losingTeam, mirrorX, mirrorY);
        }
    });
    
    // NOTE: Merchant Frok is NOT duplicated/mirrored per spec
    
    gameState.isAnimating = false;
    
    gameState.units.forEach(updateUnitStatusRing);
    
    logEvent(`STAGE ${gameState.stage}: ${losingTeam.toUpperCase()} TEAM RESPAWNED AS MIRROR!`, 'round');
    
    updateUI();
    
    // Fit camera to show all units
    safeTimeout(() => {
        fitCameraToAllUnits();
        
        safeTimeout(() => {
            captureDefaultCameraState();
        }, 450);
    }, 100);
}

function advanceStage() {
    gameState.runId++;
    gameState.isAnimating = true;
    
    // Remove town from board when advancing stage
    removeTown();
    
    gameState.stage++;
    
    // Story mode uses different board sizing: 5x5 -> 5x10 -> 10x10 -> then continues like arcade
    let newWidth, newHeight;
    if (selectedGameMode === 'story') {
        // Story mode: stage 1 = 5x5, stage 2 = 5x10, stage 3 = 10x10, stage 4+ = arcade scaling from 10x10 base
        if (gameState.stage === 2) {
            newWidth = 5;
            newHeight = 10;
        } else if (gameState.stage === 3) {
            newWidth = 10;
            newHeight = 10;
        } else if (gameState.stage >= 4) {
            // For stage 4+, continue with arcade-style doubling from the 10x10 base
            // Stage 4: 20x10, Stage 5: 20x20, Stage 6: 40x20, etc.
            const stageOffset = gameState.stage - 3; // stage 4 = offset 1, stage 5 = offset 2, etc.
            newWidth = 10 * Math.pow(2, Math.floor((stageOffset + 1) / 2));
            newHeight = 10 * Math.pow(2, Math.floor(stageOffset / 2));
        } else {
            newWidth = 5;
            newHeight = 5;
        }
    } else {
        // Arcade mode: uses power of 2 scaling
        newWidth = 10 * Math.pow(2, Math.floor(gameState.stage / 2));
        newHeight = 10 * Math.pow(2, Math.floor((gameState.stage - 1) / 2));
    }
    
    const oldWidth = gameState.boardWidth;
    const oldHeight = gameState.boardHeight;
    
    const widthIncreased = newWidth > oldWidth;
    const heightIncreased = newHeight > oldHeight;
    
    let newRectXStart, newRectXEnd, newRectYStart, newRectYEnd;
    
    if (widthIncreased) {
        newRectXStart = oldWidth;
        newRectXEnd = newWidth - 1;
        newRectYStart = 0;
        newRectYEnd = oldHeight - 1;
    } else if (heightIncreased) {
        newRectXStart = 0;
        newRectXEnd = newWidth - 1;
        newRectYStart = oldHeight;
        newRectYEnd = newHeight - 1;
    } else {
        // Board size didn't change - use the entire board for spawning
        // This shouldn't happen with the fixed logic above, but handle it gracefully
        newRectXStart = 0;
        newRectXEnd = newWidth - 1;
        newRectYStart = 0;
        newRectYEnd = newHeight - 1;
    }
    
    if (widthIncreased || heightIncreased) {
        logEvent(`STAGE ${gameState.stage}: BOARD EXPANDING TO ${newWidth}x${newHeight}!`, 'victory');
    } else {
        logEvent(`STAGE ${gameState.stage}: NEW WAVE INCOMING!`, 'victory');
    }
    
    gameState.boardWidth = newWidth;
    gameState.boardHeight = newHeight;
    
    updateBoardSize();
    
    gameState.units.forEach(u => {
        u.hasActed = false;
        u.hasMoved = false;
        u.hasAttacked = false;
        updateUnitStatusRing(u);
    });
    
    const blueCount = gameState.units.filter(u => u.team === 'blue').length;
    
    safeTimeout(() => {
        // Story mode has specific enemy spawns per stage
        if (selectedGameMode === 'story') {
            spawnStoryModeEnemies(newRectXStart, newRectXEnd, newRectYStart, newRectYEnd);
        } else {
            spawnStartingTeam('red', blueCount, newRectXStart, newRectXEnd, newRectYStart, newRectYEnd);
        }
        
        // Only spawn new walls if the board actually expanded
        if (widthIncreased || heightIncreased) {
            spawnNewAreaWalls(newRectXStart, newRectXEnd, newRectYStart, newRectYEnd);
        }
        
        // Spawn new items for the new stage
        const itemsToSpawn = Math.max(1, Math.floor(gameState.stage / 2));
        for (let i = 0; i < itemsToSpawn; i++) {
            spawnPotion();
            spawnCoin();
        }
        // 50% chance to spawn a book each stage
        if (Math.random() < 0.5) {
            spawnBook();
        }
        
        gameState.isAnimating = false;
        gameState.currentTurn = 'blue';
        
        gameState.units.forEach(updateUnitStatusRing);
        
        if (selectedGameMode === 'story') {
            const redCount = gameState.units.filter(u => u.team === 'red').length;
            logEvent(`STAGE ${gameState.stage}: NEW RED WAVE SPAWNED (${redCount} UNITS)!`, 'round');
        } else {
            logEvent(`STAGE ${gameState.stage}: NEW RED WAVE SPAWNED (${blueCount} UNITS)!`, 'round');
        }
        logEvent('BLUE TURN BEGINS', 'round');
        
        updateUI();
        
        safeTimeout(() => {
            fitCameraToAllUnits();
            
            safeTimeout(() => {
                captureDefaultCameraState();
            }, 450);
        }, 100);
    }, 1000);
}

function showGameOver(winner) {
    document.getElementById('winner-text').textContent = `${winner} WINS!`;
    document.getElementById('winner-text').style.color = winner === 'BLUE' ? '#1e3a8a' : '#7f1d1d';
    document.getElementById('game-over-overlay').style.display = 'flex';
}

function logEvent(message, type = 'normal') {
    gameState.eventLog.push({ message, type, timestamp: Date.now() });
    if (gameState.eventLog.length > 100) {
        gameState.eventLog.shift();
    }
    updateEventLog();
}

function updateEventLog() {
    const logEl = document.getElementById('event-log');
    if (!logEl) return;
    
    logEl.innerHTML = gameState.eventLog.map(entry => {
        let className = 'event-entry';
        if (entry.type === 'flip') className += ' flip';
        if (entry.type === 'round') className += ' round';
        if (entry.type === 'victory') className += ' victory';
        
        let color = '#1a1a1a';
        if (entry.message.includes('BLUE')) color = '#1e3a8a';
        if (entry.message.includes('RED')) color = '#7f1d1d';
        
        return `<div class="${className}" style="color: ${color}">${entry.message}</div>`;
    }).join('');
    
    logEl.scrollTop = logEl.scrollHeight;
}

function updateAttackModeUI() {
    const selector = document.getElementById('attack-mode-selector');
    const meleeBtn = document.getElementById('melee-attack-btn');
    const rangedBtn = document.getElementById('ranged-attack-btn');
    
    if (gameState.isAnimating || (gameState.selectedUnit && gameState.selectedUnit.hasAttacked)) {
        selector.style.display = 'none';
        return;
    }
    
    if (gameState.selectedUnit && gameState.selectedUnit.team === gameState.currentTurn && !gameState.selectedUnit.hasActed) {
        const unit = gameState.selectedUnit;
        
        meleeBtn.classList.remove('active');
        rangedBtn.classList.remove('active');
        meleeBtn.style.display = 'flex';
        rangedBtn.style.display = 'flex';
        
        if (unit.className === 'healer') {
            selector.style.display = 'block';
            meleeBtn.style.display = 'none';
            rangedBtn.style.display = 'flex';
            
            const allies = gameState.units.filter(u => 
                u.team === unit.team && 
                u.id !== unit.id && 
                u.hp < u.maxHP
            );
            const hasHealTargets = allies.some(a => {
                const dx = a.gridX - unit.gridX;
                const dy = a.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                return dist <= unit.attackRange && hasLineOfSight(unit.gridX, unit.gridY, a.gridX, a.gridY);
            });
            
            rangedBtn.disabled = !hasHealTargets;
            
            if (gameState.healModeActive) {
                rangedBtn.classList.add('active');
                rangedBtn.style.background = '#22c55e';
                rangedBtn.style.borderColor = '#22c55e';
                rangedBtn.style.color = '#f5ebe0';
            } else {
                rangedBtn.style.background = '#888888';
                rangedBtn.style.borderColor = '#888888';
                rangedBtn.style.color = '#f5ebe0';
            }
            
            // Calculate heal percentage with upgrade
            let healPercent = 10;
            if (unit.team === 'blue' && gameState.classUpgradesBlue.healer) {
                healPercent = Math.floor(healPercent * gameState.classUpgradesBlue.healer.healMult);
            }
            
            rangedBtn.querySelector('.attack-label').textContent = `HEAL (+${healPercent}%)`;
            rangedBtn.querySelector('.attack-icon').textContent = '✚';
        } else if (unit.className === 'rogue') {
            selector.style.display = 'block';
            
            const enemies = gameState.units.filter(u => u.team !== unit.team);
            const meleeTargets = enemies.filter(e => {
                const dx = e.gridX - unit.gridX;
                const dy = e.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                return dist <= 1.5;
            });
            const rangedTargets = enemies.filter(e => {
                const dx = e.gridX - unit.gridX;
                const dy = e.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                return dist <= unit.attackRange && hasLineOfSight(unit.gridX, unit.gridY, e.gridX, e.gridY);
            });
            
            meleeBtn.disabled = meleeTargets.length === 0;
            rangedBtn.disabled = rangedTargets.length === 0;
            
            meleeBtn.querySelector('.attack-label').textContent = `MELEE (${unit.meleeDamage})`;
            rangedBtn.querySelector('.attack-label').textContent = `RANGED (${unit.rangedDamage})`;
            
            meleeBtn.querySelector('.attack-icon').textContent = '⚔';
            rangedBtn.querySelector('.attack-icon').textContent = '🏹';
            
            meleeBtn.style.background = '';
            meleeBtn.style.borderColor = '';
            meleeBtn.style.color = '';
            rangedBtn.style.background = '';
            rangedBtn.style.borderColor = '';
            rangedBtn.style.color = '';
            
            if (gameState.selectedAttackType === 'melee') {
                meleeBtn.classList.add('active');
            } else {
                rangedBtn.classList.add('active');
            }
        } 
        else {
            selector.style.display = 'block';
            
            const enemies = gameState.units.filter(u => u.team !== unit.team);
            const hasTargets = enemies.some(e => {
                const dx = e.gridX - unit.gridX;
                const dy = e.gridY - unit.gridY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                const inMeleeRange = dist <= 1.5;
                const inRangedRange = dist <= unit.attackRange && hasLineOfSight(unit.gridX, unit.gridY, e.gridX, e.gridY);
                return inMeleeRange || inRangedRange;
            });
            
            if (unit.rangedRange > 0) {
                meleeBtn.style.display = 'none';
                rangedBtn.style.display = 'flex';
                rangedBtn.disabled = !hasTargets;
                rangedBtn.classList.add('active');
                rangedBtn.querySelector('.attack-label').textContent = `RANGED (${unit.rangedDamage})`;
                rangedBtn.querySelector('.attack-icon').textContent = '🏹';
                
                rangedBtn.style.background = '';
                rangedBtn.style.borderColor = '';
                rangedBtn.style.color = '';
            } else {
                meleeBtn.style.display = 'flex';
                rangedBtn.style.display = 'none';
                meleeBtn.disabled = !hasTargets;
                meleeBtn.classList.add('active');
                meleeBtn.querySelector('.attack-label').textContent = `MELEE (${unit.meleeDamage})`;
                meleeBtn.querySelector('.attack-icon').textContent = '⚔';
                
                meleeBtn.style.background = '';
                meleeBtn.style.borderColor = '';
                meleeBtn.style.color = '';
            }
        }
    } else {
        selector.style.display = 'none';
    }
}

function updateUI() {
    const turnIndicator = document.getElementById('turn-indicator');
    if (gameState.isMultiplayer) {
        // In multiplayer, show "YOU" or "THEM" in the appropriate color
        const isYourTurn = gameState.currentTurn === gameState.playerRole;
        if (isYourTurn) {
            // It's your turn - show "YOU" in your team color
            turnIndicator.textContent = 'YOU';
            turnIndicator.style.color = gameState.playerRole === 'blue' ? '#1e3a8a' : '#7f1d1d';
        } else {
            // It's opponent's turn - show "THEM" in opponent's color
            const opponentColor = gameState.playerRole === 'blue' ? 'red' : 'blue';
            turnIndicator.textContent = 'THEM';
            turnIndicator.style.color = opponentColor === 'blue' ? '#1e3a8a' : '#7f1d1d';
        }
    } else {
        // Single player (story or arcade) - show "YOU" for blue turn, "THEM" for CPU (red) turn
        if (gameState.currentTurn === 'blue') {
            turnIndicator.textContent = 'YOU';
            turnIndicator.style.color = '#1e3a8a';
        } else {
            turnIndicator.textContent = 'THEM';
            turnIndicator.style.color = '#7f1d1d';
        }
    }
    
    document.getElementById('round-counter').textContent = `Stage ${gameState.stage} | Round ${gameState.round}`;
    
    // End-turn button gating - single unified block
    const endBtn = document.getElementById('end-turn-btn');
    if (gameState.isMultiplayer) {
        endBtn.disabled = (gameState.currentTurn !== gameState.playerRole) || gameState.gameOver || gameState.isAnimating;
    } else {
        endBtn.disabled = (gameState.currentTurn === 'red') || gameState.gameOver || gameState.isAnimating;
    }
    
    const statsEl = document.getElementById('unit-stats');
    if (statsEl) {
        statsEl.innerHTML = gameState.units.map(u => {
            const color = u.team === 'blue' ? '#1e3a8a' : '#7f1d1d';
            const acted = u.hasActed ? ' ✓' : '';
            return `<div style="color: ${color}">${u.displayName} (${u.team}): ${u.hp}/${u.maxHP} HP${acted}</div>`;
        }).join('');
    }
    
    gameState.units.forEach(updateUnitHealthBar);
    
    updateAttackModeUI();
    
    updateUnitCardsFooter();
}

// Unit card flash effect system
const unitCardFlashState = new Map(); // unitId -> { type: 'attack'|'heal'|'upgrade'|'damage', endTime: number }

function flashUnitCard(unitId, flashType) {
    const endTime = Date.now() + 300; // 300ms flash duration
    unitCardFlashState.set(unitId, { type: flashType, endTime });
    updateUnitCardFlash(unitId);
}

function updateUnitCardFlash(unitId) {
    const card = document.querySelector(`.unit-card[data-unit-id="${unitId}"]`);
    if (!card) return;
    
    const flashState = unitCardFlashState.get(unitId);
    if (!flashState) return;
    
    const now = Date.now();
    if (now >= flashState.endTime) {
        // Flash ended, remove classes
        card.classList.remove('flash-attack', 'flash-heal');
        unitCardFlashState.delete(unitId);
        return;
    }
    
    // Apply flash class based on type
    card.classList.remove('flash-attack', 'flash-heal');
    if (flashState.type === 'attack' || flashState.type === 'damage') {
        card.classList.add('flash-attack');
    } else if (flashState.type === 'heal' || flashState.type === 'upgrade') {
        card.classList.add('flash-heal');
    }
    
    // Continue animation
    requestAnimationFrame(() => updateUnitCardFlash(unitId));
}

// Unit card sprite URL mapping
function getUnitSpriteUrl(unit) {
    if (unit.className === 'rogue') {
        return unit.isRoguePig ? 
            'https://decentricity.github.io/roguepig_color.png' : 
            'https://decentricity.github.io/rizardrogue.png';
    } else if (unit.className === 'tank') {
        if (unit.isBoarbarian) {
            return 'https://decentricity.github.io/boarbarian_color.png';
        }
        return unit.tankGender === 'female' ? 
            'https://decentricity.github.io/apetank-f.png' : 
            'https://decentricity.github.io/apetank-m.png';
    } else if (unit.className === 'wizard') {
        if (unit.isHedgeyWizard) {
            return 'https://decentricity.github.io/hedgeywizard_color.png';
        }
        return unit.wizardGender === 'female' ? 
            'https://decentricity.github.io/mousewizard-f.png' : 
            'https://decentricity.github.io/mousewizard-m.png';
    } else if (unit.className === 'healer') {
        return 'https://decentricity.github.io/medicat-newest.png';
    }
    return '';
}

// Update unit cards in footer
function updateUnitCardsFooter() {
    const container = document.getElementById('unit-cards-container');
    if (!container) return;
    
    // In multiplayer, show the player's team units; in single player, show blue team
    const playerTeam = gameState.isMultiplayer ? gameState.playerRole : 'blue';
    const playerUnits = gameState.units.filter(u => u.team === playerTeam);
    
    // Clear existing cards
    container.innerHTML = '';
    
    // Create cards for each player unit
    playerUnits.forEach(unit => {
        const card = document.createElement('div');
        card.className = 'unit-card';
        card.dataset.unitId = unit.id;
        
        // Add team-specific class for background color
        if (playerTeam === 'red') {
            card.classList.add('team-red');
        } else {
            card.classList.add('team-blue');
        }
        
        // Add selected class if this unit is selected
        if (gameState.selectedUnit && gameState.selectedUnit.id === unit.id) {
            card.classList.add('selected');
        }
        
        // Add acted class if unit has acted
        if (unit.hasActed) {
            card.classList.add('acted');
        }
        
        // Calculate HP missing percentage for background effect
        const hpMissingPercent = ((1 - unit.hp / unit.maxHP) * 100).toFixed(1);
        card.style.setProperty('--hp-missing-percent', `${hpMissingPercent}%`);
        
        // Create HP display (top left) - shows max HP
        const hpDisplay = document.createElement('div');
        hpDisplay.className = 'unit-card-hp';
        hpDisplay.textContent = `💜${unit.maxHP}`;
        
        // Create Attack display (middle left) - shows attack power
        const attackDisplay = document.createElement('div');
        attackDisplay.className = 'unit-card-attack';
        const attackPower = unit.className === 'healer' ? 0 : Math.max(unit.meleeDamage, unit.rangedDamage);
        attackDisplay.textContent = `✊${attackPower}`;
        
        // Create sprite image
        const sprite = document.createElement('img');
        sprite.className = 'unit-card-sprite';
        sprite.src = getUnitSpriteUrl(unit);
        sprite.alt = unit.displayName;
        sprite.draggable = false;
        
        // Create name display below sprite
        const nameDisplay = document.createElement('div');
        nameDisplay.className = 'unit-card-name';
        nameDisplay.textContent = unit.displayName;
        
        // Create class display below name (bold)
        const classDisplay = document.createElement('div');
        classDisplay.className = 'unit-card-class';
        classDisplay.textContent = unit.className.charAt(0).toUpperCase() + unit.className.slice(1);
        
        // Create team indicator
        const teamIndicator = document.createElement('div');
        teamIndicator.className = `unit-card-team-indicator ${unit.team}`;
        
        card.appendChild(hpDisplay);
        card.appendChild(attackDisplay);
        card.appendChild(sprite);
        card.appendChild(nameDisplay);
        card.appendChild(classDisplay);
        card.appendChild(teamIndicator);
        
        // Click handler - works for both blue and red players in multiplayer
        card.addEventListener('click', () => {
            if (gameState.gameOver || gameState.isAnimating) return;
            if (overlayActive) return;
            
            // In multiplayer, allow selecting if it's your turn and unit hasn't acted
            // In single player, only allow selecting if it's blue's turn
            const isYourTurn = gameState.isMultiplayer 
                ? gameState.currentTurn === gameState.playerRole 
                : gameState.currentTurn === 'blue';
            
            if (isYourTurn && unit.team === playerTeam && !unit.hasActed) {
                selectUnit(unit);
            }
        });
        
        container.appendChild(card);
    });
}

function onWindowResize() {
    const container = document.getElementById('scene-container');
    const width = container.clientWidth;
    const height = container.clientHeight;
    
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    
    renderer.setSize(width, height);
    
    updateAllHealthBarPositions();
}

function animate() {
    requestAnimationFrame(animate);
    
    if (controls) {
        controls.update();
    }
    
    if (joystickState.active && (joystickState.deltaX !== 0 || joystickState.deltaY !== 0)) {
        const sensitivity = 0.003;
        const azimuthDelta = -joystickState.deltaX * sensitivity;
        const polarDelta = joystickState.deltaY * sensitivity;
        
        const spherical = new THREE.Spherical();
        spherical.setFromVector3(camera.position.clone().sub(controls.target));
        
        spherical.theta += azimuthDelta;
        spherical.phi = Math.max(
            controls.minPolarAngle,
            Math.min(controls.maxPolarAngle, spherical.phi + polarDelta)
        );
        
        const newPosition = new THREE.Vector3();
        newPosition.setFromSpherical(spherical);
        newPosition.add(controls.target);
        
        camera.position.copy(newPosition);
        camera.lookAt(controls.target);
    }
    
    if (cameraAnimating) {
        const elapsed = Date.now() - cameraAnimationStart;
        const progress = Math.min(elapsed / cameraAnimationDuration, 1);
        
        const eased = 1 - Math.pow(1 - progress, 3);
        
        camera.position.lerpVectors(cameraStartPos, cameraTargetPos, eased);
        controls.target.lerpVectors(cameraStartTarget, cameraTargetTarget, eased);
        
        if (progress >= 1) {
            cameraAnimating = false;
            camera.position.copy(cameraTargetPos);
            controls.target.copy(cameraTargetTarget);
            // Re-enable controls after animation completes
            controls.enabled = true;
        }
    }
    
    VFXManager.update();
    
    const time = Date.now() * 0.001;
    const deltaTime = 0.016;
    
    gameState.loadingEffects.forEach(effect => {
        updateLoadingEffect(effect, deltaTime);
    });
    
    gameState.potions.forEach(potion => {
        if (potion.meshGroup && potion.meshGroup.userData) {
            potion.meshGroup.userData.time += 0.016;
            const bob = Math.sin(potion.meshGroup.userData.time * 2) * 0.05;
            potion.meshGroup.position.y = potion.meshGroup.userData.baseY + bob;
            potion.meshGroup.rotation.y += 0.01;
        }
    });
    
    gameState.coins.forEach(coin => {
        if (coin.mesh && coin.mesh.userData) {
            coin.mesh.userData.time += 0.016;
            const bob = Math.sin(coin.mesh.userData.time * 3) * 0.05;
            coin.mesh.position.y = coin.mesh.userData.baseY + bob;
            coin.mesh.rotation.y += 0.03;
        }
    });
    
    // Update campfire animation
    if (roamModeCampfire) {
        updateCampfireAnimation(roamModeCampfire, 0.016);
    }
    
    gameState.books.forEach(book => {
        if (book.mesh && book.mesh.userData) {
            book.mesh.userData.time += 0.016;
            const bob = Math.sin(book.mesh.userData.time * 2) * 0.03;
            book.mesh.position.y = book.mesh.userData.baseY + bob;
            book.mesh.rotation.y += 0.005;
        }
    });
    
    wallClimbIndicators.forEach(indicator => {
        if (indicator.userData.isPulsing) {
            indicator.userData.time = (indicator.userData.time || 0) + 0.05;
            const pulse = 0.6 + Math.sin(indicator.userData.time) * 0.2;
            if (indicator.material.opacity !== undefined) {
                indicator.material.opacity = pulse;
            }
        }
    });
    
    updateAllHealthBarPositions();
    
    updateActivePhrasePositions();
    
    renderer.render(scene, camera);
}

document.getElementById('end-turn-btn').addEventListener('click', endTurn);
document.getElementById('reset-btn').addEventListener('click', () => {
    document.getElementById('game-over-overlay').style.display = 'none';
    gameState.selectedUnit = null;
    gameState.selectedAttackType = 'ranged';
    initGame();
});
document.getElementById('play-again-btn').addEventListener('click', () => {
    document.getElementById('game-over-overlay').style.display = 'none';
    gameState.selectedUnit = null;
    gameState.selectedAttackType = 'ranged';
    initGame();
});
document.getElementById('show-ranges').addEventListener('change', (e) => {
    gameState.showRanges = e.target.checked;
    if (gameState.selectedUnit) {
        refreshSelectedOverlays();
    }
});

document.getElementById('melee-attack-btn').addEventListener('click', () => {
    if (gameState.isAnimating || overlayActive) return;
    gameState.selectedAttackType = 'melee';
    updateAttackModeUI();
    if (gameState.selectedUnit && gameState.showRanges) {
        refreshSelectedOverlays();
    }
});

document.getElementById('ranged-attack-btn').addEventListener('click', () => {
    if (gameState.isAnimating || overlayActive) return;
    
    if (gameState.selectedUnit && gameState.selectedUnit.className === 'healer') {
        gameState.healModeActive = !gameState.healModeActive;
        
        updateAttackModeUI();
        if (gameState.selectedUnit && gameState.showRanges) {
            refreshSelectedOverlays();
        }
    } else {
        gameState.selectedAttackType = 'ranged';
        updateAttackModeUI();
        if (gameState.selectedUnit && gameState.showRanges) {
            refreshSelectedOverlays();
        }
    }
});

document.getElementById('info-btn').addEventListener('click', () => {
    showInstructions();
});

document.getElementById('eye-btn').addEventListener('click', () => {
    gameState.showHealthBars = !gameState.showHealthBars;
    
    const eyeBtn = document.getElementById('eye-btn');
    eyeBtn.textContent = gameState.showHealthBars ? '👁' : '—';
    
    updateAllHealthBarPositions();
});

initInstructionsOverlay();

Promise.all([
    loadWizardNames(), 
    loadTankNames(), 
    loadRogueNames(),
    loadHealerNames(),
    loadBattlePhrases(),
    loadFlipPhrases()
]).then(async () => {
    // Initialize Supabase client
    if (typeof supabase !== 'undefined' && supabase.createClient) {
        sb = supabase.createClient(window.__SUPABASE_URL, window.__SUPABASE_ANON_KEY, { 
            auth: { persistSession: false } 
        });
    }
    
    // Initialize fanfare sound for multiplayer
    initFanfareSound();
    
    // Preload background music
    preloadBackgroundMusic();
    
    initThreeJS();
    
    // Check for multiplayer match in URL (existing match join flow)
    const matchLoaded = await bootstrapMultiplayerFromUrlIfPresent();
    
    if (!matchLoaded) {
        // Check for mp=1 param (multiplayer start bootstrap - creates new match)
        // This runs on any non-itch host when ?mp=1 is present without a match param
        const mpStarted = await bootstrapMultiplayerStartIfNeeded();
        
        if (!mpStarted) {
            // Normal game init if no multiplayer bootstrap triggered
            initGame();
        }
    }
    
    // Setup add friend button
    setupAddFriendButton();
    
    // Setup invite modal
    setupInviteModal();
});

// Multiplayer Helper Functions

function isItchEmbed() {
    const hostname = window.location.hostname;
    return hostname.endsWith('itch.io') || 
           hostname.endsWith('itch.zone') || 
           hostname === 'html-classic.itch.zone';
}

function buildGameOrigin() {
    const hostname = window.location.hostname;
    if (hostname.endsWith('itch.io') || hostname.endsWith('itch.zone')) {
        return 'https://flipside.ink';
    }
    return window.location.origin;
}

function showInviteModal(link) {
    const modal = document.getElementById('invite-modal');
    const input = document.getElementById('invite-link-input');
    const qrCanvas = document.getElementById('invite-qr-canvas');
    if (!modal || !input) return;
    
    input.value = link;
    modal.style.display = 'block';
    
    // Generate QR code
    if (qrCanvas) {
        generateQRCode(link, qrCanvas);
    }
}

// Simple QR Code generator using canvas
function generateQRCode(text, canvas) {
    const size = 200;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    
    // Use a QR code generation approach
    // We'll use the QR code API as a fallback image approach
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    // Use Google Charts QR API (reliable and free)
    const qrUrl = `https://chart.googleapis.com/chart?cht=qr&chs=${size}x${size}&chl=${encodeURIComponent(text)}&choe=UTF-8&chld=M|2`;
    
    img.onload = function() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
    };
    
    img.onerror = function() {
        // Fallback: show a styled placeholder with the short URL
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        
        ctx.fillStyle = '#7f1d1d';
        ctx.font = 'bold 14px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Draw a simple pattern as fallback
        ctx.fillText('SCAN TO JOIN', size/2, size/2 - 20);
        ctx.fillText('RED TEAM', size/2, size/2 + 10);
        
        ctx.font = '10px monospace';
        ctx.fillStyle = '#333';
        const shortUrl = text.length > 40 ? text.substring(0, 37) + '...' : text;
        ctx.fillText(shortUrl, size/2, size/2 + 40);
        
        // Try alternative QR API
        tryAlternativeQR(text, canvas, size);
    };
    
    img.src = qrUrl;
}

function tryAlternativeQR(text, canvas, size) {
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    // Try QR Server API as backup
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}&margin=10`;
    
    img.onload = function() {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
    };
    
    img.src = qrUrl;
}

function hideInviteModal() {
    const modal = document.getElementById('invite-modal');
    if (modal) {
        modal.style.display = 'none';
    }
}

function setupInviteModal() {
    const copyBtn = document.getElementById('invite-copy-btn');
    const closeBtn = document.getElementById('invite-close-btn');
    const input = document.getElementById('invite-link-input');
    
    if (copyBtn && input) {
        copyBtn.addEventListener('click', () => {
            input.select();
            input.setSelectionRange(0, 99999);
            navigator.clipboard.writeText(input.value).then(() => {
                copyBtn.textContent = 'copied!';
                setTimeout(() => {
                    copyBtn.textContent = 'copy';
                }, 2000);
            }).catch(() => {
                document.execCommand('copy');
                copyBtn.textContent = 'copied!';
                setTimeout(() => {
                    copyBtn.textContent = 'copy';
                }, 2000);
            });
        });
    }
    
    if (closeBtn) {
        closeBtn.addEventListener('click', hideInviteModal);
    }
}

function exportMatchSnapshot() {
    const snapshot = {
        boardWidth: gameState.boardWidth,
        boardHeight: gameState.boardHeight,
        stage: gameState.stage,
        round: gameState.round,
        currentTurn: gameState.currentTurn,
        walls: [],
        units: [],
        coins: [],
        books: [],
        potions: [],
        merchantFrok: null,
        teamInventory: JSON.parse(JSON.stringify(gameState.teamInventory)),
        redTeamInventory: JSON.parse(JSON.stringify(gameState.redTeamInventory)),
        classUpgradesBlue: JSON.parse(JSON.stringify(gameState.classUpgradesBlue)),
        classUpgradesRed: JSON.parse(JSON.stringify(gameState.classUpgradesRed))
    };
    
    // Export walls
    gameState.walls.forEach(wallKey => {
        const [x, y] = wallKey.split(',').map(Number);
        snapshot.walls.push({ x, y });
    });
    
    // Export units
    gameState.units.forEach(u => {
        snapshot.units.push({
            id: u.id,
            className: u.className,
            displayName: u.displayName,
            team: u.team,
            originalTeam: u.originalTeam,
            hp: u.hp,
            maxHP: u.maxHP,
            gridX: u.gridX,
            gridY: u.gridY,
            hasActed: u.hasActed,
            hasMoved: u.hasMoved,
            hasAttacked: u.hasAttacked,
            killCount: u.killCount || 0,
            tankGender: u.tankGender,
            wizardGender: u.wizardGender,
            healerGender: u.healerGender,
            isHedgeyWizard: u.isHedgeyWizard || false,
            isRoguePig: u.isRoguePig || false,
            isBoarbarian: u.isBoarbarian || false,
            meleeDamage: u.meleeDamage,
            rangedDamage: u.rangedDamage,
            moveRange: u.moveRange,
            meleeRange: u.meleeRange,
            rangedRange: u.rangedRange,
            attackRange: u.attackRange,
            value: u.value
        });
    });
    
    // Export coins
    gameState.coins.forEach(c => {
        snapshot.coins.push({ id: c.id, x: c.x, y: c.y });
    });
    
    // Export books
    gameState.books.forEach(b => {
        snapshot.books.push({ id: b.id, x: b.x, y: b.y, color: b.color });
    });
    
    // Export potions
    gameState.potions.forEach(p => {
        snapshot.potions.push({ id: p.id, x: p.x, y: p.y });
    });
    
    // Export merchant frok
    if (gameState.merchantFrok) {
        snapshot.merchantFrok = { x: gameState.merchantFrok.x, y: gameState.merchantFrok.y };
    }
    
    return snapshot;
}

function importMatchSnapshot(snapshot) {
    // Dispose existing state
    gameState.units.forEach(unit => {
        disposeObject3D(unit.mesh);
        disposeObject3D(unit.ring);
    });
    gameState.units = [];
    
    clearAllHealthBars();
    
    gameState.wallMeshes.forEach(mesh => disposeObject3D(mesh));
    gameState.wallMeshes = [];
    gameState.walls.clear();
    
    gameState.potions.forEach(p => disposeObject3D(p.meshGroup));
    gameState.potions = [];
    
    gameState.coins.forEach(c => disposeObject3D(c.mesh));
    gameState.coins = [];
    
    gameState.books.forEach(b => disposeObject3D(b.mesh));
    gameState.books = [];
    
    if (gameState.merchantFrok) {
        disposeObject3D(gameState.merchantFrok.mesh);
        gameState.merchantFrok = null;
    }
    
    // Clear campfire
    removeCampfire();
    
    clearLoadingEffects();
    stopPhraseSystem();
    
    // Set board state from snapshot
    gameState.boardWidth = snapshot.boardWidth;
    gameState.boardHeight = snapshot.boardHeight;
    gameState.stage = snapshot.stage;
    gameState.round = snapshot.round;
    gameState.currentTurn = snapshot.currentTurn;
    gameState.teamInventory = snapshot.teamInventory || { coinCount: 0, books: [] };
    gameState.redTeamInventory = snapshot.redTeamInventory || { coinCount: 0, books: [] };
    gameState.classUpgradesBlue = snapshot.classUpgradesBlue || {};
    gameState.classUpgradesRed = snapshot.classUpgradesRed || {};
    
    gameState.actionLog = [];
    gameState.eventLog = [];
    gameState.selectedUnit = null;
    gameState.gameOver = false;
    gameState.selectedAttackType = 'ranged';
    gameState.isAnimating = false;
    gameState.healModeActive = false;
    
    // Update board size
    updateBoardSize();
    
    // Recreate walls
    snapshot.walls.forEach(w => {
        const wallKey = key(w.x, w.y);
        gameState.walls.add(wallKey);
        
        const wallMesh = createWallMeshWithTexture(w.x, w.y);
        
        const wallOutlineGeom = SHARED_RESOURCES.wallBoxGeom.clone();
        const wallOutline = new THREE.Mesh(wallOutlineGeom, SHARED_RESOURCES.wallOutlineMat);
        wallOutline.scale.multiplyScalar(1.06);
        wallOutline.position.copy(wallMesh.position);
        wallOutline.userData.type = 'wall';
        wallOutline.userData.gx = w.x;
        wallOutline.userData.gy = w.y;
        wallOutline.visible = true;
        
        scene.add(wallOutline);
        scene.add(wallMesh);
        
        gameState.wallMeshes.push(wallMesh);
        gameState.wallMeshes.push(wallOutline);
    });
    
    // Recreate potions
    snapshot.potions.forEach(p => {
        const meshGroup = createPotionMesh();
        meshGroup.position.set(p.x + 0.5, 0, p.y + 0.5);
        meshGroup.userData.baseY = 0;
        scene.add(meshGroup);
        
        gameState.potions.push({
            id: p.id,
            x: p.x,
            y: p.y,
            meshGroup
        });
    });
    
    // Recreate coins
    snapshot.coins.forEach(c => {
        const mesh = createCoinMesh();
        mesh.position.set(c.x + 0.5, 0.3, c.y + 0.5);
        scene.add(mesh);
        
        gameState.coins.push({
            id: c.id,
            x: c.x,
            y: c.y,
            mesh
        });
    });
    
    // Recreate books
    snapshot.books.forEach(b => {
        const mesh = createBookMesh(b.color);
        mesh.position.set(b.x + 0.5, 0.25, b.y + 0.5);
        scene.add(mesh);
        
        gameState.books.push({
            id: b.id,
            x: b.x,
            y: b.y,
            color: b.color,
            mesh
        });
    });
    
    // Recreate merchant frok
    if (snapshot.merchantFrok) {
        const mesh = createMerchantFrokSprite();
        mesh.position.set(snapshot.merchantFrok.x + 0.5, 0.01, snapshot.merchantFrok.y + 0.5);
        mesh.castShadow = true;
        scene.add(mesh);
        
        gameState.merchantFrok = {
            x: snapshot.merchantFrok.x,
            y: snapshot.merchantFrok.y,
            mesh
        };
    }
    
    // Recreate units with forced IDs and stats
    snapshot.units.forEach(u => {
        createUnitFromSnapshot(u);
    });
    
    // Update UI
    clearIndicators();
    updateUI();
    updateAttackModeUI();
    updateInventoryUI();
    
    gameState.units.forEach(updateUnitStatusRing);
    
    startPhraseSystem();
    
    logEvent('MATCH LOADED FROM SNAPSHOT');
}

function createUnitFromSnapshot(data) {
    const config = unitClasses[data.className];
    const baseColor = data.team === 'blue' ? inkColors.blue : inkColors.red;
    
    let mesh;
    
    if (data.className === 'rogue') {
        mesh = createRogueSprite(baseColor, data.isRoguePig);
        const onWall = isWall(data.gridX, data.gridY);
        const tileTopY = onWall ? WALL_HEIGHT : 0.0;
        mesh.position.set(data.gridX + 0.5, tileTopY + 0.01, data.gridY + 0.5);
        if (data.isRoguePig) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (data.className === 'tank') {
        mesh = createTankSprite(baseColor, data.tankGender, data.isBoarbarian);
        mesh.position.set(data.gridX + 0.5, 0.01, data.gridY + 0.5);
        if (data.isBoarbarian) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (data.className === 'wizard') {
        mesh = createWizardSprite(baseColor, data.wizardGender, data.isHedgeyWizard);
        mesh.position.set(data.gridX + 0.5, 0.01, data.gridY + 0.5);
        if (data.isHedgeyWizard) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (data.className === 'healer') {
        mesh = createHealerSprite(baseColor, data.healerGender);
        mesh.position.set(data.gridX + 0.5, 0.01, data.gridY + 0.5);
    }
    
    mesh.castShadow = true;
    scene.add(mesh);
    
    const ringGeometry = new THREE.RingGeometry(0.5, 0.6, 32);
    const ringMaterial = new THREE.MeshBasicMaterial({ 
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0
    });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(data.gridX + 0.5, 0.05, data.gridY + 0.5);
    scene.add(ring);
    
    const unit = {
        id: data.id,
        className: data.className,
        displayName: data.displayName,
        team: data.team,
        originalTeam: data.originalTeam,
        hp: data.hp,
        maxHP: data.maxHP,
        meleeDamage: data.meleeDamage,
        rangedDamage: data.rangedDamage,
        gridX: data.gridX,
        gridY: data.gridY,
        mesh,
        ring,
        hasActed: data.hasActed,
        hasMoved: data.hasMoved,
        hasAttacked: data.hasAttacked,
        killCount: data.killCount || 0,
        tankGender: data.tankGender,
        wizardGender: data.wizardGender,
        healerGender: data.healerGender,
        isHedgeyWizard: data.isHedgeyWizard || false,
        isRoguePig: data.isRoguePig || false,
        isBoarbarian: data.isBoarbarian || false,
        moveRange: data.moveRange || config.moveRange,
        meleeRange: data.meleeRange || config.meleeRange,
        rangedRange: data.rangedRange || config.rangedRange,
        attackRange: data.attackRange || config.attackRange,
        value: data.value || config.value
    };
    
    mesh.userData.unitId = unit.id;
    if (mesh.userData.baseSprite) {
        mesh.userData.baseSprite.userData.unitId = unit.id;
    }
    if (mesh.userData.tintSprite) {
        mesh.userData.tintSprite.userData.unitId = unit.id;
    }
    
    updateUnitAura(unit);
    
    gameState.units.push(unit);
    
    createUnitHealthBar(unit);
    
    return unit;
}

// Multiplayer polling interval handle
let mpPollingInterval = null;

async function bootstrapMultiplayerFromUrlIfPresent() {
    const urlParams = new URLSearchParams(window.location.search);
    const matchId = urlParams.get('match');
    const hash = window.location.hash;
    const tokenMatch = hash.match(/^#t=(.+)$/);
    const token = tokenMatch ? tokenMatch[1] : null;
    const isCreator = urlParams.get('creator') === '1';
    
    // If missing match/token, silently return (no alerts)
    if (!matchId || !token) {
        return false;
    }
    
    if (!sb) {
        mpErr('supabase client missing during bootstrap');
        return false;
    }
    
    // Log RPC context before calling flipside_open_match (only if debug visible)
    const el = document.getElementById('mp-debug');
    if (el) {
        if (debugOverlayVisible) {
            el.style.display = 'block';
        }
        let contextBlock = `\n--- RPC: flipside_open_match ---\n`;
        contextBlock += `match_id: ${matchId}\n`;
        contextBlock += `token present: ${!!token}\n`;
        contextBlock += `origin: ${window.location.origin}\n`;
        contextBlock += `buildGameOrigin: ${buildGameOrigin()}\n`;
        contextBlock += `time: ${new Date().toISOString()}\n`;
        contextBlock += `--------------------------------\n`;
        el.textContent = (el.textContent + contextBlock).slice(-12000);
    }
    mpDebug(`calling flipside_open_match`, { match_id: matchId, token_present: !!token });
    
    try {
        const { data, error } = await sb.rpc('flipside_open_match', { 
            match_id: matchId, 
            token: token 
        });
        
        if (error) {
            mpErr('flipside_open_match failed', error);
            return false;
        }
        
        const row = rpcRow(data);
        if (!row || !row.initial_state || !row.role) {
            mpErr('open_match invalid response', data);
            return false;
        }
        
        // Set multiplayer state from row (NOT data)
        gameState.isMultiplayer = true;
        gameState.playerRole = row.role; // 'blue' or 'red'
        gameState.matchId = matchId;
        gameState.matchToken = token;
        
        // Store the sequence number for polling
        gameState.matchSeq = row.seq !== undefined ? row.seq : 0;
        mpDebug(`stored matchSeq from open_match`, { seq: gameState.matchSeq });
        
        // Import the match snapshot from row - this initializes the board exactly like single player
        importMatchSnapshot(row.initial_state);
        
        // Sync currentTurn from snapshot
        if (row.initial_state && row.initial_state.currentTurn) {
            gameState.currentTurn = row.initial_state.currentTurn;
        }
        // Also use row.turn if available (server authoritative)
        if (row.turn) {
            gameState.currentTurn = row.turn;
        }
        
        // Initialize camera position to view the board properly (like in initGame)
        const stage1Pos = new THREE.Vector3(12, 16, 18);
        const stage1Target = new THREE.Vector3(
            gameState.boardWidth / 2, 
            0, 
            gameState.boardHeight / 2
        );
        animateCameraTo(stage1Pos, stage1Target, 450);
        
        // Capture default camera state after animation
        safeTimeout(() => {
            captureDefaultCameraState();
        }, 520);
        
        // Spawn visual effects like in initGame
        spawnLoadingEffects();
        VFXManager.spawnGameLoadEffect();
        spawnHedgeyWizardFadeIn();
        
        // Update turn indicator to show role
        updateMultiplayerTurnIndicator();
        
        // Start polling for opponent moves
        startMultiplayerPolling();
        
        // Show inventory box at game start (like in initGame)
        const inventoryBox = document.getElementById('inventory-box');
        if (inventoryBox) {
            inventoryBox.style.display = 'block';
            gameState.inventoryOpen = true;
        }
        
        // Add visible success logs
        logEvent(`[MP] opened match ${matchId} as ${row.role}`);
        logEvent(`MULTIPLAYER MATCH LOADED - YOU ARE ${gameState.playerRole.toUpperCase()}`);
        mpDebug(`bootstrap complete`, { role: row.role, seq: gameState.matchSeq, turn: gameState.currentTurn });
        
        // Creator invite modal - show AFTER board is initialized and visible
        if (isCreator && row.role === 'blue') {
            // Delay showing modal slightly to ensure board renders first
            safeTimeout(() => {
                const stored = sessionStorage.getItem(`invite:${matchId}`);
                if (stored) {
                    showInviteModal(stored);
                } else {
                    mpErr('invite link missing (sessionStorage)', { key: `invite:${matchId}` });
                    showInviteModal('invite link missing (redo create flow)');
                }
            }, 600);
        }
        
        return true;
    } catch (err) {
        mpErr('Error bootstrapping multiplayer: ' + err.message, err);
        return false;
    }
}

// Start polling loop for multiplayer sync
function startMultiplayerPolling() {
    // Clear any existing interval
    if (mpPollingInterval) {
        clearInterval(mpPollingInterval);
        mpPollingInterval = null;
    }
    
    if (!gameState.isMultiplayer) {
        mpDebug('startMultiplayerPolling called but not in multiplayer mode');
        return;
    }
    
    mpDebug('starting multiplayer polling loop');
    
    // Poll every 700-1000ms (randomized to reduce collision)
    const pollInterval = 700 + Math.floor(Math.random() * 300);
    
    mpPollingInterval = setInterval(async () => {
        if (!gameState.isMultiplayer) {
            clearInterval(mpPollingInterval);
            mpPollingInterval = null;
            return;
        }
        
        await pollMatchState();
    }, pollInterval);
}

// Stop polling
function stopMultiplayerPolling() {
    if (mpPollingInterval) {
        clearInterval(mpPollingInterval);
        mpPollingInterval = null;
        mpDebug('stopped multiplayer polling');
    }
}

// Poll for match state changes
async function pollMatchState() {
    if (!sb || !gameState.isMultiplayer || !gameState.matchId || !gameState.matchToken) {
        return;
    }
    
    // Don't poll during animations to prevent state conflicts
    if (gameState.isAnimating) {
        return;
    }
    
    try {
        const { data, error } = await sb.rpc('flipside_poll_match', {
            match_id: gameState.matchId,
            token: gameState.matchToken,
            since_seq: gameState.matchSeq
        });
        
        if (error) {
            mpDebug(`poll error`, { error: extractErrorFields(error) });
            return;
        }
        
        const row = rpcRow(data);
        
        // Log every poll result
        mpDebug(`poll result`, { 
            changed: row ? row.changed : 'no row', 
            seq: row ? row.seq : null,
            turn: row ? row.turn : null,
            since_seq: gameState.matchSeq
        });
        
        if (!row) {
            mpDebug('poll returned no row');
            return;
        }
        
        // If changed, apply the new state
        if (row.changed === true && row.state) {
            mpDebug(`applying new state from poll`, { newSeq: row.seq, newTurn: row.turn });
            
            const oldTurn = gameState.currentTurn;
            
            // Import the new snapshot with animation for enemy units
            await importMatchSnapshotWithAnimation(row.state);
            
            // Update seq and turn
            gameState.matchSeq = row.seq;
            if (row.turn) {
                gameState.currentTurn = row.turn;
            }
            
            // Play fanfare if turn changed (opponent ended their turn)
            if (oldTurn !== gameState.currentTurn) {
                playTurnEndFanfare();
            }
            
            // Update UI
            updateUI();
            updateMultiplayerTurnIndicator();
            
            mpDebug(`state applied successfully`, { seq: gameState.matchSeq, turn: gameState.currentTurn });
        }
        
    } catch (err) {
        mpDebug(`poll exception: ${err.message}`);
    }
}

// Import match snapshot with animation for enemy unit movements
async function importMatchSnapshotWithAnimation(snapshot) {
    // Track current positions of enemy units before import
    const enemyTeam = gameState.playerRole === 'blue' ? 'red' : 'blue';
    const playerTeam = gameState.playerRole;
    const oldPositions = new Map();
    
    // Track old state of player's units for post-animation effects
    const oldPlayerUnitStates = new Map();
    
    gameState.units.forEach(u => {
        if (u.team === enemyTeam) {
            oldPositions.set(u.id, { x: u.gridX, y: u.gridY, mesh: u.mesh, ring: u.ring });
        }
        // Track all units that were on player's team (to detect flips and damage)
        if (u.team === playerTeam) {
            oldPlayerUnitStates.set(u.id, { 
                team: u.team, 
                hp: u.hp, 
                maxHP: u.maxHP,
                displayName: u.displayName
            });
        }
    });
    
    // Find units that need to animate (position changed)
    const unitsToAnimate = [];
    if (snapshot.units) {
        snapshot.units.forEach(snapUnit => {
            if (snapUnit.team === enemyTeam) {
                const oldPos = oldPositions.get(snapUnit.id);
                if (oldPos && (oldPos.x !== snapUnit.gridX || oldPos.y !== snapUnit.gridY)) {
                    unitsToAnimate.push({
                        id: snapUnit.id,
                        fromX: oldPos.x,
                        fromY: oldPos.y,
                        toX: snapUnit.gridX,
                        toY: snapUnit.gridY,
                        className: snapUnit.className
                    });
                }
            }
        });
    }
    
    // Detect player unit changes (flips and damage) before import
    const playerUnitChanges = [];
    if (snapshot.units) {
        snapshot.units.forEach(snapUnit => {
            const oldState = oldPlayerUnitStates.get(snapUnit.id);
            if (oldState) {
                // Check if unit was flipped (was on player team, now on enemy team)
                if (snapUnit.team !== playerTeam) {
                    playerUnitChanges.push({
                        id: snapUnit.id,
                        type: 'flip',
                        oldTeam: playerTeam,
                        newTeam: snapUnit.team,
                        displayName: oldState.displayName
                    });
                }
                // Check if unit took damage (still on player team but HP lowered)
                else if (snapUnit.hp < oldState.hp) {
                    playerUnitChanges.push({
                        id: snapUnit.id,
                        type: 'damage',
                        oldHP: oldState.hp,
                        newHP: snapUnit.hp,
                        maxHP: snapUnit.maxHP,
                        displayName: oldState.displayName
                    });
                }
            }
        });
    }
    
    // Import the snapshot first (units will be at new positions)
    importMatchSnapshot(snapshot);
    
    // Now animate each enemy unit from old position to new position
    const animationPromises = unitsToAnimate.map(anim => {
        const unit = gameState.units.find(u => u.id === anim.id);
        if (!unit) return Promise.resolve();
        
        return animateEnemyUnitMovement(unit, anim.fromX, anim.fromY, anim.toX, anim.toY);
    });
    
    // Wait for all enemy movement animations to complete
    await Promise.all(animationPromises);
    
    // Now play animations for player's units that were affected
    await animatePlayerUnitChanges(playerUnitChanges);
}

// Animate player unit changes (flips and damage) after opponent's turn
async function animatePlayerUnitChanges(changes) {
    if (!changes || changes.length === 0) return;
    
    // Process each change with a small delay between them
    for (let i = 0; i < changes.length; i++) {
        const change = changes[i];
        const unit = gameState.units.find(u => u.id === change.id);
        
        if (!unit) continue;
        
        if (change.type === 'flip') {
            // Play flip animation and phrase
            VFXManager.spawnFlipFX(unit.mesh, change.oldTeam, change.newTeam);
            displayFlipPhrase(unit);
            
            // Flash the unit card
            flashUnitCard(unit.id, 'attack');
            
            logEvent(`${change.displayName} WAS FLIPPED TO ${change.newTeam.toUpperCase()}!`, 'flip');
            
            // Wait for flip animation to complete
            await new Promise(resolve => setTimeout(resolve, 500));
            
        } else if (change.type === 'damage') {
            // Play damage flash animation (like in attackUnit)
            await animatePlayerUnitDamage(unit, change.oldHP, change.newHP);
            
            // Flash the unit card orange
            flashUnitCard(unit.id, 'attack');
            
            const damageTaken = change.oldHP - change.newHP;
            logEvent(`${change.displayName} TOOK ${damageTaken} DAMAGE (HP NOW ${change.newHP}/${change.maxHP})`);
        }
        
        // Small delay between multiple changes
        if (i < changes.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }
}

// Animate damage flash for player's unit (similar to attack flash in attackUnit)
async function animatePlayerUnitDamage(unit, oldHP, newHP) {
    return new Promise((resolve) => {
        const flashed = new Map();
        
        // Flash the unit white/bright
        if (unit.mesh.userData.isRogueSprite || unit.mesh.userData.isTankSprite || 
            unit.mesh.userData.isWizardSprite || unit.mesh.userData.isHealerSprite) {
            if (unit.mesh.userData.baseSprite) {
                const mat = unit.mesh.userData.baseSprite.material;
                if (mat && mat.color) {
                    flashed.set(mat, mat.color.clone());
                    mat.color.setHex(0xffffff);
                }
            }
            if (unit.mesh.userData.tintSprite) {
                const mat = unit.mesh.userData.tintSprite.material;
                if (mat && mat.color) {
                    flashed.set(mat, mat.color.clone());
                    mat.color.setHex(0xffffff);
                }
            }
        }
        
        // Update health bar with shrink effect
        const targetBar = unitHealthBars.get(unit.id);
        if (targetBar) {
            VFXManager.spawnHPBarChunkShrink(targetBar, oldHP - newHP);
        }
        
        // Restore colors after flash
        setTimeout(() => {
            flashed.forEach((origColor, mat) => {
                if (mat && mat.color) mat.color.copy(origColor);
            });
            flashed.clear();
            resolve();
        }, 200);
    });
}

// Animate an enemy unit's movement from old position to new position
function animateEnemyUnitMovement(unit, fromX, fromY, toX, toY) {
    return new Promise((resolve) => {
        const duration = 400; // ms
        const startTime = Date.now();
        
        // Calculate if unit is on a wall (for rogues)
        const onWallStart = unit.className === 'rogue' && isWall(fromX, fromY);
        const onWallEnd = unit.className === 'rogue' && isWall(toX, toY);
        const startY = onWallStart ? WALL_HEIGHT : 0.0;
        const endY = onWallEnd ? WALL_HEIGHT : 0.0;
        
        const startPos = new THREE.Vector3(fromX + 0.5, startY + 0.01, fromY + 0.5);
        const endPos = new THREE.Vector3(toX + 0.5, endY + 0.01, toY + 0.5);
        const startRingPos = new THREE.Vector3(fromX + 0.5, 0.05, fromY + 0.5);
        const endRingPos = new THREE.Vector3(toX + 0.5, 0.05, toY + 0.5);
        
        // Set unit to start position
        unit.mesh.position.copy(startPos);
        unit.ring.position.copy(startRingPos);
        
        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = easeInOutQuad(progress);
            
            unit.mesh.position.lerpVectors(startPos, endPos, eased);
            unit.ring.position.lerpVectors(startRingPos, endRingPos, eased);
            
            // Update health bar position during animation
            const bar = unitHealthBars.get(unit.id);
            if (bar) {
                updateHealthBarPosition(unit, bar);
            }
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            } else {
                unit.mesh.position.copy(endPos);
                unit.ring.position.copy(endRingPos);
                resolve();
            }
        };
        
        animate();
    });
}

function updateMultiplayerTurnIndicator() {
    const turnIndicator = document.getElementById('turn-indicator');
    if (!turnIndicator || !gameState.isMultiplayer) return;
    
    const isYourTurn = gameState.currentTurn === gameState.playerRole;
    if (isYourTurn) {
        // It's your turn - show "YOU" in your team color
        turnIndicator.textContent = 'YOU';
        turnIndicator.style.color = gameState.playerRole === 'blue' ? '#1e3a8a' : '#7f1d1d';
    } else {
        // It's opponent's turn - show "THEM" in opponent's color
        const opponentColor = gameState.playerRole === 'blue' ? 'red' : 'blue';
        turnIndicator.textContent = 'THEM';
        turnIndicator.style.color = opponentColor === 'blue' ? '#1e3a8a' : '#7f1d1d';
    }
}

function isItchHost() {
    return window.location.hostname.endsWith('itch.io');
}

function setupAddFriendButton() {
    const btn = document.getElementById('add-friend-btn');
    if (!btn) return;
    
    // Hide the button in multiplayer mode
    if (gameState.isMultiplayer) {
        btn.style.display = 'none';
    }
    
    btn.addEventListener('click', async () => {
        // If on itch embed (itch.io or itch.zone), show dialog to redirect to flipside.ink
        if (isItchEmbed()) {
            mpDebug('on itch embed, showing multiplayer redirect dialog');
            showItchMultiplayerDialog();
            return;
        }
        
        // Block if game is in bad state
        if (gameState.gameOver) {
            mpErr('cannot create match: game over');
            return;
        }
        if (gameState.isAnimating) {
            mpErr('cannot create match: animating');
            return;
        }
        if (!sb) {
            mpErr('supabase client not initialized');
            return;
        }
        
        await createMultiplayerMatchAndRedirect();
    });
}

// Show dialog for itch.io users to redirect to flipside.ink for multiplayer
function showItchMultiplayerDialog() {
    // Create overlay
    const overlay = document.createElement('div');
    overlay.id = 'itch-mp-dialog-overlay';
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(26, 26, 26, 0.85);
        backdrop-filter: blur(8px);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 10000;
        animation: fadeIn 0.3s ease-out;
    `;
    
    // Create dialog card
    const card = document.createElement('div');
    card.style.cssText = `
        background: #f5ebe0;
        background-image: repeating-linear-gradient(0deg, transparent, transparent 1px, rgba(139, 115, 85, 0.05) 1px, rgba(139, 115, 85, 0.05) 2px);
        border: 3px solid #4a3520;
        border-radius: 12px;
        padding: 30px 40px;
        max-width: 400px;
        width: 90%;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
        text-align: center;
        animation: slideUp 0.4s ease-out;
    `;
    
    card.innerHTML = `
        <h2 style="font-family: 'Caveat', cursive; font-size: 36px; font-weight: 700; color: #4a3520; margin-bottom: 20px;">Hi Fren</h2>
        <img src="https://decentricity.github.io/hedgeywizard_color.png" alt="Hitomi, Hedgey Wizard" style="width: 120px; height: 120px; image-rendering: pixelated; margin-bottom: 20px;">
        <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin-bottom: 8px;">
            Flipside Multiplayer is only available on <a href="https://flipside.ink" target="_blank" style="color: #4a3520; font-weight: 600;">Flipside.ink</a>!
        </p>
        <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin-bottom: 24px;">
            Would you like to go there and try clicking "+👩🏼‍🤝‍👩🏻" again?
        </p>
        <div style="display: flex; gap: 12px; justify-content: center;">
            <button id="itch-mp-yes-btn" style="
                padding: 12px 28px;
                font-size: 16px;
                font-weight: 600;
                font-family: 'Georgia', serif;
                border: 2px solid #4a3520;
                border-radius: 8px;
                cursor: pointer;
                background: #4a3520;
                color: #f5ebe0;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
                transition: all 0.2s ease;
            ">Yes</button>
            <button id="itch-mp-no-btn" style="
                padding: 12px 28px;
                font-size: 16px;
                font-weight: 600;
                font-family: 'Georgia', serif;
                border: 2px solid #888;
                border-radius: 8px;
                cursor: pointer;
                background: #888;
                color: #f5ebe0;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
                transition: all 0.2s ease;
            ">No</button>
        </div>
    `;
    
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    
    // Yes button - redirect to flipside.ink
    document.getElementById('itch-mp-yes-btn').addEventListener('click', () => {
        window.location.href = 'https://flipside.ink';
    });
    
    // No button - close dialog
    document.getElementById('itch-mp-no-btn').addEventListener('click', () => {
        overlay.remove();
    });
    
    // Click outside to close
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            overlay.remove();
        }
    });
}

// Extracted match creation logic for reuse
async function createMultiplayerMatchAndRedirect() {
    // Remove Town from the board first (Town is single player only)
    removeTown();
    
    try {
        const snapshot = exportMatchSnapshot();
        
        // MULTIPLAYER: Clear both team inventories at the start of a new multiplayer session
        // This ensures both players start fresh with 0 coins and no books
        snapshot.teamInventory = { coinCount: 0, books: [] };
        snapshot.redTeamInventory = { coinCount: 0, books: [] };
        
        const snapshotStr = JSON.stringify(snapshot);
        
        // Log RPC context before calling flipside_create_match (only if debug visible)
        const el = document.getElementById('mp-debug');
        if (el) {
            if (debugOverlayVisible) {
                el.style.display = 'block';
            }
            let contextBlock = `\n--- RPC: flipside_create_match ---\n`;
            contextBlock += `rpc name: flipside_create_match\n`;
            contextBlock += `origin: ${window.location.origin}\n`;
            contextBlock += `buildGameOrigin: ${buildGameOrigin()}\n`;
            contextBlock += `--- snapshot summary ---\n`;
            contextBlock += `stage: ${snapshot.stage}, round: ${snapshot.round}, currentTurn: ${snapshot.currentTurn}\n`;
            contextBlock += `units: ${snapshot.units ? snapshot.units.length : 0}\n`;
            contextBlock += `walls: ${snapshot.walls ? snapshot.walls.length : 0}\n`;
            contextBlock += `books: ${snapshot.books ? snapshot.books.length : 0}\n`;
            contextBlock += `coins: ${snapshot.coins ? snapshot.coins.length : 0}\n`;
            contextBlock += `potions: ${snapshot.potions ? snapshot.potions.length : 0}\n`;
            contextBlock += `snapshot size (chars): ${snapshotStr.length}\n`;
            contextBlock += `time: ${new Date().toISOString()}\n`;
            contextBlock += `----------------------------------\n`;
            el.textContent = (el.textContent + contextBlock).slice(-12000);
        }
        mpDebug(`calling flipside_create_match`, { 
            snapshot_size: snapshotStr.length,
            units: snapshot.units ? snapshot.units.length : 0,
            stage: snapshot.stage,
            round: snapshot.round
        });
        
        const { data, error } = await sb.rpc('flipside_create_match', { 
            initial_state: snapshot, 
            ttl_minutes: 1440 
        });
        
        if (error) {
            mpErr('flipside_create_match failed', error);
            return;
        }
        
        // Parse row properly
        const row = rpcRow(data);
        if (!row) {
            mpErr('create_match returned no row', data);
            return;
        }
        if (!row.match_id || !row.blue_token || !row.red_token) {
            mpErr('create_match missing fields', row);
            return;
        }
        
        // Build URLs from row
        const base = buildGameOrigin();
        const p1Url = `${base}/?match=${row.match_id}&creator=1#t=${row.blue_token}`;
        const p2Url = `${base}/?match=${row.match_id}#t=${row.red_token}`;
        
        // Store invite link BEFORE redirect
        sessionStorage.setItem(`invite:${row.match_id}`, p2Url);
        
        // Log event so we can see it on phone, then redirect
        logEvent(`[MP] created match ${row.match_id}`);
        logEvent(`[MP] p2 link stored`);
        window.location.href = p1Url;
        
    } catch (err) {
        mpErr('Error creating match: ' + err.message, err);
    }
}

// Bootstrap multiplayer from ?mp=1 param (auto-create match on non-itch hosts)
async function bootstrapMultiplayerStartIfNeeded() {
    // Don't run on itch - itch is just a launcher
    if (isItchHost()) {
        return false;
    }
    
    const urlParams = new URLSearchParams(window.location.search);
    const hasMpParam = urlParams.get('mp') === '1';
    const hasMatchParam = urlParams.has('match');
    
    // Only trigger if mp=1 is present but no match param yet
    if (!hasMpParam || hasMatchParam) {
        return false;
    }
    
    mpDebug('mp=1 detected without match param, auto-creating match');
    
    // Wait for supabase to be ready
    if (!sb) {
        mpErr('supabase client not initialized for mp=1 bootstrap');
        return false;
    }
    
    // Create match and redirect
    await createMultiplayerMatchAndRedirect();
    return true;
}

function initThreeJS() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(inkColors.paper);

    const container = document.getElementById('scene-container');
    const width = container.clientWidth;
    const height = container.clientHeight;
    
    camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
    camera.position.set(12, 16, 18);
    camera.lookAt(5, 0, 5);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        console.warn('WebGL context lost!');
        
        gameState.isAnimating = true;
        
        showContextLostOverlay();
    }, false);
    
    renderer.domElement.addEventListener('webglcontextrestored', () => {
        console.log('WebGL context restored');
        
        initGame();
        
        hideContextLostOverlay();
    }, false);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xfff8e7, 0.6);
    directionalLight.position.set(-10, 15, 5);
    directionalLight.castShadow = true;
    
    directionalLight.shadow.mapSize.width = 1024;
    directionalLight.shadow.mapSize.height = 1024;
    
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 50;
    directionalLight.shadow.camera.left = -15;
    directionalLight.shadow.camera.right = 15;
    directionalLight.shadow.camera.top = 15;
    directionalLight.shadow.camera.bottom = -15;
    scene.add(directionalLight);

    paperTexture = createPaperTexture();

    const groundGeometry = new THREE.PlaneGeometry(gameState.boardWidth, gameState.boardHeight);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
        map: paperTexture,
        roughness: 1.0,
        metalness: 0.0
    });
    groundPlane = new THREE.Mesh(groundGeometry, groundMaterial);
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.set(gameState.boardWidth / 2, 0, gameState.boardHeight / 2);
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);

    // Create custom grid for rectangular board support
    const gridGroup = new THREE.Group();
    const gridMaterial = new THREE.LineBasicMaterial({ 
        color: 0x555555, 
        transparent: true, 
        opacity: 0.4 
    });
    
    // Vertical lines (along Z axis)
    for (let x = 0; x <= gameState.boardWidth; x++) {
        const points = [
            new THREE.Vector3(x, 0, 0),
            new THREE.Vector3(x, 0, gameState.boardHeight)
        ];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, gridMaterial);
        gridGroup.add(line);
    }
    
    // Horizontal lines (along X axis)
    for (let y = 0; y <= gameState.boardHeight; y++) {
        const points = [
            new THREE.Vector3(0, 0, y),
            new THREE.Vector3(gameState.boardWidth, 0, y)
        ];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, gridMaterial);
        gridGroup.add(line);
    }
    
    gridGroup.position.set(0, 0.01, 0);
    gridHelper = gridGroup;
    scene.add(gridHelper);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(gameState.boardWidth / 2, 0, gameState.boardHeight / 2);
    controls.enableRotate = true;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minPolarAngle = Math.PI / 6;
    controls.maxPolarAngle = Math.PI / 2.2;
    controls.enabled = true;

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('resize', onWindowResize);

    initSharedResources();

    captureDefaultCameraState();
    
    initJoystickControls();
    
    initZoomControls();

    animate();
}

function showContextLostOverlay() {
    let overlay = document.getElementById('context-lost-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'context-lost-overlay';
        overlay.className = 'instructions-overlay';
        overlay.innerHTML = `
            <div class="instructions-card">
                <h2>graphics hiccup</h2>
                <p>WebGL context lost. Don't worry!</p>
                <div class="tap-hint">tap to restart</div>
            </div>
        `;
        document.body.appendChild(overlay);
    }
    
    overlay.classList.remove('hidden');
    
    const handler = (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        initGame();
        
        overlay.classList.add('hidden');
    };
    
    overlay.addEventListener('pointerdown', handler, { once: true });
    overlay.addEventListener('touchstart', handler, { once: true, passive: false });
}

function hideContextLostOverlay() {
    const overlay = document.getElementById('context-lost-overlay');
    if (overlay) {
        overlay.classList.add('hidden');
    }
}

function initJoystickControls() {
    const joystickOuter = document.getElementById('joystick-outer');
    const joystickInner = document.getElementById('joystick-inner');
    const maxRadius = 27;
    
    const handleStart = (e) => {
        if (overlayActive) return;
        e.preventDefault();
        joystickState.active = true;
        const rect = joystickOuter.getBoundingClientRect();
        joystickState.startX = rect.left + rect.width / 2;
        joystickState.startY = rect.top + rect.height / 2;
    };
    
    const handleMove = (e) => {
        if (!joystickState.active) return;
        e.preventDefault();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const dx = clientX - joystickState.startX, dy = clientY - joystickState.startY;
        const dist = Math.min(Math.sqrt(dx * dx + dy * dy), maxRadius);
        const angle = Math.atan2(dy, dx);
        joystickState.deltaX = Math.cos(angle) * dist;
        joystickState.deltaY = Math.sin(angle) * dist;
        joystickInner.style.transform = `translate(calc(-50% + ${joystickState.deltaX}px), calc(-50% + ${joystickState.deltaY}px))`;
    };
    
    const handleEnd = (e) => {
        if (!joystickState.active) return;
        e.preventDefault();
        joystickState.active = false;
        joystickState.deltaX = joystickState.deltaY = 0;
        joystickInner.style.transform = 'translate(-50%, -50%)';
    };
    
    joystickOuter.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
    joystickOuter.addEventListener('touchstart', handleStart, { passive: false });
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);
}

function initZoomControls() {
    const zoomSlider = document.getElementById('zoom-slider');
    const baseDistance = 20;
    
    const updateZoom = (zoomLevel) => {
        if (overlayActive) return;
        const direction = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
        camera.position.copy(controls.target.clone().add(direction.multiplyScalar(baseDistance / zoomLevel)));
        camera.lookAt(controls.target);
    };
    
    zoomSlider.addEventListener('input', (e) => updateZoom(parseFloat(e.target.value)));
    
    const adjustZoom = (delta) => {
        const newZoom = Math.max(0.5, Math.min(2.0, parseFloat(zoomSlider.value) + delta));
        zoomSlider.value = newZoom;
        updateZoom(newZoom);
    };
    
    document.getElementById('zoom-in-btn').addEventListener('click', () => adjustZoom(0.1));
    document.getElementById('zoom-out-btn').addEventListener('click', () => adjustZoom(-0.1));
}

function captureDefaultCameraState() {
    defaultCameraState = {
        position: camera.position.clone(),
        target: controls.target.clone()
    };
}

function animateCameraTo(targetPos, targetTarget, duration = 350) {
    if (cameraAnimating) {
        cameraAnimating = false;
    }
    
    // Temporarily disable controls during animation to prevent conflicts
    controls.enabled = false;
    
    cameraAnimating = true;
    cameraAnimationStart = Date.now();
    cameraAnimationDuration = duration;
    cameraStartPos.copy(camera.position);
    cameraTargetPos.copy(targetPos);
    cameraStartTarget.copy(controls.target);
    cameraTargetTarget.copy(targetTarget);
}

function animateCameraToDefault() {
    if (!defaultCameraState) return;
    animateCameraTo(defaultCameraState.position, defaultCameraState.target, 350);
}

function fitCameraToAllUnits() {
    if (gameState.units.length === 0) return;
    
    const positions = gameState.units.map(u => new THREE.Vector3(u.gridX + 0.5, 0, u.gridY + 0.5));
    
    const box = new THREE.Box3().setFromPoints(positions);
    const center = new THREE.Vector3();
    box.getCenter(center);
    
    const size = new THREE.Vector3();
    box.getSize(size);
    
    const padding = 2.0;
    const maxDim = Math.max(size.x, size.z) + padding;
    
    const fov = camera.fov * (Math.PI / 180);
    const cameraDistance = maxDim / (2 * Math.tan(fov / 2));
    
    const currentDirection = new THREE.Vector3()
        .subVectors(camera.position, controls.target)
        .normalize();
    
    const newCameraPos = center.clone().add(
        currentDirection.multiplyScalar(Math.max(cameraDistance, 12))
    );
    
    animateCameraTo(newCameraPos, center, 400);
}

function updateBoardSize() {
    scene.remove(groundPlane);
    const groundGeometry = new THREE.PlaneGeometry(gameState.boardWidth, gameState.boardHeight);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
        map: paperTexture,
        roughness: 1.0,
        metalness: 0.0
    });
    groundPlane = new THREE.Mesh(groundGeometry, groundMaterial);
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.set(gameState.boardWidth / 2, 0, gameState.boardHeight / 2);
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);
    
    scene.remove(gridHelper);
    
    // For rectangular boards, we need to create a custom grid
    // GridHelper only supports square grids, so we create line segments manually
    const gridGroup = new THREE.Group();
    const gridMaterial = new THREE.LineBasicMaterial({ 
        color: 0x555555, 
        transparent: true, 
        opacity: 0.4 
    });
    
    // Vertical lines (along Z axis)
    for (let x = 0; x <= gameState.boardWidth; x++) {
        const points = [
            new THREE.Vector3(x, 0, 0),
            new THREE.Vector3(x, 0, gameState.boardHeight)
        ];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, gridMaterial);
        gridGroup.add(line);
    }
    
    // Horizontal lines (along X axis)
    for (let y = 0; y <= gameState.boardHeight; y++) {
        const points = [
            new THREE.Vector3(0, 0, y),
            new THREE.Vector3(gameState.boardWidth, 0, y)
        ];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, gridMaterial);
        gridGroup.add(line);
    }
    
    gridGroup.position.set(0, 0.01, 0);
    gridHelper = gridGroup;
    scene.add(gridHelper);
    
    controls.target.set(gameState.boardWidth / 2, 0, gameState.boardHeight / 2);
    camera.lookAt(gameState.boardWidth / 2, 0, gameState.boardHeight / 2);
}

let pointerDownPos = null;
let pointerStartedOnBoard = false;
let pointerDownTime = 0;
const DRAG_THRESHOLD = 10; // pixels moved to consider it a drag

// Track if pointer started on game view for inventory auto-hide
let pointerStartedOnGameView = false;

function onPointerDown(event) {
    if (overlayActive) return;
    
    if (gameState.gameOver || gameState.isAnimating) return;
    
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    pointerDownPos = { x: event.clientX, y: event.clientY };
    pointerDownTime = Date.now();
    
    // Track that pointer started on game view (for inventory auto-hide)
    pointerStartedOnGameView = true;
    
    raycaster.setFromCamera(mouse, camera);
    const boardIntersects = raycaster.intersectObject(groundPlane);
    
    // Check if pointer is over a unit the local player can control
    // In multiplayer, use playerRole; in single player, use 'blue'
    const localTeam = gameState.isMultiplayer ? gameState.playerRole : 'blue';
    const unitSprites = [];
    gameState.units.forEach(u => {
        if (u.team === localTeam) {
            if (u.mesh.userData.baseSprite) unitSprites.push(u.mesh.userData.baseSprite);
            if (u.mesh.userData.tintSprite) unitSprites.push(u.mesh.userData.tintSprite);
        }
    });
    const spriteIntersects = raycaster.intersectObjects(unitSprites);
    const isOverPlayerUnit = spriteIntersects.length > 0;
    
    if (boardIntersects.length > 0 || isOverPlayerUnit) {
        pointerStartedOnBoard = true;
    } else {
        pointerStartedOnBoard = false;
    }
    
    // Always enable controls for drag rotation
    controls.enabled = true;
}

function onPointerUp(event) {
    if (overlayActive) return;
    
    if (gameState.gameOver || gameState.isAnimating) return;
    
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    const moveDistance = pointerDownPos ? 
        Math.sqrt(Math.pow(event.clientX - pointerDownPos.x, 2) + Math.pow(event.clientY - pointerDownPos.y, 2)) : 0;
    
    // Only trigger game click if it was a tap (not a drag)
    const wasDrag = moveDistance >= DRAG_THRESHOLD;
    
    // Hide inventory if it's open and user clicked/dragged on game view
    if (pointerStartedOnGameView && gameState.inventoryOpen) {
        hideInventoryBox();
    }
    
    // Multiplayer-aware input gating:
    // - In multiplayer: allow clicks when it's your turn (currentTurn === playerRole)
    // - In singleplayer: allow clicks when it's blue's turn (player is always blue)
    // handleGameClick() has its own guard to block out-of-turn actions with proper logging
    const isLocalPlayerTurn = gameState.isMultiplayer 
        ? gameState.currentTurn === gameState.playerRole 
        : gameState.currentTurn === 'blue';
    
    if (!wasDrag && pointerStartedOnBoard && isLocalPlayerTurn) {
        handleGameClick();
    }
    
    // Keep controls enabled for continuous rotation capability
    controls.enabled = true;
    pointerDownPos = null;
    pointerStartedOnBoard = false;
    pointerStartedOnGameView = false;
}

function onPointerMove(event) {
    if (gameState.isAnimating) return;
    
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    raycaster.setFromCamera(mouse, camera);
    
    const wallIntersects = raycaster.intersectObjects(gameState.wallMeshes, true);
    if (wallIntersects.length > 0) {
        const wallData = wallIntersects[0].object.userData;
        if (wallData.type === 'wall' && wallData.gx !== undefined && wallData.gy !== undefined) {
            document.getElementById('coord-display').textContent = `Hover: (${wallData.gx}, ${wallData.gy}) [WALL]`;
            return;
        }
    }
    
    const intersects = raycaster.intersectObject(groundPlane);
    if (intersects.length > 0) {
        const point = intersects[0].point;
        const gridX = Math.floor(point.x);
        const gridY = Math.floor(point.z);
        if (inBounds(gridX, gridY)) {
            document.getElementById('coord-display').textContent = `Hover: (${gridX}, ${gridY})`;
        }
    }
}

function resolveClickedTile(intersection) {
    if (!intersection) return null;
    
    const obj = intersection.object;
    
    if (obj.userData.type === 'wall' && obj.userData.gx !== undefined && obj.userData.gy !== undefined) {
        return { x: obj.userData.gx, y: obj.userData.gy, isWall: true };
    }
    
    if (obj.userData.isUnitMesh) {
        return { isUnit: true, object: obj };
    }
    
    const point = intersection.point;
    const gridX = Math.floor(point.x);
    const gridY = Math.floor(point.z);
    if (inBounds(gridX, gridY)) {
        return { x: gridX, y: gridY, isWall: false };
    }
    
    return null;
}

function centerCameraOnUnit(unit) {
    if (!unit) return;
    
    const unitWorldPos = new THREE.Vector3(unit.gridX + 0.5, 0, unit.gridY + 0.5);
    
    const currentOffset = new THREE.Vector3().subVectors(camera.position, controls.target);
    
    const newTarget = unitWorldPos.clone();
    const newCameraPos = newTarget.clone().add(currentOffset);
    
    const boardCenterX = gameState.boardWidth / 2;
    const boardCenterY = gameState.boardHeight / 2;
    const maxOffset = Math.max(gameState.boardWidth, gameState.boardHeight) * 0.8;
    
    if (Math.abs(newCameraPos.x - boardCenterX) > maxOffset) {
        newCameraPos.x = boardCenterX + Math.sign(newCameraPos.x - boardCenterX) * maxOffset;
    }
    if (Math.abs(newCameraPos.z - boardCenterY) > maxOffset) {
        newCameraPos.z = boardCenterY + Math.sign(newCameraPos.z - boardCenterY) * maxOffset;
    }
    
    animateCameraTo(newCameraPos, newTarget, 300);
}

function handleGameClick() {
    // In multiplayer, early return if not your turn
    if (gameState.isMultiplayer && gameState.currentTurn !== gameState.playerRole) {
        mpDebug(`waiting for opponent turn`, { currentTurn: gameState.currentTurn, role: gameState.playerRole });
        logEvent(`Waiting for ${gameState.currentTurn.toUpperCase()} to finish their turn...`);
        return;
    }
    
    raycaster.setFromCamera(mouse, camera);
    
    const unitSprites = [];
    gameState.units.forEach(u => {
        if (u.mesh.userData.isRogueSprite || u.mesh.userData.isTankSprite || u.mesh.userData.isWizardSprite || u.mesh.userData.isHealerSprite) {
            if (u.mesh.userData.baseSprite) unitSprites.push(u.mesh.userData.baseSprite);
            if (u.mesh.userData.tintSprite) unitSprites.push(u.mesh.userData.tintSprite);
        }
    });
    
    const spriteIntersects = raycaster.intersectObjects(unitSprites);
    if (spriteIntersects.length > 0) {
        const clickedSprite = spriteIntersects[0].object;
        const unit = gameState.units.find(u => 
            u.mesh.userData.baseSprite === clickedSprite || 
            u.mesh.userData.tintSprite === clickedSprite
        );
        
        if (unit && gameState.selectedUnit && gameState.selectedUnit.className === 'healer' && gameState.healModeActive) {
            const dx = unit.gridX - gameState.selectedUnit.gridX;
            const dy = unit.gridY - gameState.selectedUnit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist <= gameState.selectedUnit.attackRange && 
                hasLineOfSight(gameState.selectedUnit.gridX, gameState.selectedUnit.gridY, unit.gridX, unit.gridY)) {
                if (gameState.selectedUnit.team === unit.team && !gameState.selectedUnit.hasAttacked) {
                    healUnit(gameState.selectedUnit, unit);
                    return;
                }
            } else {
                gameState.healModeActive = false;
                if (unit.team === gameState.currentTurn && !unit.hasActed) {
                    selectUnit(unit);
                }
                return;
            }
        }
        
        // FRIENDLY FIRE PREVENTION: If selected unit is NOT a Healer and clicked unit is friendly, just switch selection
        // In multiplayer, "friendly" = playerRole; in single player, "friendly" = 'blue'
        const friendlyTeam = gameState.isMultiplayer ? gameState.playerRole : 'blue';
        if (unit && gameState.selectedUnit && 
            gameState.selectedUnit.className !== 'healer' && 
            unit.team === friendlyTeam && 
            gameState.selectedUnit.team === friendlyTeam) {
            // Only switch selection if the clicked unit can be selected
            if (unit.team === gameState.currentTurn && !unit.hasActed) {
                selectUnit(unit);
            }
            return;
        }
        
        if (unit && unit.team === gameState.currentTurn && !unit.hasActed) {
            selectUnit(unit);
            return;
        } else if (unit && gameState.selectedUnit && !gameState.selectedUnit.hasAttacked) {
            // In multiplayer, check that target is an enemy (not friendly team)
            const enemyTeam = gameState.isMultiplayer ? (gameState.playerRole === 'blue' ? 'red' : 'blue') : 'red';
            if (unit.team === enemyTeam) {
                attackUnit(gameState.selectedUnit, unit);
            }
            return;
        }
    }
    
    const wallIntersects = raycaster.intersectObjects(gameState.wallMeshes, true);
    const boardIntersects = raycaster.intersectObject(groundPlane);
    
    let clickedTile = null;
    
    if (wallIntersects.length > 0) {
        const resolved = resolveClickedTile(wallIntersects[0]);
        if (resolved && resolved.isWall) {
            clickedTile = resolved;
        }
    }
    
    if (!clickedTile && boardIntersects.length > 0) {
        const resolved = resolveClickedTile(boardIntersects[0]);
        if (resolved && !resolved.isWall && !resolved.isUnit) {
            clickedTile = resolved;
        }
    }
    
    if (!clickedTile) return;
    if (!gameState.selectedUnit) return;
    
    const unit = gameState.selectedUnit;
    const clickedX = clickedTile.x;
    const clickedY = clickedTile.y;
    const isWallTile = clickedTile.isWall;
    
    const now = Date.now();
    const isDoubleClick = 
        gameState.lastClickedTile &&
        gameState.lastClickedTile.x === clickedX &&
        gameState.lastClickedTile.y === clickedY &&
        (now - gameState.lastClickTime) < 300;
    
    gameState.lastClickedTile = {x: clickedX, y: clickedY};
    gameState.lastClickTime = now;
    
    if (gameState.pendingMove) {
        const shouldCancel = 
            gameState.pendingMove.x !== clickedX ||
            gameState.pendingMove.y !== clickedY ||
            gameState.pendingMove.unitId !== unit.id ||
            unit.hasMoved ||
            unit.hasActed;
        
        if (shouldCancel) {
            clearTimeout(gameState.pendingMoveTimer);
            gameState.pendingMoveTimer = null;
            gameState.pendingMove = null;
        }
    }
    
    if (isWallTile) {
        if (unit.className === 'tank' && !unit.hasAttacked) {
            const dx = clickedX - unit.gridX;
            const dy = clickedY - unit.gridY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist <= 1.5) {
                breakWall(clickedX, clickedY, unit).then(() => {
                    unit.hasAttacked = true;
                    recomputeActed(unit);
                    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} BREAKS WALL AT (${clickedX}, ${clickedY})`);
                    
                    if (unit.hasActed) {
                        selectUnit(null);
                    } else {
                        refreshSelectedOverlays();
                    }
                    updateUI();
                });
                return;
            }
        }
        
        if (unit.className === 'rogue' && !unit.hasMoved) {
            const {reachable} = dijkstraReachable(unit);
            const canReach = reachable.some(t => t.x === clickedX && t.y === clickedY);
            
            if (canReach) {
                const {prev} = dijkstraReachable(unit);
                const path = reconstructPath(prev, unit.gridX, unit.gridY, clickedX, clickedY);
                moveUnitToWall(unit, clickedX, clickedY, path);
                return;
            }
        }
        
        return;
    }
    
    if (!isOccupied(clickedX, clickedY)) {
        if (unit.className === 'wizard' && !unit.hasMoved && !unit.hasAttacked) {
            const {reachable, prev} = dijkstraReachable(unit);
            const canReach = reachable.some(t => t.x === clickedX && t.y === clickedY);
            
            if (canReach) {
                if (isDoubleClick && !isAnyItemTile(clickedX, clickedY)) {
                    if (gameState.pendingMoveTimer) {
                        clearTimeout(gameState.pendingMoveTimer);
                        gameState.pendingMoveTimer = null;
                        gameState.pendingMove = null;
                    }
                    
                    spawnWall(clickedX, clickedY, unit).then(() => {
                        unit.hasAttacked = true;
                        recomputeActed(unit);
                        logEvent(`${unit.team.toUpperCase()} ${unit.displayName} SUMMONS WALL AT (${clickedX}, ${clickedY})`);
                        
                        if (unit.hasActed) {
                            selectUnit(null);
                        } else {
                            refreshSelectedOverlays();
                        }
                        updateUI();
                    });
                    return;
                } else {
                    gameState.pendingMove = { unitId: unit.id, x: clickedX, y: clickedY };
                    gameState.pendingMoveTimer = setTimeout(() => {
                        if (gameState.isAnimating) {
                            gameState.pendingMoveTimer = null;
                            gameState.pendingMove = null;
                            return;
                        }
                        
                        const currentUnit = gameState.units.find(u => u.id === unit.id);
                        if (!currentUnit || currentUnit.hasMoved || currentUnit.hasActed) {
                            gameState.pendingMoveTimer = null;
                            gameState.pendingMove = null;
                            return;
                        }
                        
                        if (isOccupied(clickedX, clickedY)) {
                            gameState.pendingMoveTimer = null;
                            gameState.pendingMove = null;
                            return;
                        }
                        
                        const {prev} = dijkstraReachable(currentUnit);
                        const path = reconstructPath(prev, currentUnit.gridX, currentUnit.gridY, clickedX, clickedY);
                        moveUnit(currentUnit, clickedX, clickedY, path);
                        
                        gameState.pendingMoveTimer = null;
                        gameState.pendingMove = null;
                    }, 260);
                    return;
                }
            }
        }
        
        if (!unit.hasMoved) {
            const {reachable, prev} = dijkstraReachable(unit);
            const canReach = reachable.some(t => t.x === clickedX && t.y === clickedY);
            
            if (canReach) {
                const path = reconstructPath(prev, unit.gridX, unit.gridY, clickedX, clickedY);
                moveUnit(unit, clickedX, clickedY, path);
                return;
            }
        }
        
        if (unit.className === 'wizard' && !unit.hasAttacked) {
            const canSpawn = (unit.hasMoved || isDoubleClick);
            
            if (canSpawn && !isAnyItemTile(clickedX, clickedY)) {
                spawnWall(clickedX, clickedY, unit).then(() => {
                    unit.hasAttacked = true;
                    recomputeActed(unit);
                    logEvent(`${unit.team.toUpperCase()} ${unit.displayName} SUMMONS WALL AT (${clickedX}, ${clickedY})`);
                    
                    if (unit.hasActed) {
                        selectUnit(null);
                    } else {
                        refreshSelectedOverlays();
                    }
                    updateUI();
                });
                return;
            }
        }
    }
}

function createUnit(className, team, gridX, gridY) {
    const config = unitClasses[className];
    const originalTeam = team;
    const baseColor = originalTeam === 'blue' ? inkColors.blue : inkColors.red;
    
    let mesh;
    let displayName;
    let tankGender = null;
    let wizardGender = null;
    let healerGender = null;
    let isHedgeyWizard = false;
    let isRoguePig = false;
    let isBoarbarian = false;
    
    if (className === 'wizard') {
        const wizardNameData = getNextWizardName();
        wizardGender = wizardNameData.gender;
        
        // Check if this is the first wizard ever created in this run
        if (firstWizardId === null) {
            isHedgeyWizard = true;
            // In Story Mode, first wizard unit/class name stays "Hedgey Wizard"
            if (selectedGameMode === 'story') {
                displayName = 'Hedgey Wizard';
            } else {
                displayName = wizardNameData.name;
            }
        } else {
            // In Story Mode, check if we should use the permanent special name
            // (for units created after the first special unit, e.g., when enemies spawn)
            displayName = wizardNameData.name;
        }
    } else if (className === 'tank') {
        const tankNameData = getNextTankName();
        tankGender = tankNameData.gender;
        // Check if this is the first tank ever created in this run
        if (firstTankId === null) {
            isBoarbarian = true;
            // In Story Mode, first tank is permanently named "Boarbarian"
            if (selectedGameMode === 'story') {
                displayName = 'Boarbarian';
            } else {
                displayName = tankNameData.name;
            }
        } else {
            displayName = tankNameData.name;
        }
    } else if (className === 'rogue') {
        // Check if this is the first rogue ever created in this run
        if (firstRogueId === null) {
            isRoguePig = true;
            // In Story Mode, first rogue is permanently named "Grön"
            if (selectedGameMode === 'story') {
                displayName = 'Grön';
            } else {
                displayName = getRandomRogueName();
            }
        } else {
            displayName = getRandomRogueName();
        }
    } else if (className === 'healer') {
        const healerNameData = getNextHealerName();
        displayName = healerNameData.name;
        healerGender = healerNameData.gender;
    } else {
        displayName = className.toUpperCase();
    }
    
    if (className === 'rogue') {
        mesh = createRogueSprite(baseColor, isRoguePig);
        const onWall = isWall(gridX, gridY);
        const tileTopY = onWall ? WALL_HEIGHT : 0.0;
        mesh.position.set(gridX + 0.5, tileTopY + 0.01, gridY + 0.5);
        if (isRoguePig) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (className === 'tank') {
        mesh = createTankSprite(baseColor, tankGender, isBoarbarian);
        mesh.position.set(gridX + 0.5, 0.01, gridY + 0.5);
        if (isBoarbarian) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (className === 'wizard') {
        mesh = createWizardSprite(baseColor, wizardGender, isHedgeyWizard);
        mesh.position.set(gridX + 0.5, 0.01, gridY + 0.5);
        if (isHedgeyWizard) {
            mesh.scale.set(1.1, 1.1, 1.1);
        }
    } else if (className === 'healer') {
        mesh = createHealerSprite(baseColor, healerGender);
        mesh.position.set(gridX + 0.5, 0.01, gridY + 0.5);
    }
    
    mesh.castShadow = true;
    scene.add(mesh);

    const ringGeometry = new THREE.RingGeometry(0.5, 0.6, 32);
    const ringMaterial = new THREE.MeshBasicMaterial({ 
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0
    });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(gridX + 0.5, 0.05, gridY + 0.5);
    scene.add(ring);
    
    // Start with base stats
    let finalMaxHP = config.maxHP;
    let finalMeleeDamage = config.meleeDamage;
    let finalRangedDamage = config.rangedDamage;

    const unit = {
        id: `${team}-${className}-${Date.now()}-${Math.random()}`,
        className,
        displayName,
        team,
        originalTeam,
        hp: finalMaxHP,
        maxHP: finalMaxHP,
        meleeDamage: finalMeleeDamage,
        rangedDamage: finalRangedDamage,
        gridX,
        gridY,
        mesh,
        ring,
        hasActed: false,
        hasMoved: false,
        hasAttacked: false,
        killCount: 0,
        tankGender,
        wizardGender,
        healerGender,
        isHedgeyWizard,
        isRoguePig,
        isBoarbarian,
        moveRange: config.moveRange,
        meleeRange: config.meleeRange,
        rangedRange: config.rangedRange,
        attackRange: config.attackRange,
        value: config.value
    };

    mesh.userData.unitId = unit.id;
    if (mesh.userData.baseSprite) {
        mesh.userData.baseSprite.userData.unitId = unit.id;
    }
    if (mesh.userData.tintSprite) {
        mesh.userData.tintSprite.userData.unitId = unit.id;
    }

    updateUnitAura(unit);

    gameState.units.push(unit);
    
    // Mark first wizard
    if (className === 'wizard' && firstWizardId === null) {
        firstWizardId = unit.id;
    }
    
    // Mark first rogue
    if (className === 'rogue' && firstRogueId === null) {
        firstRogueId = unit.id;
    }
    
    // Mark first tank
    if (className === 'tank' && firstTankId === null) {
        firstTankId = unit.id;
    }
    
    // Apply class upgrades for either team
    applyClassUpgrades(unit);
    
    createUnitHealthBar(unit);
    return unit;
}

function updateUnitAura(unit, pulse = false) {
    const currentTeamColor = unit.team === 'blue' ? inkColors.blue : inkColors.red;
    
    if (unit.mesh.userData.tintSprite) {
        unit.mesh.userData.tintSprite.material.color.setHex(currentTeamColor);
    }
    
    if (pulse) {
        const startIntensity = 0.4;
        const peakIntensity = 0.8;
        const duration = 400;
        const startTime = Date.now();
        
        const animatePulse = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            let intensity;
            if (progress < 0.5) {
                const t = progress * 2;
                intensity = startIntensity + (peakIntensity - startIntensity) * t;
            } else {
                const t = (progress - 0.5) * 2;
                intensity = peakIntensity - (peakIntensity - startIntensity) * t;
            }
            
            if (unit.mesh.userData.tintSprite) {
                unit.mesh.userData.tintSprite.material.opacity = 0.35 + intensity * 0.2;
            }
            
            if (progress < 1) {
                requestAnimationFrame(animatePulse);
            } else {
                if (unit.mesh.userData.tintSprite) {
                    unit.mesh.userData.tintSprite.material.opacity = 0.35;
                }
            }
        };
        
        animatePulse();
        
        const bloomGeometry = new THREE.CircleGeometry(0.6, 32);
        const bloomMaterial = new THREE.MeshBasicMaterial({
            color: currentTeamColor,
            transparent: true,
            opacity: 0.6,
            side: THREE.DoubleSide
        });
        const bloom = new THREE.Mesh(bloomGeometry, bloomMaterial);
        bloom.rotation.x = -Math.PI / 2;
        bloom.position.set(unit.gridX + 0.5, 0.02, unit.gridY + 0.5);
        scene.add(bloom);
        
        const bloomStart = Date.now();
        const bloomDuration = 500;
        
        const animateBloom = () => {
            const elapsed = Date.now() - bloomStart;
            const progress = Math.min(elapsed / bloomDuration, 1);
            
            bloom.material.opacity = 0.6 * (1 - progress);
            bloom.scale.set(1 + progress * 0.5, 1 + progress * 0.5, 1);
            
            if (progress < 1) {
                requestAnimationFrame(animateBloom);
            } else {
                disposeObject3D(bloom);
            }
        };
        
        animateBloom();
    }
}

function updateUnitStatusRing(unit) {
    if (!unit.ring) return;
    
    const isSelected = gameState.selectedUnit && gameState.selectedUnit.id === unit.id;
    
    if (isSelected) {
        unit.ring.material.color.setHex(0xd4a574);
        unit.ring.material.opacity = 0.8;
    } else if (unit.team === gameState.currentTurn) {
        if (unit.hasActed) {
            unit.ring.material.color.setHex(0x888888);
            unit.ring.material.opacity = 0.6;
        } else {
            unit.ring.material.color.setHex(0x22c55e);
            unit.ring.material.opacity = 0.7;
        }
    } else {
        unit.ring.material.opacity = 0;
    }
}

function createUnitHealthBar(unit) {
    const barId = `hp-bar-${unit.id}`;
    let bar = document.getElementById(barId);
    if (!bar) {
        bar = document.createElement('div');
        bar.id = barId;
        bar.className = 'unit-health-bar';
        bar.innerHTML = '<div class="hp-bar-background"><div class="hp-bar-missing"></div></div><div class="hp-bar-text"></div><div class="hp-bar-team-dot"></div>';
        document.getElementById('unit-health-bars').appendChild(bar);
    }
    unitHealthBars.set(unit.id, bar);
    updateUnitHealthBar(unit);
}

function updateUnitHealthBar(unit) {
    const bar = unitHealthBars.get(unit.id);
    if (!bar) return;
    bar.querySelector('.hp-bar-background').className = `hp-bar-background team-${unit.team}`;
    bar.querySelector('.hp-bar-team-dot').style.backgroundColor = unit.team === 'blue' ? '#1e3a8a' : '#7f1d1d';
    bar.querySelector('.hp-bar-missing').style.width = `${((1 - unit.hp / unit.maxHP) * 100).toFixed(1)}%`;
    bar.querySelector('.hp-bar-text').textContent = `${unit.displayName} ${unit.hp}/${unit.maxHP}`;
    updateHealthBarPosition(unit, bar);
}

function updateHealthBarPosition(unit, bar) {
    if (!bar) return;

    const container = document.getElementById('scene-container');
    const rect = container.getBoundingClientRect();

    const worldPos = new THREE.Vector3();
    unit.mesh.getWorldPosition(worldPos);

    worldPos.y += 1.8;

    const screenPos = worldPos.clone().project(camera);

    const x = (screenPos.x * 0.5 + 0.5) * rect.width;
    const y = (screenPos.y * -0.5 + 0.5) * rect.height;

    bar.style.left = (rect.left + x) + 'px';
    bar.style.top  = (rect.top  + y - 8) + 'px';
    
    const isSelected = gameState.selectedUnit && gameState.selectedUnit.id === unit.id;
    
    if (!gameState.showHealthBars) {
        if (isSelected) {
            bar.style.display = 'block';
        } else {
            bar.style.display = 'none';
        }
        return;
    }
    
    const cameraDistance = camera.position.distanceTo(worldPos);
    const zoomThreshold = 25;
    
    if (cameraDistance > zoomThreshold) {
        const isInAttackRange = gameState.selectedUnit && isUnitInAttackRange(gameState.selectedUnit, unit);
        const isLowHP = unit.hp < unit.maxHP * 0.5;
        
        if (isSelected || isInAttackRange || isLowHP) {
            bar.style.display = 'block';
        } else {
            bar.style.display = 'none';
        }
    } else {
        bar.style.display = 'block';
    }
}

function isUnitInAttackRange(attacker, target) {
    if (!attacker || !target) return false;
    
    const dx = target.gridX - attacker.gridX;
    const dy = target.gridY - attacker.gridY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    return dist <= attacker.attackRange;
}

function updateAllHealthBarPositions() {
    gameState.units.forEach(unit => { const bar = unitHealthBars.get(unit.id); if (bar) updateHealthBarPosition(unit, bar); });
}

function clearAllHealthBars() {
    unitHealthBars.forEach(bar => { if (bar?.parentNode) bar.parentNode.removeChild(bar); });
    unitHealthBars.clear();
}

function recomputeActed(unit) {
    unit.hasActed = !!(unit.hasMoved && unit.hasAttacked);
    updateUnitStatusRing(unit);
}

function animateMeleeRam(attackerUnit, targetUnit) {
    return new Promise((resolve) => {
        gameState.isAnimating = true;
        updateUI();
        
        const attackerOriginalPos = attackerUnit.mesh.position.clone();
        const targetPos = targetUnit.mesh.position.clone();
        
        const direction = new THREE.Vector3()
            .subVectors(targetPos, attackerOriginalPos)
            .normalize();
        
        const ramDistance = 0.45;
        const ramPos = attackerOriginalPos.clone().add(direction.multiplyScalar(ramDistance));
        
        const duration = 250;
        const startTime = Date.now();
        
        const animateRam = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            if (progress < 0.5) {
                const t = progress * 2;
                attackerUnit.mesh.position.lerpVectors(attackerOriginalPos, ramPos, t);
            } else {
                const t = (progress - 0.5) * 2;
                attackerUnit.mesh.position.lerpVectors(ramPos, attackerOriginalPos, t);
            }
            
            if (progress < 1) {
                requestAnimationFrame(animateRam);
            } else {
                attackerUnit.mesh.position.copy(attackerOriginalPos);
                gameState.isAnimating = false;
                updateUI();
                resolve();
            }
        };
        
        animateRam();
        
        setTimeout(() => {
            const splashGeometry = new THREE.CircleGeometry(0.4, 16);
            const splashColor = attackerUnit.team === 'blue' ? inkColors.blue : inkColors.red;
            const splashMaterial = new THREE.MeshBasicMaterial({
                color: splashColor,
                transparent: true,
                opacity: 0.7,
                side: THREE.DoubleSide
            });
            const splash = new THREE.Mesh(splashGeometry, splashMaterial);
            splash.rotation.x = -Math.PI / 2;
            splash.position.set(targetPos.x, 0.02, targetPos.z);
            scene.add(splash);
            
            // Tank hit sparks
            if (attackerUnit.className === 'tank') {
                VFXManager.spawnTankHitSparks(targetPos);
            }
            
            const splashStart = Date.now();
            const splashDuration = 300;
            
            const animateSplash = () => {
                const elapsed = Date.now() - splashStart;
                const progress = Math.min(elapsed / splashDuration, 1);
                
                splash.material.opacity = 0.7 * (1 - progress);
                splash.scale.set(1 + progress * 0.3, 1 + progress * 0.3, 1);
                
                if (progress < 1) {
                    requestAnimationFrame(animateSplash);
                } else {
                    disposeObject3D(splash);
                }
            };
            
            animateSplash();
            
            const originalScale = targetUnit.mesh.scale.clone();
            const pulseScale = originalScale.clone().multiplyScalar(1.15);
            const pulseDuration = 150;
            const pulseStart = Date.now();
            
            const animatePulse = () => {
                const elapsed = Date.now() - pulseStart;
                const progress = Math.min(elapsed / pulseDuration, 1);
                const t = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
                
                targetUnit.mesh.scale.lerpVectors(originalScale, pulseScale, t);
                
                if (progress < 1) {
                    requestAnimationFrame(animatePulse);
                } else {
                    targetUnit.mesh.scale.copy(originalScale);
                }
            };
            
            animatePulse();
        }, duration * 0.4);
    });
}

function animateRangedShot(attackerUnit, targetUnit) {
    return new Promise((resolve) => {
        gameState.isAnimating = true;
        updateUI();
        
        const attackerPos = attackerUnit.mesh.position.clone();
        attackerPos.y += 0.5;
        
        const targetPos = targetUnit.mesh.position.clone();
        targetPos.y += 0.5;
        
        if (attackerUnit.className === 'wizard') {
            VFXManager.spawnWizardBolt(attackerPos, targetPos);
        } else if (attackerUnit.className === 'rogue') {
            VFXManager.spawnArrow(attackerPos, targetPos);
        }
        
        setTimeout(() => {
            const originalScale = targetUnit.mesh.scale.clone();
            const pulseScale = originalScale.clone().multiplyScalar(1.15);
            const pulseDuration = 150;
            const pulseStart = Date.now();
            
            const animatePulse = () => {
                const elapsed = Date.now() - pulseStart;
                const progress = Math.min(elapsed / pulseDuration, 1);
                const t = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
                
                targetUnit.mesh.scale.lerpVectors(originalScale, pulseScale, t);
                
                if (progress < 1) {
                    requestAnimationFrame(animatePulse);
                } else {
                    targetUnit.mesh.scale.copy(originalScale);
                    gameState.isAnimating = false;
                    updateUI();
                    resolve();
                }
            };
            
            animatePulse();
        }, 450);
    });
}

// Spawn enemies for story mode based on current stage
function spawnStoryModeEnemies(xStart, xEnd, yStart, yEnd) {
    // For stages 4+, prefer spawning in the new expanded area but fall back to entire board
    let validTiles = [];
    
    // First try to find tiles in the specified spawn area
    for (let x = xStart; x <= xEnd; x++) {
        for (let y = yStart; y <= yEnd; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y)) {
                validTiles.push({x, y});
            }
        }
    }
    
    // If not enough valid tiles in spawn area, expand search to right side of board (enemy territory)
    if (validTiles.length < 4 && gameState.stage >= 4) {
        const midX = Math.floor(gameState.boardWidth / 2);
        for (let x = midX; x < gameState.boardWidth; x++) {
            for (let y = 0; y < gameState.boardHeight; y++) {
                if (!isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y)) {
                    // Avoid duplicates
                    if (!validTiles.some(t => t.x === x && t.y === y)) {
                        validTiles.push({x, y});
                    }
                }
            }
        }
    }
    
    // Shuffle valid tiles
    for (let i = validTiles.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [validTiles[i], validTiles[j]] = [validTiles[j], validTiles[i]];
    }
    
    let unitsToSpawn = [];
    
    if (gameState.stage === 2) {
        // Stage 2: Only 1 tank
        unitsToSpawn = ['tank'];
    } else if (gameState.stage === 3) {
        // Stage 3: 4 units - wizard, tank, rogue, healer
        unitsToSpawn = ['wizard', 'tank', 'rogue', 'healer'];
    } else {
        // Stage 4+: Scale with blue team count like arcade mode
        const blueCount = gameState.units.filter(u => u.team === 'blue').length;
        const classes = ['tank', 'tank', 'wizard', 'wizard', 'rogue', 'rogue', 'healer'];
        for (let i = 0; i < blueCount; i++) {
            unitsToSpawn.push(classes[i % classes.length]);
        }
    }
    
    let spawnedCount = 0;
    for (let i = 0; i < unitsToSpawn.length && i < validTiles.length; i++) {
        const className = unitsToSpawn[i];
        const tile = validTiles[i];
        createUnit(className, 'red', tile.x, tile.y);
        spawnedCount++;
    }
    
    logEvent(`SPAWNED ${spawnedCount} RED UNITS FOR STAGE ${gameState.stage}`);
}

function spawnStartingTeam(team, count, xStart, xEnd, yStart, yEnd) {
    const classes = ['tank', 'tank', 'wizard', 'wizard', 'rogue', 'rogue', 'healer'];
    const validTiles = [];
    
    for (let x = xStart; x <= xEnd; x++) {
        for (let y = yStart; y <= yEnd; y++) {
            if (!isWall(x, y) && !isOccupied(x, y) && !isAnyItemTile(x, y)) {
                validTiles.push({x, y});
            }
        }
    }
    
    for (let i = validTiles.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [validTiles[i], validTiles[j]] = [validTiles[j], validTiles[i]];
    }
    
    for (let i = 0; i < count && i < validTiles.length; i++) {
        const className = classes[i % classes.length];
        const tile = validTiles[i];
        createUnit(className, team, tile.x, tile.y);
    }
}