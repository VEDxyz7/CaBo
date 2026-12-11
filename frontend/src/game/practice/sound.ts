/** Tiny local synthesized cues. Audio starts only after a user gesture. */
export function playCue(context: AudioContext, kind: string, volume: number) {
  if (volume <= 0 || context.state !== "running") return;
  const start = context.currentTime; const oscillator = context.createOscillator(); const gain = context.createGain();
  oscillator.type = "sine"; oscillator.frequency.setValueAtTime(kind === "incorrect" ? 180 : kind === "cabo" ? 660 : kind === "reveal" ? 880 : kind === "correct" ? 720 : 420, start);
  oscillator.frequency.exponentialRampToValueAtTime(kind === "incorrect" ? 100 : 560, start + 0.12);
  gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.09), start + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
  oscillator.connect(gain); gain.connect(context.destination); oscillator.start(start); oscillator.stop(start + 0.19);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}
