#!/usr/bin/env python3
"""Finds jumps, jerks, haste and sameness in the kaleidoscope, with no browser and nobody watching.

  python3 checks/qa.py                  the quick check, under a minute: run it after every change
  python3 checks/qa.py --full           hundreds of scenes, every pair of layouts if the source can force one, every way of playing
  python3 checks/qa.py --at 328.02      one stretch: the change out of scene 328, in every way of playing
  python3 checks/qa.py --at 327-330 --play scroll
  python3 checks/qa.py --pair disc,room one ordered pair of layouts (and back), if the source can force one
  python3 checks/qa.py --change curl --pair room,spiral   one transformation, between two layouts
  python3 checks/qa.py --root PATH      another checkout of the kaleidoscope; --endless and --bridges for the modes the `bridges` branch has
  python3 checks/qa.py --at 5 --play page   the page itself, src/main.js, in rough hands: see below
  python3 checks/qa.py --prove          plants faults in frozen copies of the source, and shows which are caught: 3 minutes, or 7 with --full, in every layout

It plays the page's own scene logic in jsc, 60 frames a second, and draws it with the page's own shaders in Metal. It ends with 0 if there
are no faults, 1 if there are, and 2 if it could not look. Every fault is written as a position for the page (?journey=), a time in seconds, what moved and by how
much. checks/build/qa.html graphs the cameras of the runs with faults (and of a few without): place, speed and push, with the faults marked.

THE FAULTS
  jump      something moved in one frame and not in those beside it, by more than --limit jump (half-screens: a screen's shorter side is 2)
  corner    a speed changed all at once, by more than --limit corner (half-screens a second)
  jolt      a push came or went all at once: the speed's slope changed by more than --limit jolt (half-screens a second, a second)
  fast      more than a twentieth of what shows slides faster than --limit speed, for at least a tenth of a second
  stretched the same for what is stretched by more than --limit stretch
  pop       the picture itself changed all at once in colour, line or shade, though nothing moved
  broken    the shader gives no number, or the source stops with an error
  alike     a layout whose appearances all move alike, changes that all take as long, or two changes in a row of one kind. And for a source that chooses
            among its transformations (src/changes/order.js): a kind that comes again after only one other, or a layout that always leaves by the same one
  hands     the page's own clock breaks when it is scrolled or paused: its pace changes all at once, or what changes its pace does
  memory    the same second does not give the same frame, whatever was asked for before (only for a source with frameAt)

THE PAGE'S OWN CONTROLS (--play page)
  src/main.js itself is run, with a pretend document, and handled roughly: the pause button in quick succession, hard notches of a wheel, the scrollbar pulled three
  screens away in one frame, flings caught dead, and frames that come late. Its clock is recorded at 480 and at 960 frames a second. A pace that changes smoothly, however
  quickly, changes by half as much from one frame to the next at twice the rate, and one that breaks by just as much: so no limit has to be made wider for rough hands.
  At 60 frames a second what it draws is judged like everything else, wherever it is not going more than 4 times its own pace.

HOW IT TELLS A JUMP FROM A WRAP
  By the picture. For a grid of points it asks the shader which point of its scene's texture each one shows. A turn that starts again from 0, or a tile's number
  that does, leaves every point where it was. The plain numbers (cameras, mirrors, tiles) are followed too, but a break in one only names a fault that shows.
  -v lists those that do not show.

Where the source is asked for frames is all in checks/qa/source.js, which also says what a source can offer: pin({ pair }), changeOf(n), frameAt().
"""
import argparse
import array
import bisect
import importlib.util
import json
import math
import os
import random
import re
import shutil
import statistics
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
PARTS, BUILD = HERE / 'qa', HERE / 'build'
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'
ABOUT = 22                                               # numbers for each frame in play.js's .about
KINDS = ['speed', 'fast', 'stretch', 'share0', 'share1', 'jump', 'corner', 'jolt', 'jumpSize', 'cornerSize', 'joltSize', 'differs', 'broken']      # as in look.swift

# speed and stretch are the owner's rules. The others are about what an eye can catch on the owner's screen, 2234 pixels tall: a jump of one pixel, a speed that
# changes by a fiftieth of the most allowed, a push that would take it from rest to the most allowed in four seconds.
LIMITS = {'jump': 0.0009, 'corner': 0.004, 'jolt': 0.05, 'speed': 0.2, 'stretch': 3.0}
PART = 0.035                                             # the share of the picture that has to break together, beyond the few points that always do
PAIR_NAMES = []                                          # of the layouts, once the source has been looked at
WAYS = ['forward', 'backward', 'scroll', 'pause', 'dropped', 'shape', 'page']
HANDS = ['button', 'wheel', 'yank', 'fling', 'both', 'busy']      # what is done to the page: see page.js
PAGE = [1728 / 1117, 1]                                  # its window
HARD = 4                                                 # times its own pace: a page scrolled faster than this is judged by its clock alone, see unbroken()
SLIDES = 0.05                                            # half-screens a second: how fast an ordinary picture slides, to turn a break of the clock into one of the picture


def stop(words):
    print(words, file=sys.stderr)
    sys.exit(2)


# ---------- the shaders, as the source has them ----------

