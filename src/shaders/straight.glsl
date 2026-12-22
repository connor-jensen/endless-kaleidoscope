// ================= TRANSFORMATIONS: Straight-edged tiles =================
// Stages 10 to 19. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.

// ---------- 10. Weave: one tiling opens up between the tiles of another ----------
// Any two tilings can be added up. Take a corner of the one and a corner of the other that lie near the same place, for all such pairs, and draw what is (1-t) of the
// way of the first and t of the way of the second. That is a tiling too, for every t and with no gap: tiles of A at (1-t) of their size, tiles of B at t of theirs,
// and wherever a side of an A lies across a side of a B, a slanted strip with those two as its sides. (Minkowski's sum. De Bruijn's ribbons are the same thing.)
// So as t runs, tiles of B grow out of the corners of A, ribbons open between the tiles of A, and those close up into the corners of B.
//
// Which corners go together is settled in a plane of its own, the ground, by sets of lines. Each tiling is given as up to 7 axes. An axis is a side v of its tiles, and
// crossing one of the lines across it steps over that side. So a place on the ground, between the lines, stands for a corner, the place where two lines cross for a
// tile. To find the tile at a point is to find the crossing that lies furthest towards it, from corner to corner till it fits.
const int AXES=10;                                 // of both tilings together

// The axis i of a tiling given as (kind, how long, how long, how many), with a corner at `from`, and lying on the ground as (turn and scale, offset). Kinds: 0 rectangles, 1 triangles,
// 2 the rhombs of a star: their sides are all as long, and the third number is where the lines lie
// v: its side on the ground. at: which line of it the origin is between, as a fraction. apart: how far its lines are from one another, times the length of v
void axisOf(vec4 tiling, vec2 from, vec4 lie, int i, out vec2 v, out float at, out float apart, out vec2 base){
  float size=dot(lie.xy,lie.xy), long1=tiling.y, off=0.0, wide=tiling.y, a=0.0;
  if(tiling.x<0.5){ a=float(i)*PI/2.0; if(i==1) long1=wide=tiling.z; }
  else if(tiling.x<1.5) a=PI/6.0+float(i)*PI/3.0;
  else { a=float(i)*PI/tiling.w*(mod(tiling.w,2.0)>0.5 ? 2.0 : 1.0); off=tiling.z; wide=0.5*tiling.w*long1; }
  vec2 u=vec2(cos(a),sin(a));
  v=long1*vec2(lie.x*u.x+lie.y*u.y, lie.x*u.y-lie.y*u.x)/size;
  at=off-dot(lie.zw-from,u)/wide;
  apart=wide*long1/size;
  base=off*v;
}

struct Woven {
  vec2 a;         // the corners of A and of B that the point belongs with, on the ground
  vec2 b;
  float kind;     // 0 a tile of A, 1 a tile of B, 2 a strip, seen from a side of A, 3 a strip from a side of B
  float seam;     // how far it is to where the one picture meets the other, on screen
  float fold;     // and how far to the middle of the strip, where what goes on from either side meets
  float slip;     // by how much that is out of step there
  float thin;     // how wide the piece is
};
float cross2(vec2 a, vec2 b){ return a.x*b.y-a.y*b.x; }

// The axes of both tilings, A's first. near: where the middle between the two lines round this place is, along v, seen from `spot`. wide: how far the lines are apart, long1: the length of v
vec2 axisV[AXES];
float axisNear[AXES], axisWide[AXES], axisLong[AXES];
int axesA, axesB;
bool threeA, threeB;                               // whether they are triangles, which are not made of ribbons
vec2 spot, cornerA, cornerB;                       // a place on the ground, and the corners it stands for

