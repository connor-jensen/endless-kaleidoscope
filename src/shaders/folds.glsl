// ================= MIRRORS =================
// Each layout takes a point on screen (after the camera) and reflects it into the one real cell.

struct Fold {
  vec2 q;         // where in the cell the point landed: this is where the material is sampled
  vec2 back;      // the unfolded point handed to the scene underneath (exactly the input while the layout has not started to arrive)
  float edge;     // distance to the nearest mirror
  float order;    // 0 to 1: when a new material reaches this point. 0 on a mirror, 1 as far from every mirror as the cell
                  // allows, so the material enters along the mirror lines and the old one is left as a window in each cell
  float size;     // how large a small step on this side of the mirrors becomes in q. Mirrors never squash, so one number will do
  float backSize; // and in back
  float rimDist;  // distance to a ring of light, the edge of a bubble; large for layouts that have none
  float tint;     // brightness of this reflection, for layouts that shade alternate tiles
  float odd;      // 1 in tiles that are the other way about, or of the second kind, for layouts that set the two apart. 2 in a third kind
  vec4 traps;     // light caught by the fractal's folds, one channel per colour it glows in
};

Fold plainFold(){ return Fold(vec2(0.0), vec2(0.0), 1.0, 0.0, 1.0, 1.0, 1e3, 1.0, 0.0, vec4(0.0)); }

vec2 camFwd(Layer L, vec2 p){ return rot(L.cam.z)*(p*L.cam.w)+L.cam.xy; }
vec2 camInv(Layer L, vec2 y){ return (rot(-L.cam.z)*(y-L.cam.xy))/L.cam.w; }

// 0. Wedge: mirrors meeting at a point. The point starts far off screen and travels to the centre.
Fold foldWedge(Layer L, vec2 y){
  float h=PI/L.p0.x, D=L.p0.y;
  vec2 b=vec2(cos(0.5*h),sin(0.5*h));
  vec2 v=y+D*b;
  float r=length(v), a=atan(v.y,v.x);
  a=h-abs(mod(a,2.0*h)-h);
  vec2 q=r*vec2(cos(a),sin(a));
  Fold f=plainFold();
  f.q=q-D*b; f.back=f.q;
  f.edge=min(q.y, r*sin(h-a));
  f.order=1.0-abs(2.0*a/h-1.0);                  // by angle: the wedge has no size of its own
  return f;
}

// 1. Room: walls all round, three or four of them, repeating for ever. It starts huge with the screen in the middle of
//    one cell, so the walls close in together. Some rooms also have mirrors across the middle of each cell. Those act
//    only on the room's own material, never on the scene underneath, so they have no need to arrive.
//    Four walls can also stand closer one way than the other. Then only two mirrors cross each cell, not its diagonals.
Fold foldRoom(Layer L, vec2 y){
  float size=L.p0.x;
  bool four=L.p0.y>0.5, across=L.p0.z>0.5;
  Fold f=plainFold();
  if(four){
    float narrow=L.p0.w;                         // how near two of the walls are, as a share of the other two: 1 is a square
    vec2 shape=vec2(1.0,narrow);
    vec2 v=1.0-abs(fract(y/(size*shape)*0.5+0.25)*2.0-1.0);      // 0 to 1 between opposite walls
    vec2 u=(v-0.5)*shape, a=0.5*shape-abs(u), cells=floor(y/(size*shape)+0.5);
    f.odd=cells.x+cells.y;
    f.back=u*size;
    f.order=2.0*min(a.x,a.y)/narrow;
    f.edge=min(a.x,a.y)*size;
    if(across){
      f.odd+=step(u.x,0.0)+step(u.y,0.0);
      u=abs(u);
      f.edge=min(f.edge, min(u.x,u.y)*size);
      if(narrow>0.999){
        f.edge=min(f.edge, abs(u.x-u.y)*0.7071*size);
        if(u.x<u.y){ u=u.yx; f.odd+=1.0; }
      }
    }
    f.q=u*size;
    f.odd=mod(f.odd,2.0);
    return f;
  }
  // Three walls. h holds the distance to each, as a share of the triangle's height; inside, they always add up to 1.
  float tall=1.41421356*size;
  vec3 h=vec3(y.x, dot(y,vec2(-0.5,0.8660254)), dot(y,vec2(-0.5,-0.8660254)))/tall+1.0/3.0;
  vec2 k=floor(h.xy);                            // step to a nearby triangle (whole steps that cancel out), then reflect the rest of the way
  float odd=mod(k.x-k.y,3.0);
  k.x-=odd<1.5 ? odd : odd-3.0;
  vec3 v=h-vec3(k, -k.x-k.y);
  for(int i=0;i<10;i++){
    if(v.x<0.0) v=vec3(-v.x, v.y+v.x, v.z+v.x);
    else if(v.y<0.0) v=vec3(v.x+v.y, -v.y, v.z+v.y);
    else if(v.z<0.0) v=vec3(v.x+v.z, v.y+v.z, -v.z);
    else break;
    f.odd+=1.0;
  }
  f.back=tall*0.6666667*vec2(v.x-0.5*(v.y+v.z), 0.8660254*(v.y-v.z));
  float near=min(v.x,min(v.y,v.z));
  f.order=3.0*near;
  f.edge=near*tall;
  if(across){
    vec3 d=abs(vec3(v.x-v.y,v.y-v.z,v.z-v.x));
    f.edge=min(f.edge, min(d.x,min(d.y,d.z))*tall*0.5773503);
    if(v.x<v.y){ v.xy=v.yx; f.odd+=1.0; }
    if(v.y<v.z){ v.yz=v.zy; f.odd+=1.0; }
    if(v.x<v.y){ v.xy=v.yx; f.odd+=1.0; }
  }
  f.odd=mod(f.odd,2.0);
  f.q=tall*0.6666667*vec2(v.x-0.5*(v.y+v.z), 0.8660254*(v.y-v.z));
  return f;
}

// 2. Hyperbolic disc: two straight mirrors and a circular one. Any number of tiles can meet at a corner.
Fold foldDisc(Layer L, vec2 y){
  float R=L.p0.x, al=L.p0.w, HR=L.p1.x, HD=L.p1.y;
  vec2 c=L.p0.yz, walk=L.anim.xy;
  vec2 z=y/R+c;
  float r2=dot(z,z);
  float room=abs(1.0-r2);                        // tiles shrink in step with this, down to nothing on the disc's edge
  if(r2>1.0) z/=r2;                              // outside the disc is the disc turned inside out
  z=cdiv(z-walk, vec2(1.0,0.0)-cmul(vec2(walk.x,-walk.y),z));   // a pan, in hyperbolic space
  vec2 nrm=vec2(-sin(al),cos(al));
  vec2 cc=vec2(HD,0.0);
  float par=0.0;
  for(int i=0;i<32;i++){
    float moved=0.0;
    if(z.y<0.0){ z.y=-z.y; par+=1.0; moved=1.0; }
    float dn=dot(z,nrm);
    if(dn>0.0){ z-=2.0*dn*nrm; par+=1.0; moved=1.0; }
    vec2 dz=z-cc; float kk=dot(dz,dz);
    if(kk<HR*HR){ z=cc+dz*HR*HR/kk; par+=1.0; moved=1.0; }
    if(moved<0.5) break;
  }
  Fold f=plainFold();
  f.q=z; f.back=(z-c)*R;
  f.edge=min(min(z.y,-dot(z,nrm)), length(z-cc)-HR);
  f.order=clamp(f.edge/L.p1.w,0.0,1.0);
  f.size=(1.0-dot(z,z))/max(room*R,1e-6); f.backSize=f.size*R;
  f.tint=0.82+0.18*mod(par,2.0);
  return f;
}

// The logarithm of a complex number, and back. It unrolls circles round a point into straight lines, which is what makes spirals.
vec2 unrolled(vec2 z){ return vec2(0.5*log(dot(z,z)+1e-9), atan(z.y,z.x)); }
vec2 rolledUp(vec2 h){ return exp(h.x)*vec2(cos(h.y),sin(h.y)); }

// Square tiles of size 1, for layouts that unroll the plane first. u: the point there, in tiles, with the middle of the one it starts
// in at 0. size: how large a small step on screen is in tiles. at: where in that first tile the point lands, from its middle.
// flow slides them all along, and flip turns the first one round, for when it comes to rest the other way about.
Fold foldSquares(vec2 u, float flow, float flip, float size, out vec2 at){
  u+=0.5;
  u.x-=flow;
  vec2 q=1.0-abs(fract(u*0.5)*2.0-1.0);
  at=q-0.5;
  if(flip>0.5) at.x=-at.x;
  Fold f=plainFold();
  f.q=q; f.size=size;
  f.edge=min(min(q.x,q.y),min(1.0-q.x,1.0-q.y));
  f.order=1.0-2.0*max(abs(q.x-0.5),abs(q.y-0.5));
  return f;
}

// 3. Log spiral: an endless zoom. Its centre starts far away, where the map is the identity, and travels in.
Fold foldSpiral(Layer L, vec2 y){
  float Dc=L.p0.x;
  vec2 C=L.p1.xy, dir=L.p1.zw, ref=sqrt(Dc*Dc+0.2)*dir, off=y+Dc*dir, at;
  float away=max(length(off),1e-4);
  Fold f=foldSquares(cmul(C,unrolled(cdiv(off,ref))), L.p0.y, L.p0.z, length(C)/away, at);
  vec2 e=cdiv(at,C);                             // back out of the logarithm, so the tile it starts in is left exactly as it was
  f.back=cmul(ref,rolledUp(e))-Dc*dir; f.backSize=length(ref)*exp(e.x)/away;
  return f;
}

// 4. Fold-and-invert fractal. Each scene has its own number of folds, which sets how many lights it holds.
//    It has no material: it paints with the light its folds trap. Its mirrors cross in the middle of the screen, so
//    they cannot travel in from outside. It never arrives over another scene: the scene before it leaves instead.
Fold foldFractal(Layer L, vec2 y){
  float levels=L.p0.w; vec2 kc=L.p0.yz;
  vec2 zk=y*L.p0.x;
  float g1=0.0, g2=0.0, g3=0.0, m=9.0;
  for(int i=0;i<7;i++){
    if(float(i)>=levels) break;
    zk=abs(zk)/clamp(dot(zk,zk),0.12,4.0)-kc;
    float d=dot(zk,zk);
    g1+=exp(-9.0*abs(d-0.3));
    g2+=exp(-14.0*abs(zk.x));
    g3+=exp(-18.0*abs(zk.y+zk.x*0.4));
    m=min(m,d);
  }
  Fold f=plainFold();
  f.q=zk; f.back=y;
  float even=sqrt(7.0/levels);                   // fewer folds trap less light: make up for some of it
  g1*=even; g2*=even; g3*=even;
  f.traps=vec4(g1*g1*0.085, g2*0.3, g3*g3*0.13, exp(-30.0*m)*0.95);
  return f;
}

