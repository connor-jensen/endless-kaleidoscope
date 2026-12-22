// ================= TRANSFORMATIONS: Circles, and the layouts hardest to join =================
// Stages 40 to 49. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.
//
// All of these find the one real cell first, with mirrors that are on the move, and only then ask which of the two scenes that place in it belongs to. So the
// line between the two is mirrored like everything else.
const float CROWDED_ROOM=0.12;                   // CROWDED in main.glsl, which comes after this

// Hands over the fields of one scene. f: where the point is in it. px: the size of a pixel in its layout, before any mirror.
bool shown(Layer L, Style st, float which, Fold f, float px, float rad, float room, bool first, inout Shown s){
  s.crowding=px*f.size/room;
  if(first && s.crowding>CROWDED_ROOM) return false;
  s.F=fields(L,st,f,px,rad,1.0); s.style=st; s.w=which; s.light=f.traps;
  return true;
}
float roomIn(Layer L){ return min(0.5,0.5/L.mat.w); }        // the size of what there is to see in a room

// A place in the middle cell of the old room, from its middle, given its own mirrors there. The mirrors round it have been dealt with. narrow: as foldRoom has it, but as it
// is now: a room that turns square on its way still has no mirrors on its diagonals.
Fold inRoom(Layer L, vec2 u, float narrow){
  if(L.p0.y<0.5) return foldRoom(L,u);
  Fold f=plainFold();
  vec2 a=0.5*vec2(1.0,narrow)*L.p0.x-abs(u);
  f.edge=max(min(a.x,a.y),0.0);
  if(L.p0.z>0.5){
    u=abs(u);
    f.edge=min(f.edge,min(u.x,u.y));
    if(L.p0.w>0.999){ f.edge=min(f.edge,abs(u.x-u.y)*0.7071); if(u.x<u.y) u=u.yx; }
  }
  f.q=u;
  return f;
}

// 40. Holes: foldPortholes again, with round mirrors that grow from the crossings of the walls. uMove[0]: how far the new room has grown, how far its
// portholes have, and how near two of the walls still are.
bool holes(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float R=B.p0.x, grown=uMove[0].x, deep=uMove[0].y, narrow=uMove[0].z, rim=B.p0.z*deep, heart=B.p1.x*deep, size=1.0/R, par=0.0, ring=1.0, edge=1.0, k=1.0;
  bool four=B.p0.y>0.5;
  Layer room=B;
  room.p0=four ? vec4(1.0,1.0,0.0,narrow) : vec4(0.61237244,0.0,0.0,1.0);
  vec2 z=camFwd(B,p)/R, d=vec2(0.0), corner=vec2(0.0);
  for(int i=0;i<7;i++){
    Fold walls=foldRoom(room,z);
    z=walls.back;
    if(four) corner=0.5*vec2(z.x<0.0 ? -1.0 : 1.0, z.y<0.0 ? -narrow : narrow);
    else { float a=round((z.x==0.0 && z.y==0.0 ? 0.0 : atan(z.y,z.x))/(2.0*PI/3.0))*2.0*PI/3.0; corner=0.57735027*vec2(cos(a),sin(a)); }
    d=z-corner; k=length(d);
    float m=length(z);
    ring=min(k-rim, heart>0.0 ? m-heart : 1.0);
    edge=min(walls.edge,ring);
    if(k<rim){ size*=throughPorthole(d,rim,B.p0.w,par); z=corner+d; continue; }
    if(m<heart){ size*=throughPorthole(z,heart,B.p1.y,par); continue; }
    break;
  }
  float odd=mod(par,2.0), far=(four ? 0.75 : 0.62)*grown;          // as far as the new room has got from each crossing: in the end past the middle of the cell
  ring=min(ring,abs(k-far));
  edge=max(min(edge,ring),0.0); ring=max(ring,0.0);
  float small=max(grown,1e-4);
  Fold f=plainFold();
  if(k<far){
    f.q=corner+d/small; f.size=size/small; f.edge=edge/small; f.rimDist=ring/small;
    rosetteFold(f.q, four ? 4.0 : 3.0, 0.0);
    f.tint=0.74+0.32*odd;
    return shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s);
  }
  float scale=A.cam.w/B.cam.w*R;                   // from the units here to those of the old room
  f=inRoom(A,z*scale,narrow);
  f.size=size*R; f.edge=min(f.edge,edge*scale); f.tint=mix(1.0,0.74+0.32*odd,grown);
  if(!shown(A,uStyle[0],0.0,f,px*A.cam.w,rad,roomIn(A),first,s)) return false;
  if(grown>0.0) s.F.rim=line(ring/small, RIM, 1.5*px*B.cam.w*size/small, 1.0)*0.9*(1.0-s.F.wash);
  return true;
}

// 41. Bulge: the walls of a room bend back into round mirrors, and more of those grow from its corners. uMove[0]: how many mirrors there are, plus ten times how many times the same it all
// lies round the middle, and negative if the new layout is turned by half a step against this; how far all of it has got; and how far the disc has glided. uMove[1]: 1 over the radius of the wall
// round everything, how far the new texture has filled the cell, how far out that is, and how far out the cell goes. Then the mirrors, one each: direction, nearest point, bend.

