// WebGL: one full-screen triangle and one fragment shader. Knows nothing about scenes; it draws what frame.js describes.

import { growLabyrinth, MAZE_SIZE } from './labyrinth.js';
import { createPace } from './pace.js';

/** The fragment shader's parts, in the order they are joined. A compile error names its part by this index. */
const CHUNKS = ['common', 'folds', 'fields', 'shade', 'straight', 'round', 'eyes', 'circles', 'main'];

/** What goes wrong when the browser takes the graphics away, which it may do at any time. It usually gives them back. */
const LOST = 'The browser dropped its connection to the graphics hardware';

/** How long to wait for dropped graphics to come back while starting, in milliseconds. */
const PATIENCE = 4000;

const VERTEX = '#version 300 es\nin vec2 a;\nvoid main(){ gl_Position = vec4(a, 0.0, 1.0); }';

/** Whether this is a phone. Its screen is small and held close, with pixels far too fine to see. */
const PHONE = Math.min(screen.width, screen.height) < 600 && devicePixelRatio > 1.5;

/** Drawing sizes, as shares of the screen's own resolution, sharpest first. See pace.js for when each is used. */
const SHARES = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.35];

/** How many builds of the shader to keep, besides those that are wanted. */
const BUILDS_KEPT = 32;

async function loadShaders() {
  return Promise.all(CHUNKS.map(async (name, i) => {
    const response = await fetch(new URL(`./shaders/${name}.glsl`, import.meta.url));
    if (!response.ok) throw new Error(`Could not load shaders/${name}.glsl (${response.status})`);
    return `#line 1 ${i}\n${await response.text()}`;
  }));
}

/** The shader for one kind of moment: see main.glsl, and buildFor in frame.js for the five numbers. */
function fragmentSource(parts, build) {
  const names = ['STAGE', 'FAMILY_A', 'RECIPE_A', 'FAMILY_B', 'RECIPE_B'];
  const [common, ...rest] = parts;
  return ['#version 300 es', ...(PHONE ? ['#define PHONE'] : []), common, ...names.map((name, i) => `const int ${name}=${build[i]};`), ...rest].join('\n');
}

/** Starts building a program. The browser may go on with it in the background. */
function startBuild(gl, fragment) {
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  return { program, shaders };
}

/** Waits for a program if it has to, and throws if it did not build. */
function check(gl, { program, shaders }) {
  const built = gl.getProgramParameter(program, gl.LINK_STATUS);
  if (!built && gl.isContextLost()) throw new Error(LOST);
  const log = built ? '' : [...shaders.map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(program)].join('\n');
  shaders.forEach((shader) => gl.deleteShader(shader));
  if (!built) throw new Error(`${log}\n(the first number in each error is the index into ${CHUNKS.join(', ')})`);
  return program;
}

/** Where a program keeps its inputs. */
function locate(gl, program) {
  const at = (name) => gl.getUniformLocation(program, name);
  const fields = (prefix, names) => Object.fromEntries(names.map((name) => [name, at(`${prefix}.${name}`)]));
  gl.useProgram(program);
  gl.uniform1i(at('uMaze'), 0);
  gl.uniform1i(at('uDice'), 1);
  return {
    program,
    res: at('uRes'), time: at('uTime'), arrival: at('uArrival'), morph: at('uMorph'), band: at('uBand'), calm: at('uCalm'),
    move: at('uMove'), palette: at('uPal'),
    layers: [0, 1].map((i) => fields(`uLayer[${i}]`, ['family', 'recipe', 'p0', 'p1', 'cam', 'mat', 'anim', 'knobs', 'lines'])),
    styles: [0, 1].map((i) => fields(`uStyle[${i}]`, ['stops', 'soft', 'accent', 'pivot', 'spread', 'average', 'averageAccent'])),
  };
}

