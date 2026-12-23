// The panel of review.html. It names what is on screen and takes ratings of it, for whoever tunes the kaleidoscope afterwards.
//
// The series is taken as steps: a scene at rest, the change out of it, the next scene at rest, and so on. The panel is about one step at a time, and everything
// said about that is kept under its build, as scenes come out differently once the code has changed. See serve.py for where it goes.

import { spanOf, placeOf } from '../src/timeline.js';
import { changeAfter } from '../src/series.js';
import { scene, FAMILY } from '../src/scenes.js';
import { RECIPE } from '../src/materials.js';
import { changeOf } from '../src/changes/index.js';

const MARKS = ['Bad', 'Meh', 'Good', 'Great'];
const $ = (id) => document.getElementById(id);
const plain = { INSIDEOUT: 'Inside out', EYEROWS: 'Eye rows', LIMIT: 'Circle limit', ROSE: 'Rose window' };
const namesOf = (table) => Object.fromEntries(Object.entries(table).map(([name, number]) => [number, plain[name] ?? name[0] + name.slice(1).toLowerCase()]));
const PATTERNS = namesOf(FAMILY), TEXTURES = namesOf(RECIPE);
const GROUND = ['dark', 'medium', 'light'];

// ---------- what is on screen ----------

const stepAt = (seconds) => { const { n, arrival } = placeOf(seconds); return { type: arrival > 0 ? 'change' : 'scene', n }; };
const same = (a, b) => a && b && a.type === b.type && a.n === b.n;
const onward = ({ type, n }, way) => (way > 0 ? (type === 'scene' ? { type: 'change', n } : { type: 'scene', n: n + 1 }) : (type === 'change' ? { type: 'scene', n } : { type: 'change', n: n - 1 }));
/** Where to look at a step from: just into it. */
function startOf({ type, n }) {
  const { start, change, end } = spanOf(n);
  return type === 'scene' ? start + Math.min(1, (change - start) / 2) : change + Math.min(0.5, (end - change) / 2);
}
const lengthOf = ({ type, n }) => { const { start, change, end } = spanOf(n); return type === 'scene' ? change - start : end - change; };

function sceneFacts(n) {
  const sc = scene(n), entry = changeAfter(n), before = changeAfter(n - 1);
  return { pattern: PATTERNS[sc.fam], texture: TEXTURES[entry.texture], ground: GROUND[sc.key], hue: Math.round(sc.lch[1]?.[2] ?? 0),
    dive: [!before.change && before.opens && entry.rises ? 'out at the start' : '', !entry.change && !entry.opens && entry.falls ? 'in at the end' : ''].filter(Boolean).join(', ') };
}

function changeFacts(n) {
  const { change, opens } = changeAfter(n), { kind, way } = changeOf(n);
  return { kind: change ? change.kind[0].toUpperCase() + change.kind.slice(1) : opens ? 'Mirrors open out' : 'Mirrors close in', style: change ? 'new' : 'old',
    detail: kind, backwards: way < 0, from: sceneFacts(n), to: sceneFacts(n + 1) };
}

/** What can be rated in a step, the whole of it first. */
function rowsOf({ type, n }) {
  if (type === 'change') return [['whole', 'This change'], ['movement', 'Movement']];
  return [['whole', 'Overall'], ['pattern', 'Pattern'], ['texture', 'Texture'], ['colours', 'Colours'], ['movement', 'Movement'], ...(sceneFacts(n).dive ? [['dive', 'Dive']] : [])];
}

// ---------- ratings ----------

let build = 'unknown', ratings = {}, pending = {};
const KEPT = 'kaleidoscope review';                         // what has not reached the file yet stays in the browser
try { pending = JSON.parse(localStorage.getItem(KEPT)) ?? {}; } catch { /* nothing usable there */ }

const idOf = (step, subject) => `${build}/${step.type}-${step.n}/${subject}`;
const get = (step, subject) => ratings[idOf(step, subject)];

