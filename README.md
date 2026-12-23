# Endless kaleidoscope

An endless, self-running kaleidoscope drawn live as a WebGL 2 fragment shader. It generates a never-repeating
series of scenes, each with its own colours, texture and mirror layout, and turns one into the next by moving
the mirrors and morphing the pattern. Nothing is ever cross-faded.

Scrolling moves through it faster, or backwards. The button pauses it.

## Run it in a browser

There is no build step and nothing to install. The page is plain ES modules, which browsers only load from a
server, so serve the folder:

```bash
python3 serve.py
```

Then open <http://127.0.0.1:8173/>.

To see one layout or texture in many settings, add `?layout=disc`, `?texture=strata` or both: every odd-numbered
scene then has it. `?pair=room,disc` gives odd-numbered scenes the first layout and the others the second.

Every visit opens at a random scene. To look at one moment, add `?journey=4.6` to open at a position and
`?paused` to hold it still. From the console, `kaleidoscope.seek(4.6)` jumps to a position and
`kaleidoscope.scene(5)` shows what a scene is made of. `kaleidoscope.seconds` is the clock itself. The whole part of a position is the scene on screen; the
fraction is how far the next one has come.

## Run it full screen on a phone

Open <https://connor-jensen.github.io/endless-kaleidoscope/> and add it to the home screen: on an iPhone with Share > Add to Home Screen.
Opened from its icon it has no browser bars, and the pause button only shows after a touch. Every push to `main` updates that page
(`.github/workflows/pages.yml`).

## Install it as a Mac screensaver

The same kaleidoscope also comes as a native screensaver, drawn with Metal and with no browser in it. It needs macOS 14 or
later. There are three ways to install it. After any of them, choose Endless Kaleidoscope in System Settings, under
Wallpaper > Screen Saver.

**In Terminal.** The quickest way. It downloads the latest release and puts it in your own Screen Savers folder:

```bash
curl -fL https://github.com/connor-jensen/endless-kaleidoscope/releases/latest/download/Endless-Kaleidoscope.saver.zip -o /tmp/Endless-Kaleidoscope.saver.zip && ditto -xk /tmp/Endless-Kaleidoscope.saver.zip ~/Library/Screen\ Savers
```

**In a browser.** Download `Endless-Kaleidoscope.saver.zip` from the
[latest release](https://github.com/connor-jensen/endless-kaleidoscope/releases/latest), unzip it and double-click the
result. macOS blocks it the first time, because it has not been checked by Apple. To allow it, go to System Settings >
Privacy & Security, scroll down and click Open Anyway.

**From source.** This needs Apple's command line tools (`xcode-select --install`):

```bash
git clone https://github.com/connor-jensen/endless-kaleidoscope.git
python3 endless-kaleidoscope/screensaver/build.py --install
```

To remove it, delete `Endless Kaleidoscope.saver` from `~/Library/Screen Savers`.

## Working on the screensaver

After changing anything in `src/`, run `python3 screensaver/build.py --install` again: the shaders and the scene logic are
translated from there, so there is no second copy to keep up.

- Every push to `main` builds it and publishes it as the latest release (`.github/workflows/release.yml`). The first two parts of
  the version come from `screensaver/Info.plist`.
- It draws at the screen's full resolution, as often as the screen refreshes, or 30 times a second in Low Power Mode or when hot.
  If the GPU cannot keep up, the drawing size steps down. The limits are at the top of `KaleidoscopeView.swift`.
- Every showing opens at a random scene, and each screen gets its own.
- macOS no longer tells a screensaver when it is dismissed, and leaves old copies running. `Showings` in
  `KaleidoscopeView.swift` deals with that.
- `screensaver/build/check` measures speed, saves pictures and runs the built screensaver in a window. Its commands are at
  the top of `screensaver/tools/main.swift`.
- If a texture starts or stops using `uTime`, update `TIMELESS` in `screensaver/director.js`.

## Rating what it shows

`python3 review/serve.py`, then open <http://127.0.0.1:8174/review.html>. That is the same page with a panel that names the
pattern, the texture and the change on screen, and takes ratings and notes. They are kept in `review/ratings.json`, each with
the commit it was given for, because the scenes come out differently once the code changes.

## How the picture is made

Every pixel goes through the same four steps:

```
colour = shade(fields(fold(camera(pixel))))
```

| Step | What it does | Where |
| --- | --- | --- |
| `camera` | Pans, turns and zooms the screen. | `folds.glsl` |
| `fold` | Reflects the point across the scene's mirrors until it lands in the one real cell. Many pixels land on the same point, which is where the symmetry comes from. | `folds.glsl` |
| `fields` | Measures the scene's texture at that point. The result is not a colour but a few plain numbers: a tone, an accent amount, light, glow, and line layers. | `fields.glsl` |
| `shade` | Turns those numbers into colour with the scene's palette. This is the only place colour is made. | `shade.glsl` |

### What keeps it fast

- **Every kind of moment has its own build of the shader**, holding only the layouts and textures it needs: one scene at
  rest, two with only their mirrors moving, or two morphing. `buildFor` in `frame.js` says which one a frame takes. The
  next ones are built in the background ahead of time. One shader for everything would be several times larger: it runs at
  half the speed, and Apple's compiler has been seen to take seconds over it, or crash.
- **Noise reads its random numbers from a table** (`dice` in `common.glsl`), filled in once by the GPU. Most textures are
  made of noise, and working those numbers out for every pixel was most of the cost of a picture.

To keep it that way, add layouts and textures as branches on `family` and `recipe`, so that a build can leave them out.

### How one scene becomes the next

Mostly one pattern turns into the other: tiles tilt into cubes, a floor winds itself into a spiral. Each such transformation joins only
some layouts, and lives in `src/changes/`; `docs/transformations.md` says how they are made and chosen. Between layouts that none of them joins,
the next scene's mirrors arrive over the old one. Then two things happen, and neither is a fade.

**The mirrors move.** The arriving scene's mirrors start somewhere they have no effect (a wedge's corner far off
screen, a room too large to see the walls of) and travel in. While they do, they reflect the whole of the scene
before them, mirrors and all, so the geometry is two folds deep and never tears.

