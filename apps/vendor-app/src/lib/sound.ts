/**
 * Custom RocketWheel incoming-order alert chime using Web Audio API.
 * Plays an unmistakable rising triple-tone alert without external audio files
 * that could fail to load on offline/restricted devices.
 */
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

export function playRocketWheelOrderChime(urgent = false) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = urgent ? [587.33, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = i % 2 === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.14);
    gain.gain.setValueAtTime(0.001, now + i * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.32, now + i * 0.14 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.14);
    osc.stop(now + i * 0.14 + 0.38);
  });
}
