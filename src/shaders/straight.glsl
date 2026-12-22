// ================= TRANSFORMATIONS: Straight-edged tiles =================
// Stages 10 to 19. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.

// ---------- 10. Weave: one tiling opens up between the tiles of another ----------
// Any two tilings can be added up. Take a corner of the one and a corner of the other that lie near the same place, for all such pairs, and draw what is (1-t) of the
// way of the first and t of the way of the second. That is a tiling too, for every t and with no gap: tiles of A at (1-t) of their size, tiles of B at t of theirs,
// and wherever a side of an A lies across a side of a B, a slanted strip with those two as its sides. (Minkowski's sum. De Bruijn's ribbons are the same thing.)
// So as t runs, tiles of B grow out of the corners of A, ribbons open between the tiles of A, and those close up into the corners of B.
//
// Which corners go together is settled in a plane of its own, the ground, by sets of lines. Each tiling is of squares, and has two axes. An axis is a side v of its tiles, and
// crossing one of the lines across it steps over that side. So a place on the ground, between the lines, stands for a corner, the place where two lines cross for a
// tile. To find the tile at a point is to find the crossing that lies furthest towards it, from corner to corner till it fits.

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

// The axes of both tilings, A's two first, one in each part of these: arrays that are looked into by a number are slow. axisX and axisY: the sides themselves. axisNear: where the middle between
// the two lines round this place is, along the side, seen from `spot`. axisWide: how far the lines are apart. axisLong: how long the side is
vec4 axisX, axisY, axisNear, axisWide, axisLong;
vec2 spot, cornerA, cornerB;                       // a place on the ground, and the corners it stands for

// Finds the corner of a tiling that place c stands for
void cornerAt(vec2 c, bool isB, float long1, vec2 from, vec4 lie){
  float size=dot(lie.xy,lie.xy), l=long1/size, apart=long1*l;
  vec2 o=from-lie.zw, corner=vec2(lie.x*o.x+lie.y*o.y, lie.x*o.y-lie.y*o.x)/size, X=l*vec2(lie.x,lie.y), Y=l*vec2(-lie.y,lie.x), at=o/long1;
  vec2 k=floor((c.x*X+c.y*Y)/apart-at+0.5), near=(k+at)*apart-(spot.x*X+spot.y*Y);
  corner+=vec2(dot(k,X),dot(k,Y));
  float along=length(vec2(X.x,Y.x));
  if(isB){ axisX.zw=X; axisY.zw=Y; axisNear.zw=near; axisWide.zw=vec2(apart); axisLong.zw=vec2(along); cornerB=corner; }
  else { axisX.xy=X; axisY.xy=Y; axisNear.xy=near; axisWide.xy=vec2(apart); axisLong.xy=vec2(along); cornerA=corner; }
}
// Of the lines round this place, of the axes that `which` is 1 for, the two that cross furthest towards r. r lies between the sides that they step over, one to its left and one to its right,
// and is so much of the one and so much of the other. (Of every two that r lies between, the crossing is no nearer than the true one. So the nearest is it.)
// left and right: 1 for that axis and 0 for the others. way: on which side of r each axis lies. The step to the left goes way times its side, and the one to the right goes the other way
vec2 towards(vec2 r, vec4 which, out vec4 left, out vec4 right, out vec4 way){
  vec4 c=r.x*axisY-r.y*axisX;
  way=step(vec4(0.0),c)*2.0-1.0;
  c=abs(c);
  vec4 farL=0.5*axisWide+way*axisNear, farR=0.5*axisWide-way*axisNear, one=vec4(1.0,0.0,0.0,0.0);
  float best=1e18;
  vec2 much=vec2(0.0);
  left=one; right=one;
  for(int i=0;i<4;i++){
    if(dot(one,which)>0.5){
      float ci=dot(one,c);
      vec4 d=dot(one,way)*way*(dot(one,axisX)*axisY-dot(one,axisY)*axisX), good=which*step(1e-3*dot(one,axisLong)*axisLong,d);      // not the same axis, nor one that runs alongside
      vec4 here=mix(vec4(1e18),(c*dot(one,farL)+ci*farR)/max(d,vec4(1e-12)),good);
      float least=min(min(here.x,here.y),min(here.z,here.w));
      if(least<best){
        best=least;
        left=one;
        right=here.x<=least ? vec4(1.0,0.0,0.0,0.0) : here.y<=least ? vec4(0.0,1.0,0.0,0.0) : here.z<=least ? vec4(0.0,0.0,1.0,0.0) : vec4(0.0,0.0,0.0,1.0);
        much=vec2(dot(right,c),ci)/dot(right,d);
      }
    }
    one=one.wxyz;
  }
  return much;
}
vec2 sideOf(vec4 axis){ return vec2(dot(axis,axisX),dot(axis,axisY)); }
// Steps from this place's corner to the next, over one of its sides: `by` is 1 or -1 for that axis
void stepOver(vec4 by){
  cornerA+=vec2(dot(by.xy,axisX.xy),dot(by.xy,axisY.xy));
  cornerB+=vec2(dot(by.zw,axisX.zw),dot(by.zw,axisY.zw));
  axisNear+=by*axisWide;
}

