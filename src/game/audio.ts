export class GameAudio {
  private ctx: AudioContext | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private heliRotorOsc: OscillatorNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliLfoOsc: OscillatorNode | null = null;
  private heliLfoGain: GainNode | null = null;
  private heliFilter: BiquadFilterNode | null = null;
  private heliGain: GainNode | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.heliGain && this.ctx) {
      this.heliGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupEngineSynth();
      this.setupHelicopterSynth();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private setupEngineSynth(): void {
    if (!this.ctx) return;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 48;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 96;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);

    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  private setupHelicopterSynth(): void {
    if (!this.ctx) return;
    this.heliFilter = this.ctx.createBiquadFilter();
    this.heliFilter.type = 'lowpass';
    this.heliFilter.frequency.value = 260;

    this.heliGain = this.ctx.createGain();
    this.heliGain.gain.value = 0;

    this.heliRotorOsc = this.ctx.createOscillator();
    this.heliRotorOsc.type = 'sawtooth';
    this.heliRotorOsc.frequency.value = 34;

    this.heliTurbineOsc = this.ctx.createOscillator();
    this.heliTurbineOsc.type = 'triangle';
    this.heliTurbineOsc.frequency.value = 190;

    this.heliLfoOsc = this.ctx.createOscillator();
    this.heliLfoOsc.type = 'sine';
    this.heliLfoOsc.frequency.value = 6;

    this.heliLfoGain = this.ctx.createGain();
    this.heliLfoGain.gain.value = 85;

    this.heliLfoOsc.connect(this.heliLfoGain);
    this.heliLfoGain.connect(this.heliFilter.frequency);

    this.heliRotorOsc.connect(this.heliFilter);
    this.heliTurbineOsc.connect(this.heliFilter);
    this.heliFilter.connect(this.heliGain);
    this.heliGain.connect(this.ctx.destination);

    this.heliRotorOsc.start();
    this.heliTurbineOsc.start();
    this.heliLfoOsc.start();
  }

  public updateEngine(active: boolean, speedNorm: number, throttle: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.muted || this.ctx.state !== 'running') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseFreq = 46 + speedNorm * 82 + (throttle ? 12 : 0);
    const filterFreq = 160 + speedNorm * 420 + (throttle ? 140 : 0);
    const targetGain = 0.032 + speedNorm * 0.025 + (throttle ? 0.014 : 0);

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.07);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public updateHelicopter(active: boolean, rpmNorm: number, collectiveLoad = 0): void {
    if (
      !this.ctx ||
      !this.heliGain ||
      !this.heliRotorOsc ||
      !this.heliTurbineOsc ||
      !this.heliLfoOsc ||
      !this.heliLfoGain ||
      !this.heliFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const clampedRpm = Math.max(0, Math.min(1, rpmNorm));
    const load = Math.max(0, Math.min(1, collectiveLoad));
    if (!active || clampedRpm <= 0.015 || this.muted || this.ctx.state !== 'running') {
      this.heliGain.gain.setTargetAtTime(0, now, 0.09);
      return;
    }

    const rotorFreq = 26 + clampedRpm * 24 + load * 6;
    const turbineFreq = 140 + clampedRpm * 240 + load * 55;
    const lfoFreq = 3.5 + clampedRpm * 13.5 + load * 2.5; // 4-blade chop cadence
    const filterFreq = 140 + clampedRpm * 340 + load * 90;
    const targetGain = 0.018 + clampedRpm * 0.038 + load * 0.012;

    this.heliRotorOsc.frequency.setTargetAtTime(rotorFreq, now, 0.08);
    this.heliTurbineOsc.frequency.setTargetAtTime(turbineFreq, now, 0.08);
    this.heliLfoOsc.frequency.setTargetAtTime(lfoFreq, now, 0.08);
    this.heliLfoGain.gain.setTargetAtTime(55 + clampedRpm * 110 + load * 25, now, 0.08);
    this.heliFilter.frequency.setTargetAtTime(filterFreq, now, 0.08);
    this.heliGain.gain.setTargetAtTime(targetGain, now, 0.09);
  }

  public playFootstep(running: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(running ? 115 : 92, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.065);

    gain.gain.setValueAtTime(running ? 0.045 : 0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDoorTransition(entering: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 240 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(entering ? 390 : 180, now + 0.12);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpact(strength: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    gain.gain.setValueAtTime(Math.min(0.11, 0.04 + strength * 0.06), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public dispose(): void {
    for (const osc of [
      this.engineOsc1,
      this.engineOsc2,
      this.heliRotorOsc,
      this.heliTurbineOsc,
      this.heliLfoOsc,
    ]) {
      if (osc) {
        try {
          osc.stop();
        } catch {
          // ignore
        }
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
