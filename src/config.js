// How the piece behaves. Everything a visitor could feel as pacing lives here.

/** Left alone, one scene takes about this many seconds to become the next. Each has a length of its own, though: see timeline.js. */
export const SCENE_SECONDS = 105;

/** How far the start of a scene may move from its even place, as a share of the above. Scenes are then between 1 - UNEVEN and 1 + UNEVEN times as long. */
export const UNEVEN = 0.28;

/** How long a change takes, from and to. No shorter, or mirrors would have to hurry. Whatever is left of a scene is rest, and at least LEAST_REST. */
export const CHANGE_SECONDS = [73, 125];
export const LEAST_REST = 4;

/** Scrolling this many screens also moves one scene on (or back). */
export const SCREENS_PER_SCENE = 3;

/** The share of a journey position's fraction that stands for a scene at rest, however long that is. */
export const HOLD = 0.1;

/** Keep re-centring the empty page so the scroll never runs out. Turn off once the page has real content. */
export const ENDLESS_SCROLL = true;

/**
 * The widest view a camera may have at the moment its scene's mirrors start to come in, or have just gone: zoomed out, or moved over. Mirrors
 * have to start this much further out than the screen's corner. See HOME in camera.js.
 */
export const WIDEST = 1.2;

/**
 * Share of a scene's arrival that passes, mirrors only, before its material starts to morph in.
 * Late enough that the new mirrors are on screen first: the morph follows them, so it needs them there.
 */
export const MORPH_START = 0.45;

/**
 * How much of the morph is on screen at once, 0 to about 0.5. The morph spreads through the reflections as a wave;
 * this is half the wave's width. Small values give a narrow front, with most of the picture clearly one pattern or
 * the other; large ones leave most of it mid-morph, which reads as two patterns laid over each other.
 */
export const MORPH_BAND = 0.13;
