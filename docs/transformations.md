# Transformations: rules and design

Branch `transformations`, from `main`, in its own worktree at `.lab/transformations`. The goal: every layout can turn into every other
by a transformation of the pattern itself, seen through a camera that never jerks and never becomes predictable.

## The owner's rules (break none)

- "Anything that becomes predictable is bad. It's all about symmetry and order, but random and surprising, and done in a high quality
  mesmerizing way." The same layout must not move the same way, for the same time, each time it appears.
- Never a jerk. Graphed over time, every part of the camera (pan, zoom, turn) and every mirror and tile is a smooth line, and so is its
  velocity. Straight pans are fine; a sudden change of direction or speed is not. Pan, zoom and turn may overlap.
- Always moving gently, like a lava lamp. Nothing may freeze to make a transition's maths easier.
- No fast motion: 0.2 half-screens a second at most. No stretching of what is in a tile beyond 3 (a closing tile is a window that narrows).
- No cross-fades, no pattern swapped while the mirrors stand still, no hard-edged takeover, no parts switching on one by one.
- Never hide detail: tiles shrink down to pixel size, with no fades or flat patches.
- No two changes alike in a row, above all not one and then its reverse.
- A scene draws in under 8.3 ms at 3456x2234. Web and Mac screensaver share the shaders and scene logic.

## One clock

`main` keeps two clocks (`journey`, `motionTime`) and winds state on frame by frame, so the picture depends on how a moment was
reached. On the `bridges` branch that made scrolling back over a change jump. Here there is one clock, `seconds`, and **everything
drawn is a pure function of it** (and of the screen's size: `createScreen` in `src/frame.js`, so that reshaping a window changes no plan). Playing adds to it, scrolling adds to or takes from it, smoothly.
Nothing is remembered between frames, except caches that give the same answer whether they are full or empty.

Scenes have lengths of their own, chosen with them (see below), so `src/timeline.js` maps seconds to a journey position
(whole part the scene, fraction how far the next has come) and back. `?journey=` keeps working.

    frameAt(seconds, corner) -> the frame describeFrame returns today, plus:
      seconds, journey, n
      camera: [{ scene, x, y, zoom, turn }]   one for each layer on screen, zoom as a logarithm, turn unwrapped (never taken mod 2 pi)

## The camera (`src/camera.js`)

Each layout lists the kinds of move that suit it with bounds for each (wander, glide, lean, orbit, breathe, dive to an exact point, pull out,
turn, and so on). A scene picks some at random, with random sizes, directions, lengths and starting times, never the same mix as the
scene before it. Moves overlap. Position, velocity and acceleration are continuous by construction, and a new move blends out of the old one.
A camera that goes on through a change keeps its course; one that hands over does so at the same position, velocity and acceleration
as seen on screen.

## The transformations

Working sketches: `../moves/index.html` (Turn, Slide, Unroll, Curl, Cross, Open) and `../collapse/index.html` (ribbons that close).
They are the reference for what the owner liked. Read their shaders. More may be invented. Each says which layouts it joins; layouts
that are not joined directly are joined by a route through others.

### How one is plugged in

`src/changes/index.js` says what a transformation is made of. Four groups, each with a file `src/changes/<group>.js`, a shader
`src/shaders/<group>.glsl` and ten stages of its own: `straight` 10-19, `round` 20-29, `eyes` 30-39, `circles` 40-49.
`?change=<kind>&pair=a,b` shows one: look at the changes out of odd-numbered scenes, `?journey=5.5`.

- **It starts and ends as the real scenes.** At share 0 the picture is scene A at rest to the last pixel, texture, colours, camera and all,
  and at share 1 it is scene B at rest. Sketches do not have to do this; these do. It is the first thing to prove for each.
- **It takes scenes as they come** wherever it can, since a scene is between two changes and both have a say in it. `fits` is for what cannot be
  bridged. A scene's shape is drawn until
  it fits; its colours and texture never have a say.
- **Texture and colour change with the shapes, not over them.** A tile that is born has the new scene's texture, and one that closes takes the
  old one with it. Where a tile lives through it all, find a moment or a place at which the change is part of the movement (as its lines turn, as it
  passes an edge). Never the whole picture mixed at once. Palettes run from one to the other as `s.w` does.
- **Both ways.** Every one is also played backwards, and has to look as good. Vary it: direction, order, which corner, by random numbers of n.
- **Even motion.** Work out how far the picture moves and pace it by that, so that nothing hurries: at most 0.2 half-screens a second in all,
  camera included, over the 76 to 125 seconds a change has (up to 150, or what its kind asks for: `NEEDS` in `src/changes/order.js`). It never stands still either. Soft at both ends.
- **Cameras.** Say what is needed with `wish`: carry the old one on where the shape goes on, hand over in full motion where it does not.

### What has been learnt about how they look

- Windows, tiles or shards that do not lie on a mirror of the pattern look like confetti. So does whatever first shows as a few small lone pieces.
- A change is best when all of it moves as one body and symmetry holds throughout: `tilt`, `weave`, `unroll`, `open`, `bulge`, `holes`.
- `fan` is close to a wipe. `pleat` on a tracery is the weakest there is. Both are for now and then.

### What comes next

`src/changes/order.js` chooses every scene together with the change that leads to it, and `src/series.js` keeps them, chained outwards from scene 0. An
entry follows from the ones before it and its own random numbers alone, so it is the same however it is reached.

- **Nothing lists which layouts join.** That is found by asking each `fits` about two dozen shapes of each layout. A new transformation takes part once
  it is in `ALL`, with the weight `USUAL` until it is named in `ODDS`.
- **`fits` may go by shapes and lengths only** (`shapeOf`, `spanOf`): it is asked before cameras and colours exist. It is asked often, so it has to be quick.
- **A scene is only taken if there is a way on from it** by a kind not used in the last two changes.
- **Rules**: no kind, or one it is like (`LIKE`), twice within three changes; not back to the layout just left. Layouts that nothing joins get the mirrors of
  two different scenes, never their own in and out.
- **`odds(a, b)`, if it has one, makes some pairs rarer**, from 1 down, as where the two are slow to draw together. It goes by shapes alone too.
- **One that fits both ways round is played as it is written**, not backwards.
- **It runs a little at each frame** (`lookAhead`), six scenes ahead, and is worked out at once only where a visitor jumps. `planAhead` does the same for what a
  change has to work out itself (`plan`), for the next change and the one after, as the scene between may hardly rest.

## Checking

`python3 checks/qa.py` runs everything with no browser. See its own help. A change is not done until it passes.

## Working here

- Work only in this worktree. Do not touch the main checkout, other worktrees or `main`. Do not commit, push or switch branch: the
  session that started you reviews and commits. Touch only the files your task names; other agents are working on the rest.
- No node. JavaScript runs with `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -m file.js`. Swift, Metal and
  python3 are there. The dev server shows this worktree at http://localhost:8173/.lab/transformations/ ; if you use the browser pane, open
  your own tab, pass its tabId every time, and close it when done. Never touch the owner's tabs.
- Match the code's style: plain comments that say why, long lines, no dependencies.
- Report what is proven and what is not. A limit loosened to make a check pass is a failure to report, not a fix.
