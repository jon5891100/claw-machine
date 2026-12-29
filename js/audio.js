/* 音效全部即時合成，不需要音檔 */
'use strict';
const Sfx = {
  ctx: null, on: true, motor: null,
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(f, d, o = {}) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + (o.at || 0), g = this.ctx.createGain(), s = this.ctx.createOscillator();
    s.type = o.type || 'square'; s.frequency.setValueAtTime(f, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + d);
    g.gain.setValueAtTime(o.v || 0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(g).connect(this.ctx.destination); s.start(t); s.stop(t + d);
  },
  coin() { this.tone(988, 0.09); this.tone(1319, 0.35, { at: 0.08 }); },
  drop() { this.tone(520, 0.4, { to: 180, type: 'triangle', v: 0.12 }); },
  close() { this.tone(150, 0.12, { to: 70, v: 0.1 }); },
  top() { this.tone(95, 0.18, { to: 45, v: 0.16, type: 'sawtooth' }); },
  slip() { this.tone(420, 0.5, { to: 110, type: 'triangle', v: 0.12 }); },
  tick() { this.tone(880, 0.05, { v: 0.04 }); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.22, { at: i * 0.1, v: 0.07 })); },
  hum(level) { // 天車馬達聲
    if (!this.ctx) return;
    if (!this.motor) {
      const s = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      s.type = 'sawtooth'; s.frequency.value = 70; f.type = 'lowpass'; f.frequency.value = 320; g.gain.value = 0;
      s.connect(f).connect(g).connect(this.ctx.destination); s.start(); this.motor = { s, g };
    }
    const t = this.ctx.currentTime;
    this.motor.g.gain.setTargetAtTime(this.on ? level * 0.05 : 0, t, 0.05);
    this.motor.s.frequency.setTargetAtTime(60 + level * 45, t, 0.05);
  },
};
