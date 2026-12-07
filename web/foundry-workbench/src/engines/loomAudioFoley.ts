export type ReplicaSoundHint = 'SGN' | 'TYO' | 'SFO';

export interface LoomAudioFoleyOptions {
  readonly audioContextFactory?: (() => AudioContext | null) | null;
  readonly attachGlobalListeners?: boolean;
  readonly masterVolume?: number;
}

export interface LoomAudioSnapshot {
  readonly enabled: boolean;
  readonly supported: boolean;
  readonly contextCreated: boolean;
  readonly silenced: boolean;
  readonly disposed: boolean;
}

const REPLICA_CLICK_HZ: Record<ReplicaSoundHint, number> = {
  SGN: 540,
  TYO: 620,
  SFO: 460,
};

const SHIMMER_NOTES_HZ = [587.33, 739.99, 880.0, 1108.73, 1318.51] as const;
const CONVERGENCE_CHORD_HZ = [146.83, 220.0, 369.99, 554.37, 659.25] as const;
const WAYPOINT_CHIME_HZ = [587.33, 659.25, 739.99, 880.0] as const;

function resolveDefaultAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function buildDeterministicNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.max(256, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Deterministic LCG + one-pole pink/brown smoothing (0 external audio files, 100% CSP-safe)
  let seed = 0x464f554e;
  let smooth = 0;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    smooth = smooth * 0.92 + white * 0.08;
    data[i] = smooth * 2.2;
  }
  return buffer;
}

/**
 * Opt-In Procedural Web Audio CRDT Chronology Loom Studio Foley Synthesizer.
 * - Muted by default (creates ZERO AudioContext until explicitly toggled ON by user gesture).
 * - Zero external audio assets or CDN fetches ($0, 100% CSP-safe).
 * - Auto-silences on `tvt:pause-bg-webgl`, `document.hidden`, scene pause, or `dispose()`.
 * - Safe no-op fallback whenever Web Audio API is unavailable.
 */
export class LoomAudioFoleyEngine {
  private readonly customFactory?: (() => AudioContext | null) | null;
  private readonly masterVolume: number;
  private readonly attachGlobalListeners: boolean;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private roomToneGain: GainNode | null = null;
  private roomNoiseSource: AudioBufferSourceNode | null = null;
  private roomDroneA: OscillatorNode | null = null;
  private roomDroneB: OscillatorNode | null = null;
  private noiseBurstBuffer: AudioBuffer | null = null;

  private enabled = false;
  private modalPaused = false;
  private docHidden = false;
  private scenePaused = false;
  private disposed = false;
  private listenersAttached = false;
  private lastClickMs = 0;
  private lastShimmerMs = 0;
  private lastChordMs = 0;

  public constructor(options: LoomAudioFoleyOptions = {}) {
    this.customFactory = options.audioContextFactory;
    this.attachGlobalListeners = options.attachGlobalListeners ?? true;
    this.masterVolume = Math.max(0.02, Math.min(0.6, options.masterVolume ?? 0.24));

    if (typeof document !== 'undefined') {
      this.docHidden = document.hidden;
    }

    if (this.attachGlobalListeners) {
      this.bindLifecycleListeners();
    }
  }

  public get isSupported(): boolean {
    if (this.customFactory === null) return false;
    if (typeof this.customFactory === 'function') return true;
    return resolveDefaultAudioContextCtor() !== null;
  }

  public get isEnabled(): boolean {
    return this.enabled && !this.disposed;
  }

  public get hasCreatedContext(): boolean {
    return this.ctx !== null;
  }

  public get isSilenced(): boolean {
    return this.disposed || !this.enabled || this.modalPaused || this.docHidden || this.scenePaused;
  }

  public getSnapshot(): LoomAudioSnapshot {
    return {
      enabled: this.isEnabled,
      supported: this.isSupported,
      contextCreated: this.ctx !== null,
      silenced: this.isSilenced,
      disposed: this.disposed,
    };
  }