void nearA(){ if(threeA) for(int i=0;i<3;i++) axisNear[i]=dot(cornerA-spot,axisV[i]); }
void nearB(){ if(threeB) for(int i=0;i<3;i++) axisNear[axesA+i]=dot(cornerB-spot,axisV[axesA+i]); }
// Finds the corner of a tiling that place c stands for
vec2 cornerAt(vec2 c, bool isB, vec4 tiling, vec2 from, vec4 lie){
  int start=isB ? axesA : 0, many=isB ? axesB : axesA;
  bool three=isB ? threeB : threeA;
  vec2 o=from-lie.zw, corner=vec2(lie.x*o.x+lie.y*o.y, lie.x*o.y-lie.y*o.x)/dot(lie.xy,lie.xy), rest=c-corner;
  for(int i=0;i<many;i++){
    float at, apart;
    vec2 v, base;
    axisOf(tiling,from,lie,i,v,at,apart,base);
    axisV[start+i]=v; axisWide[start+i]=apart; axisLong[start+i]=length(v);
    if(!three){
      float k=floor(dot(c,v)/apart-at+0.5);
      corner+=base+k*v;
      axisNear[start+i]=(k+at)*apart-dot(spot,v);
    }
  }
  if(three){                                       // the nearest corner
    vec2 e1=axisV[start], e2=axisV[start+1], best=vec2(0.0);
    float d=cross2(e1,e2), i1=floor(cross2(rest,e2)/d), i2=floor(cross2(e1,rest)/d), least=1e9;
    for(int j=0;j<4;j++){
      vec2 g=(i1+float(j%2))*e1+(i2+float(j/2))*e2, w=rest-g;
      if(dot(w,w)<least){ least=dot(w,w); best=g; }
    }
    corner+=best;
  }
  if(isB){ cornerB=corner; nearB(); } else { cornerA=corner; nearA(); }
  return corner;
}
// Of the lines round this place, of the axes from `start` on, the two that cross furthest towards r. r lies between the sides that they step over, L to its left and R to its right,
// and is so much of the one and so much of the other. (Of every two that r lies between, the crossing is no nearer than the true one. So the nearest is it.)
vec2 towards(vec2 r, int start, int end, out int l, out int k){
  float best=1e18, way[AXES];
  vec2 much=vec2(0.0);
  l=start; k=start;
  for(int i=0;i<AXES;i++) way[i]=i<start || i>=end || cross2(r,axisV[i])>=0.0 ? 1.0 : -1.0;
  for(int i=0;i<AXES;i++){
    if(i<start) continue;
    if(i>=end) break;
    vec2 L=way[i]*axisV[i];
    float far=way[i]*axisNear[i]+0.5*axisWide[i], c=cross2(r,L);
    for(int j=0;j<AXES;j++){
      if(j<start) continue;
      if(j>=end) break;
      vec2 R=-way[j]*axisV[j];
      float d=cross2(R,L);
      if(d<1e-3*axisLong[i]*axisLong[j]) continue;         // the same axis, or one that runs alongside
      vec2 m=vec2(cross2(R,r),c)/d;
      float here=m.x*far+m.y*(0.5*axisWide[j]-way[j]*axisNear[j]);
      if(here<best){ best=here; l=i; k=j; much=m; }
    }
  }
  return much;
}
// Steps from this place's corner to the next, over one of its sides: +1 or -1 times axis i
void stepOver(int i, float way){
  vec2 v=way*axisV[i];
  if(i<axesA){ cornerA+=v; if(threeA) nearA(); else axisNear[i]+=way*axisWide[i]; }
  else { cornerB+=v; if(threeB) nearB(); else axisNear[i]+=way*axisWide[i]; }
}

