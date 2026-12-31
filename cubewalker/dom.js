// DOM manipulation module for Cube Walker
// Extracted from app.js - contains MP Debug Overlay DOM functions
// These functions only manipulate DOM elements (create/update/show/hide)

(function() {
    'use strict';

    // ============ MULTIPLAYER DEBUG OVERLAY STATE ============
    const mpDebugLines = [];
    const MP_DEBUG_MAX_LINES = 200;
    let mpDebugOverlayEl = null;
    let mpDebugStatusEl = null;
    let mpDebugLogEl = null;
    let mpDebugHidden = false;
    let mpDebugShowPill = null;

    // Save original console methods before patching
    const originalConsoleLog = console.log.bind(console);
    const originalConsoleWarn = console.warn.bind(console);
    const originalConsoleError = console.error.bind(console);

    // safeStringify from pure.js
    const safeStringify = window.Pure.safeStringify;

    // Stored state from app.js (updated via setMpState)
    let mpState = {
        multiplayerEnabled: false,
        GUN_PEERS: [],
        mpGameId: null,
        mpSide: null,
        mpConnected: false,
        mpWaitingForInitialSnapshot: false,
        mpLastAppliedSeq: -1
    };

    function setMpState(state) {
        mpState = { ...mpState, ...state };
    }

    function mpDebugLog(level, ...args) {
        if (!mpState.multiplayerEnabled) return;
        const timestamp = new Date().toISOString().substr(11, 12);
        const prefix = level === 'error' ? '[ERR]' : level === 'warn' ? '[WRN]' : '[LOG]';
        const line = `${timestamp} ${prefix} ${args.map(safeStringify).join(' ')}`;
        mpDebugLines.push(line);
        if (mpDebugLines.length > MP_DEBUG_MAX_LINES) {
            mpDebugLines.shift();
        }
        updateMpDebugOverlay();
    }

    function setupMpDebugOverlay() {
        if (mpDebugOverlayEl) return;

        // Main overlay container - positioned below top bar to avoid covering MP button
        mpDebugOverlayEl = document.createElement('div');
        mpDebugOverlayEl.id = 'mp-debug-overlay';
        mpDebugOverlayEl.style.cssText = `
            position: fixed;
            top: 60px;
            left: 8px;
            width: 320px;
            max-height: 160px;
            background: rgba(0, 0, 0, 0.85);
            color: #00ff00;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 10px;
            padding: 0;
            border-radius: 4px;
            pointer-events: auto;
            z-index: 99999;
            overflow: hidden;
            display: flex;
            flex-direction: column;
        `;

        // Header row with status and hide button
        const headerRow = document.createElement('div');
        headerRow.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: rgba(0, 100, 0, 0.5);
            padding: 4px 6px;
            border-radius: 4px 4px 0 0;
            flex-shrink: 0;
        `;

        mpDebugStatusEl = document.createElement('div');
        mpDebugStatusEl.style.cssText = `
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            flex: 1;
        `;
        headerRow.appendChild(mpDebugStatusEl);

        const hideBtn = document.createElement('button');
        hideBtn.textContent = 'Hide';
        hideBtn.style.cssText = `
            background: rgba(100, 0, 0, 0.7);
            color: #fff;
            border: none;
            border-radius: 3px;
            padding: 2px 6px;
            font-size: 9px;
            cursor: pointer;
            margin-left: 6px;
        `;
        hideBtn.addEventListener('click', () => {
            mpDebugHidden = true;
            mpDebugOverlayEl.style.display = 'none';
            if (mpDebugShowPill) mpDebugShowPill.style.display = 'block';
        });
        headerRow.appendChild(hideBtn);
        mpDebugOverlayEl.appendChild(headerRow);

        // Log body with scrolling
        mpDebugLogEl = document.createElement('div');
        mpDebugLogEl.style.cssText = `
            overflow-y: auto;
            flex-grow: 1;
            word-break: break-all;
            max-height: 130px;
            padding: 4px 6px;
        `;
        mpDebugOverlayEl.appendChild(mpDebugLogEl);

        document.body.appendChild(mpDebugOverlayEl);

        // Create show pill (hidden by default)
        mpDebugShowPill = document.createElement('button');
        mpDebugShowPill.textContent = 'MP DEBUG';
        mpDebugShowPill.style.cssText = `
            position: fixed;
            top: 60px;
            left: 8px;
            background: rgba(0, 80, 0, 0.85);
            color: #00ff00;
            border: 1px solid #00ff00;
            border-radius: 4px;
            padding: 4px 8px;
            font-family: 'JetBrains Mono', 'Fira Code', monospace;
            font-size: 10px;
            cursor: pointer;
            z-index: 99999;
            display: none;
        `;
        mpDebugShowPill.addEventListener('click', () => {
            mpDebugHidden = false;
            mpDebugOverlayEl.style.display = 'flex';
            mpDebugShowPill.style.display = 'none';
        });
        document.body.appendChild(mpDebugShowPill);

        // Monkeypatch console methods
        console.log = function(...args) {
            originalConsoleLog(...args);
            mpDebugLog('log', ...args);
        };
        console.warn = function(...args) {
            originalConsoleWarn(...args);
            mpDebugLog('warn', ...args);
        };
        console.error = function(...args) {
            originalConsoleError(...args);
            mpDebugLog('error', ...args);
        };

        updateMpDebugOverlay();
    }

    function updateMpDebugOverlay() {
        if (!mpDebugOverlayEl || !mpState.multiplayerEnabled) return;

        // Update status header - explicitly show GunDB and full peer URLs
        const peersString = (window.MP_GUN_PEERS || mpState.GUN_PEERS || []).join(', ');
        const statusParts = [
            `GunDB`,
            `Peer(s): ${peersString}`,
            `Game:${mpState.mpGameId ? mpState.mpGameId.substring(0, 10) : 'null'}`,
            `Side:${mpState.mpSide || 'null'}`,
            `Conn:${mpState.mpConnected ? 'Y' : 'N'}`,
            `Wait:${mpState.mpWaitingForInitialSnapshot ? 'Y' : 'N'}`,
            `Seq:${mpState.mpLastAppliedSeq}`
        ];
        if (mpDebugStatusEl) {
            mpDebugStatusEl.textContent = statusParts.join(' | ');
        }

        // Update log lines
        if (mpDebugLogEl) {
            mpDebugLogEl.innerHTML = mpDebugLines.map(line => {
                let color = '#00ff00';
                if (line.includes('[ERR]')) color = '#ff4444';
                else if (line.includes('[WRN]')) color = '#ffaa00';
                return `<div style="color:${color};margin:1px 0;">${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`;
            }).join('');
            mpDebugLogEl.scrollTop = mpDebugLogEl.scrollHeight;
        }
    }

    function hideMpDebugOverlay() {
        if (mpDebugOverlayEl) {
            mpDebugOverlayEl.style.display = 'none';
        }
        if (mpDebugShowPill) {
            mpDebugShowPill.style.display = 'none';
        }
        mpDebugHidden = true;
    }

    function showMpDebugOverlay() {
        if (mpDebugHidden) {
            // If user manually hid it, show the pill instead
            if (mpDebugShowPill) mpDebugShowPill.style.display = 'block';
        } else {
            if (mpDebugOverlayEl) {
                mpDebugOverlayEl.style.display = 'flex';
            }
        }
    }

    // ============ EXPORT MODULE ============
    window.DOM = {
        setMpState: setMpState,
        mpDebugLog: mpDebugLog,
        setupMpDebugOverlay: setupMpDebugOverlay,
        updateMpDebugOverlay: updateMpDebugOverlay,
        hideMpDebugOverlay: hideMpDebugOverlay,
        showMpDebugOverlay: showMpDebugOverlay
    };
})();