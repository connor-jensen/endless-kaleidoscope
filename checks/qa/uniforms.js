// Finds out what the page would hand its shader for a frame, by running src/renderer.js itself against a pretend WebGL that only takes notes.
// So an input that is added to the shaders and the renderer is in the checks at once, and nothing about them is written down twice.

/** Things a page has and jsc has not. */
export function pretendPage() {
  const nothing = () => {};
  globalThis.console ??= { log: nothing, warn: nothing, error: (...what) => printErr(what.join(' ')) };
  globalThis.screen ??= { width: 1728, height: 1117 };
  globalThis.innerHeight ??= 1117;
  globalThis.devicePixelRatio ??= 1;
  globalThis.addEventListener ??= nothing;
  globalThis.URL ??= class { constructor(path, base) { this.href = path.startsWith('./') ? base.replace(/[^/]*$/, '') + path.slice(2) : path; } toString() { return this.href; } };
  globalThis.fetch ??= async (url) => ({ ok: true, status: 200, text: async () => readFile(String(url).replace(/^file:\/\//, '')) });
}

/** A WebGL that takes notes: take(out, at) has it write the inputs it is handed from then on into `out`, a slot of four floats for each. */
export function pretendGraphics(schema, keep = null) {
  let out = null, start = 0, drawn = 0;
  const unknown = new Set();
  const write = (place, values, each) => {
    if (!out || !place) return;
    for (let i = 0; i * each < values.length; i++) for (let k = 0; k < each; k++) out[start + 4 * (place.slot + i) + k] = values[i * each + k];
  };
  const known = {
    getUniformLocation: (_, name) => {
      const plain = name.replace(/\[0\]$/, ''), slot = schema.places[plain];
      if (slot === undefined && !/^u(Maze|Dice)$/.test(plain)) unknown.add(plain);
      return slot === undefined ? null : { slot };
    },
    getProgramParameter: () => true, getShaderParameter: () => true, isContextLost: () => false, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getExtension: () => null, getParameter: () => 'pretend', getError: () => 0, getSyncParameter: () => 1,
    drawArrays: () => { drawn++; },
    // the labyrinth is the one picture the page makes for itself
    texImage2D: (...a) => { const pixels = a[a.length - 1]; if (keep && ArrayBuffer.isView(pixels)) keep(pixels); },
  };
  for (let n = 1; n <= 4; n++) {
    known[`uniform${n}f`] = known[`uniform${n}i`] = (place, ...v) => write(place, v, n);
    known[`uniform${n}fv`] = known[`uniform${n}iv`] = (place, v) => write(place, v, n);
  }
  const gl = new Proxy(known, { get: (t, key) => t[key] ?? (/^[A-Z0-9_]+$/.test(String(key)) ? 1 : () => ({})) });
  const canvas = { clientWidth: 1728, clientHeight: 1117, width: 1728, height: 1117, addEventListener() {}, getContext: () => gl };
  return { canvas, unknown, take(into, at) { out = into; start = at; }, get drawn() { return drawn; } };
}

/**
 * @param {object} schema  { slots, places: { name: [slot, floats each] } }, as qa.py read it from the shaders
 * @returns {(seen, out: Float32Array, at: number) => void} which writes a frame's inputs into `out`, a slot of four floats for each
 */
export async function takeUniforms(root, schema, firstBuild, keep = null) {
  pretendPage();
  const graphics = pretendGraphics(schema, keep), { createRenderer } = await import(`${root}/src/renderer.js`);
  const renderer = await createRenderer(graphics.canvas, [firstBuild]);
  return Object.assign(function pack(seen, into, at) {
    graphics.take(into, at);
    if (!renderer.draw(seen.frame, seen.build, 0)) throw new Error(`src/renderer.js would not draw ${seen.journey}`);
    graphics.take(null, 0);
  }, { unknown: graphics.unknown });
}