// x: the point, on the ground's way up. grown: how large tiles of A and of B are now
Woven woven(vec2 x, vec2 grown, vec4 tilingA, vec4 lieA, vec4 tilingB, vec4 lieB, vec4 from2, float lean){
  threeA=abs(tilingA.x-1.0)<0.5; threeB=abs(tilingB.x-1.0)<0.5;
  axesA=int(tilingA.x<0.5 ? 2.0 : tilingA.x<1.5 ? 3.0 : tilingA.w); axesB=int(tilingB.x<0.5 ? 2.0 : tilingB.x<1.5 ? 3.0 : tilingB.w);
  spot=x/(grown.x+grown.y);
  // Begin with the larger of the two alone, as if the other's tiles were too small to tell apart. That gets close to the right place at once
  bool bigB=grown.y>grown.x;
  float large=max(grown.x,grown.y), small=min(grown.x,grown.y);
  vec2 corner=bigB ? cornerAt(spot,true,tilingB,from2.zw,lieB) : cornerAt(spot,false,tilingA,from2.xy,lieA), c=spot;
  int start=bigB ? axesA : 0, end=bigB ? axesA+axesB : axesA, l=0, k=0;
  for(int turn=0;turn<4;turn++){
    corner=bigB ? cornerB : cornerA;
    vec2 free=(x-large*corner)/small, d=free-corner;
    c=free;
    towards(d,start,end,l,k);
    vec2 L=cross2(d,axisV[l])>=0.0 ? axisV[l] : -axisV[l], R=cross2(d,axisV[k])>=0.0 ? -axisV[k] : axisV[k];
    float wayL=dot(L,axisV[l])>0.0 ? 1.0 : -1.0, wayR=dot(R,axisV[k])>0.0 ? 1.0 : -1.0;
    float pastL=dot(L,free-spot)-wayL*axisNear[l]-0.5*axisWide[l], pastR=dot(R,free-spot)-wayR*axisNear[k]-0.5*axisWide[k];
    if(pastL<=0.0 && pastR<=0.0) break;
    // the place nearest to `free` that is still this side of both lines
    vec2 onL=free-L*max(pastL,0.0)/dot(L,L), onR=free-R*max(pastR,0.0)/dot(R,R);
    if(dot(R,onL-free)+pastR<=1e-6) c=onL;
    else if(dot(L,onR-free)+pastL<=1e-6) c=onR;
    else { float D=cross2(L,R); c=free-vec2(pastL*R.y-pastR*L.y, L.x*pastR-R.x*pastL)/D; }
    vec2 left=small*(free-c)/large;
    float D=cross2(R,L), X=cross2(R,left)/D, Y=cross2(left,L)/D;
    if(max(X,Y)<=1.0) break;
    if(X>=Y) stepOver(l,wayL); else stepOver(k,wayR);
  }
  if(bigB) cornerAt(c,false,tilingA,from2.xy,lieA); else cornerAt(c,true,tilingB,from2.zw,lieB);

  Woven f=Woven(cornerA,cornerB,9.0,1e3,1e3,0.0,1e3);
  for(int turn=0;turn<12;turn++){
    vec2 r=x-grown.x*cornerA-grown.y*cornerB, much=towards(r,0,axesA+axesB,l,k);
    bool lA=l<axesA, kA=k<axesA;
    float gl=lA ? grown.x : grown.y, gk=kA ? grown.x : grown.y, X=much.x/gl, Y=much.y/gk;
    float wayL=cross2(r,axisV[l])>=0.0 ? 1.0 : -1.0, wayR=cross2(r,axisV[k])>=0.0 ? -1.0 : 1.0;
    bool three=lA==kA && (lA ? threeA : threeB);
    if(three ? X+Y<=1.0 : max(X,Y)<=1.0){
      vec2 L=wayL*axisV[l], R=wayR*axisV[k];
      f.a=cornerA; f.b=cornerB;
      float area=abs(cross2(L,R))*gl*gk, hx=area/(gk*axisLong[k]), hy=area/(gl*axisLong[l]);       // how wide the piece is, either way
      f.thin=min(hx,hy)*(three ? 0.6 : 1.0);
      if(lA==kA){ f.kind=lA ? 0.0 : 1.0; return f; }
      float dx=min(X,1.0-X)*hx, dy=min(Y,1.0-Y)*hy;       // how far from the sides along R, and from those along L
      // Near a side of A the strip shows A, going on from there, and near a side of B it shows B
      bool showA=lA ? dy*lean<dx : dx*lean<dy;
      f.kind=showA ? 2.0 : 3.0;
      f.seam=lA ? 0.6*abs(dy*lean-dx) : 0.6*abs(dx*lean-dy);
      if(showA==lA){ f.fold=abs(Y-0.5)*hy; f.slip=abs(dot(L,R))*gk/axisLong[l]; if(Y>0.5){ if(kA) f.a+=R; else f.b+=R; } }
      else { f.fold=abs(X-0.5)*hx; f.slip=abs(dot(L,R))*gl/axisLong[k]; if(X>0.5){ if(lA) f.a+=L; else f.b+=L; } }
      return f;
    }
    if(X>=Y) stepOver(l,wayL); else stepOver(k,wayR);
  }
  return f;                                        // never seen
}
vec2 onto(vec4 lie, vec2 c){ return vec2(lie.x*c.x-lie.y*c.y, lie.y*c.x+lie.x*c.y)+lie.zw; }

