// Checks the rule that nothing on screen may move fast or be stretched out of shape, at rest or while changing.
//
// With the site open and paused, from the browser console:
//
//   const { check } = await import('/checks/motion.js');
//   console.table(await check({ from: 0, to: 40 }));
//
// It runs the real fold code over a grid of points and follows where each lands in its picture. Comparing neighbours
// gives the stretch (1 is none); comparing two moments gives the speed, in half-screens a second. For each scene and
// the change out of it, the result is the worst share of the screen, at any one moment, that was over each limit.

import { describeFrame, drift } from '../src/frame.js';
import { scene, FAMILY } from '../src/scenes.js';
import { SCENE_SECONDS } from '../src/config.js';

export const LIMITS = { speed: 0.2, stretch: 3 };

const W = 72, H = 48, VIEW_X = 1.78, VIEW_Y = 1.2, STEP = 2.5e-4, TICK = 0.025, CORNER = Math.hypot(VIEW_X, VIEW_Y);
// (TICK is short because a point that passes from one pane of a rose window to the next lands elsewhere in the picture. Over a longer step more of them do, and it reads as speed.)
const LAYOUTS = Object.keys(FAMILY).map((name) => name.toLowerCase());

// One build that can draw any layout: -1 leaves the choice open. See main.glsl.
const OPEN = ['STAGE', 'FAMILY_A', 'RECIPE_A', 'FAMILY_B', 'RECIPE_B'].map((name) => `#define ${name} -1`).join('\n');

const MAIN = `
uniform vec2 uGrid, uSpan, uShift;
uniform float uOver;
vec2 placed(Layer L, Fold f, vec2 y){                 // where this point falls in the scene's own picture
  if(isFractal(L)) return y*L.p0.x;
  return rot(L.mat.z)*(f.q*L.mat.w)+L.mat.xy;
}
void main(){
  vec2 p=(gl_FragCoord.xy/uGrid*2.0-1.0)*uSpan+uShift;
  vec2 yb=camFwd(uLayer[1],p);
  Fold fb=fold(uLayer[1],yb);
  float t=mix(-uBand,1.0+uBand,uMorph), order=clamp(0.86*fb.order+0.14*noise((isRose(uLayer[1]) ? fb.back : fb.q)*3.0+1.7),0.0,1.0);
  float w=uArrival<=0.0 ? 0.0 : smoothstep(order-uBand,order+uBand,t);
  if(uOver>0.5){ outColor=vec4(placed(uLayer[1],fb,yb), w, 1.0); return; }
  vec2 ya=camFwd(uLayer[0], uArrival<=0.0 ? p : camInv(uLayer[1],fb.back));
  outColor=vec4(placed(uLayer[0],fold(uLayer[0],ya),ya), 1.0-w, 1.0);
}`;

async function build() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('needs WebGL 2 with float targets');
  const [common, folds] = await Promise.all(['common', 'folds'].map((n) => fetch(new URL(`../src/shaders/${n}.glsl`, import.meta.url)).then((r) => r.text())));
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;\nvoid main(){ gl_Position=vec4(a,0.0,1.0); }'],
                             [gl.FRAGMENT_SHADER, `#version 300 es\n${OPEN}\n${common}\n${folds}\n${MAIN}`]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, W, H);
  const cache = {}, at = (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(program, n)));
  gl.uniform2f(at('uGrid'), W, H); gl.uniform2f(at('uSpan'), VIEW_X, VIEW_Y);

  return function sample(frame, over, dx, dy) {
    gl.uniform1f(at('uArrival'), frame.arrival); gl.uniform1f(at('uMorph'), frame.morph); gl.uniform1f(at('uBand'), frame.band);
    gl.uniform1f(at('uOver'), over); gl.uniform2f(at('uShift'), dx, dy);
    frame.layers.forEach((l, i) => {
      gl.uniform1f(at(`uLayer[${i}].family`), l.family);
      for (const k of ['p0', 'p1', 'cam', 'mat', 'anim']) gl.uniform4fv(at(`uLayer[${i}].${k}`), l[k]);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Float32Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, out);
    return out;
  };
}

