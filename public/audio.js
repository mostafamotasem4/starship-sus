// Minimal procedural Web Audio API synthesizer (no external assets)
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('starship_sus_muted') === '1';
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    localStorage.setItem('starship_sus_muted', this.muted ? '1' : '0');
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone(freq, endFreq, duration, type = 'sine', volume = 0.14, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(name) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    switch (name) {
      case 'kill':
        this.tone(180, 45, 0.22, 'sawtooth', 0.2);
        this.tone(90, 32, 0.28, 'square', 0.12, 0.03);
        break;
      case 'report':
        this.tone(520, 440, 0.18, 'square', 0.15);
        this.tone(440, 520, 0.22, 'square', 0.15, 0.18);
        break;
      case 'emergency':
        this.tone(660, 480, 0.2, 'sawtooth', 0.16);
        this.tone(660, 480, 0.2, 'sawtooth', 0.16, 0.22);
        this.tone(880, 620, 0.28, 'sawtooth', 0.16, 0.44);
        break;
      case 'taskDone':
        this.tone(523, 523, 0.1, 'triangle', 0.14);
        this.tone(659, 659, 0.1, 'triangle', 0.14, 0.09);
        this.tone(784, 784, 0.2, 'triangle', 0.16, 0.18);
        break;
      case 'vent':
        this.tone(240, 90, 0.16, 'triangle', 0.14);
        break;
      case 'vote':
        this.tone(600, 740, 0.08, 'sine', 0.12);
        break;
      case 'eject':
        this.tone(360, 120, 0.5, 'sine', 0.14);
        this.tone(180, 80, 0.45, 'triangle', 0.1, 0.25);
        break;
      case 'alarm':
        this.tone(540, 360, 0.26, 'sawtooth', 0.12);
        this.tone(540, 360, 0.26, 'sawtooth', 0.12, 0.3);
        break;
      case 'win':
        this.tone(440, 440, 0.14, 'triangle', 0.14);
        this.tone(554, 554, 0.14, 'triangle', 0.14, 0.12);
        this.tone(659, 659, 0.14, 'triangle', 0.14, 0.24);
        this.tone(880, 880, 0.35, 'triangle', 0.16, 0.36);
        break;
      case 'lose':
        this.tone(320, 260, 0.22, 'sawtooth', 0.12);
        this.tone(240, 160, 0.35, 'sawtooth', 0.12, 0.2);
        break;
      case 'error':
        this.tone(190, 140, 0.15, 'square', 0.1);
        break;
      default:
        break;
    }
  }
}

export const sfx = new SoundFX();
