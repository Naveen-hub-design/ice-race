import type { Disposable } from '@/core/Disposable';
import type { DrivingSurfaceType } from '@/physics/SurfaceClassifier';

export interface VehicleAudioInput {
  rpm: number;
  redlineRpm: number;
  throttle: number;
  speedKmh: number;
  lateralSlip: number;
  braking: boolean;
  surface: DrivingSurfaceType;
  collisionImpulse: number;
  nitroActive: boolean;
  nitroIgnited?: boolean;
}

/**
 * Procedural Web Audio vehicle audio system (zero unlicensed external assets).
 * Lazily unlocks on user interaction and stays strictly silent when muted (`M`).
 * Synthesizes:
 * - Twin-oscillator rally engine tone
 * - Surface-aware snow crunch / ice scrape tire friction & skid bed
 * - Nitro boost jet hiss + turbine whine + ignition punch
 * - Collision low-frequency thump impulse
 */
export class VehicleAudioSystem implements Disposable {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private nitroWhineOsc: OscillatorNode | null = null;
  private nitroWhineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private stormFilter: BiquadFilterNode | null = null;
  private stormGain: GainNode | null = null;
  private lastThumpTime = 0;
  private enabled = false;
  private masterVolume = 0.75;
  private engineVolume = 0.8;
  private effectsVolume = 0.8;
  private musicVolume = 0.5;