// x: the point, on the ground's way up. grown: how large tiles of A and of B are now
Woven woven(vec2 x, vec2 grown, float longA, vec4 lieA, float longB, vec4 lieB, vec4 from2){
  spot=x/(grown.x+grown.y);
  axisX=vec4(0.0); axisY=vec4(0.0); axisNear=vec4(0.0); axisWide=vec4(0.0); axisLong=vec4(0.0);
  // Begin with the larger of the two alone, as if the other's tiles were too small to tell apart. That gets close to the right place at once
  bool bigB=grown.y>grown.x;
  float large=max(grown.x,grown.y), small=min(grown.x,grown.y);
  if(bigB) cornerAt(spot,true,longB,from2.zw,lieB); else cornerAt(spot,false,longA,from2.xy,lieA);
  vec2 c=spot;
  vec4 which=bigB ? vec4(0.0,0.0,1.0,1.0) : vec4(1.0,1.0,0.0,0.0), left, right, way;
  for(int turn=0;turn<4;turn++){
    vec2 corner=bigB ? cornerB : cornerA, free=(x-large*corner)/small, d=free-corner;
    c=free;
    towards(d,which,left,right,way);
    float wayL=dot(left,way), wayR=-dot(right,way);
    vec2 L=wayL*sideOf(left), R=wayR*sideOf(right);
    float pastL=dot(L,free-spot)-wayL*dot(left,axisNear)-0.5*dot(left,axisWide), pastR=dot(R,free-spot)-wayR*dot(right,axisNear)-0.5*dot(right,axisWide);
    if(pastL<=0.0 && pastR<=0.0) break;
    // the place nearest to `free` that is still this side of both lines
    vec2 onL=free-L*max(pastL,0.0)/dot(L,L), onR=free-R*max(pastR,0.0)/dot(R,R);
    if(dot(R,onL-free)+pastR<=1e-6) c=onL;
    else if(dot(L,onR-free)+pastL<=1e-6) c=onR;
    else { float D=cross2(L,R); c=free-vec2(pastL*R.y-pastR*L.y, L.x*pastR-R.x*pastL)/D; }
    vec2 rest=small*(free-c)/large;
    float D=cross2(R,L), X=cross2(R,rest)/D, Y=cross2(rest,L)/D;
    if(max(X,Y)<=1.0) break;
    stepOver(X>=Y ? wayL*left : wayR*right);
  }
  if(bigB) cornerAt(c,false,longA,from2.xy,lieA); else cornerAt(c,true,longB,from2.zw,lieB);

  vec4 size=grown.xxyy;
  float gl=1.0, gk=1.0, X=0.0, Y=0.0, wayL=1.0, wayR=1.0;
  for(int turn=0;turn<12;turn++){
    vec2 much=towards(x-grown.x*cornerA-grown.y*cornerB,vec4(1.0),left,right,way);
    gl=dot(left,size); gk=dot(right,size); X=much.x/gl; Y=much.y/gk; wayL=dot(left,way); wayR=-dot(right,way);
    if(max(X,Y)<=1.0) break;
    stepOver(X>=Y ? wayL*left : wayR*right);
  }
  Woven f=Woven(cornerA,cornerB,0.0,1e3,1e3,0.0,1e3);
  bool lA=left.x+left.y>0.5, kA=right.x+right.y>0.5;
  vec2 L=wayL*sideOf(left), R=wayR*sideOf(right);
  float longL=dot(left,axisLong), longR=dot(right,axisLong), area=abs(cross2(L,R))*gl*gk, hx=area/(gk*longR), hy=area/(gl*longL);       // how wide the piece is, either way
  f.thin=min(hx,hy);
  if(lA==kA) f.kind=lA ? 0.0 : 1.0;
  else {
    float dx=min(X,1.0-X)*hx, dy=min(Y,1.0-Y)*hy;       // how far from the sides along R, and from those along L
    // Near a side of A the strip shows A, going on from there, and near a side of B it shows B
    bool showA=lA ? dy<dx : dx<dy;
    f.kind=showA ? 2.0 : 3.0;
    f.seam=0.6*abs(dy-dx);
    if(showA==lA){ f.fold=abs(Y-0.5)*hy; f.slip=abs(dot(L,R))*gk/longL; if(Y>0.5){ if(kA) f.a+=R; else f.b+=R; } }
    else { f.fold=abs(X-0.5)*hx; f.slip=abs(dot(L,R))*gl/longR; if(X>0.5){ if(lA) f.a+=L; else f.b+=L; } }
  }
  return f;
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
  Woven f=woven(x,grown,uMove[1].z,lieA,uMove[4].x,lieB,uMove[5]);
  bool isA=f.kind<0.5 || abs(f.kind-2.0)<0.5;
  float shrunk=px*(isA ? length(lieA.xy)/grown.x : length(lieB.xy)/grown.y);
  // Four looks will do for a strip as thin as a hair, and nine for the smallest tiles. (Their textures are drawn for a pixel this large as it is. More looks took twice as long, and next to a picture
  // with sixteen of them everywhere it came out no nearer)
  s.crowding=max(min(0.8*px/f.thin,0.23)*step(1.5,f.kind), min(shrunk*(isA ? A.mat.w : B.mat.w),0.35));
  if(first && s.crowding>0.12) return false;
  s.w=t;
  // (Each by its own name. With the one that shows put into a variable first, as `fan` has it, this was a twentieth slower to draw)
  if(isA){ s.F=fields(A,uStyle[0],fold(A,onto(lieA,(x-grown.y*f.b)/grown.x)),shrunk,rad,1.0); s.style=uStyle[0]; }
  else { s.F=fields(B,uStyle[1],fold(B,onto(lieB,(x-grown.x*f.a)/grown.y)),shrunk,rad,1.0); s.style=uStyle[1]; }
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
// way the first runs, as an angle. uMove[5]: how long the edges are that shrink away, how strong the outlines are, and which way the second side of a face runs, seen along the first.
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
// Where in a room a face shows it, seen from the room's point that corner 0 of the lattice of such faces becomes, and with the first side of the face along x. on: the place in the lattice,
// a and b: the sides of the face on screen, long2: how long those are in the room, wide: how large the room is on the face. triangles: the face is two of them, with the second side along next
vec2 landed(vec2 on, vec2 a, vec2 b, vec2 long2, vec2 wide, bool triangles, vec2 next){
  vec2 sides, away, u=fract(on), q=cornered(u,a,b,sides,away), corner=floor(on)+step(0.5,u);
  if(!triangles) return corner*long2+sides*q*wide;
  // what shows is as far from the nearest side of the face, and as far along it, as it is in the room
  vec2 m=min(u,1.0-u)*vec2(length(a),length(b)), y=corner.x*vec2(long2.x,0.0)+corner.y*long2.y*next;
  float c=dot(a,b)/max(length(a)*length(b),1e-9)*sides.x*sides.y;
  if(away.x<away.y) return y+wide.x*vec2(sides.x*(m.x+c*m.y), sides.y*away.x);
  return y+wide.x*(sides.y*(m.y+c*m.x)*next+sides.x*away.y*vec2(next.y,-next.x));
}
// What the face of a small cube shows that stands across an axis, as in foldBlocks(). u: from cornered(), as a share of its side
Fold faceOf(vec2 u, float edge, float side, int axis){
  Fold f=plainFold();
  u=0.5-abs(fract(u)-0.5);
  if(u.x<u.y) u=u.yx;
  f.edge=edge;
  f.q=0.9306049*side*(0.5-u.yx);
  f.odd=axis==0 ? 1.0 : 0.0;
  f.tint=axis==2 ? 1.16 : axis==1 ? 0.46 : 0.86;
  return f;
}
bool tilt(vec2 p, float px, float rad, bool first, Layer A, Layer B, int styleA, inout Shown s){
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
    vec2 start=axis==0 ? from3.yz : axis==1 ? from3.zx : from3.xy, wide=uMove[6].xy*B.cam.w;     // while sides are still short of what they will be, the picture on the face is as much smaller
    vec2 y=uMove[3].zw+rot(-uMove[4].z)*landed(on-start,a,b,uMove[4].xy,wide,abs(uMove[5].z)>0.1,uMove[5].zw);
    s.F=fields(B,uStyle[1],fold(B,y),px*max(wide.x,wide.y),rad,1.0);
    s.style=uStyle[1];
  } else {
    if(uMove[6].z>0.0) unit=uMove[6].z;                    // the picture on them is in some other size
    s.F=fields(A,uStyle[styleA],faceOf(q/unit,edge*side/unit,side,axis),px*side/unit,rad,1.0);
    s.style=uStyle[styleA];
  }
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, uMove[5].y*line(edge,min(0.006,0.1*uMove[5].x),1.4*px,1.0)*smoothstep(2.0*px,7.0*px,min(thin,uMove[5].x)));      // the outline comes in as the new faces open
  return true;
}

