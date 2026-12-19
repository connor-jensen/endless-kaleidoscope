// ================= MATERIALS =================
// A recipe does not paint. It measures: for a point inside the mirrors it returns a few plain numbers, and
// shade.glsl turns those into colour. Keeping the two apart is what lets two materials morph. Their numbers are
// mixed first and coloured once, so the picture only ever has one set of edges.
//
// Two kinds of number come back:
//   smooth ones (tone, accent, light, glow, wash, sink), which two scenes mix in proportion;
//   line layers (bright, dark, rim), which are never mixed: each scene draws its own, at a width in proportion to its
//   presence, and they are laid over one another.

struct Fields {
  float tone;     // where on the colour ramp: 0 dark base, rising through deep and mid to bright
  float accent;   // how strongly this spot calls for the accent colour (thresholded later, by the style)
  float light;    // shading: multiplies the colour, 1 is neutral
  float glow;     // highlights: adds the bright colour
  float wash;     // 1 where detail is finer than a pixel and should settle to one colour
  float blend;    // which colour: 0 a plain mix of deep and mid, 1 the texture's true average, which hides the disc's edge
  float sink;     // 1 where the picture should sink to the base colour
  float bright;   // bright lines: frost on cell borders, bright mirror lines
  float dark;     // dark lines: seams between bands, veins along mirrors
  float rim;      // rings of light round bubbles, which lie over everything
};

Fields emptyFields(){ return Fields(0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0); }

// Lays one line layer over another.
float over(float a, float b){ return 1.0-(1.0-a)*(1.0-b); }

// 0. Ribbons: curtains of light over a dark ground, with stars in the gaps.
void ribbons(vec2 s, float rad, vec4 knobs, inout Fields F){
  float w=fbm(s*1.1+vec2(0.0,uTime*0.035));
  float v=fbm(vec2(s.x*knobs.x+w*1.8, s.y*0.85-uTime*0.025));
  float curtain=smoothstep(0.26,0.6,v);
  float rays=0.62+0.38*sin(s.x*knobs.y+w*10.0+s.y*4.0);
  float hue=fbm(s*0.75+9.3)+0.16*(rad-0.9);
  float lit=curtain*rays*1.3+v*v*v*0.45;
  F.tone=lit*(1.0+0.3*smoothstep(0.62,0.8,hue))+0.06*smoothstep(0.0,1.7,rad);
  F.accent=hue;
  vec2 g=s*30.0;
  float star=step(0.982,hash21(floor(g)))*smoothstep(0.4,0.0,length(fract(g)-0.5));
  F.glow=star*(1.0-curtain)*0.85*knobs.z;
}

// 1. Crystals: facets, each its own shade, with frost along the borders.
void crystals(vec2 s, float pm, float presence, inout Fields F){
  s=rot(0.4)*s;
  vec3 vo=voronoi(s+0.4*vec2(fbm(s*1.3), fbm(s*1.3+4.1)));
  float depth=fbm(s*0.8+2.0+uTime*0.01);
  float id=mix(0.5, vo.z, smoothstep(0.0, max(0.06,2.5*pm), vo.y));   // facets meet at a shared middle value, so tone has no jumps
  F.tone=id*0.55+depth*0.65;
  F.accent=id;
  F.light=0.7+0.3*smoothstep(0.0, max(0.09,3.0*pm), vo.y);
  F.glow=pow(max(1.0-vo.x,0.0),7.0)*0.2;
  F.bright=line(vo.y, 0.03, 2.0*pm, presence)*0.6;
}

