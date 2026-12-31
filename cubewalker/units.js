// Units Module - Unit state, creation, and class definitions
// Extracted from app.js to centralize unit-related code

(function() {
    'use strict';

    // ============ UNIT CLASS DEFINITIONS ============
    // Classes define abilities, not team affiliation
    const UnitClasses = {
        WIZARD: {
            name: 'wizard',
            canWalkOnCubes: false,
            canPushCubes: false,
            canShootProjectiles: true,
            canMeleeAttack: false,
            canCreateCubes: true,
            blueColor: 0x3399ff,
            redColor: 0xcc3333,
            blueGlowColor: 0xaaddff,
            redGlowColor: 0xffaaaa
        },
        ROGUE: {
            name: 'rogue',
            canWalkOnCubes: true,
            canPushCubes: false,
            canShootProjectiles: true,
            canMeleeAttack: false,
            canCreateCubes: false,
            blueColor: 0x3399ff,
            redColor: 0xcc3333,
            blueGlowColor: 0xaaddff,
            redGlowColor: 0xffaaaa
        },
        TANK: {
            name: 'tank',
            canWalkOnCubes: false,
            canPushCubes: true,
            canShootProjectiles: false,
            canMeleeAttack: true,
            canCreateCubes: false,
            blueColor: 0x3399ff,
            redColor: 0xcc3333,
            blueGlowColor: 0xaaddff,
            redGlowColor: 0xffaaaa
        },
        HEALER: {
            name: 'healer',
            canWalkOnCubes: false,
            canPushCubes: false,
            canShootProjectiles: false,  // Uses special heal projectile instead
            canMeleeAttack: false,
            canCreateCubes: false,
            canHealAllies: true,  // Special ability: heals friendly units
            blueColor: 0x44cc88,
            redColor: 0xcc4488,
            blueGlowColor: 0x88ffcc,
            redGlowColor: 0xff88cc
        }
    };

    // ============ UNIT MESH TYPES (visual appearance only) ============
    const UnitMeshTypes = {
        HEDGEY_WIZARD: 'hedgey_wizard',    // Wizard class
        MOUSE_WIZARD: 'mouse_wizard',       // Wizard class
        ROGUE_PIG: 'rogue_pig',            // Rogue class
        RIZARD_ROGUE: 'rizard_rogue',      // Rogue class
        BOARBARIAN: 'boarbarian',          // Tank class
        APE_TANK: 'ape_tank',              // Tank class
        MEDICAT: 'medicat'                 // Healer class
    };

    // Factory function to create a unit with class-based defaults
    function createUnitState(unitClass, meshType, startFace, startU, startV, options = {}) {
        const isBlueTeam = options.isBlueTeam !== undefined ? options.isBlueTeam : true;
        // Authoritative snapped grid position (fixes phantom edge tile loops in multi-select)
        const snappedU = Math.round(startU);
        const snappedV = Math.round(startV);
        return {
            face: startFace,
            u: startU,
            v: startV,
            // Authoritative grid coords - updated only on spawn and hop complete
            gridFace: startFace,
            gridU: snappedU,
            gridV: snappedV,
            facingAngle: 0,
            isMoving: false,
            bobTime: 0,
            isNavigating: false,
            isHopping: false,
            hopProgress: 0,
            hopStartU: startU,
            hopStartV: startV,
            hopStartFace: startFace,
            hopEndU: startU,
            hopEndV: startV,
            hopEndFace: startFace,
            waitTimer: options.waitTimer || 2.0,
            targetU: startU,
            targetV: startV,
            targetFace: startFace,
            maxHP: options.maxHP || 100,
            currentHP: options.currentHP || options.maxHP || 100,
            attackPower: options.attackPower || 20,
            isBlueTeam: isBlueTeam,
            unitClass: unitClass,
            meshType: meshType,
            meleeTimer: options.meleeTimer || (3.0 + Math.random() * 2.0),
            isAttacking: false,
            attackProgress: 0,
            destroyTimer: options.destroyTimer || (5.0 + Math.random() * 5.0),
            shootTimer: options.shootTimer || (2.0 + Math.random() * 3.0)
        };
    }

    function getUnitTeamColor(unit) {
        return unit.isBlueTeam ? unit.unitClass.blueColor : unit.unitClass.redColor;
    }

    function getUnitGlowColor(unit) {
        return unit.isBlueTeam ? unit.unitClass.blueGlowColor : unit.unitClass.redGlowColor;
    }

    function isOnBlueTeam(unit) {
        return unit.isBlueTeam;
    }

    function isOnRedTeam(unit) {
        return !unit.isBlueTeam;
    }

    // Helper to get mesh type enum from config string
    function getMeshType(meshTypeStr) {
        if (meshTypeStr === 'RANDOM_TANK') {
            const tanks = [UnitMeshTypes.BOARBARIAN, UnitMeshTypes.APE_TANK];
            return tanks[Math.floor(Math.random() * tanks.length)];
        }
        return UnitMeshTypes[meshTypeStr];
    }

    // Helper to get unit class from config string
    function getUnitClass(classStr) {
        return UnitClasses[classStr];
    }

    // Generate key from mesh type
    function generateUnitKey(meshType, index) {
        const keyMap = {
            [UnitMeshTypes.HEDGEY_WIZARD]: 'hedgeyWizard',
            [UnitMeshTypes.MOUSE_WIZARD]: 'mouseWizard',
            [UnitMeshTypes.ROGUE_PIG]: 'roguePig',
            [UnitMeshTypes.RIZARD_ROGUE]: 'rizardRogue',
            [UnitMeshTypes.BOARBARIAN]: 'boarbarian',
            [UnitMeshTypes.APE_TANK]: 'apeTank',
            [UnitMeshTypes.MEDICAT]: 'medicat'
        };
        const baseKey = keyMap[meshType] || 'unit';
        return baseKey + (index > 0 ? '_' + index : '');
    }

    // Export to window for use in app.js
    window.UnitModule = {
        UnitClasses,
        UnitMeshTypes,
        createUnitState,
        getUnitTeamColor,
        getUnitGlowColor,
        isOnBlueTeam,
        isOnRedTeam,
        getMeshType,
        getUnitClass,
        generateUnitKey
    };
})();