// Minigame state
let activeUnitId = null;
let activeUnitName = '';
let activeUnitTeam = 'blue';
let roster = [];
let riskPercent = 25;
let inventory = { coinCount: 0, books: [] };
let roamModeActive = false;

// Initialize minigame
window.addEventListener('message', (event) => {
    if (event.data.type === 'init') {
        activeUnitId = event.data.activeUnitId;
        activeUnitName = event.data.activeUnitName;
        activeUnitTeam = event.data.activeUnitTeam || 'blue';
        roster = event.data.roster;
        riskPercent = event.data.riskPercent;
        inventory = event.data.inventory || { coinCount: 0, books: [] };
        roamModeActive = event.data.roamModeActive || false;
        
        // Show appropriate content based on roam mode
        if (roamModeActive) {
            showMaruContent();
        } else {
            showFrokContent();
        }
    }
});

function showFrokContent() {
    // Show Frok content, hide Maru content
    document.getElementById('frok-content').classList.remove('hidden');
    document.getElementById('maru-content').classList.add('hidden');
    
    // Update intro text
    document.getElementById('intro-text').textContent = 
        `henlo, ${activeUnitName}. imma wassie merchant. not a frok btw. (ignore le title bar). choose one:`;
    
    // Update risk percentages in buttons
    document.getElementById('risk-atk').textContent = riskPercent;
    document.getElementById('risk-hp').textContent = riskPercent;
}

function showMaruContent() {
    // Hide Frok content, show Maru content
    document.getElementById('frok-content').classList.add('hidden');
    document.getElementById('maru-content').classList.remove('hidden');
    
    // Setup Maru buttons based on inventory
    setupMaruButtons();
}

function getBookCount(colorName) {
    const book = inventory.books.find(b => b.color === colorName);
    return book ? book.count : 0;
}

function setupMaruButtons() {
    const universalCoinBtn = document.getElementById('maru-universal-coin-btn');
    const greenBookBtn = document.getElementById('maru-green-book-btn');
    const purpleBookBtn = document.getElementById('maru-purple-book-btn');
    const yellowBookBtn = document.getElementById('maru-yellow-book-btn');
    const orangeBookBtn = document.getElementById('maru-orange-book-btn');
    const whiteBookBtn = document.getElementById('maru-white-book-btn');
    const blackBookBtn = document.getElementById('maru-black-book-btn');
    const noItemsMsg = document.getElementById('maru-no-items');
    
    let hasAnyTrade = false;
    
    // Check coins (10+ coins)
    if (inventory.coinCount >= 10) {
        universalCoinBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        universalCoinBtn.classList.add('hidden');
    }
    
    // Check books
    if (getBookCount('GREEN') >= 1) {
        greenBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        greenBookBtn.classList.add('hidden');
    }
    
    if (getBookCount('PURPLE') >= 1) {
        purpleBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        purpleBookBtn.classList.add('hidden');
    }
    
    if (getBookCount('YELLOW') >= 1) {
        yellowBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        yellowBookBtn.classList.add('hidden');
    }
    
    if (getBookCount('ORANGE') >= 1) {
        orangeBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        orangeBookBtn.classList.add('hidden');
    }
    
    if (getBookCount('WHITE') >= 1) {
        whiteBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        whiteBookBtn.classList.add('hidden');
    }
    
    if (getBookCount('BLACK') >= 1) {
        blackBookBtn.classList.remove('hidden');
        hasAnyTrade = true;
    } else {
        blackBookBtn.classList.add('hidden');
    }
    
    // Show "no items" message if nothing to trade
    if (!hasAnyTrade) {
        noItemsMsg.classList.remove('hidden');
    } else {
        noItemsMsg.classList.add('hidden');
    }
}