// 2. Strata: bands of flat colour, cut by dark seams. The bands cycle deep, mid, bright, accent, base, half accent.
float bandTone(float h){ return h<0.5 ? 0.33 : h<1.5 ? 0.66 : h<2.5 ? 1.0 : h<3.5 ? 0.66 : h<4.5 ? 0.0 : 0.66; }
float bandAccent(float h){ return h<2.5 ? 0.0 : h<3.5 ? 1.0 : h<4.5 ? 0.0 : 0.5; }
void strata(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  vec3 w=fbmSlope(s*0.9), v=fbmSlope(vec2(s.x*0.7,s.y*2.1)+w.x*2.3);
  float bands=v.x*knobs.x;
  vec2 slope=knobs.x*(v.yz*vec2(0.7,2.1)+(v.y+v.z)*2.3*0.9*w.yz);
  float bw=min(1.18*pm*length(slope),4.0);       // one pixel, measured in bands
  float fb=fract(bands);
  float h=mod(floor(bands),6.0);
  float d=min(fb,1.0-fb);                        // distance to the nearest seam
  float hn=mod(h+(fb<0.5 ? 5.0 : 1.0),6.0);      // the band on the other side of that seam
  float own=0.5+0.5*smoothstep(0.0, max(0.03,bw), d);   // neighbours meet half-way at the seam, so tone has no jumps
  F.tone=mix(bandTone(hn), bandTone(h), own);
  F.accent=mix(bandAccent(hn), bandAccent(h), own);
  F.light=0.9+0.2*noise(s*13.0);
  F.wash=smoothstep(0.35,0.9,bw);
  F.dark=line(d, 0.1, 1.5*bw, presence);
}

// 3. Foliage: soft masses climbing the whole ramp, with blossoms of the accent colour.
void foliage(vec2 s, inout Fields F){
  float w=fbm(s*1.1);
  F.tone=fbm(s*1.5+w*1.9+vec2(uTime*0.012,0.0));
  F.accent=fbm(s*2.1+7.7);
}

// 4. Polyps: discs of colour on dark water, each with a pale heart, under moving caustics.
void polyps(vec2 s, float pm, inout Fields F){
  vec2 wv=vec2(fbm(s*1.2+uTime*0.03), fbm(s*1.2+5.2));
  vec3 vo=voronoi(s*1.5+wv*0.7);
  float id=vo.z;
  float gap=smoothstep(0.0, max(0.05,3.7*pm), vo.y);          // a sliver of water between neighbours
  float disc=smoothstep(0.5,0.3,vo.x)*gap;
  float heart=smoothstep(0.1,0.05,vo.x)*0.7;
  float discTone = id<0.5 ? 0.6 : id<0.72 ? 1.0 : 0.6;        // mid, mid, bright, mid
  float discAccent = id<0.25 ? 1.0 : id<0.72 ? 0.0 : 0.5;     // accent, none, none, half
  F.tone=mix(mix(0.227, discTone, disc), 1.0, heart);
  F.accent=discAccent*disc*(1.0-heart);
  F.light=0.72+0.4*smoothstep(0.4,0.0,vo.x);
  float ca=fbm(s*2.2+wv*2.4+uTime*0.06);
  F.glow=pow(max(1.0-abs(2.0*ca-1.0),0.0),7.0)*0.3;
}