// 5. Ball of mirrors: three mirrors through the middle of a ball, drawn on the plane so that circles stay circles and
//    nothing is squashed. The middle of the screen is the nearest point of the ball, and its far side lies outside.
vec3 turned(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 ontoBall(vec2 z){ return vec3(2.0*z,1.0-dot(z,z))/(1.0+dot(z,z)); }
vec2 offBall(vec3 v){ return v.xy/(1.0+v.z); }
vec3 facing(vec2 d){ return vec3(d,sqrt(max(1.0-dot(d,d),0.0))); }

Fold foldBall(Layer L, vec2 y){
  float R=abs(L.p0.x), flip=sign(L.p0.x), near=L.p0.y, flatness=sqrt(1.0-near*near);
  vec3 m1=vec3(flatness,0.0,near);
  vec3 m2=vec3(flatness*cos(L.p0.z),flatness*sin(L.p0.z),near);
  vec3 m3=vec3(flatness*cos(L.p0.w),flatness*sin(L.p0.w),near);
  vec3 v=flip*turned(L.p1,ontoBall(y/R));
  vec3 lamp=flip*turned(L.p1,facing(L.anim.xy));      // goes through the same mirrors, so it ends up as this triangle sees it
  for(int i=0;i<16;i++){
    float d1=dot(v,m1); if(d1<0.0){ v-=2.0*d1*m1; lamp-=2.0*dot(lamp,m1)*m1; }
    float d2=dot(v,m2); if(d2<0.0){ v-=2.0*d2*m2; lamp-=2.0*dot(lamp,m2)*m2; }
    float d3=dot(v,m3); if(d3<0.0){ v-=2.0*d3*m3; lamp-=2.0*dot(lamp,m3)*m3; }
    if(min(d1,min(d2,d3))>=0.0) break;
  }
  Fold f=plainFold();
  f.q=offBall(v);
  vec2 b=offBall(flip*turned(vec4(-L.p1.xyz,L.p1.w),v));
  f.back=b*R;
  f.backSize=(1.0+dot(b,b))/(1.0+dot(y,y)/(R*R)); f.size=(1.0+dot(f.q,f.q))/(R*(1.0+dot(y,y)/(R*R)));
  float away=min(dot(v,m1),min(dot(v,m2),dot(v,m3)));
  f.edge=away*0.5*(1.0+dot(f.q,f.q));
  f.order=clamp(away/near,0.0,1.0);
  float lit=0.5+0.5*dot(lamp,facing(L.anim.zw));
  f.tint=0.7+0.42*smoothstep(0.1,1.0,lit);
  return f;
}

const float RIM=0.0114;                           // how wide the ring of light round a bubble is, in the real cell

// 6. Bubbles: round mirrors inside one round wall, each reflecting all the others, so there are bubbles in every bubble.
//    They only touch or stand apart, never cross, so the picture never tears. It starts huge, with the screen in the
//    open middle, and closes in from all round.
Fold foldBubbles(Layer L, vec2 y){
  float R=L.p0.x, turn=2.0*PI/L.p0.y;            // turn: the angle from one bubble of a ring to the next
  vec2 big=L.p0.zw, small=L.p1.xy;               // each ring of bubbles: how far out, and their radius
  float heart=L.p1.z;                            // radius of the bubble in the middle, 0 for none
  vec2 z=y/R;
  float grown=1.0/R;                             // how many times smaller this reflection is than the real cell
  float par=0.0;
  Fold f=plainFold();
  float edge=1.0;
  // The middle bubble acts only on the layout's own material, never on the scene underneath, so it has no need to arrive:
  // the first pass reflects without it, the second goes on from there with it.
  for(int pass=0;pass<2;pass++){
    float core=pass==0 ? 0.0 : heart;
    for(int i=0;i<24;i++){
      float r2=dot(z,z), r=sqrt(r2), a=r2>0.0 ? atan(z.y,z.x) : 0.0;
      if(r>1.0){ z/=r2; grown/=r2; par+=1.0; continue; }
      if(r<core){ float k=core*core/max(r2,1e-9); z*=k; grown*=k; par+=1.0; continue; }
      // the nearest bubble of each ring; the small ones sit between the big
      float a1=round(a/turn)*turn, a2=(floor(a/turn)+0.5)*turn;
      vec2 c1=big.x*vec2(cos(a1),sin(a1)), c2=small.x*vec2(cos(a2),sin(a2));
      vec2 d1=z-c1, d2=z-c2;
      float k1=dot(d1,d1), k2=dot(d2,d2);
      edge=min(min(1.0-r, core>0.0 ? r-core : 1.0), min(sqrt(k1)-big.y, sqrt(k2)-small.y));
      if(k1<big.y*big.y){ float k=big.y*big.y/max(k1,1e-9); z=c1+d1*k; grown*=k; par+=1.0; continue; }
      if(k2<small.y*small.y){ float k=small.y*small.y/max(k2,1e-9); z=c2+d2*k; grown*=k; par+=1.0; continue; }
      break;
    }
    if(pass==0){ f.back=z*R; f.backSize=grown*R; f.order=clamp(edge/L.p1.w,0.0,1.0); }
  }
  // straight mirrors through the middle, also only for its own material
  float r=length(z), a=r>0.0 ? atan(z.y,z.x) : 0.0;
  a=abs(mod(a+0.5*turn,turn)-0.5*turn);
  f.q=r*vec2(cos(a),sin(a)); f.size=grown;
  f.edge=max(edge,0.0);
  // every other reflection is brighter, so bubbles stand out from what they float in, and each has a ring of light
  f.tint=0.68+0.4*mod(par,2.0);
  f.rimDist=f.edge;
  return f;
}

// 7. Gasket: a ring of round mirrors inside one round wall, every one of them touching its neighbours and the wall. What
//    shows is discs too: one in the middle, one in each gap round the ring, and in every reflection more of them, all
//    touching, down to nothing. Each is tiled like the hyperbolic disc above, with a piece whose corners lie on its edge.
//    It starts huge, with the screen in the open middle of the ring, and closes in from all round.
Fold foldGasket(Layer L, vec2 y){
  float R=L.p0.x, gap=PI/L.p0.y, r=L.p0.z, far=1.0-r;     // the ring: half the angle from one mirror to the next, their radius, how far out they are
  float c=cos(gap), t=tan(gap);
  vec2 walk=L.anim.xy;
  // The walk is a pan in hyperbolic space, as in the disc. The wall stays, the mirrors on one side shrink and the others grow.
  vec2 z=y/R, den=vec2(1.0,0.0)-cmul(vec2(walk.x,-walk.y),z), turn=cdiv(vec2(1.0-dot(walk,walk),0.0), cmul(den,den))/R;
  z=cdiv(z-walk,den);
  mat2 J=mat2(turn,vec2(-turn.y,turn.x));                  // what a small step on screen becomes here: a turn, a size, maybe a flip
  vec2 G=2.0*cdiv(walk,vec2(den.x,-den.y))/R;              // the slope, on screen, of the logarithm of that size
  vec2 next=vec2(cos(2.0*gap),sin(2.0*gap));               // from one mirror of the ring to the next
  for(int i=0;i<32;i++){
    vec2 at=vec2(0.0);
    float k=1.0, r2=dot(z,z);
    if(r2<=1.0){                                           // inside the wall: the nearest mirror of the ring
      vec2 up=vec2(z.x,abs(z.y)), e=vec2(1.0,0.0), to=e;   // half of them will do, as the other half mirrors it
      for(int j=0;j<3;j++){ e=cmul(e,next); if(dot(up,e)>dot(up,to)) to=e; }
      at=far*vec2(to.x, z.y<0.0 ? -to.y : to.y); k=r*r;
    }
    vec2 d=z-at;
    float d2=max(dot(d,d),1e-12);
    if(r2<=1.0 && d2>=k) break;
    vec2 n=d/sqrt(d2), row=n*J;
    G-=2.0/sqrt(d2)*row;
    J=(J-2.0*mat2(n*row.x,n*row.y))*(k/d2);
    z=at+d*k/d2;
  }
  Fold f=plainFold();
  f.back=z*R; f.backSize=length(J[0])*R;

  // There are two kinds of real piece, one in the middle of the ring and one in each gap outside it. Move either to the middle
  // of a disc of radius 1, where all its sides are alike.
  float corners=L.p0.y, mid=far*c;
  vec2 u;
  if(dot(z,z)<mid*mid){ u=z/mid; J=J*(1.0/mid); }
  else {
    float a=(floor(atan(z.y,z.x)/(2.0*gap))+0.5)*2.0*gap;
    vec2 e=vec2(cos(a),-sin(a));
    u=(cmul(z,e)-vec2(1.0/c,0.0))/t;
    float b=0.57735027/tan(0.25*PI+0.5*gap); b=(b-1.0)/(b+1.0);      // how far to pan so that its three sides come out alike
    vec2 q=vec2(1.0,0.0)-b*u, D=cmul(cdiv(vec2(1.0-b*b,0.0),cmul(q,q)),e)/t;
    G+=2.0*b*cdiv(vec2(1.0,0.0),vec2(q.x,-q.y))*mat2(e,vec2(-e.y,e.x))/t*J;
    J=mat2(D,vec2(-D.y,D.x))*J;
    u=cdiv(u-vec2(b,0.0),q);
    corners=3.0;
  }
  f.size=length(J[0]);
  float room=max(1.0-dot(u,u),1e-6);
  // Where this is in its disc, as seen on screen: 0 in the middle, 1 at the edge. (More in the one that holds everything far away.)
  vec2 lean=(2.0*u/room*J+G)*(0.5*room/f.size);
  lean/=max(1.0,dot(lean,lean));
  // straight mirrors through the middle of the piece, only for its own material
  float h=PI/corners, l=length(u), a=l>0.0 ? atan(u.y,u.x) : 0.0;
  a=abs(mod(a+h,2.0*h)-h);
  f.q=l*vec2(cos(a),sin(a));
  f.edge=max(length(f.q-vec2(1.0/cos(h),0.0))-tan(h),0.0);
  f.order=clamp(f.edge*cos(h)/(1.0-sin(h)),0.0,1.0);
  f.tint=0.56+0.62*max(dot(facing(lean),facing(L.anim.zw)),0.0);     // each disc is lit as a ball, so they stand apart down to the smallest
  return f;
}

// Strips tiled like the hyperbolic disc, unrolled: each 2 wide and endless along x, lying side by side for ever. w: the point, in
// strips. mirrors: as the disc has them in p1. inStep: how far apart the mirrors are that cross a strip squarely.
// back: where the point lands in the first tile, in strips. size and backSize are for a small step in w.
Fold foldStrips(vec2 w, float al, vec4 mirrors, float inStep, float slant, out vec2 back){
  float HR=mirrors.x, HD=mirrors.y, par=0.0;
  vec2 tilt=vec2(cos(slant),sin(slant)), nrm=vec2(-sin(al),cos(al));
  // strips lie side by side, each the mirror image of the next
  float strip=floor(0.5*(w.y+1.0));
  w.y-=2.0*strip;
  if(mod(strip,2.0)>0.5){ w.y=-w.y; par+=1.0; }
  float across=sin(0.5*PI*clamp(1.0-abs(w.y),0.0,1.0));      // tiles shrink in step with this, down to nothing on a strip's edges
  // mirrors that cross the strip squarely, at even steps: these take any point, however far along, back to the first step
  float along=floor(w.x/inStep);
  w.x-=inStep*along;
  if(mod(along,2.0)>0.5){ w.x=inStep-w.x; par+=1.0; }
  // roll the strip up into the disc, and fold on there
  vec2 a=0.5*PI*w;
  float grow=exp(a.x), shrunk=1.0/grow;
  vec2 z=vec2(0.5*(grow-shrunk),sin(a.y))/(0.5*(grow+shrunk)+cos(a.y));
  z=cmul(z,tilt);
  vec2 cc=vec2(HD,0.0);
  for(int i=0;i<32;i++){
    float moved=0.0;
    if(z.y<0.0){ z.y=-z.y; par+=1.0; moved=1.0; }
    float dn=dot(z,nrm);
    if(dn>0.0){ z-=2.0*dn*nrm; par+=1.0; moved=1.0; }
    vec2 dz=z-cc; float kk=dot(dz,dz);
    if(kk<HR*HR){ z=cc+dz*HR*HR/kk; par+=1.0; moved=1.0; }
    if(moved<0.5) break;
  }
  Fold f=plainFold();
  f.q=z;
  f.edge=min(min(z.y,-dot(z,nrm)), length(z-cc)-HR);
  f.order=clamp(f.edge/mirrors.w,0.0,1.0)*smoothstep(0.0,0.10,across);       // each edge counts as a mirror line, so a new material enters along it too
  // and unroll what is left
  vec2 u=cmul(z,vec2(tilt.x,-tilt.y));
  float uu=dot(u,u);
  back=vec2(0.5*log((1.0+uu+2.0*u.x)/(1.0+uu-2.0*u.x)), atan(2.0*u.y,1.0-uu))/(0.5*PI);
  f.size=0.25*PI*(1.0-uu)/max(across,1e-6); f.backSize=cos(0.5*PI*back.y)/max(across,1e-6);
  f.tint=0.82+0.18*mod(par,2.0);
  return f;
}

// 8. Band: the disc's kind of tiling, unrolled into an endless strip that slides along itself. Its tiles are largest along the
//    middle and shrink to nothing at both edges, and beyond each edge lies the same strip again, mirrored. It starts so
//    large that one tile covers the screen.
Fold foldBand(Layer L, vec2 y){
  float R=abs(L.p0.x);
  vec2 b;
  Fold f=foldStrips(y/R+L.p0.yz, L.p0.w, L.p1, L.anim.y, L.anim.z, b);
  f.back=(b-vec2(L.anim.x,L.p0.z))*R;
  if(L.p0.x<0.0) f.back.x=-f.back.x;
  f.size/=R;
  return f;
}

// 9. Twin eyes: a spiral with two centres. Its arms wind out of one eye and into the other. The eyes start far off, one on either
//    side, and close in together.
Fold foldTwins(Layer L, vec2 y){
  float apart=L.p0.x;                            // half the way from one eye to the other
  vec2 C=L.p1.xy, one=vec2(1.0,0.0), z=y/apart, at;
  float size=2.0*length(C)/(apart*max(length(one-z)*length(one+z),1e-5));
  Fold f=foldSquares(cmul(C,unrolled(cdiv(one-z,one+z))), L.p0.y, L.p0.z, size, at);
  vec2 e=rolledUp(cdiv(at,C)), o=one+e;
  f.back=apart*cdiv(one-e,o);
  f.backSize=size*2.0*apart*length(e)/(dot(o,o)*length(C));
  return f;
}

// 10. Coil: the band, wound round a point. A strip closes up into a ring with smaller rings inside it, or winds inwards as a spiral,
//     or runs straight into the point, so that strips share out the plane like slices. The point starts far away, as the spiral's does.
Fold foldCoil(Layer L, vec2 y){
  float D=abs(L.p0.x), ref=sqrt(D*D+0.2), slant=L.anim.y<0.0 ? L.p0.w : 0.0;
  vec2 K=L.anim.xw, off=y+vec2(D,0.0), b;        // K: how the plane is turned and drawn together as it is unrolled
  float wound=length(K)/max(length(off),1e-5);
  Fold f=foldStrips(cmul(K,unrolled(off/ref))+L.p0.yz, L.p0.w, L.p1, abs(L.anim.y), slant, b);
  b-=vec2(L.anim.z,L.p0.z);
  if(L.p0.x<0.0) b.x=-b.x;
  b=cdiv(b,K);
  f.back=ref*rolledUp(b)-vec2(D,0.0);
  f.size*=wound; f.backSize*=wound*ref*exp(b.x)/length(K);
  return f;
}

// 11. Coast: a closed chain of round mirrors, each touching the next, big and small by turns. Their reflections crowd up to a line
//     that is crinkled however closely one looks, like a coast, with one picture inside it and another outside. It starts huge,
//     with the screen inside the chain, and closes in from all round.
Fold foldCoast(Layer L, vec2 y){
  float R=L.p0.x, turn=2.0*PI/L.p0.y, rA=L.p0.z, far=L.p1.x, rB=L.p1.y;        // one kind lies 1 from the middle, the other `far`
  vec2 walk=L.anim.xy, z=y/R, den=vec2(1.0,0.0)-cmul(vec2(walk.x,-walk.y),z);    // the same pan as the gasket's
  float grown=(1.0-dot(walk,walk))/max(dot(den,den),1e-9)/R, edge=1.0;
  z=cdiv(z-walk,den);
  for(int i=0;i<40;i++){
    float a=atan(z.y,z.x), a1=round(a/turn)*turn, a2=(floor(a/turn)+0.5)*turn;
    vec2 cA=vec2(cos(a1),sin(a1)), cB=far*vec2(cos(a2),sin(a2)), dA=z-cA, dB=z-cB;
    float kA=dot(dA,dA), kB=dot(dB,dB);
    edge=max(min(sqrt(kA)-rA,sqrt(kB)-rB),0.0);
    if(kA<rA*rA){ float g=rA*rA/max(kA,1e-9); z=cA+dA*g; grown*=g; continue; }
    if(kB<rB*rB){ float g=rB*rB/max(kB,1e-9); z=cB+dB*g; grown*=g; continue; }
    break;
  }
  Fold f=plainFold();
  f.back=z*R; f.backSize=grown*R;
  // straight mirrors through the middle, only for its own material
  float r=length(z), a=r>0.0 ? atan(z.y,z.x) : 0.0;
  a=abs(mod(a+0.5*turn,turn)-0.5*turn);
  vec2 v=r*vec2(cos(a),sin(a)), between=far*vec2(cos(0.5*turn),sin(0.5*turn))-vec2(1.0,0.0);
  bool outside=between.x*v.y-between.y*(v.x-1.0)<0.0;
  if(outside){ float g=1.0/(r*r); v*=g; grown*=g; edge*=min(g,1.0); }          // the sea is turned inside out, so it has an end
  f.q=v; f.size=grown; f.edge=edge;
  f.order=clamp(edge/L.p1.w,0.0,1.0);
  f.tint=outside ? 0.6 : 1.06;
  return f;
}

// Mirrors through a point, `n` of them, one along `turn`. v: the way from the point to here, and then to its reflection. Returns the distance to the nearest
float rosetteFold(inout vec2 v, float n, float turn){
  float h=PI/n, r=length(v), a=r>0.0 ? atan(v.y,v.x)-turn : 0.0;
  a=abs(mod(a+h,2.0*h)-h);
  v=r*vec2(cos(a),sin(a));
  return min(v.y, r*sin(h-a));
}

// 12. Moons: a kaleidoscope in every reflection of another one, with any number of points, so that a star of seven can sit in a
//     square room. The outer layout, a wedge or a room, arrives as it always does. The inner ones act only on the layout's own
//     material, never on the scene underneath, so they have no need to.
Fold foldMoons(Layer L, vec2 y){
  Fold f;
  vec2 v;
  if(L.p1.x<0.5){                                // a wedge, with a ring of moons round its middle, and maybe smaller ones round those
    f=foldWedge(L,y);
    float h=PI/L.p0.x, h2=PI/L.p1.y;
    v=f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h))-L.p1.z*vec2(cos(h),sin(h));
    f.edge=min(f.edge,rosetteFold(v,L.p1.y,h+PI));
    if(L.anim.x>0.5){
      v-=L.anim.y*vec2(cos(h2),sin(h2));
      f.edge=min(f.edge,rosetteFold(v,L.anim.x,h2+PI));
    }
  } else {                                       // a room, with one in the middle of every cell
    f=foldRoom(L,y);
    v=f.back;
    f.edge=min(f.edge,rosetteFold(v,L.p1.y,L.p1.w));
  }
  f.q=v;
  return f;
}

