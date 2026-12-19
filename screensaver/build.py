#!/usr/bin/env python3
"""Builds Endless Kaleidoscope.saver:  python3 build.py [--install]

Everything about the picture comes from ../src, so the web version stays the one place to change it:
  - the GLSL shaders are translated to Metal,
  - the scene modules are joined into one script, which the screensaver runs without a browser.
Needs only Apple's command line tools (xcode-select --install). --install also copies the result to
~/Library/Screen Savers.
"""
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / 'src'
BUILD = HERE / 'build'
NAME = 'Endless Kaleidoscope'
EXECUTABLE = 'EndlessKaleidoscope'
OLDEST_MACOS = '14.0'
SAVER_SOURCES = ['Director.swift', 'Renderer.swift', 'KaleidoscopeView.swift']


# ---------- shaders ----------

def braces_for_constructors(code, names):
    """GLSL builds a struct with Name(...), Metal with Name{...}."""
    for found in reversed(list(re.finditer(rf'\b(?:{"|".join(names)})\(', code))):
        depth, end = 1, found.end()
        while depth:
            depth += {'(': 1, ')': -1}.get(code[end], 0)
            end += 1
        code = code[:found.end() - 1] + '{' + code[found.end():end - 1] + '}' + code[end:]
    return code


def translate_shaders():
    """The web version's fragment shader, as a Metal struct called Picture."""
    # joined in the order the web version's renderer joins them
    chunks = re.search(r"const CHUNKS = \[(.*?)\]", (SRC / 'renderer.js').read_text()).group(1)
    code = '\n'.join((SRC / 'shaders' / f'{name}.glsl').read_text() for name in re.findall(r"'(\w+)'", chunks))
    code = re.sub(r'//[^\n]*', '', code)

    inputs, constants = [], []

    def uniform(m):
        kind, name, size = m.groups()
        if kind == 'sampler2D':
            inputs.append(f'texture2d<float> {name};')
        elif name == 'uPal':
            inputs.append(f'constant vec3 *{name};')         # read in place: it is long, and only a few entries are used
        else:
            inputs.append(f'{kind} {name}{size or ""};')
        return ''

    code = re.sub(r'^precision .*?;', '', code, flags=re.M)
    code = re.sub(r'^uniform (\w+) (\w+)(\[\d+\])?;', uniform, code, flags=re.M)
    code = re.sub(r'^out vec4 outColor;', '', code, flags=re.M)
    code = re.sub(r'^const (.*?;)', lambda m: constants.append(m.group(1)) or '', code, flags=re.M)

    structs = re.findall(r'^struct (\w+)', code, flags=re.M)
    code = re.sub(r'\b(?:in)?out (\w+) (\w+)(\[\d+\])', r'thread \1 (&\2)\3', code)
    code = re.sub(r'\binout (\w+) (\w+)', r'thread \1 &\2', code)
    code = re.sub(r'\bout (\w+) (\w+)', r'thread \1 &\2', code)
    code = re.sub(r'(?<=[(,])( ?)(\w+) (\w+)(\[\d+\])(?=[,)])', r'\1thread \2 (&\3)\4', code)
    code = re.sub(r'\bvoid main\(\)', 'void run()', code)
    code = braces_for_constructors(code, structs)

    # the inputs use these structs, so they go after the last of them that they need
    place = re.search(r'^mat2 rot\(', code, flags=re.M).start()
    members = '\n'.join(['vec4 gl_FragCoord;', 'vec4 outColor;', *inputs])
    code = f'{code[:place]}{members}\n{code[place:]}'

    code = '\n'.join(f'constant {c}' for c in constants) + '\nstruct Picture {\n' + code + '\n};\n'
    code = re.sub(r'\bvec([234])\b', r'float\1', code)
    code = re.sub(r'\bivec([234])\b', r'int\1', code)
    code = re.sub(r'\bmat([234])\b', r'float\1x\1', code)
    head, tail = ((HERE / f'shader-{part}.metal').read_text() for part in ('head', 'tail'))
    return re.sub(r'\n{3,}', '\n\n', f'{head}\n{code}\n{tail}')