bool weave(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 grown=uMove[0].xy, x=rot(uMove[1].x)*p-uMove[0].zw;
  vec4 lieA=uMove[2], lieB=uMove[3];
  float t=uMove[1].y;
  if(uMove[1].w>0.0){                              // the bent sides of interlocking tiles, which straighten out: all that lies on the floor is bent with them
    vec2 y=onto(lieA,x/(grown.x+grown.y));
    y=bent(y,A.p0.x,A.p0.y>0.5,A.p0.z>0.5,A.p1.x);
    y-=lieA.zw;
    x=(grown.x+grown.y)*vec2(lieA.x*y.x+lieA.y*y.y, lieA.x*y.y-lieA.y*y.x)/dot(lieA.xy,lieA.xy);
    A.p1.x=0.0;
  }
  Woven f=woven(x,grown,uMove[4],lieA,uMove[5],lieB,uMove[6],uMove[1].z);
  bool isA=f.kind<0.5 || abs(f.kind-2.0)<0.5;
  Layer L=B;
  if(isA) L=A;
  float shrunk=px*(isA ? length(lieA.xy)/grown.x : length(lieB.xy)/grown.y);
  s.crowding=max(0.8*px/f.thin*step(1.5,f.kind), 2.0*shrunk*L.mat.w);
  if(first && s.crowding>0.12) return false;
  vec2 y=isA ? onto(lieA,(x-grown.y*f.b)/grown.x) : onto(lieB,(x-grown.x*f.a)/grown.y);
  Fold at=fold(L,y);
  s.w=t;
  if(isA){ s.F=fields(L,uStyle[0],at,shrunk,rad,1.0); s.style=uStyle[0]; }
  else { s.F=fields(L,uStyle[1],at,shrunk,rad,1.0); s.style=uStyle[1]; }
  s.F.blend=1.0;
  float seen=smoothstep(2.0*px,7.0*px,f.thin);     // strips thinner than that go on just as the tiles beside them do
  s.F.dark=over(s.F.dark, line(f.seam,min(0.007,0.12*f.thin),1.4*px,1.0)*seen);
  s.F.dark=over(s.F.dark, 0.8*line(f.fold,min(0.005,0.08*f.thin),1.4*px,1.0)*seen*smoothstep(0.01,0.12,f.slip));
  return true;
}

// ---------- 11. Tilt: a stack of cubes turns till one kind of face closes edge-on, and opens again as the squares of a room ----------
// Any three arrows on paper are the edges of a cube seen from somewhere, as long as no two are more than half a turn apart. So all there is to a stack that turns is three arrows:
// uMove[0].xy, uMove[0].zw and uMove[1].xy, for the axes x, y and z of foldBlocks(). uMove[1].zw: where the corner uMove[2].xyz of a cube is on screen. uMove[2].w: the axis that the
// faces that close stand across. uMove[3]: the share, 1 once they show the room, and which point of the room that corner becomes. uMove[4]: how long their sides are there, and which
// way the first runs. uMove[5]: how long the edges are that shrink away, how strong the outlines are, and which way the second side of a face runs, seen along the first.
// uMove[6]: how much smaller the room still is along either side.

