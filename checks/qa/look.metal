
// ---------- added by checks/qa.py ----------
// The kaleidoscope's own shader (above, translated by screensaver/build.py) run over many frames at once. QA_INPUTS is written by qa.py: it
// copies a frame's slots into the shader's inputs, in the order play.js packed them.
struct Look { uint width, height, slots, first; float spanX, spanY, step, screen; };

// Where the picture at a grid of points on screen comes from. Three rows of the grid for each frame: the points, and those a little to the right and a
// little up, from which it is known how the picture is turned and sized there. For each point, both scenes: xy where in the scene's own
// texture, z how much of the scene shows. The scene's shift of its texture is left out: it is a large number, and a GPU's are coarse.
kernel void places(constant float4 *all [[buffer(0)]], device float4 *out [[buffer(1)]], constant Look &k [[buffer(2)]],
                   texture2d<float> maze [[texture(0)]], texture2d<float> dice [[texture(1)]], uint3 id [[thread_position_in_grid]]){
  constant float4 *u=all+(k.first+id.z)*k.slots;
  Picture P;
  QA_INPUTS
  uint2 cell=uint2(id.x%k.width, id.x/k.width);
  // Each point stands somewhere else in its cell, the same in every frame. In straight rows a level edge would pass a whole row of them in one frame, which looks like a jump.
  float2 within=0.1+0.8*fract(float2(0.5+0.618034*float(cell.y)+0.3247*float(cell.x), 0.5+0.618034*float(cell.x)+0.3247*float(cell.y)));
  float2 p=((float2(cell)+within)/float2(k.width,k.height)*2.0-1.0)*float2(k.spanX,k.spanY)+(id.y==1 ? float2(k.step,0.0) : id.y==2 ? float2(0.0,k.step) : float2(0.0));
  P.gl_FragCoord=float4(1.0); P.uRes=float2(1e4);
  P.qaSeen[0]=float4(0.0); P.qaSeen[1]=float4(0.0);
  float crowding, settled;
  P.picture(p,1e-4,false,crowding,settled);
  uint at=2*(id.x+k.width*k.height*(id.y+3*id.z));
  out[at]=P.qaSeen[0]; out[at+1]=P.qaSeen[1];
}

// The picture itself, before it is rounded to a screen's 256 steps, and without its film grain. Not a small picture, which would be another one (how
// finely tiles are drawn goes by the size of a pixel), but pixels picked evenly from one as large as the screen: k.screen of them along its shorter side.
kernel void pictures(constant float4 *all [[buffer(0)]], device packed_float3 *out [[buffer(1)]], constant Look &k [[buffer(2)]],
                     texture2d<float> maze [[texture(0)]], texture2d<float> dice [[texture(1)]], uint3 id [[thread_position_in_grid]]){
  constant float4 *u=all+(k.first+id.z)*k.slots;
  Picture P;
  QA_INPUTS
  P.uRes=round(k.screen*float2(k.spanX,k.spanY)/min(k.spanX,k.spanY));
  P.gl_FragCoord=float4(floor((float2(id.xy)+0.5)/float2(k.width,k.height)*P.uRes)+0.5,0.0,1.0);
  P.run();
  out[id.x+k.width*(id.y+k.height*id.z)]=P.outColor.xyz;
}

vertex float4 qaCover(uint i [[vertex_id]]){ return float4(i==1 ? 3.0 : -1.0, i==2 ? 3.0 : -1.0, 0.0, 1.0); }
fragment float4 qaDice(float4 at [[position]]){ Picture P; return P.dice(int2(at.xy)); }