// 6. Silk: folded cloth, lit by a lamp. Its height is smooth and known exactly, slope included, so it can be shaded properly.
// `lamp` points from here to a spot over the corner where the cell's own mirrors meet. The mirrors that cross there pass
// through the lamp, so their reflections agree on where the light comes from, and the relief reads the same way on both
// sides of them.
void silk(vec2 s, vec2 lamp, float pm, inout Fields F){
  // Bend the cloth by sliding it along itself, in one direction after another. Sliding never squashes it.
  vec2 p=s;
  mat2 bend=mat2(1.0);                            // how p changes with s, to carry slopes back
  float turn=0.4, f=1.1;
  for(int i=0;i<4;i++){
    vec2 d=vec2(cos(turn),sin(turn)), along=vec2(-d.y,d.x);
    float a=f*dot(d,p)+uTime*0.02*float(i+1)+2.4*float(i);
    bend+=outerProduct(along*0.62*cos(a), d*bend);
    p+=along*0.62/f*sin(a);
    turn+=1.9; f*=1.45;
  }
  // Pleats: round backs with narrow valleys between them, and a finer, shallower set crossing at a slant.
  vec2 n1=vec2(0.0,2.6), n2=vec2(1.9,3.6);
  float a1=dot(p,n1), a2=dot(p,n2)+0.8*sin(a1);
  float r1=sqrt(pow(cos(a1),2.0)+0.03), r2=sqrt(pow(cos(a2),2.0)+0.06);
  float swell=0.5+0.5*sin(0.9*p.x+0.5*p.y);       // where the fine set is raised, and where the cloth lies smooth
  float h=r1+0.34*swell*r2;
  vec2 slope=-sin(a1)*cos(a1)/r1*n1
    -0.34*swell*sin(a2)*cos(a2)/r2*(n2+0.8*cos(a1)*n1)
    +0.34*r2*0.5*cos(0.9*p.x+0.5*p.y)*vec2(0.9,0.5);
  float a3=3.0*a1+2.2*sin(0.7*p.x), slack=0.09*(1.0-0.7*swell);   // creases that run along the pleats
  h+=slack*sin(a3);
  slope+=slack*cos(a3)*(3.0*n1+vec2(1.54*cos(0.7*p.x),0.0));
  slope=slope*bend;                               // the chain rule: slopes in p, carried back to s

  vec3 N=normalize(vec3(-0.42*slope,1.0));
  vec3 toLamp=normalize(vec3(lamp/sqrt(1.0+dot(lamp,lamp)),0.7));
  vec3 H=normalize(toLamp+vec3(0.0,0.0,1.0));
  float facing=smoothstep(-0.15,1.1,dot(N,toLamp)), sheen=max(dot(N,H),0.0);
  float depth=smoothstep(0.1,0.75,h);
  F.tone=facing*(0.25+0.75*depth)+0.16*pow(sheen,14.0)*depth;
  // A second, coloured lamp from the far side catches the slopes the first one leaves in shade.
  F.accent=smoothstep(-0.05,0.6,-dot(N.xy,toLamp.xy))*smoothstep(0.15,0.9,h);
  F.light=0.76+0.18*depth+0.14*facing+0.3*F.accent;
  F.glow=0.5*pow(sheen,110.0)*depth*(1.0-smoothstep(0.02,0.1,pm));   // too small a spark would only glitter
}

// The labyrinth's height, 0 along the bottom of a channel to 1 along the top of a wall, read smoothly between texels.
// One unit of s is one channel and one wall.
float maze(vec2 s, float pm){
  float lod=max(log2(17.6*pm),0.0);
  vec2 x=s*17.6-0.5, i=floor(x), f=x-i;
  vec2 f2=f*f, f3=f2*f;
  vec2 w0=(1.0-3.0*f+3.0*f2-f3)/6.0, w1=(4.0-6.0*f2+3.0*f3)/6.0, w3=f3/6.0, g1=w0+w1, g2=1.0-g1;
  vec4 at=(vec4(i-1.0+w1/g1, i+1.0+w3/g2)+0.5)/256.0;
  return mix(mix(textureLod(uMaze,at.xy,lod).r, textureLod(uMaze,at.zy,lod).r, g2.x),
             mix(textureLod(uMaze,at.xw,lod).r, textureLod(uMaze,at.zw,lod).r, g2.x), g2.y);
}

// 7. Labyrinth: winding channels of even width, like brain coral.
void labyrinth(vec2 s, float pm, inout Fields F){
  float h=maze(s,pm);
  // Mostly the plain height, so that a morph can slide its edges along it, but a little steeper where the style changes
  // colour, so those edges are crisp at any size. They are never steeper than a pixel can show.
  vec3 k=vec3(0.24,0.50,0.91);
  float w=max(0.025,2.2*pm);
  F.tone=0.6*h+0.13*dot(smoothstep(k-w,k+w,vec3(h)),vec3(1.0));
  F.accent=noise(s*0.38+3.7);                     // walls come in two colours, in broad patches
  F.wash=smoothstep(0.09,0.24,pm);
}