  public setEnabled(nextEnabled: boolean): boolean {
    if (this.disposed) return false;
    if (!nextEnabled) {
      this.enabled = false;
      this.syncOutputState();
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.ensureRoomTone(ctx);
    this.syncOutputState();
    return true;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public setScenePaused(paused: boolean): void {
    if (this.disposed || this.scenePaused === paused) return;
    this.scenePaused = paused;
    this.syncOutputState();
  }

  public setExternalModalPaused(paused: boolean): void {
    if (this.disposed || this.modalPaused === paused) return;
    this.modalPaused = paused;
    this.syncOutputState();
  }

  public setDocumentHidden(hidden: boolean): void {
    if (this.disposed || this.docHidden === hidden) return;
    this.docHidden = hidden;
    this.syncOutputState();
  }

  /**
   * Tactile horological shuttle escapement / CRDT character-delta weave tick.
   */
  public playKeystrokeClick(replicaHint: ReplicaSoundHint = 'SGN', intensity = 1.0): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    const nowMs = Date.now();
    if (nowMs - this.lastClickMs < 75) return false;
    this.lastClickMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clampedGain = Math.max(0.15, Math.min(1.0, intensity));

    try {
      // 1. Pitched horological escapement shuttle click
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      const baseHz = REPLICA_CLICK_HZ[replicaHint] ?? 540;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseHz * 1.18, now);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.62, now + 0.026);

      oscGain.gain.setValueAtTime(0.0001, now);
      oscGain.gain.linearRampToValueAtTime(0.13 * clampedGain, now + 0.003);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.042);

      // 2. Crisp brass loom shuttle transient tick
      if (this.noiseBurstBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBurstBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2250, now);
        bp.Q.setValueAtTime(3.2, now);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.09 * clampedGain, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
        src.start(now);
        src.stop(now + 0.026);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Mechanical air-gap blast-door slam & brass gear-tooth latch when network links sever (OFFLINE_SPLIT).
   */
  public playPartitionSever(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(56, now + 0.16);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);

