// ================= TRANSFORMATIONS: Discs, balls and bands =================
// Stages 20 to 29. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.
//
// Stage 20: one triangle in a space that bends. What it is all about is at the top of ../changes/round.js, which also works out the numbers, in this order:
// uMove[0]  the camera: its pan, and its zoom and turn as one complex number
//       1   k, how space bends; how much of the band's map is at work, and of the quilt's; how many times larger the tile was in A
//       2   the move from the middle of the map to the triangle: a, b
//       3   the second mirror's direction, and the third's normal
//       4   how far off the third mirror is, and the fourth (0: there is none); how far in from its sides the triangle goes; flags, and past the point how much sooner the middle of the screen changes its texture
//       5   the size of a texture's unit, A's and B's; for each which mirror is the one across from its tile's first corner, + 4 if one was passed before, and B's
//           eight times over; how many times larger the tile was in B
//       6,7 from the triangle to where A's texture is, and B's: a turn, a move, and that layout's own k

// Half of up less down, where those are exp(x) and exp(-x), and closely even where the two are nearly the same.
float sinhNear(float x, float up, float down){ return abs(x)<0.2 ? x*(1.0+x*x/6.0*(1.0+x*x/20.0)) : 0.5*(up-down); }

// The map of the band, or on a ball the one that sailors use, and that of the quilt. y becomes the point in a disc (a plane, a ball) that shows there. `beyond` is 1 past
// a disc's edge, where the same disc lies turned inside out. Returns how much larger a small step becomes, against how much smaller things are drawn there.
float unmapped(inout vec2 y, float k, float m, float n, bool four, out float beyond){
  float grown=1.0, left=0.0;                       // left: 1 + k |y|^2, where that is worked out more closely than from y
  beyond=0.0;
  if(abs(m)>1e-4){
    vec2 a=2.0*m*y;
    if(k<0.0){
      float up=exp(a.x), down=1.0/up, ch=0.5*(up+down), c=cos(a.y), w=1.0/max(ch+c,1e-7), h2=-m*m/k;
      y=vec2(sinhNear(a.x,up,down),sin(a.y))*w/m;
      grown=2.0*w;
      if(h2>0.25) left=((h2-1.0)*ch+(h2+1.0)*c)*w/h2;
    } else {
      float up=exp(a.y), down=1.0/up, w=1.0/max(cos(a.x)+0.5*(up+down),1e-7);
      y=vec2(sin(a.x),sinhNear(a.y,up,down))*w/m;
      grown=2.0*w;
    }
  }
  if((FAMILY_A==22 || FAMILY_B==22 || FAMILY_A<0) && n>0.003){
    float steep=four ? 1.8542305 : 3.0599081, wide=n*steep, h2=-wide*wide/k;
    Layer floor0=uLayer[0];
    vec2 at0=n*y, sl;
    Fold f=plainFold();
    f.back=at0; f.odd=0.0;
    if(dot(at0,at0)>0.08) f=patches(floor0,at0,four);         // (that is inside the middle one)
    vec2 w=f.back*steep;
    sl=vec2(steep,0.0);
    if(dot(w,w)>0.16) w=pressed(f.back,four,sl);
    else {                                         // near a patch's middle the first few terms of a series are closer, as a sine of something small is only roughly known
      vec2 x=cmul(w,w);
      x=four ? cmul(x,x) : cmul(x,w);
      vec2 x2=cmul(x,x), one=vec2(1.0,0.0);
      sl=steep*(four ? one+0.5*x+0.075*x2 : one-0.6666667*x+0.2222222*x2);
      w=cmul(w,four ? one+0.1*x+0.0083333*x2 : one-0.1666667*x+0.0317460*x2);
    }
    float grow=length(sl)*n/wide, ww=dot(w,w);
    if(f.odd<0.5) y=w/wide;
    else if(k<0.0){ beyond=1.0; y=w*h2/wide; grown*=grow*h2; left=1.0-ww*h2; return grown/max(left,1e-6); }
    else { ww=max(ww,1e-6); y=w/(ww*wide); grow/=ww; }
    grown*=grow; left=0.0;
  }
  if(left==0.0) left=1.0+k*dot(y,y);
  if(k<0.0 && left<0.0){ y/=-k*dot(y,y); beyond=1.0; }
  return grown/max(abs(left),1e-6);
}