// 8. Feathers: overlapping rows of plumes, each with a spine, barbs and an eye. Measured in feathers: one is 1 wide.
const float PLUME=1.15;                          // how long the rounded tip is; above it a feather runs straight to its root
// How far inside a feather a point is (negative outside). t.y runs up from its tip.
float plumeDepth(vec2 t){
  if(t.y>PLUME) return 0.5-abs(t.x);
  vec2 e=vec2(t.x/0.5, (t.y-PLUME)/PLUME);
  float k=length(e);
  return (1.0-k)*k/max(length(e/vec2(0.5,PLUME)),1e-3);
}
void feathers(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  const float SIZE=1.6, ROW=0.82;                // feathers to a unit, and how far each row stands above the last
  vec2 p=s*SIZE;
  float px=pm*SIZE;
  p+=vec2(0.36*sin(p.y*0.51+1.3)+0.10*sin(p.y*1.17+p.x*0.5), 0.40*sin(p.x*0.47+0.4)+0.12*sin(p.x*1.03-p.y*0.4));   // rows bend, as if grown

  // The topmost feather here: the one with the nearest tip below. Each covers the roots of the rows beneath it.
  // The row above is looked at too: it never covers this point, but its shadow falls here.
  float row=floor(p.y/ROW)+1.0, cover=1.0, depth=0.0;
  vec2 t=vec2(0.0), id=vec2(0.0);
  for(int k=0;k<4;k++){
    float r=row-float(k), x=p.x+0.5*mod(r,2.0);
    t=vec2(fract(x)-0.5, p.y-r*ROW);
    depth=plumeDepth(t);
    id=vec2(floor(x),r);
    if(depth>0.0) break;
    cover=min(cover,-depth);                     // how far this point is from the edge lying over it
  }
  depth=max(depth,0.0);

  float side=abs(t.x)*2.0;                       // 0 on the spine, 1 at the edge
  float drift=noise(id*0.31+3.0);               // broad drifts across the plumage, the same for a whole feather
  float luck=hash21(id+0.5);

  // Barbs sweep out from the spine and down towards the tip, a little unevenly, with narrow gaps between them.
  // Finer than a pixel or two, they settle to their average.
  float across=(t.y+1.25*abs(t.x)-0.95*t.x*t.x)*knobs.x+0.6*noise(t*vec2(5.0,9.0)+id*3.7);
  float clear=1.0-smoothstep(0.13,0.34,px*knobs.x*1.5);
  float ridge=0.5+0.5*cos(6.2831853*across);
  float barb=(1.0-ridge*ridge-0.625)*clear;      // 0.625 is its average
  float tone=mix(0.68,0.24,smoothstep(0.1,1.6,t.y))+0.34*(drift-0.5)+0.10*(luck-0.5);
  tone+=barb*(0.08+0.14*side);

  // The eye, a drop hanging in the tip: a pale rim, the accent colour, and a dark heart. Its size drifts over the
  // plumage, and the barbs run on into its edges.
  float size=knobs.y*mix(0.5,1.15,smoothstep(0.25,0.75,drift*0.7+luck*0.3));
  vec2 e=(t-vec2(0.0,0.50))/size;
  e.x*=1.0+0.9*smoothstep(-0.1,0.5,e.y*size);    // narrows towards the spine
  e.y*=0.78;
  float re=length(e)+0.05*barb, aa=max(0.035,1.4*px/size);
  float halo=smoothstep(1.42,1.05,re), rim=smoothstep(1.0+aa,1.0-aa,re), iris=smoothstep(0.88+aa,0.88-aa,re);
  float heart=smoothstep(0.46+aa,0.46-aa,length(vec2(e.x*0.95,e.y+0.20-0.55*abs(e.x)))+0.012*barb);
  tone=mix(tone,0.34+0.1*barb,halo*0.75);        // the plumage darkens round the eye, which sets it off
  tone=mix(tone,0.88,rim);
  tone=mix(tone,0.12,heart);
  F.accent=iris*(1.0-heart);

  // Feathers meet at a shared dark value, on both sides of every edge, so tone has no jumps.
  float nearest=min(depth,cover), own=smoothstep(0.0,max(0.05,2.5*px),nearest);
  F.tone=mix(0.16,tone,own);
  F.accent*=own;
  F.light=(0.78+0.30*smoothstep(0.0,0.3,depth)+0.16*barb-0.16*iris*smoothstep(0.85,0.3,re))*mix(0.42,1.0,smoothstep(0.0,0.36,cover));   // each casts a shadow on the one below
  F.bright=line(abs(t.x), 0.016, 1.5*px, presence)*0.5*smoothstep(0.50+size,0.50+size*1.5,t.y)*own*(1.0-smoothstep(0.02,0.05,px));
  F.dark=line(nearest, 0.02, 1.5*px, presence)*0.6;
}

