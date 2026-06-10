/**
 * admin.js — Logika Admin Panel ADU SUARA
 * Tab: Pengaturan | Level & Hadiah | Aset | Log Transaksi
 */

const adminChannel = new BroadcastChannel('adu_suara_admin');

// ─── Tab Navigation ───────────────────────────────────────────────────────────
function initTabs() {
  const tabs    = document.querySelectorAll('.tab-btn');
  const panels  = document.querySelectorAll('.tab-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t  => t.classList.remove('active'));
      panels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');

      // Refresh tab konten
      if (tab.dataset.tab === 'log') renderTransactions();
    });
  });
}

// ─── TAB 1: Pengaturan ────────────────────────────────────────────────────────
let micPreviewStream    = null;
let micPreviewContext   = null;
let micPreviewAnalyser  = null;
let micPreviewFrame     = null;
let micPreviewActive    = false;

function initSettings() {
  const settings = Storage.getSettings();

  const voiceGateSlider  = document.getElementById('voice-gate-slider');
  const voiceGateVal     = document.getElementById('voice-gate-value');
  const sensitivitySlider = document.getElementById('sensitivity-slider');
  const sensitivityVal    = document.getElementById('sensitivity-value');
  const silenceDurInput  = document.getElementById('silence-dur');
  const maxDurInput      = document.getElementById('max-dur');
  const ssTimeoutInput   = document.getElementById('ss-timeout');
  const saveBtn          = document.getElementById('save-settings-btn');
  const micPreviewBtn    = document.getElementById('mic-preview-btn');
  const micPreviewBar    = document.getElementById('mic-preview-bar');
  const micPreviewFill   = document.getElementById('mic-preview-fill');
  const micGateLine      = document.getElementById('mic-gate-line');

  // Isi nilai dari storage
  voiceGateSlider.value = settings.voiceGate;
  voiceGateVal.textContent = `${settings.voiceGate}%`;
  sensitivitySlider.value = settings.sensitivity ?? 5;
  sensitivityVal.textContent = settings.sensitivity ?? 5;
  silenceDurInput.value = settings.silenceDuration / 1000;
  maxDurInput.value     = settings.maxDuration / 1000;
  ssTimeoutInput.value  = settings.screensaverTimeout / 1000;

  // Slider sensitivity
  sensitivitySlider.addEventListener('input', () => {
    sensitivityVal.textContent = sensitivitySlider.value;
  });

  // Slider voice gate → update label & gate line di preview
  voiceGateSlider.addEventListener('input', () => {
    const val = parseInt(voiceGateSlider.value);
    voiceGateVal.textContent = `${val}%`;
    if (micGateLine) micGateLine.style.left = `${val}%`;
  });

  // Preview mikrofon
  micPreviewBtn.addEventListener('click', async () => {
    if (micPreviewActive) {
      stopMicPreview();
      micPreviewBtn.textContent = '🎤 Mulai Preview Mic';
    } else {
      await startMicPreview(micPreviewFill, micGateLine, voiceGateSlider);
      micPreviewBtn.textContent = '⏹ Hentikan Preview';
    }
  });

  // Simpan
  saveBtn.addEventListener('click', () => {
    const newSettings = {
      voiceGate:          parseInt(voiceGateSlider.value),
      sensitivity:        parseInt(sensitivitySlider.value),
      silenceDuration:    parseFloat(silenceDurInput.value) * 1000,
      maxDuration:        parseFloat(maxDurInput.value) * 1000,
      screensaverTimeout: parseFloat(ssTimeoutInput.value) * 1000,
    };
    Storage.saveSettings(newSettings);
    adminChannel.postMessage({ type: 'settings_updated' });
    showToast('Pengaturan disimpan!');
  });
}

async function startMicPreview(fillEl, gateLineEl, sliderEl) {
  try {
    micPreviewStream   = await navigator.mediaDevices.getUserMedia({ audio: true });
    micPreviewContext  = new AudioContext();
    micPreviewAnalyser = micPreviewContext.createAnalyser();
    micPreviewAnalyser.fftSize = 1024;
    micPreviewAnalyser.smoothingTimeConstant = 0.5;

    const src = micPreviewContext.createMediaStreamSource(micPreviewStream);
    src.connect(micPreviewAnalyser);
    micPreviewActive = true;

    const tick = () => {
      if (!micPreviewActive) return;
      const buf  = new Float32Array(micPreviewAnalyser.frequencyBinCount);
      micPreviewAnalyser.getFloatTimeDomainData(buf);
      let sum = 0;
      buf.forEach(v => { sum += v * v; });
      const rms = Math.sqrt(sum / buf.length);
      const vol = Math.min((rms / 0.4) * 100, 100);

      fillEl.style.width = `${vol}%`;

      // Warna: hijau normal, merah jika di atas voice gate
      const gate = parseInt(sliderEl.value);
      fillEl.style.background = vol >= gate ? '#22cc55' : '#555';
      if (gateLineEl) gateLineEl.style.left = `${gate}%`;

      micPreviewFrame = requestAnimationFrame(tick);
    };
    tick();
  } catch (err) {
    showToast('⚠ Mikrofon tidak dapat diakses', 'error');
  }
}