// ---------- 12. Fan: one star of mirrors folds shut like a fan while another opens between its leaves ----------
// Most leaves are a pair of mirror images, left and right of their middle line. A's narrow, and what is in them slides into that line; B's come out of theirs. Where too few mirrors cross
// for that, or none at all, leaves are plain cuts of the picture, which narrow from both sides. All of them share one centre and always fill the whole turn. uMove[0]: the centre on screen,
// how far it is turned, and the share. uMove[1]: how many leaves A has and B has, and 1 if a leaf of B lies on the axis that all begins from, or 0 for one of A. uMove[2]: half the angle of
// a leaf now, of A and of B, and at rest. uMove[3] and [4], for A and for B: the centre in the layout, the direction of a mirror there, and 1 if a leaf's middle line is the other mirror;
// or the direction of the middle of the first leaf, and 2.
bool fan(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 d=p-uMove[0].xy;
  bool axisB=uMove[1].z>0.5;
  float r=length(d), a=uMove[2].x, b=uMove[2].y, at=(r>0.0 ? atan(d.y,d.x)-uMove[0].z : 0.0)+(axisB ? b : a);
  at-=2.0*PI*floor(at/(2.0*PI));
  float i=0.0, j=0.0, from=0.0, middle=0.0, half1=0.0, nextA=0.0, nextB=0.0, which=0.0;
  bool isB=false, wasB=false, wrapped=true;
  for(int k=0;k<40;k++){                                   // leaf after leaf from the axis on. Those of either kind are spread evenly between the others
    nextA=(axisB ? i+0.5 : i)/uMove[1].x; nextB=(axisB ? j : j+0.5)/uMove[1].y;
    wasB=isB; wrapped=k==0;
    isB=nextB<nextA;
    half1=isB ? b : a;
    middle=from+half1;
    from=middle+half1;
    if(isB){ which=j; j+=1.0; } else { which=i; i+=1.0; }
    if(at<=from) break;
  }
  nextA=(axisB ? i+0.5 : i)/uMove[1].x; nextB=(axisB ? j : j+0.5)/uMove[1].y;
  float off=abs(at-middle), narrow=2.0*r*min(a,b);
  bool other=isB!=(at<middle && !wrapped ? wasB : nextB<nextA);        // whether what lies past the nearer side is of the other kind. (Both sides of the first leaf are alike)
  float edge=r*sin(clamp(half1-off,0.0,0.5*PI));
  Layer L=A;
  if(isB) L=B;
  vec4 lie=isB ? uMove[4] : uMove[3];
  float whole=isB ? uMove[2].w : uMove[2].z, own=px*L.cam.w;
  s.crowding=max(other ? 0.45*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,narrow)) : 0.0, 0.5*px/max(2.0*r*half1,1e-6));
  if(first && s.crowding>0.12) return false;
  // the sides of a leaf keep what they show, and the middle line gives out more of it or takes it in
  float way=lie.z+(lie.w>1.5 ? 2.0*whole*which+at-middle : lie.w>0.5 ? half1-off : whole-half1+off);
  s.style=uStyle[0];
  if(isB) s.style=uStyle[1];
  s.F=fields(L,s.style,fold(L,lie.xy+r*L.cam.w*vec2(cos(way),sin(way))),own,rad,1.0);
  s.w=uMove[0].w;
  s.F.blend=1.0;
  if(other) s.F.dark=over(s.F.dark, 0.9*line(edge,min(0.006,0.08*narrow),1.4*px,1.0)*smoothstep(2.0*px,9.0*px,narrow));
  return true;
}

