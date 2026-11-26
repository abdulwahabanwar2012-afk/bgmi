import { WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playGunshot(weapon: WeaponId, distance = 0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const atten = distance <= 2 ? 1 : Math.max(0.04, 1 / (1 + distance * 0.032));
    if (atten < 0.05) return;

    const master = this.ctx.createGain();
    master.gain.setValueAtTime(atten * 0.42, now);
    master.connect(this.ctx.destination);

    // 1. Sub/Body Punch
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    let startFreq = 165;
    let endFreq = 42;
    let punchDur = 0.095;
    let crackFreq = 1450;
    let crackDur = 0.14;

    if (weapon === 'akm') {
      startFreq = 135;
      endFreq = 34;
      punchDur = 0.13;
      crackFreq = 1150;
      crackDur = 0.18;
    } else if (weapon === 'ump45') {
      startFreq = 210;
      endFreq = 64;
      punchDur = 0.065;
      crackFreq = 1900;
      crackDur = 0.09;
    } else if (weapon === 'kar98k') {
      startFreq = 120;
      endFreq = 26;
      punchDur = 0.22;
      crackFreq = 980;
      crackDur = 0.34;
    }

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + punchDur);
    oscGain.gain.setValueAtTime(0.85, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + punchDur);
    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(now);
    osc.stop(now + punchDur + 0.02);

    // 2. Ballistic Crack (filtered noise)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = distance > 30 ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(distance > 30 ? Math.max(420, crackFreq * 0.55) : crackFreq, now);
    filter.Q.setValueAtTime(distance > 30 ? 0.7 : 0.9, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(weapon === 'kar98k' ? 1.15 : 0.9, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    noise.start(now);
    noise.stop(now + crackDur + 0.02);

    // 3. Mechanical Bolt Rack for Kar98k (player only)
    if (weapon === 'kar98k' && distance <= 2) {
      this.scheduleClick(now + 0.36, 2200, 0.045, 0.14);
      this.scheduleClick(now + 0.52, 1650, 0.055, 0.16);
      this.scheduleClick(now + 0.68, 2500, 0.04, 0.12);
    }
  }

  private scheduleClick(time: number, freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, time);
    bp.Q.setValueAtTime(4.5, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  public playHitmarker(headshot: boolean, killed: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    if (headshot) {
      // Iconic crisp metallic helmet "dink"
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2480, now);
      osc.frequency.exponentialRampToValueAtTime(1420, now + 0.11);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else {
      // Crisp tactical body hit tick
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1300, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.05);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    if (killed) {
      const kOsc = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(520, now + 0.03);
      kOsc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
      kg.gain.setValueAtTime(0.18, now + 0.03);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      kOsc.connect(kg);
      kg.connect(this.ctx.destination);
      kOsc.start(now + 0.03);
      kOsc.stop(now + 0.2);
    }
  }

  public playReloadStart(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.scheduleClick(now + 0.05, 1900, 0.05, 0.16);
    this.scheduleClick(now + 0.26, 1200, 0.07, 0.14);
  }

  public playReloadComplete(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.scheduleClick(now + 0.02, 2400, 0.05, 0.2);
    this.scheduleClick(now + 0.14, 3100, 0.045, 0.18);
  }

  public playEmptyClick(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    this.scheduleClick(this.ctx.currentTime, 3200, 0.028, 0.15);
  }

  public playFootstep(sprint: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(sprint ? 560 : 380, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.095 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.085);
  }

  public playPickup(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playPlayerHit(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playHealComplete(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      g.gain.setValueAtTime(0.12, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.24);
    });
  }

  public playVictory(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      g.gain.setValueAtTime(0.18, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.55);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.58);
    });
  }
}