// From the triangle to where a layout's texture is: m as in uMove[6]. fit: a tile takes its picture with it as it grows, so that it shows as much of it as at rest. grown: how much larger a small step becomes.
vec2 textured(vec2 z, bool turned, vec4 m, float unit, float fit, out float grown){
  z*=fit;
  if(turned) z.y=-z.y;
  vec2 low=vec2(1.0,0.0)-m.w*cmul(vec2(m.y,-m.z),z);
  grown=fit*(1.0+m.w*dot(m.yz,m.yz))/(dot(low,low)*unit);
  return cmul(vec2(cos(m.x),sin(m.x)),cdiv(z+m.yz,low))/unit;
}

// The swelling cloth, with its walls and balls wherever they have got to: foldSwell in folds.glsl without the tiles. L is as there, but for cam.xy, where the
// middle cell is, p1.x, 1 if that is an odd one, and anim.z, how much of its shade is left. Returns how much larger a small step becomes.
float swollen(Layer L, inout vec2 y, out float shade){
  y+=L.cam.xy;
  Layer room=L;
  room.p0.zw=vec2(0.0,1.0);
  Fold f=foldRoom(room,y);
  float size=L.p0.x, reach=L.p1.y*size, k=L.p0.z, t=length(f.back)/reach, grown=1.0;
  vec2 d=f.back, raw;
  if(L.p0.y>0.5) raw=y-size*floor(y/size+0.5);
  else {
    float tall=1.41421356*size;
    vec2 H=tall*vec2(2.0,1.1547005), b=y+vec2(0.6666667*tall,0.0);
    vec2 a1=y-H*floor(y/H+0.5), a2=y-H*(floor(y/H)+0.5), b1=b-H*floor(b/H+0.5), b2=b-H*(floor(b/H)+0.5);
    raw=dot(a1,a1)<dot(a2,a2) ? a1 : a2;
    b=dot(b1,b1)<dot(b2,b2) ? b1 : b2;
    if(dot(b,b)<dot(raw,raw)) raw=b;
  }
  vec3 lamp=normalize(vec3(L.anim.xy,0.7));
  bool dent=L.p0.w*mod(f.odd+L.p1.x,2.0)>0.5;
  float far=length(raw/reach+lamp.xy*0.42);
  shade=dent ? 1.0 : mix(1.0,0.45,smoothstep(1.12,0.82,far)*smoothstep(0.0,0.06*size,f.edge));
  if(t<1.0){
    d*=1.0-k*(1.0-t*t);
    vec3 up=vec3(raw/reach,sqrt(1.0-t*t));
    if(dent) up.xy=-up.xy;
    shade=mix(0.34+0.92*max(dot(up,lamp),0.0), shade, smoothstep(0.985,1.0,t));
    grown=1.0-k+3.0*k*t*t;
  }
  shade=mix(1.0,shade,L.anim.z);
  y=d-L.cam.xy;
  return grown;
}

