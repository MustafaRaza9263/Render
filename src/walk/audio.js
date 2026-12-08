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

  /** Filtered noise burst: band-pass f Hz, gain peak g, attack a s, decay d s, starting `at` s from now. */
  burst(f, q, g, a, d, at = 0, rate = 1) {
    const c = this.ctx;
    const t = c.currentTime + 0.005 + at;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    const gn = c.createGain();
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(g, t + a);
    gn.gain.exponentialRampToValueAtTime(0.0008, t + a + d);
    src.connect(bp).connect(gn).connect(this.out);
    src.start(t, Math.random() * 0.05, Math.min(0.24, a + d + 0.02));
  }

  /** Low sine knock: f Hz falling to 0.6 f, gain g, decay d s, `at` s from now. */
  knock(f, g, d, at = 0) {
    const c = this.ctx;
    const t = c.currentTime + 0.005 + at;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + d);
    const g0 = c.createGain();
    g0.gain.setValueAtTime(0, t);
    g0.gain.linearRampToValueAtTime(g, t + 0.004);
    g0.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g0).connect(this.out);
    o.start(t); o.stop(t + d + 0.02);
  }

  /**
   * PR-4 door sounds. kind: 'swing' (wood / painted leaves), 'steel' (stair and service doors), 'slide' (pocket and
   * automatic glass sliders). opening: true when it starts to open, false when it starts to close (the shut lands
   * at the end of the 0.5 s swing).
   */
  door(kind, opening) {
    const c = this.ctx;
    if (!this.on || !c || c.state !== 'running') return;
    if (kind === 'slide') {
      // soft roller whoosh, then a felt stop
      this.burst(700, 0.7, 0.05, 0.12, 0.12, 0, 0.6);
      this.burst(500, 0.7, 0.04, 0.05, 0.08, 0.22, 0.5);
      this.knock(opening ? 140 : 110, 0.08, 0.08, 0.45);
      return;
    }
    const steel = kind === 'steel';
    if (opening) {
      // latch click, then the air of the leaf
      this.burst(steel ? 3200 : 2600, 3, 0.16, 0.002, 0.03);
      this.burst(steel ? 2100 : 1800, 4, 0.07, 0.002, 0.03, 0.05);
      this.burst(450, 0.6, 0.035, 0.15, 0.25, 0.06, 0.5);
    } else {
      this.burst(450, 0.6, 0.03, 0.12, 0.2, 0, 0.5);
      // the leaf meets the stop: a thud and the latch
      this.knock(steel ? 120 : 85, steel ? 0.3 : 0.38, steel ? 0.16 : 0.12, 0.46);
      this.burst(steel ? 2400 : 1500, 1.2, 0.12, 0.003, 0.06, 0.46);
      this.burst(3000, 3, 0.1, 0.002, 0.025, 0.49);
    }
  }

  /** PR-5 lift arrival chime: two soft bell tones (each with two partials). */
  ding() {
    const c = this.ctx;
    if (!this.on || !c || c.state !== 'running') return;
    const t = c.currentTime + 0.01;
    for (const [f, at] of [[1319, 0], [1047, 0.34]]) {
      for (const [m, g] of [[1, 0.075], [2.76, 0.014], [5.4, 0.005]]) {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * m;
        const g0 = c.createGain();
        g0.gain.setValueAtTime(0, t + at);
        g0.gain.linearRampToValueAtTime(g, t + at + 0.006);
        g0.gain.exponentialRampToValueAtTime(0.0005, t + at + 1.6 / m);
        o.connect(g0).connect(this.out);
        o.start(t + at);
        o.stop(t + at + 1.7);
      }
    }
  }

  /** PR-5 lift button press: a short click. */
  button() {
    const c = this.ctx;
    if (!this.on || !c || c.state !== 'running') return;
    this.burst(2800, 3, 0.07, 0.002, 0.02);
    this.knock(320, 0.05, 0.03, 0.005);
  }

  /** PR-5 lift travel hum (motor, ropes and air), level 0..1; 0 fades it out. */
  hum(level) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (!this.humG) {
      if (level <= 0) return;
      this.humG = c.createGain();
      this.humG.gain.value = 0;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 320; lp.Q.value = 0.7;
      lp.connect(this.humG).connect(this.out);
      for (const [type, f, g] of [['sawtooth', 47, 0.5], ['sine', 94, 0.6], ['sine', 141, 0.2]]) {
        const o = c.createOscillator();
        o.type = type; o.frequency.value = f;
        const og = c.createGain(); og.gain.value = g;
        o.connect(og).connect(lp);
        o.start();
      }
      const n = c.createBufferSource();
      n.buffer = this.noise; n.loop = true; n.playbackRate.value = 0.5;
      const ng = c.createGain(); ng.gain.value = 0.8;
      n.connect(ng).connect(lp);
      n.start();
    }
    const v = this.on ? Math.max(0, Math.min(1, level)) * 0.06 : 0;
    if (Math.abs(v - (this.humV || 0)) > 0.002) { this.humG.gain.setTargetAtTime(v, c.currentTime, 0.2); this.humV = v; }
  }

  /** Landing after a jump or a drop; impact in m/s. */
  land(kind, impact) {
    const k = Math.min(1.5, 0.5 + impact / 5);
    this.step(kind, k);
    if (impact > 3) setTimeout(() => this.step(kind, k * 0.6), 70);
  }
}
