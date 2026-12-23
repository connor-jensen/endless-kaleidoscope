// ================= TRANSFORMATIONS: Spirals and eyes =================
// Stages 30 to 39. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.
// What each does is at the top of its part of ../changes/eyes.js.

const float TOO_CROWDED=0.12;                    // CROWDED in main.glsl, which comes after this
bool isTwins(Layer L){ return abs(L.family-9.0)<0.5; }
bool isEyeRows(Layer L){ return abs(L.family-13.0)<0.5; }
bool isInsideOut(Layer L){ return abs(L.family-14.0)<0.5; }
bool isVortex(Layer L){ return abs(L.family-21.0)<0.5; }

// Where p lies on the floor that both scenes are drawn on, against the point `at` where the floor is held. x: p seen from there, so turned and drawn together that an eye is about 1 away.
// size: how large a small step on screen is on the floor. far: the eye is so far off that the first few terms of the map are nearer the truth than what a GPU makes of it. Then
// tight is how steep the floor is, and otherwise that is still to be drawn together as x is.
const vec2 ROWS_SLOPE=vec2(0.8345339,-0.8343305);
vec2 eyeFloor(Layer B, vec2 p, vec2 inverse, vec2 at, vec2 tight, bool far, out float size){
  vec2 z=p-at, x=cmul(z,inverse), one=vec2(1.0,0.0);
  if(isInsideOut(B)){                              // 1/x, but for where that starts
    vec2 u=one+x;
    float uu=max(dot(u,u),1e-9);
    size=length(tight)/uu;
    vec2 g=vec2(u.x,-u.y)/uu;
    if(far) return cmul(tight,cmul(z,g));
    size*=length(inverse);
    return cmul(tight,cmul(x,g));
  }
  vec2 xx=cmul(x,x), sum, slope;
  if(isTwins(B)){                                  // an eye on either side
    slope=cdiv(one,one-xx);
    if(far) sum=one+cmul(xx,one/3.0+cmul(xx,0.2*one+xx/7.0));
    else sum=0.5*unrolled(cdiv(one+x,one-x));
  } else if(isEyeRows(B)){                         // and rows of them
    if(far){
      sum=one+cmul(x,vec2(0.000166,0.000488))+cmul(xx,vec2(0.0006,-0.4645714)+cmul(xx,vec2(-0.1945074,0.0)+0.1161711*vec2(-xx.y,xx.x)));
      slope=one;
    } else {
      vec2 s0, f0=eyed(vec2(0.25*PI),s0);
      sum=cdiv(unrolled(cdiv(eyed(vec2(0.25*PI)+x,slope),f0)),ROWS_SLOPE);
      slope=cdiv(slope,ROWS_SLOPE);
    }
  } else {                                         // one
    slope=cdiv(one,one+x);
    if(far){
      sum=0.125*one;
      for(int i=7;i>0;i--) sum=one/float(i)-cmul(x,sum);
    } else sum=unrolled(one+x);
  }
  size=min(length(tight)*length(slope),1e6);
  if(far) return cmul(tight,cmul(z,sum));
  size*=length(inverse);
  return cmul(tight,sum);
}

// The same where the eye opens: asinh, which is flat out to about 1, and a logarithm from there on. It turns half round the two points i and -i.
// shut: from 0 to 1 those two come together, until it is a logarithm all over. By then they are closer than two pixels.
vec2 openFloor(vec2 p, vec2 inverse, vec2 at, vec2 tight, bool far, float shut, out float size, out float away){
  vec2 z=p-at, x=cmul(z,inverse), one=vec2(1.0,0.0), xx=cmul(x,x), square=(1.0-shut)*one+xx;
  away=length(x);
  float r=length(square);
  float larger=max(sqrt(0.5*(r+abs(square.x))),1e-9), other=0.5*square.y/larger;      // (neither is what is left of two numbers nearly alike)
  vec2 root=square.x<0.0 ? vec2(abs(other),square.y<0.0 ? -larger : larger) : vec2(larger,other);
  size=min(length(tight)/sqrt(max(r,1e-9)),1e6);
  if(far) return cmul(tight,cmul(z,one-cmul(xx,one/6.0-0.075*xx)));
  size*=length(inverse);
  float side=x.x*root.x+x.y*root.y<0.0 ? -1.0 : 1.0;      // the sum of two numbers that do not cancel out
  if(shut>0.0) return cmul(tight,unrolled(x+side*root));    // the same, but for half a turn round one of the two
  return side*cmul(tight,unrolled(side*x+root));
}

