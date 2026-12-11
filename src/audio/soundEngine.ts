export type MusicTheme =
  | 'menu'
  | 'excavation'
  | 'workshop'
  | 'flight_dawn'
  | 'portal_duat'
  | 'memphis'
  | 'boss_set'
  | 'silence_horus'
  | 'hook';

export type BgmTrackId = 'necropolis' | 'seth';
export type TrackPlaybackMode = 'auto' | BgmTrackId;

export interface BgmTrackMeta {
  id: BgmTrackId;
  titleEn: string;
  titleRu: string;
  subtitleEn: string;
  subtitleRu: string;
}

export const BGM_TRACKS: BgmTrackMeta[] = [
  {
    id: 'necropolis',
    titleEn: 'Descent into the Necropolis',
    titleRu: 'Спуск в Некрополь',
    subtitleEn: 'Saqqara & Nile Horizon',
    subtitleRu: 'Саккара и небо Нила',
  },
  {
    id: 'seth',
    titleEn: 'Seth, God of Egypt',
    titleRu: 'Сет, бог пустыни',
    subtitleEn: 'Storm Colossus Theme',
    subtitleRu: 'Буря и испытание',
  },
];

const TRACK_URLS: Record<BgmTrackId, string> = {
  necropolis: '/audio/descent-into-the-necropolis.ogg',
  seth: '/audio/seth-god-of-egypt.ogg',
};

export function themeToTrack(theme: MusicTheme): BgmTrackId | null {
  if (theme === 'silence_horus') return null;
  if (theme === 'boss_set') return 'seth';
  return 'necropolis';
}

export function resolvePlaybackTrack(
  theme: MusicTheme,
  mode: TrackPlaybackMode
): BgmTrackId | null {
  if (theme === 'silence_horus' && mode === 'auto') return null;
  if (mode === 'necropolis' || mode === 'seth') return mode;
  return themeToTrack(theme);
}

export interface MiniPlayerSnapshot {
  mode: TrackPlaybackMode;
  activeTrack: BgmTrackId | null;
  isPlaying: boolean;
  isPausedByUser: boolean;
  muted: boolean;
  musicVolume: number;
  theme: MusicTheme;
}

interface ActiveBufferTrack {
  id: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  startedAt: number;
  offset: number;
}

const AMBIENCE_SCALES: Record<MusicTheme, readonly number[]> = {
  menu: [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 293.66],
  excavation: [146.83, 174.61, 196.0, 220.0, 261.63],
  workshop: [130.81, 146.83, 174.61, 196.0, 233.08],
  flight_dawn: [146.83, 185.0, 220.0, 246.94, 293.66, 369.99],
  portal_duat: [164.81, 196.0, 246.94, 293.66, 329.63, 392.0],
  memphis: [146.83, 155.56, 185.0, 220.0, 233.08, 277.18, 293.66],
  boss_set: [110.0, 116.54, 138.59, 146.83, 164.81],
  silence_horus: [293.66],
  hook: [146.83, 220.0, 293.66, 329.63],
};

const AMBIENCE_BASE_FREQS: Record<MusicTheme, readonly [number, number, number, number]> = {
  menu: [73.42, 110.0, 0.04, 0.05],
  excavation: [65.41, 98.0, 0.035, 0.06],
  workshop: [65.41, 110.0, 0.03, 0.035],
  flight_dawn: [73.42, 146.83, 0.035, 0.11],
  portal_duat: [82.41, 164.81, 0.04, 0.035],
  memphis: [73.42, 110.0, 0.035, 0.09],
  boss_set: [55.0, 82.41, 0.05, 0.2],
  silence_horus: [146.83, 146.83, 0.042, 0.002],
  hook: [73.42, 110.0, 0.03, 0.035],
};

const FINALE_STAGE_MIX = {
  settle_tone: [146.83, 146.83, 0.044, 0.025] as const,
  horus_voice: [110.0, 110.0, 0.024, 0.015] as const,
  witness_silence: [110.0, 110.0, 0.0001, 0.048] as const,
  testimony_calm: [146.83, 220.0, 0.018, 0.036] as const,
  twilight_return: [130.81, 196.0, 0.022, 0.03] as const,
};