// ---------- 13. Pleat: a floor is folded into pleats along its walls, both ways, and another comes out from between them ----------
// Along either of two axes there are bands of A and bands of B by turns. A's narrow while B's widen, and what is in them slides into a mirror along their middle. Where a band of A crosses one of
// A is a tile of A, and the same goes for B. Where a band of A crosses one of B, either floor goes on from its nearest tile, as far as it is nearer than the other.
// uMove[0]: the middle of a tile of A on screen, which way the first axis runs, and the share. uMove[1] for the first axis and uMove[2] for the second: how wide a band of A is now on screen, and
// at rest in the layout, and the same for B. uMove[3]: for A along both axes and for B, 1 if there is a mirror along the middle, and 0 if a band just goes out of sight at its sides.
// uMove[4] and [5]: for A and for B the point in the layout in the middle of its first tile, and which way the first axis runs there.

// How far along an axis of its layout the floor shown at r is, seen from the middle of the first tile. w and rest: how wide a band is now and at rest, folds: as above. And how far past the band this is
vec2 along(float r, float both, float w, float rest, float folds, float zoom){
  float i=floor(r/both+0.5), x=r-i*both;
  float past=abs(x)-0.5*w;
  return vec2(i*rest+(folds>0.5 ? (x<0.0 ? -1.0 : 1.0)*(0.5*rest+past*zoom) : x*zoom), past);
}
bool pleat(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 d=p-uMove[0].xy, u=vec2(cos(uMove[0].z),sin(uMove[0].z)), r=vec2(dot(d,u),dot(d,vec2(-u.y,u.x)));
  vec2 both=vec2(uMove[1].x+uMove[1].z,uMove[2].x+uMove[2].z);
  vec2 ax=along(r.x,both.x,uMove[1].x,uMove[1].y,uMove[3].x,A.cam.w), ay=along(r.y,both.y,uMove[2].x,uMove[2].y,uMove[3].y,A.cam.w), past=vec2(ax.y,ay.y);
  vec2 bx=along(r.x-0.5*both.x,both.x,uMove[1].z,uMove[1].w,uMove[3].z,B.cam.w), by=along(r.y-0.5*both.y,both.y,uMove[2].z,uMove[2].w,uMove[3].w,B.cam.w);
  // past is above 0 in the bands of B, and says there how far the next tile of A is; and the other way round in those of A
  bool isB=past.x+past.y>0.0, strip=past.x*past.y<0.0;
  float edge=strip ? 0.7071*abs(past.x+past.y) : 1.0, narrow=min(min(uMove[1].x,uMove[1].z),min(uMove[2].x,uMove[2].z));
  Layer L=A;
  if(isB) L=B;
  vec4 lie=isB ? uMove[5] : uMove[4];
  vec2 y=isB ? vec2(bx.x,by.x) : vec2(ax.x,ay.x);
  float zoom=L.cam.w;
  s.crowding=0.45*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,narrow));
  if(first && s.crowding>0.12) return false;
  y=lie.xy+vec2(cos(lie.z)*y.x-sin(lie.z)*y.y, sin(lie.z)*y.x+cos(lie.z)*y.y);
  s.style=uStyle[0];
  if(isB) s.style=uStyle[1];
  s.F=fields(L,s.style,fold(L,y),px*zoom,rad,1.0);
  s.w=uMove[0].w;
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, 0.9*line(edge,min(0.006,0.08*narrow),1.4*px,1.0)*smoothstep(2.0*px,9.0*px,narrow));
  return true;
}