// 9. Filigree: fine bright scrollwork on a dark ground. Alone among the textures it is not cut out of an endless sheet:
//    it is built to fit the mirrors. In the space between them sits a circle that touches every one, with a scroll
//    curling in from each place it touches, and round every point where mirrors cross sits a rosette that touches the
//    circles. Reflected, the scrolls run on into one another and the rosettes close up.
//    Every motif is drawn in a circle of radius 1; px is the size of a pixel there.

// A stroke of half-width w along d = 0, one pixel soft at its edge. Much finer than a pixel, it dims instead.
void stroke(float d, float w, float px, float ink, float presence, inout Fields F){
  float l=line(max(d-max(w-0.5*px,0.0)*presence,0.0), px, px, presence)*min(1.0,w/(0.4*px));
  F.bright=over(F.bright,l*ink);
}

// How heavy lines are for their motif: large motifs are drawn finer, so a big one is not coarse.
float weight(float px){ return clamp(sqrt(0.15*px*0.5*min(uRes.x,uRes.y)), 0.35, 1.25); }

void jewel(float d, float size, float px, inout Fields F){ F.accent=max(F.accent, smoothstep(size+0.7*px,size-0.7*px,d)); }

// Where a scroll has got to after turning through th: it leaves the circle along its edge, then winds in.
float scrollRadius(float th, float wind){ return exp(-wind*th*th/(th+1.5)); }

// One scroll. touch: the direction of the place it grows from. hand: which way it turns. turn: how far, ending in a bead.
void scroll(vec2 p, float touch, float hand, float wind, float turn, float heavy, float px, float presence, inout Fields F){
  float r=length(p), a=mod((atan(p.y,p.x)-touch)*hand, 6.2831853), W=weight(px)*heavy;
  for(int k=0;k<3;k++){
    float th=a+6.2831853*float(k);
    if(th>turn+0.3) break;
    float slope=wind*th*(th+3.0)/((th+1.5)*(th+1.5)), level=1.0/sqrt(1.0+slope*slope);
    float w=mix(0.012,0.030,smoothstep(0.0,0.4*turn,th))*smoothstep(turn+0.3,turn-0.6,th);      // swells and thins like a pen stroke
    stroke(abs(r-scrollRadius(th,wind))*level, W*w, px, 1.0, presence, F);
    float fine=0.009*smoothstep(0.7,1.6,th)*smoothstep(0.75*turn,0.5*turn,th);                   // a hairline keeps it company
    if(fine>0.0) stroke(abs(r-0.95*scrollRadius(th,0.80*wind))*level, W*fine, px, 0.5, presence, F);
  }
  float e=touch+hand*turn;
  stroke(length(p-scrollRadius(turn,wind)*vec2(cos(e),sin(e))), 0.055*heavy, px, 1.0, presence, F);
}

// A rosette round a point where mirrors cross, as in a rose window: a ring of round foils, then petals, then a jewel.
// r: distance from the point, 1 at the rim. a: angle from one mirror, in radians. angle: between that mirror and the next.
void rosette(float r, float a, float angle, float px, float presence, inout Fields F){
  if(r>1.1) return;
  float u=angle>1.0 ? 0.5*angle : angle, W=weight(px);       // half the angle of one foil
  a=u-abs(mod(a,2.0*u)-u);                                   // from the middle of the nearest foil
  stroke(abs(r-0.975), W*0.022, px, 1.0, presence, F);
  stroke(abs(r-0.905), W*0.008, px, 0.6, presence, F);
  float su=sin(u), D=0.87/(1.0+su), foil=D*su;
  vec2 v=r*vec2(cos(a),sin(a));
  vec2 o=(v-vec2(D,0.0))/foil;                               // inside the foil
  float d=length(o), pf=px/foil;
  stroke(abs(d-1.0), W*0.016/foil, pf, 1.0, presence, F);
  if(d<1.0){                                                 // a sprout: a stem from the middle, two curls rolling off it, and a bud
    scroll((vec2(o.x+0.02,abs(o.y))-vec2(0.0,0.45))/0.45, -0.5*PI, 1.0, 0.22, 9.0, 1.3, pf/0.45, presence, F);
    stroke(length(vec2(max(abs(o.x+0.51)-0.49,0.0),o.y)), W*0.016, pf, 1.0, presence, F);
    jewel(length(vec2(0.62*(o.x-0.64),o.y*(1.0+0.9*smoothstep(0.5,0.9,o.x)))),0.10,pf,F);
  }
  F.tone=max(F.tone, 0.50*smoothstep(1.0,0.4,d));            // glass in the foils
  vec2 tip=0.93*vec2(cos(u),sin(u));                         // beads where two foils meet the rim
  stroke(length(v-tip*0.90), 0.16*foil*(1.0-su), px, 1.0, presence, F);
  // petals, pointing between the foils
  float room=D-foil, x=(u-a)/u, petal=room*(0.36+0.60*(1.0-x)*(1.0-x)*(1.0+2.0*x));
  float slope=room*0.60*6.0*x*(1.0-x)/(u*max(r,0.05));
  stroke(abs(r-petal)/sqrt(1.0+slope*slope), W*0.012, px, 0.85, presence, F);
  stroke(abs(r-0.30*room), W*0.009, px, 0.7, presence, F);
  jewel(r,0.16*room,px,F);
  F.tone=max(F.tone, 0.42*smoothstep(petal,0.4*petal,r));
}

