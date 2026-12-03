/**
 * Two soft pops made in the page with Web Audio: no audio files. Silent until the visitor has
 * clicked or pressed a key (browsers require it, and the page should not make noise on its own),
 * and silent when the "?" view's switch is off. The choice is kept in localStorage when it exists
 * and in memory when it does not (private modes, sandboxed hosts).
 */
const KEY = "changeme:sound";
let memory = true;
let armed = false;
let ctx: AudioContext | null = null;

export function readSoundPref(): boolean {
  try { const v = localStorage.getItem(KEY); return v === null ? memory : v !== "off"; } catch { return memory; }
}
export function writeSoundPref(on: boolean): void {
  memory = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* storage unavailable: memory only */ }
}
/** Called from the first pointer or key event; never from a timer. */
export function armSound(): void { armed = true; }
export const soundArmed = () => armed;

/** Peak gain is 0.05 for your own wish and 0.025 for others: a quiet click, never louder. */
export const POP = { mine: { from: 740, to: 380, peak: 0.05 }, other: { from: 520, to: 300, peak: 0.025 } } as const;

export function pop(kind: keyof typeof POP): boolean {
  if (!armed || !readSoundPref()) return false;
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return false;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const p = POP[kind], t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(p.from, t);
    o.frequency.exponentialRampToValueAtTime(p.to, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(p.peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.14);
    return true;
  } catch { return false; }
}
