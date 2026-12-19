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
  float fade;     // 0 where the layout's tiles shrink to nothing and the picture should sink to the base colour (or, in bubbles, settle to its average)
  float tint;     // brightness of this reflection, for layouts that shade alternate tiles
  vec4 traps;     // light caught by the fractal's folds, one channel per colour it glows in
  float calm;     // 1 where the scene underneath is reflected down to nothing and should settle to its average colour
};

Fold plainFold(){ return Fold(vec2(0.0), vec2(0.0), 1.0, 0.0, 1.0, 1.0, 1e3, 1.0, 1.0, vec4(0.0), 0.0); }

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
Fold foldRoom(Layer L, vec2 y){
  float size=L.p0.x;
  bool four=L.p0.y>0.5, across=L.p0.z>0.5;
  Fold f=plainFold();
  if(four){
    vec2 v=1.0-abs(fract(y/size*0.5+0.25)*2.0-1.0);      // 0 to 1 between opposite walls
    vec2 u=v-0.5, a=0.5-abs(u);
    f.back=u*size;
    f.order=2.0*min(a.x,a.y);
    f.edge=min(a.x,a.y)*size;
    if(across){
      u=abs(u);
      f.edge=min(f.edge, min(min(u.x,u.y), abs(u.x-u.y)*0.7071)*size);
      if(u.x<u.y) u=u.yx;
    }
    f.q=u*size;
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
  }
  f.back=tall*0.6666667*vec2(v.x-0.5*(v.y+v.z), 0.8660254*(v.y-v.z));
  float near=min(v.x,min(v.y,v.z));
  f.order=3.0*near;
  f.edge=near*tall;
  if(across){
    vec3 d=abs(vec3(v.x-v.y,v.y-v.z,v.z-v.x));
    f.edge=min(f.edge, min(d.x,min(d.y,d.z))*tall*0.5773503);
    if(v.x<v.y) v.xy=v.yx;
    if(v.y<v.z) v.yz=v.zy;
    if(v.x<v.y) v.xy=v.yx;
  }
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

// 3. Log spiral: an endless zoom. Its centre starts far away, where the map is the identity, and travels in.
Fold foldSpiral(Layer L, vec2 y){
  float Dc=L.p0.x, flow=L.p0.y;
  vec2 C=L.p1.xy, dir=L.p1.zw;
  vec2 ref=sqrt(Dc*Dc+0.2)*dir;
  vec2 off=y+Dc*dir;
  vec2 zz=cdiv(off,ref);
  vec2 lg=vec2(0.5*log(dot(zz,zz)+1e-9), atan(zz.y,zz.x));
  vec2 u=cmul(C,lg)+0.5;
  u.x-=flow;
  vec2 q=1.0-abs(fract(u*0.5)*2.0-1.0);
  vec2 h=q-0.5;
  if(L.p0.z>0.5) h.x=-h.x;
  vec2 e=cdiv(h,C);                              // back out of the logarithm, so the tile it starts in is left exactly as it was
  Fold f=plainFold();
  f.q=q; f.back=cmul(ref,exp(e.x)*vec2(cos(e.y),sin(e.y)))-Dc*dir;
  f.size=length(C)/max(length(off),1e-4); f.backSize=length(ref)*exp(e.x)/max(length(off),1e-4);
  f.edge=min(min(q.x,q.y),min(1.0-q.x,1.0-q.y));
  f.order=1.0-2.0*max(abs(q.x-0.5),abs(q.y-0.5));
  f.fade=smoothstep(0.05,0.42,length(off));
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

const float RIM=14.0;                             // how much thinner than the bubbles their rings of light are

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
    if(pass==0){ f.back=z*R; f.backSize=grown*R; f.order=clamp(edge/L.p1.w,0.0,1.0); f.calm=smoothstep(9.0,32.0,grown); }
  }
  // straight mirrors through the middle, also only for its own material
  float r=length(z), a=r>0.0 ? atan(z.y,z.x) : 0.0;
  a=abs(mod(a+0.5*turn,turn)-0.5*turn);
  f.q=r*vec2(cos(a),sin(a)); f.size=grown;
  f.edge=max(edge,0.0);
  f.fade=1.0-smoothstep(9.0,32.0,grown);
  // every other reflection is brighter, so bubbles stand out from what they float in, and each has a ring of light
  f.tint=mix(0.9, 0.68+0.4*mod(par,2.0), f.fade);
  f.rimDist=f.fade>0.0 ? f.edge*RIM/max(f.fade*f.fade,1e-3) : 1e3;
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

// 8. Band: the disc's kind of tiling, unrolled into an endless strip that slides along itself. Its tiles are largest along the
//    middle and shrink to nothing at both edges, and beyond each edge lies the same strip again, mirrored. It starts so
//    large that one tile covers the screen.
Fold foldBand(Layer L, vec2 y){
  float R=abs(L.p0.x), al=L.p0.w, HR=L.p1.x, HD=L.p1.y, inStep=L.anim.y;
  vec2 tilt=vec2(cos(L.anim.z),sin(L.anim.z)), nrm=vec2(-sin(al),cos(al));
  vec2 w=y/R+L.p0.yz;
  float par=0.0;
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
  f.order=clamp(f.edge/L.p1.w,0.0,1.0);
  // and unroll what is left
  vec2 u=cmul(z,vec2(tilt.x,-tilt.y));
  float uu=dot(u,u);
  vec2 b=vec2(0.5*log((1.0+uu+2.0*u.x)/(1.0+uu-2.0*u.x)), atan(2.0*u.y,1.0-uu))/(0.5*PI);
  f.back=(b-vec2(L.anim.x,L.p0.z))*R;
  if(L.p0.x<0.0) f.back.x=-f.back.x;
  f.size=0.25*PI*(1.0-uu)/max(across*R,1e-6); f.backSize=cos(0.5*PI*b.y)/max(across,1e-6);
  f.tint=0.82+0.18*mod(par,2.0);
  // Each edge is a dark horizon, and it counts as a mirror line, so a new material enters along it too
  float open=smoothstep(0.0,0.10,across);
  f.fade=0.25+0.75*open;
  f.order*=open;
  return f;
}

Fold fold(Layer L, vec2 y){
  if(L.family<0.5) return foldWedge(L,y);
  if(L.family<1.5) return foldRoom(L,y);
  if(L.family<2.5) return foldDisc(L,y);
  if(L.family<3.5) return foldSpiral(L,y);
  if(L.family<4.5) return foldFractal(L,y);
  if(L.family<5.5) return foldBall(L,y);
  if(L.family<6.5) return foldBubbles(L,y);
  if(L.family<7.5) return foldGasket(L,y);
  if(L.family<8.5) return foldBand(L,y);
  return plainFold();
}