Other changes run the opposite way: the old scene's mirrors travel out and uncover the new scene, whole and still
beneath them. That is chosen with the scene, in `src/changes/order.js`.

**No change is like the one before it.** No kind comes twice within three changes, and none is followed by itself in reverse. The one exception is
a layout that no transformation reaches: mirrors arrive on both sides of it, but those of two different scenes, travelling in two different ways
(`TRAVELS` in `scenes.js`: a burst of mirrors from one side, a point from one side, walls from all round, round mirrors, or rows). A new layout has
to be added to `TRAVELS`. How often each kind and each layout comes, and how long scenes rest, is at the top of `src/changes/order.js`.

**The pattern morphs.** Both scenes' textures are measured, and their *numbers* are mixed before `shade` runs.
Because the mixing comes before the colouring, there is only ever one picture, with one set of edges, and those
edges travel from the old pattern's shapes to the new one's. A cross-fade mixes after colouring instead, which is
why it shows two pictures at once.

**Nothing moves fast, and nothing is stretched.** Every mirror layout reflects without squashing, and starts from a
state in which the picture is left exactly as it was. Each is timed by how fast it looks on screen, not by how fast its
numbers change (`glide` and `shrink` in `math.js`). `checks/motion.js` measures both, for any run of scenes; its first
lines say how to run it. Run it after changing a layout or the pacing.

The rest follows the same rule:

- **Lines** (mirror lines, frost, seams, the rings round bubbles) are never mixed. Each scene draws its own at a width in
  proportion to how much of the pixel is its, so lines leave by thinning and arrive by thickening.
- **Colours** travel round the hue wheel from one palette to the next, so a pixel half-way there is a vivid
  in-between hue and not grey.
- **The fractal scene** has no texture, only light trapped by its folds. Its mirrors cross in the middle of the screen,
  so they cannot travel in from outside. Instead the change into it is a change out of it run backwards: the fractal
  waits underneath, whole and still, while the scene before it draws back to its own mirror lines and those travel
  away. How many folds it has, and so how many dots, is fixed for each appearance (`FRACTAL_LEVELS` in `scenes.js`).
- **Nothing hides fine detail.** At the disc's edge, the spiral's centre, the band's edges and deep inside the bubbles and the
  gasket, tiles shrink to nothing. They are drawn as far as pixels allow: there each pixel looks at up to 36 points instead of
  one (`FINEST` in `main.glsl`, `roomOf` in `common.glsl`). The thin line or dot that is left takes the texture's own average
  colour (`average` in `materials.js` and `looks.js`), so it hardly shows. A new texture or look needs that colour measured.
