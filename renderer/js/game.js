/**
 * game.js — Logika utama game ADU SUARA
 * State machine: IDLE → COUNTDOWN → ACTIVE → RESULT → IDLE
 */

// ─── State ────────────────────────────────────────────────────────────────────
const STATE = {
  IDLE:        'idle',
  COUNTDOWN:   'countdown',
  ACTIVE:      'active',
  RESULT:      'result',
  SCREENSAVER: 'screensaver',
};

let currentState = STATE.IDLE;
let peakVolume    = 0;
let currentVolume = 0;

// Audio
let audioContext    = null;
let analyser        = null;
let micStream       = null;
let animFrameId     = null;
let silenceTimer    = null;
let maxDurTimer     = null;
let countdownAbort  = false;

// BroadcastChannel untuk terima update dari admin panel
const adminChannel = new BroadcastChannel('adu_suara_admin');

// ─── DOM Cache ────────────────────────────────────────────────────────────────
const el = {};

function cacheElements() {
  el.gameScreen       = document.getElementById('game-screen');
  el.ssScreen         = document.getElementById('screensaver-screen');
  el.popupOverlay     = document.getElementById('popup-overlay');
  el.popupCard        = document.getElementById('popup-card');
  el.popupTitle       = document.getElementById('popup-title');
  el.popupPrizeImg    = document.getElementById('popup-prize-image');
  el.popupLevelName   = document.getElementById('popup-level-name');
  el.popupPrizeName   = document.getElementById('popup-prize-name');
  el.popupPeak        = document.getElementById('popup-peak');
  el.popupNote        = document.getElementById('popup-note');
  el.popupCloseBtn    = document.getElementById('popup-close-btn');
  el.countdown        = document.getElementById('countdown');
  el.statusText       = document.getElementById('status-text');
  el.volumePercent    = document.getElementById('volume-percent');
  el.volumeBar        = document.getElementById('volume-bar');
  el.peakMarker       = document.getElementById('peak-marker');
  el.levelMarkers     = document.getElementById('level-markers');
  el.voiceGateLine    = document.getElementById('voice-gate-line');
}

// ─── Init ─────────────────────────────────────────────────────────────────────
function init() {
  cacheElements();
  applyBackground();
  renderLevelMarkers();
  updateVoiceGateLine();

  // Screensaver
  Screensaver.init({
    onShow: () => setState(STATE.SCREENSAVER),
    onHide: () => setState(STATE.IDLE),
  });

  // Keyboard
  document.addEventListener('keydown', handleKeydown);

  // Triple-click di judul → buka admin (hidden trigger)
  const title = document.getElementById('game-title');
  if (title) {
    let clickCount = 0;
    let clickTimer = null;
    title.addEventListener('click', () => {
      clickCount++;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => { clickCount = 0; }, 600);
      if (clickCount >= 3) {
        clickCount = 0;
        if (window.electronAPI) window.electronAPI.openAdmin();
      }
    });
  }

  // Terima update dari admin panel
  adminChannel.addEventListener('message', handleAdminMessage);

  setStatus('Tekan SPASI untuk mulai');
}

// ─── State Machine ────────────────────────────────────────────────────────────
function setState(newState) {
  currentState = newState;
}

// ─── Keyboard ─────────────────────────────────────────────────────────────────
function handleKeydown(e) {
  if (e.code !== 'Space') return;
  e.preventDefault();

  switch (currentState) {
    case STATE.IDLE:
      startCountdown();
      break;
    case STATE.SCREENSAVER:
      Screensaver.hide();
      break;
    case STATE.RESULT:
      closePopup();
      break;
    // COUNTDOWN & ACTIVE: spasi diabaikan agar tidak interrupt
  }
}

// ─── Countdown ────────────────────────────────────────────────────────────────
async function startCountdown() {
  setState(STATE.COUNTDOWN);
  Screensaver.cancelTimer();
  countdownAbort = false;

  el.countdown.style.display = 'flex';
  el.countdown.classList.remove('pulse');
  setStatus('');

  for (let i = 3; i >= 1; i--) {
    if (countdownAbort) return;
    el.countdown.textContent = i;
    el.countdown.classList.add('pulse');
    await sleep(900);
    el.countdown.classList.remove('pulse');
    await sleep(100);
  }

  if (countdownAbort) return;
  el.countdown.style.display = 'none';
  startRecording();
}

// ─── Recording ────────────────────────────────────────────────────────────────
async function startRecording() {
  setState(STATE.ACTIVE);
  peakVolume    = 0;
  currentVolume = 0;

  // Reset bar
  updateBarUI(0, 0);

  try {
    micStream    = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    audioContext = new AudioContext();
    analyser     = audioContext.createAnalyser();
    analyser.fftSize               = 2048;
    analyser.smoothingTimeConstant = 0.4;

    const source = audioContext.createMediaStreamSource(micStream);
    source.connect(analyser);

    setStatus('TERIAK SEKARANG!');

    const settings = Storage.getSettings();

    // Safety: durasi maksimal
    maxDurTimer = setTimeout(() => {
      endRecording();
    }, settings.maxDuration);

    processAudio();

  } catch (err) {
    console.error('Mic error:', err);
    setStatus('⚠ Mikrofon tidak dapat diakses!');
    setState(STATE.IDLE);
    Screensaver.resetTimer();
  }
}