function stopMicPreview() {
  micPreviewActive = false;
  if (micPreviewFrame)   { cancelAnimationFrame(micPreviewFrame); micPreviewFrame = null; }
  if (micPreviewStream)  { micPreviewStream.getTracks().forEach(t => t.stop()); micPreviewStream = null; }
  if (micPreviewContext) { micPreviewContext.close(); micPreviewContext = null; }

  const fillEl = document.getElementById('mic-preview-fill');
  if (fillEl) fillEl.style.width = '0%';
}

// ─── TAB 2: Level & Hadiah ────────────────────────────────────────────────────
function initLevels() {
  renderLevelCards();

  document.getElementById('save-levels-btn').addEventListener('click', () => {
    saveLevelCards();
  });
}

function renderLevelCards() {
  const container = document.getElementById('levels-container');
  const levels    = Storage.getLevels().sort((a, b) => b.threshold - a.threshold);
  container.innerHTML = '';

  levels.forEach(level => {
    const card = document.createElement('div');
    card.className   = 'level-card';
    card.dataset.id  = level.id;

    const prizeImgSrc = level.prize.image
      ? `<img src="${level.prize.image}" class="prize-img-preview" alt="Hadiah">`
      : `<div class="prize-img-placeholder">Belum ada gambar</div>`;

    card.innerHTML = `
      <div class="level-card-header">
        <span class="level-badge">L${level.id}</span>
        <input class="level-name-input" type="text" value="${level.name}" placeholder="Nama Level">
        <label class="stock-empty-badge ${level.stock === 0 ? 'visible' : ''}">STOK HABIS</label>
      </div>

      <div class="level-card-body">
        <div class="field-row">
          <label>Threshold (% minimum)</label>
          <input class="level-threshold-input" type="number" min="0" max="100"
                 value="${level.threshold}" step="1">
        </div>
        <div class="field-row">
          <label>Nama Hadiah</label>
          <input class="prize-name-input" type="text"
                 value="${level.prize.name}" placeholder="Nama hadiah...">
        </div>
        <div class="field-row prize-image-row">
          <label>Gambar Hadiah</label>
          <div class="prize-image-area">
            <div class="prize-img-container">${prizeImgSrc}</div>
            <div class="prize-image-actions">
              <label class="btn btn-sm">Pilih Gambar
                <input type="file" accept="image/*" class="prize-img-input" hidden>
              </label>
              <button class="btn btn-sm btn-danger prize-img-clear">Hapus Gambar</button>
            </div>
          </div>
        </div>
        <div class="field-row stock-row">
          <label>Stok</label>
          <div class="stock-control">
            <button class="btn btn-sm stock-dec">−</button>
            <span class="stock-value">${level.stock}</span>
            <button class="btn btn-sm stock-inc">+</button>
            <button class="btn btn-sm stock-set">Set Manual</button>
          </div>
        </div>
      </div>
    `;

    // Upload gambar
    const fileInput   = card.querySelector('.prize-img-input');
    const imgContainer = card.querySelector('.prize-img-container');
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        imgContainer.innerHTML = `<img src="${ev.target.result}" class="prize-img-preview">`;
        card.dataset.prizeImage = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    // Hapus gambar
    card.querySelector('.prize-img-clear').addEventListener('click', () => {
      imgContainer.innerHTML = `<div class="prize-img-placeholder">Belum ada gambar</div>`;
      card.dataset.prizeImage = '';
    });

    // Stok ± 
    const stockVal = card.querySelector('.stock-value');
    card.querySelector('.stock-dec').addEventListener('click', () => {
      let v = parseInt(stockVal.textContent);
      if (v > 0) stockVal.textContent = v - 1;
      card.querySelector('.stock-empty-badge').classList.toggle('visible', parseInt(stockVal.textContent) === 0);
    });
    card.querySelector('.stock-inc').addEventListener('click', () => {
      let v = parseInt(stockVal.textContent);
      stockVal.textContent = v + 1;
      card.querySelector('.stock-empty-badge').classList.toggle('visible', false);
    });

    // Set manual
    card.querySelector('.stock-set').addEventListener('click', () => {
      const input = prompt(`Set stok untuk ${level.name}:`, stockVal.textContent);
      if (input !== null) {
        const val = Math.max(0, parseInt(input) || 0);
        stockVal.textContent = val;
        card.querySelector('.stock-empty-badge').classList.toggle('visible', val === 0);
      }
    });

    // Simpan gambar awal
    card.dataset.prizeImage = level.prize.image || '';

    container.appendChild(card);
  });
}