// Where a face shows its picture, from how far u the point is along its edges a and b, seen on screen. Every face shows a square's corner in each of its own, as much of it
// as there is room for, so that faces agree along every edge they share, however narrow they are. narrow: 0 while the square is only pressed into a slant, up to 1 where that would
// stretch it too far, and it is cut off instead. Comes back as the way from the nearest corner along a and b.
vec2 cornered(vec2 u, vec2 a, vec2 b, out vec2 sides, out vec2 away){
  float la=length(a), lb=length(b), c=dot(a,b)/max(la*lb,1e-9);
  sides=vec2(u.x<0.5 ? 1.0 : -1.0, u.y<0.5 ? 1.0 : -1.0);
  vec2 m=min(u,1.0-u)*vec2(la,lb);
  c*=sides.x*sides.y;
  float narrow=smoothstep(0.55,0.95,abs(c)), slant=sqrt(max(1.0-c*c,0.0));
  away=m.yx*slant;                                         // to the edge along a, and the one along b
  return m.y<m.x ? vec2(m.x+narrow*c*m.y, m.y*mix(1.0,slant,narrow)) : vec2(m.x*mix(1.0,slant,narrow), m.y+narrow*c*m.x);
}
bool tilt(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 ex=uMove[0].xy, ey=uMove[0].zw, ez=uMove[1].xy;
  float big=A.p0.y, side=1.6329932*A.p0.x/big, unit=side/A.cam.w;
  vec3 eye=max(vec3(cross2(ey,ez), cross2(ez,ex), cross2(ex,ey)), vec3(0.0));      // the way towards whoever looks. Also how large each kind of face is
  float all=eye.x+eye.y+eye.z;
  eye=max(eye/all,vec3(1e-6));
  // a point of the ray through here, first on the plane of two axes that lie well apart, and then out where nothing stands yet
  vec2 r=p-uMove[1].zw;
  vec3 at;
  if(eye.x>=eye.y && eye.x>=eye.z) at=vec3(0.0,cross2(r,ez),cross2(ey,r))/cross2(ey,ez);
  else if(eye.y>=eye.z) at=vec3(cross2(ez,r),0.0,cross2(r,ex))/cross2(ez,ex);
  else at=vec3(cross2(r,ey),cross2(ex,r),0.0)/cross2(ex,ey);
  at+=uMove[2].xyz;
  at+=eye*(2.0*big-at.x-at.y-at.z)/(eye.x+eye.y+eye.z)+1e-3*eye;
  vec3 last=vec3(0.0);
  for(int i=0;i<40;i++){
    vec3 d=(at-ceil(at)+1.0)/eye;
    float t=min(d.x,min(d.y,d.z));
    last=d.x<=t ? vec3(1.0,0.0,0.0) : d.y<=t ? vec3(0.0,1.0,0.0) : vec3(0.0,0.0,1.0);
    at=mix(at-t*eye,round(at-t*eye),last);
    if(stacked(floor(at-0.5*last),big,A.p0.z,A.p0.w,A.p1.x)) break;
    at-=1e-4*last;
  }
  int axis=last.x>0.5 ? 0 : last.y>0.5 ? 1 : 2, chosen=int(uMove[2].w);
  // the two edges of this face, in turning order, and the corner nearest to here
  vec2 a=axis==0 ? ey : axis==1 ? ez : ex, b=axis==0 ? ez : axis==1 ? ex : ey, on=axis==0 ? at.yz : axis==1 ? at.zx : at.xy, sides, away;
  vec2 q=cornered(fract(on),a,b,sides,away);
  float edge=min(away.x,away.y), thin=abs(cross2(a,b))/max(length(a),length(b));
  s.w=uMove[3].x;
  // A face thinner than a pixel or two is missed by some pixels it crosses, which makes dots of a line. So whatever lies along an edge while one is that thin takes several looks
  float la=length(ex), lb=length(ey), lc=length(ez), thinnest=all*min(eye.x/max(lb,lc),min(eye.y/max(lc,la),eye.z/max(la,lb)));
  s.crowding=max(0.5*px/thin, 0.45*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,thinnest)));
  if(first && s.crowding>0.12) return false;
  if(axis==chosen && uMove[3].y>0.5){
    vec3 from3=uMove[2].xyz;
    vec2 start=axis==0 ? from3.yz : axis==1 ? from3.zx : from3.xy, corner=floor(on)+step(0.5,fract(on))-start, long2=uMove[4].xy;
    vec2 wide=uMove[6].xy*B.cam.w;                         // while sides are still short of what they will be, the picture on the face is as much smaller
    vec2 y=corner*long2+sides*q*wide;
    if(abs(uMove[5].z)>0.1){                               // two triangles, and no square: what shows is as far from the nearest side of the face, and as far along it, as it is in the room
      vec2 m=min(fract(on),1.0-fract(on))*vec2(length(a),length(b)), next=uMove[5].zw;
      float c=dot(a,b)/max(length(a)*length(b),1e-9)*sides.x*sides.y;
      y=corner.x*vec2(long2.x,0.0)+corner.y*long2.y*next;
      if(away.x<away.y) y+=wide.x*vec2(sides.x*(m.x+c*m.y), sides.y*away.x);
      else y+=wide.x*(sides.y*(m.y+c*m.x)*next+sides.x*away.y*vec2(next.y,-next.x));
    }
    y=uMove[3].zw+vec2(uMove[4].z*y.x-uMove[4].w*y.y, uMove[4].w*y.x+uMove[4].z*y.y);
    s.F=fields(B,uStyle[1],fold(B,y),px*max(wide.x,wide.y),rad,1.0);
    s.style=uStyle[1];
  } else {
    Fold f=plainFold();
    vec2 u=q/unit;
    u=0.5-abs(fract(u)-0.5);
    if(u.x<u.y) u=u.yx;
    f.edge=edge*A.cam.w;
    f.q=0.9306049*side*(0.5-u.yx);
    f.odd=axis==0 ? 1.0 : 0.0;
    f.tint=axis==2 ? 1.16 : axis==1 ? 0.46 : 0.86;
    s.F=fields(A,uStyle[0],f,px*A.cam.w,rad,1.0);
    s.style=uStyle[0];
  }
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, uMove[5].y*line(edge,min(0.006,0.1*uMove[5].x),1.4*px,1.0)*smoothstep(2.0*px,7.0*px,min(thin,uMove[5].x)));      // the outline comes in as the new faces open
  return true;
}