function processAudio() {
  if (currentState !== STATE.ACTIVE) return;

  const settings = Storage.getSettings();
  const bufLen   = analyser.frequencyBinCount;
  const timeData = new Float32Array(bufLen);

  analyser.getFloatTimeDomainData(timeData);

  // ── RMS volume ──────────────────────────────────────────────────────────
  let sum = 0;
  for (let i = 0; i < bufLen; i++) sum += timeData[i] * timeData[i];
  const rms = Math.sqrt(sum / bufLen);

  // ── Normalisasi ke 0–100% ───────────────────────────────────────────────
  //
  // sensitivity (dari admin, 1–10, default 5) mengontrol MAX_RMS:
  //   sensitivity rendah → MAX_RMS besar  → bar susah naik (perlu teriak keras)
  //   sensitivity tinggi → MAX_RMS kecil  → bar mudah naik
  //
  // Rentang MAX_RMS: sensitivity=1 → 1.0,  sensitivity=10 → 0.15
  // Formula: MAX_RMS = 1.0 - (sensitivity - 1) * (0.85 / 9)
  //
  const sensitivity = settings.sensitivity ?? 5;
  const MAX_RMS     = 1.0 - (sensitivity - 1) * (0.85 / 9);  // ~0.15 – 1.0

  // Normalisasi linear dulu
  const rawPct = Math.min(rms / MAX_RMS, 1.0);

  // ── Kurva non-linear (power curve) ─────────────────────────────────────
  //
  // Tanpa kurva: suara sedang → langsung 50-60% terasa terlalu tinggi.
  // Power = 1.8 → bagian bawah lebih "terseret ke bawah",
  //              perlu usaha ekstra untuk capai 70-100%.
  // Efek: ngobrol biasa ≈ 10-25%, suara keras ≈ 50%, teriakan = 80-100%.
  //
  const POWER    = 1.8;
  currentVolume  = Math.min(Math.pow(rawPct, POWER) * 100, 100);

  if (currentVolume > peakVolume) peakVolume = currentVolume;

  updateBarUI(currentVolume, peakVolume);

  // Silence detection
  const voiceGate = settings.voiceGate;
  if (currentVolume < voiceGate) {
    if (!silenceTimer) {
      silenceTimer = setTimeout(() => endRecording(), settings.silenceDuration);
    }
  } else {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  animFrameId = requestAnimationFrame(processAudio);
}

function endRecording() {
  if (currentState !== STATE.ACTIVE) return;

  // Hentikan semua timer & audio
  if (silenceTimer)  { clearTimeout(silenceTimer);  silenceTimer = null; }
  if (maxDurTimer)   { clearTimeout(maxDurTimer);    maxDurTimer  = null; }
  if (animFrameId)   { cancelAnimationFrame(animFrameId); animFrameId = null; }

  if (micStream)       { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
  if (audioContext)    { audioContext.close(); audioContext = null; }

  showResult();
}

// ─── Bar UI ──────────────────────────────────────────────────────────────────
function updateBarUI(vol, peak) {
  // Fill: CSS variable pada #volume-bar
  el.volumeBar.style.setProperty('--fill-pct', `${vol.toFixed(1)}%`);

  // Peak marker
  if (peak > 0) {
    el.peakMarker.style.display = 'block';
    el.peakMarker.style.bottom  = `${peak.toFixed(1)}%`;
  } else {
    el.peakMarker.style.display = 'none';
  }

  // Angka %
  el.volumePercent.textContent = `${Math.round(vol)}%`;
}

function updateVoiceGateLine() {
  if (!el.voiceGateLine) return;
  const settings = Storage.getSettings();
  el.voiceGateLine.style.bottom = `${settings.voiceGate}%`;
}

// ─── Level Markers ────────────────────────────────────────────────────────────
function renderLevelMarkers() {
  if (!el.levelMarkers) return;
  const levels = Storage.getLevels().sort((a, b) => a.threshold - b.threshold);
  el.levelMarkers.innerHTML = '';

  levels.forEach(level => {
    const marker = document.createElement('div');
    marker.className = `level-marker${level.stock === 0 ? ' depleted' : ''}`;
    marker.style.bottom = `${level.threshold}%`;

    marker.innerHTML = `
      <div class="marker-line"></div>
      <div class="marker-label">
        <span class="marker-name">${level.name}</span>
        <span class="marker-pct">${level.threshold}%</span>
        <span class="marker-stock ${level.stock === 0 ? 'empty' : ''}">${level.stock === 0 ? '✗' : level.stock + ' sisa'}</span>
      </div>
    `;
    el.levelMarkers.appendChild(marker);
  });
}

// ─── Result & Popup ──────────────────────────────────────────────────────────
function showResult() {
  setState(STATE.RESULT);

  const { achievedLevel, awardedLevel } = Storage.determinePrizeLevel(peakVolume);

  if (awardedLevel) {
    // Ada hadiah
    Storage.decrementStock(awardedLevel.id);
    Storage.addTransaction({
      peakPercent:       Math.round(peakVolume),
      achievedLevelId:   achievedLevel.id,
      achievedLevelName: achievedLevel.name,
      awardedLevelId:    awardedLevel.id,
      awardedLevelName:  awardedLevel.name,
      prizeName:         awardedLevel.prize.name,
    });
    showPrizePopup(achievedLevel, awardedLevel);

  } else if (achievedLevel) {
    // Mencapai level tapi semua stok habis
    Storage.addTransaction({
      peakPercent:       Math.round(peakVolume),
      achievedLevelId:   achievedLevel.id,
      achievedLevelName: achievedLevel.name,
      awardedLevelId:    null,
      awardedLevelName:  'Stok Habis',
      prizeName:         '—',
    });
    showNoStockPopup(achievedLevel);

  } else {
    // Tidak mencapai level manapun
    showNoPrizePopup();
  }

  // Beritahu admin panel agar log-nya update
  adminChannel.postMessage({ type: 'transaction_added' });

  // Update marker (stok bisa berubah)
  renderLevelMarkers();
}

function showPrizePopup(achievedLevel, awardedLevel) {
  const isDowngraded = achievedLevel.id !== awardedLevel.id;

  el.popupTitle.textContent     = '🎉 SELAMAT! 🎉';
  el.popupLevelName.textContent = awardedLevel.name;
  el.popupPrizeName.textContent = awardedLevel.prize.name;
  el.popupPeak.textContent      = `Puncak teriakan: ${Math.round(peakVolume)}%`;
  el.popupNote.textContent      = isDowngraded
    ? `Stok ${achievedLevel.name} habis — kamu mendapat ${awardedLevel.name}`
    : '';

  if (awardedLevel.prize.image) {
    el.popupPrizeImg.src          = awardedLevel.prize.image;
    el.popupPrizeImg.style.display = 'block';
  } else {
    el.popupPrizeImg.style.display = 'none';
  }

  el.popupOverlay.className = 'popup-overlay prize-won';
  el.popupCard.classList.add('animate-in');
  el.popupOverlay.style.display = 'flex';
}

function showNoStockPopup(achievedLevel) {
  el.popupTitle.textContent      = '😅 Stok Habis';
  el.popupLevelName.textContent  = achievedLevel.name;
  el.popupPrizeName.textContent  = 'Semua stok habis';
  el.popupPeak.textContent       = `Puncak teriakan: ${Math.round(peakVolume)}%`;
  el.popupNote.textContent       = 'Silakan hubungi panitia';
  el.popupPrizeImg.style.display = 'none';

  el.popupOverlay.className = 'popup-overlay no-stock';
  el.popupCard.classList.add('animate-in');
  el.popupOverlay.style.display = 'flex';
}

function showNoPrizePopup() {
  el.popupTitle.textContent      = '💪 Hampir!';
  el.popupLevelName.textContent  = 'Belum Cukup';
  el.popupPrizeName.textContent  = 'Teriak lebih keras lagi!';
  el.popupPeak.textContent       = `Puncak teriakan: ${Math.round(peakVolume)}%`;
  el.popupNote.textContent       = '';
  el.popupPrizeImg.style.display = 'none';

  el.popupOverlay.className = 'popup-overlay no-prize';
  el.popupCard.classList.add('animate-in');
  el.popupOverlay.style.display = 'flex';
}

function closePopup() {
  el.popupCard.classList.remove('animate-in');
  el.popupOverlay.style.display = 'none';

  // Reset bar visual
  updateBarUI(0, 0);
  peakVolume    = 0;
  currentVolume = 0;

  setState(STATE.IDLE);
  setStatus('Tekan SPASI untuk mulai');
  Screensaver.resetTimer();
}

// ─── Admin Channel Listener ───────────────────────────────────────────────────
function handleAdminMessage(event) {
  const { type } = event.data;
  switch (type) {
    case 'settings_updated':
      updateVoiceGateLine();
      Screensaver.resetTimer();
      break;
    case 'levels_updated':
      renderLevelMarkers();
      break;
    case 'background_updated':
      applyBackground();
      break;
    case 'screensaver_updated':
      Screensaver.loadImage();
      break;
  }
}

// ─── Background ──────────────────────────────────────────────────────────────
function applyBackground() {
  const bg = Storage.getBackground();
  if (bg) {
    document.body.style.backgroundImage    = `url(${bg})`;
    document.body.style.backgroundSize     = 'cover';
    document.body.style.backgroundPosition = 'center';
  } else {
    document.body.style.backgroundImage = 'none';
    document.body.style.backgroundColor = '#000000';
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function setStatus(text) {
  if (el.statusText) el.statusText.textContent = text;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Boot ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