- **The band** is the disc's kind of tiling unrolled into an endless strip. Its middle line is one of its own mirrors, which
  others cross at even steps, so it can slide for ever. On its way out it glides on to the next place where a tile lines up
  with where it started (`flow` in `camera.js`).
- **The gasket** is a ring of round mirrors that all touch. Its reflections are discs, each lit as a ball, and ever smaller
  ones fill every gap. It and the bubbles are the slowest layouts to draw, so they take fewer looks at a pixel than the disc
  does (`finest` in `main.glsl`).
- **Layouts that look alike** never come next to each other (`KIN` in `scenes.js`), unless one really turns into the other.
- **The spiral has kin.** The twin eyes are a spiral with two centres, and the eye rows one with centres all over the plane. The coil
  winds the band round a point in the same way, into rings, spirals or slices. All of them unroll the plane with a logarithm, fold it
  there and roll it up again, so what starts as one tile round the screen comes back exactly as it was.
- **The coast** is a closed chain of touching round mirrors with no wall round it. Its reflections crowd up to a crinkled line, with one
  picture inside and another outside.
- **The room has kin too.** Inside out turns it round a point. The portholes put a round mirror wherever its walls cross. One mirror
  alone would squeeze the whole endless room into each, which is a blur by the middle, so there are two to each porthole, and it shows
  ring within ring instead.
- **Moons and origami** are a wedge or a room with more mirrors inside it, which act only on the layout's own texture. So only the wedge
  or the room has to arrive.
- **Interlock and Penrose** are the tilings whose tiles are not mirror images. What keeps any layout from tearing is not mirrors but that
  neighbours show the same picture all along the edge they share, and there are other ways to have that. Interlock is a room whose
  walls bend into S-shapes, once they are on screen, by waves that have the room's turns but not its mirrors. Penrose cuts a wedge into the
  two shapes of a tiling that never repeats, and presses both into one triangle, so that like edges always match. Both stretch the
  picture, so the numbers in `INTERLOCKS` are limits, not tastes.
- **The tilings after them** work in the same ways. Twelvefold cuts squares and triangles so that every side is a true mirror. The limit, after
  Escher, halves its tiles for ever towards the walls. The vortex cuts rings of triangles through the middle and slides one half along, which makes a
  spiral whose arms keep one width. The blocks are a flat tiling shaded to look like cubes.
- **No tile has an outline**, in any layout or change, except the panes of the rose window, which have lead between them. Pixels on the
  edge of a tile take several looks instead, so that it is smooth: see `bare` in `fields.glsl`.
- **Maps that only turn and resize** carry one layout into the shape of another. The quilt presses the disc into squares and triangles, the tracery unrolls the
  ball over the whole plane, and the lagoons press discs into the lobes of a Julia set. Finding the way back through that last map step by step was most
  of its cost, so it is a short power series instead (`unlobed` in `folds.glsl`).
- **The flowers**: the sunflower sets seeds the golden angle apart, and each is a kaleidoscope with as many sides as it has neighbours (`seeds.js` finds the one a
  scene starts in). The rosette is the spiral's floor with its tiles bent to overlap like petals. The snowflake folds the plane until its
  whole crinkled edge is one straight line.
- **The rose window is the one exception** to neighbours agreeing along their edges. Its panes do not, but there is lead between them, and every pane ends in the same colour
  under it. `isRose` marks the places that have to know.
- **How fast a layout has to be**: at 3456 x 2234 on an M4 Pro none takes much over 10 ms at its slowest with the heaviest texture, where the coil is, and
  scenes as they come stay under 8. Those that crowd most take fewer looks at a pixel (`finest` in `main.glsl`).
- **The morph spreads as a narrow wave** that enters along the arriving scene's mirror lines and closes in on the
  middle of each cell, so the last of the old pattern is a window in every cell. It waits until the new mirrors
  are on screen, because it has nothing to follow before then.

## Where things are