// ---------- 14. Collapse: whole directions of ribbons shrink to nothing, till what is left of a Penrose tiling is a room ----------
// A Penrose tiling has edges of five directions, and through it run ribbons of tiles, each with one direction of edge all along it. A ribbon can get narrower, as its edges get shorter, and
// close up in the end, and there is never a gap. Edges may swing round as well, as long as no two change places. So the tiles of one kind fold flat, along with the ribbons they
// are the crossings of, and open again as cells of the room, while the other three directions shrink away and bring those cells together from all over.
//
// Which tiles there are never changes. It is settled by five sets of parallel lines on the ground (de Bruijn's pentagrid): a place between the lines stands for a corner of the tiling, and
// crossing a line steps over an edge. The place where two lines cross stands for a tile.
// uMove[0]: the corner that all are counted from, on screen; the share; how far in the mirrors are that make the picture alike on every edge. uMove[1] and [2].x: where that corner's place is
// between the lines of each set. uMove[2].y: its number, by which edges are told apart. .z: how long an edge is on screen where a tile shows the picture in full size. .w: how strong new outlines
// are. uMove[3] to [5].xy: the five edges on screen. uMove[5].zw: which two are the sides of the tiles that become the room, plus 10 if it is minus that edge, and plus 100 once they show it.
// uMove[6]: the point of the room that the corner becomes, which way the first side runs there, and the angle to the second. uMove[7]: how long the sides are there, and how much smaller the room still is.