// ---------- 12. Fan: one star of mirrors folds shut like a fan while another opens between its leaves ----------
// Every leaf is a pair of mirror images, left and right of its middle line. A's leaves narrow, and what is in them slides into that line; B's come out of theirs. All of them share
// one centre and always fill the whole turn. uMove[0]: the centre on screen, how far it is turned, and the share. uMove[1]: how many leaves A has and B has, and 1 if a leaf of B lies
// on the axis that the whole is symmetrical about, or 0 for one of A. uMove[2]: half the angle of a leaf now, of A and of B, and at rest. uMove[3] and [4], for A and for B: the centre in the
// layout, the direction of a mirror there, and 1 if a leaf's middle line is the other mirror.
bool fan(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 d=p-uMove[0].xy;
  float r=length(d), at=r>0.0 ? atan(d.y,d.x)-uMove[0].z : 0.0, a=uMove[2].x, b=uMove[2].y;
  at=abs(at-2.0*PI*floor(at/(2.0*PI)+0.5));                // it is symmetrical, so half a turn is enough
  bool axisB=uMove[1].z>0.5;
  float i=0.0, j=0.0, from=0.0, middle=0.0, half1=0.0, nextA=0.0, nextB=0.0;
  bool isB=false, wasB=axisB;
  for(int k=0;k<32;k++){                                   // leaf after leaf from the axis on. Those of either kind are spread evenly between the others
    nextA=(axisB ? i+0.5 : i)/uMove[1].x; nextB=(axisB ? j : j+0.5)/uMove[1].y;
    wasB=k==0 ? axisB : isB;
    isB=nextB<nextA;
    half1=isB ? b : a;
    middle=k==0 ? 0.0 : from+half1;
    from=middle+half1;
    if(isB) j+=1.0; else i+=1.0;
    if(at<=from) break;
  }
  nextA=(axisB ? i+0.5 : i)/uMove[1].x; nextB=(axisB ? j : j+0.5)/uMove[1].y;
  float off=abs(at-middle), narrow=2.0*r*min(a,b);
  bool other=isB!=(at<middle ? wasB : nextB<nextA);        // whether what lies past the nearer side is of the other kind
  float edge=r*sin(clamp(half1-off,0.0,0.5*PI));
  Layer L=A;
  if(isB) L=B;
  vec4 lie=isB ? uMove[4] : uMove[3];
  float whole=isB ? uMove[2].w : uMove[2].z, own=px*L.cam.w;
  s.crowding=max(other ? 0.45*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,narrow)) : 0.0, 0.5*px/max(2.0*r*half1,1e-6));
  if(first && s.crowding>0.12) return false;
  // the sides of a leaf keep what they show, and the middle line gives out more of it or takes it in
  float way=lie.z+(lie.w>0.5 ? half1-off : whole-half1+off);
  s.style=uStyle[0];
  if(isB) s.style=uStyle[1];
  s.F=fields(L,s.style,fold(L,lie.xy+r*L.cam.w*vec2(cos(way),sin(way))),own,rad,1.0);
  s.w=uMove[0].w;
  s.F.blend=1.0;
  if(other) s.F.dark=over(s.F.dark, 0.9*line(edge,min(0.006,0.08*narrow),1.4*px,1.0)*smoothstep(2.0*px,9.0*px,narrow));
  return true;
}

