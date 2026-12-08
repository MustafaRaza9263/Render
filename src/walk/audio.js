// Procedural footsteps for Walk mode (Web Audio; no sound files). One short filtered noise burst plus a low thump
// per footfall, shaped by the surface. Created on the first walk (a user gesture), muted from the settings popup.

const SURF = {
  //        band-pass Hz, Q,  noise gain, thump Hz, thump gain, decay s
  concrete: [1700, 0.9, 0.22, 90, 0.35, 0.09],
  street:   [1400, 0.8, 0.24, 85, 0.32, 0.10],
  tile:     [2600, 1.4, 0.20, 120, 0.25, 0.07],
  stairs:   [900, 0.9, 0.18, 70, 0.55, 0.12],
  grass:    [3800, 0.6, 0.16, 60, 0.08, 0.14],
};

export class Footsteps {
  constructor() {
    this.ctx = null;
    this.noise = null;
    this.out = null;
    this.on = true;
  }

  /** Call from a user gesture (the Walk button) so the browser lets the context start. */
  wake() {
    if (!this.on) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.55;
        this.out.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.25);
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch { this.ctx = null; }
  }

  setOn(on) {
    this.on = !!on;
    if (this.ctx) { if (on) this.ctx.resume(); else this.ctx.suspend(); }
  }

  /** One footfall. kind: 'concrete' | 'street' | 'tile' | 'stairs' | 'grass'; k: loudness 0..1.5 (speed). */
  step(kind, k = 1) {
    const c = this.ctx;
    if (!this.on || !c || c.state !== 'running') return;
    const [f, q, ng, tf, tg, dec] = SURF[kind] || SURF.concrete;
    const t = c.currentTime + 0.005;
    const v = Math.min(1.5, k) * (0.85 + Math.random() * 0.3);
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * (0.9 + Math.random() * 0.2);
    bp.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(ng * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dec);
    src.connect(bp).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.1, dec + 0.02);
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(tf * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(tf, t + 0.05);
    const og = c.createGain();
    og.gain.setValueAtTime(0, t);
    og.gain.linearRampToValueAtTime(tg * v, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0008, t + dec * 0.9);
    o.connect(og).connect(this.out);
    o.start(t);
    o.stop(t + dec + 0.02);
  }

  /** Landing after a jump or a drop; impact in m/s. */
  land(kind, impact) {
    const k = Math.min(1.5, 0.5 + impact / 5);
    this.step(kind, k);
    if (impact > 3) setTimeout(() => this.step(kind, k * 0.6), 70);
  }
}