/**
 * @param {{from?: number, to?: number, scenes?: number[], every?: number}} options which scenes, from one to another or a list of them, and
 *   how far apart the moments checked are;
 *   `trace` is called with (position, speed, stretch) at every moment, to see when something happens
 * @returns one row per scene: the worst share of the screen over each limit, and when (as a ?journey= position)
 */
export async function check({ from = 0, to = 40, scenes = Array.from({ length: to - from }, (_, i) => from + i), every = 0.02, trace = null } = {}) {
  const sample = await build(), rows = [];
  for (const n of scenes) {
    const row = { change: `${n} ${LAYOUTS[scene(n).fam]} > ${LAYOUTS[scene(n + 1).fam]}`, fast: 0, fastAt: 0, speed: 0, stretched: 0, stretchedAt: 0, stretch: 0 };
    let next = n + every / 2;
    const ticks = SCENE_SECONDS / TICK;
    for (let i = 0; i < ticks; i++) {
      const j = n + i / ticks, clock = j * SCENE_SECONDS;
      const now = j >= next ? describeFrame(j, clock, CORNER) : null;
      const shots = now && [0, 1].map((o) => [sample(now, o, 0, 0), sample(now, o, STEP, 0), sample(now, o, 0, STEP)]);
      drift(j, TICK, clock);
      if (!now) continue;
      next += every;
      const later = describeFrame(Math.min(j + TICK / SCENE_SECONDS, n + 1 - 1e-9), clock + TICK, CORNER);
      const speeds = [], stretches = [];
      for (const o of [0, 1]) {
        const [c, x, y] = shots[o], l = sample(later, o, 0, 0);
        for (let k = 0; k < c.length; k += 4) {
          if (!(c[k + 2] > 0.1)) continue;                              // hardly visible here
          const a = (x[k] - c[k]) / STEP, b = (y[k] - c[k]) / STEP, d = (x[k + 1] - c[k + 1]) / STEP, e = (y[k + 1] - c[k + 1]) / STEP;
          const T = a * a + b * b + d * d + e * e, D = a * e - b * d, root = Math.sqrt(Math.max(0, T * T / 4 - D * D));
          const stretch = Math.sqrt((T / 2 + root) / Math.max(T / 2 - root, 1e-12));
          const u = (l[k] - c[k]) / TICK, v = (l[k + 1] - c[k + 1]) / TICK;
          // The speed at which the picture slides here. Along a stretched direction a small drift looks like a fast slide.
          const speed = Math.hypot(e * u - b * v, a * v - d * u) / Math.max(Math.abs(D), 1e-9);
          stretches.push(stretch); speeds.push(speed);
        }
      }
      const over = (list, limit) => list.filter((q) => q > limit).length / (W * H);
      const high = (list) => list.sort((p, q) => p - q)[Math.floor(list.length * 0.95)];
      const f = over(speeds, LIMITS.speed), s = over(stretches, LIMITS.stretch);
      if (f > row.fast) { row.fast = f; row.fastAt = j; }
      if (s > row.stretched) { row.stretched = s; row.stretchedAt = j; }
      const h95 = [high(speeds), high(stretches)];
      if (trace) trace(j, ...h95);
      row.speed = Math.max(row.speed, h95[0]); row.stretch = Math.max(row.stretch, h95[1]);
    }
    rows.push({ change: row.change, 'fast %': Math.round(row.fast * 100), 'at (fast)': +row.fastAt.toFixed(2), 'speed (95th)': +row.speed.toFixed(2),
                'stretched %': Math.round(row.stretched * 100), 'at (stretched)': +row.stretchedAt.toFixed(2), 'stretch (95th)': +row.stretch.toFixed(1) });
  }
  return rows;
}