// What the gasket makes of a place in its real pieces: see foldGasket. J and G: what a small step on screen becomes there, and the slope of the logarithm of its size.
// done: how far the change has got. The pieces are round only at the end. Before that they reach further, and light that takes them for balls would have an edge where they meet, so it
// comes on as they close.
Fold inGasket(Layer L, vec2 z, mat2 J, vec2 G, bool outer, float done){
  Fold f=plainFold();
  float gap=PI/L.p0.y, c=cos(gap), t=tan(gap), corners=L.p0.y, mid=(1.0-L.p0.z)*c;
  vec2 u;
  if(!outer){ u=z/mid; J=J*(1.0/mid); }
  else {
    float a=(floor(atan(z.y,z.x)/(2.0*gap))+0.5)*2.0*gap;
    vec2 e=vec2(cos(a),-sin(a));
    float wide=t*mix(2.0,1.0,uMove[1].x);          // while the wall is still far off there is much more room here, and what is in it is larger to match
    u=(cmul(z,e)-vec2(1.0/c,0.0))/wide;
    float b=0.57735027/tan(0.25*PI+0.5*gap); b=(b-1.0)/(b+1.0)*smoothstep(0.5,1.0,done);
    vec2 q=vec2(1.0,0.0)-b*u, D=cmul(cdiv(vec2(1.0-b*b,0.0),cmul(q,q)),e)/wide;
    G+=2.0*b*cdiv(vec2(1.0,0.0),vec2(q.x,-q.y))*mat2(e,vec2(-e.y,e.x))/wide*J;
    J=mat2(D,vec2(-D.y,D.x))*J;
    u=cdiv(u-vec2(b,0.0),q);
    corners=3.0;
  }
  f.size=length(J[0]);
  float room=max(1.0-dot(u,u),1e-6);
  vec2 lean=(2.0*u/room*J+G)*(0.5*room/f.size);
  lean/=max(1.0,dot(lean,lean));
  float h=PI/corners, l=length(u), a=l>0.0 ? atan(u.y,u.x) : 0.0;
  a=abs(mod(a+h,2.0*h)-h);
  f.q=l*vec2(cos(a),sin(a));
  f.edge=max(length(f.q-vec2(1.0/cos(h),0.0))-tan(h),0.0);
  float lamp=smoothstep(0.6,1.0,done);
  f.tint=mix(0.94,0.56+0.62*max(dot(facing(lean),facing(L.anim.zw)),0.0),lamp*lamp);
  return f;
}

// Where a point of the screen has got to. Following it there is slow. So the many looks that a crowded pixel takes all go on from where the first of them seenLast.
struct Landed {
  vec2 from;      // the point it holds for
  vec2 z;         // where that is in the cell
  vec2 step1;     // what a small step on screen becomes there: turned and sized by this
  float flip;     // -1 if that is a mirror image, and has to be flipped first
  vec2 slope;     // the slope, on screen, of the logarithm of its size
  float par;      // how many mirrors it met on the way
  float edge;     // how far it is from the nearest
};
Landed seenLast;
// The direction, of those in which it all begins again, that is nearest to z. Only 1, 2, 3, 4 or 6 times the same is ever asked for.
vec2 nearestWay(vec2 z, float ways){
  vec2 s=vec2(z.x<0.0 ? -1.0 : 1.0, z.y<0.0 ? -1.0 : 1.0), a=abs(z);
  if(ways<1.5) return vec2(1.0,0.0);
  if(ways<2.5) return vec2(s.x,0.0);
  if(ways<3.5) return 0.8660254*a.y>1.5*z.x ? vec2(-0.5,0.8660254*s.y) : vec2(1.0,0.0);
  if(ways<4.5) return a.x>=a.y ? vec2(s.x,0.0) : vec2(0.0,s.y);
  return 0.8660254*a.y>0.5*a.x ? vec2(0.5*s.x,0.8660254*s.y) : vec2(s.x,0.0);
}
vec2 conj(vec2 z){ return vec2(z.x,-z.y); }

