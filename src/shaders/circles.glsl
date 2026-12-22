// ================= TRANSFORMATIONS: Circles, and the layouts hardest to join =================
// Stages 40 to 49. A point p on screen is given its Fields in `s`, as picture() in main.glsl does for the other stages. See Shown in shade.glsl.
//
// All of these find the one real cell first, with mirrors that are on the move, and only then ask which of the two scenes that place in it belongs to. So the
// line between the two is mirrored like everything else.

// Hands over the fields of one scene. f: where the point is in it. px: the size of a pixel in its layout, before any mirror.
bool shown(Layer L, Style st, float which, Fold f, float px, float rad, float room, bool first, inout Shown s){
  s.crowding=px*f.size/room;
  if(first && s.crowding>CROWDED) return false;
  s.F=fields(L,st,f,px,rad,1.0); s.style=st; s.w=which;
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

bool circles(vec2 p, float px, float rad, bool first, Layer A, Layer B, inout Shown s){
  return holes(p,px,rad,first,A,B,s);
}
