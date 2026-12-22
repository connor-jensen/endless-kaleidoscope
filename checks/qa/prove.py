"""python3 checks/qa.py --prove: plants faults in frozen copies of the source, and shows which are caught, how small they may be, and in which layouts. Some
of what is planted is no fault (a turn that goes round), and must not be reported. Nothing in any checkout is touched.

What it plants in does not change while the kaleidoscope does: two commits of this repository, and frozen/frameat.tar.gz, a snapshot of the first source with
frameAt(). (To take a new one: tar czf checks/qa/frozen/frameat.tar.gz --exclude icons src screensaver.) With --root it plants in that checkout as well.

A plant is a few lines of JavaScript run on every frame the source hands out. `t` is the seconds of its own clock since the moment, below 0 before it, SIZE how
large the fault is, cam(fn) changes the camera of the scene that is played, given and returned as [x, y, zoom, turn], and `f` is the frame. A camera is moved by SIZE as
seen on the screen, whatever its zoom.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PARTS = Path(__file__).resolve().parent
QA = PARTS.parent / 'qa.py'
sys.path.insert(0, str(QA.parent))
import qa

MAIN, BRIDGES = '15d83b9d1c693acbe96d65b6d0d8b605d225737f', 'dd3ab44478c1f030dc150af192816e31d4d724f4'
LAYOUTS = ['wedge', 'room', 'disc', 'spiral', 'fractal', 'bubbles', 'portholes', 'penrose']
REST, CHANGE = 0.05, 0.5                                 # of a scene: at rest, and half-way in its change

PAN = 'cam(([x, y, z, r]) => [x + %s * Math.exp(z), y, z, r]);'
GENTLY = 'const u = Math.min(1, Math.max(0, t / 5)), S = u * u * u * (u * (6 * u - 15) + 10); '
# name: what it is called when it is found, the plant, its sizes from about the limit up, and what those are in; the last is the one that must never be missed
PLANTS = {
    'out of place for one frame': ('jump', 'if (t >= 0 && t < 1 / 60) ' + PAN % 'SIZE', [0.0012, 0.002, 0.003], 'half-screens'),
    'a step aside': ('jump', 'if (t >= 0) ' + PAN % 'SIZE', [0.0012, 0.002, 0.003], 'half-screens'),
    'a pan that sets off at once': ('corner', 'if (t > 0) ' + PAN % 'SIZE * Math.min(t, 1.5)', [0.006, 0.01, 0.02], 'half-screens/s'),
    'a pan that turns a corner': ('corner', 'cam(([x, y, z, r]) => [x + SIZE * (t < 0 ? t : t * 0.5) * Math.exp(z), y + (t < 0 ? 0 : SIZE * t * 0.866) * Math.exp(z), z, r]);', [0.006, 0.01, 0.02], 'half-screens/s'),
    'a zoom that sets off at once': ('corner', 'if (t > 0) cam(([x, y, z, r]) => [x, y, z + SIZE * Math.min(t, 1.5), r]);', [0.006, 0.012, 0.024], '/s'),
    'a turn that sets off at once': ('corner', 'if (t > 0) cam(([x, y, z, r]) => [x, y, z, r + SIZE * Math.min(t, 1.5)]);', [0.006, 0.012, 0.024], 'radians/s'),
    'a push all at once': ('jolt', 'if (t > 0) ' + PAN % 'SIZE * (t < 1 ? t * t / 2 : t - 0.5)', [0.08, 0.12, 0.2], 'half-screens/s2'),
    'mirrors that jump': ('jump', 'if (t >= 0) f.layers.forEach((l) => { l.p0[0] *= 1 + SIZE; });', [0.002, 0.005, 0.01], 'of their size'),
    'mirrors that set off at once': ('corner', 'if (t > 0) f.layers.forEach((l) => { l.p0[0] *= 1 + SIZE * Math.min(t, 1); });', [0.01, 0.02, 0.04], 'of their size/s'),
    'colours that step': ('pop', 'if (t >= 0) f.palette = f.palette.map((v) => v * (1 + SIZE));', [0.01, 0.02, 0.04], 'brighter'),
    'colours that flash for one frame': ('pop', 'if (t >= 0 && t < 1 / 60) f.palette = f.palette.map((v) => v * (1 + SIZE));', [0.01, 0.02, 0.04], 'brighter'),
    'a texture that steps': ('pop', 'if (t >= 0) f.layers.forEach((l) => { l.knobs = l.knobs.map((v) => v * (1 + SIZE)); });', [0.02, 0.05, 0.1], 'of its settings'),
    'haste': ('fast', GENTLY + PAN % 'SIZE * 5 / 1.875 * S', [0.25, 0.3, 0.4], 'half-screens/s'),
}
CONTROLS = {
    'nothing planted': ('', 0),
    'a turn that starts again from 0': ('if (t >= 0) cam(([x, y, z, r]) => [x, y, z, r - 2 * Math.PI]);', 0),
    'a gentle push': (GENTLY + PAN % 'SIZE * S', 0.15),
}

WRAP = '''
// ---------- planted by checks/qa/prove.py ----------
import { opensOut as qaOpens, scene as qaScene, FAMILY as QAFAMILY } from './scenes.js';
import { SCENE_SECONDS as QASECONDS } from './config.js';
%(clock)s
const qaJob = JSON.parse(globalThis.arguments[0]).plant ?? {}, qaLayoutOf = (n) => qaScene(n).fam;
function qaPlant(f0, journey, corner) {
  const f = { ...f0, layers: f0.layers.map((l) => ({ ...l, p0: [...l.p0], cam: [...l.cam] })), ...(f0.camera ? { camera: f0.camera.map((c) => ({ ...c })) } : {}) };
  let ids = f.camera?.map((c) => c.scene) ?? f.scenes;
  if (!ids) { const { n, arrival } = locate(journey); ids = arrival > 0 && qaOpens(n) ? [n + 1, n] : [n, n + 1]; }
  const camera = (n, fn) => { const i = ids.indexOf(n); if (i < 0) return; const c = f.layers[i].cam, was = [c[0], c[1], Math.log(c[3]), c[2]], [x, y, z, r] = fn(was);
    f.layers[i].cam = [x, y, r, Math.exp(z)];
    // what the frame says of its camera moves by as much. (It need not be the same: a disc's walk is in its mirrors, and not in its layer's camera)
    if (f.camera) { const o = f.camera[i]; Object.assign(o, { x: o.x + x - was[0], y: o.y + y - was[1], zoom: o.zoom + z - was[2], turn: o.turn + r - was[3] }); } };
  // seconds since the moment. A scene's journey does not go evenly where rests and changes have lengths of their own, so there the clock itself is asked
  const since = (at) => (f0.seconds === undefined ? (journey - at) * QASECONDS : f0.seconds - qaSecondsAt(at));
  const PLANTS = { %(plants)s };
  // `flip` has it come and go with every other frame, to see whether it changes the picture at all
  const flipped = () => (Math.round(since(qaJob.at) * 60) %% 2 ? 1 : -1);
  if (qaJob.name) PLANTS[qaJob.name](f, qaJob.flip ? flipped() * (/one frame/.test(qaJob.name) ? 0.001 : 1) : since(qaJob.at) - 1e-6, qaJob.size, (fn) => camera(Math.floor(qaJob.at), fn));
  %(extra)s
  return f;
}
'''


def tree(commit, where):
    """A commit's source, as it was."""
    done = subprocess.run(['git', '-C', str(PARTS.parent.parent), 'archive', '--format=tar', commit, 'src', 'screensaver'], capture_output=True)
    if done.returncode:
        sys.exit(f'prove.py needs commit {commit[:8]} of this repository: {done.stderr.decode()}')
    where.mkdir(parents=True)
    subprocess.run(['tar', 'xf', '-', '-C', str(where)], input=done.stdout, check=True)
    return where


