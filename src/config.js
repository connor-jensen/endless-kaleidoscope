// How the piece behaves. Everything a visitor could feel as pacing lives here.

/** Left alone, one scene takes this many seconds to become the next. */
export const SCENE_SECONDS = 75;

/** Scrolling this many screens also moves one scene on (or back). */
export const SCREENS_PER_SCENE = 3;

/** Scrolling one screen also winds the drifting motion on by this many seconds. */
export const MOTION_PER_SCREEN = 5;

/** Share of each scene that rests before the next one starts to arrive. */
export const HOLD = 0.1;

/** Keep re-centring the empty page so the scroll never runs out. Turn off once the page has real content. */
export const ENDLESS_SCROLL = true;

/** The widest the camera ever zooms out, with a little to spare. Mirrors have to start this much further out than the screen's corner. */
export const WIDEST = 1.28;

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
