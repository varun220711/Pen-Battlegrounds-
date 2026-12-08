const ASSET_PATHS = {
  officePen: '/assets/aistudio/sfxmint-office-pen-52_10dc17c1.mp3',
  woodSlide: '/assets/aistudio/Plastic_Pen_Wood_Slide_-_sfxfree.com_6224d142.mp3',
  penToss: '/assets/aistudio/freesound_community-tossing-pen-down-78369_1b0c58c5.mp3',
} as const;

type AssetKey = keyof typeof ASSET_PATHS;

interface AudioSlice {
  start: number;
  dur: number;
}

const OFFICE_PEN_SLICES: AudioSlice[] = [
  { start: 0.004, dur: 0.12 },
  { start: 1.08, dur: 0.14 },
  { start: 2.03, dur: 0.16 },
];

const WOOD_SLIDE_SLICE: AudioSlice = { start: 2.85, dur: 0.36 };

const PEN_HIT_SLICES: AudioSlice[] = [
  { start: 3.73, dur: 0.22 },
  { start: 11.76, dur: 0.20 },
  { start: 19.33, dur: 0.16 },
  { start: 20.79, dur: 0.18 },
  { start: 22.21, dur: 0.18 },
];

const PEN_HEAVY_HIT_SLICE: AudioSlice = { start: 14.68, dur: 0.22 };

const WALL_BOUNCE_SLICES: AudioSlice[] = [
  { start: 5.53, dur: 0.16 },
  { start: 16.46, dur: 0.17 },
  { start: 17.73, dur: 0.15 },
];