bool bulge(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float R=B.p0.x, code=abs(uMove[0].x), ways=floor(0.1*code+0.01), wall=uMove[1].x, filled=uMove[1].y, far=uMove[1].z, reach=uMove[1].w, spin=uMove[0].x<0.0 ? -PI/B.p0.y : 0.0, u=uMove[0].y;
  float small=max(filled,1e-4), heart=isBubbles(B) ? B.p1.z*small : 0.0;
  int count=int(code-10.0*ways+0.5);
  bool lit=isGasket(B);
  vec2 facing1=vec2(cos(spin),sin(spin)), y=camFwd(B,p)/R;
  Landed at=seenLast;
  if(placeHeld){
    // Mirrors round and straight, however many, come to one map of the kind (az+b)/(cz+d). Its value, step and slope in one point give all of it, so this is no guess, however far the look is.
    vec2 way=y-at.from, bow=conj(at.slope);
    if(at.flip<0.0){ way.y=-way.y; bow.y=-bow.y; }
    vec2 den=vec2(1.0,0.0)-0.5*cmul(bow,way);
    at.z+=cdiv(cmul(at.step1,way),den); at.step1=cdiv(at.step1,cmul(den,den));
    bow=cdiv(bow,den); at.slope=at.flip<0.0 ? bow : conj(bow);
  }
  else {
    vec2 walk=uMove[0].zw, den=vec2(1.0,0.0)-cmul(conj(walk),y);
    at.from=y; at.z=cmul(facing1,cdiv(y-walk,den));
    at.step1=cmul(facing1,cdiv(vec2(1.0-dot(walk,walk),0.0),cmul(den,den)));
    at.slope=2.0*cdiv(walk,conj(den));
    at.flip=1.0; at.par=0.0;
  }

  float fine=6.0/(px*B.cam.w/R);                    // once a pixel covers this much of the cell there is nothing left to see
  for(int i=0;i<40;i++){
    float r2=dot(at.z,at.z), r=sqrt(r2), m;
    vec2 n;                                        // the way to the middle of the mirror, times its bend
    at.edge=heart>0.0 ? r-heart : 1.0;
    if(wall>0.0) at.edge=min(at.edge,1.0/wall-r);
    if(r*wall>1.0 || r<heart){                     // the round mirrors that have the same middle as everything
      float k=r<heart ? heart : 1.0/wall;
      n=at.z/k; m=max(dot(n,n),1e-12);
      at.z/=m;
      vec2 row=cmul(n,conj(at.step1)); if(at.flip<0.0) row.y=-row.y;
      at.slope-=2.0/(m*k)*row;
    } else {
      vec2 w=nearestWay(at.z,ways), v=cmul(at.z,conj(w));
      float side=v.y<0.0 ? -1.0 : 1.0, bent=0.0;
      v.y*=side;                                   // seen from that direction, and on one side of it
      bool hit=false;
      for(int j=0;j<6;j++){
        if(j>=count) break;
        vec4 mirror=uMove[2+j];
        bent=mirror.w;
        vec2 d=v-mirror.z*mirror.xy;
        float g=0.5*bent*dot(d,d)-dot(d,mirror.xy);
        m=1.0+2.0*bent*g;
        if(g<0.0){ m=max(m,1e-12); n=mirror.xy-bent*d; v+=2.0*g/m*n; hit=true; break; }
        at.edge=min(at.edge,2.0*g/(sqrt(m)+1.0));
      }
      if(!hit) break;
      v.y*=side; n.y*=side;
      at.z=cmul(v,w); n=cmul(n,w);
      vec2 row=cmul(n,conj(at.step1)); if(at.flip<0.0) row.y=-row.y;
      at.slope+=2.0*bent/m*row;
    }
    vec2 nn=cmul(n,n);
    at.step1=-cmul(nn,conj(at.step1))/(m*m);       // (n is as long as the root of m)
    at.flip=-at.flip; at.par+=1.0;
    if(dot(at.step1,at.step1)>fine*fine) break;
  }
  if(!placeHeld) seenLast=at;
  vec2 z=cmul(at.z,conj(facing1)), t=cmul(at.step1,conj(facing1))/R, G=at.slope/R;
  float par=at.par, edge=at.edge, size=length(t);
  mat2 J=mat2(t,at.flip*vec2(-t.y,t.x));
  float r=length(z), odd=mod(par,2.0);
  bool outer=r>reach && filled<1.0 || r>uMove[1].w;
  float ringed=isBubbles(B) ? 1.0 : 0.0, front=outer ? 1.0 : abs(r-far);
  Fold f=plainFold();
  bool fresh=outer || r<far;                       // the new layout, or the old
  if(fresh){                                       // It grows with the disc it fills, but for what lies behind the mirrors, which has no other to give way to
    // What lies outside all the mirrors is as far out as those are large. So is what is in it, or it would be too fine to see. By the time that joins the rest it has its own size.
    float k=outer ? (ringed>0.5 ? pow(wall,filled-1.0) : 1.0) : small;
    z/=k; size/=k; edge/=k; front/=k;
    if(lit) f=inGasket(B,z,J*(1.0/k),G,outer,u);
    else {
      float step1=2.0*PI/B.p0.y, l=length(z), a=l>0.0 ? atan(z.y,z.x) : 0.0;
      a=abs(mod(a+0.5*step1,step1)-0.5*step1);
      f.q=l*vec2(cos(a),sin(a)); f.size=size;
      f.tint=ringed>0.5 ? 0.68+0.4*odd : 1.06;
      if(ringed<0.5 && outer){ float g=1.0/(l*l); edge*=min(g,1.0); g*=6.0-5.0*u; f.q*=g; f.size*=g; f.tint=0.6; }      // (the sea is large at first, and what is in it small)
      f.edge=max(edge,0.0);
    }
    size=min(px*B.cam.w*f.size,1.0);
  } else {
    f=foldRoom(A,camFwd(A,camInv(B,z*R)));
    f.size=size*R; f.edge=min(f.edge,max(edge,0.0)*A.cam.w/B.cam.w*R);
    f.tint=mix(1.0,ringed>0.5 ? 0.68+0.4*odd : lit ? inGasket(B,z,J,G,false,u).tint : 1.0,u);
    size=px*B.cam.w*size;
  }
  float rim=0.0;
  // rings of light round the mirrors, which widen as those bend, and one round the disc
  if(ringed>0.5) rim=max(line(max(edge,0.0),RIM,1.5*size,u), line(front,RIM,1.5*size,min(1.0,30.0*filled)))*0.9;
  bool whole=fresh ? shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s) : shown(A,uStyle[0],0.0,f,px*A.cam.w,rad,roomIn(A),first,s);
  // Three by three looks at so many places at once would take too long. In the middle of the change it is two by two, which spreads from the most crowded places as it
  // starts and draws back into them as it ends, so that it never changes everywhere at once.
  float hurried=smoothstep(0.0,0.015,min(u,1.0-u));
  if(s.crowding*hurried>CROWDED_ROOM*1.9) s.crowding=CROWDED_ROOM*1.9;
  if(!whole) return false;
  if(ringed>0.5) s.F.rim=rim*(1.0-s.F.wash);
  return true;
}

// Stage 43: a sunflower whose spirals straighten out into the rows of a room. See circles.js.
// uMove[0]  from its layout to the grid the seeds lie on: a matrix, row by row
//       1   and what is added after that; how far off the flower's middle is, in seeds' widths; how much of the bend is left
//       2   the number and the angle of the seed that goes to the middle seat; how soon the seeds are all of one size; which kind it is of
//       3   from the grid to the screen again, but not made larger or smaller
//       4   from the grid to the numbers of the seats; 5: from those to the room
//       6   the middle seat; how far the room has opened in the seeds of one kind, and of the other
//       7   how large the grid is on screen, and how large it is in the end; how much more of its texture a seed shows as it grows, so that it does not turn plain
// low: where the middle is, which is 0 in a flower, and further and further in as that is unbent.
float outTo(float age, float soon, float low){   // the square of how far out the seed of that age is
  if(soon>100.0 || soon*(age-low)>30.0) return max(age,low);
  age-=low;
  float g=exp(soon*age);
  return (g>0.01 ? log(1.0+g) : g*(1.0-0.5*g))/soon+low;
}
// Where that seed is, as seen from the middle seat. For a small bend it is closely even.
vec2 bentTo(float out2, float angle, float far, float bend){
  if(bend>=1.0) return sqrt(max(out2,0.0))*vec2(cos(angle),sin(angle))-vec2(far,0.0);
  float T=0.5*(out2-far*far)/far, q=sqrt(max(1.0+2.0*bend*T/far,1e-6)), h=0.5*bend*angle, up=sin(h), s=abs(h)<0.01 ? 1.0-h*h/6.0 : up/h;
  return vec2(2.0*T*(1.0-2.0*up*up)/(1.0+q)-far*up*angle*s, far*q*angle*s*cos(h));
}
vec2 by2(vec4 m, vec2 v){ return vec2(dot(m.xy,v),dot(m.zw,v)); }

