export type EuphoriaAudioPhase = 'opening' | 'chorus' | 'ocean' | 'encore';

/**
 * Pure Web Audio API stadium ambience synthesizer (0 KB external audio assets).
 * Lazily initializes AudioContext on explicit user click and degrades gracefully if unsupported.
 */
export class ConcertAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padGain: GainNode | null = null;
  private beatTimerId: number | null = null;
  private active = false;
  private phase: EuphoriaAudioPhase = 'opening';

  public isPlaying(): boolean {
    return this.active;
  }

  public start(initialPhase: EuphoriaAudioPhase = 'opening'): boolean {
    if (this.active) {
      this.setPhase(initialPhase);
      return true;
    }
    this.phase = initialPhase;

    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      const now = this.ctx.currentTime;
      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(0.24, now + 0.35);
      master.connect(this.ctx.destination);
      this.masterGain = master;

      // 1. Looping stereo pink-noise stadium crowd roar & cheers
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(2, len, sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = noiseBuf.getChannelData(ch);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
        }
      }

      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const crowdFilter = this.ctx.createBiquadFilter();
      crowdFilter.type = 'bandpass';
      crowdFilter.frequency.setValueAtTime(760, now);
      crowdFilter.Q.setValueAtTime(0.75, now);

      const crowdGain = this.ctx.createGain();
      crowdGain.gain.setValueAtTime(0.45, now);

      noiseSrc.connect(crowdFilter);
      crowdFilter.connect(crowdGain);
      crowdGain.connect(master);
      noiseSrc.start(now);

      this.crowdFilter = crowdFilter;
      this.crowdGain = crowdGain;

      // 2. Atmospheric BLOOD SAGA dark minor stadium synth pad
      const padFilter = this.ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(520, now);

      const padGain = this.ctx.createGain();
      padGain.gain.setValueAtTime(0.18, now);

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(110, now); // A2

      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(164.81, now); // E3

      oscA.connect(padFilter);
      oscB.connect(padFilter);
      padFilter.connect(padGain);
      padGain.connect(master);
      oscA.start(now);
      oscB.start(now);

      this.padOscA = oscA;
      this.padOscB = oscB;
      this.padGain = padGain;

      // 3. 128 BPM stadium PA sub-bass kick pulse (468.75 ms interval)
      this.active = true;
      this.applyPhaseParams();
      this.beatTimerId = window.setInterval(() => {
        this.triggerSubKick();
      }, 468);
      return true;
    } catch {
      this.active = false;
      return false;
    }
  }

  public setPhase(phase: EuphoriaAudioPhase): void {
    this.phase = phase;
    if (this.active) {
      this.applyPhaseParams();
    }
  }

  public setPaused(paused: boolean): void {
    if (!this.ctx || !this.active) return;
    try {
      if (paused && this.ctx.state === 'running') {
        void this.ctx.suspend();
      } else if (!paused && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // ignore resume/suspend errors
    }
  }

  public stop(): void {
    this.active = false;
    if (this.beatTimerId !== null) {
      clearInterval(this.beatTimerId);
      this.beatTimerId = null;
    }
    if (!this.ctx || !this.masterGain) return;

    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      const oscA = this.padOscA;
      const oscB = this.padOscB;
      const master = this.masterGain;
      this.padOscA = null;
      this.padOscB = null;
      this.masterGain = null;
      this.crowdFilter = null;
      this.crowdGain = null;
      this.padGain = null;

      window.setTimeout(() => {
        try {
          oscA?.stop();
          oscB?.stop();
          master.disconnect();
        } catch {
          // ignore already-stopped nodes
        }
      }, 280);
    } catch {
      // ignore cleanup errors
    }
  }

  private applyPhaseParams(): void {
    if (!this.ctx || !this.crowdFilter || !this.crowdGain || !this.padOscA || !this.padOscB || !this.padGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.phase === 'opening') {
      this.crowdFilter.frequency.setTargetAtTime(720, now, 0.25);
      this.crowdGain.gain.setTargetAtTime(0.42, now, 0.25);
      this.padOscA.frequency.setTargetAtTime(110, now, 0.25);
      this.padOscB.frequency.setTargetAtTime(164.81, now, 0.25);
      this.padGain.gain.setTargetAtTime(0.18, now, 0.25);
    } else if (this.phase === 'chorus') {
      this.crowdFilter.frequency.setTargetAtTime(1100, now, 0.2);
      this.crowdGain.gain.setTargetAtTime(0.68, now, 0.2);
      this.padOscA.frequency.setTargetAtTime(130.81, now, 0.2); // C3
      this.padOscB.frequency.setTargetAtTime(196.0, now, 0.2); // G3
      this.padGain.gain.setTargetAtTime(0.24, now, 0.2);
    } else if (this.phase === 'ocean') {
      this.crowdFilter.frequency.setTargetAtTime(560, now, 0.35);
      this.crowdGain.gain.setTargetAtTime(0.32, now, 0.35);
      this.padOscA.frequency.setTargetAtTime(146.83, now, 0.35); // D3
      this.padOscB.frequency.setTargetAtTime(220.0, now, 0.35); // A3
      this.padGain.gain.setTargetAtTime(0.22, now, 0.35);
    } else {
      // encore
      this.crowdFilter.frequency.setTargetAtTime(1250, now, 0.2);
      this.crowdGain.gain.setTargetAtTime(0.76, now, 0.2);
      this.padOscA.frequency.setTargetAtTime(164.81, now, 0.2); // E3
      this.padOscB.frequency.setTargetAtTime(246.94, now, 0.2); // B3
      this.padGain.gain.setTargetAtTime(0.24, now, 0.2);
    }
  }

  private triggerSubKick(): void {
    if (!this.ctx || !this.masterGain || !this.active) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      const peak = this.phase === 'ocean' ? 0.16 : this.phase === 'opening' ? 0.32 : 0.48;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(108, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // ignore kick scheduling errors
    }
  }
}