vec2 polarIn(vec2 w, vec2 dir){ return vec2(length(w), atan(abs(w.x*dir.y-w.y*dir.x),dot(w,dir))); }
float angleOf(vec2 v){ return atan(v.y,v.x); }

// What fills a circle with four neighbours. kind 0: scrolls round one centre. 1: four curls, each round its own. 2: a rosette.
void fourfold(vec2 p, float kind, float hand, float wind, float px, float presence, inout Fields F){
  float r=length(p);
  F.wash=smoothstep(0.10,0.32,px);                           // too small to draw: settle to the average
  if(r>1.1) return;
  F.tone=max(F.tone,0.34*smoothstep(1.0,0.1,r));
  if(kind>1.5){ vec2 q=abs(p); if(q.x<q.y) q=q.yx; rosette(r,angleOf(q),0.25*PI,px,presence,F); return; }
  if(kind<0.5){
    for(int k=0;k<4;k++) scroll(p, 0.5*PI*float(k), hand, wind, 4.5, 1.0, px, presence, F);
    jewel(r,0.10,px,F);
    return;
  }
  const float S=0.41421356;                                  // four circles in a circle, all touching
  vec2 dir=abs(p.x)>abs(p.y) ? vec2(sign(p.x),0.0) : vec2(0.0,sign(p.y));
  vec2 c=(p-dir*(1.0-S))/S;
  if(dot(c,c)<1.3) scroll(c, angleOf(dir), hand, 0.62*wind, 10.5, 1.5, px/S, presence, F);
  jewel(r,0.09,px,F);
  stroke(abs(r-0.145),0.011,px,0.8,presence,F);
}

// Motifs on a square grid, for layouts whose mirrors run along one. g: the point, in squares. px: a pixel, in squares.
void filigreeGrid(vec2 g, float kind, float px, float wind, float presence, bool centred, inout Fields F){
  vec2 i=floor(g), c=floor(g+0.5), w=g-c;
  fourfold((g-i-0.5)*2.0, kind, mod(i.x+i.y,2.0)<0.5 ? 1.0 : -1.0, wind, 2.0*px, presence, F);
  const float R=0.20710678;                                  // what the circles leave free round each corner
  if(!centred||c.x>0.5){ w=abs(w); if(w.x<w.y) w=w.yx; rosette(length(w)/R, angleOf(w), 0.25*PI, px/R, presence, F); }
}

void threefold(vec2 p, vec3 touch, float px, float wind, float presence, inout Fields F){
  float r=length(p);
  F.wash=smoothstep(0.10,0.32,px);                           // too small to draw: settle to the average
  if(r>1.1) return;
  F.tone=max(F.tone,0.34*smoothstep(1.0,0.1,r));
  for(int k=0;k<3;k++) scroll(p, touch[k], 1.0, wind, 4.2, 1.0, px, presence, F);
  jewel(r,0.10,px,F);
}