function put(step, subject, value) {
  const id = idOf(step, subject), empty = value === '' || value === null;
  const record = empty ? null : {
    build, step: step.type, n: step.n, subject, ...(subject === 'note' ? { note: value } : { mark: value, word: MARKS[value - 1] }),
    ...(step.type === 'scene' ? sceneFacts(step.n) : changeFacts(step.n)), at: Number(kaleidoscope.journey.toFixed(4)), when: new Date().toISOString(),
  };
  if (record) ratings[id] = record; else delete ratings[id];
  pending[id] = record;
  keep();
  send();
  count();
}

const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify(pending)); } catch { /* it is still on the page */ } };

let sending = false;
async function send() {
  if (sending || !Object.keys(pending).length) return;
  sending = true;
  const batch = { ...pending };
  try {
    const answer = await fetch('ratings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch) });
    if (!answer.ok) throw new Error(answer.status);
    for (const id of Object.keys(batch)) if (pending[id] === batch[id]) delete pending[id];
    keep();
    $('state').textContent = '';
  } catch {
    $('state').textContent = 'Not saved to the file yet. Kept in this browser, and tried again shortly.';
  }
  sending = false;
}
setInterval(send, 4000);

/** The patterns, textures and changes that something has been said about. */
function covered() {
  const seen = { pattern: new Set(), texture: new Set(), change: new Set() };
  for (const r of Object.values(ratings)) {
    if (r.subject === 'note') continue;
    if (r.step === 'change') seen.change.add(r.kind);
    else for (const what of ['pattern', 'texture']) if (['whole', what].includes(r.subject)) seen[what].add(r[what]);
  }
  return seen;
}
/** How many kinds of change can come at all: leaves out those that order.js never takes. */
function countKinds() { const found = new Set(); for (let n = 1; n < 400; n++) found.add(changeFacts(n).kind); return found.size; }
let kinds = 0;

function count() {
  const seen = covered(), marks = Object.values(ratings).filter((r) => r.mark).length;
  $('progress').textContent = `${marks} rating${marks === 1 ? '' : 's'} · patterns ${seen.pattern.size}/${Object.keys(PATTERNS).length} · textures ${seen.texture.size}/${Object.keys(TEXTURES).length} · changes ${seen.change.size}/${kinds}`;
}

// ---------- the panel ----------

let shown = null, pointerAt = -1e9, inside = false;
const panel = $('review'), words = $('words');

/** While someone is about to press or write something, the panel stays with what they were looking at, however time goes on. */
const holding = () => document.activeElement === words || (inside && performance.now() - pointerAt < 2000);
panel.addEventListener('pointerenter', () => { inside = true; pointerAt = performance.now(); });
panel.addEventListener('pointermove', () => { pointerAt = performance.now(); });
panel.addEventListener('pointerleave', () => { inside = false; });
const release = () => { pointerAt = -1e9; if (document.activeElement === words) words.blur(); };
addEventListener('wheel', () => { pointerAt = -1e9; }, { passive: true });

function mark(subject, value) {
  put(shown, subject, get(shown, subject)?.mark === value ? null : value);
  press();
}

function press() {
  for (const button of $('rows').querySelectorAll('button')) button.setAttribute('aria-pressed', String(get(shown, button.dataset.subject)?.mark === Number(button.dataset.mark)));
}

function show(step) {
  if (shown) saveWords();
  shown = step;
  if (step.type === 'scene') {
    const facts = sceneFacts(step.n);
    $('title').textContent = `${facts.pattern} in ${facts.texture.toLowerCase()}`;
    $('about').textContent = `Pattern in texture · ${facts.ground} colours${facts.dive ? ` · dives ${facts.dive}` : ''}`;
  } else {
    const { kind, style, backwards, from, to } = changeFacts(step.n);
    $('title').textContent = `${kind}: ${from.pattern} → ${to.pattern}`;
    $('about').textContent = `${style === 'old' ? 'Old-style' : 'New-style'} change${backwards ? ', run backwards' : ''} · ${from.texture.toLowerCase()} → ${to.texture.toLowerCase()}`;
  }
  $('rows').replaceChildren(...rowsOf(step).map(([subject, name]) => {
    const row = document.createElement('div'), what = document.createElement('div'), marks = document.createElement('div');
    row.className = 'row';
    what.className = 'what';
    what.textContent = name;
    marks.className = 'marks';
    marks.setAttribute('role', 'group');
    marks.setAttribute('aria-label', name);
    marks.append(...MARKS.map((word, i) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: word });
      Object.assign(button.dataset, { subject, mark: i + 1 });
      button.addEventListener('click', () => mark(subject, i + 1));
      return button;
    }));
    row.append(what, marks);
    return row;
  }));
  words.value = get(step, 'note')?.note ?? '';
  press();
}

