import { useGamesStore } from './store';

const PENTATONIC_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

/**
 * Studio-grade procedural Web Audio foley engine.
 * Zero buzzy sawtooth/square oscillators — uses stereo Pink/Brown noise beds,
 * resonant wood filters, airy convolution reverb, and acoustic marimba bars.
 */
class SoundFX {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private wetBus: GainNode | null = null;

  private pinkNoiseBuf: AudioBuffer | null = null;
  private brownNoiseBuf: AudioBuffer | null = null;

  // Continuous foley beds
  private bedsStarted = false;
  private rollLowGain: GainNode | null = null;
  private rollLowFilter: BiquadFilterNode | null = null;
  private rollWoodGain: GainNode | null = null;
  private rollWoodFilter: BiquadFilterNode | null = null;
  private wallGain: GainNode | null = null;
  private wallFilter: BiquadFilterNode | null = null;
  private chargeGain: GainNode | null = null;
  private chargeFilter: BiquadFilterNode | null = null;

  private getEffectiveVolume(): number {
    const { muted, volume } = useGamesStore.getState();
    return muted ? 0 : volume;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.setupGraph(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.syncMasterGain();
    } catch {
      // Ignore restricted autoplay environments
    }
  }

  private setupGraph(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.getEffectiveVolume();
    this.masterGain.connect(ctx.destination);

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(this.masterGain);

    // Subtle airy stereo convolution reverb (0.55s exponential decay)
    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = this.createImpulseResponse(ctx, 0.55, 2.8);
    this.wetBus = ctx.createGain();
    this.wetBus.gain.value = 0.24;
    this.reverbNode.connect(this.wetBus);
    this.wetBus.connect(this.masterGain);

    // Pre-generate seamless stereo noise beds
    this.pinkNoiseBuf = this.createPinkNoiseBuffer(ctx, 2.0);
    this.brownNoiseBuf = this.createBrownNoiseBuffer(ctx, 2.0);
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.getEffectiveVolume(), this.ctx.currentTime, 0.03);
  }

  private createImpulseResponse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Soft low-passed tail for natural wooden sky-deck air
        lp = lp * 0.65 + white * 0.35;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private createBrownNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.032 * white) / 1.032;
        out[i] = Math.max(-1, Math.min(1, last * 2.4));
      }
    }
    return buffer;
  }

  private ensureRunning(): AudioContext | null {
    if (!this.ctx || !this.dryBus || !this.reverbNode || this.ctx.state !== 'running') return null;
    this.syncMasterGain();
    if (this.getEffectiveVolume() <= 0) return null;
    return this.ctx;
  }

  private ensureContinuousBeds(ctx: AudioContext): void {
    if (this.bedsStarted || !this.pinkNoiseBuf || !this.brownNoiseBuf || !this.dryBus) return;
    this.bedsStarted = true;

    // 1. Low hollow wooden wheel rumble (brown noise)
    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = this.brownNoiseBuf;
    brownSrc.loop = true;
    this.rollLowFilter = ctx.createBiquadFilter();
    this.rollLowFilter.type = 'bandpass';
    this.rollLowFilter.frequency.value = 120;
    this.rollLowFilter.Q.value = 1.1;
    this.rollLowGain = ctx.createGain();
    this.rollLowGain.gain.value = 0;
    brownSrc.connect(this.rollLowFilter);
    this.rollLowFilter.connect(this.rollLowGain);
    this.rollLowGain.connect(this.dryBus);
    brownSrc.start();

    // 2. Crisp wood-grain tire friction texture (pink noise)
    const woodSrc = ctx.createBufferSource();
    woodSrc.buffer = this.pinkNoiseBuf;
    woodSrc.loop = true;
    this.rollWoodFilter = ctx.createBiquadFilter();
    this.rollWoodFilter.type = 'bandpass';
    this.rollWoodFilter.frequency.value = 460;
    this.rollWoodFilter.Q.value = 0.85;
    this.rollWoodGain = ctx.createGain();
    this.rollWoodGain.gain.value = 0;
    woodSrc.connect(this.rollWoodFilter);
    this.rollWoodFilter.connect(this.rollWoodGain);
    this.rollWoodGain.connect(this.dryBus);
    woodSrc.start();

    // 3. Wall-ride airy timber scrape bed
    const wallSrc = ctx.createBufferSource();
    wallSrc.buffer = this.pinkNoiseBuf;
    wallSrc.loop = true;
    this.wallFilter = ctx.createBiquadFilter();
    this.wallFilter.type = 'bandpass';
    this.wallFilter.frequency.value = 1050;
    this.wallFilter.Q.value = 1.35;
    this.wallGain = ctx.createGain();
    this.wallGain.gain.value = 0;
    wallSrc.connect(this.wallFilter);
    this.wallFilter.connect(this.wallGain);
    this.wallGain.connect(this.dryBus);
    if (this.reverbNode) this.wallGain.connect(this.reverbNode);
    wallSrc.start();

    // 4. Smooth jump-charge wind/cloth tension swell (zero beeps!)
    const chargeSrc = ctx.createBufferSource();
    chargeSrc.buffer = this.pinkNoiseBuf;
    chargeSrc.loop = true;
    this.chargeFilter = ctx.createBiquadFilter();
    this.chargeFilter.type = 'bandpass';
    this.chargeFilter.frequency.value = 240;
    this.chargeFilter.Q.value = 1.8;
    this.chargeGain = ctx.createGain();
    this.chargeGain.gain.value = 0;
    chargeSrc.connect(this.chargeFilter);
    this.chargeFilter.connect(this.chargeGain);
    this.chargeGain.connect(this.dryBus);
    chargeSrc.start();
  }

  public updateRollSound(speed: number, grounded: boolean, wallRiding: boolean): void {
    const ctx = this.ensureRunning();
    if (!ctx) {
      this.stopRollSound();
      return;
    }
    this.ensureContinuousBeds(ctx);
    const now = ctx.currentTime;
    const speedNorm = Math.min(1.2, Math.max(0, speed / 15));

    if (grounded && !wallRiding && speed > 0.35) {
      this.rollLowFilter?.frequency.setTargetAtTime(88 + speedNorm * 95, now, 0.06);
      this.rollLowGain?.gain.setTargetAtTime(0.24 * Math.min(1, speedNorm), now, 0.06);
      this.rollWoodFilter?.frequency.setTargetAtTime(340 + speedNorm * 280, now, 0.06);
      this.rollWoodGain?.gain.setTargetAtTime(0.085 * Math.min(1, speedNorm), now, 0.06);
      this.wallGain?.gain.setTargetAtTime(0, now, 0.06);
    } else if (wallRiding && speed > 0.5) {
      this.rollLowGain?.gain.setTargetAtTime(0.1 * Math.min(1, speedNorm), now, 0.05);
      this.rollWoodGain?.gain.setTargetAtTime(0.05 * Math.min(1, speedNorm), now, 0.05);
      this.wallFilter?.frequency.setTargetAtTime(820 + speedNorm * 680, now, 0.05);
      this.wallGain?.gain.setTargetAtTime(0.18 * Math.min(1, speedNorm), now, 0.05);
    } else {
      this.rollLowGain?.gain.setTargetAtTime(0, now, 0.06);
      this.rollWoodGain?.gain.setTargetAtTime(0, now, 0.06);
      this.wallGain?.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  public updateChargeSound(charge: number): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    this.ensureContinuousBeds(ctx);
    const now = ctx.currentTime;
    if (charge > 0.02) {
      const c = Math.min(1, charge);
      this.chargeFilter?.frequency.setTargetAtTime(210 + c * 560, now, 0.04);
      this.chargeGain?.gain.setTargetAtTime(0.095 * c, now, 0.04);
    } else {
      this.chargeGain?.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  public stopRollSound(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.rollLowGain?.gain.setTargetAtTime(0, now, 0.04);
      this.rollWoodGain?.gain.setTargetAtTime(0, now, 0.04);
      this.wallGain?.gain.setTargetAtTime(0, now, 0.04);
      this.chargeGain?.gain.setTargetAtTime(0, now, 0.03);
    } catch {
      // ignore
    }
  }

  /** Subtle distance-synced oak plank seam micro-tap */
  public playPlankTick(speedNorm: number): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    const s = Math.max(0.25, Math.min(1.0, speedNorm));

    // Tiny resonant wood knock sine
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const baseFreq = 260 + Math.random() * 115;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + 0.024);
    g.gain.setValueAtTime(0.05 * s, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.032);

    // Soft filtered transient tap
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680 + Math.random() * 280;
    bp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.075 * s, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.dryBus);
    src.start(now, Math.random() * 1.4, 0.028);
  }

  /** Warm hollow oak knock / landing thud */
  public playWoodThud(intensity = 1.0): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.reverbNode || !this.brownNoiseBuf) return;
    const now = ctx.currentTime;
    const k = Math.max(0.3, Math.min(1.4, intensity));

    // Two damped wooden cavity body modes
    for (const [freq, endFreq, dur, amp] of [
      [102, 54, 0.14, 0.28 * k],
      [225, 132, 0.075, 0.12 * k],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);
      osc.connect(g);
      g.connect(this.dryBus);
      g.connect(this.reverbNode);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    // Short muffled wooden thump burst
    const src = ctx.createBufferSource();
    src.buffer = this.brownNoiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.08);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24 * k, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.dryBus);
    src.start(now, Math.random() * 1.2, 0.095);
  }

  /** Comedic realistic cheese-wheel flop onto oak planks (no harsh siren!) */
  public playTipOver(): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.pinkNoiseBuf) return;
    this.playWoodThud(1.15);

    // Two diminishing settle clacks as the heavy wheel wobbles flat on oak
    [0.12, 0.23].forEach((delay, idx) => {
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const freq = idx === 0 ? 156 : 194;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.56, t + 0.065);
      g.gain.setValueAtTime(idx === 0 ? 0.14 : 0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(g);
      g.connect(this.dryBus!);
      osc.start(t);
      osc.stop(t + 0.085);
    });

    // Brief soft plush-mouse puff
    const puff = ctx.createBufferSource();
    puff.buffer = this.pinkNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, ctx.currentTime + 0.04);
    bp.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.18);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.11, ctx.currentTime + 0.04);
    pg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    puff.connect(bp);
    bp.connect(pg);
    pg.connect(this.dryBus);
    puff.start(ctx.currentTime + 0.04, Math.random(), 0.2);
  }

  /** Soft wooden push-off thud + airy upward whoosh */
  public playJump(charge: number): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.reverbNode || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    const c = Math.max(0, Math.min(1, charge));

    // Soft hollow takeoff thump
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 + c * 28, now);
    osc.frequency.exponentialRampToValueAtTime(56, now + 0.085);
    g.gain.setValueAtTime(0.18 + c * 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.11);

    // Airy cloth/wind lift whoosh
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(1180 + c * 320, now + 0.15);
    bp.Q.value = 1.25;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.001, now);
    wg.gain.linearRampToValueAtTime(0.15 + c * 0.06, now + 0.035);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(bp);
    bp.connect(wg);
    wg.connect(this.dryBus);
    wg.connect(this.reverbNode);
    src.start(now, Math.random() * 1.1, 0.22);
  }

  public playWallAttach(): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    this.playWoodThud(0.5);
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, now);
    bp.frequency.exponentialRampToValueAtTime(640, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    src.start(now, Math.random() * 1.1, 0.14);
  }

  public playBoost(): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.reverbNode || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    // Warm wind gust
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.26);
    bp.Q.value = 1.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbNode);
    src.start(now, Math.random(), 0.36);

    // Subtle warm harmonic shimmer
    this.playMarimbaNote(ctx, 523.25, now, 0.1);
    this.playMarimbaNote(ctx, 783.99, now + 0.05, 0.08);
  }

  private playMarimbaNote(ctx: AudioContext, freq: number, startTime: number, amp = 0.2): void {
    if (!this.dryBus || !this.reverbNode) return;
    // Fundamental wooden bar tone
    const fOsc = ctx.createOscillator();
    const fGain = ctx.createGain();
    fOsc.type = 'sine';
    fOsc.frequency.setValueAtTime(freq, startTime);
    fGain.gain.setValueAtTime(0.0001, startTime);
    fGain.gain.linearRampToValueAtTime(amp, startTime + 0.004);
    fGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.42);
    fOsc.connect(fGain);
    fGain.connect(this.dryBus);
    fGain.connect(this.reverbNode);
    fOsc.start(startTime);
    fOsc.stop(startTime + 0.44);

    // Characteristic marimba 4x wooden overtone (very short crisp decay)
    const oOsc = ctx.createOscillator();
    const oGain = ctx.createGain();
    oOsc.type = 'sine';
    oOsc.frequency.setValueAtTime(freq * 3.98, startTime);
    oGain.gain.setValueAtTime(0.0001, startTime);
    oGain.gain.linearRampToValueAtTime(amp * 0.24, startTime + 0.002);
    oGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.052);
    oOsc.connect(oGain);
    oGain.connect(this.dryBus);
    oGain.connect(this.reverbNode);
    oOsc.start(startTime);
    oOsc.stop(startTime + 0.06);
  }

  /** Ascending warm acoustic marimba note when picking up cheese wedges */
  public playCheesePickup(comboIndex = 0): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const freq = PENTATONIC_SCALE[Math.max(0, comboIndex) % PENTATONIC_SCALE.length];
    this.playMarimbaNote(ctx, freq, ctx.currentTime, 0.22);
    this.playMarimbaNote(ctx, freq * 1.5, ctx.currentTime + 0.045, 0.09);
  }

  public playCheckpoint(): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 523.25, now, 0.2);
    this.playMarimbaNote(ctx, 783.99, now + 0.09, 0.22);
  }

  public playSqueak(): void {
    this.playTipOver();
  }

  public playSplash(): void {
    const ctx = this.ensureRunning();
    if (!ctx || !this.dryBus || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.36);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.dryBus);
    src.start(now, Math.random(), 0.4);
  }

  public playLevelClear(): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.085, i === notes.length - 1 ? 0.24 : 0.17);
    });
  }
}

export const soundFX = new SoundFX();