// The tile of layout B at v, on its floor. size: how large a small step on screen is there. See the layouts' own folds in folds.glsl.
Fold eyeTile(Layer B, vec2 v, float size){
  vec2 at;
  Fold f;
  if(isInsideOut(B)){
    f=foldRoom(B,v); f.size=size;
  } else if(isVortex(B)){
    f=foldVortex(B,v); f.size=size;
  } else if(isCoil(B)){
    f=foldStrips(v,B.p0.w,B.p1,abs(B.anim.y),B.anim.y<0.0 ? B.p0.w : 0.0,at); f.size*=size;
  } else if(isFlower(B)){
    vec2 t=vec2(v.x,-v.y), s=sin(PI*t);
    s*=s;
    t-=B.p0.z*(s.x+s.y-s.x*s.y);
    vec2 i=floor(t), c=t-i-0.5, a=abs(c);
    float rows=abs(B.p0.w);
    if(a.x<a.y) a=a.yx;
    f=plainFold();
    f.q=0.70710678*vec2(a.x+a.y,a.x-a.y); f.size=size;
    f.edge=0.5-a.x;
    f.odd=mod((rows<2.5 ? i.x : 0.0)+(abs(rows-2.0)<0.5 ? 0.0 : i.y),2.0);
    f.tint=mix(0.5,1.14,smoothstep(0.0,0.55,min(c.x,c.y)+0.5))*mix(1.0,0.8,f.odd);
  } else f=foldSquares(v-0.5,0.0,0.0,size,at);
  return f;
}

// How much of a pixel lies in b's ribbons, which are `open` wide round every whole number. x: across the ribbons, wide: the pixel's width there.
float within(float d, float half_, float wide){ return clamp(d+0.5*wide,-half_,half_)-clamp(d-0.5*wide,-half_,half_); }
float inRibbons(float x, float open, float wide){
  float d=x-floor(x+0.5), w=clamp(wide,1e-6,1.0);
  float share=(within(d,0.5*open,w)+within(d-1.0,0.5*open,w)+within(d+1.0,0.5*open,w))/w;
  return clamp(1.01*share-0.005,0.0,1.0);          // so that what a GPU makes of a whole pixel is a whole one
}

// The windows through which two textures change places: see eyes.js. x: a point on the floor, across the arms. size: how large a small step on screen is there. to: the way there
// from the eye. Comes back as how much of the pixel is in one, or -1 where that is for the tiles to say, and open: how far open they are there.
float covered(float d, float open, float wide){ return clamp((open*(1.0+wide)-d)/max(wide,1e-6),0.0,1.0); }      // d: 0 in the middle of a window, and 1 where the last of the rest is
float windowed(float x, float size, float px, vec2 to, out float open){
  float kind=uMove[5].x, away=log(1.0+8.0/(size+0.25)), middle=uMove[6].w;
  if(middle>0.0) away=-length(vec2(away-middle,0.15));
  open=smoothstep(0.0,1.0,uMove[5].w*(uMove[5].y-away)/uMove[5].z);
  if(open<=0.0 || open>=1.0) return open;
  if(kind>1.5) return -1.0;
  float wide=px*size*uMove[6].x;
  x*=uMove[6].x;
  if(kind>0.5){                                    // rings
    float rim=max(length(to),1e-6);
    vec2 pace=vec2(uMove[6].z,uMove[6].y/(2.0*PI));
    x=log(rim)*pace.x+atan(to.y,to.x)*pace.y-uMove[7].x;
    wide=px*length(pace)/rim;
  }
  return covered(2.0*abs(x-floor(x+0.5)),open,2.0*wide);
}

