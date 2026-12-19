// The labyrinth texture's channels, grown once when the page opens.
//
// Thresholded noise makes blobs and pinches, and nothing that a shader can work out for one pixel alone makes channels of
// even width, because each stretch of channel has to fit the ones beside it. So they are grown: start from noise, and over and
// over keep only the detail of one size and sharpen it. Neighbours push each other into place until every channel is as wide
// as the next, as in brain coral. The result is a small square that repeats without a seam.

/** Texels along each side of the square. */
export const MAZE_SIZE = 256;

const ROUNDS = 70;             // fewer leaves loose ends, many more straightens the channels into plain stripes
const NARROW = 3, WIDE = 4;    // the two blurs whose difference picks out the size of detail: a channel and a wall come to 17.6 texels

/** Averages each texel with `r` neighbours on either side along one direction, wrapping round. The result comes out turned on its side. */
function slide(from, to, r) {
  const n = MAZE_SIZE, wrap = n - 1, share = 1 / (2 * r + 1);
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += from[row + (x & wrap)];
    for (let x = 0; x < n; x++) {
      to[x * n + y] = sum * share;
      sum += from[row + ((x + r + 1) & wrap)] - from[row + ((x - r) & wrap)];
    }
  }
}

/** A soft round blur: three plain averages each way. Turning six times leaves it the right way up. */
function blur(from, r, spare) {
  let [a, b] = spare;
  slide(from, a, r);
  for (let i = 0; i < 5; i++) { slide(a, b, r); [a, b] = [b, a]; }
  return a;
}

/** The channels as heights, 0 along the bottom of a channel to 255 along the top of a wall, row by row. */
export function growLabyrinth() {
  const count = MAZE_SIZE * MAZE_SIZE, buffers = () => [new Float32Array(count), new Float32Array(count)];
  const spareA = buffers(), spareB = buffers(), u = new Float32Array(count);
  let seed = 20240229;
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    u[i] = seed / 2147483648 - 1;
  }
  for (let round = 0; round < ROUNDS; round++) {
    const fine = blur(u, NARROW, spareA), coarse = blur(u, WIDE, spareB), last = round === ROUNDS - 1;
    let top = 0;
    for (let i = 0; i < count; i++) { u[i] = fine[i] - coarse[i]; top = Math.max(top, Math.abs(u[i])); }
    if (!last) for (let i = 0; i < count; i++) u[i] = Math.tanh(3 * u[i] / top);
  }
  // Bring every wall to the same height and every channel to the same depth, so a band of colour along one never breaks up.
  const strength = blur(u.map((v) => v * v), WIDE, spareA);
  return Uint8Array.from(u, (v, i) => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, 0.7 * v / Math.sqrt(strength[i])))));
}