```
index.html            the page: a canvas, a pause button, empty scroll sections
serve.py              development server
checks/
  motion.js           measures on-screen speed and stretching through every change
screensaver/
  build.py            translates the shaders, joins the scene modules, builds and installs the screensaver
  director.js         packs each moment's frame for the GPU
  Director.swift      runs director.js
  Renderer.swift      Metal: builds each scene's shader ahead of time, draws
  KaleidoscopeView.swift   the screensaver: clock, frame rate, drawing size, stopping
  shader-*.metal      what goes round the translated shaders
  tools/              the check tool
src/
  main.js             the clock, the pause button, the frame loop
  config.js           pacing: scene length, scroll speed, when and how widely the morph runs
  scenes.js           builds any scene from its number: layout, texture, colours, rates of motion
  materials.js        the textures' styles: how each one's numbers become colour
  looks.js            the ways each texture can come out: the ranges its four knobs are turned within
  palette.js          OKLCH palettes, and the colours between two of them
  ball.js             the ball of mirrors: its triangles
  band.js             the band: its tiles
  seeds.js            the sunflower: where its seeds are, and the piece of it a scene starts in
  series.js           the chain of scenes and changes, each chosen from the ones before it, a little ahead of time
  changes/            the transformations, in four groups. index.js lists them, order.js chooses what comes next
  timeline.js         when each scene rests and changes, and the clock the textures drift by
  clock.js            how the time runs on, eased when it is paused or scrolled
  ahead.js            gets the shaders of the coming scenes ready while one rests, with the clock eased while the graphics are held up
  camera.js           how the camera moves over each layout, and how a change can say where it has to be
  spots.js            the exact places a camera can dive into, layout by layout
  paths.js            smooth lines through random points, and smooth walks
  disc.js             moving about in the disc without end
  frame.js            turns a moment into the shader's inputs. The same moment always gives the same picture
  renderer.js         WebGL: builds each moment's shader ahead of time, draws
  labyrinth.js        grows the labyrinth texture's channels, once, when the page opens
  scroll.js           endless scrolling
  icons/, manifest.json   what it looks like on a home screen
  pace.js             decides how large to draw and how often: full size first, then 60 to 30 frames a second, then fewer pixels
  shaders/
    common.glsl       inputs, noise, helpers
    folds.glsl        the thirty-one layouts
    fields.glsl       the textures, as numbers
    shade.glsl        mixing two scenes' numbers, and the one colouring step
    main.glsl         puts a pixel through the steps above
```

## Changing it

- **Pacing** is in `src/config.js`. `MORPH_BAND` is the one to try first: small values give a narrow front
  with most of the picture clearly one pattern or the other, large ones leave most of it mid-morph.
- **The camera** is in `src/camera.js`: `MOVES` says which moves each layout gets and how far each may go, `FASTEST` how fast all of it
  together may look. The top of the file tells how a new kind of change can take the camera over, hand it on, or have it at a spot in time.
- **A texture's look** is split in two. Its shapes are its recipe in `src/shaders/fields.glsl`; its colouring is
  its style in `src/materials.js`.
- **A texture's looks** are in `src/looks.js`: for each one, a few hand-picked settings of the four knobs its recipe takes. A
  scene picks one and varies it a little. This is the cheapest way to more variety, as it needs no new shader code. The
  textures without an entry there get their knobs from `knobsOf` in `scenes.js`.
- **The layouts' variants** are in `scenes.js`: how many mirrors, which tilings (`DISCS`, `BANDS`, `BALLS`), which
  arrangements of `BUBBLES`, the lists from `TWINS` to `SWELLS`, and how narrow a room is.
- **A new texture** needs a recipe function in `fields.glsl` that fills in a `Fields`, a branch for it in
  `fields()`, a style in `materials.js`, its settings in `knobsOf` and a place in the tables in `scenes.js` that say which textures suit
  which brightness and layout. Keep its `tone` free of jumps (let neighbouring regions meet at a shared value,
  as crystals and strata do) so it morphs by moving edges.

- **A new layout** needs a fold in `folds.glsl` (behind `HAS_FAMILY`, as the others are), a name in `FAMILY` and a place in `TRAVELS` (`scenes.js`), its fixed
  dimensions in `shapeOf()`, and its moving ones in `layer()` (`frame.js`). At arrival 0 its `back` must equal its input
  exactly. A layout that cannot carry some textures lists them in `UNSUITED`.

## Requirements

A browser with WebGL 2. Without it, the page says so over a plain gradient. If a device refuses the shader of one scene, the
page skips to the next that works, and it starts again by itself if the browser drops the graphics.

## License

[MIT](LICENSE)