function saveLevelCards() {
  const cards  = document.querySelectorAll('.level-card');
  const levels = Storage.getLevels();

  cards.forEach(card => {
    const id     = parseInt(card.dataset.id);
    const level  = levels.find(l => l.id === id);
    if (!level) return;

    level.name           = card.querySelector('.level-name-input').value.trim() || level.name;
    level.threshold      = parseInt(card.querySelector('.level-threshold-input').value) || level.threshold;
    level.prize.name     = card.querySelector('.prize-name-input').value.trim() || level.prize.name;
    level.prize.image    = card.dataset.prizeImage || null;
    level.stock          = parseInt(card.querySelector('.stock-value').textContent) || 0;
  });

  Storage.saveLevels(levels);
  adminChannel.postMessage({ type: 'levels_updated' });
  renderLevelCards(); // re-render agar sinkron
  showToast('Level & hadiah disimpan!');
}

// ─── TAB 3: Aset ─────────────────────────────────────────────────────────────
function initAssets() {
  // Background
  const bgPreview = document.getElementById('bg-preview');
  const bgInput   = document.getElementById('bg-upload');
  const bgClear   = document.getElementById('bg-clear');

  const savedBg = Storage.getBackground();
  if (savedBg) {
    bgPreview.src = savedBg;
    bgPreview.style.display = 'block';
  }

  bgInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      Storage.saveBackground(ev.target.result);
      bgPreview.src = ev.target.result;
      bgPreview.style.display = 'block';
      adminChannel.postMessage({ type: 'background_updated' });
      showToast('Background disimpan!');
    };
    reader.readAsDataURL(file);
  });

  bgClear.addEventListener('click', () => {
    Storage.saveBackground(null);
    bgPreview.style.display = 'none';
    bgPreview.src = '';
    adminChannel.postMessage({ type: 'background_updated' });
    showToast('Background dihapus');
  });

  // Screensaver
  const ssPreview = document.getElementById('ss-preview');
  const ssInput   = document.getElementById('ss-upload');
  const ssClear   = document.getElementById('ss-clear');

  const savedSs = Storage.getScreensaverImage();
  if (savedSs) {
    ssPreview.src = savedSs;
    ssPreview.style.display = 'block';
  }

  ssInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      Storage.saveScreensaverImage(ev.target.result);
      ssPreview.src = ev.target.result;
      ssPreview.style.display = 'block';
      adminChannel.postMessage({ type: 'screensaver_updated' });
      showToast('Gambar screensaver disimpan!');
    };
    reader.readAsDataURL(file);
  });

  ssClear.addEventListener('click', () => {
    Storage.saveScreensaverImage(null);
    ssPreview.style.display = 'none';
    ssPreview.src = '';
    adminChannel.postMessage({ type: 'screensaver_updated' });
    showToast('Gambar screensaver dihapus');
  });
}

// ─── TAB 4: Log Transaksi ─────────────────────────────────────────────────────
function initLog() {
  document.getElementById('clear-log-btn').addEventListener('click', () => {
    if (confirm('Hapus semua log transaksi?')) {
      Storage.clearTransactions();
      renderTransactions();
      showToast('Log transaksi dihapus');
    }
  });

  // Update otomatis jika game kasih hadiah
  adminChannel.addEventListener('message', (e) => {
    if (e.data.type === 'transaction_added') {
      const activeTab = document.querySelector('.tab-btn.active');
      if (activeTab && activeTab.dataset.tab === 'log') renderTransactions();
    }
  });

  renderTransactions();
}

function renderTransactions() {
  const tbody = document.getElementById('log-tbody');
  const transactions = Storage.getTransactions();

  if (transactions.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-log">Belum ada transaksi</td></tr>`;
    return;
  }

  tbody.innerHTML = transactions.map((t, i) => {
    const date  = new Date(t.timestamp);
    const time  = date.toLocaleString('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const rowClass = t.awardedLevelId ? '' : 'row-no-prize';
    return `
      <tr class="${rowClass}">
        <td>${transactions.length - i}</td>
        <td>${time}</td>
        <td>${t.peakPercent}%</td>
        <td>${t.achievedLevelName}</td>
        <td>${t.awardedLevelName}</td>
        <td>${t.prizeName}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('log-count').textContent = `Total: ${transactions.length} transaksi`;
}

// ─── Toast Notification ───────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className   = `toast show ${type}`;
  setTimeout(() => { toast.className = 'toast'; }, 2500);
}

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initSettings();
  initLevels();
  initAssets();
  initLog();
});