def planted(root, where, extra='', after=''):
    """A copy with every plant in it, each waiting to be asked for by a job's `plant`."""
    shutil.rmtree(where, ignore_errors=True)
    for part in ('src', 'screensaver'):
        shutil.copytree(root / part, where / part, ignore=shutil.ignore_patterns('build', 'icons'))
    file = where / 'src/frame.js'
    code = file.read_text()
    pure = is_pure(root)
    name, takes, at = ('frameAt', 'seconds, corner', 'f.journey') if pure else ('describeFrame', 'journey, clock, corner', 'journey')
    code, n = re.subn(rf'^export function {name}\(', f'function {name}Unplanted(', code, count=1, flags=re.M)
    if not n:
        sys.exit(f'prove.py cannot plant anything: src/frame.js has no `export function {name}(`')
    each = {**{name: plant[1] for name, plant in PLANTS.items()}, **{name: plant for name, (plant, _) in CONTROLS.items()}}
    plants = ',\n    '.join(f'{json.dumps(name)}: (f, t, SIZE, cam) => {{ {plant} }}' for name, plant in each.items())
    clock = "import { secondsAt as qaSecondsAt } from './timeline.js';" if (where / 'src/timeline.js').exists() else 'const qaSecondsAt = () => 0;'
    code += WRAP % {'clock': clock, 'plants': plants, 'extra': extra} + f'export function {name}({takes}) {{ const f = {name}Unplanted({takes}); return qaPlant(f, {at}, corner); }}\n{after}'
    file.write_text(code)
    return where