// ---------- 13. Pleat: a floor is folded into pleats along its walls, and another comes out from between them ----------
// Bands of A and bands of B by turns. A's narrow while B's widen. uMove[0]: the middle of a band of A on screen, which way is across the bands, and the share. For A in uMove[1] and
// uMove[2], and for B in uMove[3] and uMove[4]: how wide a band is now on screen, how wide at rest in the layout, 1 if it is swallowed by a mirror along its middle and 0 if it goes out of sight
// at its sides, and which way is across in the layout; then the point in the layout that lies in the middle of the band.
bool pleat(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 r=vec2(dot(p-uMove[0].xy,vec2(cos(uMove[0].z),sin(uMove[0].z))), dot(p-uMove[0].xy,vec2(-sin(uMove[0].z),cos(uMove[0].z))));
  float wa=uMove[1].x, wb=uMove[3].x, both=wa+wb, i=floor(r.x/both+0.5), x=r.x-i*both;
  bool isB=abs(x)>0.5*wa;
  Layer L=A;
  if(isB) L=B;
  vec4 band=uMove[1], lie=uMove[2];
  if(isB){ band=uMove[3]; lie=uMove[4]; if(x<0.0) i-=1.0; x-=(x<0.0 ? -0.5 : 0.5)*both; }
  float edge=max(0.5*band.x-abs(x),0.0), narrow=min(wa,wb), zoom=L.cam.w;
  s.crowding=max(0.45*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,narrow)), 0.5*px/max(band.x,1e-6));
  if(first && s.crowding>0.12) return false;
  if(band.z>0.5) x=(x<0.0 ? -1.0 : 1.0)*(0.5*band.y-edge*zoom);
  else x*=zoom;
  vec2 y=vec2(i*band.y+x, r.y*zoom);
  y=lie.xy+vec2(cos(band.w)*y.x-sin(band.w)*y.y, sin(band.w)*y.x+cos(band.w)*y.y);
  s.style=uStyle[0];
  if(isB) s.style=uStyle[1];
  s.F=fields(L,s.style,fold(L,y),px*zoom,rad,1.0);
  s.w=uMove[0].w;
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, 0.9*line(edge,min(0.006,0.08*narrow),1.4*px,1.0)*smoothstep(2.0*px,9.0*px,narrow));
  return true;
}

bool straight(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  if(STAGE==10) return weave(p,px,rad,first,A,B,s);
  if(STAGE==11) return tilt(p,px,rad,first,A,B,s);
  if(STAGE==12) return fan(p,px,rad,first,A,B,s);
  if(STAGE==13) return pleat(p,px,rad,first,A,B,s);
  return true;
}