bool unwind(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float far=uMove[1].z, bend=uMove[1].w, age0=uMove[2].x, angle0=uMove[2].y, soon=uMove[2].z, scale=uMove[7].x;
  vec2 g=by2(uMove[0],camFwd(B,p))+uMove[1].xy;
  // this point's own age and angle
  float along=g.x+0.5*bend*dot(g,g)/far, out2=far*far+2.0*far*along, inmost=bend>=1.0 ? 0.0 : -far*far*(1.0-bend)/max(bend,0.05), full=soon>100.0 || soon*(out2-inmost)>30.0 ? 1.0 : 1.0-exp(-soon*max(out2-inmost,1e-7)), angle;
  float aside=far+bend*g.x, z=bend*g.y/aside;
  if(bend>=1.0) angle=atan(g.y,aside);
  else angle=aside>0.0 && abs(z)<0.03 ? g.y/aside*(1.0-z*z/3.0) : atan(bend*g.y,aside)/bend;
  float age=full<1.0 ? out2+log(full)/soon : out2, near2=max(mix(far*far,out2,bend),1e-7);
  // the seed it is in, found as at rest. k counts from the one that goes to the middle seat
  vec4 F=spirals(near2,soon);
  float k=floor(age-age0), da=age-age0-k, dt=angle-angle0-goldenTurn(k), det=F.x*F.w-F.y*F.z, steep=0.5*(1.0-exp(-min(soon*near2,30.0)))/near2, least=1e9, seed=k;
  dt-=2.0*PI*floor(dt/(2.0*PI)+0.5);
  vec2 low=floor(vec2(da*F.w-F.y*dt, F.x*dt-F.z*da)/det);
  for(int c=0;c<4;c++){
    vec2 at=low+vec2(float(c%2),float(c/2)), d=vec2((da-dot(at,F.xy))*steep, dt-dot(at,F.zw));
    if(dot(d,d)<least){ least=dot(d,d); seed=k+dot(at,F.xy); }
  }
  Around near;
  vec2 v;
  float turn=0.0, out3=0.0;
  for(int pass=0;pass<4;pass++){
    out3=outTo(seed+age0,soon,inmost); turn=goldenTurn(seed)+angle0;
    turn+=2.0*PI*floor((angle-turn)/(2.0*PI)+0.5);  // once less bent there is room for more than one turn, and there the same grid goes on without a seam
    vec2 here=bentTo(out3,turn,far,bend);
    v=by2(uMove[3],g-here);
    // Which four numbers the neighbours have goes by how far out a seed is, and where they change over both sets have to hold every neighbour, or a side of the cell comes up all at
    // once. So they change a little sooner than at rest: here the seeds are pulled apart one way as well, and the next number is needed first
    float early=1.3*max(mix(far*far,out3,bend),1e-7);
    F=spirals(early,soon);
    vec2 apart=vec2(F.y-F.x,F.w-F.z), next=F.xz;
    float nearer=dot(v,v)-1e-7, better=seed;
    for(int c=0;c<4;c++){
      vec2 d=by2(uMove[3],bentTo(outTo(seed+age0+apart.x,soon,inmost),turn+apart.y,far,bend)-here), e=by2(uMove[3],bentTo(outTo(seed+age0-apart.x,soon,inmost),turn-apart.y,far,bend)-here), h=v-d;
      near.to[2*c]=d; near.to[2*c+1]=e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed+apart.x; }
      h=v-e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed-apart.x; }
      vec2 then=apart+next; apart=next; next=then;
    }
    // Close to the middle they change over within a seed or two, and there a cell can have a short side towards the number before these four, or the one after. So those are asked as
    // well: without them such a side came up all at once. (Always, though further out they are not needed: a way out of this loop was drawn wrongly by one compiler and not by another)
    for(int c=4;c<6;c++){
      vec2 more=c<5 ? 2.0*F.xz-F.yw : apart;
      vec2 d=by2(uMove[3],bentTo(outTo(seed+age0+more.x,soon,inmost),turn+more.y,far,bend)-here), e=by2(uMove[3],bentTo(outTo(seed+age0-more.x,soon,inmost),turn-more.y,far,bend)-here), h=v-d;
      near.to[2*c]=d; near.to[2*c+1]=e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed+more.x; }
      h=v-e;
      if(dot(h,h)<nearer){ nearer=dot(h,h); better=seed-more.x; }
    }
    if(better==seed) break;
    seed=better;
  }
  float by=floor(0.1*B.p1.y), odd=mod(seed+uMove[2].w,by)<0.5 ? 1.0 : 0.0, open=odd>0.5 ? uMove[6].z : uMove[6].w;
  // how far out it is towards the side of its cell that is nearest: 0 in the middle, 1 at the side
  float out1=0.0, reach=1.0;
  for(int i=0;i<12;i++){ vec2 d=near.to[i]; float m=2.0*dot(v,d)/dot(d,d); if(m>out1){ out1=m; reach=0.5*length(d); } }
  float rim=(out1-open)*reach;                     // above 0 in what is left of the seed
  if(rim<0.0 || open>=1.0){
    // the room: its cell, drawn small round its seat
    vec2 to=by2(uMove[4],vec2(age-far*far,2.0*far*far*angle)*0.5/far-vec2(0.5*(age0-far*far)/far,far*angle0)), seat=floor(by2(uMove[4],vec2(0.5*(seed+age0-far*far)/far,far*turn)-vec2(0.5*(age0-far*far)/far,far*angle0))+0.5);
    // Near the flower's middle the grid is squeezed one way and drawn out the other, and a room laid out by it would be stretched. So for as long as there is much of a bend it lies in its
    // seed as it is, and goes over to the grid as that straightens out. In the end the two are the same
    Fold f=foldRoom(A,uMove[6].xy+by2(uMove[5],seat)+mix(by2(uMove[5],to-seat),v*uMove[7].y,smoothstep(0.0,0.3,bend))/open);
    f.size=uMove[7].y/(scale*open);
    if(open<1.0) f.edge=min(f.edge,-rim*uMove[7].y/open);
    // They are all of one size, so all would start to take more looks in the same frame. This way it begins at their sides
    return shown(A,uStyle[0],0.0,f,px*B.cam.w,rad,roomIn(A)*mix(1.3-0.6*min(out1/open,1.0),1.0,smoothstep(0.8,1.0,open)),first,s);
  }
  Fold f=plainFold();
  float size=soon>100.0 ? 1.0 : sqrt(1.0-exp(-min(soon*max(out2,1e-7),30.0)));
  if(open>0.0) v*=1.0-0.5*open/out1;               // what is in the seed moves out from its middle with the opening, half as far
  vec2 w=v;
  f.edge=foldCell(w,near,12,0.15*smoothstep(0.0,0.15,1.0-uMorph));
  if(open>0.0) f.edge=min(f.edge,rim/smoothstep(0.0,0.3,open));                // the shade round the opening deepens as that grows
  size/=uMove[7].z;
  f.edge/=size;
  w.y=abs(w.y);
  f.q=w/size; f.size=1.0/(scale*size);
  f.odd=odd;
  f.tint=mix(0.86,1.1,odd)*mix(0.62,1.05,smoothstep(0.0,0.6,f.edge));
  return shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s);
}