struct Tile {
  vec2 a;         // two of its sides, and how far along either the point is, from the corner with the lowest number
  vec2 b;
  vec2 u;
  float l;        // which directions those are
  float k;
  vec2 at;        // which lines of the two sets cross here
  float number;   // of that corner
};
vec2 edgeOf(int m){ return m==0 ? uMove[3].xy : m==1 ? uMove[3].zw : m==2 ? uMove[4].xy : m==3 ? uMove[4].zw : uMove[5].xy; }
Tile tileAt(vec2 r){
  vec2 v[5], g[5];
  float off[5], far[5], n[5], way[5];
  // About where on the ground this is: on average, going so far on the ground steps over so many edges of each kind
  mat2 M=mat2(0.0,0.0,0.0,0.0);
  vec2 q=r;
  for(int m=0;m<5;m++){
    float a=2.0*PI/5.0*float(m);
    g[m]=vec2(cos(a),sin(a));
    v[m]=edgeOf(m);
    off[m]=m<4 ? uMove[1][m] : uMove[2].x;
    q-=(0.5-off[m])*v[m];
    M[0]+=v[m]*g[m].x; M[1]+=v[m]*g[m].y;
  }
  vec2 c=vec2(M[1].y*q.x-M[1].x*q.y, M[0].x*q.y-M[0].y*q.x)/(M[0].x*M[1].y-M[0].y*M[1].x);
  // But the tiles that stay are most of the picture once the ribbons are narrow, and all of such a tile is a single place on the ground
  int one=int(mod(uMove[5].z,10.0)+0.5), two=int(mod(uMove[5].w,10.0)+0.5);
  float rest=1e18, D=g[one].x*g[two].y-g[one].y*g[two].x;
  for(int m=0;m<5;m++) if(m!=one && m!=two) rest=min(rest,length(v[m]));
  vec2 share=vec2(length(v[one]),length(v[two]));
  share/=share+1.6*rest;
  vec2 line=vec2(dot(c,g[one])-off[one],dot(c,g[two])-off[two]), whole=floor(line+0.5), past=line-whole;
  // So first of all, is it in the nearest one? Then there is no need to search
  vec2 lines=whole+vec2(off[one],off[two]), left=r;
  c=vec2(lines.x*g[two].y-lines.y*g[one].y, lines.y*g[one].x-lines.x*g[two].x)/D;
  float number=uMove[2].y;
  for(int m=0;m<5;m++){
    float k=m==one ? whole.x : m==two ? whole.y : ceil(dot(c,g[m])-off[m]);
    left-=k*v[m]; number+=k;
  }
  vec2 u=vec2(cross2(left,v[two]),cross2(v[one],left))/cross2(v[one],v[two]);
  if(min(u.x,u.y)>=0.0 && max(u.x,u.y)<=1.0) return Tile(v[one],v[two],u,float(one),float(two),whole,number);
  past=sign(past)*(max(abs(past)-0.5*share,0.0)/(1.0-share)+0.01*abs(past));
  past=whole+vec2(off[one],off[two])+past;
  c=vec2(past.x*g[two].y-past.y*g[one].y, past.y*g[one].x-past.x*g[two].x)/D;
  for(int m=0;m<5;m++){
    n[m]=ceil(dot(c,g[m])-off[m]);
    r-=n[m]*v[m];
  }
  Tile t=Tile(v[0],v[1],vec2(0.5),0.0,1.0,vec2(0.0),0.0);
  for(int turn=0;turn<16;turn++){
    // Seen from this corner, the point lies between two edges next to one another in the order they go round, whether they start here or not. On the ground the order is the same
    int l=0, k=0;
    for(int m=0;m<5;m++){
      way[m]=cross2(r,v[m])>=0.0 ? 1.0 : -1.0;
      far[m]=way[m]*(n[m]+off[m]-0.5)+0.5;
      if(way[m]*way[l]*cross2(v[m],v[l])>0.0) l=m;
      if(way[m]*way[k]*cross2(v[k],v[m])>0.0) k=m;
    }
    vec2 w=way[l]*g[l]-way[k]*g[k];
    // Of all pairs of lines round this place, the two that cross furthest that way: for each that has it in between, the crossing is no nearer than the true one
    float best=1e18;
    for(int i=0;i<5;i++) for(int j=0;j<5;j++){
      vec2 L=way[i]*g[i], R=-way[j]*g[j];
      float d=cross2(R,L);
      if(i==j || d<0.1) continue;
      float here=(cross2(R,w)*far[i]+cross2(w,L)*(1.0-far[j]))/d;
      if(here<best){ best=here; l=i; k=j; }
    }
    vec2 L=way[l]*v[l], R=-way[k]*v[k];
    float d=cross2(R,L), x=cross2(R,r)/d, y=cross2(r,L)/d;
    if(max(x,y)<=1.0 || turn==15){
      vec2 low=vec2(way[l]>0.0 ? 0.0 : -1.0, way[k]>0.0 ? -1.0 : 0.0);
      t=Tile(v[l],v[k],clamp(vec2(way[l]>0.0 ? x : 1.0-x, way[k]>0.0 ? 1.0-y : y),0.0,1.0),float(l),float(k),vec2(n[l],n[k])+low,n[0]+n[1]+n[2]+n[3]+n[4]+low.x+low.y+uMove[2].y);
      break;
    }
    if(x>=y){ n[l]+=way[l]; r-=L; } else { n[k]-=way[k]; r-=R; }
  }
  return t;
}
float stepped(float from, float to){ float x=clamp((uMove[0].w-from)/(to-from),0.0,1.0); return x*x*x*(x*(x*6.0-15.0)+10.0); }        // (which starts and ends without a push)
bool collapse(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  Tile t=tileAt(p-uMove[0].xy);
  vec2 sides, away, q=cornered(t.u,t.a,t.b,sides,away);
  float edge=min(away.x,away.y), thin=abs(cross2(t.a,t.b))/max(length(t.a),length(t.b)), unit=uMove[2].z, side=unit*A.cam.w, thinnest=1e3;
  for(int m=0;m<5;m++) for(int k=0;k<m;k++) thinnest=min(thinnest,abs(cross2(edgeOf(m),edgeOf(k)))/max(length(edgeOf(m)),length(edgeOf(k))));
  s.w=uMove[0].z;
  // (Four looks are enough for that here. And nobody can see ribbons a tenth of that wide)
  float ribbon=1e3;
  for(int m=0;m<5;m++) ribbon=min(ribbon,length(edgeOf(m)));
  s.crowding=smoothstep(0.05*px,0.3*px,ribbon)*max(min(0.5*px/thin,0.23), 0.23*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,thinnest)));
  if(first && s.crowding>0.12) return false;
  vec2 pair=mod(uMove[5].zw,10.0);
  bool open=uMove[5].z>99.0 && (t.l==pair.x && t.k==pair.y || t.l==pair.y && t.k==pair.x);
  if(open && STAGE==15){                           // (uMove[6].x: which kind of face, and uMove[7].x: how long the side of a cube is)
    float now=length(t.a);
    s.F=fields(B,uStyle[1],faceOf(q/now,edge*uMove[7].x/now,uMove[7].x,int(uMove[6].x+0.5)),px*uMove[7].x/now,rad,1.0);
    s.style=uStyle[1];
  } else if(open){
    bool same=t.l==pair.x;
    vec2 on=same ? t.at+t.u : (t.at+t.u).yx, a=same ? t.a : t.b, b=same ? t.b : t.a;
    if(mod(uMove[5].z,100.0)>9.0){ on.x=-on.x; a=-a; }
    if(uMove[5].w>9.0){ on.y=-on.y; b=-b; }
    vec2 wide=uMove[7].zw*B.cam.w, y=uMove[6].xy+rot(-uMove[6].z)*landed(on,a,b,uMove[7].xy,wide,abs(uMove[6].w-0.5*PI)>0.1,vec2(cos(uMove[6].w),sin(uMove[6].w)));
    s.F=fields(B,uStyle[1],fold(B,y),px*max(wide.x,wide.y),rad,1.0);
    s.style=uStyle[1];
  } else {
    // As foldPenrose() has it: a tile is two triangles with their tips at the corners in the middle, and pressed into one shape. Then c is its end with a number of its own
    const float HALF=0.589;
    vec2 n=t.u.y<=t.u.x ? vec2(1.0-t.u.x,t.u.y) : vec2(1.0-t.u.y,t.u.x), along=vec2(cos(HALF),sin(HALF)), v=vec2(0.0);
    if(t.number>-0.5) n=n.yx;                              // x: how near c this is, and y: how near the other end
    float come=1.0-stepped(0.0,0.45), swing=stepped(0.45,0.92), narrow=stepped(0.8,1.0);
    vec2 down=vec2(along.x,-along.y);
    if(come>0.0){
      // Not all edges are alike there, and an edge that gets shorter shows less and less, from either end. So first two mirrors come in, and then every edge is the same, there and back
      float tip=1.0-n.x-n.y, low=-0.5*along.y*come;
      if(n.y>tip){ float was=n.y; n.y=tip; tip=was; }
      n.x=min(n.x,tip+come);
      v=n.x*along+n.y*down;
      v.y=low+abs(v.y-low);
    } else {
      // Now what a tile shows goes by its nearest edge alone, how far along that and how far in. The mirrors across it still run as they did, and swing round to where they are in cornered()
      vec2 m=vec2(max(n.x,n.y),min(n.x,n.y));
      m.x=min(m.x,1.0-(1.0-swing)*m.y-m.x);
      m=vec2(max(m.x,m.y),min(m.x,m.y));
      float c=dot(t.a,t.b)/(length(t.a)*length(t.b))*sides.x*sides.y, much=stepped(0.45,0.8)*smoothstep(0.55,0.95,abs(c));
      m=vec2(m.x+much*c*m.y, m.y*mix(1.0,sqrt(max(1.0-c*c,0.0)),much));
      if(away.x>away.y) q=q.yx;
      m=mix(m,q/unit,narrow);
      v=m.x*along+m.y*mix(down,vec2(along.y,-along.x),swing);
    }
    float kind=abs(t.l-t.k);
    Fold f=plainFold();
    f.q=side*v;
    f.edge=edge*A.cam.w;
    f.odd=kind>1.5 && kind<3.5 ? 0.0 : 1.0;                // the thin tiles, and the thick
    f.tint=mix(1.10,0.80,f.odd);
    s.F=fields(A,uStyle[0],f,px*A.cam.w,rad,1.0);
    s.style=uStyle[0];
  }
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, uMove[2].w*line(edge,min(0.006,0.1*thin),1.4*px,1.0)*smoothstep(2.0*px,7.0*px,thin));
  return true;
}