// 13. Eye rows: the twin eyes many times over. Eyes stand in rows across the whole plane, and arms run from each into the four round
//     it. The map is one whose logarithm has an eye wherever the function is nothing or endless. It starts huge, with the screen on
//     the way from one eye to the next.
vec2 csin(vec2 z){ return vec2(sin(z.x)*cosh(z.y), cos(z.x)*sinh(z.y)); }
vec2 ccos(vec2 z){ return vec2(cos(z.x)*cosh(z.y), -sin(z.x)*sinh(z.y)); }
const float NOME=0.0432139;                      // exp(-PI): makes the pattern repeat on a square
vec2 eyed(vec2 z, out vec2 slope){               // and the slope of its logarithm
  z-=floor(z/PI+0.5)*PI;
  vec2 a=csin(z)-NOME*NOME*csin(3.0*z), b=vec2(1.0,0.0)+2.0*NOME*ccos(2.0*z);
  slope=cdiv(ccos(z)-3.0*NOME*NOME*ccos(3.0*z),a)+cdiv(4.0*NOME*csin(2.0*z),b);
  return cdiv(a,b);
}
Fold foldEyeRows(Layer L, vec2 y){
  float R=L.p0.x;
  vec2 C=L.p1.xy, home=vec2(0.25*PI), s0, s, at, f0=eyed(home,s0), z=eyed(home+y/R,s);
  float size=length(C)*length(s)/R;
  Fold f=foldSquares(cmul(C,unrolled(cdiv(z,f0))), L.p0.y, L.p0.z, size, at);
  // The way back has no formula, but a few steps downhill from the middle of the first tile find it exactly.
  vec2 goal=cdiv(at,C), x=home+cdiv(goal,s0), s1=s0;
  for(int i=0;i<5;i++) x-=cdiv(unrolled(cdiv(eyed(x,s1),f0))-goal, s1);
  f.back=(x-home)*R; f.backSize=size*R/(length(C)*length(s1));
  return f;
}

// 14. Inside out: a room turned inside out round a point. All the room's far cells crowd round it, and its near ones are large and lie
//     outside. The point starts far away, where the turning changes nothing, and travels in as the room closes.
Fold foldInsideOut(Layer L, vec2 y){
  float D=L.p1.x, ref=sqrt(D*D+0.6);             // how large a circle it is turned round. With a smaller one, the near cells would show the scene beneath far too large
  vec2 off=y+vec2(D,0.0);
  float oo=max(dot(off,off),1e-9);
  Fold f=foldRoom(L, vec2(ref,0.0)-ref*ref*vec2(off.x,-off.y)/oo);
  vec2 left=vec2(ref,0.0)-f.back;
  float ll=max(dot(left,left),1e-9);
  f.back=ref*ref*vec2(left.x,-left.y)/ll-vec2(D,0.0);
  f.size=ref*ref/oo; f.backSize=f.size*ref*ref/ll;
  return f;
}

// 15. Origami: a wedge, folded over again and again like paper, each crease nearer than the last. Only the wedge acts on the scene
//     underneath, so only it has to arrive.
Fold foldOrigami(Layer L, vec2 y){
  Fold f=foldWedge(L,y);
  float h=PI/L.p0.x, next=L.p1.y;
  vec2 v=f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h));
  for(int i=0;i<8;i++){
    if(float(i)>=L.p1.x) break;
    f.edge=min(f.edge,abs(v.x));
    v.x=abs(v.x)-next;
    v=rot(L.p1.z)*v;
    next*=L.p1.w;
  }
  f.q=v;
  return f;
}

// 16. Portholes: a room with a round mirror wherever its walls cross. Looking into one shows ring within ring, each a reflection of
//     the room outside, smaller and smaller towards its middle: there are two mirrors to every porthole, its rim and one further
//     out that only it can see. It starts huge, with the screen in the open middle of a cell, and closes in from all round.
// d: the way from the middle of a porthole of radius rim to here, inside it. Comes back as the point outside that shows there.
float throughPorthole(inout vec2 d, float rim, float depth, inout float par){
  float far=max(length(d),1e-6), deep=log(rim/far), beyond=depth-abs(mod(deep,2.0*depth)-depth), g=rim*exp(beyond)/far;
  par+=floor(deep/depth)+1.0;
  d*=g;
  return g;
}
Fold foldPortholes(Layer L, vec2 y){
  float R=L.p0.x, rim=L.p0.z, depth=L.p0.w, heart=L.p1.x, grown=1.0/R, par=0.0, edge=1.0, ring=1.0;
  bool four=L.p0.y>0.5;
  Layer room=L;
  room.p0=four ? vec4(1.0,1.0,0.0,1.0) : vec4(0.61237244,0.0,0.0,1.0);       // either way the walls cross 1 apart
  vec2 z=y/R;
  Fold f=plainFold();
  // As with the bubbles, the porthole in the middle acts only on the layout's own material, so the first pass goes without it.
  for(int pass=0;pass<2;pass++){
    for(int i=0;i<7;i++){
      Fold walls=foldRoom(room,z);
      z=walls.back;
      float a=z.x==0.0 && z.y==0.0 ? 0.0 : atan(z.y,z.x), to=four ? (floor(a/(0.5*PI))+0.5)*0.5*PI : round(a/(2.0*PI/3.0))*2.0*PI/3.0;
      vec2 corner=(four ? 0.70710678 : 0.57735027)*vec2(cos(to),sin(to)), d=z-corner;
      float k=length(d), m=length(z);
      ring=min(k-rim, pass==1 && heart>0.0 ? m-heart : 1.0);
      edge=min(walls.edge,ring);
      if(k<rim){ grown*=throughPorthole(d,rim,depth,par); z=corner+d; continue; }
      if(pass==1 && m<heart){ grown*=throughPorthole(z,heart,L.p1.y,par); continue; }
      break;
    }
    if(pass==0){ f.back=z*R; f.backSize=grown*R; f.order=clamp(edge/L.p1.z,0.0,1.0); }
  }
  f.q=z; f.size=grown;
  rosetteFold(f.q, four ? 4.0 : 3.0, 0.0);       // straight mirrors across each cell, also only for its own material
  f.edge=max(edge,0.0); f.rimDist=max(ring,0.0);
  f.tint=0.74+0.32*mod(par,2.0);
  return f;
}

// 17. Interlock: tiles with curved edges that lock together, and turn about one another where mirrors would reflect. It is a room
//     underneath. The plane is slid about by waves that share the room's turns but not its mirrors, which bends every wall into an S,
//     and the picture in each tile is turned a little, all the same way round. Neighbours still agree all along the edge between
//     them, so nothing tears. It arrives as a plain room, whose walls bend once they are on screen.
//     Bending and turning are what stretches the picture here: see INTERLOCKS in scenes.js for how far they may go.
vec2 bent(vec2 y, float size, bool four, bool across, float bend){
  vec2 slide=vec2(0.0);
  if(four){                                      // the waves repeat with the tiles, and stand still at every point the tiles turn about
    float wave=across ? size/(2.0*PI) : size/PI;
    vec2 v=across ? y : y-0.5*size;
    slide=wave*vec2(-sin(v.y/wave),sin(v.x/wave));
  } else {
    float tall=1.41421356*size, wave=tall*(across ? 1.0 : 1.7320508)/(2.0*PI);
    vec2 v=y-vec2(0.6666667*tall,0.0);
    for(int i=0;i<3;i++){
      float a=float(i)*2.0*PI/3.0+(across ? 0.0 : PI/6.0);
      vec2 d=vec2(cos(a),sin(a));
      slide+=0.8*wave*sin(dot(v,d)/wave)*vec2(-d.y,d.x);
    }
  }
  return y+bend*slide;
}
Fold foldInterlock(Layer L, vec2 y){
  float size=L.p0.x, bend=L.p1.x;
  bool four=L.p0.y>0.5, across=L.p0.z>0.5;
  Fold f=foldRoom(L,bent(y,size,four,across,bend));
  // Turn the picture in this tile: most in the middle, and not at all at its edges. inside goes from 0 there to 1.
  vec2 q=f.q/size, mid=vec2(0.0);
  float inside;
  if(four && across){ inside=q.y*(0.5-q.x)*(q.x-q.y)/0.00444; mid=vec2(0.3536,0.1464); }
  else if(four) inside=cos(PI*q.x)*cos(PI*q.y);
  else {
    q/=1.41421356;                               // how far from each wall, as shares of the triangle's height: they add up to 1
    vec3 v=vec3(q.x, dot(q,vec2(-0.5,0.8660254)), dot(q,vec2(-0.5,-0.8660254)))+1.0/3.0;
    if(across){ inside=v.z*(v.x-v.y)*(v.y-v.z)/0.00545; mid=1.41421356*vec2(0.2113,0.1220); }
    else inside=27.0*v.x*v.y*v.z;
  }
  f.q=size*(mid+rot((1.0-2.0*f.odd)*L.p1.y*inside)*(f.q/size-mid));
  // The scene beneath goes by the walls alone. Undo the bending, a step closer each time, so that it lies still and unbent in the first cell.
  vec2 home=f.back;
  for(int i=0;i<10;i++) f.back+=home-bent(f.back,size,four,across,bend);
  f.tint=mix(1.06,0.82,f.odd);
  return f;
}

