/** The drone's voice: browser speech when switched on, captions always. */
type Listener = (text: string) => void;
let on = false;
let until = 0;
let started = 0;
let caption: Listener = () => {};
const synth: SpeechSynthesis | undefined = window.speechSynthesis;

function pickVoice() {
  const all = synth?.getVoices().filter(v => v.lang.startsWith('en')) ?? [];
  return all.find(v => /natural|google|samantha|daniel/i.test(v.name)) ?? all[0] ?? null;
}
synth?.getVoices();

export const voice = {
  get on() { return on; },
  get supported() { return !!synth; },
  set(v: boolean) { on = v; if (!v) synth?.cancel(); },
  onCaption(f: Listener) { caption = f; },
  say(text: string) {
    caption(text);
    started = performance.now();
    until = started + 500 + text.length * 48;
    if (!on || !synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = pickVoice();
    u.lang = u.voice?.lang ?? 'en-US';
    u.pitch = 1.35;
    u.rate = 1.06;
    const mine = started;
    u.onstart = () => { if (mine === started) until = Infinity; };
    u.onend = u.onerror = () => { if (mine === started) until = performance.now(); };
    synth.speak(u);
  },
  hush() { until = 0; synth?.cancel(); },
  /** 0..1, how open the mouth is right now */
  level(t: number) {
    if (performance.now() > until) return 0;
    return 0.35 + 0.65 * Math.abs(Math.sin(t * 13) * Math.sin(t * 7.3 + 1) + 0.25 * Math.sin(t * 31));
  },
  get talking() { return performance.now() <= until; },
};