// How far from its mirrors a tile's point is: from the nearest one, and from the next, where 1 is as far as can be. pace: how fast that changes with f.q.
vec2 fromMirrors(Layer L, Fold f, out float pace){
  if(abs(L.family-1.0)<0.5 || isInsideOut(L)){      // a room, as it is or inside out
    if(L.p0.y>0.5){
      vec2 a=1.0-2.0*abs(f.back)/(L.p0.x*vec2(1.0,L.p0.w));
      pace=2.0/(L.p0.x*L.p0.w);
      return vec2(min(a.x,a.y),max(a.x,a.y));
    }
    float tall=1.41421356*L.p0.x;
    vec3 v=1.0+3.0*vec3(f.back.x,dot(f.back,vec2(-0.5,0.8660254)),dot(f.back,vec2(-0.5,-0.8660254)))/tall;
    float least=min(v.x,min(v.y,v.z)), most=max(v.x,max(v.y,v.z));
    pace=3.0/tall;
    return vec2(least,3.0-least-most);
  }
  pace=2.0;
  vec2 a=isFlower(L) ? 0.70710678*vec2(f.q.x+f.q.y,f.q.x-f.q.y) : abs(f.q-0.5);
  a=1.0-2.0*abs(a);
  return vec2(min(a.x,a.y),max(a.x,a.y));
}

// Windows along all the mirrors of a layout, until they meet in the middles of its tiles. How much of the pixel is in one. (The nearer the next mirror counts, the more they start
// where two cross.)
float onMirrors(Layer L, Fold f, float px, float open){
  float pace;
  vec2 d=fromMirrors(L,f,pace);
  return covered(mix(d.x,d.y,uMove[6].z),open,px*pace*f.size);
}

// A pixel on the edge between two tiles: so much of each.
Fields besides(Fields a, Fields b, float w){
  return Fields(mix(a.tone,b.tone,w), mix(a.accent,b.accent,w), mix(a.light,b.light,w), mix(a.glow,b.glow,w), mix(a.wash,b.wash,w),
                mix(a.blend,b.blend,w), mix(a.bright,b.bright,w), mix(a.dark,b.dark,w), mix(a.rim,b.rim,w));
}

// 30. Bend: a room to a layout as flat as itself, in ribbons.
// 33 to 35. Curl: a room to a layout with an eye. First only the room shows, then both, then only the other.
// 31. Open: the same, but the room lies in the eye. The spiral's ribbons widen from there outwards.
bool curled(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float open=uMove[2].w, fit=uMove[1].w, wide=uMove[3].z, unit=uMove[4].z, size;
  bool far=uMove[1].z>0.5;
  vec2 u;
  if(STAGE==31){
    float away;
    u=openFloor(p,uMove[0].xy,uMove[0].zw,uMove[1].xy,far,open,size,away);
    open=mix(smoothstep(0.3,3.0,log(max(away,1e-9))),1.0,open);
  } else u=eyeFloor(B,p,uMove[0].xy,uMove[0].zw,uMove[1].xy,far,size);
  float x=uMove[2].x+u.x, share;
  if(STAGE==33) share=open=0.0;
  else if(STAGE==35) share=open=1.0;
  else if(STAGE<33) share=inRibbons(x,open,px*size);
  else share=windowed(x,size,px,p-uMove[0].zw+cdiv(vec2(1.0,0.0),uMove[0].xy),open);
  bool tiles=share<0.0;

  // Where the windows lie along the mirrors of one of the two, that one is folded first, and the other only where it shows
  bool asA=tiles && uMove[6].y<0.5, asB=tiles && !asA;
  Fold fa=plainFold(), fb=plainFold();
  if(asB){
    fb=eyeTile(B,cmul(vec2((x-0.5)*unit+uMove[4].w,(uMove[2].z+u.y)*unit),uMove[4].xy),size*unit);
    share=onMirrors(B,fb,px,open);
  }
  if(asA || share<1.0){
    float middle=floor(x)+0.5;                     // what is in a ribbon grows or shrinks round the line down its middle
    vec2 y=vec2((middle+(x-middle)*fit)*wide+uMove[3].w,(uMove[2].y+u.y*fit)*wide);
    fa=foldRoom(A,cmul(y,uMove[3].xy));
    fa.size=size*wide*fit;
    s.crowding=px*fa.size/min(0.25*wide,(hairlines(A) ? 0.25 : 0.5)/A.mat.w)*smoothstep(0.0,0.1,1.0-open);      // see roomOf
    if(asA) share=onMirrors(A,fa,px,open);
  }
  if(!asB && share>0.0) fb=eyeTile(B,cmul(vec2((x-0.5)*unit+uMove[4].w,(uMove[2].z+u.y)*unit),uMove[4].xy),size*unit);
  if(open>0.0) s.crowding=max(s.crowding,px*(asB || share>0.0 ? fb.size : size*unit)/roomOf(B)*smoothstep(0.0,0.1,open));
  if(first && s.crowding>TOO_CROWDED) return false;

  Fields FA=emptyFields(), FB=emptyFields();
  if(share<1.0){
    FA=fields(A,uStyle[0],fa,px,rad,1.0);
    FA.blend=max(FA.blend,smoothstep(0.1,0.5,s.crowding));
  }
  if(share>0.0) FB=fields(B,uStyle[1],fb,px,rad,1.0);
  if(share<=0.0) s.F=FA;
  else if(share>=1.0) s.F=FB;
  else s.F=besides(FA,FB,share);
  s.style=mixStyle(uStyle[0],uStyle[1],share);
  s.w=share;
  return true;
}