function saveWords() {
  clearTimeout(typing);
  const said = words.value.trim();
  if (said !== (get(shown, 'note')?.note ?? '')) put(shown, 'note', said);
}
let typing = 0;
words.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(saveWords, 700); });
words.addEventListener('blur', saveWords);
addEventListener('pagehide', () => { if (shown) saveWords(); });

function go(step) {
  release();
  kaleidoscope.seconds = startOf(step);
  show(step);
}
const here = () => stepAt(kaleidoscope.seconds);

/** On to the next step with a pattern, a texture or a kind of change that nothing has been said about. */
function hunt() {
  const seen = covered();
  let step = onward(here(), 1);
  for (let tries = 0; tries < 2000; tries++, step = onward(step, 1)) {
    if (step.type === 'change') { if (!seen.change.has(changeFacts(step.n).kind)) return go(step); continue; }
    const facts = sceneFacts(step.n);
    if (!seen.pattern.has(facts.pattern) || !seen.texture.has(facts.texture)) return go(step);
  }
  $('state').textContent = 'Everything has a rating.';
}

$('back').addEventListener('click', () => go(onward(here(), -1)));
$('next').addEventListener('click', () => go(onward(here(), 1)));
$('unrated').addEventListener('click', hunt);

addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || !shown) return;
  if (document.activeElement === words) { if (event.key === 'Escape') words.blur(); return; }
  const act = { ArrowLeft: () => go(onward(here(), -1)), ArrowRight: () => go(onward(here(), 1)), u: hunt, n: () => { document.documentElement.classList.remove('tucked'); words.focus(); },
    h: () => document.documentElement.classList.toggle('tucked'), ' ': () => $('pause').click(),
    ...Object.fromEntries(MARKS.map((_, i) => [String(i + 1), () => { if (!event.repeat) mark('whole', i + 1); }])) }[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!act || (event.key === ' ' && document.activeElement?.tagName === 'BUTTON')) return;
  event.preventDefault();
  act();
});

function follow() {
  const now = here();
  if (!same(now, shown) && !(shown && holding())) show(now);
  const { type, n } = now, { start, change } = spanOf(n), done = Math.min(1, Math.max(0, (kaleidoscope.seconds - (type === 'scene' ? start : change)) / Math.max(0.01, lengthOf(now))));
  $('place').textContent = same(now, shown)
    ? `${type === 'scene' ? `Scene ${n}` : `Change ${n} → ${n + 1}`} · ${Math.round(done * 100)}% through${kaleidoscope.owed ? ' · drawing…' : ''}`
    : `Still on ${shown.type === 'scene' ? `scene ${shown.n}` : `change ${shown.n} → ${shown.n + 1}`}, as you are rating it`;
  requestAnimationFrame(follow);
}

while (!window.kaleidoscope) await new Promise((done) => setTimeout(done, 50));
try {
  const kept = await (await fetch('ratings')).json();
  ({ build, ratings } = kept);
} catch {
  $('state').textContent = 'No review server: start review/serve.py to have ratings saved to a file.';
}
for (const [id, record] of Object.entries(pending)) if (record) ratings[id] = record; else delete ratings[id];
kinds = countKinds();
panel.hidden = false;
count();
send();
follow();