/** Fills in the table of random numbers that noise is made from, and leaves it bound. See dice() in common.glsl. */
function rollDice(gl, common) {
  const roll = check(gl, startBuild(gl, `#version 300 es\n${common}\nvoid main(){ outColor=dice(ivec2(gl_FragCoord.xy)); }`));
  gl.activeTexture(gl.TEXTURE1);
  const table = gl.createTexture(), target = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, table);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1024, 2048);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, table, 0);
  gl.viewport(0, 0, 1024, 2048);
  gl.useProgram(roll);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(target);
  gl.deleteProgram(roll);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

/** The graphics hardware's name, as far as the browser will tell. */
function hardware(gl) {
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  return gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || 'unnamed graphics';
}

/**
 * Sets up the canvas for drawing. Throws when the browser has no WebGL 2, or will not build the shader for any opening,
 * so the caller can say so; the error's `hardware` then names the graphics, where there are any.
 * @param {number[][]} openings builds of the shader that the first picture could need, best first. The first one that works is
 *   used, and the renderer's `opening` says which that was
 */
export async function createRenderer(canvas, openings) {
  let gl = null;
  for (const powerPreference of ['high-performance', 'default']) {
    try { gl ??= canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference }); } catch (e) { /* treated as missing */ }
  }
  if (!gl) throw new Error('No WebGL 2');
  const name = hardware(gl);

  // Asking to have the graphics back, if they are taken away. Nothing made before then is of any use afterwards.
  let restored = () => {};
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => restored());

  // ---------- builds of the shader ----------
  // Every kind of moment has a build of its own, started well before it is needed. There is none that can draw anything:
  // it would be so large that some compilers take seconds over it, or give up.
  let background;                                           // without this extension, a build holds things up when first used
  const builds = new Map();                                 // oldest first
  let parts, maze;

  function start(build) {
    const name = String(build);
    if (!builds.has(name)) builds.set(name, { started: startBuild(gl, fragmentSource(parts, build)), inputs: null, failed: false, warm: false });
    return builds.get(name);
  }
  const linked = (entry) => !background || gl.getProgramParameter(entry.started.program, background.COMPLETION_STATUS_KHR);

  /** Waits for a build if it has to, and makes it ready to use. */
  function finish(entry) {
    entry.failed = true;                                    // unless it gets to the end of this
    entry.inputs = locate(gl, check(gl, entry.started));
    entry.failed = false;
  }

  /** The inputs of a build, or null while it is not ready. */
  function ready(build) {
    const entry = start(build);
    if (!entry.inputs && !entry.failed && linked(entry)) {
      try { finish(entry); } catch (err) {
        if (gl.isContextLost()) return null;                // not the shader's fault
        console.error('Kaleidoscope shader failed:', err);
      }
    }
    return entry.inputs;
  }

  /** Whether a build turned out not to work here. */
  const broken = (build) => !!builds.get(String(build))?.failed;

  /** Gets these builds under way, one at each call of `next`, and lets go of ones long past. */
  let waiting = [];
  function prepare(wanted) {
    waiting = background ? wanted.filter((build) => !builds.has(String(build))) : [];
    const keep = new Set(wanted.map(String));
    for (const [name, entry] of builds) {
      if (builds.size <= BUILDS_KEPT) break;
      if (keep.has(name)) continue;
      gl.deleteProgram(entry.started.program);
      builds.delete(name);
    }
  }

  /** Starts one of those. Even that much holds the page up for some milliseconds. */
  function next() { if (waiting.length) start(waiting.shift()); }

  // ---------- warming ----------
  // A build that is ready is still not all there: the graphics driver finishes it when it first draws, for 50 to 300 milliseconds as a rule, and no picture of any page
  // can come through while it does. So each one draws a single pixel first, at a time of the page's choosing. It has to be a pixel of the canvas itself, as the driver
  // does it all over again for a target of another format. The picture is then drawn over it, before anyone sees.
  let sign = null, since = 0;
  const took = [];

  /** The builds of these that have never drawn. */
  const cold = (wanted) => wanted.filter((build) => { const entry = builds.get(String(build)); return !entry || !entry.warm && !entry.failed; });

  /** Whether this one only waits to be warmed. */
  const warmable = (build) => { const entry = builds.get(String(build)); return !background || !!entry && linked(entry); };

  /** Has a build draw for the first time. A picture has to be drawn right after. */
  function warm(build) {
    if (gl.isContextLost()) return;
    const loc = ready(build), entry = builds.get(String(build));
    if (!loc) return;
    entry.warm = true;
    gl.useProgram(loc.program);
    gl.viewport(0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.viewport(0, 0, canvas.width, canvas.height);
    sign = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    since = performance.now();
    gl.flush();
  }

  /** Whether the graphics have caught up with the last one that was warmed. */
  function settled() {
    if (!sign) return true;
    const long = performance.now() - since;
    if (long < 3000 && gl.getSyncParameter(sign, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(sign);
    sign = null;
    took.push(long);
    return true;
  }

  /** Whether warming takes no time here, as on graphics whose driver finishes a build at once. */
  const quick = () => took.length >= 8 && Math.max(...took) < 25;

  /** Makes everything the shaders draw with, from nothing. */
  function furnish() {
    builds.clear();
    sign = null;
    background = gl.getExtension('KHR_parallel_shader_compile');

    // One triangle that covers the screen.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    rollDice(gl, parts[0]);

    // The labyrinth's channels: the one thing a shader cannot work out for itself. They take a moment to grow.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, MAZE_SIZE, MAZE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, maze ??= growLabyrinth());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  /** Waits for graphics that were taken away, and says whether they came back in time. */
  async function returned() {
    for (const end = performance.now() + PATIENCE; gl.isContextLost() && performance.now() < end;) await pause();
    return !gl.isContextLost();
  }

  /** Finds the first opening that works here, and returns its place in the list. */
  async function open() {
    furnish();
    let refusal;
    for (const [i, build] of openings.entries()) {
      const entry = start(build);
      if (entry.inputs) return i;
      if (entry.failed) continue;
      while (background && !gl.isContextLost() && !gl.getProgramParameter(entry.started.program, background.COMPLETION_STATUS_KHR)) {
        await pause();
      }
      try { finish(entry); return i; } catch (err) {
        if (gl.isContextLost()) throw new Error(LOST);
        console.error('Kaleidoscope shader failed:', err);
        refusal ??= err;
      }
    }
    throw refusal;
  }

  let opening;
  try {
    parts = await loadShaders();
    for (let tries = 3; opening === undefined; tries--) {
      try { opening = await open(); } catch (err) {
        if (!gl.isContextLost() || tries <= 1 || !await returned()) throw err;
      }
    }
  } catch (err) {
    throw Object.assign(err, { hardware: name });
  }

  // ---------- drawing size ----------
  const pace = createPace(SHARES, resize);

  function resize() {
    const density = devicePixelRatio || 1, scale = Math.max(pace.share * density, Math.min(density, 0.5));
    const w = Math.max(2, Math.round(canvas.clientWidth * scale)), h = Math.max(2, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  }

  /**
   * Draws one frame from the description frame.js builds, with the given build of the shader. While that is not ready the
   * last picture stays, and this returns false. `calm` (0 to 1) dims the picture.
   */
  function draw(frame, build, calm) {
    if (gl.isContextLost()) return false;
    const loc = ready(build);
    if (!loc) return false;
    builds.get(String(build)).warm = true;
    gl.useProgram(loc.program);
    gl.uniform2f(loc.res, canvas.width, canvas.height);
    gl.uniform1f(loc.time, frame.time);
    gl.uniform1f(loc.arrival, frame.arrival);
    gl.uniform1f(loc.morph, frame.morph);
    gl.uniform1f(loc.band, frame.band);
    gl.uniform1f(loc.calm, calm);
    gl.uniform3fv(loc.palette, frame.palette);
    if (loc.move) gl.uniform4fv(loc.move, frame.move);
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
    return true;
  }

  addEventListener('resize', resize);
  resize();
  const renderer = { draw, pace, resize, prepare, next, cold, warmable, warm, settled, quick, broken, opening, onrestored: null };
  restored = () => { furnish(); resize(); renderer.onrestored?.(); };
  return renderer;
}
