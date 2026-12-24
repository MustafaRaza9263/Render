// Cinematic Tour Audio Engine:
// 1. Lazy-loaded neural voiceover narration (public/audio/tour/ch1.mp3 .. ch8.mp3)
// 2. Zero-byte procedural Web Audio API luxury architectural film score with automatic music ducking
// Zero network cost on initial page load — nothing loads or initializes until the user starts the tour.

const BASE_AUDIO = `${import.meta.env.BASE_URL}audio/tour/`;

// Warm, expansive architectural chord progression (Hz) — Dm9 -> Fmaj9 -> Bbmaj7 -> Csus2 -> Gm9 -> Dm9 -> Am7 -> Dmaj9
const CHORDS = [
  [146.83, 220.00, 261.63, 329.63, 440.00], // Ch1: Dm9 (cloud descent & close-up reveal)
  [174.61, 220.00, 261.63, 329.63, 392.00], // Ch2: Fmaj9 (city connectivity & Lucky One Mall)
  [130.81, 196.00, 293.66, 392.00, 440.00], // Ch3: Csus2 (seven iconic towers)
  [196.00, 233.08, 293.66, 349.23, 440.00], // Ch4: Gm9 (serene courtyard)
  [146.83, 220.00, 261.63, 329.63, 523.25], // Ch5: Dm9 high (elevated skybridge @ 20F)
  [110.00, 164.81, 220.00, 261.63, 329.63], // Ch6: Am7 (tailored 2-6 bed residences)
  [146.83, 220.00, 293.66, 369.99, 440.00], // Ch7: Dmaj9 (golden-hour to luminous nightfall)
];