def is_pure(root):
    return bool(re.search(r'^export (?:const|function) frameAt\b', (root / 'src/frame.js').read_text(), flags=re.M))


def look(root, *arguments):
    """The whole tool, as anybody would start it, and what it found."""
    out = Path(tempfile.mkstemp(suffix='.json')[1])
    done = subprocess.run([sys.executable, str(QA), '--root', str(root), '--json', str(out), '--graph', str(out.with_suffix('.html')), *arguments], capture_output=True, text=True)
    if done.returncode == 2 or not out.stat().st_size:
        sys.exit(done.stderr or done.stdout)
    told = json.loads(out.read_text())
    out.unlink()
    out.with_suffix('.html').unlink(missing_ok=True)
    return told


class Bench:
    """One frozen source with the plants in it, and look.swift running on it."""

    def __init__(self, title, root, folder):
        self.title, self.root, self.where = title, planted(root, folder / f'planted-{title}'), folder / f'out-{title}'
        self.where.mkdir()
        self.schema, choices = qa.make_shader(self.root, self.where / 'look.txt')
        self.basic = {'root': str(self.root), 'schema': self.schema, 'limits': qa.LIMITS, 'options': {}, 'view': [1.6, 1]}
        self.told = qa.play({**self.basic, 'play': 'look', 'scenes': 200}, self.where, 'look')
        self.look = qa.Look(self.where / 'look.txt', self.where / 'look.maze', choices, self.schema['places'])
        self.names = [self.told['names'][i] for i in self.told['layouts']]

    def scene(self, layout):
        return next((n for n in range(3, len(self.names) - 2) if self.names[n] == layout), None)

    def see(self, job, flip=False):
        """The faults about the moment of a plant, and how much of the picture its scene fills. With flip, how much each frame differs from the one before if the plant comes and goes."""
        i, name, size, at = job
        whole = {**self.basic, 'play': 'moment', 'from': at, 'before': 1.5, 'lasts': 6.5 if name in ('haste', 'a gentle push', 'nothing planted') and not flip else 3.5, 'plant': {'name': name, 'size': size, 'at': at, 'flip': flip}}
        base = self.where / f'{i:05d}'
        told = qa.play(whole, self.where, base.name)
        self.look.see(base, {'slots': self.schema['slots'], 'view': whole['view'], 'pictures': True, 'limits': qa.LIMITS})
        run = qa.Run(whole, told, base)
        run.judge(qa.LIMITS)
        if flip:
            return sorted(run.of('differs'))[run.frames // 2]
        shows = run.of(f'share{0 if run.at(90, 4) == int(at) else 1}')[90]
        return [(fault['what'], fault['frame'] / 60 - 1.5, fault['size']) for fault in run.faults], shows


def rates(bench, layouts):
    """Plants everything, everywhere, in all its sizes. Prints how often each was caught, and gives how many of those that must be were not."""
    places = [(layout, bench.scene(layout), part) for layout in layouts for part in (REST, CHANGE)]
    lost = [layout for layout, n, _ in places if n is None]
    places = [p for p in places if p[1] is not None]
    jobs = [(name, size, layout, n, part) for layout, n, part in places for name, sizes in [*((k, v[2]) for k, v in PLANTS.items()), *((k, [v[1]]) for k, v in CONTROLS.items())] for size in sizes]
    with ThreadPoolExecutor(min(10, os.cpu_count() or 4)) as pool:
        found = list(pool.map(bench.see, [(i, name, size, n + part) for i, (name, size, _, n, part) in enumerate(jobs)]))
    got = dict(zip([(name, size, layout, part) for name, size, layout, _, part in jobs], found))
    print(f'\n---------- {bench.title}: {len(layouts)} layouts, at rest and half-way in a change, {len(jobs)} plants ----------')
    if lost:
        print(f'no scene of {", ".join(sorted(set(lost)))} among its first 200')

    def caught(name, size, layout, part):
        want, own = PLANTS[name][0], got['nothing planted', 0, layout, part][0]
        near = [x for x in got[name, size, layout, part][0] if (-0.1 < x[1] < 0.15 or want == 'fast' and x[0] == 'fast') and not any(x[0] == y[0] and abs(x[1] - y[1]) < 0.05 and x[2] < 1.3 * y[2] for y in own)]
        return 2 if any(x[0] == want for x in near) else 1 if near else 0

    missed, by_layout = [], {}
    print(f'{"":34}{"at rest":>24}{"in a change":>24}      caught, of the {len(set(p[0] for p in places))} layouts, at each size')
    for name, (want, _, sizes, unit) in PLANTS.items():
        line = ''
        for part in (REST, CHANGE):
            for size in sizes:
                all_here = [(layout, caught(name, size, layout, part)) for layout, _, p in places if p == part]
                line += f'{sum(1 for _, c in all_here if c):5}/{len(all_here):<2}'
                for layout, c in all_here:
                    tally = by_layout.setdefault(layout, {}).setdefault((sizes.index(size), part), [0, 0])
                    tally[0] += c > 0
                    tally[1] += 1
                    if not c:
                        missed.append((name, size, unit, layout, part, got[name, size, layout, part][1], size == sizes[-1]))
        print(f'{want:6} {name:33}{line}   {", ".join(f"{s:g}" for s in sizes)} {unit}')
    named = [caught(name, size, layout, part) for name, size, layout, _, part in jobs if name in PLANTS]
    print(f'{sum(1 for c in named if c)} of {len(named)} caught, {sum(1 for c in named if c == 2)} of them under the name they were planted as (a small jump may be called a corner)')
    print('by layout, at the smallest, middle and largest size, at rest and in a change:')
    for layout, tally in by_layout.items():
        print(f'  {layout:11}' + '  '.join(f'{tally[k, part][0]:2}/{tally[k, part][1]}' for part in (REST, CHANGE) for k in range(3)))
    # (a gentle push on top of what a scene does by itself can go over the limit of speed, and is then rightly called fast. What it must not be called is sudden)
    wrong = 0
    for name in CONTROLS:
        said = [(layout, part, x) for layout, _, part in places for x in got[name, CONTROLS[name][1], layout, part][0]
                if name == 'nothing planted' or x[0] != 'fast' and not any(x[0] == y[0] and abs(x[1] - y[1]) < 0.2 for y in got['nothing planted', 0, layout, part][0])]
        if name == 'nothing planted':
            print(f'nothing planted: {len(said)} faults of the source\'s own in these moments' + ''.join(f'; {layout} {"at rest" if part == REST else "changing"}: {x[0]} {x[2]:.3g}' for layout, part, x in said[:6]))
            continue
        wrong += len(said)
        print(f'{"ok    " if not said else "WRONG "} NO FAULT: {name}: reported in {len(said)} of {len(places)}' + ''.join(f'; {layout} {"at rest" if part == REST else "changing"}: {x[0]} {x[2]:.3g}' for layout, part, x in said[:6]))
    # what is missed at its largest, and whether there was anything to see
    for k, (name, size, unit, layout, part, shows, _) in enumerate([m for m in missed if m[-1]]):
        at = bench.scene(layout) + part
        with_it, without = bench.see((90000 + k, name, size, at), flip=True), bench.see((91000 + k, 'nothing planted', 0, at), flip=True)
        nothing = with_it - without < 0.02
        small = with_it - without < 0.1
        # what qa.py is blind to by design: a scene that has less of the picture than has to break together. It is listed, and is no surprise
        narrow = shows <= qa.PART and 'mirrors' not in name and 'colours' not in name
        wrong += not nothing and not small and not narrow
        print(f'{"unseen" if nothing else "faint " if small else "narrow" if narrow else "MISSED"} {name}, {size:g} {unit}, in {layout} {"at rest" if part == REST else "in its change"}: '
              + ('it changes nothing in the picture there' if nothing else f'its scene fills {shows * 100:.0f}% of the picture, and it changes that by {with_it - without:.2g} of 255 when it comes and goes'))
    return wrong


# A source with one clock, made from one with two by leaving out all that is wound on. With `forgets` false it remembers the last screen it was asked for.
def one_clock(root, where, forgets):
    planted(root, where)
    file = where / 'src/frame.js'
    lean = '' if forgets else 'f.layers[0].cam[0] += 0.001 * (last - corner); last = corner;'
    code = file.read_text()
    if is_pure(root):
        code = code.replace('return qaPlant(f, f.journey, corner);', f'{lean} return qaPlant(f, f.journey, corner);') + '\nlet last = 0;\n'
    else:
        code += f'''
let last = 0;
export function frameAt(seconds, corner) {{
  const journey = seconds / QASECONDS, f = describeFrame(journey, seconds, corner); {lean}
  return {{ ...f, seconds, journey, n: Math.floor(journey) }};
}}
'''
    file.write_text(code)


ALIKE = 'ids.forEach((n) => { if (qaLayoutOf(n) !== QAFAMILY.DISC) return; const u = journey - n + 1; const c = [0.2 * Math.sin(3 * u), 0.1 * Math.cos(2 * u), 0.15 * Math.sin(4 * u), 0.5 * u]; camera(n, () => c); if (f.camera) Object.assign(f.camera[ids.indexOf(n)], { x: c[0], y: c[1], zoom: c[2], turn: c[3] }); });'
CHANGES = "export function changeOf(n) { const k = n % 40; return { kind: k === 7 || k === 8 ? 'curl' : k === 20 || k === 21 ? 'cross' : `kind ${n % 5}`, way: k === 21 ? -1 : 1 }; }\n"


def main(root, everywhere):
    failed, folder = 0, Path(tempfile.mkdtemp()).resolve()

    def report(name, fine, words):
        nonlocal failed
        failed += not fine
        print(f'{"ok    " if fine else "MISSED"} {name}\n         {words}', flush=True)

    try:
        sources = {'main': tree(MAIN, folder / 'main'), 'frameAt': folder / 'frameat'}
        sources['frameAt'].mkdir()
        subprocess.run(['tar', 'xzf', str(PARTS / 'frozen/frameat.tar.gz'), '-C', str(sources['frameAt'])], check=True)
        if root:
            sources['this checkout'] = root
        there = folder / 'there'
        for title, source in sources.items():
            bench = Bench(title.replace(' ', '-'), source, folder)
            bad = rates(bench, bench.told['names'] if everywhere else LAYOUTS)
            bench.look.close()
            failed += bad
            shutil.rmtree(bench.where)

            print(f'\n---------- {title}: sameness, memory and the page ----------', flush=True)
            few = ['--scenes', '1', '--play', 'forward', '--no-pictures']
            own = look(source, *few)['general']
            planted(source, there, ALIKE)
            hit = next((w for _, w in look(there, *few)['general'] if w.startswith('disc: the cameras')), None)
            report('a layout (disc) whose camera always moves the same way', hit and not any(w.startswith('disc: the cameras') for _, w in own), hit or 'not found')
            if not re.search(r'^export (?:const|function) changeOf\b', '\n'.join((source / 'src' / f'{f}.js').read_text() for f in ('frame', 'scenes')), flags=re.M):
                planted(source, there, after=CHANGES)
                general = [w for _, w in look(there, *few)['general']]
                for words, name in (('one of the same kind', 'two changes in a row of one kind'), ('the same one in reverse', 'a change, and then its reverse')):
                    hit = next((w for w in general if words in w and ('curl' in w or 'cross' in w)), None)
                    report(name, hit, (hit or 'not found')[:200])
            for forgets in (True, False):
                one_clock(source, there, forgets)
                hit = next((w for what, w in look(there, *few)['general'] if what == 'memory'), None)
                report('NO FAULT: a source with one clock, that remembers nothing' if forgets else 'a source that remembers the screen it was last asked for', bool(hit) != forgets, (hit or 'every moment the same to the last bit')[:200])

            hands = [w for what, w in look(source, '--at', '5', '--play', 'page')['general'] if what == 'hands']
            if title == 'main':
                report("main's own page: it stops dead when paused", any(w.startswith('button: its pace') for w in hands), next((w for w in hands if w.startswith('button')), 'not found')[:200])
                report("main's own page: its scrolling sets off all at once", all(any(w.startswith(f'{hand}: its pace') for w in hands) for hand in ('wheel', 'yank', 'fling', 'both')), next((w for w in hands if w.startswith('wheel')), 'not found')[:200])
            else:
                report('NO FAULT: the page in rough hands', not hands, '; '.join(hands)[:300] or 'its clock has no break in its pace or in what changes it')
                clock = source / 'src/clock.js'
                if clock.exists():
                    for name, old, new, want in (
                        ('a pause that is not eased at all', 'step(goal, h) {', 'step(goal, h) { if (eager < 10) { stages.fill(goal); return; }', 'button: its pace'),
                        ('a pause eased by one stage only', 'step(goal, h) {', 'step(goal, h) { if (eager < 10) { stages.fill(stages[3] + (1 - Math.exp(-eager * h)) * (goal - stages[3])); return; }', 'button: what changes its pace'),
                        ('scrolling that is not eased at all', 'step(goal, h) {', 'step(goal, h) { if (eager > 10) { stages.fill(goal); return; }', 'wheel: its pace'),
                        ('scrolling eased by one stage only', 'step(goal, h) {', 'step(goal, h) { if (eager > 10) { stages.fill(stages[3] + (1 - Math.exp(-eager * h)) * (goal - stages[3])); return; }', 'wheel: its pace'),
                        ('scrolling eased by two stages', 'step(goal, h) {', 'step(goal, h) { if (eager > 10) { const k = 1 - Math.exp(-eager * h); stages[0] += k * (goal - stages[0]); stages[3] += k * (stages[0] - stages[3]); stages[1] = stages[2] = stages[3]; return; }', 'wheel: what changes its pace'),
                    ):
                        planted(source, there)
                        code = clock.read_text()
                        if old not in code:
                            report(name, False, 'could not be planted: src/clock.js is not what it was')
                            continue
                        (there / 'src/clock.js').write_text(code.replace(old, new))
                        said = [w for what, w in look(there, '--at', '5', '--play', 'page')['general'] if what == 'hands']
                        hit = next((w for w in said if w.startswith(want)), None)
                        report(name, hit, (hit or f'not found, only {said}')[:200])

        print('\n---------- the jump the bridges branch is known for ----------', flush=True)
        bridges, modes = tree(BRIDGES, folder / 'bridges'), ['--endless', '--bridges', '--at', '327-331']
        found = look(bridges, *modes, '--play', 'scroll')['faults']
        for at in (328.024, 329.024):
            hit = next((f for f in found if f['what'] == 'jump' and abs(f['journey'] - at) < 0.002), None)
            report(f'the old scene\'s camera snaps at {at}, once it has been scrolled back over', hit, f'?journey={hit["journey"]:.5f}: {hit["words"][0]}' if hit else f'found {[(f["what"], round(f["journey"], 4)) for f in found]}')
        jumps = [f for f in look(bridges, *modes, '--play', 'forward', '--no-pictures')['faults'] if f['what'] == 'jump']
        report('NO FAULT: the same stretch played straight on', not jumps, 'no jump' if not jumps else f'{len(jumps)} jumps')
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    print(f'\n{failed} not as they should be' if failed else '\neverything that must be caught was, and nothing else was reported')
    return 1 if failed else 0