def slots_of(glsl):
    """Every input of the shaders, each in slots of four floats: its slot, and how to hand it to Metal."""
    glsl = re.sub(r'//[^\n]*', '', glsl)
    structs = {name: re.findall(r'(\w+) (\w+);', body) for name, body in re.findall(r'struct (\w+) \{(.*?)\};', glsl, flags=re.S)}
    places, copies, at = {}, [], 0
    read = {'float': '.x', 'int': '.x', 'vec2': '.xy', 'vec3': '.xyz', 'vec4': '', 'bool': '.x'}
    for kind, name, size in re.findall(r'^uniform (\w+) (\w+)(?:\[(\d+)\])?;', glsl, flags=re.M):
        if kind == 'sampler2D':
            continue
        many = int(size or 1)
        if kind in structs:
            for i in range(many):
                whole = f'{name}[{i}]' if size else name
                for member, field in structs[kind]:
                    places[f'{whole}.{field}'] = at
                    copies.append((f'P.{whole}.{field}', f'u[{at}]{read[member]}', None))
                    at += 1
        else:
            places[name] = at
            copies.append((name, at, (kind, many if size else 0, read[kind])))
            at += many
    return places, copies, at


def make_shader(root, where):
    """The source's shader as its own build.py translates it for the screensaver, with look.metal's functions after it."""
    spec = importlib.util.spec_from_file_location(f'saver_{abs(hash(str(root)))}', root / 'screensaver/build.py')
    saver, sys.dont_write_bytecode = importlib.util.module_from_spec(spec), True
    spec.loader.exec_module(saver)
    code, tail = saver.translate_shaders(), (root / 'screensaver/shader-tail.metal').read_text()
    code = code[:-len(tail)] if code.endswith(tail) else code
    chunks = re.search(r'const CHUNKS = \[(.*?)\]', (root / 'src/renderer.js').read_text()).group(1)
    places, copies, slots = slots_of('\n'.join((root / f'src/shaders/{name}.glsl').read_text() for name in re.findall(r"'(\w+)'", chunks)))

    # every scene that shows is measured by fields(), so that is where to note what it shows and how much of it: whatever main.glsl does to a point first is in it
    found = re.search(r'\bFields fields\(([^)]*)\)\s*\{', code)
    if not found:
        stop('The shaders have no fields(Layer, Style, Fold, ..., float presence) any more: see make_shader in checks/qa.py')
    layer, fold = (re.search(rf'\b{kind} (\w+)', found.group(1)).group(1) for kind in ('Layer', 'Fold'))
    presence = re.findall(r'\w+', found.group(1))[-1]
    note = (f'\n  int qaAt=all({layer}.mat==uLayer[0].mat) && abs({layer}.family-uLayer[0].family)<0.5 ? 0 : 1;'
            f'\n  qaSeen[qaAt]=vec4(isFractal({layer}) ? abs({fold}.back)*{layer}.p0.x : rot({layer}.mat.z)*({fold}.q*{layer}.mat.w), {presence}, {fold}.size);'
            '\n  if(QA_PLACES) return emptyFields();\n').replace('vec4', 'float4')
    code = code[:found.start()] + 'float4 qaSeen[2];\n' + found.group(0) + note + code[found.end():]
    code, grains = re.subn(r'col\+=\(hash21\(gl_FragCoord[^\n;]*;', '', code)
    if grains != 1:
        print('note: the film grain in main.glsl was not found, so pops are harder to see', file=sys.stderr)
    code = code.replace('struct Picture {', 'constant bool QA_PLACES [[function_constant(20)]];\nstruct Picture {', 1)

    lines = []
    for name, at, more in copies:
        if more is None:
            lines.append(f'{name}={at};')
            continue
        kind, many, part = more
        if re.search(rf'^constant \w+ \*{name};', code, flags=re.M):
            metal = re.search(rf'^constant (\w+) \*{name};', code, flags=re.M).group(1)
            lines.append(f'P.{name}=(constant {metal} *)(u+{at});')
        else:
            lines += [f'P.{name}[{i}]=u[{at + i}]{part};' for i in range(many)] if many else [f'P.{name}=u[{at}]{part};']
    ours = (PARTS / 'look.metal').read_text().replace('QA_INPUTS', ' '.join([*lines, 'P.uMaze=maze; P.uDice=dice;']))
    where.write_text(code + ours)
    return {'places': places, 'slots': slots}, len(re.findall(r'\[\[function_constant\(\d+\)\]\]', code)) - 1


# ---------- the two programs ----------

def play(job, where, name, may_fail=False):
    """Runs play.js on a job, and returns what it wrote as JSON. With may_fail, a source that breaks down over it is told of, and does not end the check."""
    base = where / name
    result = subprocess.run([JSC, '-m', str(PARTS / 'play.js'), '--', json.dumps({**job, 'out': str(base)})], capture_output=True, text=True)
    if result.returncode or not Path(f'{base}.json').exists():
        if may_fail:
            return {'failed': next((line for line in (result.stderr + result.stdout).splitlines() if line.strip()), 'no word of why')}
        stop(f'play.js could not do {job["play"]} {job.get("from", "")}:\n{result.stdout}{result.stderr}')
    return json.loads(Path(f'{base}.json').read_text())


