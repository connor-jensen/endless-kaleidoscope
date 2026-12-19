// The parts of GLSL that Metal spells differently, and the inputs. build.py joins this, the web version's shaders
// (translated) and shader-tail.metal into one file. The shaders go inside a struct, which gives their functions the
// same easy access to the inputs that GLSL's globals do.

#include <metal_stdlib>
using namespace metal;

// Which layouts and textures a build of the shader is for: A is the scene underneath, B the one over it. Fixing them
// when the shader is built lets the compiler drop every other layout and texture. -1 leaves a choice open.
constant int FAMILY_A [[function_constant(0)]];
constant int RECIPE_A [[function_constant(1)]];
constant int FAMILY_B [[function_constant(2)]];
constant int RECIPE_B [[function_constant(3)]];
constant bool RESTING [[function_constant(4)]];      // only scene A is on screen

constexpr sampler mazeSampler(filter::linear, mip_filter::linear, address::repeat);

#define textureLod(t, uv, lod) t.sample(mazeSampler, uv, level(lod))

static float mod(float x, float y){ return x-y*floor(x/y); }
static float2 mod(float2 x, float y){ return x-y*floor(x/y); }
static float atan(float y, float x){ return atan2(y, x); }
static float2x2 outerProduct(float2 a, float2 b){ return float2x2(a*b.x, a*b.y); }