// ---------- 16. Drift ----------
// The leaves of a star of mirrors, whose middle goes off until they are parallel. Everything is told from a point on one of its mirrors, x along that and y across.
// uMove[0]: that point on screen, which way the mirror runs, and the share. uMove[1]: one over how far off the middle is, half of how wide a leaf of A and one of B are as far off as
// that point, and how far off the middle was at first. uMove[2]: the star's middle in A, the way of the mirror in A, and half the angle of a whole leaf. uMove[3]: the point in B, the way there, and how far apart B's walls are
bool drift(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 d=rot(uMove[0].z)*(p-uMove[0].xy);
  float bent=uMove[1].x, half1=uMove[1].y, half2=uMove[1].z, pitch=2.0*(half1+half2), ahead=1.0+bent*d.x, z=bent*d.y/ahead;
  float grows=length(vec2(ahead,bent*d.y)), on=(bent*dot(d,d)+2.0*d.x)/(grows+1.0);       // how much further off this is than that point, as a share and as a length
  float at=bent<0.04 ? d.y/ahead*(1.0-z*z*(1.0/3.0-z*z*0.2)) : atan(bent*d.y,ahead)/bent;
  float k=floor(at/pitch+0.5), off=at-k*pitch, edge=abs(abs(off)-half2)*grows, narrow=2.0*grows*min(half1,half2);
  bool isB=abs(off)<half2;
  s.w=uMove[0].w;
  s.crowding=max(0.23*(1.0-smoothstep(px,2.0*px,edge))*(1.0-smoothstep(1.5*px,4.0*px,narrow))*smoothstep(0.05*px,0.3*px,narrow), 0.5*px/max(grows*pitch,1e-6));
  if(first && s.crowding>0.12) return false;
  if(isB){                                         // in the middle of every leaf stands a wall
    vec2 y=uMove[3].xy+rot(-uMove[3].z)*vec2(on*B.cam.w, k*uMove[3].w+off*grows*B.cam.w);
    s.style=uStyle[1];
    s.F=fields(B,uStyle[1],fold(B,y),px*B.cam.w,rad,1.0);
  } else {                                         // (a leaf stays as it is, and only shows less. The middle goes off without it)
    float j=k+(off>0.0 ? 0.5 : -0.5), past=at-j*pitch, turn=past*bent, low=sin(0.5*turn);
    vec2 v=vec2(uMove[1].w+on-(bent>0.0 ? 2.0*low*low*grows/bent : 0.0), past*grows*(abs(turn)>1e-3 ? sin(turn)/turn : 1.0));
    s.style=uStyle[0];
    s.F=fields(A,uStyle[0],fold(A,uMove[2].xy+rot(-uMove[2].z-2.0*j*uMove[2].w)*v*A.cam.w),px*A.cam.w,rad,1.0);
  }
  s.F.blend=1.0;
  s.F.dark=over(s.F.dark, 0.9*line(edge,min(0.006,0.08*narrow),1.4*px,1.0)*smoothstep(2.0*px,9.0*px,narrow));
  return true;
}

bool straight(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  if(STAGE==10) return weave(p,px,rad,first,A,B,s);
  if(STAGE==11) return tilt(p,px,rad,first,A,B,0,s);
  if(STAGE==12) return fan(p,px,rad,first,A,B,s);
  if(STAGE==13) return pleat(p,px,rad,first,A,B,s);
  if(STAGE==14) return collapse(p,px,rad,first,A,B,s);
  if(STAGE==16) return drift(p,px,rad,first,A,B,s);
  if(STAGE==15){                                   // into cubes: first one kind of their faces is all there is, and then the other two open up between those
    if(uMove[7].x>0.0) return collapse(p,px,rad,first,A,B,s);
    return tilt(p,px,rad,first,B,A,1,s);
  }
  return true;
}