const FLOOR_CLATTER_SLICES: AudioSlice[] = [
  { start: 23.73, dur: 0.30 },
  { start: 7.81, dur: 0.36 },
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientChirpTimer: number | null = null;
  private muted = false;
  private ambientEnabled = true;

  private rawCache = new Map<AssetKey, Promise<ArrayBuffer | null>>();
  private buffers = new Map<AssetKey, AudioBuffer>();
  private decodePromises = new Map<AssetKey, Promise<AudioBuffer | null>>();

  private introBeatNodes: AudioBufferSourceNode[] = [];
  private sliceCursor = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      this.warmFetch();
      const unlock = () => {
        this.ensureContext();
        this.preloadAll();
        if (this.ambientEnabled && !this.muted) {
          this.startAmbientClassroom();
        }
      };
      window.addEventListener('pointerdown', unlock, { once: true, passive: true });
      window.addEventListener('keydown', unlock, { once: true, passive: true });
    }
  }

  private warmFetch() {
    (Object.keys(ASSET_PATHS) as AssetKey[]).forEach((key) => {
      if (!this.rawCache.has(key)) {
        const p = fetch(ASSET_PATHS[key])
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .catch(() => null);
        this.rawCache.set(key, p);
      }
    });
  }

  public preloadAll() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    (Object.keys(ASSET_PATHS) as AssetKey[]).forEach((key) => {
      void this.loadBuffer(key);
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1;
        this.sfxGain.connect(this.masterGain);

        this.ambientGain = this.ctx.createGain();
        this.ambientGain.gain.value = this.ambientEnabled && !this.muted ? 0.16 : 0;
        this.ambientGain.connect(this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async loadBuffer(key: AssetKey): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) return cached;

    const existing = this.decodePromises.get(key);
    if (existing) return existing;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    this.warmFetch();
    const promise = (async () => {
      try {
        const raw = await this.rawCache.get(key);
        if (!raw) return null;
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.buffers.set(key, decoded);
        return decoded;
      } catch {
        return null;
      }
    })();
    this.decodePromises.set(key, promise);
    return promise;
  }

  private playSlice(
    key: AssetKey,
    slice: AudioSlice,
    options: {
      delaySec?: number;
      volume?: number;
      rate?: number;
      trackAsIntro?: boolean;
    } = {}
  ): boolean {
    if (this.muted) return true;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return false;
    const buf = this.buffers.get(key);
    if (!buf) {
      void this.loadBuffer(key);
      return false;
    }

    const when = ctx.currentTime + Math.max(0, options.delaySec ?? 0);
    const offset = Math.max(0, Math.min(buf.duration - 0.02, slice.start));
    const dur = Math.max(0.02, Math.min(slice.dur, buf.duration - offset));

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(options.rate ?? 1, when);

    const gain = ctx.createGain();
    const vol = Math.max(0.01, options.volume ?? 0.7);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.006);
    gain.gain.setValueAtTime(vol, Math.max(when + 0.008, when + dur - 0.025));
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);

    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start(when, offset, dur);

    if (options.trackAsIntro) {
      this.introBeatNodes.push(src);
      src.onended = () => {
        this.introBeatNodes = this.introBeatNodes.filter((n) => n !== src);
      };
    }
    return true;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.03);
    }
    if (this.ctx && this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        !muted && this.ambientEnabled ? 0.16 : 0,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAmbientEnabled(enabled: boolean) {
    this.ambientEnabled = enabled;
    const ctx = this.ensureContext();
    if (enabled && !this.muted) {
      this.startAmbientClassroom();
    } else if (!enabled) {
      this.stopAmbientClassroom();
    }
    if (ctx && this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        enabled && !this.muted ? 0.16 : 0,
        ctx.currentTime,
        0.12
      );
    }
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public startAmbientClassroom() {
    if (!this.ambientEnabled || this.ambientSource) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientGain) return;

    // Gentle filtered room tone (warm sunlit classroom air, soft breeze outside windows)
    const length = ctx.sampleRate * 3;
    const noiseBuf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.028 * white) / 1.028;
      data[i] = lastOut * 1.45;
    }

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.55;

    src.connect(filter);
    filter.connect(this.ambientGain);
    src.start();
    this.ambientSource = src;

    // Subtle occasional distant chalk tap or window bird note while unmuted
    if (typeof window !== 'undefined' && this.ambientChirpTimer === null) {
      this.ambientChirpTimer = window.setInterval(() => {
        if (this.muted || !this.ambientEnabled || !this.ctx || !this.ambientGain) return;
        if (Math.random() > 0.55) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        const base = 1850 + Math.random() * 650;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.065);
        osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.13);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.045, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.ambientGain);
        osc.start(now);
        osc.stop(now + 0.15);
      }, 4800);
    }
  }

  public stopAmbientClassroom() {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
        this.ambientSource.disconnect();
      } catch {
        // Ignore
      }
      this.ambientSource = null;
    }
    if (typeof window !== 'undefined' && this.ambientChirpTimer !== null) {
      clearInterval(this.ambientChirpTimer);
      this.ambientChirpTimer = null;
    }
  }

  public cancelRoundIntroSfx() {
    this.introBeatNodes.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
    });
    this.introBeatNodes = [];
  }

  /**
   * Beat-synced pen SFX matching the 2.65s 2-pen camera intro:
   * - 0.04s: Pen 1 drop/settle clack
   * - 1.25s: Pen 2 camera cut clack + click
   * - 2.48s: Subtle wood slide settle before control unlocks
   */
  public playRoundDeclaration(_roundNum: number) {
    this.ensureContext();
    this.preloadAll();
    this.cancelRoundIntroSfx();
    if (this.muted) return;

    this.playSlice('penToss', PEN_HIT_SLICES[0], {
      delaySec: 0.04,
      volume: 0.62,
      rate: 1.0,
      trackAsIntro: true,
    });

    this.playSlice('penToss', PEN_HIT_SLICES[1], {
      delaySec: 1.25,
      volume: 0.78,
      rate: 0.96,
      trackAsIntro: true,
    });
    this.playSlice('officePen', OFFICE_PEN_SLICES[1], {
      delaySec: 1.25,
      volume: 0.58,
      rate: 1.04,
      trackAsIntro: true,
    });

    this.playSlice('woodSlide', WOOD_SLIDE_SLICE, {
      delaySec: 2.48,
      volume: 0.34,
      rate: 1.15,
      trackAsIntro: true,
    });
  }

  public playClick() {
    const slice = OFFICE_PEN_SLICES[this.sliceCursor++ % OFFICE_PEN_SLICES.length];
    const played = this.playSlice('officePen', slice, {
      volume: 0.55,
      rate: 0.98 + Math.random() * 0.08,
    });
    if (played) return;

    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playFlick(power: number) {
    const clamped = Math.max(0.15, Math.min(1, power));
    const clickSlice = OFFICE_PEN_SLICES[this.sliceCursor++ % OFFICE_PEN_SLICES.length];

    const playedClick = this.playSlice('officePen', clickSlice, {
      volume: 0.42 + clamped * 0.48,
      rate: 0.92 + clamped * 0.22,
    });
    const playedSlide = this.playSlice('woodSlide', WOOD_SLIDE_SLICE, {
      delaySec: 0.015,
      volume: 0.34 + clamped * 0.62,
      rate: 0.88 + clamped * 0.34,
    });

    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;

    if (!playedClick || !playedSlide) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340 + clamped * 260, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.075);
      gain.gain.setValueAtTime(0.16 * clamped + 0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.085);
    }
  }

  public playPenHit(intensity: number) {
    const vol = Math.min(1, Math.max(0.14, intensity));
    const slice =
      vol > 0.58
        ? PEN_HEAVY_HIT_SLICE
        : PEN_HIT_SLICES[this.sliceCursor++ % PEN_HIT_SLICES.length];

    const played = this.playSlice('penToss', slice, {
      volume: 0.4 + vol * 0.72,
      rate: 0.92 + Math.random() * 0.16,
    });
    if (played) return;

    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const freqs = [1180 + Math.random() * 140, 2150 + Math.random() * 220];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + 0.06);
      gain.gain.setValueAtTime((idx === 0 ? 0.22 : 0.12) * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now);
      osc.stop(now + 0.07);
    });
  }

  public playWallBounce(intensity: number) {
    const vol = Math.min(0.9, Math.max(0.12, intensity));
    const slice = WALL_BOUNCE_SLICES[this.sliceCursor++ % WALL_BOUNCE_SLICES.length];
    const played = this.playSlice('penToss', slice, {
      volume: 0.35 + vol * 0.55,
      rate: 0.88 + Math.random() * 0.14,
    });
    if (played) return;

    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    gain.gain.setValueAtTime(0.2 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playFallOff() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    this.playSlice('woodSlide', WOOD_SLIDE_SLICE, {
      volume: 0.42,
      rate: 1.12,
    });

    const floorSlice =
      FLOOR_CLATTER_SLICES[this.sliceCursor++ % FLOOR_CLATTER_SLICES.length];
    const playedClatter = this.playSlice('penToss', floorSlice, {
      delaySec: 0.24,
      volume: 0.85,
      rate: 0.94,
    });

    if (!playedClatter) {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.34);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  public playRoundWin() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playSchoolBell() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;

    const now = ctx.currentTime;
    const strikes = [0, 0.22];
    strikes.forEach((offset) => {
      const t = now + offset;
      [1180, 2360, 3540].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        const peak = idx === 0 ? 0.11 : idx === 1 ? 0.06 : 0.025;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(t);
        osc.stop(t + 0.44);
      });
    });
  }

  public playSlowMoWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playRoundLose() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || !this.sfxGain) return;

    const now = ctx.currentTime;
    const notes = [392.0, 349.23, 293.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }
}

export const soundEngine = new SoundEngine();