// The limit while new rows of its largest tiles come out of the middle: see "the limit" in round.js. As limitTile in folds.glsl, for a cell that reaches from -half to
// half, but for tiles further than 1 from the wall, or from the middle if they shrink towards that: they are all of one size, and of kinds 0 and 1 by turns. more0: whether
// there are any of those yet. odd: 1 to have them the other way about.
vec2 limitRows(vec2 z, float way, float half0, bool more0, float odd, out vec2 turn, out float grown, out float kind, out bool fresh){
  vec2 more;
  turn=vec2(1.0,0.0);
  fresh=false;
  if(way>1.5 && (!more0 || max(abs(z.x),abs(z.y))<=1.0)) return limitTile(z,2.0,turn,grown,kind);
  if((way<0.5 || way>1.5) && abs(z.x)>abs(z.y)){ turn=z.x>0.0 ? vec2(0.0,-1.0) : vec2(0.0,1.0); } else if(z.y>0.0) turn=vec2(-1.0,0.0);
  if(way>1.5) turn=-turn;
  z=cmul(z,turn);
  float d=way>1.5 ? z.y : half0+z.y;
  fresh=d>1.0;
  if(!fresh){
    vec2 t=limitTile(vec2(z.x,min(d-1.0,-1e-7)),1.0,more,grown,kind);
    turn=cmul(turn,more);
    return t;
  }
  vec2 g=2.0*vec2(z.x,d), c=floor(g), v=g-c-0.5;
  grown=2.0;
  bool side=abs(v.x)>abs(v.y);
  kind=mod(c.x+c.y+odd+(side ? 1.0 : 0.0),2.0);
  if(side) return v.x<0.0 ? vec2(-v.y,v.x+0.5) : vec2(v.y,0.5-v.x);
  return v.y>0.0 ? vec2(-v.x,0.5-v.y) : vec2(v.x,v.y+0.5);
}
// z: a point of the triangle's plane, which comes back as the one it is like in the triangle. p0: the length of a tile's long side, half the cell's height, half its
// width where its sides stay where they are, how many half-rows there will be; p1: as in foldLimit; anim: way, how much larger all of it is than in the end, and which of the two ways about the cell lies;
// cam: from the triangle's plane to the cell's. t: where it is in its tile, as from limitTile. grow: how much larger a small step becomes. away: how far it is from
// the tile's sides.
void rowed(Layer L, inout vec2 z, bool turned, vec4 m, out vec2 t, out float kind, out float grow, out float away){
  float way=L.anim.x, S=L.p0.x, half0=L.p0.y, grown;
  bool fresh, more0=way>1.5 ? half0>L.p0.z : half0>1.0;
  vec2 ends=vec2(way>0.5 ? L.p0.z : half0, half0), y=(cmul(L.cam.xy,z)+L.cam.zw)*(0.5*L.anim.y/S), n, turn;
  if(way>1.5){                                     // from the wall between two rows of eyes to the nearest eye
    n=floor(0.5*y/ends+vec2(0.5,0.0));
    y=(y-(2.0*n+vec2(0.0,1.0))*ends)*L.anim.zw;
  } else {
    y*=L.anim.zw;
    n=floor(0.5*y/ends+0.5);
    y-=2.0*n*ends;
  }
  y*=1.0-2.0*mod(n,2.0);
  float odd=L.p0.w+n.x+n.y, seam=way>1.5 ? half0-abs(y.y) : way>0.5 ? abs(y.y) : 0.70710678*abs(abs(y.x)-abs(y.y));
  vec2 p=y;
  if(L.p1.x!=0.0){
    t=limitRows(p,way,half0,more0,odd,turn,grown,kind,fresh);
    vec3 k=vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y);
    vec2 w=L.p1.x*(k.x*k.y*(k.x-k.y)*vec2(0.0,-1.0)+0.5*k.y*k.z*(k.y-k.z)*vec2(1.0,1.0)+0.5*k.z*k.x*(k.z-k.x)*vec2(-1.0,1.0));
    p+=cmul(w,vec2(turn.x,-turn.y))/grown;
  }
  t=limitRows(p,way,half0,more0,odd,turn,grown,kind,fresh);
  // each of the new ones is its neighbour's mirror image, and a cell that is a mirror image itself has them the other way about
  if(fresh){ if(mod(kind+n.x+n.y+(L.anim.z*L.anim.w<0.0 ? 1.0 : 0.0),2.0)>0.5) t.x=-t.x; }
  else if(way>0.5 && way<1.5 && p.y>0.0) kind=mod(kind+1.0,3.0);
  away=min(t.y,0.70710678*min(0.5-t.x-t.y,0.5+t.x-t.y));
  if(more0) away=min(away,seam*grown);         // and the lines where the halves meet are drawn like sides, which they are in the end
  away=max(away,0.0)*S;
  grow=0.5*grown*L.anim.y;
  z=cmul(vec2(cos(m.x),-sin(m.x)),(t+vec2(0.5,0.0))*S)-m.yz;
  if(turned) z.y=-z.y;
}
// The picture in a tile of the limit, as at the end of foldLimit. t: where it is in it
vec2 spun(vec2 t, float twist){
  const vec2 mid=vec2(0.0,0.16);
  vec3 k=max(vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y),0.0);
  if(twist!=0.0) t=mid+rot(twist*27.0*k.x*k.y*k.z)*(t-mid);
  k=vec3(0.5-t.x-t.y, 0.5+t.x-t.y, 2.0*t.y);
  vec3 c=vec3(0.5-mid.y,0.5-mid.y,2.0*mid.y), part=k/c;
  float m=min(part.x,min(part.y,part.z));
  k-=m*c;
  return vec2(0.5*abs(part.z==m ? k.x-k.y : part.x==m ? k.y-k.z : k.z-k.x), 0.27*m);
}