// 18. Penrose: a tiling of two shapes that goes on for ever and never repeats. It has no mirrors, but every edge of one tile fits every
//     like edge of another, and the picture on a tile is made to be the same along all of them. It lies in a wedge of five, the one
//     kind of mirrors it agrees with, and only the wedge acts on the scene underneath.
bool sameSide(vec2 p, vec2 q, vec2 a, vec2 b){   // of the line from a to b
  vec2 e=b-a, v=p-a, w=q-a;
  return (e.x*v.y-e.y*v.x)*(e.x*w.y-e.y*w.x)>0.0;
}
Fold foldPenrose(Layer L, vec2 y){
  const float GOLD=0.61803399, HALF=0.589;       // HALF: half the angle at the tip of the one triangle that halves of both tiles are pressed into, which stretches neither by much more than 2
  Fold f=foldWedge(L,y);
  float h=PI/5.0, reach=L.p1.x, kind=0.0;
  vec2 v=(f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h)))/reach;
  // Start from one triangle that fills the wedge, and cut it into smaller ones of two kinds over and over, keeping the one this point is in.
  // Each is half a tile, with its tip at a. The side from b to c is where it meets its other half.
  vec2 a=vec2(0.0), b=vec2(1.0,0.0), c=vec2(cos(h),sin(h)), was;
  for(int i=0;i<8;i++){
    was=a;
    if(kind<0.5){
      vec2 p=mix(a,b,GOLD);
      if(sameSide(v,b,c,p)){ a=c; c=b; b=p; }
      else { a=p; b=c; c=was; kind=1.0; }
    } else {
      vec2 p=mix(b,a,GOLD), q=mix(b,c,GOLD);
      if(sameSide(v,c,a,q)){ a=q; b=c; c=was; }
      else if(sameSide(v,b,q,p)){ a=p; c=b; b=q; }
      else { a=q; b=p; c=was; kind=0.0; }
    }
  }
  vec2 ab=b-a, ac=c-a, w=v-a;
  float area=ab.x*ac.y-ab.y*ac.x, side=length(ab)*reach;
  float nb=(w.x*ac.y-w.y*ac.x)/area, nc=(ab.x*w.y-ab.y*w.x)/area, na=1.0-nb-nc;      // how near each corner this is: 1 at it, 0 on the side across
  f.edge=min(nb,nc)*abs(area)/length(ab)*reach;
  if(na<nb) nb=na;                               // tiles may lie head to tail along this side, so its two ends are alike
  f.q=side*vec2(cos(HALF)*(nb+nc),sin(HALF)*(nc-nb));
  f.odd=kind;
  f.tint=mix(1.10,0.80,kind);
  return f;
}

const float ROOMY=0.35;                           // how much room there is in the pieces of a polygon, against how far its sides are from its middle: see foldPolygon

// 19. Twelvefold: squares and triangles with sides of one length, in wheels of twelve, and wheels of wheels, that never repeat. Every side is
//     a mirror, and so are the lines from the middle of a tile to its corners and to the middles of its sides. That makes one fold for
//     tiles with any number of sides, with no stretching at all: what is kept is only how far in from the nearest side this is, and how
//     far along. It lies in a wedge of six, and only the wedge acts on the scene underneath.
Fold foldTwelvefold(Layer L, vec2 y){
  const float K=3.7320508, A=1.8660254, S=0.8660254;       // K: how much larger the tiles of each step are. A: from the middle of a wheel to its rim. S: the height of a triangle
  Fold f=foldWedge(L,y);
  float h=PI/L.p0.x, tile=L.p1.w, whole=L.p1.x, n=L.p1.y, shift=L.anim.x;
  vec2 p=(f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h)))/(tile*pow(K,n-1.0));
  if(h>1.0) p=vec2(A-S*p.x+0.5*p.y, A*0.57735027-0.5*p.x-S*p.y);      // a wedge of three has the middle of a triangle at its point, and not a corner
  // p: from a corner of a tile, along one of its sides and into it. Tiles of one step are K long, and cut into tiles of 1: a wheel
  // round every corner, and what is left between the wheels. Every wheel lies the same way round, so it matters which way a side runs.
  float four=0.0, way=0.0;
  vec2 to=vec2(0.0);                             // x: along the nearest side from its middle. y: in from it
  for(int i=0;i<5;i++){
    if(float(i)>=n) break;
    bool last=float(i)>n-1.5;
    float lie=mod(shift+float(i),2.0);
    vec2 u=vec2(S,0.5);                          // the way to the next side of the wheel's rim, a twelfth of a turn on
    float out1=dot(p,u);
    if(out1>A){                                  // between the wheels
      float across=abs(p.x*u.y-p.y*u.x);
      to=vec2(across,out1-A);
      if(four>0.5){                              // a square, with a triangle on every side
        float over=p.y-(A-0.5);
        if(over>0.0) to=vec2(A-p.x,over);
        else { if(-over<to.y) to=vec2(A-p.x,-over); four=0.0; }
      }
    } else if(last && whole>1.5){                // a wheel left whole: a tile with twelve sides
      float a=p.x>0.0 ? atan(p.y,p.x) : 0.0, r=length(p), w=PI/6.0;
      a=abs(mod(a+0.5*w,w)-0.5*w);
      to=vec2(r*sin(a),A-r*cos(a)); four=2.0;
    } else {                                     // a wheel: six triangles round its middle, six squares round those, and a triangle between every two
      float a=p.x>0.0 ? atan(p.y,p.x) : 0.0, r=length(p), w=PI/3.0;
      a=abs(mod(a-(way==lie ? 0.0 : 0.5*w)+0.5*w,w)-0.5*w);
      vec2 s=r*vec2(cos(a),sin(a)), t=r*vec2(cos(0.5*w-a),sin(0.5*w-a));
      if(s.x<S){
        to=vec2(s.y,S-s.x); four=3.0;
        vec2 side=vec2(abs(dot(s,u)-0.5), s.x*u.y-s.y*u.x);
        if(!(last && whole>0.5)){ four=0.0; if(side.y<to.y) to=side; }
        way=1.0-lie;
      } else if(s.y<0.5){
        vec2 m=vec2(abs(s.x-A+0.5),s.y);
        four=1.0;
        if(m.x>m.y){ to=vec2(m.y,0.5-m.x); way=1.0-lie; }
        else { to=vec2(m.x,0.5-m.y); way=lie; }
      } else {
        to=vec2(t.y,A-t.x); four=0.0; way=lie;
        t.x-=1.0;
        vec2 side=vec2(abs(dot(t,u)-0.5), t.x*u.y-t.y*u.x);
        if(side.y<to.y) to=side;
      }
    }
    p=K*vec2(0.5-to.x,to.y);
  }
  f.q=to*tile;
  f.edge=to.y*tile;
  f.odd=four==1.0 || four>1.5 ? 1.0 : 0.0;
  f.tint=four>2.5 ? 1.1 : four>1.5 ? 1.12 : four>0.5 ? 1.0 : 0.86;
  return f;
}

// 20. Limit: after Escher's Square Limit. Triangles, all of one shape, get smaller and smaller towards the walls of a room, without end.
//     The long side of each fits a short side of the next size up, so every side lies along one whole other side, and the picture is made
//     to be the same along them all. Sides are bent into an S, always the same way round. Only the room acts on the scene underneath.
// Finds the triangle at z, in a cell that reaches from -1 to 1. Comes back as the point in a triangle of one size, whose long side runs from
// -0.5 to 0.5 with the rest above it. turn and grown: how it was turned and how much larger it was made. kind: one of three, never alike side by side
// way: 0 towards all four walls, 1 towards two of them, 2 the other way, towards the middle.
vec2 limitTile(vec2 z, float way, out vec2 turn, out float grown, out float kind){
  turn=vec2(1.0,0.0);
  if(way!=1.0 && abs(z.x)>abs(z.y)){ turn=z.x>0.0 ? vec2(0.0,-1.0) : vec2(0.0,1.0); } else if(z.y>0.0) turn=vec2(-1.0,0.0);
  z=cmul(z,turn);                                // now the nearest wall is below
  if(way>1.5){ z=-z; turn=-turn; }                // or above, if the tiles shrink towards the middle
  float d=max(way>1.5 ? z.y : 1.0+z.y,1e-6), s=exp2(-ceil(-log2(d)));      // rows of squares, each half the size of the one before
  if(d<s) s*=0.5;
  vec2 v=vec2(fract(z.x/s)-0.5, d/s-1.5);        // in this square, which has one of its own size above it and two of half that below
  grown=1.0/s;
  if(v.y>abs(v.x)){ kind=2.0; turn=cmul(turn,vec2(-1.0,0.0)); return vec2(-v.x,0.5-v.y); }
  if(v.x<-abs(v.y)){ kind=0.0; turn=cmul(turn,vec2(0.0,1.0)); return vec2(-v.y,v.x+0.5); }
  if(v.x>abs(v.y)){ kind=1.0; turn=cmul(turn,vec2(0.0,-1.0)); return vec2(v.y,0.5-v.x); }
  grown*=1.41421356;
  if(v.x<0.0){ kind=1.0; v+=0.25; turn=cmul(turn,vec2(-0.70710678,0.70710678)); return vec2(-v.x-v.y,v.x-v.y); }
  kind=0.0; v+=vec2(-0.25,0.25); turn=cmul(turn,vec2(-0.70710678,-0.70710678)); return vec2(v.y-v.x,-v.x-v.y);
}
Fold foldLimit(Layer L, vec2 y){
  float way=L.anim.x, across=2.0/(L.p0.x*L.p0.w)*exp2(-L.anim.y), grown, kind;
  Fold f=foldRoom(L,y);
  vec2 turn, z=f.back*across, t=limitTile(z,way,turn,grown,kind);
  vec3 k=vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y);          // how near each corner: the two at the ends of the long side, and the square one
  // Bend the sides. Whichever tile a side is seen from, this comes out the same.
  float e0=k.x*k.y*(k.x-k.y), e1=k.y*k.z*(k.y-k.z), e2=k.z*k.x*(k.z-k.x);
  vec2 w=L.p1.x*(e0*vec2(0.0,-1.0)+0.5*e1*vec2(1.0,1.0)+0.5*e2*vec2(-1.0,1.0));
  z+=cmul(w,vec2(turn.x,-turn.y))/grown;
  t=limitTile(z,way,turn,grown,kind);
  if(way==1.0 && z.y>0.0) kind=mod(kind+1.0,3.0);          // or the two middle rows would meet in tiles of one kind
  k=max(vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y),0.0);
  f.edge=min(t.y,0.70710678*min(k.x,k.y));
  // Spin the picture in the middle of the tile, and not at all at its sides
  const vec2 mid=vec2(0.0,0.16);
  t=mid+rot(L.p1.y*27.0*k.x*k.y*k.z)*(t-mid);
  k=vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y);
  // The tile in three, from its middle to each side, and each of those pressed into one shape, the same from either end
  vec3 c=vec3(0.5-mid.y,0.5-mid.y,2.0*mid.y), part=k/c;
  float m=min(part.x,min(part.y,part.z));
  k-=m*c;
  f.q=vec2(0.5*abs(part.z==m ? k.x-k.y : part.x==m ? k.y-k.z : k.z-k.x), 0.27*m);
  f.size=grown*across;
  f.odd=kind;
  f.tint=kind>1.5 ? 0.9 : 1.06;
  return f;
}

