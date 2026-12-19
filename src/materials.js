// The textures and how each is coloured.
//
// A texture is two things. In the shader (shaders/fields.glsl) it is a recipe that turns a point inside the mirrors
// into a handful of plain numbers, its fields: a tone, an accent amount, light, glow. Here it is a style: the
// thresholds the one shared colouring step (shaders/shade.glsl) uses to turn those numbers into colour.
//
// Because every texture goes through the same colouring step, two of them can be mixed *before* it: mix the fields,
// mix the styles, colour once. That is what a morph is here. There is never a second picture to fade to.

export const RECIPE = {
  RIBBONS: 0, CRYSTALS: 1, STRATA: 2, FOLIAGE: 3, POLYPS: 4, VOID: 5, SILK: 6, LABYRINTH: 7, FEATHERS: 8, FILIGREE: 9,
  CHLADNI: 10, QUASICRYSTAL: 11, MARBLE: 12, AGATE: 13, SPOTS: 14, GIRIH: 15, KNOTS: 16, FROST: 17, BLOOMS: 18,
  CAUSTICS: 19, VEINS: 20, WHIRLPOOLS: 21, SHELLS: 22, BEADS: 23,
};

/**
 * stops, soft: tone runs along a ramp, dark base > deep > mid > bright. Each stop is the tone at which the ramp
 *              crosses to the next colour, and soft is how gradual that crossing is.
 * accent:      [from, to, strength, gate]. The accent colour takes over as the accent field rises from `from` to `to`.
 *              gate 0 paints it over everything; gate 1 only tints what the tone has already lit.
 * pivot:       the texture's typical tone. Contrast is restored around it while two textures are mixed.
 * spread:      1 for a texture, 0 for the void, which has no contrast to restore.
 * average:     the colour the texture comes to when it is too small to make out: how much there is of each palette colour,
 *              dark base, deep, mid, bright, accent. Measured from the texture itself, as shares of light (colours squared), a little
 *              darkened for the shading of the disc's tiles. The disc's edge settles to it.
 */
/** Colouring for textures whose recipes were written to it, with each colour having about a quarter of the ramp. */
const EVEN = { stops: [0.20, 0.48, 0.80], soft: [0.11, 0.11, 0.12], accent: [0.05, 0.95, 1.00, 0], pivot: 0.50, spread: 1 };