class Look:
    """look.swift, kept running."""

    def __init__(self, shader, maze, choices, places):
        BUILD.mkdir(exist_ok=True)
        tool, source = BUILD / 'look', PARTS / 'look.swift'
        if not tool.exists() or tool.stat().st_mtime < source.stat().st_mtime:
            made = subprocess.run(['swiftc', '-O', '-swift-version', '5', str(source), '-o', str(tool)], capture_output=True, text=True)
            if made.returncode:
                stop(f'look.swift does not build (it needs xcode-select --install):\n{made.stderr}')
        self.process = subprocess.Popen([str(tool), str(shader), str(maze), str(choices), json.dumps(places)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.done, self.lock, self.dead = {}, threading.Lock(), False
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        for line in self.process.stdout:
            self.done[line.strip()].set()
        self.dead = True
        for waiting in list(self.done.values()):         # it has died: let nobody wait for ever
            waiting.set()

    def see(self, base, job):
        waiting = self.done[str(base)] = threading.Event()
        with self.lock:
            try:
                self.process.stdin.write(json.dumps({'base': str(base), **job}) + '\n')
                self.process.stdin.flush()
            except BrokenPipeError:
                pass
        if self.dead:                                    # before it was waited for
            waiting.set()
        waiting.wait()
        if not Path(f'{base}.seen').exists():
            stop('look.swift stopped: its message is above')

    def close(self):
        self.process.stdin.close()
        self.process.wait()


def numbers_in(path, kind):
    data = array.array(kind)
    data.frombytes(Path(path).read_bytes())
    return data


# ---------- from what was seen to faults ----------

class Run:
    """One stretch, played one way."""

    def __init__(self, job, told, base):
        self.job, self.told, self.frames = job, told, told['frames']
        self.about, self.seen = numbers_in(f'{base}.about', 'd'), numbers_in(f'{base}.seen', 'f')
        self.pops = json.loads(Path(f'{base}.seen.json').read_text())['pops']
        self.faults, self.unseen, self.pushes = [], [], []
        for end in ('.frames', '.about', '.seen', '.seen.json', '.json'):
            Path(f'{base}{end}').unlink()

    def of(self, kind):
        return self.seen[KINDS.index(kind)::len(KINDS)]

    def at(self, frame, number):
        return self.about[frame * ABOUT + number]

    @property
    def title(self):
        how = {'forward': '', 'backward': ', played backwards', 'scroll': ', scrolled back and on', 'pause': ', with pauses', 'dropped': ', with frames dropped',
               'shape': ', while the window changes shape', 'moment': ', a moment', 'page': ', the page itself, ' + self.job.get('hand', '')}[self.job['play']]
        pair = self.job.get('options', {}).get('pair')
        return (f'--pair {PAIR_NAMES[pair[0]]},{PAIR_NAMES[pair[1]]}, ' if pair else '') + f'from {self.told["started"]["journey"]:g}{how}{" on a tall screen" if self.job["view"][0] < self.job["view"][1] else ""}'

    def hard(self, frame):
        return self.job['play'] == 'page' and self.at(frame, 1) > HARD

    def scene(self, n):
        return f'scene {int(n)} ({self.told["layouts"].get(str(int(n)), "?")})'

    def change(self, frame):
        n = math.floor(self.at(frame, 2))
        name = lambda k: self.told['layouts'].get(str(k))
        return f'{name(n) or "?"} > {name(n + 1)}' if name(n + 1) and self.at(frame, 6) != 0 else f'{name(n) or "?"} at rest'

    def judge(self, limits):
        faults = {}
        kind_of = lambda words: re.sub(r'[-+\d.e%]+', '', words)

        def add(frame, what, size, words, share=1.0):
            """Breaks within a few frames of each other are one fault, and go by its worst name: a jump is also a corner and a pop."""
            order = ['moves while paused', 'broken', 'jump', 'corner', 'jolt', 'pop']
            for f in range(frame - 9, frame + 10):
                old = faults.get(f)
                if old and what in order and old['what'] in order and abs(f - frame) <= (3 if what == 'pop' else 9):
                    first, second = sorted([old, {'what': what, 'frame': frame, 'size': size, 'words': [words], 'share': share}], key=lambda x: order.index(x['what']))
                    if first['what'] == second['what'] and second['size'] > first['size'] and second['share'] >= first['share']:
                        first, second = second, first
                    del faults[f]
                    first['share'] = max(first['share'], second['share'])
                    first['words'] += [w for w in second['words'] if kind_of(w) not in map(kind_of, first['words']) and (first['what'] == second['what'] or not w.endswith('squared, all at once'))]
                    faults[first['frame']] = first
                    return
            faults[frame] = {'what': what, 'frame': frame, 'size': size, 'words': [words], 'share': share}

        units = {'jump': 'half-screens in one frame', 'corner': 'half-screens a second, all at once', 'jolt': 'half-screens a second squared, all at once'}
        # the points: more of them break in one frame than in those around it
        for what in ('jump', 'corner', 'jolt'):
            shares, sizes = self.of(what), self.of(what + 'Size')
            # frames that come unevenly are measured over unequal steps, and on curved mirrors that alone looks like a corner here and there
            part = 2.3 * PART if self.job['play'] == 'dropped' else PART
            for f in range(self.frames):
                if shares[f] <= part or self.hard(f):
                    continue
                around = sorted(shares[g] for g in range(max(0, f - 30), min(self.frames, f + 31)) if abs(g - f) > (12 if what == 'jolt' else 4))
                usual = around[len(around) * 3 // 4] if around else 0
                if shares[f] > 2 * usual + part:
                    add(f, what, sizes[f], f'{shares[f] * 100:.0f}% of the picture {"moved" if what == "jump" else "changed its speed" if what == "corner" else "was pushed"} by {sizes[f]:.3g} {units[what]}', shares[f])
        # The pace of the picture as a whole. Where tiles are tiny no point can be followed from one to the next, as all over a sunflower, but how fast they slide is known
        # in every frame, and it cannot change all at once either. It has to be steady on one side of the break at least, to tell it from flicker.
        # Only at rest: in a change two scenes slide at paces of their own, and which of them this is goes back and forth
        if self.job['play'] in ('forward', 'backward', 'moment'):
            pace = self.of('speed')
            steps = [0, *(abs(b - a) for a, b in zip(pace, pace[1:]))]
            for f in range(12, self.frames - 12):
                if steps[f] > limits['corner'] and pace[f] and pace[f - 1] and not any(self.at(g, 6) for g in range(f - 11, f + 12)) and steps[f] > limits['corner'] + 4 * min(max(steps[f - 10:f]), max(steps[f + 1:f + 11])) \
                        and abs(statistics.median(pace[f:f + 5]) - statistics.median(pace[f - 5:f])) > 0.6 * steps[f]:      # (and it lasts)
                    add(f, 'corner', steps[f], f'the picture as a whole changed its pace by {steps[f]:.3g} half-screens a second, all at once', 1.0)
        # the cameras: only where their scene shows, or the points broke too
        shows = [self.of('share0'), self.of('share1')]
        for b in self.told['breaks']:
            f = b['frame']
            if self.hard(f):
                continue
            if b['what'] == 'moves while paused':
                add(f, b['what'], abs(b['size']), f'an input of the shader changed by {b["size"]:.3g} while it was paused')
                continue
            slot = 0 if self.at(f, 4) == b['scene'] else 1
            words = f'the camera of {self.scene(b["scene"])} {dict(jump="moved", corner="changed its speed", jolt="was pushed")[b["what"]]} by {b["size"]:.3g} {units[b["what"]]}'
            if shows[slot][f] > 0.1 or any(abs(g - f) <= 3 for g in faults):
                add(f, b['what'], b['size'], words)
            else:
                self.unseen.append((f, words))
        for p in self.pops:
            if self.hard(p['frame']):
                continue
            where = '' if p['blocks'] > 0.4 * p['of'] else f', most at {p["x"]:+.1f} across and {p["y"]:+.1f} up'
            words = f'the picture changed by {p["size"]:.2f} of 255 in one frame, where {p["usual"]:.2f} is usual ({p["blocks"]} of {p["of"]} parts of it{where})'
            if p['recoloured']:
                words = f'the picture as a whole changed its colour or brightness by {p["tone"]:.2f} of 255 in one frame, where {p["usualTone"]:.2f} is usual ({p["blocks"]} of {p["of"]} parts of it{where})'
            add(p['frame'], 'pop', max(p['size'], p['worst']), words, p['blocks'] / p['of'])
        # haste and stretching last a while: one fault for each time
        if self.job['play'] in ('forward', 'backward', 'moment'):
            for what, kind, limit, words in (('fast', 'speed', limits['speed'], 'half-screens a second, for a twentieth of the picture'), ('stretched', 'stretch', limits['stretch'], 'times, for a twentieth of the picture')):
                line, times = self.of(kind), {}               # change -> the frames over the limit
                for f in range(self.frames):
                    if line[f] > limit:
                        times.setdefault(math.floor(self.at(f, 2)), []).append(f)
                for over in times.values():
                    worst = max(over, key=line.__getitem__)
                    long, size = sum(self.at(f, 0) for f in over), line[worst]
                    if long < 0.1:
                        continue
                    while worst in faults:
                        worst += 1
                    faults[min(worst, self.frames - 1)] = {'what': what, 'frame': min(worst, self.frames - 1), 'size': size, 'share': 1, 'words': [f'up to {size:.3g} {words}, and over {limit:g} for {long:.1f} s in all']}
        broken = self.of('broken')
        if self.frames and max(broken) > 0.01:
            f = max(range(self.frames), key=broken.__getitem__)
            add(f, 'broken', broken[f], f'no number for {broken[f] * 100:.0f}% of the picture')
        if self.job['play'] == 'page':
            # every hand sees the same opening, so one tells of it
            faults = {f: x for f, x in faults.items() if f > 24 or self.job['hand'] == HANDS[0]}
            # over eight frames a quick push cannot be told from one that comes all at once. unbroken() can, and does
            self.pushes = [x['size'] for x in faults.values() if x['what'] == 'jolt']
            faults = {f: x for f, x in faults.items() if x['what'] != 'jolt'}
        # what else broke at that moment says why
        kinds = {'jump': 'value', 'corner': 'speed', 'jolt': 'push'}
        for f, fault in faults.items():
            names = {}
            for name, kind, g, size in self.told['numbers']:
                if abs(g - f) <= 2 and (kind == kinds.get(fault['what']) or fault['what'] in ('pop', 'moves while paused')):
                    names[name] = size
            if names:
                fault['words'].append('breaks in ' + ', '.join(f'{name} ({size:+.3g})' for name, size in list(names.items())[:5]) + (' and more' if len(names) > 5 else ''))
            fault.update(journey=self.at(f, 2), seconds=self.at(f, 3), change=self.change(f), run=self.title)
        self.faults = sorted(faults.values(), key=lambda x: x['frame'])
        quiet = {(name, kind) for name, kind, g, _ in self.told['numbers'] if kind != 'push' and not any(abs(g - f) <= 3 for f in faults)}
        self.unseen += [(0, f'{name}: breaks in its {kind}') for name, kind in sorted(quiet)]


# ---------- the page's clock ----------

def unbroken(root, where, basic, start):
    """Whether the page's clock runs without a break whatever is done to it: see THE PAGE'S OWN CONTROLS above. Gives [hand, words, worst pace] and the faults."""
    calm = where / 'calm'
    shutil.copytree(root / 'src', calm / 'src')
    # it draws every picture here, however many there are: pace.js would leave some out
    (calm / 'src/pace.js').write_text('export const createPace = (shares) => ({ share: shares[0], resting: false, tooSoon: () => false, listen() {}, tune() {} });\n')
    faults, table = [], []
    for hand in HANDS[:-1]:
        kinds = []
        for rate in (480, 960):
            line = play({**basic, 'root': str(calm), 'play': 'clock', 'hand': hand, 'rate': rate, 'from': start}, where, f'clock-{hand}-{rate}')['line']
            times, places = line[::2], line[1::2]
            speed = [(b - a) * rate for a, b in zip(places, places[1:])]
            push = [(b - a) * rate for a, b in zip(speed, speed[1:])]
            steps = [abs(b - a) for a, b in zip(speed, speed[1:])], [abs(b - a) for a, b in zip(push, push[1:])]
            # the largest step in each fiftieth of a second
            most = [{}, {}]
            for of, step in zip(most, steps):
                for i, x in enumerate(step):
                    at = int(times[i + 1] * 50)
                    of[at] = max(of.get(at, 0), x)
            kinds.append((most, max(map(abs, speed))))
        (slow, _), (quick, pace) = kinds
        row = [hand, pace]
        for what, limit, a, b in (('its pace', LIMITS['corner'] / SLIDES, slow[0], quick[0]), ('what changes its pace', LIMITS['jolt'] / SLIDES, slow[1], quick[1])):
            # what would be left of a step if frames were endlessly short. (A step may fall into the next fiftieth of a second at the other rate)
            left = {at: 2 * x - max(a.get(at + k, 0) for k in (-1, 0, 1)) for at, x in b.items()}
            broken = {at: x for at, x in left.items() if x > limit and x > 0.5 * b[at]}
            row.append(max(broken.values(), default=0))
            if broken and (what == 'its pace' or not row[2]):      # (a pace that breaks breaks everything after it)
                at = max(broken, key=broken.get)
                size = f'{broken[at]:.3g} times its own' if what == 'its pace' else f'{broken[at]:.3g} times its own a second'
                faults.append(('hands', f'{hand}: {what} breaks, by {size}, {at / 50:.2f} s into what is done to the page (limit {limit:.2g}; {len(broken)} fiftieths of a second have such a break). '
                               + f'A picture that slides at {SLIDES} half-screens a second is {"slowed or sped up" if what == "its pace" else "pushed"} by {broken[at] * SLIDES:.3g} half-screens a second{"" if what == "its pace" else " squared"}, all at once'))
        table.append(row)
    return faults, table


# ---------- sameness ----------

def alike(told, names, whole_series=False):
    """Whether what should surprise is always the same: see `survey` in play.js for what is compared. whole_series: the source tells what each change is, and is to keep to the
    rules for them in src/changes/order.js."""
    faults, scenes, table, sames = [], told['scenes'], [], {}

    def apart(a, b):
        """0 for cameras that move the same, 1 for ones that have nothing to do with each other."""
        gap = sum((x - y) ** 2 for x, y in zip(a['moves'], b['moves']))
        return math.sqrt(gap / max(1e-12, sum(x * x for x in a['moves']) + sum(y * y for y in b['moves'])))

    def spread(values):
        middle = statistics.mean(values)
        return statistics.pstdev(values) / abs(middle) if middle else 0

    by_layout = {}
    for s in scenes:
        by_layout.setdefault(s['layout'], []).append(s)
    for layout, seen in sorted(by_layout.items()):
        if len(seen) < 4:
            continue
        gaps = sorted(apart(a, b) for i, a in enumerate(seen) for b in seen[:i])
        middle = gaps[len(gaps) // 2]
        spreads = {'how far it pans': spread([s['path'] for s in seen]), 'how far it turns': spread([abs(s['turn']) for s in seen]), 'how much it zooms': spread([s['zoom'] for s in seen]), 'how long it shows': spread([s['seconds'] for s in seen])}
        table.append((names[layout], len(seen), middle, spreads))
        if middle < 0.4:
            faults.append(('alike', f'{names[layout]}: the cameras of its {len(seen)} appearances move alike ({middle:.2f} apart, where 0 is the same and 1 unrelated), as in scenes {", ".join(str(s["n"]) for s in seen[:4])}'))
        for what, much in spreads.items():
            if much < 0.1 and what != 'how long it shows':
                sames.setdefault(what, []).append(names[layout])
    for what, which in sames.items():
        faults.append(('alike', f'{what} hardly differs (by less than a tenth) between the appearances of {len(which)} layouts: {", ".join(which)}'))
    lengths = {'change': [s for _, s in told['changing']], 'scene': [s for _, s in told['whole']]}
    for what, seconds in lengths.items():
        if len(seconds) > 3 and spread(seconds) < 0.1:
            faults.append(('alike', f'every {what} takes about as long: {min(seconds):.1f} to {max(seconds):.1f} s, over {len(seconds)} of them'))
    followers, runs = {s['n']: s for s in scenes}, []
    for n, s in followers.items():
        if n + 1 in followers and apart(s, followers[n + 1]) < 0.4:
            runs.append(n)
    if runs:
        faults.append(('alike', f'the camera moves alike in two scenes running, {len(runs)} times: from ?journey={", ".join(str(n) for n in runs[:6])}'))
    changes, repeats, backs = {n: (c.get('like', c['kind']), c['way']) for n, c in told['changes']}, [], []
    layouts = {s['n']: s['layout'] for s in scenes}
    for n, (kind, way) in changes.items():
        if n + 1 not in changes:
            continue
        kind2, way2 = changes[n + 1]
        if kind == kind2:
            (repeats if way == way2 else backs).append((n, kind))
        elif n in layouts and n + 2 in layouts and layouts[n] == layouts[n + 2]:
            backs.append((n, f'{names[layouts[n]]} and back'))
    if whole_series:
        kind_of = {n: kind for n, (kind, _) in changes.items()}
        near = [(n, kind) for n, kind in kind_of.items() if kind_of.get(n + 2) == kind and n + 1 in kind_of]
        if near:
            faults.append(('alike', f'a change comes again after only one other, {len(near)} times in {len(changes)}: ' + ', '.join(f'?journey={n + 0.5} ({kind})' for n, kind in near[:5])))
        ways = {}                                        # layout -> the kinds it leaves by, and all it is ever seen to come or go by
        for n, kind in kind_of.items():
            for end, k in ((n, 0), (n + 1, 1)):
                if end in layouts:
                    ways.setdefault(layouts[end], ([], set()))[1].add(kind)
                    if k == 0:
                        ways[layouts[end]][0].append(kind)
        for layout, (left, all_kinds) in ways.items():
            if len(left) >= 8 and len(all_kinds) > 1 and len(set(left)) == 1:
                faults.append(('alike', f'{names[layout]} leaves by {left[0]} all {len(left)} times, though it has {len(all_kinds)} kinds of change'))
        named = [c['kind'] for _, c in told['changes']]
        share = {kind: named.count(kind) / len(named) for kind in set(named)}
        told['shares'] = ', '.join(f'{kind} {much * 100:.0f}%' for kind, much in sorted(share.items(), key=lambda x: -x[1]))
    for found, words in ((repeats, 'a change is followed by one of the same kind'), (backs, 'a change is followed by the same one in reverse')):
        if found:
            faults.append(('alike', f'{words}, {len(found)} times in {len(changes)}: ' + ', '.join(f'?journey={n + 0.5} ({kind})' for n, kind in found[:5])))
    return faults, table


# ---------- what to play ----------

def choose(told, count, seed, first=1):
    """Changes to play: first those that show every layout coming and going, in as few as will do, then any."""
    layouts, last = told['layouts'], len(told['layouts']) - 3
    dice, picked = random.Random(seed), []
    want = {(way, fam) for fam in range(len(told['names'])) for way in ('comes', 'goes')}
    order = list(range(first, last))
    dice.shuffle(order)
    gives = lambda n: {('goes', layouts[n]), ('comes', layouts[n + 1])}
    while want and len(picked) < count:
        best = max(order, key=lambda n: len(gives(n) & want))
        if not gives(best) & want:
            break
        want -= gives(best)
        picked.append(best)
        order.remove(best)
    return sorted(picked + order[:count - len(picked)])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--full', action='store_true', help='everything: about 4 minutes, or 18 where the source can force every pair of layouts')
    parser.add_argument('--at', metavar='N or N-M', help='play only from scene N (to M)')
    parser.add_argument('--play', choices=WAYS, action='append', help='only in this way (may be given more than once)')
    parser.add_argument('--pair', metavar='A,B', help='force this pair of layouts, by name')
    parser.add_argument('--from', dest='outof', metavar='N,N', help='with --pair: the scenes whose changes to play, instead of 2 and 3')
    parser.add_argument('--scenes', type=int, metavar='N', help='how many changes to sample')
    parser.add_argument('--seed', default='1', help='which ones: a number, or `random`')
    parser.add_argument('--root', type=Path, default=HERE.parent, help='the checkout to check')
    parser.add_argument('--endless', action='store_true', help="the source's endless mode, if it has one")
    parser.add_argument('--change', metavar='KIND', help='have the changes out of odd scenes be this transformation, where it fits: see src/changes/index.js')
    parser.add_argument('--bridges', action='store_true', help='make every change a bridge, if it has those')
    parser.add_argument('--limit', action='append', default=[], metavar='NAME=X', help=f'another limit, of {LIMITS}')
    parser.add_argument('--no-pictures', action='store_true', help='leave the pictures out: faster, but blind to pops')
    parser.add_argument('--graph', type=Path, default=BUILD / 'qa.html', help='where to write the graph')
    parser.add_argument('--json', type=Path, help='also write the faults here, for another program')
    parser.add_argument('--prove', action='store_true', help='show which planted faults are caught, in frozen copies of the source (and in --root, if given); with --full in every layout')
    parser.add_argument('-v', '--verbose', action='store_true', help='say more: breaks in numbers that do not show, and how varied each layout is')
    options = parser.parse_args()
    if options.prove:
        sys.path.insert(0, str(PARTS))
        import prove
        sys.exit(prove.main(options.root.resolve() if options.root != HERE.parent else None, options.full))
    limits = {**LIMITS, **{name: float(x) for name, x in (pair.split('=') for pair in options.limit)}}
    if set(limits) != set(LIMITS):
        stop(f'the limits are {", ".join(LIMITS)}')
    seed = random.randrange(1 << 30) if options.seed == 'random' else int(options.seed)
    root, began = options.root.resolve(), time.time()
    if not (root / 'src/frame.js').exists():
        stop(f'{root} is no checkout of the kaleidoscope: it has no src/frame.js')
    BUILD.mkdir(exist_ok=True)
    where = BUILD / f'run-{os.getpid()}'
    where.mkdir()
    try:
        code = check(options, limits, seed, root, where, began)
    finally:
        shutil.rmtree(where, ignore_errors=True)
    sys.exit(code)


def check(options, limits, seed, root, where, began):
    schema, choices = make_shader(root, where / 'look.txt')
    modes = {**({'endless': True} if options.endless else {}), **({'bridges': True} if options.bridges else {}), **({'change': options.change} if options.change else {})}
    basic = {'root': str(root), 'schema': schema, 'limits': limits, 'options': modes}
    told = play({**basic, 'play': 'look', 'scenes': 1600 if options.full else 420}, where, 'look')
    look = Look(where / 'look.txt', where / 'look.maze', choices, schema['places'])
    ids = {name: i for i, name in enumerate(told['names'])}
    kind = 'frameAt: a frame is a function of the time' if told['pure'] else 'drift: two clocks, wound on frame by frame'
    PAIR_NAMES[:] = told['names']
    print(f'{root}\n{kind}; {len(told["names"])} layouts; {"any pair of them can be forced" if told["pair"] else "pairs of them cannot be forced (no pin({ pair }))"}; seed {seed}')

    # ---------- the runs ----------
    WIDE, TALL = [1.6, 1], [1, 2.17]
    jobs = []

    def add(way, start, end, view=WIDE, **more):
        jobs.append({**basic, 'play': way, 'from': start, 'to': end, 'view': view, 'seed': seed, **more})

    def every_way(start, end, ways):
        for way in ways:
            if way == 'page':
                for hand in HANDS:
                    add(way, start, end, view=PAGE, hand=hand)
                continue
            add(way, *((end, start) if way == 'backward' else (start, end)))

    survey, handled = None, None
    if options.pair:
        pair = [ids.get(name.strip()) for name in options.pair.split(',')]
        if len(pair) != 2 or None in pair:
            stop(f'the layouts are {", ".join(ids)}')
        if not told['pair']:
            stop('this source cannot force a pair: it needs pin({ pair: [a, b] }), see checks/qa/source.js')
        for way in options.play or ['forward']:
            for n in [int(n) for n in options.outof.split(',')] if options.outof else (2, 3):
                add(way, *((n + 1.12, n) if way == 'backward' else (n, n + 1.12)), options={**modes, 'pair': pair})
    elif options.at:
        first, _, last = options.at.partition('-')
        start = math.floor(float(first))
        every_way(start, float(last) + 0.2 if last else start + 1.12, options.play or WAYS)
    else:
        count = options.scenes or (250 if options.full else 28)
        picked = choose(told, count, seed)
        ways = options.play or WAYS
        if 'forward' in ways:
            for n in picked:
                add('forward', n, n + 1.12)
        others = [w for w in ways if w not in ('forward', 'page')]
        if 'page' in ways:
            for k, n in enumerate(picked[:12 if options.full else 1]):
                every_way(n + (0.45 if k % 2 == 0 else 0.03), n + 1, ['page'])
        dice = random.Random(seed + 1)
        for i in range(len(others) * (12 if options.full else 1)):
            n = dice.choice(picked)
            every_way(n, n + (2.12 if options.full and others[i % len(others)] == 'scroll' else 1.12), [others[i % len(others)]])
        for n in dice.sample(picked, min(len(picked), 25 if options.full else 1)):
            add('forward', n, n + 1.12, view=TALL)
        if options.full and told['pair'] and not options.play:
            for a in range(len(ids)):
                for b in range(a, len(ids)):
                    for n in (2, 3) if a != b else (2,):
                        add('forward', n, n + 1.12, options={**modes, 'pair': [a, b]})
        survey = {**basic, 'play': 'survey', 'from': 1, 'to': 1200 if options.full else 400}
    pictures = not options.no_pictures

    runs, refused, failed, said = [], [], [], [0, time.time()]

    def work(numbered):
        i, job = numbered
        name = f'{i:05d}'
        told_here = play(job, where, name, may_fail=True)
        if 'failed' in told_here:
            failed.append((job, told_here['failed']))
            return job, None
        if 'unsupported' in told_here:
            return job, None
        look.see(where / name, {'slots': schema['slots'], 'view': job['view'], 'pictures': pictures, 'limits': limits})
        run = Run(job, told_here, where / name)
        run.judge(limits)
        if not run.faults and i > 6:                     # only what may be graphed is worth its memory
            run.about = run.seen = None
        said[0] += 1
        if sys.stderr.isatty() and time.time() - said[1] > 1:
            said[1] = time.time()
            print(f'\r{said[0]} of {len(jobs)} runs', end='', file=sys.stderr)
        return job, run

    with ThreadPoolExecutor(min(10, os.cpu_count() or 4)) as pool:
        surveying = pool.submit(play, survey, where, 'survey') if survey else None
        for job, run in pool.map(work, enumerate(jobs)):
            if run:
                runs.append(run)
            elif not any(job is one for one, _ in failed):
                refused.append(job)
        surveyed = surveying.result() if surveying else None
        if any(job['play'] == 'page' for job in jobs):
            handled = unbroken(root, where, basic, next(job['from'] for job in jobs if job['play'] == 'page'))
    look.close()
    if sys.stderr.isatty():
        print('\r' + ' ' * 40 + '\r', end='', file=sys.stderr)

    # ---------- the same moment, asked for in other ways ----------
    general, notes = [], []
    for job, why in failed:
        pair = job.get('options', {}).get('pair')
        general.append(('broken', f'no frames from ?journey={job["from"]} on, {job["play"]}' + (f', with every scene {" or ".join(told["names"][i] for i in pair)}' if pair else '') + f': {why}'))
    if not options.pair:
        dice = random.Random(seed + 2)
        about = [float(options.at.partition('-')[0])] * 12 if options.at else [dice.randrange(1, 300) for _ in range(200 if options.full else 40)]
        moments = [round(math.floor(n) + dice.random(), 4) for n in about]
        asked = []
        for wander in (False, True):
            name = f'moments{int(wander)}'
            play({**basic, 'play': 'moments', 'moments': moments, 'wander': wander}, where, name)
            asked.append(numbers_in(where / f'{name}.frames', 'f'))
        wide, by_slot = 4 * schema['slots'], sorted((slot, name) for name, slot in schema['places'].items())
        differ = []
        for i, journey in enumerate(moments):
            one, two = (a[i * wide:(i + 1) * wide] for a in asked)
            if one != two:
                k = max((k for k in range(wide) if one[k] != two[k]), key=lambda k: abs(one[k] - two[k]))
                differ.append((journey, by_slot[bisect.bisect_right([s for s, _ in by_slot], k // 4) - 1][1], one[k], two[k]))
        words = '; '.join(f'?journey={j} ({name} is {a:.5g} opened there and {b:.5g} come upon otherwise)' for j, name, a, b in differ[:4])
        if differ and told['pure']:
            general.append(('memory', f'{len(differ)} of {len(moments)} moments do not look the same however they are come to: {words}'))
        elif differ:
            notes.append(f'{len(differ)} of {len(moments)} moments look different when come to another way. This source keeps two clocks, so that is how it is made: see "One clock" in docs/transformations.md')
        else:
            notes.append(f'{len(moments)} moments came out the same to the last bit, opened straight or come to by scrolling, from far away and on other shapes of screen')

    if handled:
        general += handled[0]
        notes.append('the page in rough hands, and how many times its own pace each took it to: ' + ', '.join(f'{hand} {pace:.0f}' for hand, pace, *_ in handled[1]))
        pushes = [x for run in runs for x in run.pushes]
        if pushes:
            notes.append(f'{len(pushes)} times those hands pushed the picture hard, by up to {max(pushes):.2g} half-screens a second squared within 8 frames. Whether any of that came all at once is what `hands` says')
        unlike = sum(run.told.get('unlike', 0) for run in runs)
        if unlike:
            general.append(('memory', f'{unlike} pictures the page drew are not what frameAt gives for its clock'))
    table = []
    if surveyed:
        found, table = alike(surveyed, told['names'], (root / 'src/changes/order.js').exists())
        general += found
        if 'shares' in surveyed:
            notes.append(f'{len(surveyed["changes"])} changes in a row: {surveyed["shares"]}')

    # ---------- the report ----------
    faults = [(run, fault) for run in runs for fault in run.faults]
    layouts_seen = {name for run in runs for name in run.told['layouts'].values()}
    changes_seen = {tuple(run.told['layouts'].get(str(math.floor(min(run.job['from'], run.job['to'])) + k)) for k in (0, 1)) for run in runs}
    total = sum(run.frames for run in runs)
    print(f'played {total:,} frames in {len(runs)} runs: {len(layouts_seen)} of {len(ids)} layouts, {len(changes_seen)} different changes of {len(ids) ** 2} there could be'
          + (f'; {len(refused)} pairs the source would not force' if refused else ''))
    ways = {}
    for run in runs:
        ways[run.job['play']] = ways.get(run.job['play'], 0) + 1
    print('ways of playing: ' + ', '.join(f'{way} {n}' for way, n in ways.items()))
    unknown = {name for run in runs for name in run.told['unknown']}
    if unknown:
        notes.append(f'the renderer hands over inputs the shaders do not declare: {", ".join(sorted(unknown))}')
    for note in notes:
        print(f'note: {note}')
    if options.verbose:
        for name, seen, middle, spreads in table:
            print(f'  {name:11} seen {seen:2}  cameras {middle:.2f} apart  spread: ' + ', '.join(f'{what} {much:.2f}' for what, much in spreads.items()))
        for run in runs:
            for f, words in run.unseen[:12]:
                print(f'  does not show: {words} ({run.title})')
    print()
    order = ['jump', 'moves while paused', 'broken', 'corner', 'pop', 'jolt', 'fast', 'stretched']
    faults.sort(key=lambda x: (order.index(x[1]['what']), -x[1]['size'] if x[1]['what'] != 'pop' else -x[1]['share']))
    shown = {}
    for run, fault in faults:
        shown[fault['what']] = shown.get(fault['what'], 0) + 1
        if shown[fault['what']] > 12 and not options.verbose:
            continue
        print(f'{fault["what"].upper():9} ?journey={fault["journey"]:.5f}  {fault["seconds"]:.3f} s  {fault["change"]}  ({fault["run"]})')
        for words in fault['words']:
            print(f'            {words}')
    for what, n in shown.items():
        if n > 12 and not options.verbose:
            print(f'... and {n - 12} more of `{what}`: -v lists them')
    for what, words in general:
        print(f'{what.upper():9} {words}')
    if options.json:
        options.json.write_text(json.dumps({'faults': [{k: v for k, v in f.items() if k != 'frame'} for _, f in faults], 'general': general, 'notes': notes}, indent=1))

    sys.path.insert(0, str(PARTS))
    import graph
    drawn = sorted((r for r in runs if r.about), key=lambda r: (not r.faults, min((order.index(f['what']) for f in r.faults), default=99)))[:14]
    graph.write(options.graph, drawn, ABOUT, KINDS, limits, general)
    count = len(faults) + len(general)
    kinds = ', '.join(f'{n} {what}' for what, n in [*shown.items(), *{w: sum(1 for x, _ in general if x == w) for w, _ in general}.items()])
    verdict = f'{count} fault{"s" if count > 1 else ""}: {kinds}' if count else 'no faults'
    print(f'\n{verdict}, in {time.time() - began:.0f} s. Graph: {options.graph}')
    return 1 if count else 0


if __name__ == '__main__':
    main()