// 21. Vortex: a spiral whose arms keep one width all the way out, tiled with triangles of one shape and size. Slices like those of a cake,
//     each cut into rows of triangles, would make rings. But cut the plane through the middle and slide one half along by a few tiles:
//     their sides still fit, and every ring runs on into the next. It lies in the middle of a room's cell, and only the room acts on the
//     scene underneath.
// Finds the triangle at z, in tiles. Comes back as how near each of its corners this is, the tip first. turn: from the plane to its
// slice. flip: -1 where its tip points outwards. arm: odd in one arm and even in the next
vec3 vortexTile(vec2 z, float th, float shift, out vec2 turn, out float flip, out float arm){
  float up=z.y>=0.0 ? 1.0 : -1.0;
  z*=up;                                         // the two halves are each other turned half round
  z.x+=0.5*shift;
  float a=atan(z.y,z.x), j=clamp(floor(a/th),0.0,floor(PI/th+0.5)-1.0);
  turn=vec2(cos(j*th),-sin(j*th));
  z=cmul(z,turn);
  turn*=up;
  vec2 g=vec2(z.x-z.y/tan(th), z.y/sin(th)), c=floor(g);
  g-=c;
  arm=c.x+c.y+(up>0.0 ? 0.0 : shift);
  flip=1.0;
  if(g.x+g.y>1.0){ flip=-1.0; g=1.0-g; arm+=1.0; }
  return vec3(1.0-g.x-g.y,g);
}
Fold foldVortex(Layer L, vec2 y){
  float tile=L.p1.w, th=2.0*PI/L.anim.x, flip, arm;
  Fold f=foldRoom(L,y);
  vec2 turn, z=f.back/tile, e0=vec2(1.0,0.0), e2=-vec2(cos(th),sin(th)), e1=-e0-e2;
  vec3 k=vortexTile(z,th,L.anim.y,turn,flip,arm);
  vec2 w=L.p1.x*(k.x*k.y*(k.x-k.y)*vec2(e0.y,-e0.x)+k.y*k.z*(k.y-k.z)*vec2(e1.y,-e1.x)+k.z*k.x*(k.z-k.x)*vec2(e2.y,-e2.x));
  k=vortexTile(z+flip*cmul(w,vec2(turn.x,-turn.y)),th,L.anim.y,turn,flip,arm);
  float b=length(e1);
  f.edge=min(min(k.y,k.z)*sin(th), k.x*sin(th)/b)*tile;
  // Press it into the one shape, as in the limit. Where its middle is taken to be, and how high that shape is, keep the stretching down.
  vec3 c=vec3(L.anim.z,vec2(0.5-0.5*L.anim.z));
  vec2 off=(k.y-c.y)*e0-(k.z-c.z)*e2;            // from its middle to here, to spin the picture round
  off=rot(L.p1.y*27.0*k.x*k.y*k.z)*off;
  float kz=off.y/sin(th); k=c+vec3(0.0,off.x-kz*cos(th),kz); k.x=1.0-k.y-k.z;
  vec3 part=k/c;
  float m=min(part.x,min(part.y,part.z));
  k-=m*c;
  f.q=tile*vec2(0.5*abs(part.z==m ? k.x-k.y : part.x==m ? k.y-k.z : k.z-k.x), L.anim.w*m);
  f.odd=mod(arm,2.0);
  f.tint=mix(1.06,0.85,f.odd)*(flip>0.0 ? 1.0 : 0.88);
  return f;
}

// 22. Quilt: a floor of squares or triangles, each of them a whole hyperbolic disc pressed into that shape without stretching anything. Tiles
//     are large in the middle of a patch and shrink to nothing along its seams. It starts so large that one tile covers the screen.
// The map from a patch to a disc of radius 1, and its slope. z: from the middle of a patch whose sides are 1 long. The square's is Gauss's
// lemniscate sine, the triangle's is Dixon's elliptic function. Both turn the corners of the patch into points on the disc's edge.
vec2 thrice(vec2 u, out vec2 slope){             // a row of zeros, PI apart
  const float Q2=-0.00433342051, Q6=-8.13753e-8;
  slope=ccos(u)-3.0*Q2*ccos(3.0*u)+5.0*Q6*ccos(5.0*u);
  return csin(u)-Q2*csin(3.0*u)+Q6*csin(5.0*u);
}
vec2 pressed(vec2 z, bool four, out vec2 slope){
  z.x+=dot(z,z)<1e-10 ? 1e-5 : 0.0;              // the slope of a logarithm has no value in the very middle
  vec2 s, w;
  if(four){
    const vec2 eighth=vec2(1.57079633);          // turned by an eighth, so that the sides lie along the axes
    w=0.6448335*cmul(eyed(cmul(z,eighth),s),vec2(1.0,-1.0));
    slope=cmul(w,cmul(s,eighth));
    return w;
  }
  vec2 u=PI*vec2(z.y,-z.x), s2, a=thrice(u,s), b=thrice(u-vec2(0.0,1.81379936),s2);
  w=3.35080146*exp(4.1887902*z.x)*cmul(rolledUp(vec2(0.0,4.1887902*z.y)),cdiv(a,b));
  slope=cmul(w,vec2(4.1887902,0.0)+PI*cmul(vec2(0.0,-1.0),cdiv(s,a)-cdiv(s2,b)));
  return w;
}
vec2 unpressed(vec2 w, bool four, out vec2 slope){      // the way back has no formula, but a few steps downhill find it
  vec2 z=w/(four ? 1.8542305 : 3.0599081);
  for(int i=0;i<4;i++){ vec2 found=pressed(z,four,slope); z-=cdiv(found-w,slope); }
  return z;
}
// Which patch this is in: f.back is the way from its middle, and f.odd is 1 in every other one, which is a mirror image.
Fold patches(Layer L, vec2 z, bool four){
  L.p0=four ? vec4(1.0,1.0,0.0,1.0) : vec4(0.61237244,0.0,0.0,1.0);
  Fold f=foldRoom(L,z);
  f.odd=mod(f.odd,2.0);
  return f;
}

// Folds a disc of radius 1 across the sides of a tile in its middle, `open` from there to each side. `home` is where the point lands in that tile, and the
// scene beneath goes by it. f.q goes on across the straight mirrors through the tile's middle. Those act only on the layout's own material, so they have no
// need to arrive. An even number of tiles has to meet at every corner.
// fine: how large a small step on screen is here, against what is left of the disc: |w'| / (1 - |w|^2).
Fold foldPolygon(vec2 w, float sides, float open, float fine, out vec2 home){
  float h=PI/sides, HD=0.5*(1.0/open+open), HR=HD-open, par=0.0, away=0.0, r=length(w), a=r>0.0 ? atan(w.y,w.x) : 0.0, sector=round(0.5*a/h)*2.0*h;
  vec2 q=r*vec2(cos(a-sector),sin(a-sector)), nrm=vec2(-sin(h),cos(h)), spoke=vec2(cos(2.0*h),sin(2.0*h));
  vec2 way=vec2(cos(sector),sin(sector));        // the turn from there back to where it was, and whether it was mirrored on top
  float hand=1.0;
  for(int i=0;i<40;i++){
    if(q.y<0.0){ q.y=-q.y; hand=-hand; }
    float over=dot(q,nrm);
    if(over>0.0){ q-=2.0*over*nrm; way=cmul(way,vec2(spoke.x,hand*spoke.y)); hand=-hand; continue; }
    vec2 d=q-vec2(HD,0.0);
    float k=dot(d,d);
    away=sqrt(k)-HR;
    if(away>=0.0) break;
    q=vec2(HD,0.0)+d*HR*HR/k; par+=1.0;
  }
  Fold f=plainFold();
  f.q=q; home=cmul(way,vec2(q.x,hand*q.y));
  f.edge=max(away,0.0);
  f.order=clamp(away/open,0.0,1.0);
  f.size=f.backSize=(1.0-dot(q,q))*fine;
  f.tint=0.90+0.10*mod(par,2.0);
  return f;
}
Fold foldQuilt(Layer L, vec2 y){
  float R=L.p0.x;
  bool four=L.p0.y>0.5;
  Fold patch0=patches(L,y/R,four);
  vec2 s, s1, home, w=pressed(patch0.back,four,s);
  mat2 turn=rot(L.p0.w);                         // each disc turns slowly, like a wheel
  Fold f=foldPolygon(turn*w,L.p0.z,L.p1.w/ROOMY,length(s)/max(1.0-dot(w,w),1e-6),home);
  f.back=unpressed(home*turn,four,s1)*R;
  f.size/=R; f.backSize/=length(s1);
  f.tint*=mix(1.06,0.80,patch0.odd);
  return f;
}

// 23. Tracery: the ball of mirrors, unrolled over the whole plane. Every other square or triangle of a floor holds the near half of the ball, and the rest
//     the far half, so it goes on for ever with no edge, and as the ball turns its triangles wander through a pattern that stays where it is.
Fold foldTracery(Layer L, vec2 y){
  float R=abs(L.p0.x), flip=sign(L.p0.x), near=L.p0.y, flatness=sqrt(1.0-near*near);
  bool four=L.anim.x>0.5;
  vec3 m1=vec3(flatness,0.0,near);
  vec3 m2=vec3(flatness*cos(L.p0.z),flatness*sin(L.p0.z),near);
  vec3 m3=vec3(flatness*cos(L.p0.w),flatness*sin(L.p0.w),near);
  Fold patch0=patches(L,y/R,four);
  vec2 s, s1, w=pressed(patch0.back,four,s);
  vec3 v=ontoBall(w);
  if(patch0.odd>0.5) v.z=-v.z;
  float lit=0.5+0.5*dot(v,vec3(L.anim.zw,0.62));
  v=flip*turned(L.p1,v);
  for(int i=0;i<16;i++){
    float d1=dot(v,m1); if(d1<0.0) v-=2.0*d1*m1;
    float d2=dot(v,m2); if(d2<0.0) v-=2.0*d2*m2;
    float d3=dot(v,m3); if(d3<0.0) v-=2.0*d3*m3;
    if(min(d1,min(d2,d3))>=0.0) break;
  }
  Fold f=plainFold();
  f.q=offBall(v);
  vec2 home=offBall(flip*turned(vec4(-L.p1.xyz,L.p1.w),v));
  f.back=unpressed(home,four,s1)*R;
  float shrunk=length(s)/(1.0+dot(w,w));
  f.size=shrunk*(1.0+dot(f.q,f.q))/R; f.backSize=shrunk*(1.0+dot(home,home))/length(s1);
  float away=min(dot(v,m1),min(dot(v,m2),dot(v,m3)));
  f.edge=away*0.5*(1.0+dot(f.q,f.q));
  f.order=clamp(away/near,0.0,1.0);
  f.tint=0.74+0.36*lit;
  return f;
}