# ---------- scene logic ----------

def bundle(entry):
    """Joins a module and everything it imports into one plain script, each module in a function of its own."""
    order, done = [], {}

    def add(path):
        path = path.resolve()
        if path in done:
            return done[path]
        name = done[path] = f'm_{path.stem}'
        code = path.read_text()

        def bring_in(m):
            return f'const {{{m.group(1).replace(" as ", ": ")}}} = {add(path.parent / m.group(2))};'

        code = re.sub(r"^import \{(.*?)\} from '(.*?)';", bring_in, code, flags=re.M | re.S)
        exports = re.findall(r'^export (?:const|function) (\w+)', code, flags=re.M)
        code = re.sub(r'^export (?=const|function)', '', code, flags=re.M)
        if re.search(r'^(import|export)\b', code, flags=re.M):
            sys.exit(f'{path.name}: an import or export build.py does not understand')
        order.append(f'const {name} = (() => {{\n{code}\nreturn {{ {", ".join(exports)} }};\n}})();')
        return name

    add(entry)
    return "'use strict';\n" + '\n'.join(order)


# ---------- binaries ----------

def run(*command):
    result = subprocess.run([str(c) for c in command], capture_output=True, text=True)
    if result.returncode:
        sys.exit(f'{" ".join(str(c) for c in command[:3])} ... failed:\n{result.stdout}{result.stderr}')
    return result.stdout


def swift(sources, output, *flags, arch='arm64'):
    run('swiftc', '-O', '-swift-version', '5', '-target', f'{arch}-apple-macos{OLDEST_MACOS}', *flags,
        *[HERE / s for s in sources], '-o', output)


def main():
    shutil.rmtree(BUILD, ignore_errors=True)
    saver = BUILD / f'{NAME}.saver'
    resources, binaries = saver / 'Contents/Resources', saver / 'Contents/MacOS'
    resources.mkdir(parents=True)
    binaries.mkdir()

    (resources / 'kaleidoscope.metal').write_text(translate_shaders())
    (resources / 'director.js').write_text(bundle(HERE / 'director.js'))
    shutil.copy(HERE / 'Info.plist', saver / 'Contents/Info.plist')

    # The labyrinth takes the web version a moment to grow, and far longer without a browser's compiler. So grow it here.
    grow = BUILD / 'labyrinth.js'
    grow.write_text(bundle(SRC / 'labyrinth.js') + '\nglobalThis.grown = m_labyrinth.growLabyrinth();')
    swift(['tools/grow.swift'], BUILD / 'grow')
    run(BUILD / 'grow', grow, resources / 'labyrinth.bin')

    swift(['Director.swift', 'Renderer.swift', 'tools/window.swift', 'tools/main.swift'], BUILD / 'check')
    for size, suffix in ((1, ''), (2, '@2x')):               # the picture System Settings shows in its list
        run(BUILD / 'check', 'picture', resources / f'thumbnail{suffix}.png', '2.05', '0', 90 * size, 58 * size)

    slices = {arch: BUILD / f'{EXECUTABLE}-{arch}' for arch in ('arm64', 'x86_64')}
    with ThreadPoolExecutor() as pool:
        list(pool.map(lambda arch: swift(SAVER_SOURCES, slices[arch], '-emit-library', '-Xlinker', '-bundle',
                                         '-module-name', EXECUTABLE, arch=arch), slices))
    run('lipo', '-create', *slices.values(), '-output', binaries / EXECUTABLE)
    run('codesign', '--force', '--sign', '-', saver)

    for scrap in (grow, BUILD / 'grow', *slices.values()):
        scrap.unlink()
    print(f'Built {saver}')

    if '--install' in sys.argv:
        home = Path.home() / 'Library/Screen Savers' / saver.name
        shutil.rmtree(home, ignore_errors=True)
        shutil.copytree(saver, home)
        print(f'Installed {home}')


if __name__ == '__main__':
    main()
