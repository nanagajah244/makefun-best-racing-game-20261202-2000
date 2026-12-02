// Procedural sound for APEX MONSOON: everything is synthesized with WebAudio,
// so the game ships no audio files and makes no network request. Engine hum,
// tyre skid, drift whoosh, countdown beeps and a finish fanfare.
export function createAudio() {
  const audio = {
    ctx: null, engine: null, engineGain: null, skid: null, skidGain: null,
    enabled: true, started: false,
  };
  audio.ensure = function ensure() {
    if (audio.ctx) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audio.ctx = new Ctx();
      audio.engine = audio.ctx.createOscillator();
      audio.engine.type = 'sawtooth';
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 900;
      audio.engine.connect(filter); filter.connect(audio.engineGain); audio.engineGain.connect(audio.ctx.destination);
      audio.engine.start();
      const noise = audio.ctx.createBuffer(1, audio.ctx.sampleRate, audio.ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      audio.skid = audio.ctx.createBufferSource();
      audio.skid.buffer = noise; audio.skid.loop = true;
      const bp = audio.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 1.2;
      audio.skidGain = audio.ctx.createGain(); audio.skidGain.gain.value = 0;
      audio.skid.connect(bp); bp.connect(audio.skidGain); audio.skidGain.connect(audio.ctx.destination);
      audio.skid.start();
      audio.started = true;
    } catch { /* audio is decoration; silence never breaks the game */ }
  };
  audio.update = function update(speed, drifting, boosting) {
    if (!audio.ctx || !audio.enabled) return;
    const t = audio.ctx.currentTime;
    const rpm = 50 + Math.abs(speed) * 0.55 + (boosting ? 40 : 0);
    audio.engine.frequency.setTargetAtTime(rpm, t, 0.05);
    audio.engineGain.gain.setTargetAtTime(Math.abs(speed) > 5 ? 0.045 : 0, t, 0.1);
    audio.skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.05);
  };
  audio.beep = function beep(freq, dur = 0.12, vol = 0.12) {
    if (!audio.ctx || !audio.enabled) return;
    const o = audio.ctx.createOscillator(), g = audio.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + dur);
    o.connect(g); g.connect(audio.ctx.destination);
    o.start(); o.stop(audio.ctx.currentTime + dur);
  };
  audio.fanfare = function fanfare() {
    if (!audio.ctx || !audio.enabled) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => audio.beep(f, 0.28, 0.14), i * 130);
    });
  };
  audio.toggle = function toggle() { audio.enabled = !audio.enabled; return audio.enabled; };
  return audio;
}