  public setVolumes(master: number, engine: number, effects: number, music = 0.5): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.engineVolume = Math.max(0, Math.min(1, engine));
    this.effectsVolume = Math.max(0, Math.min(1, effects));
    this.musicVolume = Math.max(0, Math.min(1, music));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(0.28 * this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  public playUiCue(kind: 'click' | 'select' | 'customize' | 'transition'): void {
    if (!this.enabled) return;
    const fx = this.effectsVolume;
    if (kind === 'click') this.playTone(620, 0.05, 'sine', 0.08 * fx, 0);
    else if (kind === 'select') this.playTone(540, 0.07, 'triangle', 0.1 * fx, 0);
    else if (kind === 'customize') this.playTone(760, 0.09, 'sine', 0.09 * fx, 0);
    else this.playTone(320, 0.18, 'triangle', 0.12 * fx, 0);
  }

  public getVolumes(): { master: number; engine: number; effects: number; music: number } {
    return {
      master: this.masterVolume,
      engine: this.engineVolume,
      effects: this.effectsVolume,
      music: this.musicVolume,
    };
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public async toggle(): Promise<boolean> {
    if (this.enabled) {
      this.enabled = false;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      return false;
    }

    if (!this.ctx) {
      if (typeof window === 'undefined' || !window.AudioContext) return false;
      try {
        const ctx = new window.AudioContext();
        const master = ctx.createGain();
        master.gain.value = 0.0;
        master.connect(ctx.destination);

        // Low-rumble twin oscillator rally engine synth.
        const engineGain = ctx.createGain();
        engineGain.gain.value = 0.08;
        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 420;
        engineGain.connect(engineFilter);
        engineFilter.connect(master);

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 58;
        osc.connect(engineGain);
        osc.start();

        const sub = ctx.createOscillator();
        sub.type = 'triangle';
        sub.frequency.value = 29;
        sub.connect(engineGain);
        sub.start();

        // Shared white-noise buffer for snow spray, ice scrape & nitro jet hiss.
        const noiseLen = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        const skidSrc = ctx.createBufferSource();
        skidSrc.buffer = noiseBuf;
        skidSrc.loop = true;
        const skidFilter = ctx.createBiquadFilter();
        skidFilter.type = 'bandpass';
        skidFilter.frequency.value = 1100;
        skidFilter.Q.value = 1.6;
        const skidGain = ctx.createGain();
        skidGain.gain.value = 0.0;
        skidSrc.connect(skidFilter);
        skidFilter.connect(skidGain);
        skidGain.connect(master);
        skidSrc.start();

        // Nitro boost jet whoosh + high-pitched turbine whine.
        const nitroSrc = ctx.createBufferSource();
        nitroSrc.buffer = noiseBuf;
        nitroSrc.loop = true;
        const nitroFilter = ctx.createBiquadFilter();
        nitroFilter.type = 'bandpass';
        nitroFilter.frequency.value = 1800;
        nitroFilter.Q.value = 0.85;
        const nitroGain = ctx.createGain();
        nitroGain.gain.value = 0.0;
        nitroSrc.connect(nitroFilter);
        nitroFilter.connect(nitroGain);
        nitroGain.connect(master);
        nitroSrc.start();

        const nitroWhineOsc = ctx.createOscillator();
        nitroWhineOsc.type = 'sine';
        nitroWhineOsc.frequency.value = 420;
        const nitroWhineGain = ctx.createGain();
        nitroWhineGain.gain.value = 0.0;
        nitroWhineOsc.connect(nitroWhineGain);
        nitroWhineGain.connect(master);
        nitroWhineOsc.start();

        // Continuous procedural wind & alpine snowstorm ambience beds (M9)
        const windSrc = ctx.createBufferSource();
        windSrc.buffer = noiseBuf;
        windSrc.loop = true;
        const windFilter = ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 340;
        const windGain = ctx.createGain();
        windGain.gain.value = 0.0;
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(master);
        windSrc.start();

        const stormSrc = ctx.createBufferSource();
        stormSrc.buffer = noiseBuf;
        stormSrc.loop = true;
        const stormFilter = ctx.createBiquadFilter();
        stormFilter.type = 'bandpass';
        stormFilter.frequency.value = 620;
        stormFilter.Q.value = 3.2;
        const stormGain = ctx.createGain();
        stormGain.gain.value = 0.0;
        stormSrc.connect(stormFilter);
        stormFilter.connect(stormGain);
        stormGain.connect(master);
        stormSrc.start();

        this.ctx = ctx;
        this.masterGain = master;
        this.engineOsc = osc;
        this.engineSubOsc = sub;
        this.engineGain = engineGain;
        this.skidFilter = skidFilter;
        this.skidGain = skidGain;
        this.nitroFilter = nitroFilter;
        this.nitroGain = nitroGain;
        this.nitroWhineOsc = nitroWhineOsc;
        this.nitroWhineGain = nitroWhineGain;
        this.windFilter = windFilter;
        this.windGain = windGain;
        this.stormFilter = stormFilter;
        this.stormGain = stormGain;
      } catch {
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.enabled = true;
    this.masterGain?.gain.setTargetAtTime(0.28 * this.masterVolume, this.ctx.currentTime, 0.06);
    return true;
  }

  public update(input: VehicleAudioInput): void {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.engineOsc ||
      !this.engineSubOsc ||
      !this.engineGain ||
      !this.skidFilter ||
      !this.skidGain ||
      !this.nitroFilter ||
      !this.nitroGain ||
      !this.nitroWhineOsc ||
      !this.nitroWhineGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1.25, input.rpm / Math.max(1000, input.redlineRpm)));
    const baseFreq = 42 + rpmNorm * 148 + (input.nitroActive ? 22 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineGain.gain.setTargetAtTime(
      (0.06 + input.throttle * 0.14 + (input.nitroActive ? 0.07 : 0)) * this.engineVolume,
      now,
      0.05,
    );

    // Surface-specific snow spray crunch vs crisp high-pitched ice skid
    const targetFreq =
      input.surface === 'polished-ice'
        ? 2350
        : input.surface === 'rough-ice'
          ? 1720
          : input.surface === 'powder-snow'
            ? 560
            : 880;
    const sprayAmp = Math.min(1, input.speedKmh / 110) * (input.surface === 'powder-snow' ? 0.34 : 0.18);
    const slipAmp = Math.min(1, Math.abs(input.lateralSlip) * 0.95 + (input.braking && input.speedKmh > 12 ? 0.35 : 0));
    this.skidFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.skidGain.gain.setTargetAtTime(Math.min(0.28, (sprayAmp + slipAmp * 0.55) * 0.28) * this.effectsVolume, now, 0.05);

    // Nitro turbine jet layer
    this.nitroGain.gain.setTargetAtTime((input.nitroActive ? 0.19 : 0.0) * this.effectsVolume, now, 0.05);
    this.nitroFilter.frequency.setTargetAtTime(input.nitroActive ? 1950 + input.speedKmh * 9 : 1100, now, 0.08);
    this.nitroWhineGain.gain.setTargetAtTime((input.nitroActive ? 0.048 : 0.0) * this.effectsVolume, now, 0.05);
    this.nitroWhineOsc.frequency.setTargetAtTime(input.nitroActive ? 390 + input.speedKmh * 5.5 : 300, now, 0.06);

    // One-shot low-end thump for ignition pop or barrier collision
    if ((input.collisionImpulse > 0 || input.nitroIgnited) && now - this.lastThumpTime > 0.18) {
      this.lastThumpTime = now;
      this.triggerThump(input.collisionImpulse > 0 ? Math.min(1, input.collisionImpulse / 600) : 0.45, input.collisionImpulse > 0);
    }
  }

  public updateWeatherAmbience(windGain: number, stormGain: number, gustFactor: number): void {
    if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter || !this.stormGain || !this.stormFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const fx = this.effectsVolume * this.musicVolume;
    const gScale = Math.max(0.7, Math.min(1.5, gustFactor));
    this.windGain.gain.setTargetAtTime(Math.max(0, Math.min(0.24, windGain * 0.22)) * Math.max(0.25, fx), now, 0.2);
    this.windFilter.frequency.setTargetAtTime(240 + windGain * 340 * gScale, now, 0.25);
    this.stormGain.gain.setTargetAtTime(Math.max(0, Math.min(0.22, stormGain * 0.20)) * Math.max(0.25, fx), now, 0.22);
    this.stormFilter.frequency.setTargetAtTime(480 + gScale * 380, now, 0.28);
  }

  public playWeatherTransitionCue(): void {
    if (!this.enabled) return;
    this.playTone(294, 0.24, 'sine', 0.08 * this.effectsVolume, 0);
    this.playTone(392, 0.34, 'triangle', 0.09 * this.effectsVolume, 0.1);
  }

  public playCountdownBeep(isGo: boolean): void {
    this.playTone(isGo ? 880 : 440, isGo ? 0.34 : 0.16, isGo ? 'triangle' : 'sine', isGo ? 0.24 : 0.18);
  }

  public playLapCue(isFinalLap: boolean): void {
    if (isFinalLap) {
      this.playTone(660, 0.14, 'triangle', 0.18, 0);
      this.playTone(880, 0.24, 'triangle', 0.22, 0.12);
    } else {
      this.playTone(587, 0.18, 'sine', 0.16, 0);
    }
  }

  public playOvertakeCue(): void {
    this.playTone(523, 0.08, 'sine', 0.12, 0);
    this.playTone(659, 0.12, 'sine', 0.14, 0.07);
  }

  public playRaceFinishCue(won: boolean): void {
    if (won) {
      this.playTone(523, 0.14, 'triangle', 0.2, 0);
      this.playTone(659, 0.14, 'triangle', 0.2, 0.11);
      this.playTone(784, 0.18, 'triangle', 0.22, 0.22);
      this.playTone(1046, 0.42, 'triangle', 0.26, 0.36);
    } else {
      this.playTone(392, 0.2, 'sine', 0.16, 0);
      this.playTone(330, 0.35, 'sine', 0.16, 0.16);
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const t0 = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(volume, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + durationSec);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);
  }

  public dispose(): void {
    this.enabled = false;
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.nitroWhineOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-closed audio contexts.
    }
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.skidFilter = null;
    this.skidGain = null;
    this.nitroFilter = null;
    this.nitroGain = null;
    this.nitroWhineOsc = null;
    this.nitroWhineGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.stormFilter = null;
    this.stormGain = null;
  }

  private triggerThump(strength: number, isCollision: boolean): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isCollision ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isCollision ? 95 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(isCollision ? 34 : 52, now + 0.16);
    g.gain.setValueAtTime(0.28 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}
