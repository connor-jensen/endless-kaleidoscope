precision highp float;

// The picture is always  shade(fields(fold(camera(screen)))).
//
//   fold    reflects a point across a scene's mirrors until it lands in the one real cell (folds.glsl)
//   fields  turns that point into a few plain numbers: tone, accent, light, glow (fields.glsl)
//   shade   turns those numbers into colour, once, with the scene's palette (shade.glsl)
//
// During a change two scenes are in play. The arriving scene's mirrors reflect the whole of the scene before it,
// mirrors and all, so the geometry is two folds deep and never tears. The two scenes' *fields* are then mixed and
// coloured once. Because the mixing happens before the colouring, there is only ever one picture: its edges move
// from the old pattern's shapes to the new one's. Nothing is cross-faded.

#define PI 3.14159265359

struct Layer {
  float family;   // 0 wedge, 1 room, 2 hyperbolic disc, 3 log spiral, 4 fold-and-invert fractal, 5 ball of mirrors, 6 bubbles, 7 gasket, 8 band,
                  // 9 twin eyes, 10 coil, 11 coast, 12 moons, 13 eye rows, 14 inside out, 15 origami, 16 portholes,
                  // 17 interlock, 18 penrose, 19 twelvefold, 20 limit, 21 vortex, 22 quilt, 23 tracery, 24 lagoons,
                  // 25 sunflower, 26 rosette, 27 snowflake, 28 blocks, 29 rose window, 30 swell
  float recipe;   // 0 ribbons, 1 crystals, 2 strata, 3 foliage, 4 polyps, 5 void, 6 silk, 7 labyrinth, 8 feathers, 9 filigree,
                  // 10 chladni, 11 quasicrystal, 12 marble, 13 agate, 14 spots, 15 girih, 16 knots, 17 frost, 18 blooms, 19 caustics,
                  // 20 veins, 21 whirlpools, 22 shells, 23 beads
  vec4 p0;        // mirror settings, already advanced for how far the scene has arrived
  vec4 p1;
  vec4 cam;       // camera: pan x, pan y, rotation, zoom
  vec4 mat;       // material inside the mirrors: pan x, pan y, rotation, scale
  vec4 anim;
  vec4 knobs;     // per-scene variation of the recipe
  vec4 lines;     // mirror lines: bright strength, dark strength, width, rim light
};

struct Style {    // how fields become colour; see materials.js
  vec3 stops;
  vec3 soft;
  vec4 accent;
  float pivot;
  float spread;
  vec4 average;   // how much of each palette colour the texture comes to when it is too small to make out: base, deep, mid, bright
  float averageAccent;
};

bool isDisc(Layer L){ return abs(L.family-2.0)<0.5; }
bool isSpiral(Layer L){ return abs(L.family-3.0)<0.5; }
bool isFractal(Layer L){ return abs(L.family-4.0)<0.5; }
bool isBubbles(Layer L){ return abs(L.family-6.0)<0.5; }
bool isGasket(Layer L){ return abs(L.family-7.0)<0.5; }
bool isBand(Layer L){ return abs(L.family-8.0)<0.5; }
bool isCoil(Layer L){ return abs(L.family-10.0)<0.5; }
bool isPortholes(Layer L){ return abs(L.family-16.0)<0.5; }
bool hasEyes(Layer L){ return isSpiral(L) || abs(L.family-9.0)<0.5 || abs(L.family-13.0)<0.5; }       // the spiral and its kin, whose tiles are squares in a logarithm
bool isLimit(Layer L){ return abs(L.family-20.0)<0.5; }
bool isQuilt(Layer L){ return abs(L.family-22.0)<0.5; }
bool isLagoons(Layer L){ return abs(L.family-24.0)<0.5; }
bool isFlower(Layer L){ return abs(L.family-25.5)<1.0; }            // sunflower and rosette
bool isRose(Layer L){ return abs(L.family-29.0)<0.5; }
// Layouts that set their tiles apart, see fields(): the tilings from interlock to vortex, those from the sunflower to the rose window, and some swelling cloths.
bool isParquet(Layer L){ return abs(L.family-19.0)<2.5 || abs(L.family-27.0)<2.5 || L.family>29.5 && L.p1.z>0.5; }
// Those whose tiles meet with nothing drawn between them: all but the rose window, which has lead between its panes.
bool isBare(Layer L){ return isParquet(L) && !isRose(L); }
bool hairlines(Layer L){ return abs(L.recipe-7.0)<0.5 || abs(L.recipe-10.0)<0.5 || abs(L.recipe-12.5)<1.0; }
// Layouts whose tiles shrink to nothing somewhere, which need several looks at a pixel there. Nothing hides that place: the
// pattern is drawn down to the size of a pixel, and only what is left beyond that settles to its average colour.
bool dwindles(Layer L){
  return isDisc(L) || isBubbles(L) || isGasket(L) || isBand(L) || hasEyes(L) || isCoil(L) || isPortholes(L) || abs(L.family-11.0)<0.5 || abs(L.family-14.0)<0.5
    || isLimit(L) || isQuilt(L) || isLagoons(L) || isFlower(L);
}
// The size of what there is to see in such a layout: its real cell, about as far from the mirrors as it allows, which it keeps in
// p1.w, or its texture's detail where that is finer. (The gasket, the lagoons and the bubbles are slow to draw, so there detail has to be finer
// to count. Round an eye, labyrinths, sand, marble and agate start sooner: their thin lines dull early, which would leave a halo.)
float roomOf(Layer L){
  float detail=isGasket(L) ? 1.3 : isLagoons(L) ? 1.0 : isBubbles(L) ? 0.8 : hasEyes(L) && hairlines(L) ? 0.25 : 0.5;
  if(isLimit(L)) return 0.3;                     // its smallest tiles are plain ones, so only their own size counts
  return min(hasEyes(L) || isFlower(L) ? 0.5 : L.p1.w, detail/L.mat.w);
}
bool isVoid(Layer L){ return abs(L.recipe-5.0)<0.5; }

