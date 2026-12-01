(function (root) {
  'use strict';

  const MUTE_KEY = 'vale_dourado_muted';

  // Mapa de samples reais CC0 / Royalty-Free em assets/audio/
  // O motor decodifica e faz cache via Web Audio API, permitindo cortar duração,
  // aplicar fade-out suave e variar levemente o pitch a cada execução para soar orgânico.
  const SAMPLE_MANIFEST = {
    chicken:   { url: 'assets/audio/chicken.ogg', gain: 0.42, maxDur: 1.35, pitchJitter: 0.08 },
    cow:       { url: 'assets/audio/cow.ogg',     gain: 0.50, maxDur: 1.65, pitchJitter: 0.06 },
    duck:      { url: 'assets/audio/duck.ogg',    gain: 0.46, maxDur: 1.25, offset: 0.35, pitchJitter: 0.08 },
    pig:       { url: 'assets/audio/pig.ogg',     gain: 0.52, maxDur: 0.95, pitchJitter: 0.08 },
    sheep:     { url: 'assets/audio/sheep.ogg',   gain: 0.45, maxDur: 1.40, pitchJitter: 0.07 },
    morning:   { url: 'assets/audio/morning.ogg', gain: 0.34, maxDur: 2.20, pitchJitter: 0.02 },
    splash:    { url: 'assets/audio/splash.ogg',  gain: 0.42, maxDur: 0.70, offset: 0.15, pitchJitter: 0.08 },
    water:     { url: 'assets/audio/splash.ogg',  gain: 0.28, maxDur: 0.42, offset: 0.65, rate: 1.18, pitchJitter: 0.07 },
    till:      { url: 'assets/audio/till.wav',    gain: 0.48, maxDur: 0.32, rate: 0.92, pitchJitter: 0.08 },
    plant:     { url: 'assets/audio/till.wav',    gain: 0.34, maxDur: 0.24, rate: 1.28, pitchJitter: 0.08 },
    chop:      { url: 'assets/audio/chop.wav',    gain: 0.55, maxDur: 0.38, pitchJitter: 0.07 },
    mine:      { url: 'assets/audio/mine.mp3',    gain: 0.44, maxDur: 0.45, pitchJitter: 0.07 },
    coin:      { url: 'assets/audio/coin.wav',    gain: 0.50, maxDur: 0.25, pitchJitter: 0.04 },
    harvest:   { url: 'assets/audio/harvest.wav', gain: 0.46, maxDur: 0.36, pitchJitter: 0.06 },
    eat:       { url: 'assets/audio/eat.wav',     gain: 0.48, maxDur: 0.52, pitchJitter: 0.06 }
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.masterVolume = 1.0;
      this.sfxVolume = 1.0;
      this.ambienceVolume = 0.85;
      this.masterGain = null;
      this.sfxGain = null;
      this.ambienceGain = null;
      this.buffers = {};
      this.loading = {};
      this.preloadStarted = false;
      this.noiseBuffer = null;
      this.ambienceStarted = false;
      this.ambienceTimer = null;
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
          this.initBuses();
        }
      }
      if (this.ctx && !this.masterGain) {
        this.initBuses();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.ctx && !this.preloadStarted) {
        this.preloadStarted = true;
        this.preloadAll();
        this.startCozyAmbience();
      }
      return this.ctx;
    }

    initBuses() {
      if (!this.ctx) return;
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
    }

    applyVolumes() {
      const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
      this.masterVolume = clamp01(this.masterVolume);
      this.sfxVolume = clamp01(this.sfxVolume);
      this.ambienceVolume = clamp01(this.ambienceVolume);
      if (this.masterGain) this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      if (this.sfxGain) this.sfxGain.gain.value = this.sfxVolume;
      if (this.ambienceGain) this.ambienceGain.gain.value = this.ambienceVolume;
    }

    setVolumes({ master, sfx, ambience } = {}) {
      if (typeof master === 'number') this.masterVolume = master;
      if (typeof sfx === 'number') this.sfxVolume = sfx;
      if (typeof ambience === 'number') this.ambienceVolume = ambience;
      this.applyVolumes();
    }

    getVolumes() {
      return {
        master: this.masterVolume,
        sfx: this.sfxVolume,
        ambience: this.ambienceVolume
      };
    }

    getOutputNode(channel = 'sfx') {
      if (channel === 'ambience' && this.ambienceGain) return this.ambienceGain;
      if (this.sfxGain) return this.sfxGain;
      return this.ctx ? this.ctx.destination : null;
    }

    preloadAll() {
      if (typeof fetch !== 'function') return;
      const keys = Object.keys(SAMPLE_MANIFEST);
      for (let i = 0; i < keys.length; i++) {
        this.loadSample(keys[i]);
      }
    }

    loadSample(key) {
      const spec = SAMPLE_MANIFEST[key];
      if (!spec || this.buffers[key] || this.loading[key]) return;
      if (typeof fetch !== 'function') return;
      this.loading[key] = fetch(spec.url)
        .then((res) => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.arrayBuffer();
        })
        .then((arr) => {
          if (!this.ctx) return null;
          return new Promise((resolve, reject) => {
            this.ctx.decodeAudioData(arr, resolve, reject);
          });
        })
        .then((audioBuf) => {
          if (audioBuf) {
            this.buffers[key] = audioBuf;
          }
        })
        .catch(() => {})
        .finally(() => {
          delete this.loading[key];
        });
    }

    playSample(key, opts = {}) {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const spec = SAMPLE_MANIFEST[key];
      const buf = this.buffers[key];
      if (!spec || !buf) {
        this.loadSample(key);
        return false;
      }

      const now = ctx.currentTime + (opts.delay || 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const baseRate = opts.rate || spec.rate || 1.0;
      const jitter = spec.pitchJitter || 0;
      const rate = baseRate * (1 + (Math.random() * 2 - 1) * jitter);
      src.playbackRate.setValueAtTime(Math.max(0.5, Math.min(2.0, rate)), now);

      const gain = ctx.createGain();
      const peakGain = (opts.gain !== undefined ? opts.gain : spec.gain) || 0.4;
      const offset = Math.min(Math.max(0, opts.offset !== undefined ? opts.offset : (spec.offset || 0)), Math.max(0, buf.duration - 0.05));
      const availDur = Math.max(0.05, (buf.duration - offset) / rate);
      const playDur = Math.min(availDur, opts.maxDur || spec.maxDur || availDur);
      const fadeOut = Math.min(0.12, playDur * 0.35);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
      if (playDur > fadeOut + 0.02) {
        gain.gain.setValueAtTime(peakGain, now + playDur - fadeOut);
      }
      gain.gain.exponentialRampToValueAtTime(0.0008, now + playDur);

      src.connect(gain);
      gain.connect(this.getOutputNode(opts.channel || 'sfx'));
      src.start(now, offset, playDur + 0.02);
      return true;
    }

    getNoiseBuffer(ctx) {
      if (this.noiseBuffer) return this.noiseBuffer;
      const sr = ctx.sampleRate || 44100;
      const len = sr * 2;
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      // Pink-ish noise (mais quente e orgânico que white noise puro)
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
      this.noiseBuffer = buf;
      return buf;
    }

    noiseBurst(duration = 0.12, filterType = 'bandpass', freq = 800, Q = 1.5, gainVal = 0.12, endFreq = null, delay = 0, channel = 'sfx') {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      filter.Q.setValueAtTime(Q, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.015, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputNode(channel));
      const maxOffset = Math.max(0, src.buffer.duration - duration - 0.05);
      src.start(now, Math.random() * maxOffset, duration + 0.02);
    }

    startCozyAmbience() {
      if (this.ambienceStarted || typeof window === 'undefined') return;
      this.ambienceStarted = true;
      // Passarinhos suaves e brisa ocasional ao fundo
      this.ambienceTimer = setInterval(() => {
        if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
        const r = Math.random();
        if (r < 0.45) {
          this.playBirdChirp();
        } else if (r < 0.70) {
          // Brisa suave nas folhas
          this.noiseBurst(1.4, 'bandpass', 520, 2.2, 0.018, 380, 0, 'ambience');
        }
      }, 6500);
    }

    playBirdChirp() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const base = 1850 + Math.random() * 650;
      const notes = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < notes; i++) {
        const d = i * (0.11 + Math.random() * 0.04);
        const f1 = base * (1 + (Math.random() * 0.18 - 0.06));
        const f2 = f1 * (1.18 + Math.random() * 0.14);
        this.tone(f1, 0.075, 'sine', 0.018, f2, d, 'ambience');
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      this.applyVolumes();
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch (_) {}
      return this.muted;
    }

    setMuted(flag) {
      this.muted = !!flag;
      this.applyVolumes();
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch (_) {}
      return this.muted;
    }

    tone(freq, duration, type = 'triangle', gainVal = 0.08, endFreq = null, delay = 0, channel = 'sfx') {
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
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.01, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(gain);
      gain.connect(this.getOutputNode(channel));
      osc.start(now);
      osc.stop(now + duration + 0.015);
    }

    playTill() {
      this.playSample('till');
      // Camada tátil de terra revolvida (impacto grave + grãos de terra)
      this.tone(135, 0.08, 'triangle', 0.08, 62);
      this.noiseBurst(0.11, 'bandpass', 620, 1.2, 0.11, 260, 0.01);
    }

    playWater() {
      this.playSample('water');
      // Chuvisco suave de regador + gotículas ressonantes
      this.noiseBurst(0.22, 'bandpass', 1350, 1.8, 0.09, 900);
      this.tone(520, 0.06, 'sine', 0.035, 780, 0.03);
      this.tone(640, 0.07, 'sine', 0.03, 920, 0.09);
    }

    playPlant() {
      this.playSample('plant');
      // Semente entrando na terra fofa
      this.noiseBurst(0.08, 'lowpass', 900, 1.0, 0.09, 420);
      this.tone(310, 0.06, 'sine', 0.055, 470, 0.02);
    }

    playHarvest() {
      if (!this.playSample('harvest')) {
        this.noiseBurst(0.07, 'bandpass', 1100, 1.5, 0.08, 1600);
      }
      // "Pop" orgânico de arrancar + brilho suave
      this.tone(440, 0.065, 'triangle', 0.06, 660);
      this.tone(660, 0.09, 'sine', 0.05, 880, 0.045);
    }

    playChop() {
      if (!this.playSample('chop')) {
        this.noiseBurst(0.07, 'bandpass', 720, 2.0, 0.14, 320);
      }
      // Batida seca de machado na madeira
      this.tone(155, 0.075, 'triangle', 0.09, 68);
    }

    playMine() {
      if (!this.playSample('mine')) {
        this.noiseBurst(0.06, 'highpass', 1800, 2.5, 0.09, 900);
      }
      // Tilintar de picareta na rocha
      this.tone(1180, 0.07, 'triangle', 0.05, 720);
      this.tone(1760, 0.09, 'sine', 0.035, 1420, 0.01);
    }

    playCoin() {
      this.playSample('coin');
      // Moedas douradas tilintando
      this.tone(1046.5, 0.07, 'sine', 0.055);
      this.tone(1318.5, 0.14, 'sine', 0.065, null, 0.06);
    }

    playEat() {
      if (!this.playSample('eat')) {
        this.noiseBurst(0.08, 'bandpass', 1200, 1.4, 0.11, 700);
        this.noiseBurst(0.08, 'bandpass', 1050, 1.4, 0.09, 650, 0.11);
      }
      this.tone(360, 0.06, 'sine', 0.045, 480);
      this.tone(460, 0.08, 'sine', 0.04, 600, 0.09);
    }

    playSplash() {
      if (!this.playSample('splash')) {
        this.noiseBurst(0.24, 'bandpass', 950, 1.3, 0.14, 380);
      }
      this.tone(290, 0.11, 'sine', 0.055, 125);
      this.tone(520, 0.08, 'triangle', 0.03, 260, 0.04);
    }

    playFishCast() {
      // Zunido da linha de pesca cortando o ar + plop na água
      this.noiseBurst(0.14, 'bandpass', 1600, 2.2, 0.08, 650);
      this.tone(310, 0.12, 'sine', 0.05, 620);
      this.playSample('water', { delay: 0.13, gain: 0.25, maxDur: 0.28 });
      this.tone(210, 0.09, 'sine', 0.055, 125, 0.13);
    }

    playFishBite() {
      // Boia afundando + alerta vibrante
      this.playSample('water', { gain: 0.30, maxDur: 0.25, rate: 0.95 });
      this.tone(784, 0.08, 'triangle', 0.09);
      this.tone(1046.5, 0.11, 'triangle', 0.095, null, 0.075);
    }

    playFishCatch() {
      this.playSample('splash', { gain: 0.32, maxDur: 0.45 });
      // Fanfarra curta e aconchegante de captura
      this.tone(523.25, 0.09, 'triangle', 0.075);
      this.tone(659.25, 0.09, 'triangle', 0.075, null, 0.08);
      this.tone(783.99, 0.12, 'triangle', 0.08, null, 0.16);
      this.tone(1046.5, 0.20, 'sine', 0.07, null, 0.24);
    }

    playMorning() {
      this.playSample('morning');
      // Acorde pastoral suave de amanhecer (Sol Maior com 9ª)
      this.tone(392.00, 0.28, 'sine', 0.045);
      this.tone(493.88, 0.28, 'sine', 0.045, null, 0.09);
      this.tone(587.33, 0.34, 'sine', 0.05, null, 0.18);
      this.tone(783.99, 0.42, 'sine', 0.045, null, 0.27);
    }

    playClick() {
      // Clique suave de madeira/interface cozy (sem bip estridente)
      this.tone(540, 0.028, 'sine', 0.045, 380);
      this.noiseBurst(0.018, 'bandpass', 1400, 2.0, 0.025);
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

    playCartLoad() {
      this.tone(220, 0.065, 'triangle', 0.08, 130);
      this.noiseBurst(0.035, 'bandpass', 720, 1.8, 0.03);
    }

    // Cavalo: relincho caloroso, galope/trote rítmico e trava de couro da atrelagem
    playHorseNeigh() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [
        [520, 690, 0.09, 0.00],
        [680, 590, 0.08, 0.08],
        [610, 490, 0.09, 0.15],
        [510, 390, 0.11, 0.23],
        [400, 290, 0.14, 0.33]
      ];
      for (const [f0, f1, dur, d] of notes) {
        this.tone(f0, dur, 'sawtooth', 0.036, f1, d);
        this.tone(f0 * 1.48, dur * 0.9, 'triangle', 0.022, f1 * 1.42, d);
      }
      this.noiseBurst(0.32, 'bandpass', 1250, 3.0, 0.028, 720, 0.04);
    }

    playHorseHoof(gallop = false) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const gain = gallop ? 0.085 : 0.055;
      const f = (gallop ? 150 : 125) + Math.random() * 28;
      this.tone(f, 0.045, 'triangle', gain, 52);
      this.noiseBurst(0.038, 'bandpass', gallop ? 920 : 680, 1.6, gain * 0.65, 340);
    }

    playHorseHitch(attached = true) {
      if (attached) {
        this.tone(190, 0.07, 'triangle', 0.08, 280);
        this.tone(360, 0.08, 'triangle', 0.06, 480, 0.055);
      } else {
        this.tone(320, 0.07, 'triangle', 0.07, 170);
        this.tone(160, 0.09, 'triangle', 0.06, 95, 0.05);
      }
    }

    playAnimalSound(species, volumeScale = 1.0) {
      const s = Math.max(0.12, Math.min(1.3, Number(volumeScale) || 1.0));
      const spec = SAMPLE_MANIFEST[species];
      const sampleOpts = spec ? { gain: spec.gain * s } : {};
      if (species === 'chicken') {
        if (this.playSample('chicken', sampleOpts)) return;
        this.tone(680, 0.06, 'triangle', 0.07 * s, 840);
        this.tone(720, 0.07, 'triangle', 0.07 * s, 560, 0.08);
      } else if (species === 'duck') {
        if (this.playSample('duck', sampleOpts)) return;
        this.tone(360, 0.09, 'sawtooth', 0.05 * s, 290);
        this.tone(380, 0.11, 'sawtooth', 0.05 * s, 270, 0.12);
      } else if (species === 'cow') {
        if (this.playSample('cow', sampleOpts)) return;
        this.tone(145, 0.28, 'sawtooth', 0.055 * s, 115);
        this.tone(130, 0.22, 'triangle', 0.045 * s, 110, 0.12);
      } else if (species === 'pig') {
        if (this.playSample('pig', sampleOpts)) return;
        this.tone(240, 0.08, 'sawtooth', 0.05 * s, 320);
        this.tone(210, 0.09, 'triangle', 0.06 * s, 280, 0.09);
      } else if (species === 'sheep') {
        if (this.playSample('sheep', sampleOpts)) return;
        this.tone(360, 0.14, 'triangle', 0.06 * s, 390);
        this.tone(340, 0.14, 'triangle', 0.05 * s, 310, 0.10);
      } else {
        this.playEat();
      }
    }
  }

  root.ValeDourado = root.ValeDourado || {};
  root.ValeDourado.AUDIO = new SoundEngine();
})(window);