// Many layouts have every second tile lighter, or light and dark the other way about. But while no whole number of tiles fits round a corner, the mirrors run on through the
// middles of other tiles, where the picture meets itself but such a count would jump. So before the angles go that swap draws back into one side of each tile, and once the
// new ones are nearly there it spreads from it again. The front is a mirror's line. Returns whether this place has it. by: how far it is from that side, and how far one
// can be. swap: how far the front has come, 0 to 1. edge: how far the nearest line is, on the scale `out0`.
float swapped(float is, vec2 by, float swap, float out0, inout float edge){
  if(swap>=1.0) return is;
  if(is<0.5 || swap<=0.0) return 0.0;
  float d=by.x-swap*by.y;
  edge=min(edge,abs(d)*out0);
  return d<0.0 ? 1.0 : 0.0;
}
// How far the triangle's far corner is, going from its first one along `dir`: to the third mirror, or the fourth if that is nearer
float reached(float p, float c, float k){ return c/max(1e-4,p+sqrt(max(p*p+k*c*c,0.0))); }

// One look at a pixel, for landed(). Handed over one by one these were so many that the compiler made it a call of its own, and all of it a quarter slower.
vec2 hereLamp, hereTile;
vec3 hereOff, hereMet, hereTall;
float hereSize, hereBeyond, hereShade, hereKind;
// What layout L makes of the point z of the triangle: see round_. off: how far it is from each of the first three mirrors, and edge from the nearest of all.
Fold landed(Layer L, vec2 z, float edge, bool turned, vec4 m, float unit, float fit, float wall, float swap){
  Fold f=plainFold();
  float grown, k=uMove[1].x, all=mod(hereMet.x+hereMet.y+hereMet.z+(turned ? 1.0 : 0.0),2.0), far=floor(wall/4.0), which=wall-4.0*far;
  f.q=textured(z,turned,m,unit,fit,grown);
  f.size=hereSize*(1.0+k*dot(z,z))*grown;
  float out0=fit*(1.0+m.w*unit*unit*dot(f.q,f.q))/((1.0+k*dot(z,z))*unit);
  f.edge=edge*out0;
  far=mod(far+(which<0.5 ? hereMet.x : which<1.5 ? hereMet.y : hereMet.z),2.0);
  if(isDisc(L)) f.tint=0.82+0.18*swapped(all,vec2(hereOff.z,hereTall.z),swap,out0,f.edge);
  if(isBand(L)) f.tint=0.82+0.18*swapped(mod(all+hereBeyond,2.0),vec2(hereOff.z,hereTall.z),swap,out0,f.edge);
  vec2 by=which<0.5 ? vec2(hereOff.x,hereTall.x) : which<1.5 ? vec2(hereOff.y,hereTall.y) : vec2(hereOff.z,hereTall.z);
  float wide=max(by.x,0.0)*out0;      // from the far side, the only one of the quilt's that has a line, and where the cloth swaps light and dark
  if(isQuilt(L)) f.edge=min(wide, f.edge+0.03*L.anim.x/(1.0001-L.anim.x));        // along the others it is drawn thinner and thinner. anim.x: 1 where none is left of it
  if(isQuilt(L)) f.tint=(0.90+0.10*far)*mix(1.06,0.80,hereBeyond);
  if(abs(L.family-5.0)<0.5){                       // which way its triangle faces, as the light sees it, goes through the same mirrors
    float none, bent=sqrt(max(k,0.0)/m.w);
    vec2 l=textured(hereLamp*bent,turned,m,unit,1.0,none);
    f.tint=mix(1.0, 0.7+0.42*smoothstep(0.1,1.0,0.5+0.5*dot(ontoBall(l),facing(L.anim.zw))), L.p0.x);
  }
  if(isLimit(L)){
    float S=L.p0.x;
    f.odd=L.p0.y>0.5 ? hereKind : all;                 // while new rows come, rowed() knows
    if(f.odd<1.5) f.odd=swapped(f.odd,vec2(hereOff.z,hereTall.z),swap,out0,f.edge);
    f.q=spun(L.p0.y>0.5 ? hereTile : f.q/S-vec2(0.5,0.0),L.p1.y);
    f.edge/=S; f.size/=S;
    f.tint=f.odd>1.5 ? 0.9 : 1.06;
  }
  if(L.family>29.5){
    f.tint=hereShade;
    if(L.p1.z>0.5) f.edge=wide;
    f.odd=swapped(far,by,L.p1.z>0.5 ? swap : 1.0,out0,f.edge);
  }
  return f;
}

