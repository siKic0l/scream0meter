/**
 * storage.js — Manajemen semua data localStorage untuk ADU SUARA
 * Digunakan oleh game.js dan admin.js
 */

const Storage = (() => {

  // ─── Keys ────────────────────────────────────────────────────────────────────
  const KEYS = {
    SETTINGS:     'aus_settings',
    LEVELS:       'aus_levels',
    TRANSACTIONS: 'aus_transactions',
    BACKGROUND:   'aus_background',
    SCREENSAVER:  'aus_screensaver',
  };

  // ─── Defaults ────────────────────────────────────────────────────────────────
  const DEFAULT_SETTINGS = {
    voiceGate:          12,     // % (0–100), batas minimum suara dianggap "berteriak"
    silenceDuration:    1500,   // ms, diam sebesar ini → game selesai
    maxDuration:        20000,  // ms, safety net durasi maksimal
    screensaverTimeout: 30000,  // ms idle sebelum screensaver muncul
    sensitivity:        5,      // 1–10: seberapa mudah bar naik (default tengah)
  };

  const DEFAULT_LEVELS = [
    { id: 1, name: 'Level 1', threshold: 10, prize: { name: 'Hadiah Level 1', image: null }, stock: 10 },
    { id: 2, name: 'Level 2', threshold: 30, prize: { name: 'Hadiah Level 2', image: null }, stock: 10 },
    { id: 3, name: 'Level 3', threshold: 50, prize: { name: 'Hadiah Level 3', image: null }, stock: 10 },
    { id: 4, name: 'Level 4', threshold: 70, prize: { name: 'Hadiah Level 4', image: null }, stock: 10 },
    { id: 5, name: 'Level 5', threshold: 90, prize: { name: 'Hadiah Level 5', image: null }, stock: 10 },
  ];

  // ─── Settings ────────────────────────────────────────────────────────────────
  function getSettings() {
    try {
      const raw = localStorage.getItem(KEYS.SETTINGS);
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  }

  // ─── Levels ──────────────────────────────────────────────────────────────────
  function getLevels() {
    try {
      const raw = localStorage.getItem(KEYS.LEVELS);
      return raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(DEFAULT_LEVELS));
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_LEVELS));
    }
  }

  function saveLevels(levels) {
    localStorage.setItem(KEYS.LEVELS, JSON.stringify(levels));
  }

  // ─── Transactions ─────────────────────────────────────────────────────────────
  function getTransactions() {
    try {
      const raw = localStorage.getItem(KEYS.TRANSACTIONS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function addTransaction(data) {
    const transactions = getTransactions();
    transactions.unshift({
      id:        Date.now(),
      timestamp: new Date().toISOString(),
      ...data,
    });
    // Simpan maksimal 2000 log
    if (transactions.length > 2000) transactions.pop();
    localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(transactions));
  }

  function clearTransactions() {
    localStorage.removeItem(KEYS.TRANSACTIONS);
  }

  // ─── Background & Screensaver ─────────────────────────────────────────────────
  function getBackground() {
    return localStorage.getItem(KEYS.BACKGROUND) || null;
  }

  function saveBackground(dataUrl) {
    if (dataUrl) {
      localStorage.setItem(KEYS.BACKGROUND, dataUrl);
    } else {
      localStorage.removeItem(KEYS.BACKGROUND);
    }
  }

  function getScreensaverImage() {
    return localStorage.getItem(KEYS.SCREENSAVER) || null;
  }

  function saveScreensaverImage(dataUrl) {
    if (dataUrl) {
      localStorage.setItem(KEYS.SCREENSAVER, dataUrl);
    } else {
      localStorage.removeItem(KEYS.SCREENSAVER);
    }
  }

  // ─── Prize Logic ──────────────────────────────────────────────────────────────
  /**
   * Tentukan level hadiah dari puncak volume.
   * 
   * Algoritma:
   * 1. Cari level tertinggi yang thresholdnya ≤ peakPercent (= level yang dicapai)
   * 2. Jika stok level tersebut habis, turun ke level di bawahnya yang masih ada stok
   * 3. Return { achievedLevel, awardedLevel }
   *    — achievedLevel : level yang sebenarnya dicapai oleh suara pemain
   *    — awardedLevel  : level yang hadiahnya diberikan (bisa lebih rendah karena stok)
   *                      null jika semua stok habis
   */
  function determinePrizeLevel(peakPercent) {
    const levels = getLevels();
    // Urutkan dari threshold tertinggi ke terendah
    const sortedDesc = [...levels].sort((a, b) => b.threshold - a.threshold);

    // Cari level tertinggi yang dicapai pemain
    let achievedIndex = -1;
    for (let i = 0; i < sortedDesc.length; i++) {
      if (peakPercent >= sortedDesc[i].threshold) {
        achievedIndex = i;
        break;
      }
    }

    // Di bawah semua threshold → tidak dapat hadiah
    if (achievedIndex === -1) {
      return { achievedLevel: null, awardedLevel: null };
    }

    const achievedLevel = sortedDesc[achievedIndex];

    // Cari stok dari level yang dicapai ke bawah
    for (let i = achievedIndex; i < sortedDesc.length; i++) {
      if (sortedDesc[i].stock > 0) {
        return { achievedLevel, awardedLevel: sortedDesc[i] };
      }
    }

    // Semua stok dari level yang dicapai ke bawah habis
    return { achievedLevel, awardedLevel: null };
  }

  function decrementStock(levelId) {
    const levels = getLevels();
    const level = levels.find(l => l.id === levelId);
    if (level && level.stock > 0) {
      level.stock--;
      saveLevels(levels);
      return true;
    }
    return false;
  }

  // ─── Public API ──────────────────────────────────────────────────────────────
  return {
    getSettings,
    saveSettings,
    getLevels,
    saveLevels,
    getTransactions,
    addTransaction,
    clearTransactions,
    getBackground,
    saveBackground,
    getScreensaverImage,
    saveScreensaverImage,
    determinePrizeLevel,
    decrementStock,
  };

})();
