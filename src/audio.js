(function (root) {
  'use strict';

  const MUTE_KEY = 'vale_dourado_muted';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      try {
        this.muted = localStorage.getItem(MUTE_KEY) === '1';
      } catch (_) {}
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx && typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch (_) {}
      return this.muted;
    }

    tone(freq, duration, type = 'triangle', gainVal = 0.08, endFreq = null, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    playTill() {
      this.tone(155, 0.09, 'triangle', 0.11, 80);
    }

    playWater() {
      this.tone(420, 0.09, 'sine', 0.07, 680);
      this.tone(540, 0.11, 'sine', 0.05, 760, 0.05);
    }

    playPlant() {
      this.tone(330, 0.07, 'sine', 0.08, 490);
    }

    playHarvest() {
      this.tone(520, 0.08, 'triangle', 0.09, 680);
      this.tone(760, 0.11, 'triangle', 0.08, 920, 0.05);
    }

    playChop() {
      this.tone(140, 0.08, 'square', 0.07, 70);
    }

    playMine() {
      this.tone(620, 0.07, 'square', 0.06, 360);
    }

    playCoin() {
      this.tone(987, 0.08, 'sine', 0.08);
      this.tone(1318, 0.18, 'sine', 0.09, null, 0.07);
    }

    playEat() {
      this.tone(360, 0.07, 'sine', 0.08, 480);
      this.tone(460, 0.09, 'sine', 0.07, 620, 0.06);
    }

    playSplash() {
      this.tone(320, 0.12, 'sine', 0.07, 120);
      this.tone(560, 0.08, 'triangle', 0.035, 240, 0.03);
    }

    playFishCast() {
      this.tone(280, 0.14, 'sine', 0.08, 620);
      this.tone(190, 0.09, 'sine', 0.07, 130, 0.12);
    }

    playFishBite() {
      this.tone(880, 0.09, 'triangle', 0.11);
      this.tone(1174, 0.12, 'triangle', 0.11, null, 0.08);
    }

    playFishCatch() {
      this.tone(523, 0.09, 'triangle', 0.09);
      this.tone(659, 0.09, 'triangle', 0.09, null, 0.08);
      this.tone(784, 0.16, 'triangle', 0.1, null, 0.16);
    }

    playMorning() {
      this.tone(392, 0.22, 'sine', 0.06);
      this.tone(493.88, 0.22, 'sine', 0.06, null, 0.1);
      this.tone(587.33, 0.34, 'sine', 0.07, null, 0.2);
    }

    playClick() {
      this.tone(480, 0.04, 'triangle', 0.05, 420);
    }

    // Carroça: pegar os varais (madeira levantando), soltar (varais batendo no chão), trombar e o "toc" das rodas
    playCartGrab() {
      this.tone(210, 0.06, 'triangle', 0.08, 150);
      this.tone(300, 0.08, 'triangle', 0.05, 240, 0.05);
    }

    playCartDrop() {
      this.tone(120, 0.12, 'triangle', 0.10, 62);
      this.tone(180, 0.05, 'square', 0.025, 110, 0.02);
    }

    playCartBump(strength = 1) {
      const s = Math.max(0.25, Math.min(1, strength));
      this.tone(95, 0.16, 'triangle', 0.12 * s, 48);
      this.tone(250, 0.06, 'square', 0.035 * s, 140, 0.01);
      this.tone(170, 0.07, 'triangle', 0.04 * s, 120, 0.07);
    }

    playCartRattle(speed = 1) {
      const s = Math.max(0.2, Math.min(1, speed));
      this.tone(160 + Math.random() * 70, 0.035, 'triangle', 0.022 * s, 110);
    }

    playAnimalSound(species) {
      if (species === 'chicken') {
        this.tone(680, 0.06, 'triangle', 0.07, 840);
        this.tone(720, 0.07, 'triangle', 0.07, 560, 0.08);
      } else if (species === 'duck') {
        this.tone(440, 0.08, 'sawtooth', 0.05, 360);
        this.tone(460, 0.09, 'sawtooth', 0.05, 340, 0.11);
      } else if (species === 'cow') {
        this.tone(145, 0.28, 'sawtooth', 0.055, 115);
        this.tone(130, 0.22, 'triangle', 0.045, 110, 0.12);
      } else if (species === 'pig') {
        this.tone(240, 0.08, 'sawtooth', 0.05, 320);
        this.tone(210, 0.09, 'triangle', 0.06, 280, 0.09);
      } else if (species === 'sheep') {
        this.tone(360, 0.14, 'triangle', 0.06, 390);
        this.tone(340, 0.14, 'triangle', 0.05, 310, 0.10);
      } else {
        this.playEat();
      }
    }
  }

  root.ValeDourado = root.ValeDourado || {};
  root.ValeDourado.AUDIO = new SoundEngine();
})(window);