uniform vec2 uRes;
uniform float uTime;
uniform float uArrival;          // how far the arriving scene has arrived; 0 while the picture rests
uniform float uMorph;            // how far the morph from one material to the next has run
uniform float uBand;             // half the width of the morph's wave
uniform float uCalm;
uniform Layer uLayer[2];         // 0 is the scene on screen, 1 the scene arriving
uniform Style uStyle[2];
uniform vec4 uMove[8];            // what a transformation needs to know: `move` in changes/index.js
uniform vec3 uPal[20];           // four palettes of five colours, from the scene on screen to the scene arriving

uniform sampler2D uMaze;          // the labyrinth's channels, grown in labyrinth.js
uniform sampler2D uDice;          // random numbers, rolled once by dice() below

out vec4 outColor;

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b){ return vec2(a.x*b.x+a.y*b.y, a.y*b.x-a.x*b.y)/dot(b,b); }

float hash21(vec2 p){ p=fract(p*vec2(233.34,851.73)); p+=dot(p,p+23.45); return fract(p.x*p.y); }
vec2 hash22(vec2 p){ float n=hash21(p); return vec2(n, hash21(p+n+17.13)); }

// Noise needs random numbers at whole-numbered points, and so many of them that working them out was most of the cost of a
// picture. So they are rolled once, into a table that repeats every DICE points: far more than are ever on screen at once.
// Its first half holds, for each point, the numbers there and at its three neighbours up and to the right, so that noise
// finds all it needs in one place. Its second half holds what voronoi needs to know about a cell.
const int DICE=1024;
const ivec2 FROM=ivec2(-192,-704);                 // the corner of the square it covers: textures start off to the right of 0, and fbm
                                                   // turns each finer layer further down from there
vec2 rolled(ivec2 i){ return vec2(((i-FROM)&(DICE-1))+FROM); }         // the point whose numbers stand for those at i
vec4 dice(ivec2 at){                               // what belongs in the table at this place
  if(at.y<DICE) return vec4(hash21(rolled(at)), hash21(rolled(at+ivec2(1,0))), hash21(rolled(at+ivec2(0,1))), hash21(rolled(at+ivec2(1,1))));
  vec2 i=rolled(at);
  return vec4(hash22(i), hash21(i+3.7), 1.0);
}
vec4 corners(vec2 i){ return texelFetch(uDice, ivec2(i)&(DICE-1), 0); }                // at i, and one right, one up, and both
vec4 cell(vec2 i){ return texelFetch(uDice, (ivec2(i)&(DICE-1))+ivec2(0,DICE), 0); }   // xy: its point, z: its id

float noise(vec2 p){
  vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f);
  vec4 n=corners(i);
  return mix(mix(n.x,n.y,u.x), mix(n.z,n.w,u.x), u.y);
}

float fbm(vec2 p){
  float a=0.5, s=0.0;
  for(int i=0;i<4;i++){ s+=a*noise(p); p=rot(0.5)*p*2.03+vec2(11.7,3.1); a*=0.5; }
  return s/0.9375;
}

// x: distance to the nearest point, y: distance to the cell border, z: random id of the cell
vec3 voronoi(vec2 p){
  vec2 i=floor(p), f=fract(p);
  float d1=8.0, d2=8.0, id=0.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g);
    vec2 r=g+c.xy-f;
    float d=dot(r,r);
    if(d<d1){ d2=d1; d1=d; id=c.z; } else if(d<d2){ d2=d; }
  }}
  return vec3(sqrt(d1), sqrt(d2)-sqrt(d1), id);
}

// noise() and fbm(), with their slopes: x is the value, yz how fast it climbs along each axis.
vec3 noiseSlope(vec2 p){
  vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f), du=6.0*f*(1.0-f);
  vec4 n=corners(i);
  return vec3(mix(mix(n.x,n.y,u.x),mix(n.z,n.w,u.x),u.y), du.x*mix(n.y-n.x,n.w-n.z,u.y), du.y*mix(n.z-n.x,n.w-n.y,u.x));
}
vec3 fbmSlope(vec2 p){
  float a=0.5;
  vec3 s=vec3(0.0);
  mat2 m=mat2(1.0);                                // how p has been turned and scaled so far, to carry slopes back
  for(int i=0;i<4;i++){
    vec3 n=noiseSlope(p);
    s+=a*vec3(n.x, n.yz*m);
    p=rot(0.5)*p*2.03+vec2(11.7,3.1); m=rot(0.5)*m*2.03; a*=0.5;
  }
  return s/0.9375;
}

// A line of the given width along d = 0. As its scene's presence drops from 1 to 0 the line thins. It is never
// drawn narrower than px, the width that keeps it smooth: below that it loses coverage instead, which is what a
// line thinner than a pixel looks like. So lines leave and arrive by changing width, not by fading.
float line(float d, float width, float px, float presence){
  float rest=max(width,px);
  float now=rest*presence;
  return (1.0-smoothstep(0.0, max(max(now,px),1e-6), d))*min(1.0, now/max(px,1e-6));
}