const STYLES = {
  [RECIPE.RIBBONS]:  { stops: [0.15, 0.50, 1.40],  soft: [0.15, 0.30, 0.50],   accent: [0.38, 0.60, 1.00, 1], pivot: 0.40, spread: 1, average: [0.25, 0.27, 0.24, 0.05, 0.1] },
  [RECIPE.CRYSTALS]: { stops: [-0.10, 0.375, 0.75], soft: [0.10, 0.225, 0.20],  accent: [0.78, 1.00, 0.45, 0], pivot: 0.60, spread: 1, average: [0, 0.1, 0.51, 0.15, 0.05] },
  [RECIPE.STRATA]:   { stops: [0.165, 0.50, 0.83], soft: [0.10, 0.10, 0.10],   accent: [0.00, 1.00, 1.00, 0], pivot: 0.50, spread: 1, average: [0.35, 0.21, 0.1, 0.06, 0.13] },
  [RECIPE.FOLIAGE]:  { stops: [0.35, 0.565, 0.77], soft: [0.15, 0.115, 0.11],  accent: [0.70, 0.82, 0.85, 0], pivot: 0.50, spread: 1, average: [0.23, 0.45, 0.21, 0.01, 0.02] },
  [RECIPE.POLYPS]:   { stops: [0.20, 0.45, 0.85],  soft: [0.20, 0.10, 0.10],   accent: [0.00, 1.00, 1.00, 0], pivot: 0.45, spread: 1, average: [0.05, 0.15, 0.14, 0.07, 0.14] },
  [RECIPE.SILK]:     { stops: [0.15, 0.44, 0.95],  soft: [0.17, 0.26, 0.30],   accent: [0.00, 1.00, 0.78, 0], pivot: 0.45, spread: 1, average: [0.01, 0.12, 0.4, 0.15, 0.06] },
  [RECIPE.LABYRINTH]: { stops: [0.209, 0.495, 0.871], soft: [0.065, 0.065, 0.065], accent: [0.48, 0.52, 1.00, 1], pivot: 0.50, spread: 1, average: [0.14, 0.15, 0.15, 0.14, 0.15] },
  [RECIPE.FEATHERS]: { stops: [0.22, 0.48, 0.85],  soft: [0.16, 0.14, 0.12],   accent: [0.15, 0.85, 1.00, 0], pivot: 0.45, spread: 1, average: [0.06, 0.11, 0.27, 0.01, 0.05] },
  [RECIPE.FILIGREE]: { stops: [0.30, 0.70, 1.00],  soft: [0.25, 0.20, 0.15],   accent: [0.15, 0.85, 1.00, 0], pivot: 0.25, spread: 1, average: [0.65, 0.15, 0, 0.1, 0] },
  [RECIPE.CHLADNI]:  { stops: [0.22, 0.48, 0.80], soft: [0.14, 0.12, 0.10],   accent: [0.25, 0.75, 1.00, 0], pivot: 0.45, spread: 1, average: [0.81, 0, 0.23, 0.17, 0.15] },
  [RECIPE.QUASICRYSTAL]: { stops: [0.20, 0.465, 0.74], soft: [0.06, 0.06, 0.06], accent: [0.10, 0.90, 1.00, 0], pivot: 0.50, spread: 1, average: [0.29, 0.18, 0.16, 0.08, 0.03] },
  [RECIPE.MARBLE]:   { stops: [0.165, 0.50, 0.83], soft: [0.12, 0.12, 0.12],   accent: [0.30, 0.70, 1.00, 0], pivot: 0.50, spread: 1, average: [0.23, 0.20, 0.15, 0.15, 0.09] },
  [RECIPE.AGATE]: { stops: [0.25, 0.50, 0.80], soft: [0.13, 0.14, 0.16], accent: [0.10, 0.90, 1.00, 0], pivot: 0.50, spread: 1, average: [0.00, 0.08, 0.22, 0.09, 0.17] },
  [RECIPE.SPOTS]: { stops: [0.20, 0.45, 0.80], soft: [0.10, 0.08, 0.14], accent: [0.30, 0.70, 1.00, 0], pivot: 0.50, spread: 1, average: [0.27, 0.01, 0.27, 0.17, 0.02] },
  [RECIPE.GIRIH]: { ...EVEN, average: [0.2, 0.03, 0.1, 0.17, 0.06] },
  [RECIPE.KNOTS]: { ...EVEN, average: [0.14, 0.21, 0.18, 0.05, 0.09] },
  [RECIPE.FROST]: { ...EVEN, average: [0.07, 0.3, 0.3, 0.14, 0.06] },
  [RECIPE.BLOOMS]: { ...EVEN, average: [0.11, 0.1, 0.09, 0, 0.17] },
  [RECIPE.CAUSTICS]: { ...EVEN, average: [0, 0.18, 0.19, 0.07, 0.25] },
  [RECIPE.VEINS]: { ...EVEN, average: [0, 0.17, 0.34, 0.15, 0.02] },
  [RECIPE.WHIRLPOOLS]: { ...EVEN, average: [0.04, 0.17, 0.16, 0.17, 0.2] },
  [RECIPE.SHELLS]: { ...EVEN, average: [0.06, 0.14, 0.17, 0.02, 0.02] },
  [RECIPE.BEADS]: { ...EVEN, average: [0.12, 0.19, 0.15, 0.13, 0.14] },
};

/** What lit spots on a dark skin come to, when too small to make out. The style above has it for dark ones on a lit skin. */
const LIT_SPOTS = { ...STYLES[RECIPE.SPOTS], average: [0.64, 0.07, 0.23, 0.01, 0.20] };

/**
 * The style a scene is coloured with. The fractal scene has no texture of its own (it paints with trapped light
 * over a dark void), so it borrows its neighbour's style: a texture then grows out of the dark, or sinks into it,
 * without its thresholds moving.
 */
export function styleFor(scene, neighbour) {
  if (scene.recipe === RECIPE.SPOTS && scene.knobs[3] > 1.5) return LIT_SPOTS;
  if (scene.average) return { ...STYLES[scene.recipe], average: scene.average };
  if (scene.recipe !== RECIPE.VOID) return STYLES[scene.recipe];
  return { ...STYLES[neighbour.recipe], spread: 0 };
}