export function createTourAudio() {
  let ctx = null;
  let masterGain = null;
  let musicBus = null;
  let padFilter = null;
  let padVoices = [];
  let subOsc = null;
  let subGain = null;
  let lfo = null;
  let scoreRunning = false;

  let muted = false;
  let paused = false;
  let activeVo = null;
  let activeIndex = -1;
  const audioCache = new Map(); // index -> HTMLAudioElement

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();

    // Master bus -> soft dynamics compressor -> destination
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.25;

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 1;
    masterGain.connect(comp);
    comp.connect(ctx.destination);

    // Music bus with warm lowpass + gentle stereo delay shimmer
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.0001;

    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 680;
    padFilter.Q.value = 0.65;

    // Gentle lush stereo delay tail
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.34;
    delayR.delayTime.value = 0.49;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.28;
    fbR.gain.value = 0.25;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.22;
    const merger = ctx.createChannelMerger(2);

    padFilter.connect(musicBus);
    padFilter.connect(delayL);
    padFilter.connect(delayR);
    delayL.connect(fbL); fbL.connect(delayR);
    delayR.connect(fbR); fbR.connect(delayL);
    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);
    merger.connect(wetGain);
    wetGain.connect(musicBus);

    musicBus.connect(masterGain);

    // Slow breathing filter LFO (0.09 Hz) for organic film-score movement
    lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();

    return ctx;
  }

  function startScore(chordIdx = 0) {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});

    if (scoreRunning) {
      morphChord(chordIdx);
      return;
    }
    scoreRunning = true;
    const now = c.currentTime;
    const freqs = CHORDS[chordIdx % CHORDS.length];

    // 5-note warm detuned string/synth ensemble (2 slightly detuned oscillators per note)
    padVoices = freqs.map((f, i) => {
      const oscA = c.createOscillator();
      const oscB = c.createOscillator();
      oscA.type = i === 0 ? 'triangle' : 'sawtooth';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(f, now);
      oscB.frequency.setValueAtTime(f * 1.0032, now); // warm chorus detune

      const vGain = c.createGain();
      vGain.gain.value = i === 0 ? 0.14 : i === 4 ? 0.045 : 0.068;

      oscA.connect(vGain);
      oscB.connect(vGain);
      vGain.connect(padFilter);
      oscA.start(now);
      oscB.start(now);
      return { oscA, oscB, vGain };
    });

    // Warm sub-bass foundation
    subOsc = c.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(freqs[0] * 0.5, now);
    subGain = c.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.11, now + 2.0);
    subOsc.connect(subGain);
    subGain.connect(musicBus);
    subOsc.start(now);

    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(0.0001, now);
    musicBus.gain.linearRampToValueAtTime(0.22, now + 2.2);
  }

  function morphChord(chordIdx) {
    if (!ctx || !scoreRunning || !padVoices.length) return;
    const now = ctx.currentTime;
    const freqs = CHORDS[chordIdx % CHORDS.length];
    const glide = 2.1;
    padVoices.forEach((v, i) => {
      const f = freqs[i] || freqs[freqs.length - 1];
      v.oscA.frequency.cancelScheduledValues(now);
      v.oscB.frequency.cancelScheduledValues(now);
      v.oscA.frequency.setTargetAtTime(f, now, glide * 0.35);
      v.oscB.frequency.setTargetAtTime(f * 1.0032, now, glide * 0.35);
    });
    if (subOsc) {
      subOsc.frequency.cancelScheduledValues(now);
      subOsc.frequency.setTargetAtTime(freqs[0] * 0.5, now, glide * 0.35);
    }
    // Slightly brighten filter on the grand finale
    if (padFilter) {
      padFilter.frequency.setTargetAtTime(chordIdx === 7 ? 960 : 680, now, 1.2);
    }
  }

  function setDucking(ducked) {
    if (!ctx || !musicBus || !scoreRunning) return;
    const now = ctx.currentTime;
    const target = ducked ? 0.11 : 0.24;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(target, now, ducked ? 0.25 : 0.65);
  }

  // Deep cinematic sub-bass & airy swell when breaking through the clouds in Chapter 1
  function triggerCloudSwell() {
    const c = ensureContext();
    if (!c || muted) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.exponentialRampToValueAtTime(73.42, now + 2.6);
    osc.frequency.exponentialRampToValueAtTime(48, now + 4.4);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 1.8);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4.5);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 4.6);
  }

  // Subtle airy silk transition swell between chapters
  function triggerTransitionSwell() {
    const c = ensureContext();
    if (!c || muted) return;
    const now = c.currentTime;
    const len = Math.floor(c.sampleRate * 1.1);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    const src = c.createBufferSource();
    src.buffer = buf;

    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.55);
    bp.frequency.exponentialRampToValueAtTime(280, now + 1.05);
    bp.Q.value = 1.6;

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.08);

    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + 1.1);
  }

  const blobUrlPromises = new Map();
  function loadChapterBlobUrl(index) {
    if (blobUrlPromises.has(index)) return blobUrlPromises.get(index);
    const p = fetch(`${BASE_AUDIO}ch${index + 1}.b64`)
      .then((r) => {
        if (!r.ok) throw new Error('b64 fetch failed');
        return r.text();
      })
      .then((b64) => {
        const bin = atob(b64.trim());
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      })
      .catch(() => `${BASE_AUDIO}ch${index + 1}.mp3`);
    blobUrlPromises.set(index, p);
    return p;
  }

  function getAudioEl(index) {
    if (audioCache.has(index)) return audioCache.get(index);
    const el = new Audio();
    el.preload = 'auto';
    audioCache.set(index, el);
    loadChapterBlobUrl(index).then((url) => {
      if (el.src !== url) el.src = url;
    });
    return el;
  }

  function preloadChapter(index) {
    if (index < 0 || index >= CHORDS.length) return;
    getAudioEl(index);
  }

  function stopVo() {
    if (activeVo) {
      try {
        activeVo.onended = null;
        activeVo.pause();
        activeVo.currentTime = 0;
      } catch { /* ok */ }
      activeVo = null;
    }
    setDucking(false);
  }

  function playChapter(index) {
    activeIndex = index;
    paused = false;
    startScore(index);
    if (index === 0) triggerCloudSwell();
    else triggerTransitionSwell();

    stopVo();
    // Preload next chapter while current plays
    preloadChapter(index + 1);

    const el = getAudioEl(index);
    el.muted = muted;
    el.volume = 0.94;
    try { el.currentTime = 0; } catch { /* ok */ }
    activeVo = el;

    el.onended = () => {
      if (activeVo === el) setDucking(false);
    };

    // Slight cinematic beat (0.35s) before narrator begins speaking
    loadChapterBlobUrl(index).then((url) => {
      if (el.src !== url) el.src = url;
      setTimeout(() => {
        if (activeVo !== el || paused) return;
        setDucking(true);
        el.play().catch(() => {
          setDucking(false);
        });
      }, 350);
    });
  }

  function setMuted(next) {
    muted = !!next;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.08);
    }
    if (activeVo) {
      activeVo.muted = muted;
      if (!muted && !paused && activeVo.paused && activeVo.currentTime < (activeVo.duration || 1)) {
        activeVo.play().catch(() => {});
      }
    }
  }

  function pause() {
    paused = true;
    if (activeVo) { try { activeVo.pause(); } catch { /* ok */ } }
    if (musicBus && ctx && scoreRunning) {
      musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.18);
    }
  }

  function resume() {
    paused = false;
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (activeVo && activeVo.paused && activeVo.currentTime < (activeVo.duration || 99)) {
      setDucking(true);
      activeVo.play().catch(() => {});
    } else {
      setDucking(false);
    }
  }

  function stop() {
    paused = false;
    stopVo();
    if (ctx && scoreRunning) {
      const now = ctx.currentTime;
      if (musicBus) {
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(0.0001, now, 0.25);
      }
      const voices = padVoices;
      const sub = subOsc;
      padVoices = [];
      subOsc = null;
      scoreRunning = false;
      setTimeout(() => {
        voices.forEach((v) => { try { v.oscA.stop(); v.oscB.stop(); } catch { /* ok */ } });
        if (sub) { try { sub.stop(); } catch { /* ok */ } }
      }, 900);
    }
  }

  return {
    playChapter,
    preloadChapter,
    setMuted,
    isMuted: () => muted,
    pause,
    resume,
    stop,
    getActiveIndex: () => activeIndex,
    getVoiceTime: () => {
      if (!activeVo) return { time: -1, active: false };
      const playing = !activeVo.paused && !activeVo.ended && activeVo.currentTime > 0;
      return { time: activeVo.currentTime || 0, active: playing || activeVo.ended };
    },
  };
}