// Stage 44: the fractal's folds turn into the walls of a room. See circles.js.
// uMove[0]  how far each fold moves, and how large the fractal is; how far the lights have opened
//       1   the two limits of how much a fold makes things larger or smaller; the corner of the room that is the fractal's middle
//       2   how far apart in the room the places are that one fold moves by; how much the later folds still shine; how far the round openings have become tiles
//       3   which way the second mirror of a fold faces, straight up in the fractal; whether the room has three walls
bool settle(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  vec2 c=uMove[0].xy, z=camFwd(B,p)*uMove[0].z, up=uMove[3].xy, at=z;
  bool three=uMove[3].z>0.5;
  float seat=0.0, wide=length(c);
  float levels=B.p0.w, open=uMove[0].w, size0=uMove[0].z, size=size0, held=size, out1=1e9, m=9.0, g1=0.0, g2=0.0, g3=0.0, keeps=0.4*(1.0-smoothstep(0.15,0.6,uMove[2].z));
  for(int i=0;i<7;i++){                            // as foldFractal does it
    if(float(i)>=levels) break;
    float by=clamp(dot(z,z),uMove[1].x,uMove[1].y);
    z.x=abs(z.x); z-=2.0*min(dot(z,up),0.0)*up;
    z=z/by-c; size/=by;
    float d=dot(z,z);
    float own=i<2 ? 1.0 : mix(0.4,1.0,uMove[2].z);              // in the room every fold after the second falls on an earlier one, and all their light in one place would be glaring
    g1+=own*exp(-9.0*abs(d-0.3));
    g2+=own*exp(-14.0*abs(z.x));
    g3+=own*exp(-18.0*abs(z.y+z.x*0.4));
    m=min(m,d);
    // How far this is from the light, as a share of the way to where it meets the next ones. The openings are round as the lights are, until they come near each other
    vec2 part=abs(z)/c;
    float away=mix(length(part)*1.2,part.x+part.y,uMove[2].w);
    if(three){                                     // each has six round it, and not four
      vec2 on=vec2(dot(z,c),dot(z,vec2(-c.y,c.x)))/(0.5*wide*wide);
      away=mix(length(on),max(abs(on.x),0.5*abs(on.x)+0.8660254*abs(on.y)),uMove[2].w);
    }
    // Close to the room every other fold (or every third, with three walls) falls almost on the same light, and by turns each would be a little nearer to it, which tears what is drawn there. The first one keeps it
    float place=mod(float(i)+1.0,three ? 3.0 : 2.0);
    if(away<out1-(place==seat && out1<0.98 && i>1 ? keeps : 0.0)){ out1=away; at=z; held=size; seat=place; }
  }
  if(out1<open){
    // What opens in a small light is drawn larger than that is itself, or it would be too fine to see. As the folds come to be a room all lights become as large as each other, and this stops by itself
    // But never so much smaller that a small opening shows many tiles at once, as they would be mere shards
    float more=pow(size0/held,0.8)/sqrt(open);
    more/=1.0+2.0*(1.0-open)*open*more;
    vec2 grown=(three ? vec2(length(uMove[2].xy)/wide) : uMove[2].xy/c)*more;
    Fold f=foldRoom(A,uMove[1].zw+seat*uMove[2].xy+at*grown);
    float larger=min(grown.x,grown.y);
    f.size=held*max(grown.x,grown.y);
    if(open<1.0) f.edge=min(f.edge,(open-out1)*(three ? 0.5*wide : min(c.x,c.y)*0.75)*larger/(1.0-smoothstep(0.96,1.0,open)));     // (the line along its side is gone when that is)
    return shown(A,uStyle[0],0.0,f,px*B.cam.w,rad,roomIn(A),first,s);
  }
  Fold f=plainFold();
  f.q=z; f.back=camFwd(B,p);
  float even=sqrt(7.0/levels);
  g1*=even; g2*=even; g3*=even;
  f.traps=vec4(g1*g1*0.085, g2*0.3, g3*g3*0.13, exp(-30.0*m)*0.95);
  s.F=fields(B,uStyle[1],f,px*B.cam.w,rad,1.0); s.style=uStyle[1]; s.w=1.0; s.light=f.traps; s.crowding=0.0;
  return true;
}

