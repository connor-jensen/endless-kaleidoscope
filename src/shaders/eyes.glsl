// ================= TRANSFORMATIONS: Spirals and eyes =================
// Stages 30 to 39. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.
// What each does is at the top of its part of ../changes/eyes.js.

// Where p lies on the floor that both scenes are drawn on, against the point `at` where the floor is held. size: how large a small step on screen is there.
// far: the eye is so far off that the first few terms of the logarithm are nearer the truth than what a GPU makes of it.
vec2 eyeFloor(vec2 p, vec2 ref, vec2 eye, vec2 tight, vec2 at, vec2 inverse, bool far, out float size){
  if(far){
    vec2 z=p-at, k=cmul(z,inverse), sum=vec2(0.125,0.0);
    for(int i=7;i>0;i--) sum=vec2(1.0/float(i),0.0)-cmul(k,sum);
    size=length(tight)/length(vec2(1.0,0.0)+k);
    return cmul(tight,cmul(z,sum));
  }
  vec2 off=p-eye;
  size=length(tight)/max(length(off),1e-4);
  return cmul(tight,unrolled(cdiv(off,ref)));
}

// How much of a pixel lies in b's ribbons, which are `open` wide round every whole number. x: across the ribbons, wide: the pixel's width there.
float within(float d, float half_, float wide){ return clamp(d+0.5*wide,-half_,half_)-clamp(d-0.5*wide,-half_,half_); }
float inRibbons(float x, float open, float wide){
  float d=x-floor(x+0.5), w=clamp(wide,1e-6,1.0);
  float share=(within(d,0.5*open,w)+within(d-1.0,0.5*open,w)+within(d+1.0,0.5*open,w))/w;
  return clamp(1.01*share-0.005,0.0,1.0);          // so that what a GPU makes of a whole pixel is a whole one
}

// A pixel on the edge between two tiles: so much of each.
Fields besides(Fields a, Fields b, float w){
  return Fields(mix(a.tone,b.tone,w), mix(a.accent,b.accent,w), mix(a.light,b.light,w), mix(a.glow,b.glow,w), mix(a.wash,b.wash,w),
                mix(a.blend,b.blend,w), mix(a.bright,b.bright,w), mix(a.dark,b.dark,w), mix(a.rim,b.rim,w));
}

// 30. Curl: a room to a layout with an eye.
bool curled(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float open=uMove[2].w, size, wide=uMove[3].z;
  vec2 u=eyeFloor(p,uMove[0].xy,uMove[0].zw,uMove[1].xy,uMove[1].zw,uMove[5].xy,uMove[4].z>0.5,size), at;
  float x=uMove[2].x+u.x, share=inRibbons(x,open,px*size);

  Fold fa=plainFold(), fb=plainFold();
  if(share<1.0){
    float middle=floor(x)+0.5, fit=uMove[4].w;     // what is in a ribbon grows or shrinks round the line down its middle
    vec2 y=vec2((middle+(x-middle)*fit)*wide+uMove[3].w,(uMove[2].y+u.y*fit)*wide);
    fa=foldRoom(A,cmul(y,uMove[3].xy));
    fa.size=size*wide*fit;
    s.crowding=2.0*px*size*smoothstep(0.0,0.1,1.0-open);
  }
  vec2 v=cmul(vec2(x-0.5,uMove[2].z+u.y),uMove[4].xy);
  fb=foldSquares(v-0.5,0.0,0.0,size,at);
  s.crowding=max(s.crowding,px*size/roomOf(B)*smoothstep(0.0,0.1,open));
  if(first && s.crowding>CROWDED) return false;

  Fields FA=emptyFields(), FB=emptyFields();
  if(share<1.0){
    FA=fields(A,uStyle[0],fa,px,rad,1.0);
    FA.blend=max(FA.blend,smoothstep(0.1,0.5,s.crowding));
  }
  if(share>0.0) FB=fields(B,uStyle[1],fb,px,rad,1.0);
  s.F=share<=0.0 ? FA : share>=1.0 ? FB : besides(FA,FB,share);
  s.style=mixStyle(uStyle[0],uStyle[1],share);
  s.w=share;
  return true;
}

bool eyes(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  return curled(p,px,rad,first,A,B,s);
}
