// Context Menu Module - Provides a small context menu for unit interactions
// Used for healer healing when clicking on friendly units

(function() {
    'use strict';

    // ============ CONTEXT MENU STATE ============
    const ContextMenuState = {
        isOpen: false,
        element: null,
        options: [],
        // Store data for the current context menu interaction
        targetEntity: null,
        targetKey: null,
        sourceEntity: null,
        sourceKey: null,
        // Wizard tile context menu data
        targetFace: null,
        targetU: null,
        targetV: null,
        screenX: 0,
        screenY: 0
    };

    // ============ CONTEXT MENU CREATION ============
    function createContextMenuElement() {
        // Check if element already exists
        let menu = document.getElementById('unit-context-menu');
        if (menu) {
            ContextMenuState.element = menu;
            return menu;
        }

        menu = document.createElement('div');
        menu.id = 'unit-context-menu';
        menu.className = 'unit-context-menu hidden';
        document.body.appendChild(menu);
        
        ContextMenuState.element = menu;
        
        // Close menu when clicking outside
        document.addEventListener('click', (e) => {
            if (ContextMenuState.isOpen && !menu.contains(e.target)) {
                closeContextMenu();
            }
        });
        
        // Close menu when pressing Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && ContextMenuState.isOpen) {
                closeContextMenu();
            }
        });
        
        return menu;
    }

    // ============ CONTEXT MENU DISPLAY ============
    function showContextMenu(screenX, screenY, options, contextData) {
        const menu = ContextMenuState.element || createContextMenuElement();
        
        // Store context data
        ContextMenuState.targetEntity = contextData.targetEntity;
        ContextMenuState.targetKey = contextData.targetKey;
        ContextMenuState.sourceEntity = contextData.sourceEntity;
        ContextMenuState.sourceKey = contextData.sourceKey;
        // Store wizard tile context menu data
        ContextMenuState.targetFace = contextData.targetFace;
        ContextMenuState.targetU = contextData.targetU;
        ContextMenuState.targetV = contextData.targetV;
        ContextMenuState.screenX = screenX;
        ContextMenuState.screenY = screenY;
        ContextMenuState.options = options;
        
        // Clear previous content
        menu.innerHTML = '';
        
        // Create menu items
        options.forEach((option, index) => {
            const item = document.createElement('button');
            item.className = 'context-menu-item';
            item.textContent = option.label;
            item.dataset.action = option.action;
            
            // Handle disabled state
            if (option.disabled) {
                item.classList.add('disabled');
                item.disabled = true;
            }
            
            // Add icon if provided
            if (option.icon) {
                item.innerHTML = `<span class="context-menu-icon">${option.icon}</span>${option.label}`;
            }
            
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                // Don't execute action if disabled
                if (option.disabled) return;
                executeContextMenuAction(option.action);
                closeContextMenu();
            });
            
            menu.appendChild(item);
        });
        
        // Position the menu
        menu.style.left = `${screenX}px`;
        menu.style.top = `${screenY}px`;
        
        // Show menu
        menu.classList.remove('hidden');
        ContextMenuState.isOpen = true;
        
        // Adjust position if menu goes off screen
        requestAnimationFrame(() => {
            const rect = menu.getBoundingClientRect();
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            
            if (rect.right > viewportWidth) {
                menu.style.left = `${viewportWidth - rect.width - 10}px`;
            }
            if (rect.bottom > viewportHeight) {
                menu.style.top = `${viewportHeight - rect.height - 10}px`;
            }
            if (rect.left < 0) {
                menu.style.left = '10px';
            }
            if (rect.top < 0) {
                menu.style.top = '10px';
            }
        });
    }

    function closeContextMenu() {
        if (ContextMenuState.element) {
            ContextMenuState.element.classList.add('hidden');
        }
        ContextMenuState.isOpen = false;
        ContextMenuState.targetEntity = null;
        ContextMenuState.targetKey = null;
        ContextMenuState.sourceEntity = null;
        ContextMenuState.sourceKey = null;
        // Clear wizard tile context menu data
        ContextMenuState.targetFace = null;
        ContextMenuState.targetU = null;
        ContextMenuState.targetV = null;
    }

    function executeContextMenuAction(action) {
        // This will be called by app.js with context-specific handlers
        if (ContextMenuState.onAction) {
            ContextMenuState.onAction(action, {
                targetEntity: ContextMenuState.targetEntity,
                targetKey: ContextMenuState.targetKey,
                sourceEntity: ContextMenuState.sourceEntity,
                sourceKey: ContextMenuState.sourceKey,
                // Include wizard tile context menu data
                targetFace: ContextMenuState.targetFace,
                targetU: ContextMenuState.targetU,
                targetV: ContextMenuState.targetV
            });
        }
    }

    function setActionHandler(handler) {
        ContextMenuState.onAction = handler;
    }

    function isOpen() {
        return ContextMenuState.isOpen;
    }

    // ============ EXPORT MODULE ============
    window.ContextMenuModule = {
        init: createContextMenuElement,
        show: showContextMenu,
        close: closeContextMenu,
        setActionHandler: setActionHandler,
        isOpen: isOpen
    };
})();