// wave() in main.glsl with a narrower front: some of these tiles are so large that both textures would show at once over too much of the screen
// The same where only a few tiles are on screen, for which those bands would be a few lone pieces: lines along the tile's sides cut it into parts x parts small ones, and the new goes
// from line to line of those. Their corners take turns at being the first, second and third, so that any two neighbours are alike along the line between them
float finer(float parts, float pair, bool other){
  vec3 b=max(hereOff/hereTall, 0.0); b*=parts/(b.x+b.y+b.z);
  vec3 n=floor(b), f=b-n;
  if(f.x+f.y+f.z>1.5) f=vec3(1.0-f.y,1.0-f.x,1.0-f.z);
  float turn=mod(pair-n.x+n.y+2.0+3.0*parts,3.0);
  vec2 two=max(turn<0.5 ? f.xy : turn<1.5 ? f.yz : f.zx, 1e-7);
  return (other ? two.y : two.x)/(two.x+two.y);
}
float swept(float order){
  float band=0.4*uBand;
  order=clamp(order,0.0,1.0);
  return smoothstep(order-band, order+band, mix(-band, 1.0+band, uMorph));
}

float mostLooks=6.0;                              // how many looks across a pixel it may take, for main(): the quilt is crowded in so many places that more than 3 would be slow, and so would they be where two textures show