// Stage 45: the rings of a rose window straighten out into rows of a room's cells. See circles.js.
// uMove[0]  what takes the middle of the screen to the middle of the rows; how far off the window's middle is; how much of the bend is left
//       1   which way the middle lies; how far the panes have opened; where the last row ends; how far the rows have been laid out
//       2.. for each of six rows where it starts, how wide a pane is, which pane is in the middle, and one number made of five: how many cells a pane is high and wide, how many half
//           cells the pane counted as 0 ends up from the middle, how many cells up the row ends up, and which ring it is
bool unreel(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float far=uMove[0].z, bend=uMove[0].w;
  vec2 y=camFwd(B,p), g=rot(uMove[1].x)*y+uMove[0].xy, flat2=g;
  if(uMove[1].w<=0.0) return shown(B,uStyle[1],1.0,foldRose(B,rot(-uMove[1].x)*(g+vec2(far,0.0))),px*B.cam.w,rad,1e9,first,s);
  float grown=1.0;                                 // how many times larger the rows are here than on the screen
  if(bend>1e-5){
    vec2 k=bend*g/far;
    float more=2.0*k.x+dot(k,k);
    flat2=far/bend*vec2(0.5*(abs(more)<0.01 ? more*(1.0-more*(0.5-more*(0.3333333-0.25*more))) : log(max(1.0+more,1e-9))), atan(k.y,1.0+k.x));
    grown=1.0/sqrt(max(1.0+more,1e-6));
  }
  int row=0;
  for(int i=1;i<6;i++) if(flat2.x>uMove[2+i].x) row=i;
  vec4 it=uMove[2+row];
  float top=row<5 ? uMove[min(3+row,7)].x : uMove[1].z, tall=top-it.x, up=(flat2.x-it.x)/tall, pane=flat2.y/it.y+it.z, own=floor(pane+0.5);
  float code=it.w, high=mod(code,8.0), wide=mod(floor(code/8.0),8.0), slid=mod(floor(code/64.0),16.0), low=mod(floor(code/1024.0),16.0);
  // The same place in the window at rest: as far up in its ring, and in the same pane
  float r0=0.0, r1=B.p0.z, turn=PI, ring=floor(code/16384.0);
  for(int i=0;i<12;i++){
    float n=i<4 ? B.anim[i] : mod(float(i),2.0)<0.5 ? B.p1.x : B.p1.y;
    turn=PI/floor(mod(n,1000.0)/10.0);
    r0=r1; r1=ringEnd(floor(n/1000.0),turn,r0);
    if(float(i)>=ring) break;
  }
  if(up<0.0 || up>1.0){                            // further in than these six, or further out, where it is soon off the screen: as at rest, and moved along
    float r2=(up<0.0 ? r0 : r1)*exp((flat2.x-(up<0.0 ? it.x : top))/far);
    Fold f=roseAt(B,plainFold(),r2,flat2.y/far+uMove[1].x,false);
    f.back=f.q; f.size=r2/far*grown;
    return shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,1e9,first,s);
  }
  // The room opens along the mirrors in every pane, as thin rays that taper off towards the lead, and those widen until only a rim of glass is left along the lead. So whichever
  // way it plays, what comes first follows lines that were there. The glass round the panes has no such mirror, and goes from its middle. Then the lead gets thinner. Every other
  // pane starts a little later
  float open=uMove[1].y, glass=smoothstep(0.0,0.75,open), lead=1.0-smoothstep(0.6,1.0,open);
  if(mod(own,2.0)>0.5) glass=pow(glass,1.3);
  float r=r0*pow(r1/r0,min(up,0.99999));
  Layer window=B;
  window.p1.w*=lead;
  Fold f=roseAt(window,plainFold(),r,pane,true);
  float ray=abs(f.back.y), deep=min(0.5*(r1-r0),0.5*(r0+r1)*sin(turn))*(1.0-glass), inside=ray<1e2 ? glass*(ray+f.edge)-ray : f.edge-deep;       // above 0 in the room
  vec2 larger=r*vec2(log(r1/r0)/tall,2.0*turn/it.y);
  float fine=px*B.cam.w*max(larger.x,larger.y)*grown, half2=0.02*window.p1.w, thin=ray<1e2 && glass<1.0 ? glass*(ray+f.edge) : 1e9;      // half the width of the lead, and of a ray
  if(open>=1.0 || glass>0.0 && inside>0.0 && thin>=fine || glass>=1.0 && half2<fine){
    vec2 cell=A.p0.y>0.5 ? A.p0.x*vec2(1.0,A.p0.w) : 1.6329932*A.p0.x*vec2(0.8660254,1.0), corner=A.p0.y>0.5 ? 0.5*cell : vec2(0.9428090*A.p0.x,0.0), size=cell;
    if(A.p0.y>0.5 && mod(floor(uMove[1].x/1.5707963+0.5),2.0)>0.5) size=size.yx;
    vec2 seat=vec2(low+0.5*high,0.5*slid+wide*own)*size, step2=vec2(high,wide)*size, most=step2/(vec2(tall,it.y)*sqrt(glass));
    Fold c=foldRoom(A,corner+rot(-uMove[1].x)*(seat+vec2(up-0.5,pane-own)*step2/sqrt(glass)));
    c.size=max(most.x,most.y)*grown;
    if(open<1.0) c.edge=min(c.edge,inside*min(most.x,most.y)/max(larger.x,larger.y)/max(lead,1e-3));
    if(!shown(A,uStyle[0],0.0,c,px*B.cam.w,rad,roomIn(A),first,s)) return false;
    // Lead too thin for a pixel to hit is a line that gets fainter, or it would break up into specks
    if(open<1.0 && half2<fine) s.F.dark=max(s.F.dark,0.9*half2/fine*(1.0-smoothstep(0.5*fine,1.5*fine,f.edge)));
    return true;
  }
  f.back=f.q; f.size=max(larger.x,larger.y)*grown;
  if(!shown(window,uStyle[1],1.0,f,px*B.cam.w,rad,1e9,first,s)) return false;
  if(thin<fine) s.F.dark=max(s.F.dark,0.9*thin/fine*(1.0-smoothstep(0.5*fine,1.5*fine,ray)));        // so does a ray that is as thin
  return true;
}

