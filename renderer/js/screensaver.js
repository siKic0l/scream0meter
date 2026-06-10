/**
 * screensaver.js — Logika screensaver idle
 * Dipanggil dari game.js, tidak berdiri sendiri
 */

const Screensaver = (() => {

  let timer = null;
  let onShow = null;   // callback ke game.js saat screensaver tampil
  let onHide = null;   // callback ke game.js saat screensaver ditutup

  // ─── Init ─────────────────────────────────────────────────────────────────────
  function init(callbacks = {}) {
    onShow = callbacks.onShow || (() => {});
    onHide = callbacks.onHide || (() => {});
    loadImage();
    resetTimer();
  }

  // ─── Timer ────────────────────────────────────────────────────────────────────
  function resetTimer() {
    clearTimeout(timer);
    const settings = Storage.getSettings();
    timer = setTimeout(show, settings.screensaverTimeout);
  }

  function cancelTimer() {
    clearTimeout(timer);
    timer = null;
  }

  // ─── Show / Hide ──────────────────────────────────────────────────────────────
  function show() {
    cancelTimer();
    loadImage();
    const el = document.getElementById('screensaver-screen');
    if (el) {
      el.style.display = 'flex';
      el.classList.add('visible');
    }
    onShow();
  }

  function hide() {
    const el = document.getElementById('screensaver-screen');
    if (el) {
      el.classList.remove('visible');
      // Tunggu animasi fade selesai sebelum display:none
      setTimeout(() => {
        el.style.display = 'none';
      }, 400);
    }
    resetTimer();
    onHide();
  }

  function isVisible() {
    const el = document.getElementById('screensaver-screen');
    return el ? el.classList.contains('visible') : false;
  }

  // ─── Image ────────────────────────────────────────────────────────────────────
  function loadImage() {
    const img = document.getElementById('screensaver-img');
    const defaultEl = document.getElementById('screensaver-default');
    const savedImg = Storage.getScreensaverImage();

    if (img && savedImg) {
      img.src = savedImg;
      img.style.display = 'block';
      if (defaultEl) defaultEl.style.display = 'none';
    } else {
      if (img) img.style.display = 'none';
      if (defaultEl) defaultEl.style.display = 'flex';
    }
  }

  // ─── Public ──────────────────────────────────────────────────────────────────
  return { init, show, hide, isVisible, resetTimer, cancelTimer, loadImage };

})();