// All the mirrors that one look at a pixel met, as a single move, so that the next looks at the same pixel need not meet them one by one. As the moves in uMove, of the
// point or, if heldTurned, of its mirror image. heldMet: how often it met each of the first three
bool heldReady=false, heldTurned=false;
vec2 heldA=vec2(1.0,0.0), heldB=vec2(0.0);
vec3 heldMet=vec3(0.0);
vec2 moved(vec2 a, vec2 b, float k, vec2 z){ return cdiv(cmul(a,z)+b, vec2(a.x,-a.y)-k*cmul(vec2(b.x,-b.y),z)); }
void meet(vec2 p, vec2 q, float k){                // one more mirror: first the mirror image, then the move p, q
  vec2 a=vec2(heldA.x,-heldA.y), b=vec2(heldB.x,-heldB.y);
  heldTurned=!heldTurned;
  heldA=cmul(p,a)-k*cmul(q,vec2(b.x,-b.y)); heldB=cmul(p,b)+cmul(q,vec2(a.x,-a.y));
}
bool curved(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  float k=uMove[1].x, c=uMove[4].x, c4=uMove[4].y, d3=0.0, d4=0.0, away=-1.0;
  hereSize=length(uMove[0].zw); hereShade=1.0; hereBeyond=0.0; hereLamp=vec2(0.0); hereMet=vec3(0.0); hereTile=vec2(0.0); hereKind=0.0;
  vec2 y=cmul(uMove[0].zw,p)+uMove[0].xy, way=uMove[3].xy, third=uMove[3].zw, nrm=vec2(-way.y,way.x);
  if(FAMILY_A==30) hereSize*=swollen(A,y,hereShade);
  else if(FAMILY_B==30) hereSize*=swollen(B,y,hereShade);
  bool four=(FAMILY_A==22 ? A.p0.y : B.p0.y)>0.5;
  hereSize*=unmapped(y,k,uMove[1].y,uMove[1].z,four,hereBeyond);

  // the move to the triangle, which the ball's light has to make too
  vec2 a=uMove[2].xy, b=uMove[2].zw, high=vec2(a.x,-a.y), low=-k*vec2(b.x,-b.y);
  vec2 z=cdiv(cmul(a,y)+b, high+cmul(low,y));
  bool lit=FAMILY_A==5 || FAMILY_B==5;
  if(lit && k>0.0){ hereLamp=offBall(facing(FAMILY_A==5 ? A.anim.xy : B.anim.xy))/sqrt(k); hereLamp=cdiv(cmul(a,hereLamp)+b, high+cmul(low,hereLamp)); }

  // fold along the first three mirrors until none is in the way, and only then along the fourth
  vec2 fourth=-way*sqrt(max(0.0,1.0-k*c4*c4));
  if(FAMILY_A==20 && A.p0.y>0.5){                  // the limit's rows are not all alike yet
    float grow;
    rowed(A,z,mod(floor(uMove[4].w),2.0)>0.5,uMove[6],hereTile,hereKind,grow,away);
    hereSize*=grow;
  }
  if(!first && c4<=0.0){
    if(!heldReady){
      heldReady=true;
      vec2 at=z;
      for(int i=0;i<48;i++){
        bool still=true;
        if(at.y<0.0){ at.y=-at.y; heldMet.x+=1.0; meet(vec2(1.0,0.0),vec2(0.0),k); still=false; }
        float dn=dot(at,nrm);
        if(dn>0.0){ at-=2.0*dn*nrm; heldMet.y+=1.0; meet(way,vec2(0.0),k); still=false; }
        d3=2.0*dot(third,at)+c*(1.0-k*dot(at,at));
        if(d3<0.0){ at=(at-d3*third)/(1.0-d3*k*c); heldMet.z+=1.0; meet(vec2(-third.y,third.x),vec2(0.0,c),k); still=false; }
        if(still) break;
      }
    }
    hereMet=heldMet;
    if(heldTurned){ z.y=-z.y; hereLamp.y=-hereLamp.y; }
    z=moved(heldA,heldB,k,z);
    if(lit) hereLamp=moved(heldA,heldB,k,hereLamp);
  }
  for(int i=0;i<48;i++){
    bool still=true;
    if(z.y<0.0){ z.y=-z.y; hereLamp.y=-hereLamp.y; hereMet.x+=1.0; still=false; }
    float dn=dot(z,nrm);
    if(dn>0.0){ z-=2.0*dn*nrm; hereLamp-=2.0*dot(hereLamp,nrm)*nrm; hereMet.y+=1.0; still=false; }
    d3=2.0*dot(third,z)+c*(1.0-k*dot(z,z));
    if(d3<0.0){
      z=(z-d3*third)/(1.0-d3*k*c); hereMet.z+=1.0; still=false;
      if(lit){ float dl=2.0*dot(third,hereLamp)+c*(1.0-k*dot(hereLamp,hereLamp)); hereLamp=(hereLamp-dl*third)/(1.0-dl*k*c); }
    }
    if(!still) continue;
    if(c4<=0.0) break;
    d4=2.0*dot(fourth,z)+c4*(1.0-k*dot(z,z));
    if(d4>=0.0) break;
    z=(z-d4*fourth)/(1.0-d4*k*c4);
    if(lit){ float dl=2.0*dot(fourth,hereLamp)+c4*(1.0-k*dot(hereLamp,hereLamp)); hereLamp=(hereLamp-dl*fourth)/(1.0-dl*k*c4); }
  }

  // how far it is from each mirror
  d3/=1.0+sqrt(max(1.0-k*c*d3,0.0));
  hereOff=vec3(z.y,-dot(z,nrm),d3);
  float edge=min(min(hereOff.x,hereOff.y),hereOff.z);
  if(c4>0.0) edge=min(edge, d4/(1.0+sqrt(max(1.0-k*c4*d4,0.0))));
  edge=max(edge,0.0);
  if(away>=0.0) edge=away;

  // When a tile's texture changes: it spreads from one corner, or from the side across from it, or from all its sides
  float flags=floor(uMove[4].w), soon=uMove[4].w-flags-0.5, turnedB=mod(floor(flags/2.0),2.0), parts=1.0+floor(flags/36.0), kind=mod(floor(flags/4.0),9.0), plain=1.0+k*dot(z,z), order;
  // how far each corner is from the mirror across from it. The last of the old texture, and the first of the new, has to lie on a mirror: off them all it would be loose specks
  float tip=reached(-dot(third,way),c,k), near0=reached(-third.x,c,k);
  if(c4>0.0) tip=min(tip,reached(sqrt(max(1.0-k*c4*c4,0.0)),c4,k));
  hereTall=vec3(tip*way.y,near0*way.y,0.5*c);
  if(kind<0.5) order=1.0-hereOff.x/hereTall.x*(1.0+k*tip*tip)/plain;
  else order=kind>1.5 ? 1.0-2.0*d3/(plain*c) : 2.0*d3/(plain*c);
  if(kind>2.5){                                    // from one mirror to another, so that the first of the new and the last of the old are bands along whole mirrors
    float pair=mod(kind,3.0);
    vec2 two=max(pair<0.5 ? hereOff.xy : pair<1.5 ? hereOff.yz : hereOff.zx, 1e-7);
    order=(kind>5.5 ? two.y : two.x)/(two.x+two.y);
    if(parts>1.5) order=finer(parts, pair, kind>5.5);
  }
  order=clamp(order,0.0,1.0);
  float swaps=fract(uMove[5].z), swapA=clamp(1.0-2.0*swaps,0.0,1.0), swapB=swaps>0.9985 ? 1.0 : clamp(2.0*swaps-1.0,0.0,1.0);
  float wallB=floor(uMove[5].z/8.0), lead=0.5*abs(soon), outer=clamp(rad/2.2,0.0,1.0);
  float w=uMorph;
  if(w>0.0 && w<1.0){
    w=swept(mix(order+0.48*order*(1.0-order)*(noise(z*4.0+7.7)-0.5), soon>0.0 ? outer : 1.0-outer, lead));
    // Where a tile is only a few pixels wide the front is as sharp as they are, and so many looks at a pixel need only one texture each
    float few=px*hereSize*plain/(4.0*uMove[4].z);
    w=clamp((w-0.5)*(1.0+60.0*smoothstep(0.03,0.15,few))+0.5,0.0,1.0);
  }
  w=w<0.001 ? 0.0 : w>0.999 ? 1.0 : w;

  if(!first){
    if(w<0.5){
      Fold f=landed(A,z,edge,mod(flags,2.0)>0.5,uMove[6],uMove[5].x,uMove[1].w,floor(uMove[5].z)-8.0*wallB,swapA);
      if(dwindles(A)) s.crowding=px*f.size/roomOf(A);
      s.crowding=max(s.crowding,bare(A,f,px));
      s.w=0.0; s.F=fields(A,uStyle[0],f,px,rad,1.0);
    } else {
      Fold f=landed(B,z,edge,turnedB>0.5,uMove[7],uMove[5].y,uMove[5].w,wallB,swapB);
      if(dwindles(B)) s.crowding=px*f.size/roomOf(B);
      s.crowding=max(s.crowding,bare(B,f,px));
      s.w=1.0; s.F=fields(B,uStyle[1],f,px,rad,1.0); s.style=uStyle[1];
    }
    return true;
  }
  Fold fa=plainFold(), fb=plainFold();
  if(w<1.0){
    fa=landed(A,z,edge,mod(flags,2.0)>0.5,uMove[6],uMove[5].x,uMove[1].w,floor(uMove[5].z)-8.0*wallB,swapA);
    if(dwindles(A)) s.crowding=px*fa.size/roomOf(A);
    s.crowding=max(s.crowding,bare(A,fa,px));
  }
  if(w>0.0){
    fb=landed(B,z,edge,turnedB>0.5,uMove[7],uMove[5].y,uMove[5].w,wallB,swapB);
    if(dwindles(B)) s.crowding=max(s.crowding,px*fb.size/roomOf(B));
    s.crowding=max(s.crowding,bare(B,fb,px));
  }
  mostLooks=isQuilt(A) && w<0.5 || isQuilt(B) && w>=0.5 || w>0.0 && w<1.0 ? 3.0 : 6.0;
  if(first && s.crowding>0.12) return false;       // CROWDED in main.glsl
  Fields FA=emptyFields(), FB=emptyFields();
  if(w<1.0) FA=fields(A,uStyle[0],fa,px,rad,1.0-w);
  if(w>0.0) FB=fields(B,uStyle[1],fb,px,rad,w);
  s.w=w; s.F=FA;
  if(w>0.0){ s.F=mixFields(FA,uStyle[0],FB,uStyle[1],w); s.style=mixStyle(uStyle[0],uStyle[1],w); }
  return true;
}

bool round_(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  return curved(p,px,rad,first,A,B,s);
}