// Handle class selection (for Frok mode only)
document.getElementById('target-class').addEventListener('change', (e) => {
    const selectedClass = e.target.value;
    const attackBtn = document.getElementById('attack-btn');
    const maxhpBtn = document.getElementById('maxhp-btn');
    
    if (!selectedClass) {
        attackBtn.disabled = true;
        maxhpBtn.disabled = true;
        document.getElementById('class-atk').textContent = 'class';
        document.getElementById('class-hp').textContent = 'class';
        return;
    }
    
    // Enable buttons
    attackBtn.disabled = false;
    maxhpBtn.disabled = false;
    
    // Update class names in button text
    document.getElementById('class-atk').textContent = selectedClass;
    document.getElementById('class-hp').textContent = selectedClass;
});

// Handle upgrade buttons (Frok mode - HP risk)
document.getElementById('attack-btn').addEventListener('click', () => {
    handleUpgrade('attack');
});

document.getElementById('maxhp-btn').addEventListener('click', () => {
    handleUpgrade('maxhp');
});

function handleUpgrade(upgradeType) {
    const selector = document.getElementById('target-class');
    const selectedClass = selector.value;
    
    if (!selectedClass) return;
    
    // Coin flip (50/50)
    const won = Math.random() < 0.5;
    
    // Send result back to main game
    window.parent.postMessage({
        type: 'merchant-frok-result',
        won: won,
        targetClassName: selectedClass,
        upgradeType: upgradeType,
        riskPercent: riskPercent,
        activeUnitId: activeUnitId,
        activeUnitTeam: activeUnitTeam
    }, '*');
}

// Handle close button
document.getElementById('close-btn').addEventListener('click', () => {
    window.parent.postMessage('close-minigame', '*');
});

// Maru mode button handlers (coin/book trades only)

// Universal coin upgrade (10 coins for +5% attack and +5% max HP to all)
document.getElementById('maru-universal-coin-btn').addEventListener('click', () => {
    if (inventory.coinCount < 10) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'universal-coin',
        cost: { type: 'coin', amount: 10 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// Green Book -> Healer +25% power & +25% max HP
document.getElementById('maru-green-book-btn').addEventListener('click', () => {
    if (getBookCount('GREEN') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'book-class-upgrade',
        targetClassName: 'healer',
        bookColor: 'GREEN',
        cost: { type: 'book', color: 'GREEN', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// Purple Book -> Wizard +25% power & +25% max HP
document.getElementById('maru-purple-book-btn').addEventListener('click', () => {
    if (getBookCount('PURPLE') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'book-class-upgrade',
        targetClassName: 'wizard',
        bookColor: 'PURPLE',
        cost: { type: 'book', color: 'PURPLE', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// Yellow Book -> Rogue +25% power & +25% max HP
document.getElementById('maru-yellow-book-btn').addEventListener('click', () => {
    if (getBookCount('YELLOW') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'book-class-upgrade',
        targetClassName: 'rogue',
        bookColor: 'YELLOW',
        cost: { type: 'book', color: 'YELLOW', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// Orange Book -> Tank +25% power & +25% max HP
document.getElementById('maru-orange-book-btn').addEventListener('click', () => {
    if (getBookCount('ORANGE') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'book-class-upgrade',
        targetClassName: 'tank',
        bookColor: 'ORANGE',
        cost: { type: 'book', color: 'ORANGE', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// White Book -> Universal +10% max HP for every unit
document.getElementById('maru-white-book-btn').addEventListener('click', () => {
    if (getBookCount('WHITE') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'universal-maxhp',
        bookColor: 'WHITE',
        cost: { type: 'book', color: 'WHITE', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});

// Black Book -> Universal +10% Power for every unit
document.getElementById('maru-black-book-btn').addEventListener('click', () => {
    if (getBookCount('BLACK') < 1) return;
    
    window.parent.postMessage({
        type: 'merchant-frok-trade',
        tradeType: 'universal-power',
        bookColor: 'BLACK',
        cost: { type: 'book', color: 'BLACK', amount: 1 },
        activeUnitTeam: activeUnitTeam
    }, '*');
});