const WOOD_FLUTTER_FREQS = [330, 440, 587] as const;
const PORTAL_ANOMALY_FREQS = [220, 329.63, 440, 659.25] as const;
const WITNESS_CHORD_FREQS = [293.66, 369.99, 440, 587.33] as const;
const WEAK_POINT_FREQS = [293.66, 440, 587.33] as const;
const NEAR_MISS_FREQS = [587.33, 880.0, 1174.66] as const;
const HORUS_VOICE_FREQS = [146.83, 220.0, 293.66] as const;
const MEMORY_FLASH_FREQS = [293.66, 440.0, 587.33] as const;
const SHELF_CHORD_FREQS = [130.81, 196.0, 261.63, 329.63, 392.0] as const;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private noteTimer: number | null = null;

  // Web Audio OGG decoding & playback (primary, shares unlocked AudioContext cleanly inside iframes)
  private rawBuffers: Partial<Record<BgmTrackId, ArrayBuffer>> = {};
  private decodedBuffers: Partial<Record<BgmTrackId, AudioBuffer>> = {};
  private fetchPromises: Partial<Record<BgmTrackId, Promise<ArrayBuffer | null>>> = {};
  private decodePromises: Partial<Record<BgmTrackId, Promise<AudioBuffer | null>>> = {};
  private activeBufferNode: ActiveBufferTrack | null = null;
  private trackOffsets: Partial<Record<BgmTrackId, number>> = {};

  // HTMLAudioElement fallback (used only if decodeAudioData fails)
  private htmlAudioFallback: Partial<Record<BgmTrackId, HTMLAudioElement>> = {};
  private decodeFailed: Partial<Record<BgmTrackId, boolean>> = {};

  private activeTrackId: BgmTrackId | null = null;
  private bgmPlaying = false;
  private unlocked = false;
  private listenersBound = false;

  private currentTheme: MusicTheme = 'menu';
  private finaleAudioStage:
    | 'off'
    | 'settle_tone'
    | 'horus_voice'
    | 'witness_silence'
    | 'testimony_calm'
    | 'twilight_return' = 'off';
  private trackMode: TrackPlaybackMode = 'auto';
  private userPausedBgm = false;
  private musicVolume = 0.65;
  private sfxVolume = 0.8;
  private muted = false;
  private stepIndex = 0;
  private lastMixSignature = '';
  private subscribers = new Set<() => void>();

  private unlockGestureHandler: (() => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindGlobalUnlockListeners();
      (window as unknown as { __awAudioStatus?: () => ReturnType<SoundEngine['getStatus']> }).__awAudioStatus = () =>
        this.getStatus();
      // Pre-fetch only the default Necropolis theme at startup; Seth (3.1 MB) loads lazily on Chapter 1_7 / track select
      void this.fetchTrackBytes('necropolis');
    }
  }

  private bindGlobalUnlockListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;
    const onGesture = () => {
      this.unlock();
    };
    this.unlockGestureHandler = onGesture;
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    window.addEventListener('click', onGesture, { capture: true, passive: true });
  }

  private async fetchTrackBytes(trackId: BgmTrackId): Promise<ArrayBuffer | null> {
    const cached = this.rawBuffers[trackId];
    if (cached) return cached;
    if (this.fetchPromises[trackId]) return this.fetchPromises[trackId]!;

    const promise = (async () => {
      try {
        const res = await fetch(TRACK_URLS[trackId], { cache: 'force-cache' });
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        this.rawBuffers[trackId] = buf;
        return buf;
      } catch {
        return null;
      }
    })();

    this.fetchPromises[trackId] = promise;
    return promise;
  }

  private async loadAndDecodeTrack(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    const existing = this.decodedBuffers[trackId];
    if (existing) return existing;
    if (this.decodeFailed[trackId]) return null;
    if (this.decodePromises[trackId]) return this.decodePromises[trackId]!;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const promise = (async () => {
      const bytes = await this.fetchTrackBytes(trackId);
      if (!bytes) return null;
      try {
        // Slice copy because decodeAudioData detaches the passed ArrayBuffer in browsers
        const copy = bytes.slice(0);
        const decoded = await ctx.decodeAudioData(copy);
        this.decodedBuffers[trackId] = decoded;
        return decoded;
      } catch {
        this.decodeFailed[trackId] = true;
        return null;
      }
    })();

    this.decodePromises[trackId] = promise;
    return promise;
  }

  private ensureHtmlFallback(trackId: BgmTrackId): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    let el = this.htmlAudioFallback[trackId];
    if (!el) {
      el = new Audio(TRACK_URLS[trackId]);
      el.loop = true;
      el.preload = 'auto';
      el.volume = this.muted ? 0 : this.musicVolume * 0.8;
      this.htmlAudioFallback[trackId] = el;
    }
    return el;
  }

  private stopActiveBufferNode(fadeSec = 0.4): void {
    const active = this.activeBufferNode;
    if (!active || !this.ctx) return;

    const now = this.ctx.currentTime;
    const dur = active.source.buffer?.duration || 1;
    const elapsed = Math.max(0, now - active.startedAt);
    this.trackOffsets[active.id] = (active.offset + elapsed) % dur;

    try {
      active.gain.gain.cancelScheduledValues(now);
      active.gain.gain.setValueAtTime(active.gain.gain.value, now);
      active.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      active.source.stop(now + fadeSec + 0.05);
    } catch {
      try {
        active.source.stop();
      } catch {
        // already stopped
      }
    }
    this.activeBufferNode = null;
  }

  private pauseAllHtmlFallbacks(): void {
    (['necropolis', 'seth'] as BgmTrackId[]).forEach((id) => {
      const el = this.htmlAudioFallback[id];
      if (el && !el.paused) {
        el.pause();
      }
    });
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore listener errors
      }
    });
  }

  public subscribe(listener: () => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  private startBufferPlayback(trackId: BgmTrackId, buffer: AudioBuffer): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmGain) return;
    if (this.activeTrackId !== trackId || this.muted || this.userPausedBgm) return;
    if (ctx.state !== 'running') return;
    if (this.activeBufferNode && this.activeBufferNode.id === trackId) {
      this.bgmPlaying = true;
      return;
    }

    this.stopActiveBufferNode(0.45);
    this.pauseAllHtmlFallbacks();

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1.0, now + 0.55);
    gain.connect(this.bgmGain);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const offset = (this.trackOffsets[trackId] ?? 0) % Math.max(0.1, buffer.duration);
    source.connect(gain);
    source.start(now, offset);

    this.activeBufferNode = {
      id: trackId,
      source,
      gain,
      startedAt: now,
      offset,
    };
    this.bgmPlaying = true;
    this.refreshAmbienceMix();
    this.notifySubscribers();
  }

  private syncBgmTrack(): void {
    const targetTrack =
      this.finaleAudioStage !== 'off'
        ? null
        : resolvePlaybackTrack(this.currentTheme, this.trackMode);
    this.activeTrackId = targetTrack;

    if (!targetTrack || this.muted || this.userPausedBgm) {
      this.stopActiveBufferNode(
        this.finaleAudioStage !== 'off'
          ? 0.9
          : this.currentTheme === 'silence_horus'
            ? 0.35
            : 0.15
      );
      this.pauseAllHtmlFallbacks();
      this.bgmPlaying = false;
      this.refreshAmbienceMix();
      this.notifySubscribers();
      return;
    }

    if (this.activeBufferNode && this.activeBufferNode.id !== targetTrack) {
      this.stopActiveBufferNode(0.45);
      this.bgmPlaying = false;
    }

    if (!this.unlocked) {
      this.notifySubscribers();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const decoded = this.decodedBuffers[targetTrack];
    if (decoded) {
      if (ctx.state === 'running') {
        this.startBufferPlayback(targetTrack, decoded);
      }
      return;
    }

    if (this.decodeFailed[targetTrack]) {
      const el = this.ensureHtmlFallback(targetTrack);
      if (el) {
        el.volume = this.muted ? 0 : this.musicVolume * 0.82;
        if (el.paused) {
          el.play()
            .then(() => {
              this.bgmPlaying = true;
              this.refreshAmbienceMix();
              this.notifySubscribers();
            })
            .catch(() => {
              this.bgmPlaying = false;
              this.notifySubscribers();
            });
        } else {
          this.bgmPlaying = true;
          this.notifySubscribers();
        }
      }
      return;
    }

    this.notifySubscribers();
    void this.loadAndDecodeTrack(targetTrack).then((buf) => {
      if (this.activeTrackId !== targetTrack || this.muted || this.userPausedBgm) return;
      if (buf && this.ctx?.state === 'running') {
        this.startBufferPlayback(targetTrack, buf);
      } else if (!buf) {
        const el = this.ensureHtmlFallback(targetTrack);
        if (el && this.unlocked && el.paused) {
          el.volume = this.muted ? 0 : this.musicVolume * 0.82;
          el.play()
            .then(() => {
              this.bgmPlaying = true;
              this.refreshAmbienceMix();
              this.notifySubscribers();
            })
            .catch(() => {});
        }
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.musicVolume * 0.82;
      this.bgmGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume * 0.35;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume * 0.65;
      this.sfxGain.connect(this.masterGain);

      this.ctx.addEventListener('statechange', () => {
        if (this.ctx?.state === 'running' && this.unlocked) {
          this.syncBgmTrack();
        }
      });

      this.setupAmbienceBed();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.unlocked) {
            this.syncBgmTrack();
          }
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  private setupAmbienceBed(): void {
    if (!this.ctx || !this.musicGain) return;
    this.filterNode = this.ctx.createBiquadFilter();
    this.filterNode.type = 'lowpass';
    this.filterNode.frequency.value = 380;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.035;

    this.droneOsc1 = this.ctx.createOscillator();
    this.droneOsc1.type = 'triangle';
    this.droneOsc1.frequency.value = 73.42;

    this.droneOsc2 = this.ctx.createOscillator();
    this.droneOsc2.type = 'sine';
    this.droneOsc2.frequency.value = 110.0;

    this.droneOsc1.connect(this.filterNode);
    this.droneOsc2.connect(this.filterNode);
    this.filterNode.connect(this.droneGain);
    this.droneGain.connect(this.musicGain);

    this.droneOsc1.start();
    this.droneOsc2.start();

    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 1.8;
    }

    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.05;

    this.windSource.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.musicGain);
    this.windSource.start();

    this.startMelodyLoop();
  }

  private startMelodyLoop(): void {
    if (this.noteTimer !== null) {
      window.clearInterval(this.noteTimer);
    }
    this.noteTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.userPausedBgm) return;
      if (this.bgmPlaying) return;
      this.playThemeStep();
    }, 950);
  }

  private playThemeStep(): void {
    if (!this.ctx || !this.musicGain) return;
    if (this.currentTheme === 'silence_horus' || this.finaleAudioStage !== 'off') return;

    const notes = AMBIENCE_SCALES[this.currentTheme] ?? AMBIENCE_SCALES.menu;
    this.stepIndex = (this.stepIndex + 1) % 16;

    if (this.stepIndex % 2 !== 0 && this.currentTheme !== 'memphis' && this.currentTheme !== 'boss_set') {
      return;
    }

    const note = notes[(this.stepIndex * 3 + (this.stepIndex % 5)) % notes.length];
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type =
      this.currentTheme === 'portal_duat'
        ? 'sine'
        : this.currentTheme === 'boss_set'
          ? 'sawtooth'
          : 'triangle';
    osc.frequency.setValueAtTime(note, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.currentTheme === 'boss_set' ? 680 : 1250;

    const peak = this.currentTheme === 'boss_set' ? 0.08 : 0.05;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(now);
    osc.stop(now + 1.5);
  }

  private refreshAmbienceMix(): void {
    const ctx = this.ctx;
    if (!ctx || !this.droneOsc1 || !this.droneOsc2 || !this.droneGain || !this.windGain) {
      return;
    }

    let f1: number;
    let f2: number;
    let dgTarget: number;
    let wgTarget: number;
    let timeConstant: number;

    if (this.finaleAudioStage !== 'off') {
      const mix = FINALE_STAGE_MIX[this.finaleAudioStage];
      f1 = mix[0];
      f2 = mix[1];
      dgTarget = mix[2];
      wgTarget = mix[3];
      timeConstant = 0.35;
    } else {
      const base = AMBIENCE_BASE_FREQS[this.currentTheme];
      f1 = base[0];
      f2 = base[1];
      const silenceGate = this.userPausedBgm ? 0.15 : 1.0;
      dgTarget = (this.bgmPlaying ? base[2] * 0.2 : base[2]) * silenceGate;
      wgTarget = this.bgmPlaying ? base[3] * 0.55 : base[3];
      timeConstant = 0.45;
    }

    const sig = `${f1}|${f2}|${dgTarget.toFixed(4)}|${wgTarget.toFixed(4)}`;
    if (sig === this.lastMixSignature) return;
    this.lastMixSignature = sig;

    const now = ctx.currentTime;
    this.droneOsc1.frequency.setTargetAtTime(f1, now, 0.45);
    this.droneOsc2.frequency.setTargetAtTime(f2, now, 0.45);
    this.droneGain.gain.setTargetAtTime(dgTarget, now, timeConstant);
    this.windGain.gain.setTargetAtTime(wgTarget, now, timeConstant);
  }

  public unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && !this.decodedBuffers.seth && !this.decodePromises.seth) {
      void this.loadAndDecodeTrack('seth');
    }
    this.syncBgmTrack();
  }

  public setTheme(theme: MusicTheme): void {
    if (this.currentTheme === theme) {
      this.syncBgmTrack();
      return;
    }
    this.currentTheme = theme;
    this.syncBgmTrack();
    this.refreshAmbienceMix();
  }

  public setTrackMode(mode: TrackPlaybackMode): void {
    this.unlocked = true;
    this.trackMode = mode;
    if (mode !== 'auto') {
      this.userPausedBgm = false;
      this.muted = false;
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.05);
      }
    }
    this.syncBgmTrack();
  }

  public togglePlayPause(): void {
    this.unlocked = true;
    if (this.muted) {
      this.muted = false;
      this.userPausedBgm = false;
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.05);
      }
    } else {
      this.userPausedBgm = !this.userPausedBgm;
    }
    this.syncBgmTrack();
  }

  public cycleTrack(dir: 1 | -1 = 1): void {
    const order: TrackPlaybackMode[] = ['auto', 'necropolis', 'seth'];
    const idx = order.indexOf(this.trackMode);
    const nextIdx = (idx + dir + order.length) % order.length;
    this.setTrackMode(order[nextIdx]);
  }

  public getPlayerState(): MiniPlayerSnapshot {
    return {
      mode: this.trackMode,
      activeTrack: resolvePlaybackTrack(this.currentTheme, this.trackMode),
      isPlaying: this.bgmPlaying && !this.muted && !this.userPausedBgm,
      isPausedByUser: this.userPausedBgm,
      muted: this.muted,
      musicVolume: this.musicVolume,
      theme: this.currentTheme,
    };
  }

  public setMusicVolumeOnly(music: number): void {
    this.setVolumes(Math.max(0, Math.min(1, music)), this.sfxVolume);
  }

  public setVolumes(music: number, sfx: number): void {
    if (Math.abs(music - this.musicVolume) < 0.001 && Math.abs(sfx - this.sfxVolume) < 0.001) {
      return;
    }
    this.musicVolume = music;
    this.sfxVolume = sfx;
    if (this.ctx && this.bgmGain && this.musicGain && this.sfxGain) {
      this.bgmGain.gain.setTargetAtTime(music * 0.82, this.ctx.currentTime, 0.08);
      this.musicGain.gain.setTargetAtTime(music * 0.35, this.ctx.currentTime, 0.08);
      this.sfxGain.gain.setTargetAtTime(sfx * 0.65, this.ctx.currentTime, 0.08);
    }
    if (this.activeTrackId) {
      const el = this.htmlAudioFallback[this.activeTrackId];
      if (el) {
        el.volume = this.muted ? 0 : this.musicVolume * 0.82;
      }
    }
    this.notifySubscribers();
  }

  public setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    this.syncBgmTrack();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getStatus(): {
    unlocked: boolean;
    ctxState: AudioContextState | 'none';
    theme: MusicTheme;
    mode: TrackPlaybackMode;
    activeTrack: BgmTrackId | null;
    bgmPlaying: boolean;
    decodedTracks: BgmTrackId[];
  } {
    return {
      unlocked: this.unlocked,
      ctxState: this.ctx?.state ?? 'none',
      theme: this.currentTheme,
      mode: this.trackMode,
      activeTrack: this.activeTrackId,
      bgmPlaying: this.bgmPlaying,
      decodedTracks: (['necropolis', 'seth'] as BgmTrackId[]).filter((id) => Boolean(this.decodedBuffers[id])),
    };
  }

  public setFinaleAudioStage(
    stage:
      | 'off'
      | 'settle_tone'
      | 'horus_voice'
      | 'witness_silence'
      | 'testimony_calm'
      | 'twilight_return'
  ): void {
    if (this.finaleAudioStage === stage) return;
    this.finaleAudioStage = stage;
    if (stage === 'off' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech cancel errors
      }
    }
    this.syncBgmTrack();
    this.refreshAmbienceMix();
  }

  public playUiHover(): void {
    if (this.finaleAudioStage !== 'off') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 + Math.random() * 40, now);
    env.gain.setValueAtTime(0.05, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playUiClick(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    this.syncBgmTrack();
    if (this.finaleAudioStage !== 'off') return;
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.09);
    env.gain.setValueAtTime(0.18, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private scheduleToneBurst(
    freqs: readonly number[],
    type: OscillatorType,
    stepDelay: number,
    fadeInSec: number,
    peakGain: number | ((idx: number) => number),
    endTimeSec: number,
    fadeOutFromStep = false
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dest = this.sfxGain;
    for (let i = 0; i < freqs.length; i++) {
      const start = now + i * stepDelay;
      const stop = (fadeOutFromStep ? start : now) + endTimeSec;
      const peak = typeof peakGain === 'function' ? peakGain(i) : peakGain;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqs[i], start);
      if (fadeInSec > 0) {
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(peak, start + fadeInSec);
      } else {
        env.gain.setValueAtTime(peak, start);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, stop);
      osc.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(stop + 0.04);
    }
  }

  public playWoodFlutter(): void {
    this.unlocked = true;
    this.ensureContext();
    this.syncBgmTrack();
    this.scheduleToneBurst(WOOD_FLUTTER_FREQS, 'triangle', 0.045, 0, 0.09, 0.18, true);
  }

  public playWingSurge(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    env.gain.setValueAtTime(0.15, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playCheckpoint(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.setValueAtTime(587.33, now + 0.09);
    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public playPortalAnomaly(): void {
    this.scheduleToneBurst(PORTAL_ANOMALY_FREQS, 'sine', 0.07, 0, 0.12, 1.3);
  }

  public playWitnessChord(): void {
    this.scheduleToneBurst(WITNESS_CHORD_FREQS, 'triangle', 0, 0, 0.09, 2.2);
  }

  public playBossDrumBeat(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.42);
    env.gain.setValueAtTime(0.36, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public playTelegraphCue(intensity = 0.5): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    const base = 130 + intensity * 110;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 1.18, now + 0.25);
    env.gain.setValueAtTime(0.06 + intensity * 0.06, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.30);
  }

  public triggerSetPhase2Percussion(): void {
    this.playBossDrumBeat();
    // Restart/align Seth theme percussion on Phase 2 entry when auto mode is active
    if (this.currentTheme === 'boss_set' && this.trackMode === 'auto' && !this.userPausedBgm) {
      this.trackOffsets.seth = 0;
      this.syncBgmTrack();
    }
  }

  public playWeakPointStrike(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Deep stone-shatter sub thud
    const sub = ctx.createOscillator();
    const subEnv = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.38);
    subEnv.gain.setValueAtTime(0.42, now);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
    sub.connect(subEnv);
    subEnv.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.46);

    // Ascending crisp harmonic fissure fracture chord
    this.scheduleToneBurst(WEAK_POINT_FREQS, 'sine', 0.045, 0, 0.14, 0.65, true);
  }

  public playArmWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.52);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.22);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.52);
    filter.Q.value = 1.6;
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public playNearMissChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Dramatic momentary hush against the storm roar
    if (this.bgmGain) {
      const targetMusic = this.musicVolume * 0.82;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(targetMusic * 0.18, now, 0.03);
      this.bgmGain.gain.setTargetAtTime(targetMusic, now + 0.28, 0.18);
    }
    if (this.windGain) {
      const baseWind = this.bgmPlaying ? 0.11 : 0.2;
      this.windGain.gain.cancelScheduledValues(now);
      this.windGain.gain.setTargetAtTime(0.015, now, 0.03);
      this.windGain.gain.setTargetAtTime(baseWind, now + 0.28, 0.22);
    }

    // Resonant high bronze chime triad
    this.scheduleToneBurst(NEAR_MISS_FREQS, 'sine', 0.025, 0.02, (i) => 0.16 - i * 0.03, 1.05);
  }

  public playCatapultBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.42);
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playSettleSandRumble(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 3.4);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.28, now + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 3.6);
    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 3.7);
  }

  public playSpokenLine(text: string, lang: string, variant: 'horus' | 'witness'): void {
    if (variant === 'horus') {
      this.scheduleToneBurst(HORUS_VOICE_FREQS, 'sine', 0.08, 0.35, 0.09, 3.8);
    } else {
      const ctx = this.ensureContext();
      if (ctx && this.sfxGain && !this.muted && ctx.state === 'running') {
        const now = ctx.currentTime;
        // Witness speaks with a falling voice in wind silence (no musical bed)
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(246.94, now);
        osc.frequency.exponentialRampToValueAtTime(164.81, now + 1.8);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.075, now + 0.25);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 2.2);
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window && !this.muted) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === 'ru' ? 'ru-RU' : 'en-US';
        utter.rate = variant === 'horus' ? 0.84 : 0.78;
        utter.pitch = variant === 'horus' ? 0.72 : 0.56;
        utter.volume = Math.max(0.25, Math.min(1, this.sfxVolume));
        window.speechSynthesis.speak(utter);
      } catch {
        // Web Speech API unavailable in headless / sandboxed browser
      }
    }
  }

  public playMemoryWarmFlash(): void {
    this.scheduleToneBurst(MEMORY_FLASH_FREQS, 'sine', 0.05, 0.14, 0.085, 1.45);
  }

  public playShelfLandingChord(): void {
    this.scheduleToneBurst(SHELF_CHORD_FREQS, 'triangle', 0.035, 0.18, 0.11, 4.8);
  }

  public dispose(): void {
    if (this.unlockGestureHandler && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockGestureHandler, { capture: true });
      window.removeEventListener('keydown', this.unlockGestureHandler, { capture: true });
      window.removeEventListener('touchstart', this.unlockGestureHandler, { capture: true });
      window.removeEventListener('click', this.unlockGestureHandler, { capture: true });
      this.unlockGestureHandler = null;
      this.listenersBound = false;
    }
    if (this.noteTimer !== null) {
      window.clearInterval(this.noteTimer);
      this.noteTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.stopActiveBufferNode(0.05);
    (['necropolis', 'seth'] as BgmTrackId[]).forEach((id) => {
      const el = this.htmlAudioFallback[id];
      if (el) {
        el.pause();
        el.src = '';
      }
    });
    this.htmlAudioFallback = {};
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const soundEngine = new SoundEngine();