// 24. Lagoons: the discs of a hyperbolic tiling pressed into the lobes of a Julia set, and another wrapped round the outside of it, so that tiles of
//     every size crowd up to a fractal's outline from both sides. The map is Boettcher's: however often z -> z^n + c is repeated, it only ever
//     multiplies angles, and that makes a disc of every lobe. c is chosen so that 0 comes back to itself in two steps, by way of c.
//     It starts so large that one tile in the middle lobe covers the screen.
vec2 lower(vec2 z, float n){                     // z^(n-1), for n of 2, 3, 4 or 6
  if(n<2.5) return z;
  vec2 q=cmul(z,z);
  if(n<3.5) return q;
  return cmul(n<4.5 ? q : cmul(q,q), z);
}
// What the middle lobe is turned by and grows by, as a logarithm. A: what z^n is multiplied by on its way round, near 0. Of the n - 1 ways to turn it, this
// has the middle of a side point to where lobes meet.
vec2 lobeSize(vec2 A, float n){ vec2 a=unrolled(A); return vec2(a.x/(n-1.0), mod(n,2.0)<0.5 ? a.y : 0.5*a.y); }
// The map of the middle lobe, as a logarithm, and its slope.
vec2 lobed(vec2 z, float n, vec2 c, vec2 A, out vec2 slope){
  if(dot(z,z)<1e-12) z=vec2(1e-6,0.0);
  vec2 s=lobeSize(A,n), along=vec2(1.0,0.0);
  float share=1.0, size=s.x;
  s.y+=atan(z.y,z.x);
  for(int i=0;i<8;i++){
    if(dot(z,z)<1e-5) break;
    // Once round, by way of c. Follow how far this is from c, and what share of that is left when 0 is taken off again: the plain difference would be lost in rounding
    vec2 p=lower(z,n), off=cmul(p,z), g=c+off, grown=vec2(1.0,0.0), power=c;
    for(int k=1;k<6;k++){ if(float(k)>=n) break; grown=cmul(grown,g)+power; power=cmul(power,c); }
    along=n*n*cmul(cmul(along,p),lower(g,n));
    off=cmul(off,grown);
    share/=n;
    s.y+=share*unrolled(cdiv(grown,A)).y;
    z=off;
  }
  slope=share*cdiv(along,z);
  return vec2(share*(size+0.5*log(dot(z,z))), s.y);
}
// And the way back, from a place in the disc to one in the middle lobe. It is a smooth map, so a short power series has it exactly, to the last digit a number here
// can hold anywhere in the first tile. For each Julia set its numbers were worked out from the one rule the map obeys: once round the lobes is the same as raising
// to the power n. c: what comes next in the series, from the highest power down. slope: how fast the place in the lobe goes with that in the disc.
vec2 unlobed(vec2 w, float n, vec2 A, out vec2 slope){
  vec2 t=cmul(lower(w,n),w), u=vec2(0.0), rise=vec2(0.0), size=rolledUp(-lobeSize(A,n));
#define UP(x,y) rise=cmul(rise,t)+u; u=cmul(u,t)+vec2(x,y);
  if(n<2.5){ UP(0.00343171,0.0) UP(0.00115567,0.0) UP(0.00353499,0.0) UP(0.00290074,0.0) UP(0.01327332,0.0) UP(0.00200973,0.0) UP(0.00647004,0.0) UP(0.00568473,0.0) UP(0.02547264,0.0) UP(0.0098877,0.0) UP(0.04492188,0.0) UP(0.0625,0.0) UP(1.0,0.0) }
  else if(n>3.5 && n<4.5){ UP(0.00283693,0.0) UP(0.00566085,0.0) UP(0.01751151,0.0) UP(0.00627518,0.0) UP(0.01647084,0.0) UP(0.0590588,0.0) UP(1.0,0.0) }
  else if(n>4.5){ UP(0.00305948,0.0) UP(0.00627776,0.0) UP(0.01483731,0.0) UP(0.04852966,0.0) UP(1.0,0.0) }
  else { UP(-0.00945306,0.0) UP(0.00117588,0.0) UP(-0.00231086,0.0) UP(0.00669957,0.0) UP(-0.00344783,0.0) UP(0.00776756,0.0) UP(-0.02710317,0.0) UP(0.01646091,0.0) UP(-0.06415003,0.0) UP(1.0,0.0) }
  slope=cmul(size,u+n*cmul(t,rise));
  return cmul(size,cmul(w,u));
}
float heading(vec2 z){ return atan(z.y,z.x); }
// Every lobe and the sea come to the points where they meet so steeply that the disc crowds into less than a number can hold. So there, keep apart the point on
// the disc's edge that is meant and how far off it this is, and fold the two together, one side at a time, until the second has grown large enough to see.
// edge: the direction of that point. d: how far off it is, as a logarithm, with a positive first part. Returns what is left to fold
vec2 fromRim(float edge, vec2 d, float sides, float open){
  float h=PI/sides, HD=0.5*(1.0/open+open), HR=HD-open;
  vec2 b=vec2(cos(edge),sin(edge)), e=cmul(b, cmul(-d, vec2(1.0-0.5*d.x,-0.5*d.y)));
  for(int i=0;i<40;i++){
    float a=round(0.5*heading(b)/h)*2.0*h;
    vec2 c=HD*vec2(cos(a),sin(a)), from=b-c, to=from+e;
    float B=dot(from,from), E=dot(to,to);
    if(E>=HR*HR) break;
    e=HR*HR*(e*B-from*dot(e,from+to))/(B*E);
    b=normalize(c+from*HR*HR/B);
  }
  return b+e;
}
// How much the angle of z grows in a step, over and above being multiplied by n, as p = z^n turns into p + c. Angles jump somewhere between 0 and -c. Where that
// cut would show it is bent, by way of the point where lobes meet, so that it stays hidden inside the lobes.
float swing(vec2 p, vec2 c, vec2 fork){
  vec2 to=vec2(p.x,-p.y);                        // dividing by p turns a point the same way as multiplying it by this
  if(dot(p,p)>dot(c,c)) return heading(cmul(p+c,to));
  vec2 by=p-fork;
  return heading(cmul(p+c,vec2(by.x,-by.y)))+heading(cmul(by,to));
}
// Where a point of the screen is among the lagoons. Following it there is slow, but nothing is ever squashed on the way, so the many looks that a crowded pixel
// takes can all go by the first: they are only a small step from it.
struct Place {
  vec2 from;      // the point it holds for
  vec2 s;         // its place in its own disc, as a logarithm, and the slope of that
  vec2 slope;
  vec2 d;         // close to where lobes meet, the same counted from the direction of that point
  float ray;      // and that direction, or NOWHERE
  float kind;     // 0 in a lobe, 1 outside, 2 too near the outline to tell
};
const float NOWHERE=1e3;
Place place;
bool placeHeld=false;                               // set by main() while it looks at one pixel again and again
Place placeOf(Layer L, vec2 start){
  const float SPECK=1500.0;                      // once a step on screen is this many times larger where it has got to, no screen can show what is there
  float n=L.p0.y, near=L.p0.z, share=1.0, found;
  vec2 c=L.p1.xy, fork=L.anim.xy, z=start, along=vec2(1.0,0.0);
  int steps=0, from=0;
  Place at;
  at.from=start; at.kind=2.0; at.s=at.slope=at.d=vec2(0.0); at.ray=NOWHERE;
  // Which lobe holds the point, if any? At every other step it is either in the middle lobe or far from it. Until it has settled there is no telling
  // which steps those are, the even or the odd ones, so for both keep when it first came in there.
  vec2 entry[2], ahead[2];
  int since[2];
  for(int k=0;k<2;k++){ since[k]=-1; entry[k]=start; ahead[k]=along; }
  for(int i=0;i<44;i++){
    int k=i%2;
    float zz=dot(z,z);
    if(zz>near*near) since[k]=-1;
    else if(since[k]<0){ since[k]=i; entry[k]=z; ahead[k]=along; }
    if(zz>2500.0 || zz<1e-4) break;
    if(i==43 || zz<4.0 && dot(along,along)>SPECK*SPECK*L.p0.x*L.p0.x) return at;
    vec2 p=lower(z,n);
    along=n*cmul(along,p);
    z=cmul(p,z)+c; steps++;
  }
  if(dot(z,z)>1.0){                                // in none: its angle is the sum of all it turned by on the way
    at.kind=1.0;
    vec2 last=z;
    z=start; at.s.y=heading(z);
    for(int i=0;i<44;i++){ if(i>=steps) break; vec2 p=cmul(lower(z,n),z); share/=n; at.s.y+=share*swing(p,c,fork); z=p+c; }
    at.s.x=share*0.5*log(dot(last,last)); at.slope=share*cdiv(along,last);
  } else {
    int k=steps%2;
    at.kind=0.0; from=since[k]; start=entry[k];
    at.s=lobed(start,n,c,L.p0.y*lower(L.p1.xy,L.p0.y),at.slope); at.slope=cmul(at.slope,ahead[k]);
  }
  // Lobes meet in directions that some number of steps turn into one of a few. Close to such a point, look again from some steps on, where it is far enough
  // away to see how far off it is.
  float whole=2.0*PI/(pow(n,at.kind>0.5 ? 2.0 : 1.0)-1.0), part=whole, off=0.0, g=abs(at.s.x), level=-1.0;
  if(g>0.01) return at;
  for(int i=0;i<16;i++){
    off=abs(at.s.y-round(at.s.y/part)*part);
    if(off<max(200.0*g,1e-6)){ level=float(i); break; }
    part/=n;
    if(part<2e-5) break;
  }
  if(level<0.0 || off>0.02){ if(g<1e-6) at.kind=2.0; return at; }
  at.ray=round(at.s.y/part)*part; at.d=at.s-vec2(0.0,at.ray);
  float more=floor(min(log(0.4*whole/max(max(off,g),3e-7))/log(n), at.kind>0.5 ? float(steps-1) : float((steps-from)/2)));
  if(more<level) return at;
  int skip=int(more)*(at.kind>0.5 ? 1 : 2);
  z=start;
  for(int i=0;i<44;i++){ if(i>=skip) break; z=cmul(lower(z,n),z)+c; }
  if(at.kind>0.5){
    found=heading(z); share=1.0;
    for(int i=0;i<44;i++){ if(skip+i>=steps) break; vec2 p=cmul(lower(z,n),z); share/=n; found+=share*swing(p,c,fork); z=p+c; }
  } else { vec2 unused; found=lobed(z,n,c,L.p0.y*lower(L.p1.xy,L.p0.y),unused).y; }
  at.d.y=(found-round(found/whole)*whole)/pow(n,more);
  return at;
}
Fold foldLagoons(Layer L, vec2 y){
  float R=L.p0.x, n=L.p0.y, open=L.p1.w/ROOMY, sides=L.p1.z, lit=0.62;
  Place at=place;
  vec2 here=y/R, way=here-at.from;
  if(!placeHeld || dot(way,way)*dot(at.slope,at.slope)>4.0*at.s.x*at.s.x){
    at=placeOf(L,here); way=vec2(0.0);
    if(!placeHeld) place=at;
  }
  Fold f=plainFold();
  if(at.kind>1.5){ f.size=f.backSize=1e4; f.tint=0.8; return f; }
  way=cmul(way,at.slope);
  vec2 s=at.s+way, d=at.d+way, w, home, s1, A=L.p0.y*lower(L.p1.xy,L.p0.y);
  bool outside=at.kind>0.5;
  if(outside){ sides=L.p0.w; open=L.anim.z; s.x=abs(s.x); d.x=abs(d.x); } else { s.x=-abs(s.x); d.x=-abs(d.x); }
  if(at.ray<NOWHERE && dot(d,d)<0.0016) w=fromRim(outside ? -at.ray : at.ray, outside ? d : -d, sides, open);
  else w=rolledUp(outside ? -s : s);
  float steep=length(at.slope), g=max(abs(s.x),1e-12);
  f=foldPolygon(w,sides,open,steep/(g<0.01 ? 2.0*g : exp(g)-exp(-g)),home);
  f.size/=R;
  f.back=unlobed(home,n,A,s1)*R;
  f.backSize*=length(s1);
  // each lobe is lit as a ball, so they stand out from the sea
  if(!outside){
    vec2 lean=exp(s.x)*normalize(vec2(at.slope.x,-at.slope.y)), lamp=rot(L.anim.w)*vec2(-0.45,0.6);
    lit=0.62+0.62*max(dot(facing(lean),facing(lamp)),0.0);
  }
  f.tint*=lit;
  return f;
}

// Flat folding, for cells of any shape. Given points scattered over the plane, the cell of each is all that lies nearer to it than to the others. Crease
// the plane along every cell's sides, along the line from its point to each of its corners, and half-way between every two of those lines,
// and it folds flat like paper: neighbours mirror each other exactly, however unlike they are, and nothing is stretched.
struct Around { vec2 to[12]; };                   // the way from a cell's point to each of its neighbours'
// The middle of the circle through the cell's point and two others
vec2 middleOf(vec2 a, vec2 b){ float d=a.x*b.y-a.y*b.x; return 0.5*(dot(a,a)*vec2(b.y,-b.x)-dot(b,b)*vec2(a.y,-a.x))/(abs(d)<1e-6 ? 1e-6 : d); }
// A corner of a cell, between neighbours s and t. Where four cells all but meet, a short side shrinks to nothing and another one grows across it, and there the corner changes its speed all at once,
// and with it all that hangs from it. So as a fourth cell comes close, it goes over to a point that belongs to all four alike, and moves evenly through that. All of them find the same one.
// round1: how close that is, as a share of the way to the corner
vec2 cornerOf(Around near, int count, int s, int t, float round1){
  vec2 a=near.to[s], b=near.to[t], c=middleOf(a,b), moved=c;
  float R=max(length(c),1e-6);
  for(int i=0;i<count;i++){
    if(i==s || i==t) continue;
    vec2 d=near.to[i];
    float off=length(c-d)/R-1.0;
    if(off<round1) moved+=(1.0-smoothstep(0.0,round1,off))*(0.25*(c+middleOf(a,d)+middleOf(b,d)+a+middleOf(b-a,d-a))-c);
  }
  return moved;
}
// count: how many of them there are. v: the way from the cell's point to here. Comes back as where that lands, with the nearest corner of the cell straight ahead along x, but not yet folded along
// the line to it, which takes an abs(v.y). round1: see above. While a sunflower's mirrors come in from afar it has to be 0: seeds.js counts on the corners themselves for the piece that they come in
// from. Returns the distance to the cell's side.
float foldCell(inout vec2 v, Around near, int count, float round1){
  float r=length(v), least=1e9, edge=1e9;
  vec2 u=r>1e-9 ? v/r : vec2(1.0,0.0);
  int ahead=0;
  for(int i=0;i<count;i++){                           // the side that lies straight ahead
    vec2 d=near.to[i];
    float mid=0.5*dot(d,d), on=dot(d,u);
    edge=min(edge,(mid-r*on)/sqrt(2.0*mid));
    if(on>1e-6 && mid<least*on){ least=mid/on; ahead=i; }
  }
  vec2 m=0.5*near.to[ahead], along=vec2(-m.y,m.x);
  // and its two ends, where the first of the others cut it off
  float lo=1e3, hi=1e3;
  int before=ahead, after=ahead;
  for(int i=0;i<count;i++){
    if(i==ahead) continue;
    vec2 d=near.to[i];
    float g=dot(d,along), t=(0.5*dot(d,d)-dot(d,m))/abs(g);
    if(g>0.0 && t<hi){ hi=t; after=i; } else if(g<0.0 && t<lo){ lo=t; before=i; }
  }
  vec2 one=m-lo*along, two=m+hi*along;
  if(round1>0.0){
    if(before!=ahead) one=cornerOf(near,count,ahead,before,round1);
    if(after!=ahead) two=cornerOf(near,count,ahead,after,round1);
  }
  vec2 a=normalize(one), b=normalize(two), corner=one;
  if(dot(b,u)>dot(a,u)){ a=b; corner=two; }
  if(round1>0.0){
    // The cell across the side has to find the same, so there it goes by the point of the side that is nearest to the corner. On the line to the corner it goes by the corner itself, as the next side does
    float off=a.x*v.y-a.y*v.x, side=max(edge,0.0);
    vec2 level=normalize(m+along*dot(corner-m,along)/dot(along,along));
    a=normalize(mix(a,level,off*off/(off*off+side*side+1e-12)));
  }
  v=vec2(dot(a,v),a.x*v.y-a.y*v.x);
  return max(edge,0.0);
}