      if (this.noiseBurstBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBurstBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(980, now);
        bp.Q.setValueAtTime(2.4, now);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.masterGain);
        src.start(now);
        src.stop(now + 0.08);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Partition-heal sync shimmer: ascending crystalline harmonic arpeggio (CRDT_MERGE).
   */
  public playPartitionHealShimmer(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    const nowMs = Date.now();
    if (nowMs - this.lastShimmerMs < 240) return false;
    this.lastShimmerMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    try {
      SHIMMER_NOTES_HZ.forEach((freq, idx) => {
        const start = now + idx * 0.052;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.085 - idx * 0.008, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);

        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.start(start);
        osc.stop(start + 0.4);
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Warm harmonic Dmaj9 convergence chord when all 3 replicas lock Bit-Identical SHA-256.
   */
  public playConvergenceChord(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    const nowMs = Date.now();
    if (nowMs - this.lastChordMs < 350) return false;
    this.lastChordMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.28);
      filter.frequency.exponentialRampToValueAtTime(980, now + 1.35);
      filter.connect(this.masterGain);

      CONVERGENCE_CHORD_HZ.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const voiceGain = ctx.createGain();
        osc.type = idx < 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);

        const amp = idx === 0 ? 0.08 : idx < 3 ? 0.065 : 0.048;
        voiceGain.gain.setValueAtTime(0.0001, now);
        voiceGain.gain.linearRampToValueAtTime(amp, now + 0.055 + idx * 0.015);
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);

        osc.connect(voiceGain);
        voiceGain.connect(filter);
        osc.start(now);
        osc.stop(now + 1.46);
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Subtle horological bell chime when transitioning to a Guided Camera Tour stop.
   */
  public playTourWaypointChime(stopIndex: number): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freq = WAYPOINT_CHIME_HZ[((Math.trunc(stopIndex) % 4) + 4) % 4];

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
      return true;
    } catch {
      return false;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.unbindLifecycleListeners();

    try {
      this.roomNoiseSource?.stop();
    } catch {
      // already stopped
    }
    try {
      this.roomDroneA?.stop();
    } catch {
      // already stopped
    }
    try {
      this.roomDroneB?.stop();
    } catch {
      // already stopped
    }
    this.roomNoiseSource = null;
    this.roomDroneA = null;
    this.roomDroneB = null;
    this.roomToneGain = null;
    this.noiseBurstBuffer = null;

    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      } catch {
        // ignore closed ctx
      }
    }
    this.masterGain = null;

    if (this.ctx) {
      const closing = this.ctx;
      this.ctx = null;
      try {
        void closing.close?.();
      } catch {
        // ignore close error
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (!this.isSupported) return null;

    try {
      const created =
        typeof this.customFactory === 'function'
          ? this.customFactory()
          : (() => {
              const Ctor = resolveDefaultAudioContextCtor();
              return Ctor ? new Ctor() : null;
            })();
      if (!created) return null;

      this.ctx = created;
      this.masterGain = created.createGain();
      this.masterGain.gain.setValueAtTime(0, created.currentTime);
      this.masterGain.connect(created.destination);
      this.noiseBurstBuffer = buildDeterministicNoiseBuffer(created, 0.08);
      return created;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return null;
    }
  }

  private ensureRoomTone(ctx: AudioContext): void {
    if (this.roomToneGain || !this.masterGain) return;
    try {
      const roomGain = ctx.createGain();
      roomGain.gain.setValueAtTime(0.45, ctx.currentTime);
      roomGain.connect(this.masterGain);
      this.roomToneGain = roomGain;

      // Quiet craft-atelier room air (lowpass-filtered deterministic noise loop)
      const noiseBuf = buildDeterministicNoiseBuffer(ctx, 2.0);
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(260, ctx.currentTime);
      lowpass.Q.setValueAtTime(0.7, ctx.currentTime);

      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.055, ctx.currentTime);

      noiseSrc.connect(lowpass);
      lowpass.connect(airGain);
      airGain.connect(roomGain);
      noiseSrc.start();
      this.roomNoiseSource = noiseSrc;

      // Subtle warm harmonic atelier drone pair (A2 + E3, whisper quiet)
      const droneA = ctx.createOscillator();
      droneA.type = 'sine';
      droneA.frequency.setValueAtTime(110.0, ctx.currentTime);
      const droneAGain = ctx.createGain();
      droneAGain.gain.setValueAtTime(0.018, ctx.currentTime);
      droneA.connect(droneAGain);
      droneAGain.connect(roomGain);
      droneA.start();
      this.roomDroneA = droneA;

      const droneB = ctx.createOscillator();
      droneB.type = 'sine';
      droneB.frequency.setValueAtTime(164.81, ctx.currentTime);
      const droneBGain = ctx.createGain();
      droneBGain.gain.setValueAtTime(0.011, ctx.currentTime);
      droneB.connect(droneBGain);
      droneBGain.connect(roomGain);
      droneB.start();
      this.roomDroneB = droneB;
    } catch {
      // Room tone is optional; foley events still function
    }
  }

  private syncOutputState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const silent = this.isSilenced;

    try {
      this.masterGain.gain.cancelScheduledValues?.(now);
      this.masterGain.gain.setTargetAtTime(silent ? 0 : this.masterVolume, now, 0.025);
    } catch {
      try {
        this.masterGain.gain.setValueAtTime(silent ? 0 : this.masterVolume, now);
      } catch {
        // ignore
      }
    }

    try {
      if (silent) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend?.();
        }
      } else if (this.ctx.state === 'suspended') {
        void this.ctx.resume?.();
      }
    } catch {
      // ignore suspend/resume restrictions
    }
  }

  private readonly onModalPauseEvent = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    this.setExternalModalPaused(paused);
  };

  private readonly onVisibilityChangeEvent = (): void => {
    if (typeof document !== 'undefined') {
      this.setDocumentHidden(document.hidden);
    }
  };

  private bindLifecycleListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.onModalPauseEvent);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeEvent);
    }
  }

  private unbindLifecycleListeners(): void {
    if (!this.listenersAttached) return;
    this.listenersAttached = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('tvt:pause-bg-webgl', this.onModalPauseEvent);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeEvent);
    }
  }
}