// Motifs in a triangle.
void filigreeTriangle(vec2 q, vec2 A, vec2 B, vec2 C, float px, float wind, float presence, inout Fields F){
  float a=length(B-C), b=length(C-A), c=length(A-B), semi=0.5*(a+b+c);
  vec2 mid=(a*A+b*B+c*C)/(a+b+c);
  float rad=sqrt((semi-a)*(semi-b)*(semi-c)/semi);
  vec2 ta=mix(B,C,(semi-b)/a), tb=mix(C,A,(semi-c)/b), tc=mix(A,B,(semi-a)/c);
  threefold((q-mid)/rad, vec3(angleOf(ta-mid),angleOf(tb-mid),angleOf(tc-mid)), px/rad, wind, presence, F);
  for(int k=0;k<3;k++){
    vec2 V=k==0?A:k==1?B:C, N=k==0?B:k==1?C:A;
    float far=length(V-mid), R=far-rad;
    vec2 pol=polarIn(q-V,normalize(N-V));
    rosette(pol.x/R, pol.y, 2.0*asin(rad/far), px/R, presence, F);
  }
}

// Motifs in a tile of the hyperbolic disc, which has two straight sides and a curved one.
void filigreeDisc(vec2 q, Layer L, float px, float wind, float presence, inout Fields F){
  float al=L.p0.w, HR=L.p1.x, HD=L.p1.y, sb=sin(0.5*al), cb=cos(0.5*al);
  float m=HD*cb+HR*sb, t=(m-sqrt(m*m-cb*cb))/(cb*cb);        // how far out the middle of the circle is
  vec2 mid=t*vec2(cb,sb), ray=vec2(cos(al),sin(al));
  threefold((q-mid)/(t*sb), vec3(-0.5*PI, al+0.5*PI, angleOf(vec2(HD,0.0)-mid)), px/(t*sb), wind, presence, F);
  float along=t*cb;                                          // the circle touches the straight sides this far from the corner between them
  for(int k=0;k<3;k++){
    vec2 V=k==0?vec2(0.0):k==1?vec2(HD-HR,0.0):L.p1.z*ray;
    vec2 T=k==2?along*ray:vec2(along,0.0), dir=k==0?vec2(1.0,0.0):k==1?vec2(-1.0,0.0):-ray;
    float angle=k==0?al:k==1?0.5*PI:acos(clamp(HD/HR*sin(al),-1.0,1.0));
    vec2 conj=vec2(V.x,-V.y), den=vec2(1.0,0.0)-cmul(conj,q);    // moved to the middle of the disc, where a corner's mirrors are straight
    float R=length(cdiv(T-V,vec2(1.0,0.0)-cmul(conj,T)))*(1.0-sin(0.5*angle))/cos(0.5*angle);
    vec2 pol=polarIn(cdiv(q-V,den),dir);
    rosette(pol.x/R, pol.y, angle, px*(1.0-dot(V,V))/dot(den,den)/R, presence, F);
  }
}

void filigree(Layer L, Fold f, vec2 s, float pq, float presence, inout Fields F){
  float wind=0.33*(1.0+0.08*sin(uTime*0.05));       // the scrolls wind and unwind a little, very slowly
  float kind=L.knobs.y, mixed=abs(kind-1.0)<0.5 ? 0.0 : kind;  // in a square of four, rosettes get one place and not two
  F.tone=0.08;
  if(L.family<0.5){
    float n=L.p0.x, h=PI/n;
    vec2 v=f.q+L.p0.y*vec2(cos(0.5*h),sin(0.5*h));
    float r=length(v), a=angleOf(v), across=max(1.0,floor(h/L.knobs.z+0.5)), r0=L.knobs.x*mix(1.15,1.5,smoothstep(3.0,12.0,n));
    vec2 g=across/h*vec2(log(max(r,1e-4)/r0), a);            // rings of circles, each ring larger than the last
    if(g.x<0.0) rosette(r/r0, a, h, pq/r0, presence, F);
    else filigreeGrid(g, mod(floor(g.x)+kind,3.0), pq*across/(h*r), wind, presence, true, F);
  } else if(L.family<1.5){
    float size=L.p0.x, tall=1.41421356*size;
    vec2 corner=vec2(0.6666667*tall,0.0), turned=corner.x*vec2(-0.5,0.8660254);
    if(L.p0.y>0.5){
      if(L.p0.z>0.5) filigreeTriangle(f.q, vec2(0.0), vec2(0.5*size,0.0), vec2(0.5*size), pq, wind, presence, F);
      else { vec2 g=f.q/size*2.0+1.0; filigreeGrid(g, mod(floor(g.x)+floor(g.y)+mixed,3.0), 2.0*pq/size, wind, presence, false, F); }
    }
    else if(L.p0.z>0.5) filigreeTriangle(f.q, vec2(0.0), corner, tall*vec2(0.1666667,0.2886751), pq, wind, presence, F);
    else filigreeTriangle(f.q, corner, turned, vec2(turned.x,-turned.y), pq, wind, presence, F);
  } else if(L.family<2.5) filigreeDisc(f.q, L, pq, wind, presence, F);
  else {
    float k=L.p1.x>1.5 ? 1.0 : 2.0;
    vec2 g=f.q*k;
    filigreeGrid(g, k<1.5 ? min(kind,1.0) : mod(floor(g.x)+floor(g.y)+mixed,3.0), pq*k, wind, presence, false, F);
  }
  F.bright*=0.78+0.22*smoothstep(0.25,0.65,noise(s*1.4));    // light falls unevenly on the metal, and drifts with it
}

