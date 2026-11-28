/**
 * Four small synthetic sounds for the Examiner's work: paper taken up, a stamp, a Finding
 * that holds and one that fails. They play only while the visitor has station sound on, at
 * the station's own volume, and make no network request.
 */
export function createCues({ audio }) {
  let context = null, noise = null;

  function ready() {
    const station = audio();
    if (!station?.enabled || document.hidden) return null;
    try {
      context ??= new (window.AudioContext || window.webkitAudioContext)();
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    } catch { return null; }
  }

  function tone(ctx, out, at, frequency, length, peak, type = 'sine', glide = 0) {
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (glide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, frequency + glide), at + length);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + .012);
    gain.gain.exponentialRampToValueAtTime(.0005, at + length);
    oscillator.connect(gain).connect(out);
    oscillator.start(at); oscillator.stop(at + length + .03);
  }

  function rustle(ctx, out, at, length, peak, pitch) {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * .4, ctx.sampleRate);
      const data = noise.getChannelData(0);
      // A fixed sequence: the same paper every time.
      let seed = 9173;
      for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = seed / 1073741823.5 - 1; }
    }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = noise;
    filter.type = 'bandpass'; filter.frequency.value = pitch; filter.Q.value = .8;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + .015);
    gain.gain.exponentialRampToValueAtTime(.0005, at + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(at); source.stop(at + length + .03);
  }

  return {
    /** 'paper', 'stamp', 'holds' or 'fails'. Silent unless station sound is on. */
    play(name) {
      const ctx = ready();
      if (!ctx) return false;
      const out = ctx.createGain(), at = ctx.currentTime + .01;
      out.gain.value = Math.max(0, Math.min(1, audio().volume ?? .55)) * .5;
      out.connect(ctx.destination);
      if (name === 'paper') { rustle(ctx, out, at, .16, .5, 3200); rustle(ctx, out, at + .07, .12, .3, 4600); }
      else if (name === 'stamp') { tone(ctx, out, at, 120, .16, .9, 'sine', -60); rustle(ctx, out, at, .06, .5, 900); }
      else if (name === 'holds') { tone(ctx, out, at, 440, .5, .3, 'triangle'); tone(ctx, out, at + .14, 660, .7, .3, 'triangle'); tone(ctx, out, at, 110, .2, .7, 'sine', -50); }
      else if (name === 'fails') { tone(ctx, out, at, 196, .45, .32, 'triangle', -40); tone(ctx, out, at + .02, 98, .4, .4, 'sine', -20); }
      setTimeout(() => out.disconnect(), 1500);
      return true;
    },
    dispose() { context?.close?.().catch(() => {}); context = null; noise = null; },
  };
}
