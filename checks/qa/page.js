// Runs the page itself, src/main.js and all it loads, in jsc: a pretend document, a pretend WebGL, a clock that is wound by hand, and somebody at the wheel
// and the pause button who shows it no mercy. So the easing of the pause and the scrolling is the page's own, and nothing of it is written down again here.

import { pretendPage, pretendGraphics } from './uniforms.js';

const TALL = 1117;                                        // px, of the window
/**
 * What hands do, as { at: seconds, px | press }: px is how far the page has moved when the next frame looks, all at once. Browsers smooth some of
 * this themselves, and some of them do not.
 */
const every = (from, step, many, px) => Array.from({ length: many }, (_, i) => ({ at: from + i * step, px: typeof px === 'function' ? px(i) : px }));
export const HANDS = {
  /** The pause button: stopped, started, and pressed again before it has come to rest. */
  button: [2, 5, 7, 7.15, 9, 9.3, 9.6, 9.8, 12].map((at) => ({ at, press: true })),
  /** A mouse wheel with hard notches: one, a burst, and a burst the other way at once. */
  wheel: [{ at: 2, px: 100 }, ...every(5, 0.04, 10, 100), ...every(5.42, 0.04, 14, -100), ...every(10, 0.3, 6, 100)],
  /** The scrollbar pulled two screens away between one frame and the next, and three back. */
  yank: [{ at: 2, px: 2 * TALL }, { at: 4, px: -3 * TALL }, { at: 4.3, px: 2 * TALL }, { at: 9, px: -TALL }],
  /** Flings on a trackpad: at full speed from the first frame, caught dead, and thrown the other way. */
  fling: [...every(2, 1 / 60, 90, (i) => 70 * Math.exp(-i / 25)), ...every(5, 1 / 60, 20, (i) => 90 * Math.exp(-i / 25)), ...every(5.4, 1 / 60, 90, (i) => -90 * Math.exp(-i / 25))],
  /** Both at once: scrolled while it is stopped, and stopped and started while it is scrolled. */
  both: [{ at: 2, press: true }, ...every(2.1, 0.05, 12, 100), { at: 4, press: true }, ...every(4, 0.05, 12, -130), { at: 4.3, press: true }, { at: 4.5, press: true }, { at: 9, px: TALL }, { at: 9.1, press: true }, { at: 11, press: true }],
  /** Nobody touches it, but the computer is busy: single frames that come late, and then every frame late for a second, long enough after the opening for pace.js to stop and listen again. */
  busy: [],
};
export const LASTS = 15;

/** The moments at which the browser asks for a frame, in seconds. */
function beats(hand, rate, random) {
  const list = [];
  for (let t = 0.5; t < LASTS;) {
    list.push(t);
    t += hand !== 'busy' ? 1 / rate : t > 11.5 && t < 12.5 ? 1 / 30 : random() < 0.02 ? (2 + Math.floor(random() * 5)) / rate : 1 / rate;
  }
  return list;
}

/**
 * Opens the page at a position, and gives what is needed to play it: page.play(hand, rate, random, each) calls each({ dt, drew }) after every frame the
 * browser asks for. drew says whether the page drew a new picture, or left the last one up.
 */
export async function openPage(root, schema, journey) {
  pretendPage();
  const graphics = pretendGraphics(schema), listeners = {}, waiting = [];
  const element = () => ({ hidden: false, textContent: '', dataset: {}, style: {}, classList: { add() {}, remove() {}, contains: () => false }, setAttribute() {}, querySelector: element,
    heard: {}, addEventListener(name, f) { (this.heard[name] ??= []).push(f); } });
  const button = element(), body = element(), top = Object.assign(element(), { scrollHeight: 4 * TALL });     // .stretch in styles.css
  Object.assign(globalThis, {
    window: globalThis, innerWidth: 1728, innerHeight: TALL, scrollY: 0, history: {}, navigator: {}, location: { search: `?journey=${journey}`, href: '' },
    document: { getElementById: (id) => (id === 'scope' ? graphics.canvas : id === 'pause' ? button : element()), documentElement: top, body, addEventListener() {}, visibilityState: 'visible' },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    URLSearchParams: class { constructor(words) { this.all = new Map(words.replace(/^\?/, '').split('&').filter(Boolean).map((w) => w.split('='))); } get(k) { return this.all.get(k) ?? null; } has(k) { return this.all.has(k); } },
    addEventListener: (name, f) => { (listeners[name] ??= []).push(f); }, removeEventListener() {}, clearTimeout() {}, setTimeout: () => 0,
    scrollTo: (_, y) => { globalThis.scrollY = Math.min(top.scrollHeight - TALL, Math.max(0, Math.round(y))); },
    requestAnimationFrame: (f) => { waiting.push(f); return waiting.length; },
  });
  await import(`${root}/src/main.js`);
  if (!globalThis.kaleidoscope || !waiting.length) throw new Error('src/main.js did not start: it asked for no frame');
  return {
    graphics, kaleidoscope: globalThis.kaleidoscope,
    play(hand, rate, random, each) {
      const doing = [...HANDS[hand]].sort((a, b) => a.at - b.at);
      let last = null;
      for (const t of beats(hand, rate, random)) {
        while (doing.length && doing[0].at <= t) {
          const { px, press } = doing.shift();
          if (px) globalThis.scrollTo(0, globalThis.scrollY + px);
          if (press) for (const f of button.heard.click ?? []) f({ detail: 1 });
        }
        const before = graphics.drawn;
        for (const f of waiting.splice(0)) f(1000 * t);
        each({ time: t, dt: last === null ? 1 / rate : t - last, drew: graphics.drawn > before });
        last = t;
      }
    },
  };
}