// One scene's fields at a folded point: its material, then its mirror lines laid on top.
// px is the size of a pixel where the point was before it was folded. Every edge is blended over at least that much.
// presence is how much of this pixel belongs to this scene, 0 to 1.
Fields fields(Layer L, Style st, Fold f, float px, float rad, float presence){
  Fields F=emptyFields();
  if(isVoid(L)){
    // The void: a tone just under the bottom of the ramp, so it is the base colour whatever style it borrowed.
    // A texture morphing into it sinks down the ramp, its brightest parts last; one morphing out of it rises.
    F.tone=st.stops.x-st.soft.x-0.05;
    return F;
  }

  float pq=min(px*f.size,1.0);
  float pm=pq*L.mat.w;
  vec2 s=rot(L.mat.z)*(f.q*L.mat.w)+L.mat.xy;     // the material's own pan, zoom and rotation, inside the mirrors
  if(L.recipe<0.5) ribbons(s,rad,L.knobs,F);
  else if(L.recipe<1.5) crystals(s,pm,presence,F);
  else if(L.recipe<2.5) strata(s,pm,L.knobs,presence,F);
  else if(L.recipe<3.5) foliage(s,F);
  else if(L.recipe<4.5) polyps(s,pm,F);
  else if(L.recipe<6.5) silk(s,-(rot(L.mat.z)*(f.q*L.mat.w)),pm,F);
  else if(L.recipe<7.5) labyrinth(s,pm,F);
  else if(abs(L.recipe-8.0)<0.5) feathers(s,pm,L.knobs,presence,F);
  else if(abs(L.recipe-9.0)<0.5) filigree(L,f,s,pq,presence,F);

  F.wash=max(F.wash, smoothstep(0.3,0.85,pm));
  F.bright*=1.0-F.wash;                           // the material's own lines wash out with it
  F.dark*=1.0-F.wash;

  // mirror lines, drawn over the material
  float vein=smoothstep(0.0, max(2.0*L.lines.z,2.0*pq), f.edge);
  if(L.recipe>5.5 && L.recipe<7.5) vein=1.0;       // silk and labyrinths run on across a mirror, so no line is drawn there
  float lined=1.0;
  if(isDisc(L)){ F.blend=1.0; lined=1.0-F.wash; }  // where the disc's tiles are too small to see, so are its lines
  F.light*=mix(0.91, f.tint, vein);
  F.bright=over(F.bright, line(f.edge-0.5*pq, L.lines.z, 1.5*pq, presence)*L.lines.x*lined);
  F.dark=over(F.dark, line(f.edge, 2.0*L.lines.z, 2.0*pq, presence)*L.lines.y*lined);
  if(f.rimDist<999.0) F.rim=line(f.rimDist, 0.16, 1.5*RIM*pq/max(f.fade*f.fade,1e-3), presence)*0.9*L.lines.w*min(1.0,2.0*presence);   // (it is wide, so where little of its scene is left it dims too, or it would leave slivers)

  if(isBubbles(L)) F.wash=max(F.wash,1.0-f.fade);   // its tiles are everywhere: were they to sink, the picture would be full of dark specks
  else F.sink=1.0-f.fade;
  F.bright*=f.fade;
  F.dark*=f.fade;
  return F;
}
