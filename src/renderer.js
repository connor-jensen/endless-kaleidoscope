// WebGL: one full-screen triangle and one fragment shader. Knows nothing about scenes; it draws what frame.js describes.

import { growLabyrinth, MAZE_SIZE } from './labyrinth.js';

/** The fragment shader's parts, in the order they are joined. A compile error names its part by this index. */
const CHUNKS = ['common', 'folds', 'fields', 'shade', 'main'];

const VERTEX = '#version 300 es\nin vec2 a;\nvoid main(){ gl_Position = vec4(a, 0.0, 1.0); }';

/** Drawing sizes, as a share of CSS pixels, tried from sharpest to cheapest. */
const SCALES = [1.5, 1.25, 1, 0.8, 0.65, 0.5];

async function loadFragmentSource() {
  const parts = await Promise.all(CHUNKS.map(async (name, i) => {
    const response = await fetch(new URL(`./shaders/${name}.glsl`, import.meta.url));
    if (!response.ok) throw new Error(`Could not load shaders/${name}.glsl (${response.status})`);
    return `#line 1 ${i}\n${await response.text()}`;
  }));
  return `#version 300 es\n${parts.join('\n')}`;
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`${gl.getShaderInfoLog(shader)}\n(the first number in each error is the index into ${CHUNKS.join(', ')})`);
  }
  return shader;
}

/**
 * Sets up the canvas for drawing. Returns null when WebGL 2 is unavailable or the shader does not build,
 * so the caller can fall back to the plain background.
 */
export async function createRenderer(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { /* treated as missing */ }
  if (!gl) return null;

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, await loadFragmentSource()));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch (err) {
    console.error('Kaleidoscope shader failed:', err);
    return null;
  }
  gl.useProgram(program);

  // One triangle that covers the screen.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

  // The labyrinth's channels: the one thing the shader cannot work out for itself. It is the only image, so it stays bound.
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, MAZE_SIZE, MAZE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, growLabyrinth());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

  const at = (name) => gl.getUniformLocation(program, name);
  const fields = (prefix, names) => Object.fromEntries(names.map((name) => [name, at(`${prefix}.${name}`)]));
  const loc = {
    res: at('uRes'), time: at('uTime'), arrival: at('uArrival'), morph: at('uMorph'), band: at('uBand'), calm: at('uCalm'),
    palette: at('uPal'),
    layers: [0, 1].map((i) => fields(`uLayer[${i}]`, ['family', 'recipe', 'p0', 'p1', 'cam', 'mat', 'anim', 'knobs', 'lines'])),
    styles: [0, 1].map((i) => fields(`uStyle[${i}]`, ['stops', 'soft', 'accent', 'pivot', 'spread', 'average', 'averageAccent'])),
  };

  // ---------- drawing size ----------
  // Steps down when frames run slow, and tries stepping back up after a long smooth spell.
  let scaleIndex = 0, slowCount = 0, fastCount = 0, raisedAt = -1e9, floorIndex = 0, floorUntil = 0;

  function resize() {
    const scale = Math.min(devicePixelRatio || 1, SCALES[scaleIndex]);
    const w = Math.max(2, Math.round(canvas.clientWidth * scale)), h = Math.max(2, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  /** Call with the time between two drawn frames, in seconds, and the current time in milliseconds. */
  function tune(interval, now) {
    slowCount = interval > 0.03 ? slowCount + 1 : Math.max(0, slowCount - 1);
    fastCount = interval < 0.02 ? fastCount + 1 : 0;
    if (slowCount > 12 && scaleIndex < SCALES.length - 1) {
      if (now - raisedAt < 4000) { floorIndex = scaleIndex + 1; floorUntil = now + 60000; }   // the step up was too much: leave it a minute
      scaleIndex++; slowCount = 0; fastCount = 0; resize();
    } else if (fastCount > 240 && scaleIndex > 0 && (scaleIndex - 1 >= floorIndex || now > floorUntil)) {
      scaleIndex--; raisedAt = now; slowCount = 0; fastCount = 0; resize();
    }
  }

  /** Draws one frame from the description frame.js builds. `calm` (0 to 1) dims the picture. */
  function draw(frame, calm) {
    gl.uniform2f(loc.res, canvas.width, canvas.height);
    gl.uniform1f(loc.time, frame.time);
    gl.uniform1f(loc.arrival, frame.arrival);
    gl.uniform1f(loc.morph, frame.morph);
    gl.uniform1f(loc.band, frame.band);
    gl.uniform1f(loc.calm, calm);
    gl.uniform3fv(loc.palette, frame.palette);
    for (let i = 0; i < 2; i++) {
      const layer = frame.layers[i], l = loc.layers[i];
      gl.uniform1f(l.family, layer.family);
      gl.uniform1f(l.recipe, layer.recipe);
      gl.uniform4fv(l.p0, layer.p0);
      gl.uniform4fv(l.p1, layer.p1);
      gl.uniform4fv(l.cam, layer.cam);
      gl.uniform4fv(l.mat, layer.mat);
      gl.uniform4fv(l.anim, layer.anim);
      gl.uniform4fv(l.knobs, layer.knobs);
      gl.uniform4fv(l.lines, layer.lines);
      const style = frame.styles[i], s = loc.styles[i];
      gl.uniform3fv(s.stops, style.stops);
      gl.uniform3fv(s.soft, style.soft);
      gl.uniform4fv(s.accent, style.accent);
      gl.uniform1f(s.pivot, style.pivot);
      gl.uniform1f(s.spread, style.spread);
      gl.uniform4fv(s.average, style.average.slice(0, 4));
      gl.uniform1f(s.averageAccent, style.average[4]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  addEventListener('resize', resize);
  resize();
  return { draw, tune, resize };
}