// 36 to 38. Wind, likewise: from one layout with an eye to another. They change places round one of the two.
bool wound(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float open, size;
  vec2 u;
  if(uMove[1].w<0.5) u=eyeFloor(A,p,uMove[0].xy,uMove[0].zw,uMove[1].xy,uMove[1].z>0.5,size);
  else u=eyeFloor(B,p,uMove[0].xy,uMove[0].zw,uMove[1].xy,uMove[1].z>0.5,size);
  float x=uMove[2].x+u.x, share;
  if(STAGE==36) share=open=0.0;
  else if(STAGE==38) share=open=1.0;
  else share=windowed(x,size,px,p-uMove[0].zw+cdiv(vec2(1.0,0.0),uMove[0].xy),open);
  bool tiles=share<0.0;

  bool asA=tiles && uMove[6].y<0.5, asB=tiles && !asA;      // see curled()
  Fold fa=plainFold(), fb=plainFold();
  for(int i=0;i<2;i++){
    bool own=(i==0)==asB;                          // b first, or a
    if(own && (asB || share>0.0)){
      float fit=uMove[7].z, middle=floor(x+0.5);
      fb=eyeTile(B,cmul(vec2((middle+(x-middle)*fit-0.5)*uMove[4].x+uMove[4].y,(uMove[2].z+u.y*fit)*uMove[4].x),uMove[4].zw),size*uMove[4].x*fit);
      s.crowding=max(s.crowding,max(px*fb.size/roomOf(B),bare(B,fb,px)));
      if(asB) share=onMirrors(B,fb,px,open);
    }
    if(!own && (asA || share<1.0)){
      float fit=uMove[7].y, middle=floor(x)+0.5;
      fa=eyeTile(A,cmul(vec2((middle+(x-middle)*fit)*uMove[3].x+uMove[3].y,(uMove[2].y+u.y*fit)*uMove[3].x),uMove[3].zw),size*uMove[3].x*fit);
      s.crowding=max(s.crowding,max(px*fa.size/roomOf(A),bare(A,fa,px)));
      if(asA) share=onMirrors(A,fa,px,open);
    }
  }
  if(first && s.crowding>TOO_CROWDED) return false;

  Fields FA=emptyFields(), FB=emptyFields();
  if(share<1.0) FA=fields(A,uStyle[0],fa,px,rad,1.0);
  if(share>0.0) FB=fields(B,uStyle[1],fb,px,rad,1.0);
  if(share<=0.0) s.F=FA;
  else if(share>=1.0) s.F=FB;
  else s.F=besides(FA,FB,share);
  s.style=mixStyle(uStyle[0],uStyle[1],share);
  s.w=share;
  return true;
}

bool eyes(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  if(STAGE>=36) return wound(p,px,rad,first,A,B,s);
  return curled(p,px,rad,first,A,B,s);
}