// 25. Sunflower: seeds set out as a flower head sets them, each new one the golden angle further round than the last, which packs them evenly with no two in
//     line. The eye finds spirals in them, always 5, 8, 13, 21 or so to a turn, and more of them further out. Each seed is a small kaleidoscope
//     with five, six or seven sides. New seeds keep coming from the middle and push the rest outwards. It starts so large that one fold of one seed holds the screen.
const float GOLDEN_TURN=2.39996323;
// How far out a seed is. Far out every seed has the same room. In the middle each is smaller than the last by a fixed share, so there is no first one.
// ease: how large a share, and so how wide the middle is. grown: exp(ease*age). A seed's age is its number, counted outwards, plus how young the youngest is.
float seedOut(float grown, float ease){ return sqrt((grown>0.01 ? log(1.0+grown) : grown*(1.0-0.5*grown))/ease); }
// The same, also so far out that no number could hold `grown`. There the 1 no longer counts.
float seedOut(float grown, float ease, float age){ return ease*age>60.0 ? sqrt(age) : seedOut(grown,ease); }
// Seeds whose numbers are a Fibonacci number apart are neighbours, and spirals of them are what one sees. x and y: the two such numbers that show
// plainest here, one after the other. z and w: how much further round than its neighbour a seed is then.
vec4 spirals(float out2, float ease){
  float m=floor(log(28.0992589*out2/(1.0-exp(-ease*out2)))/0.96242365), power=pow(1.61803399,m), turn=(mod(m,2.0)<0.5 ? 2.0 : -2.0)*PI/power;
  return vec4(floor(0.4472136*vec2(power,1.61803399*power)+0.5), turn, -0.61803399*turn);
}
// How far round seed k is, from -PI to PI. Multiplied out in one go it would lose so many digits in full turns that seeds far out moved by jerks: 391/1024 of a turn comes out exactly.
float goldenTurn(float k){ float a=fract(k*0.3818359375)+k*0.0001300738; return 2.0*PI*(a-floor(a+0.5)); }
Fold foldSunflower(Layer L, vec2 y){
  float S=L.p0.x, young=L.p0.w, ease=fract(L.p1.y), by=floor(0.1*L.p1.y);
  // Seeds are numbered from the middle, so every time a new one has come all of them count one more. What must not notice goes by the number
  // that they keep, seed-L.p1.x. And nothing that steps on with them may be packed into one number with `ease`: that rounded it anew each time, and from close by the whole flower twitched
  vec2 w=y/S+L.p0.yz;
  float out2=max(dot(w,w),1e-7), full=1.0-exp(-ease*out2);
  vec4 F=spirals(out2,ease);
  // The seeds near here lie on a grid, if one goes by their numbers and their angles. Find the corners of the square of it that this is in, and the nearest of those.
  float age=out2+log(full)/ease-young, k=floor(age), da=age-k, dt=atan(w.y,w.x)-goldenTurn(k-L.p1.x), det=F.x*F.w-F.y*F.z, steep=0.5*full/out2, least=1e9, seed=k;
  dt-=2.0*PI*floor(dt/(2.0*PI)+0.5);
  vec2 low=floor(vec2(da*F.w-F.y*dt, F.x*dt-F.z*da)/det);
  for(int c=0;c<4;c++){
    vec2 at=low+vec2(float(c%2),float(c/2)), d=vec2((da-dot(at,F.xy))*steep, dt-dot(at,F.zw));
    if(dot(d,d)<least){ least=dot(d,d); seed=k+dot(at,F.xy); }
  }
  Around near;
  vec2 v;
  for(int pass=0;pass<4;pass++){                  // the grid is bent a little, so a neighbour may turn out to be nearer still
    float grown=exp(ease*(seed+young)), far=seedOut(grown,ease,seed+young), a=goldenTurn(seed-L.p1.x);
    vec2 ray=vec2(cos(a),sin(a));
    v=w-far*ray;
    F=spirals(far*far,ease);
    vec2 apart=vec2(F.y-F.x,F.w-F.z), next=F.xz;              // four such numbers, from one before the plainest two to one after
    float nearer=dot(v,v)-1e-7, better=seed;
    for(int c=0;c<4;c++){
      float g=exp(ease*apart.x), co=cos(apart.y), si=sin(apart.y);
      vec2 d=seedOut(grown*g,ease,seed+young+apart.x)*cmul(ray,vec2(co,si))-far*ray, e=seedOut(grown/g,ease,seed+young-apart.x)*cmul(ray,vec2(co,-si))-far*ray, h=v-d;
      near.to[2*c]=d; near.to[2*c+1]=e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed+apart.x; }
      h=v-e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed-apart.x; }
      vec2 then=apart+next; apart=next; next=then;
    }
    if(better==seed) break;
    seed=better;
  }
  Fold f=plainFold();
  float size=sqrt(1.0-exp(-ease*out2));           // how large seeds are here: all alike, but for the small ones in the middle
  float round1=abs(L.anim.w)-1.0;                 // see foldCell
  f.edge=foldCell(v,near,8,round1)/size;
  v.y=abs(v.y);
  f.q=v/size; f.size=1.0/(S*size);
  v.y*=sign(L.anim.w);
  f.back=S*(L.anim.xy-L.p0.yz+cmul(v,vec2(cos(L.anim.z),sin(L.anim.z))));
  // In the piece the scene starts in nothing has been folded. What rounding makes of that is off by a tenth of a pixel, and all of the scene behind would move by that much when this one is gone
  if(dot(f.back-y,f.back-y)<4e-10*S*S) f.back=y;
  f.order=clamp(1.1*f.edge,0.0,1.0);
  f.odd=mod(seed-L.p1.x,by)<0.5 ? 1.0 : 0.0;       // every second or third seed is of the other kind, which brings out one family of spirals
  f.tint=mix(0.86,1.1,f.odd)*mix(0.62,1.05,smoothstep(0.0,0.6,f.edge));      // and each is rounded, so that it stands out from its neighbours
  return f;
}

// 26. Rosette: petals in spirals both ways, as in a dahlia or an artichoke, those nearer the middle lying over the next. It is a floor of square tiles rolled up
//     round a point, as in the spiral, but every tile is the same one, so any numbers of spirals fit together: 8 one way and 13 the other, say.
//     The tiles are bent so that each bulges out over those behind it. Its middle starts far away, as the spiral's does.
Fold foldRosette(Layer L, vec2 y){
  float Dc=L.p0.x, ref=sqrt(Dc*Dc+0.2), rows=abs(L.p0.w);
  vec2 C=L.p1.xy, off=y+vec2(Dc,0.0), home=vec2(0.35355339,0.14644661), w=cmul(C,unrolled(off/ref));      // home: the middle of an eighth of a tile, where it starts
  float away=max(length(off),1e-5);
  vec2 t=vec2(w.x,-w.y)+home+0.5-L.p0.y, s=sin(PI*t);
  s*=s;
  t-=L.p0.z*(s.x+s.y-s.x*s.y);                    // bend it, but for the points where four tiles meet
  vec2 i=floor(t), c=t-i-0.5, a=abs(c);
  if(a.x<a.y) a=a.yx;
  Fold f=plainFold();
  f.q=0.70710678*vec2(a.x+a.y,a.x-a.y); f.size=length(C)/away;
  f.edge=0.5-a.x;
  f.order=2.0*f.edge;
  a-=home;
  if(L.p0.w<0.0) a=-a.yx;
  a=cdiv(vec2(a.x,-a.y),C);
  f.back=ref*rolledUp(a)-vec2(Dc,0.0); f.backSize=ref*exp(a.x)/away;
  f.odd=mod((rows<2.5 ? i.x : 0.0)+(abs(rows-2.0)<0.5 ? 0.0 : i.y),2.0);
  f.tint=mix(0.5,1.14,smoothstep(0.0,0.55,min(c.x,c.y)+0.5))*mix(1.0,0.8,f.odd);     // a petal is in shadow where those over it begin
  return f;
}

// 27. Snowflake: a star, every side of which has a smaller point standing in its middle third, and so has every side of that, over and over.
//     To find out which side of that edge a point lies on, the plane is folded along it until the whole edge is one straight line. So the picture runs
//     along the edge, following it into every notch. The star stands in a wedge or a room, and only that acts on the scene underneath.
Fold foldSnowflake(Layer L, vec2 y){
  Fold f;
  vec2 v;                                         // the way from the middle of the star, with one of its points straight ahead along x
  float h, size=L.p1.w;
  if(L.anim.z<0.5){
    f=foldWedge(L,y);
    h=PI/L.p0.x;
    v=f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h));
  } else {                                        // a star in the middle of every square, or round every corner where six triangles meet
    f=foldRoom(L,y);
    h=L.p0.y>0.5 ? 0.25*PI : PI/6.0;
    v=L.p0.y>0.5 ? f.q : vec2(0.94280904*L.p0.x-f.q.x,f.q.y);
    v=vec2(v.x*cos(h)+v.y*sin(h), abs(v.x*sin(h)-v.y*cos(h)));
  }
  vec2 tip=vec2(size,0.0), notch=L.p1.x*size*vec2(cos(h),sin(h)), along=tip-notch;
  float side=length(along);
  along/=side;
  v-=0.5*(tip+notch);
  v=vec2(dot(v,along),dot(v,vec2(-along.y,along.x)));
  float lean=L.p1.y, piece=0.5/(1.0+cos(lean));   // how steep the points are, and how long each piece of a side is then, as a share of it
  vec2 crease=vec2(-cos(0.5*lean),sin(0.5*lean)); // across the crease at the foot of a point
  for(int i=0;i<4;i++){
    v.x=abs(v.x);
    float foot=side*(0.5-piece), over=dot(v-vec2(foot,0.0),crease);
    if(over>0.0) v-=2.0*over*crease;
    v.x-=foot+0.5*side*piece;
    side*=piece;
  }
  f.q=v;
  f.edge=length(vec2(max(abs(v.x)-0.5*side,0.0),v.y));
  f.odd=step(v.y,0.0);                            // inside
  f.tint=mix(0.84,1.08,f.odd);
  return f;
}

