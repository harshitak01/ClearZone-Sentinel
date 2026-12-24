(function () {
  'use strict';
  let wake = null,
    wantsWake = false,
    installPrompt = null,
    audio = null;
  const storageKey = 'clearzone.drive.v1';
  const message = (t) => {
    const el = document.querySelector('#settings-message');
    if (el) el.textContent = t;
  };
  function read() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '{}');
    } catch {
      return {};
    }
  }
  function save(values) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(values));
      return true;
    } catch {
      message('Settings apply for this visit. This browser could not save them.');
      return false;
    }
  }
  function primeAudio() {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) {
        audio ??= new C();
        audio.resume().catch(() => {});
      }
    } catch {}
    if ('speechSynthesis' in window) speechSynthesis.getVoices();
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) {
      message('Spoken alerts are unavailable in this browser. Visual warnings remain active.');
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    u.rate = 0.94;
    u.onerror = (e) => {
      if (!['canceled', 'interrupted'].includes(e.error))
        message('Voice playback failed. Check media volume and try the demo.');
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  async function keepAwake(enabled) {
    wantsWake = enabled;
    if (!enabled) {
      if (wake) {
        await wake.release().catch(() => {});
        wake = null;
      }
      return;
    }
    if (!('wakeLock' in navigator)) {
      message('Screen wake lock is unavailable. Prevent the phone from locking during web guidance.');
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!wantsWake) {
        await sentinel.release();
        return;
      }
      wake = sentinel;
      sentinel.addEventListener('release', () => {
        if (wake === sentinel) wake = null;
      });
    } catch {
      message('The phone declined screen wake lock. Web alerts stop when this screen is hidden.');
    }
  }
  const native = !!window.ClearZoneAndroid;
  window.DrivePlatform = { read, save, primeAudio, speak, keepAwake, native };
  document
    .querySelectorAll('[data-close]')
    .forEach((b) => (b.onclick = () => document.getElementById(b.dataset.close).close()));
  document.querySelector('#settings-open').onclick = () => {
    document.querySelector('#setup-help').hidden = true;
    document.querySelector('#settings-dialog').showModal();
  };
  document.querySelector('#install-open').onclick = () => {
    document.querySelector('.app-menu').open = false;
    document.querySelector('#install-dialog').showModal();
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    document.querySelector('#install-action').hidden = false;
  });
  document.querySelector('#install-action').onclick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    document.querySelector('#install-action').hidden = true;
  };
  window.addEventListener('appinstalled', () => {
    document.querySelector('#install-instructions').textContent =
      'ClearZone Sentinel is installed. Open it from your home screen.';
  });
  if (!native && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('/sw.js').catch(() => {
      document.querySelector('#install-instructions').textContent =
        'Installation support could not load. You can still use this page in your browser.';
    });
  if (native) {
    document.querySelector('#drive-availability').textContent = 'Android driving service';
    document.querySelector('#install-open').hidden = true;
  }
})();