// What is left of an old room in a cell of another size. u: the way from the middle of the cell. odd: which of the cells it is, light or dark
Fold leftOf(Layer A, Layer walls, vec2 u, float odd){
  Layer old=walls;
  old.p0.z=A.p0.z; old.p0.w=A.p0.w;                // a room that turns square on its way still has no mirrors on its diagonals
  Fold f=inRoom(old,u,walls.p0.w);
  if(A.p0.y>0.5 && A.p0.z>0.5) f.odd=step(u.x,0.0)+step(u.y,0.0)+(A.p0.w>0.999 && abs(u.x)<abs(u.y) ? 1.0 : 0.0);
  f.odd=mod(f.odd+odd,2.0);
  return f;
}

// Stage 42: the wedges of a room's cell open like fans into those of a moon, or the other way. See circles.js.
// uMove[0]  the size of the cells and how narrow they are; how far the new wedges have opened; how far what is left of the old ones has turned on to a mirror
//       1   how far that has gone into the mirror since, as a share of a new wedge
bool slice(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  Layer walls=A;
  walls.p0=vec4(uMove[0].x,A.p0.y,0.0,uMove[0].y);
  Fold cell=foldRoom(walls,camFwd(B,p));
  vec2 v=cell.back;
  // They start as spears, that run to a point where the walls are, and reach those as they widen. As wide there as elsewhere they would look like strips laid over the cells. The last of
  // the old ones are spears too
  float t=uMove[0].z, blunt=0.35*uMove[0].x*(t<0.5 ? 1.0-smoothstep(0.0,0.5,t) : smoothstep(0.5,1.0,t)), sharp=cell.edge/max(cell.edge+blunt,1e-6), h=PI/B.p1.y, w=h*(t<0.5 ? t*sharp : 1.0-(1.0-t)*sharp), r=length(v), a=r>0.0 ? atan(v.y,v.x) : 0.0, off=a-B.p1.w;
  off-=2.0*h*floor(0.5*off/h+0.5);                 // from the mirror a new wedge opens at
  float side=off<0.0 ? -1.0 : 1.0, far=abs(off), fine=px*B.cam.w, deep=0.045*B.cam.w;
  // A narrow wedge is a deep fold with little light in it, and one too thin for a pixel, new or old, is a line in the other that gets fainter, or it would break up into dashes. (deep: how wide it has to be for all of the light)
  bool newThin=w<0.5*h && r*w<fine, oldThin=t<1.0 && w>=0.5*h && r*(h-w)<fine;
  if(far<w && !newThin || oldThin || t>=1.0){                             // a pair of new wedges. What is in them comes out of the mirror between the two
    // (it keeps to the plain width, not to the points, or it would be stretched there. Past that comes its next mirror)
    float past=min(t*h-far,h), c=h-abs(past);
    Fold f=cell;
    f.q=r*vec2(cos(c),sin(c));
    f.edge=min(f.edge,min(r*sin(far),min(r*abs(sin(past)),t<1.0 ? max(r*sin(w-far),0.0) : 1e9)));
    if(!shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s)) return false;
    if(oldThin) s.F.dark=max(s.F.dark,0.85*r*(h-w)/fine*(1.0-smoothstep(0.5*fine,1.5*fine,r*(h-far))));
    else if(t<0.5) s.F.dark=max(s.F.dark,0.85*(1.0-smoothstep(0.0,deep,r*w))*(1.0-smoothstep(0.25,0.5,t)));
    return true;
  }
  // what is left of the old ones, from the line it closes up at
  float line=a-off+side*h, on=h-far, into=0.0;
  if(A.p0.z>0.5){
    float step2=A.p0.y<0.5 ? PI/3.0 : A.p0.w>0.999 ? 0.25*PI : 0.5*PI;
    a+=(step2*floor(line/step2+0.5)-line)*uMove[0].w;
    into=uMove[1].x*h;
  }
  a-=side*into;
  Fold f=leftOf(A,walls,r*vec2(cos(a),sin(a)),cell.odd);
  f.back=v;
  if(t>0.0) f.edge=min(min(f.edge,cell.edge),max(r*sin(h-w-on),0.0)/max(smoothstep(0.0,0.3,t),1e-3));
  if(into>0.0) f.edge=min(f.edge,r*sin(on)/smoothstep(0.0,0.1,uMove[1].x));
  if(!shown(A,uStyle[0],0.0,f,px*B.cam.w,rad,roomIn(A),first,s)) return false;
  if(newThin) s.F.dark=max(s.F.dark,0.85*r*w/fine*(1.0-smoothstep(0.5*fine,1.5*fine,r*far)));
  else if(t>0.5) s.F.dark=max(s.F.dark,0.85*(1.0-smoothstep(0.0,deep,r*(h-w)))*smoothstep(0.5,0.75,t));
  return true;
}