// 28. Blocks: cubes stacked into steps, seen from far off along their corners, so that every face is the same diamond. Each carries a whole
//     kaleidoscope of its own, the same one drawn as lying on that face, with mirrors across the middle of every side: so whichever two
//     faces meet along an edge, they agree on it. Only their shade tells which way they face. Its walls are those of a room with
//     three, which run along the edges of the cubes, and only they act on the scene underneath.
// The stack is a staircase of big cubes, `big` small ones wide. Each may have a bite out of its near corner, with a cube standing in the
// bite, and a stud in the hollow between it and its neighbours. at: the small cube asked about.
bool stacked(vec3 at, float big, float bite, float inBite, float stud){
  vec3 b=floor(at/big), i=at-big*b;                        // which big cube it is in, and where in that
  float step=b.x+b.y+b.z, most=max(i.x,max(i.y,i.z));
  if(step>0.5) return false;
  if(step>-0.5) return most<stud-0.5;
  return step<-1.5 || min(i.x,min(i.y,i.z))<big-bite-0.5 || most<big-bite+inBite-0.5;
}
Fold foldBlocks(Layer L, vec2 y){
  float big=L.p0.y, tall=1.41421356*L.p0.x, side=1.1547005*tall/big;        // side: of a small cube
  Layer room=L;
  room.p0=vec4(L.p0.x,0.0,0.0,1.0);
  y=rot(-L.anim.x)*y;                                      // the camera turns, but cubes look like cubes only while they stand upright
  Fold f=foldRoom(room,y);
  f.back=rot(L.anim.x)*f.back;
  // Look into the stack from just above its highest corner, and go on from one plane between small cubes to the next till there is one behind it.
  // In space x points down to the left, y down to the right and z up, and the eye is far off along all three.
  vec2 p=(y-vec2(0.6666667*tall,0.0))/side;
  float across=p.x*0.57735027;
  vec3 at=vec3(-across-p.y, across-p.y, 0.0)+(2.0*big+2.0*p.y)/3.0+1e-3, last;
  for(int i=0;i<12;i++){
    vec3 d=at-ceil(at)+1.0;
    float t=min(d.x,min(d.y,d.z));
    last=step(d,vec3(t));
    at=mix(at-t,round(at-t),last);
    if(stacked(floor(at-0.5*last),big,L.p0.z,L.p0.w,L.p1.x)) break;
    at-=1e-4*last;
  }
  vec2 u=last.z>0.5 ? at.xy : last.y>0.5 ? at.xz : at.yz;
  u=0.5-abs(fract(u)-0.5);                                 // how far from the nearest two edges of the face, as shares of it
  if(u.x<u.y) u=u.yx;
  f.edge=0.8660254*side*u.y;
  f.q=0.9306049*side*(0.5-u.yx);                           // a diamond is a square pressed together and drawn out: this keeps its size
  f.odd=last.z+last.y>0.5 ? 0.0 : 1.0;
  f.tint=last.z>0.5 ? 1.16 : last.y>0.5 ? 0.46 : 0.86;
  return f;
}

// 29. Rose window: rings of coloured glass set in lead, each with its own number of panes and its own shape, slowly turning against one another.
//     Every pane is a small picture. Neighbours do not agree here, but they never touch: there is lead between them, and fields() has every
//     pane end in the same colour under it. It lies round the middle of a wedge, and only the wedge acts on the scene underneath.
// Each ring is written as one number: its shape in the thousands (1 arches, 2 roundels, 3 petals, 4 foils, 5 plain), then how many panes, two
// digits, then how many points the picture in each has. This says how far out a ring ends that begins at r, so that its panes are well shaped.
float ringEnd(float shape, float g, float r){
  float s=sin(g), t=tan(g), k=1.9*s;
  return r*(shape<1.5 ? 1.0+min(3.2*t/max(1.0-1.98*t,0.3),2.2) : shape<2.5 || shape>3.5 && shape<4.5 ? (1.0+s)/(1.0-s) : shape<3.5 ? 1.0+2.0*min(k/max(1.0-k,0.3),1.1) : 1.0+2.4*s);
}
// The pane at a distance r from the middle and at the angle a. Or, told so, at the a-th pane of its ring
Fold roseAt(Layer L, Fold f, float r, float a, bool counted){
  float r0=0.0, r1=L.p0.z, shape=0.0, points=L.p0.x, g=PI, turn=1.0, ring=0.0;
  for(int i=0;i<12;i++){                                   // out to the ring this is in. Past the sixth, the last two go on by turns
    if(r<=r1) break;
    float n=i<4 ? L.anim[i] : mod(float(i),2.0)<0.5 ? L.p1.x : L.p1.y;
    shape=floor(n/1000.0); points=mod(n,10.0); g=PI/floor(mod(n,1000.0)/10.0);
    r0=r1; r1=ringEnd(shape,g,r0);
    ring+=1.0; turn=-turn;
  }
  a=counted ? a*2.0*g : a+turn*L.p0.w/(0.6+r0);
  float pane=floor((a+g)/(2.0*g)), t=abs(a-pane*2.0*g);    // which pane, and the angle from its middle line
  vec2 w=r*vec2(cos(t),sin(t)), q=w;
  float mid=0.5*(r0+r1), within=1.0, room=mid*sin(g), edge=min(r-r0,r1-r);     // within: above 0 in the pane itself, below in the glass round it
  if(shape<0.5){ edge=r1-r; room=r1; rosetteFold(q,points,0.0); }
  else if(shape<1.5){                                      // straight sides, and two arcs that meet in a point
    float spring=mix(r0,r1,0.62), wide=spring*tan(g), up=r1-spring, R=0.5*(wide*wide+up*up)/wide;
    float sides=w.x*sin(g)-w.y*cos(g);
    within=w.x<spring ? sides : R-length(w-vec2(spring,wide-R));
    edge=min(min(edge,sides),abs(within)); q.x-=mid;
  } else if(shape<2.5){
    room=min(0.5*(r1-r0),room); q.x-=mid;
    within=room-length(q);
    edge=min(min(edge,w.x*sin(g)-w.y*cos(g)),abs(within));
    if(within>0.0) rosetteFold(q,points,0.0);
  } else if(shape<3.5){                                    // two arcs that meet in a point at either end
    float l=0.5*(r1-r0), R=0.5*(room*room+l*l)/room;
    q.x-=mid;
    within=R-length(q+vec2(0.0,R-room));
    edge=min(min(edge,w.x*sin(g)-w.y*cos(g)),abs(within));
  } else if(shape<4.5){                                    // lobes round a middle
    room=min(0.5*(r1-r0),room); q.x-=mid;
    vec2 lobe=q;
    rosetteFold(lobe,points,0.0);
    float k=1.1*sin(PI/points), big=room*k/(1.0+k), far=room-big;
    within=max(big-length(lobe-vec2(far,0.0)), far*cos(PI/points)-length(q));
    edge=min(min(edge,w.x*sin(g)-w.y*cos(g)),abs(within));
    if(within>0.0) q=lobe;
  } else { edge=min(edge,w.x*sin(g)-w.y*cos(g)); q.x-=mid; }
  f.edge=max(edge-L.p1.w*0.02,0.0);
  f.order=clamp(f.edge/(0.8*room),0.0,1.0);                // the new glass comes in from the lead
  float part=2.4*ring+(within>0.0 ? 0.0 : 1.2);
  if(counted) f.back=within>0.0 ? q : vec2(0.0,1e3);         // for circles.glsl: where it is in the pane, with a mirror along x
  f.q=q+0.9*vec2(cos(part),sin(part));                     // a different part of the texture for every ring. They cannot be far apart: the texture turns, and far from the middle that is fast
  f.odd=within>0.0 ? (shape>1.5 && shape<4.5 ? mod(pane,2.0) : 0.0) : 1.0;
  f.tint=mix(1.0, within>0.0 ? 1.08 : 0.66, smoothstep(0.0,0.03,f.edge));
  return f;
}
Fold foldRose(Layer L, vec2 y){
  float h=PI/L.p0.x;
  vec2 v=y+L.p0.y*vec2(cos(0.5*h),sin(0.5*h));
  float r=length(v);
  return roseAt(L,foldWedge(L,y),r,r>0.0 ? atan(v.y,v.x) : 0.0,false);
}

// 30. Swell: a cloth of small tiles that balls push up from below, as in Vasarely's paintings. Tiles grow towards the middle of a ball and crowd
//     together at its rim, where they meet the flat cloth exactly. The balls stand in the cells of a room, whose walls act on the scene underneath.
Fold foldSwell(Layer L, vec2 y){
  Layer room=L, tiles=L;
  room.p0.zw=vec2(0.0,1.0);
  Fold f=foldRoom(room,y);
  float size=L.p0.x, reach=L.p1.y*size, k=L.p0.z, t=length(f.back)/reach;
  vec2 d=f.back;
  // Where this is on its ball as seen on screen, which the mirrors turn about: the light does not go through them.
  vec2 raw;
  if(L.p0.y>0.5) raw=y-size*floor(y/size+0.5);
  else {                                                   // the middles of the triangles, which point one way and the other by turns
    float tall=1.41421356*size;
    vec2 H=tall*vec2(2.0,1.1547005), b=y+vec2(0.6666667*tall,0.0);
    vec2 a1=y-H*floor(y/H+0.5), a2=y-H*(floor(y/H)+0.5), b1=b-H*floor(b/H+0.5), b2=b-H*(floor(b/H)+0.5);
    raw=dot(a1,a1)<dot(a2,a2) ? a1 : a2;
    b=dot(b1,b1)<dot(b2,b2) ? b1 : b2;
    if(dot(b,b)<dot(raw,raw)) raw=b;
  }
  vec3 lamp=normalize(vec3(L.anim.xy,0.7));
  bool dent=L.p0.w*f.odd>0.5;
  float far=length(raw/reach+lamp.xy*0.42);                // the shadow a ball throws on the cloth
  f.tint=dent ? 1.0 : mix(1.0,0.45,smoothstep(1.12,0.82,far)*smoothstep(0.0,0.06*size,f.edge));
  if(t<1.0){
    d*=1.0-k*(1.0-t*t);
    vec3 up=vec3(raw/reach,sqrt(1.0-t*t));
    if(dent) up.xy=-up.xy;
    f.tint=mix(0.34+0.92*max(dot(up,lamp),0.0), f.tint, smoothstep(0.985,1.0,t));      // not all at once, or the rim would look jagged
  }
  tiles.p0=vec4(size/L.p1.x,L.p0.y,0.0,1.0);
  Fold tile=foldRoom(tiles,d);
  tiles.p0.z=1.0;
  Fold inside=foldRoom(tiles,tile.back);                   // and mirrors across each tile
  f.q=inside.q; f.odd=tile.odd;
  f.edge=L.p1.z>0.5 ? tile.edge : inside.edge;
  f.size=t<1.0 ? 1.0-k+3.0*k*t*t : 1.0;
  return f;
}

// Whether a build has any use for a layout. The check has an `if` to itself because it is settled while the browser reads the shader:
// the layouts a build does not use are gone before the graphics driver sees them. Left to find that out by itself, the compiler
// on Windows spends 20 to 50 seconds on it wherever main() looks at a pixel again and again, and the page hangs meanwhile.
#define HAS_FAMILY(n) (FAMILY_A<0 || FAMILY_A==n || FAMILY_B==n)

Fold fold(Layer L, vec2 y){
  if(HAS_FAMILY(0)) if(L.family<0.5) return foldWedge(L,y);
  if(HAS_FAMILY(1)) if(L.family<1.5) return foldRoom(L,y);
  if(HAS_FAMILY(2)) if(L.family<2.5) return foldDisc(L,y);
  if(HAS_FAMILY(3)) if(L.family<3.5) return foldSpiral(L,y);
  if(HAS_FAMILY(4)) if(L.family<4.5) return foldFractal(L,y);
  if(HAS_FAMILY(5)) if(L.family<5.5) return foldBall(L,y);
  if(HAS_FAMILY(6)) if(L.family<6.5) return foldBubbles(L,y);
  if(HAS_FAMILY(7)) if(L.family<7.5) return foldGasket(L,y);
  if(HAS_FAMILY(8)) if(L.family<8.5) return foldBand(L,y);
  if(HAS_FAMILY(9)) if(L.family<9.5) return foldTwins(L,y);
  if(HAS_FAMILY(10)) if(L.family<10.5) return foldCoil(L,y);
  if(HAS_FAMILY(11)) if(L.family<11.5) return foldCoast(L,y);
  if(HAS_FAMILY(12)) if(L.family<12.5) return foldMoons(L,y);
  if(HAS_FAMILY(13)) if(L.family<13.5) return foldEyeRows(L,y);
  if(HAS_FAMILY(14)) if(L.family<14.5) return foldInsideOut(L,y);
  if(HAS_FAMILY(15)) if(L.family<15.5) return foldOrigami(L,y);
  if(HAS_FAMILY(16)) if(L.family<16.5) return foldPortholes(L,y);
  if(HAS_FAMILY(17)) if(L.family<17.5) return foldInterlock(L,y);
  if(HAS_FAMILY(18)) if(L.family<18.5) return foldPenrose(L,y);
  if(HAS_FAMILY(19)) if(L.family<19.5) return foldTwelvefold(L,y);
  if(HAS_FAMILY(20)) if(L.family<20.5) return foldLimit(L,y);
  if(HAS_FAMILY(21)) if(L.family<21.5) return foldVortex(L,y);
  if(HAS_FAMILY(22)) if(L.family<22.5) return foldQuilt(L,y);
  if(HAS_FAMILY(23)) if(L.family<23.5) return foldTracery(L,y);
  if(HAS_FAMILY(24)) if(L.family<24.5) return foldLagoons(L,y);
  if(HAS_FAMILY(25)) if(L.family<25.5) return foldSunflower(L,y);
  if(HAS_FAMILY(26)) if(L.family<26.5) return foldRosette(L,y);
  if(HAS_FAMILY(27)) if(L.family<27.5) return foldSnowflake(L,y);
  if(HAS_FAMILY(28)) if(L.family<28.5) return foldBlocks(L,y);
  if(HAS_FAMILY(29)) if(L.family<29.5) return foldRose(L,y);
  if(HAS_FAMILY(30)) if(L.family<30.5) return foldSwell(L,y);
  return plainFold();
}