// Stage 46: the edge of a snowflake straightens out until it is the walls of a room's cells, or the other way. See circles.js.
// uMove[0]  the size of the cells and how narrow they are; how much of a cell is the snowflake's; how much larger what is left of the room has got
//       1   the star: how far out its points reach, how far the notches between them as a share of that, and how steep the points on its sides are
bool crystal(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float size=uMove[0].x, narrow=uMove[0].y, t=uMove[0].z, h=A.p0.y>0.5 ? 0.25*PI : PI/6.0;
  Layer walls=A;
  walls.p0=vec4(size,A.p0.y,0.0,narrow);
  Fold cell=foldRoom(walls,camFwd(B,p));
  // the way from the middle of the star, with one of its points straight ahead along x
  vec2 seat=vec2(0.0), v=cell.back;
  if(A.p0.y<0.5){                                  // round every corner where six triangles meet: the nearest
    float a=2.0943951*floor(atan(v.y,v.x)/2.0943951+0.5);
    seat=0.94280904*size*vec2(cos(a),sin(a)); v=rot(a)*(v-seat);
    v=vec2(-v.x,abs(v.y));
  } else { v=abs(v)/vec2(1.0,narrow); if(v.y>v.x) v=v.yx; }
  v=vec2(v.x*cos(h)+v.y*sin(h), abs(v.x*sin(h)-v.y*cos(h)));
  vec2 tip=vec2(uMove[1].x,0.0), notch=uMove[1].y*uMove[1].x*vec2(cos(h),sin(h)), along=normalize(tip-notch), up=vec2(-along.y,along.x);
  float ray=min(v.y,max(v.x*sin(h)-v.y*cos(h),0.0)), deep=dot(0.5*(tip+notch)-v,up), left=(1.0-t)*(ray+deep), fine=px*B.cam.w;       // deep: how far inside the straight side it is
  if(t<=0.0 || left>ray && left>=fine){
    // The room is left along the mirrors of the star, in rays that get thinner
    vec2 u=seat+(cell.back-seat)/uMove[0].w;
    Fold f=leftOf(A,walls,u,cell.odd);
    f.back=u; f.size=1.0/uMove[0].w;
    if(t>0.0) f.edge=min(f.edge,(left-ray)/smoothstep(0.0,0.3,t));
    return shown(A,uStyle[0],0.0,f,px*B.cam.w,rad,roomIn(A),first,s);
  }
  Layer star=B;
  star.p0.x=size; star.p0.w=1.0; star.p1=vec4(uMove[1].y,uMove[1].z,B.p1.z,uMove[1].x);
  vec2 y=camFwd(B,p);
  Fold f=foldSnowflake(star,A.p0.y>0.5 ? y/vec2(1.0,narrow) : y);
  if(!shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s)) return false;
  if(deep>0.0 && left<fine) s.F.dark=max(s.F.dark,0.9*left/fine*(1.0-smoothstep(0.5*fine,1.5*fine,ray)));       // a ray too thin for a pixel is a line that gets fainter
  return true;
}

// Stage 47: the middle one of the lagoons grows round and becomes a disc with the same tiles in it. See circles.js.
// uMove[0]  how much of the lagoon is left on the screen, 1 for all of it; how far the disc's texture has opened; how far the disc has glided
//       1   and how far that has turned it; how much the lagoon is still lit as a ball; the largest distance from the mirrors there is
bool ripen(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float left=uMove[0].x, open=uMove[0].y, n=A.p0.y, near=A.p0.z, HR=B.p1.x, HD=B.p1.y;
  vec2 c=A.p1.xy, y=camFwd(A,p)*left, start=y/A.p0.x, z=start;
  bool within=false;
  for(int i=0;i<22;i++){                           // is it in the middle one? Then every second step is too
    float zz=dot(z,z);
    if(zz>near*near) break;
    if(zz<1e-4){ within=true; break; }
    z=cmul(lower(z,n),z)+c; z=cmul(lower(z,n),z)+c;
  }
  if(!within){
    Fold f=foldLagoons(A,y);
    f.size*=left;
    return shown(A,uStyle[0],0.0,f,px*A.cam.w,rad,roomOf(A),first,s);
  }
  // Its map onto a disc, looked at from nearer and nearer to its middle: there any map is a plain one. So the disc ends up as itself, and nothing in it is ever squashed
  vec2 slope, at=lobed(start,n,c,n*lower(c,n),slope), w=rolledUp(at)/left;
  float step1=length(w)*length(slope)*left/A.p0.x, r2=dot(w,w), room=abs(1.0-r2), par=0.0;
  vec2 lean=exp(at.x)*normalize(vec2(slope.x,-slope.y)), lamp=rot(A.anim.w)*vec2(-0.45,0.6);
  if(r2>1.0) w/=r2;                                // outside the disc is the disc turned inside out
  w=rot(uMove[1].x)*w;
  w=cdiv(w-uMove[0].zw, vec2(1.0,0.0)-cmul(conj(uMove[0].zw),w));
  vec2 nrm=vec2(-sin(B.p0.w),cos(B.p0.w)), far=vec2(HD,0.0);
  float over=0.0;
  for(int i=0;i<32;i++){
    float moved=0.0;
    if(w.y<0.0){ w.y=-w.y; par+=1.0; moved=1.0; }
    float dn=dot(w,nrm);
    if(dn>0.0){ w-=2.0*dn*nrm; par+=1.0; moved=1.0; }
    vec2 d=w-far; float k=dot(d,d);
    if(k<HR*HR){ w=far+d*HR*HR/k; par+=1.0; over+=1.0; moved=1.0; }
    if(moved<0.5) break;
  }
  Fold f=plainFold();
  float side=length(w-far)-HR, edge=min(min(w.y,-dot(w,nrm)),side), wide=open*uMove[1].z;
  f.q=w; f.back=w; f.size=(1.0-dot(w,w))/max(room,1e-6)*step1;
  if(edge<wide){                                   // it opens along the mirrors, and what was there is left in the middle between them
    f.edge=edge; f.size*=A.cam.w/B.cam.w; f.tint=0.82+0.18*mod(par,2.0);
    return shown(B,uStyle[1],1.0,f,px*B.cam.w,rad,roomOf(B),first,s);
  }
  f.edge=max(side,0.0); f.tint=(0.90+0.10*mod(over,2.0))*mix(1.0,0.62+0.62*max(dot(facing(lean),facing(lamp)),0.0),uMove[1].y);
  return shown(A,uStyle[0],0.0,f,px*A.cam.w,rad,roomOf(A),first,s);
}

bool circles(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  if(STAGE==47) return ripen(p,px,rad,first,A,B,s);
  if(STAGE==46) return crystal(p,px,rad,first,A,B,s);
  if(STAGE==42) return slice(p,px,rad,first,A,B,s);
  if(STAGE==45) return unreel(p,px,rad,first,A,B,s);
  if(STAGE==44) return settle(p,px,rad,first,A,B,s);
  if(STAGE==43) return unwind(p,px,rad,first,A,B,s);
  if(STAGE==41) return bulge(p,px,rad,first,A,B,s);
  return holes(p,px,rad,first,A,B,s);
}
