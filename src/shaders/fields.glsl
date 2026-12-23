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
  float blend;    // which colour: 0 a plain mix of deep and mid, 1 the texture's true average, for where tiles shrink to nothing
  float bright;   // bright lines: frost on cell borders, bright mirror lines
  float dark;     // dark lines: seams between bands, veins along mirrors
  float rim;      // rings of light round bubbles, which lie over everything
};

Fields emptyFields(){ return Fields(0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0); }

// Lays one line layer over another.
float over(float a, float b){ return 1.0-(1.0-a)*(1.0-b); }

// 0. Ribbons: curtains of light over a dark ground, with stars in the gaps.
// knobs: how narrow the curtains are, how fine their rays, 1 for stars, and how far they sway.
void ribbons(vec2 s, float rad, vec4 knobs, inout Fields F){
  float w=fbm(s*1.1+vec2(0.0,uTime*0.035));
  float v=fbm(vec2(s.x*knobs.x+w*knobs.w, s.y*0.85-uTime*0.025));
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
// knobs: how melted they are (0 is cut dead straight), how drawn out, how far each is cut into smaller ones, and how wide the frost is.
void crystals(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  s=rot(0.4)*s*vec2(knobs.y,1.0/knobs.y);
  pm*=knobs.y;
  vec3 vo=voronoi(s+knobs.x*vec2(fbm(s*1.3), fbm(s*1.3+4.1)));
  if(knobs.z>0.0){                                // the small facets meet at a middle value too, and level out towards the large one's border
    vec3 cut=voronoi(s*2.3+9.0+vo.z*7.0);
    vo.z=mix(vo.z, mix(0.5,cut.z,smoothstep(0.0,max(0.06,5.8*pm),cut.y)), knobs.z*smoothstep(0.0,max(0.12,2.5*pm),vo.y));
  }
  float depth=fbm(s*0.8+2.0+uTime*0.01);
  float id=mix(0.5, vo.z, smoothstep(0.0, max(0.06,2.5*pm), vo.y));   // facets meet at a shared middle value, so tone has no jumps
  F.tone=id*0.55+depth*0.65;
  F.accent=id;
  F.light=0.7+0.3*smoothstep(0.0, max(0.09,3.0*pm), vo.y);
  F.glow=pow(max(1.0-vo.x,0.0),7.0)*0.2;
  F.bright=line(vo.y, knobs.w, 2.0*pm, presence)*0.6;
}

// 2. Strata: bands of flat colour, cut by dark seams. There are six kinds: deep, mid, bright, accent, base, half accent.
// knobs: how many bands, how turbulent they are, how drawn out, and the order their colours come in.
float bandTone(float h){ return h<0.5 ? 0.33 : h<1.5 ? 0.66 : h<2.5 ? 1.0 : h<3.5 ? 0.66 : h<4.5 ? 0.0 : 0.66; }
float bandAccent(float h){ return h<2.5 ? 0.0 : h<3.5 ? 1.0 : h<4.5 ? 0.0 : 0.5; }
// Which kind the h-th band is: each in turn, light against dark, up the ramp and down again, or the accent on either side of the light.
float bandKind(float h, float order){
  if(order<0.5) return h;
  if(order<1.5) return h<0.5 ? 4.0 : h<1.5 ? 2.0 : h<2.5 ? 0.0 : h<3.5 ? 2.0 : h<4.5 ? 4.0 : 3.0;
  if(order<2.5) return h<0.5 ? 4.0 : h<1.5 ? 0.0 : h<2.5 ? 1.0 : h<3.5 ? 2.0 : h<4.5 ? 1.0 : 0.0;
  return h<0.5 ? 4.0 : h<1.5 ? 3.0 : h<2.5 ? 2.0 : h<3.5 ? 3.0 : h<4.5 ? 4.0 : 0.0;
}
void strata(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  vec2 drawn=1.21243557*vec2(1.0/knobs.z,knobs.z);
  vec3 w=fbmSlope(s*0.9), v=fbmSlope(s*drawn+w.x*knobs.y);
  float bands=v.x*knobs.x;
  vec2 slope=knobs.x*(v.yz*drawn+(v.y+v.z)*knobs.y*0.9*w.yz);
  float bw=min(1.18*pm*length(slope),4.0);       // one pixel, measured in bands
  float fb=fract(bands);
  float h=mod(floor(bands),6.0);
  float d=min(fb,1.0-fb);                        // distance to the nearest seam
  float hn=mod(h+(fb<0.5 ? 5.0 : 1.0),6.0);      // the band on the other side of that seam
  h=bandKind(h,knobs.w); hn=bandKind(hn,knobs.w);
  float own=0.5+0.5*smoothstep(0.0, max(0.03,bw), d);   // neighbours meet half-way at the seam, so tone has no jumps
  F.tone=mix(bandTone(hn), bandTone(h), own);
  F.accent=mix(bandAccent(hn), bandAccent(h), own);
  F.light=0.9+0.2*noise(s*13.0);
  F.wash=smoothstep(0.35,0.9,bw);
  F.dark=line(d, 0.1, 1.5*bw, presence);
}

// 3. Foliage: soft masses climbing the whole ramp, with blossoms of the accent colour.
// knobs: how much it swirls, how drawn out it is, how far the masses sharpen into bright ridges, and how freely it blossoms.
void foliage(vec2 s, vec4 knobs, inout Fields F){
  s*=vec2(knobs.y,1.0/knobs.y);
  float w=fbm(s*1.1);
  float mass=fbm(s*1.5+w*knobs.x+vec2(uTime*0.012,0.0)), off=mass-0.5;
  F.tone=mix(mass, 1.02-2.6*sqrt(off*off+0.0004), knobs.z);   // a ridge runs wherever the mass passes its middle height
  F.accent=fbm(s*2.1+7.7)+knobs.w;
}

// 4. Polyps: discs of colour on dark water, each with a pale heart, under moving caustics.
// knobs: how misshapen they are, how far they grow to fill the space between them, how many rings each has, and the size of its heart.
void polyps(vec2 s, float pm, vec4 knobs, inout Fields F){
  vec2 wv=vec2(fbm(s*1.2+uTime*0.03), fbm(s*1.2+5.2));
  vec3 vo=voronoi(s*1.5+wv*knobs.x);
  float id=vo.z;
  float gap=smoothstep(0.0, max(0.05,3.7*pm), vo.y);          // a sliver of water between neighbours
  float disc=mix(smoothstep(0.5,0.3,vo.x)*gap, smoothstep(0.04,max(0.16,3.7*pm),vo.y), knobs.y);
  float outward=mix(vo.x, 0.42*(1.0-smoothstep(0.0,0.75,vo.y)), knobs.y);   // how far out from its heart this is, following its outline
  if(knobs.z>0.0) disc*=mix(1.0, smoothstep(-0.25,0.25,cos(6.2831853*knobs.z*outward/0.45)), smoothstep(0.5,0.1,3.0*pm*knobs.z));
  float heart=smoothstep(knobs.w,knobs.w-0.05,outward)*0.7;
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
// knobs: how far the cloth is bent, how close its pleats are, how high the crossing set is, and how deep the creases are.
void silk(vec2 s, vec2 lamp, float pm, vec4 knobs, inout Fields F){
  // Bend the cloth by sliding it along itself, in one direction after another. Sliding never squashes it.
  vec2 p=s;
  mat2 bend=mat2(1.0);                            // how p changes with s, to carry slopes back
  float turn=0.4, f=1.1;
  for(int i=0;i<4;i++){
    vec2 d=vec2(cos(turn),sin(turn)), along=vec2(-d.y,d.x);
    float a=f*dot(d,p)+uTime*0.02*float(i+1)+2.4*float(i);
    bend+=outerProduct(along*knobs.x*cos(a), d*bend);
    p+=along*knobs.x/f*sin(a);
    turn+=1.9; f*=1.45;
  }
  // Pleats: round backs with narrow valleys between them, and a finer, shallower set crossing at a slant.
  vec2 n1=vec2(0.0,2.6)*knobs.y, n2=vec2(1.9,3.6)*knobs.y;
  float a1=dot(p,n1), a2=dot(p,n2)+0.8*sin(a1);
  float r1=sqrt(pow(cos(a1),2.0)+0.03), r2=sqrt(pow(cos(a2),2.0)+0.06);
  float swell=0.5+0.5*sin(0.9*p.x+0.5*p.y);       // where the fine set is raised, and where the cloth lies smooth
  float h=r1+knobs.z*swell*r2;
  vec2 slope=-sin(a1)*cos(a1)/r1*n1
    -knobs.z*swell*sin(a2)*cos(a2)/r2*(n2+0.8*cos(a1)*n1)
    +knobs.z*r2*0.5*cos(0.9*p.x+0.5*p.y)*vec2(0.9,0.5);
  float a3=3.0*a1+2.2*sin(0.7*p.x), slack=knobs.w*(1.0-0.7*swell);   // creases that run along the pleats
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
// knobs: how narrow its walls are (1 is as wide as the channels), how far it is swirled, how many contour lines climb each wall
// (0 for none), and how drawn out it is.
void labyrinth(vec2 s, float pm, vec4 knobs, inout Fields F){
  s*=vec2(knobs.w,1.0/knobs.w);
  if(knobs.y>0.0){                                // slid along itself, as silk is
    s+=vec2(-0.6,0.8)*1.6*knobs.y*sin(dot(vec2(0.8,0.6),s)/1.6);
    s+=vec2(-0.89,-0.45)*1.6*knobs.y*sin(dot(vec2(-0.45,0.89),s)/1.6+2.0);
  }
  pm*=knobs.w*(1.0+knobs.y);
  float h=pow(maze(s,pm),knobs.x);
  if(knobs.z>0.0) h=mix(0.5-0.5*cos(6.2831853*knobs.z*h), h, smoothstep(0.05,0.14,pm*knobs.z));
  // Mostly the plain height, so that a morph can slide its edges along it, but a little steeper where the style changes
  // colour, so those edges are crisp at any size. They are never steeper than a pixel can show.
  vec3 k=vec3(0.24,0.50,0.91);
  float w=max(0.025,2.2*pm);
  F.tone=0.6*h+0.13*dot(smoothstep(k-w,k+w,vec3(h)),vec3(1.0));
  F.accent=noise(s*0.38+3.7);                     // walls come in two colours, in broad patches
  F.wash=smoothstep(0.09,0.24,pm);
}

// 8. Feathers: overlapping rows of plumes, each with a spine, barbs and an eye. Measured in feathers: one is 1 wide.
// knobs: how fine the barbs are, the size of the eyes, how far each row stands above the last, and how long the rounded tip is:
// above it a feather runs straight to its root. Short tips in close rows are scales.
// How far inside a feather a point is (negative outside). t.y runs up from its tip.
float plumeDepth(vec2 t, float tip){
  if(t.y>tip) return 0.5-abs(t.x);
  vec2 e=vec2(t.x/0.5, (t.y-tip)/tip);
  float k=length(e);
  return (1.0-k)*k/max(length(e/vec2(0.5,tip)),1e-3);
}
void feathers(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  const float SIZE=1.6;                          // feathers to a unit
  float ROW=knobs.z, tip=knobs.w, eyeAt=0.435*tip;   // the last is where the middle of the eye is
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
    depth=plumeDepth(t,tip);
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
  vec2 e=(t-vec2(0.0,eyeAt))/size;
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
  F.bright=line(abs(t.x), 0.016, 1.5*px, presence)*0.5*smoothstep(eyeAt+size,eyeAt+size*1.5,t.y)*own*(1.0-smoothstep(0.02,0.05,px));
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

// Motifs in a tile of the hyperbolic disc, or of the band, which has two straight sides and a curved one.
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
  } else if(isDisc(L) || isBand(L) || isCoil(L)) filigreeDisc(f.q, L, pq, wind, presence, F);
  else {
    float k=L.p1.x>1.5 ? 1.0 : 2.0;
    vec2 g=f.q*k;
    filigreeGrid(g, k<1.5 ? min(kind,1.0) : mod(floor(g.x)+floor(g.y)+mixed,3.0), pq*k, wind, presence, false, F);
  }
  F.bright*=0.78+0.22*smoothstep(0.25,0.65,noise(s*1.4));    // light falls unevenly on the metal, and drifts with it
}

// 10. Chladni: the figures sand makes on a singing plate. It shakes off wherever the plate swings, and comes to rest along the
//     lines that stay still. One unit of s holds about two ridges of sand.
// One note: waves of m and n to a plate, crossed both ways round. x: the plate's height, yz: its slope.
vec3 note(vec2 x, float m, float n, float way){
  vec2 a=m*x, b=n*x, ca=cos(a), sa=sin(a), cb=cos(b), sb=sin(b);
  return vec3(cb.x*ca.y+way*ca.x*cb.y, -n*sb.x*ca.y-way*m*sa.x*cb.y, -m*cb.x*sa.y-way*n*ca.x*sb.y);
}
void chladni(vec2 s, float pm, vec4 knobs, inout Fields F){
  float m=abs(knobs.x), n=knobs.y, m2=knobs.z, n2=knobs.w, way=sign(knobs.x);
  float k2=0.5*(m*m+n*n+m2*m2+n2*n2);             // how fine the waves are, squared. High notes are drawn larger, so all ridges are alike
  vec2 x=s*5.6/sqrt(k2);
  mat2 bend=mat2(1.0);                            // how x changes as the sheet is gently bent, to carry slopes back
  for(int i=0;i<2;i++){
    vec2 d=i==0 ? vec2(0.8,0.6) : vec2(-0.45,0.89), along=vec2(-d.y,d.x);
    float a=0.2*dot(d,x)+2.0*float(i);
    bend+=outerProduct(along*0.1*cos(a), d*bend);
    x+=along*0.5*sin(a);
  }
  // Two notes at once. The second comes and goes from plate to plate, so no two figures are the same. Its strength is level
  // at the middle of each plate, which keeps the figure there symmetrical.
  vec3 A=note(x,m,n,way), B=note(x,m2,n2,way), q=noiseSlope(x/6.2831853);
  q=3.8*vec3(q.x-0.5, q.yz/6.2831853);
  float h=A.x+q.x*B.x;
  vec2 slope=(A.yz+q.x*B.yz+B.x*q.yz)*bend;
  // Height over slope is the distance to the nearest still line, so ridges are evenly wide. Where lines cross, the plate is
  // calm all round, and the sand lies in broader heaps.
  float d=abs(h)/sqrt(dot(slope,slope)/k2+h*h+0.003);   // 0 on the still lines, 1 where the plate swings most
  float swing=smoothstep(0.1,1.7,abs(h)/sqrt(1.0+q.x*q.x));
  float plate=smoothstep(0.3,0.85,d)*(0.45+0.55*swing);

  // Sand has a grain, and a few grains have strayed from the ridges. Seen from too far off for that, it is smooth.
  float fine=1.0-smoothstep(0.003,0.009,pm);
  vec2 at=rot(0.6)*s*38.0;
  vec4 c=cell(floor(at));
  float grain=(0.6*noise(at*1.3)+0.4*noise(at*2.9)-0.5)*fine, stray=smoothstep(0.85,0.3,d);
  float aa=5.6*pm, crest=smoothstep(0.38,0.0,d);
  float sand=smoothstep(0.42+aa,0.32-aa,d+0.1*grain);

  // The plate is one colour where it swings up and the accent where it swings down. Both darken to the same shade beside the
  // sand, and the sand hides the line between them, so tone has no jumps.
  float down=h<0.0 ? 1.0 : 0.0;
  F.tone=mix(mix(0.12,mix(0.72,0.4,down),plate), 0.74+0.3*crest, sand);
  F.accent=down*plate*(1.0-sand);
  F.light=mix(0.8+0.3*plate, 0.82+0.2*crest+0.3*grain, sand);
  F.glow=0.6*fine*step(c.z,0.75*stray*stray)*smoothstep(0.26,0.12,length(fract(at)-0.3-0.4*c.xy))*(1.0-sand);
  F.wash=smoothstep(0.14,0.32,pm);
}

// 11. Quasicrystal: waves crossing at even angles, which make stars, rosettes and rings in perfect order that never repeats.
// knobs: how many waves (4 to 7), how close together their crests are, how much the small set adds, and how far the whole is
// raised, which leaves more or less of the dark ground.
void quasicrystal(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  float waves=knobs.x, close=knobs.y, px=pm*close;       // px: a pixel, measured in radians of a wave
  int n=int(waves+0.5);
  bool odd=mod(waves,2.0)>0.5;
  float turn=(odd ? 2.0 : 1.0)*PI/waves, wrap=odd ? 1.0 : -1.0;   // an odd number goes all the way round, an even one half-way

  // A second, larger set lays out where the rosettes go. Each of its waves is a sum of three from the first set, so the two
  // always keep in step, and a large star has a small one at its heart.
  int apart=n==7 ? 2 : 1;
  vec3 sum=n==4 ? vec3(-1.0,1.0,1.0) : n==5 ? vec3(1.0,-1.0,-1.0) : n==6 ? vec3(1.0,-1.0,0.0) : vec3(0.0,1.0,1.0);   // of itself, and the waves ahead of it and behind

  // Waves can slide past one another in just one way that keeps every star perfect. They do, very slowly, so stars dissolve
  // here and form there.
  vec2 along=vec2(1.0,0.0), next=vec2(cos(turn),sin(turn));         // the way a wave runs, and the turn from one to the next
  float slide=turn*(n==4 ? 3.0 : n==6 ? 5.0 : 2.0);
  float phase[7];
  for(int j=0;j<n;j++){
    phase[j]=close*dot(s,along)+uTime*0.03*cos(slide*float(j)+0.7);
    along=cmul(along,next);
  }

  vec3 large=vec3(0.0), small=vec3(0.0);                 // x: how high each set stands here, yz: its slope
  along=vec2(1.0,0.0);
  for(int j=0;j<n;j++){
    float ahead=j+apart<n ? phase[j+apart] : wrap*phase[j+apart-n], behind=j>=apart ? phase[j-apart] : wrap*phase[j-apart+n];
    float c=dot(sum,vec3(phase[j],ahead,behind));
    large+=vec3(cos(c), -sin(c)*along);
    small+=vec3(cos(phase[j]), -sin(phase[j])*along);
    along=cmul(along,next);
  }
  float b=turn*float(apart);                             // a sum of waves runs a little aside from the wave itself, and is longer
  large.yz=cmul(large.yz, vec2(sum.x+(sum.y+sum.z)*cos(b), (sum.y-sum.z)*sin(b)));
  large/=sqrt(0.5*waves); small/=sqrt(0.5*waves);        // both are now about 1 high, as a rule

  // The small set only shows where the large one stands high. The low ground between rosettes stays quiet.
  float show=1.0/(1.0+exp(-2.0*large.x));
  float fine=knobs.z, h=0.8*(large.x+fine*show*small.x);
  vec2 slope=0.8*(large.yz*(1.0+2.0*fine*show*(1.0-show)*small.x)+fine*show*small.yz);
  float steep=length(slope);

  // Squeezed into 0 to 1, then made steeper at three heights, where the style changes colour, so those edges are crisp at any size.
  float lifted=h+knobs.w, r=sqrt(1.0+lifted*lifted), tone=0.5+0.5*lifted/r, climb=0.5*steep/(r*r*r);
  float w=max(0.012,1.2*px*climb);
  vec3 k=vec3(0.28,0.54,0.82);
  F.tone=0.5*tone+0.5*dot(smoothstep(k-w,k+w,vec3(tone)),vec3(0.25,0.28,0.25));

  // Each colour lies on the one below like cut paper, and casts a soft shadow on it. Where the ground is all but level there is
  // no edge to speak of, and no shadow.
  vec3 drop=max(k-tone,0.0), away=2.0*drop/(climb+sqrt(climb*climb+0.35*drop)+1e-4);   // how far below each edge, and about how far from it
  vec3 lit=smoothstep(0.0,1.1,away)+step(drop,vec3(0.0));
  F.light=1.0-0.42*climb*climb/(climb*climb+0.01)*(1.0-min(lit.x,min(lit.y,lit.z)));

  // In the hearts of the largest rosettes, blossoms of the accent colour. The slope points at a blossom's middle and grows
  // away from it, which is all it takes to shape petals.
  float best=large.x/sqrt(2.0*waves), up=h-1.07-8.0*max(0.70-best,0.0);
  float petals=n==4 ? 8.0 : waves, between=1.0-abs(sin(0.5*petals*atan(slope.y,slope.x+1e-6)));
  F.accent=clamp(0.5+0.5*(up-0.38*steep*steep*pow(between,1.5))/max(0.07,1.2*px*steep), 0.0, 1.0);
  F.light*=1.0+0.25*F.accent*(smoothstep(0.0,1.6,steep)-0.6);

  F.wash=smoothstep(1.7,3.4,px);
}

// 12. Marble: marbled paper, as in old books. Drops of ink lie on water, one inside another, and are drawn through with combs
// and a stylus. Every stroke slides the sheet along itself, which squashes nothing and can be undone exactly: so each point
// is taken back, stroke by stroke, to the drop it came from.
// One stroke, undone: moves p along `along` by `by`, which grows by `rate` for each unit across it. bend is how p changes with
// s, to carry slopes back.
void stroked(inout vec2 p, inout mat2 bend, vec2 along, float by, float rate){
  bend+=outerProduct(along*rate, vec2(along.y,-along.x)*bend);
  p+=along*by;
}
void marble(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  const float COMB=0.7, CURL=2.1;                // from one tooth to the next, and from one curl to the next
  const vec2 ACROSS=vec2(1.0,0.0), UP=vec2(0.0,1.0);
  vec2 p=s;
  mat2 bend=mat2(1.0);
  // The whole sheet sways, so no row is ruled straight.
  stroked(p,bend,UP, 0.30*sin(0.83*p.x+0.7), 0.249*cos(0.83*p.x+0.7));
  stroked(p,bend,ACROSS, 0.22*sin(0.97*p.y+2.1), -0.213*cos(0.97*p.y+2.1));

  // Curls: round patches, each turned most in the middle and not at all at its rim, one way or the other.
  if(knobs.z>0.0){
    vec2 i=floor(p/CURL);
    vec4 c=cell(i);
    vec2 v=p/CURL-i-0.5-0.12*(c.xy-0.5);
    float inside=1.0-dot(v,v)/0.19, turn=c.z<0.5 ? -knobs.z : knobs.z;
    if(inside>0.0){
      mat2 twist=rot(turn*inside*inside);
      vec2 w=twist*v;
      bend=(twist+outerProduct(vec2(w.y,-w.x), -4.0*turn*inside/0.19*v))*bend;
      p+=(w-v)*CURL;
    }
  }
  // Combs. Teeth all drawn one way leave arches with a point at every tooth; teeth drawn up and down by turns leave chevrons.
  float a=PI*p.x/COMB, arch=sqrt(sin(a)*sin(a)+0.02), zig=0.97*sin(0.5*a);
  stroked(p,bend,UP, knobs.x*arch+knobs.y*asin(zig),
    PI/COMB*(knobs.x*sin(a)*cos(a)/arch+knobs.y*0.485*cos(0.5*a)/sqrt(1.0-zig*zig)));

  // The drops, as they first lay. depth is how far inside one a point is, and slope how fast that grows along s. They are
  // round where they have room, flatten where they press on one another, and leave water showing in the gaps.
  vec2 stretch=1.2*vec2(1.0/knobs.w,knobs.w), b=p*stretch, i=floor(b), n=vec2(0.0), pull=vec2(0.0);
  float d1=8.0, id=0.0, others=0.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=i+vec2(float(x),float(y));
    vec4 c=cell(g);
    vec2 r=b-g-0.1-0.8*c.xy;
    float d=length(r), near=exp(-12.0*d);
    r/=max(d,1e-3);
    others+=near; pull+=near*r;
    if(d<d1){ d1=d; n=r; id=c.z; }
  }}
  float own=exp(-12.0*d1);
  pull-=own*n;
  others=max(others-own,0.0)+exp(-12.0*mix(0.62,0.78,fract(id*7.0)));   // the last term is the drop's own shore, some way out
  float depth=-log(others)/12.0-d1;
  vec2 slope=(pull/others-n)*stretch*bend;
  depth-=0.7*(1.0-presence);                     // drops well up out of the water as their scene arrives, and sink as it leaves

  // Each holds three inks: a thin rim, a body and a heart, always in one of four sets. They meet in soft steps a pixel or two
  // wide, none of which begins before the drop does: at its edge there is only water, so tone has no jumps.
  float px=pm*length(slope), w=max(0.010,2.0*px);
  vec3 from=vec3(0.04,0.14,0.36), ink=smoothstep(max(from-w,0.0), from+w, vec3(depth));
  vec3 tones=id<0.25 ? vec3(1.0,0.0,0.66) : id<0.5 ? vec3(0.0,0.66,1.0) : id<0.75 ? vec3(0.66,1.0,0.33) : vec3(1.0,0.66,0.0);
  F.tone=mix(mix(mix(0.33,tones.x,ink.x),tones.y,ink.y),tones.z,ink.z);
  F.accent=id<0.25 ? ink.z : id<0.75 ? 0.0 : ink.y*(1.0-ink.z);
  F.light=0.9+0.2*noise(b*vec2(2.0,7.0));        // ink lies unevenly, in streaks that the combs drew out with it
  F.wash=smoothstep(0.25,0.8,px);
}

// 13. Agate: cut and polished nodules, packed together, each ringed with bands that follow its own outline, round a heart
//     that is either clear stone or a hollow lined with crystals.

// The crystals in a hollow, seen from above: each a small pyramid that leans its own way.
// x: how much light its face catches, about 0. y: its own random number, the same middle value for all along their borders.
vec2 druse(vec2 p, float px){
  vec2 i=floor(p), f=p-i, own=vec2(0.0);
  float d1=8.0, d2=8.0, id=0.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g+91.0);
    vec2 r=g+c.xy-f;
    float d=length(r);
    if(d<d1){ d2=d1; d1=d; id=c.z; own=r; } else if(d<d2) d2=d;
  }}
  vec2 q=rot(id*40.0)*own;
  float a=dot(q,vec2(1.0,0.0)), b=dot(q,vec2(-0.5,0.866)), c=dot(q,vec2(-0.5,-0.866));      // three faces, meeting in ridges
  float top=max(a,max(b,c)), w=0.03+1.5*px;
  vec3 face=smoothstep(-w,w,vec3(a,b,c)-vec3(max(b,c),max(a,c),max(a,b)));
  float rest=smoothstep(0.0,0.06+2.5*px,d2-d1);
  return vec2((dot(face,vec3(0.9,-0.1,-0.8))+0.3*(0.35-d1))*rest, mix(0.5,id,rest));
}

void agate(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  vec2 p=s+knobs.w*vec2(noise(s*1.25), noise(s*1.25+31.7))+0.10*vec2(noise(s*3.3+7.1), noise(s*3.3+53.9));
  // How deep inside its nodule a point is: how much nearer its own middle is than all the others, taken together. Taken
  // together they round off the rings' corners, and leave pockets of plain rock where three nodules meet.
  const float ROUND=9.0;
  vec2 i=floor(p), f=p-i, own=vec2(0.0), pull=vec2(0.0), at=vec2(0.0);
  float near=8.0, all=exp(-ROUND*0.74), mine=0.0, id=0.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g);
    vec2 r=g+0.1+0.8*c.xy-f;
    float l=sqrt(dot(r,r)+0.03), d=l-0.28*c.z;               // (a little rounded, or every heart would have a peak)
    float w=exp(-ROUND*d)*smoothstep(1.1,0.97,max(abs(r.x),abs(r.y)));
    all+=w; pull+=w*r/l;
    if(d<near){ near=d; id=c.z; mine=w; own=r/l; at=i+g; }
  }}
  float others=max(all-mine,1e-6);
  float depth=-log(others)/ROUND-near;                    // (the 0.74 above is as far as any nodule reaches: wider gaps are rock)
  float steep=length(own-(pull-mine*own)/others)*1.25;
  vec4 luck=corners(at+vec2(211.0,57.0));

  // Bands: thin at the rind, broader inwards. Each has a tone of its own, and passes to the next one crisply or softly.
  float D=max(depth,0.0);
  D+=0.07*(noise(p*2.1+5.0)-0.5)*smoothstep(0.0,0.4,D);      // they pinch and swell a little along their way
  float u=knobs.x*(log(1.0+7.0*D)+0.9*D), bw=pm*steep*knobs.x*(7.0/(1.0+7.0*D)+0.9);
  u+=0.3*sin(2.1*u+id*40.0)*smoothstep(0.0,1.0,u);
  float row=floor(id*911.0), b=floor(u), x=u-b;
  vec4 v=corners(vec2(b,row)), v2=corners(vec2(b+300.0,row));
  float soft=max(mix(0.06,0.5,v.w*v.w), 1.3*bw);
  float k=smoothstep(0.5-soft,0.5+soft,x), clear=1.0-smoothstep(0.6,1.5,bw);
  float band=(mix(v.x,v.y,k)-0.44)*clear;
  float tint=mix(smoothstep(0.72,0.8,v2.x),smoothstep(0.72,0.8,v2.y),k)*clear;
  float hair=cos(6.2831853*5.0*u)*(1.0-smoothstep(0.12,0.3,bw*5.0))*smoothstep(0.2,0.7,mix(v2.z,v2.w,k));   // the finest growth lines
  float middle=smoothstep(0.0,0.5,abs(x-0.5))*clear;          // 0 where two bands meet, 1 in the middle of one, where most light comes through

  float H=mix(0.28,0.56,luck.x), heart=smoothstep(0.0,max(0.04,1.5*pm*steep),D-H), far=max(D-H,0.0)/0.35;
  float tone=mix(0.42,mix(0.45,0.65,luck.z),smoothstep(0.0,H,D));
  float light=0.86+0.09*smoothstep(0.0,0.4,D)+0.12*middle+0.05*hair;
  float glow=0.0;
  if(luck.y<knobs.y){
    tone+=band*1.05+0.06*hair;
    if(heart>0.0){                                            // a hollow: clear crystals round its edge, coloured ones further in, then shade
      float fine=knobs.z, small=(1.0-smoothstep(0.25,0.7,pm*fine))*smoothstep(0.0,0.14,far);
      vec2 gem=druse(p*fine, pm*fine)-vec2(0.0,0.5);
      gem*=small;
      float fall=far+0.5*gem.y;
      tone=mix(tone, mix(0.95,0.30,smoothstep(0.05,0.8,fall))+0.06*gem.x, heart);
      tint=mix(tint, smoothstep(0.1,0.3,fall)*smoothstep(1.1,0.6,fall), heart);
      light=mix(light, 0.92-0.2*smoothstep(0.2,1.0,far)+0.36*gem.x, heart);
      glow=heart*0.4*max(gem.x-0.6,0.0);
    }
  } else {                                                    // clear stone: the bands go on into it, but only just show
    float faint=1.0-0.45*heart;
    tone=mix(tone, mix(0.38,0.68,luck.w)+0.2*(noise(p*1.9+17.0)-0.5), heart)+band*1.05*faint+0.06*hair*(1.0-0.6*heart);
    tint*=1.0-heart;
    light+=heart*0.08*smoothstep(0.0,1.0,far);
  }
  float rock=smoothstep(0.0,max(0.02,1.5*pm),depth);
  F.tone=mix(0.15,tone,rock);
  F.accent=tint*rock;
  F.light=mix(0.8,light,rock);
  F.glow=glow;
}

// 14. Spots: markings grown on a skin, like a jaguar's rosettes or a poison frog's blotches.
// How far a point is outside the markings (negative inside). They sit one to a place in staggered rows, each nudged out of
// line by up to half of `loose`, and drawn out into a bar by `along`. They come in two kinds: two of the same kind melt
// together where they come close, two of different kinds always keep `gap` between them, so each has one colour throughout.
// x: that distance, y: how much nearer the second kind is than the first
vec2 markings(vec2 p, float loose, float size, vec2 along, float gap){
  const float ROW=0.8660254;
  float row=floor(p.y/ROW);
  vec2 sum=vec2(1e-6);
  for(int y=-1;y<=1;y++){
    float r=row+float(y), lean=0.5*mod(r,2.0), col=floor(p.x-lean);
    for(int x=-1;x<=1;x++){
      vec2 i=vec2(col+float(x),r);
      vec4 c=cell(i);
      vec2 d=p-vec2(i.x+lean+0.5, (r+0.5)*ROW)-(c.xy-0.5)*loose;
      d-=along*clamp(dot(d,along)/max(dot(along,along),1e-4),-1.0,1.0);
      float e=exp(-13.0*(sqrt(dot(d,d)+0.012)-0.02-size*(0.72+0.5*c.z)));   // (no point at its middle, so a heart opens as a blob, never a pinprick)
      if(fract(c.z*7.31)<0.42) sum.y+=e; else sum.x+=e;
    }
  }
  vec2 d=-log(sum)/13.0;
  float second=d.x-d.y;
  return vec2(log(exp(26.0*min(d.x,d.y))+exp(26.0*(gap-0.5*abs(second))))/26.0, second);
}

void spots(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  // What kind of marking grows drifts over the sheet: spots, bars that run the same way, or rosettes, which are open rings.
  float way=3.0*noise(s*0.17+5.1)+knobs.z*20.0, drift=fbm(s*0.4+8.2);
  float bar=smoothstep(0.5,0.85,noise(s*0.33+1.7)+knobs.z);
  float open=smoothstep(0.3,0.5,noise(s*0.31+21.3)+knobs.y)*(1.0-0.5*bar);
  vec2 p=s+0.16*vec2(noise(s*1.9),noise(s*1.9+9.4));           // outlines are a little uneven, as if grown
  vec2 m=markings(p, 0.5, mix(knobs.x,0.42,open)-0.07*bar, vec2(cos(way),sin(way))*0.3*bar, 0.05);
  // A ring is uneven in width, and broken where that comes to nothing. One too wide to leave a heart is a solid spot.
  float thick=mix(0.5,0.21*smoothstep(0.1,0.75,noise(s*2.4+4.0)),open);
  float ring=m.x+0.5*thick, mark=abs(ring)-0.5*thick;
  float space=max(smoothstep(0.10,0.24,m.x), smoothstep(0.04,0.12,-m.x-thick)*open);   // small dots fill wide gaps and wide hearts
  float dots=markings(p*2.7+3.3, 0.6, 0.47*space-0.2, vec2(0.0), -1.0).x/2.7;

  float w=max(0.018,1.3*pm), wd=max(0.009,1.3*pm);
  float inside=smoothstep(w,-w,mark), ink=max(inside,smoothstep(wd,-wd,dots));
  float heart=smoothstep(w,-w,ring), colour=heart*(1.0-ink), second=smoothstep(-0.04,0.04,m.y);
  float pale=smoothstep(0.38,0.62,drift);                      // skin pales in broad patches, like a belly
  // Tone and accent go on past the ends of the ramp towards the middle of a marking. At rest that does not show, but in a
  // morph it makes markings swell from their middles and shrink back to them, where flat ones would fade in all at once.
  float deep=max(clamp(-mark/0.16,0.0,1.0), clamp(-dots/0.08,0.0,1.0));
  colour*=0.72+0.8*clamp((-m.x-thick)/0.15,0.0,1.0);
  if(knobs.w<1.5){                                             // dark markings on a lit skin, paler round each of them
    float skin=0.48+0.12*smoothstep(0.2,0.45,drift)+0.34*pale+0.10*smoothstep(0.13,0.03,m.x);
    F.tone=mix(mix(skin,0.46,heart), 0.10-0.35*deep, ink);
    F.accent=second*colour;
  } else {                                                     // lit markings on a dark skin
    float skin=0.08+0.24*pale-0.3*(1.0-pale)*smoothstep(0.0,0.3,m.x);
    F.tone=mix(mix(skin,0.14,heart), 0.56+0.10*deep+0.39*pale, ink);
    F.accent=mix(colour, inside*(0.72+0.8*deep), second);
  }
  // Up close, skin has a grain: short fur, or fine scales.
  if(knobs.w<0.5){
    vec2 hair=rot(0.7)*p;
    F.light=0.96+(0.22*noise(vec2(hair.x*70.0,hair.y*9.0+3.0*noise(s*3.0)))-0.11)*(1.0-smoothstep(0.005,0.015,pm));
  } else F.light=0.97+(0.14*smoothstep(0.0,0.35,voronoi(p*15.0).y)-0.09)*(1.0-smoothstep(0.009,0.027,pm));
}

// 15. Girih: the straight straps of Islamic tilework, woven over and under one another into stars.
//     The plane is laid with regular tiles. From the middle of every edge a strap leaves to either side at the same slant, and in
//     each tile they meet to make a star with as many points as the tile has sides.
// knobs: which tiles (0: eights and fours, 1: twelves and threes, 2: twelves, sixes and fours), how steeply the straps leave an
// edge, half their width, and the share of stars in the accent colour.

// One tile. q: the point, from its middle. inner: from there to its edges. turn: the direction of one edge. id: its random number.
void girihTile(vec2 q, float sides, float inner, float turn, float id, float lean, vec4 knobs, float pm, float presence, inout Fields F){
  float W=knobs.z, seg=2.0*PI/sides, a=mod(atan(q.y,q.x)-turn+0.5*seg,seg)-0.5*seg, r=length(q), aa=1.2*pm;
  vec2 m=vec2(r*cos(a)-inner, r*abs(sin(a)));              // from the middle of the nearest edge
  float own=-sin(lean)*m.y-cos(lean)*m.x, crossing=-sin(lean)*m.y+cos(lean)*m.x;      // how far from the two straps that cross there
  // Seen from inside a tile, the strap that leaves an edge to the left always lies on top. That alone makes every strap go over and under by turns.
  float upper=abs(a>0.0 ? own : crossing), lower=abs(a>0.0 ? crossing : own);
  float over1=smoothstep(W+aa,W-aa,upper), under1=smoothstep(W+aa,W-aa,lower);

  float star=smoothstep(-aa,aa,own), waist=inner*cos(lean);
  bool large=sides>7.5;
  float ground=mix(0.10, large ? mix(0.62,0.36,smoothstep(0.0,1.5*waist,r)) : sides>5.5 ? 0.62 : 0.36, star);
  float tint=star*step(id,knobs.w)*(large ? smoothstep(0.25*waist,1.1*waist,r) : 1.0);
  if(large){                                               // a flower of kites in the heart of each large star
    float kite=abs(sin(a))*r*2.4/waist+abs(cos(a)*r/waist-0.48)-0.30, petal=smoothstep(0.02,-0.02-aa/waist,abs(kite)-0.05);
    ground=mix(ground,0.95,petal*star);
    tint*=1.0-petal;
  }

  // Straps are a little rounded, and each casts a shadow on whatever it lies over.
  float top=1.0-pow(min(upper/W,1.0),2.0), bottom=1.0-pow(min(lower/W,1.0),2.0);
  F.tone=mix(mix(ground, 0.70+0.28*bottom, under1), 0.70+0.28*top, over1);
  F.accent=tint*(1.0-max(over1,under1));
  float light=mix(mix(0.72,1.0,smoothstep(0.0,2.4*W,min(upper,lower)-W)), 0.80+0.2*bottom, under1);
  F.light=mix(light*mix(0.5,1.0,smoothstep(0.0,1.6*W,upper-W)), 0.84+0.2*top, over1);
  float rims=over(line(abs(upper-W),0.010,1.3*pm,presence), line(abs(lower-W),0.010,1.3*pm,presence)*(1.0-over1));
  float grooves=line(upper,0.006,1.3*pm,presence)*over1+line(lower,0.006,1.3*pm,presence)*under1*(1.0-over1);
  F.dark=over(0.9*rims, 0.5*grooves);
}

void girih(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  float lean=knobs.y+0.05*sin(uTime*0.05);                 // stars open and close a little, very slowly
  if(knobs.x<0.5){
    vec2 i=floor(s+0.5), q=s-i;
    if(abs(q.x)+abs(q.y)<0.70710678) girihTile(q,8.0,0.5,0.0,cell(i).z,lean,knobs,pm,presence,F);
    else { vec2 c=floor(s)+0.5; girihTile(s-c,4.0,0.20710678,0.25*PI,cell(c+40.5).z,lean,knobs,pm,presence,F); }
    return;
  }
  const vec2 H=vec2(1.0,1.7320508), NAME=vec2(2.0,3.4641016);       // NAME turns the middle of any tile into whole numbers
  vec2 a=floor(s/H+0.5)*H, b=(floor(s/H)+0.5)*H, i=dot(s-a,s-a)<dot(s-b,s-b) ? a : b, q=s-i;
  float way=atan(q.y,q.x), inner=knobs.x<1.5 ? 0.5 : 0.39433757;
  if(length(q)*cos(mod(way+PI/12.0,PI/6.0)-PI/12.0)<inner){ girihTile(q,12.0,inner,0.0,cell(floor(i*NAME+0.5)).z,lean,knobs,pm,presence,F); return; }
  float between=(floor(way/(PI/3.0))+0.5)*PI/3.0, towards=floor(way/(PI/3.0)+0.5)*PI/3.0;   // to the gap between three twelves, and to the next one
  vec2 gap=0.57735027*vec2(cos(between),sin(between)), next=vec2(cos(towards),sin(towards));
  if(knobs.x<1.5) girihTile(q-gap,3.0,0.07735027,between+PI,1.0,lean,knobs,pm,presence,F);
  else if(abs(q.x*next.y-q.y*next.x)<0.10566243) girihTile(q-0.5*next,4.0,0.10566243,towards,1.0,lean,knobs,pm,presence,F);
  else girihTile(q-gap,6.0,0.18301270,between,cell(floor((i+gap)*NAME+0.5)).z,lean,knobs,pm,presence,F);
}

// 16. Knots: ropes laid over and under one another without end. Each square of the sheet holds either two ropes that cross, or two
//     that bend aside and miss each other.
// knobs: how often they bend aside, half the width of a rope, how many times it is twisted in each square, and how far the sheet sways.

// One rope. off: how far from its middle, t: how far along the square. Comes back as x: how much of the pixel it covers, y: tone, z: light
vec3 rope(float off, float t, vec4 knobs, float aa){
  float x=off/knobs.y, body=sqrt(max(1.0-x*x,0.0));
  float strand=mix(0.6, sqrt(0.5+0.5*cos(2.0*PI*(knobs.z*t+0.55*x))), smoothstep(0.35,0.08,aa*knobs.z));
  float tone=0.22+0.50*body*(0.45+0.55*strand)+0.30*body*smoothstep(0.5,0.0,abs(x))*strand;
  return vec3(smoothstep(knobs.y+aa,knobs.y-aa,abs(off)), tone, 0.65+0.4*body);
}

void knots(vec2 s, float pm, vec4 knobs, float presence, inout Fields F){
  vec2 p=rot(0.785398)*s;
  p.y+=knobs.w*sin(0.9*p.x+1.0); p.x+=knobs.w*sin(0.8*p.y+2.0);     // slid along itself, as silk is
  vec2 i=floor(p), f=p-i-0.5;
  float W=knobs.y, aa=1.2*pm, pick=cell(i).z, off;
  vec3 top, under=vec3(0.0,0.0,1.0);
  if(pick<knobs.x){                                        // two bends, round opposite corners
    float hand=fract(pick*97.0)<0.5 ? -1.0 : 1.0;
    f.x*=hand;
    vec2 v=f.x+f.y>0.0 ? 0.5-f : f+0.5;
    off=0.5-length(v);
    top=rope(hand*off, atan(v.y,v.x)/(0.5*PI), knobs, aa);
  } else {                                                 // a crossing. Which rope lies on top goes by turns, like the squares of a chessboard
    vec2 along=vec2(f.y,f.x+0.5), up=vec2(-f.x,f.y+0.5);
    bool even=mod(i.x+i.y,2.0)<0.5;
    vec2 a=even ? along : up, b=even ? up : along;
    off=a.x;
    top=rope(a.x,a.y,knobs,aa);
    under=rope(b.x,b.y,knobs,aa);
    under.z*=mix(0.35,1.0,smoothstep(0.0,0.16,abs(off)-W));       // in the shadow of the other
  }
  float away=abs(off)-W;
  F.tone=mix(mix(0.14+0.16*smoothstep(0.0,0.4,away), under.y, under.x), top.y, top.x);
  F.light=mix(mix(0.6+0.5*smoothstep(0.0,0.25,away), under.z, under.x), top.z, top.x);
  F.accent=0.9*smoothstep(0.50,0.56,noise(s*0.6+3.0))*max(top.x,under.x)*smoothstep(0.85,0.6,F.tone);
  F.dark=0.9*line(abs(away), 0.014, 1.3*pm, presence);
}

// The nearest of a scatter of points. xy: the way from it to here, z: how far the border with the next one is, w: its random number
vec4 nearest(vec2 p){
  vec2 i=floor(p), f=p-i, a=vec2(0.0), b=vec2(0.0);
  float d1=9.0, d2=9.0, id=0.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g);
    vec2 r=f-g-0.08-0.84*c.xy;
    float d=dot(r,r);
    if(d<d1){ d2=d1; b=a; d1=d; a=r; id=c.z; } else if(d<d2){ d2=d; b=r; }
  }}
  return vec4(a, (d2-d1)/(2.0*max(length(a-b),1e-3)), id);
}

// How much of a pixel a line of half-width w covers. Thinner than a pixel, it dims.
float filament(float d, float w, float px){ return smoothstep(w+px,w-px,d)*min(1.0,w/(0.5*px)); }

// 17. Frost: ice crystals on a window. Each has six arms, which branch, and branch again, until they meet the next crystal.
// knobs: the space between branches, how bent the sheet is, how long the branches are, and how much colour the hearts have.
void frost(vec2 s, float pm, vec4 knobs, inout Fields F){
  const float T=0.57735027, S=0.8660254;                   // branches leave at 60 degrees: one over its tangent, and its sine
  vec4 c=nearest(s+knobs.y*(vec2(noise(s*1.3),noise(s*1.3+9.0))-0.5));
  float r=length(c.xy), a=mod(atan(c.y,c.x)+c.w*40.0+PI/6.0,PI/3.0)-PI/6.0;
  float room=smoothstep(0.0,0.10,c.z-0.012), px=1.1*pm;    // everything thins towards the border, so crystals never touch
  vec2 v=r*vec2(cos(a),abs(sin(a)));

  // An arm, and the nearest branch on this side of it: how far along that branch this is, and how far off it
  float ice=filament(v.y, 0.016*room*(1.0-0.5*smoothstep(0.0,0.8,v.x)), px);
  float gap=knobs.x, root=v.x-v.y*T, k=max(floor(root/gap+0.5),1.0), along=v.y/S, off=abs(root-k*gap)*S;
  float luck=corners(vec2(a>0.0 ? k : k+50.0,floor(c.w*900.0))).x;
  float reach=k*gap*(0.45+0.55*luck)*knobs.z, left=reach-along, d=left>0.0 ? off : length(vec2(off,left));
  ice=max(ice, 0.9*filament(d, 0.0095*room*smoothstep(-0.02,0.12,left), px));
  // and the same again for the barbs on a branch
  float fine=0.3*gap, root2=along-off*T, k2=max(floor(root2/fine+0.5),1.0), off2=abs(root2-k2*fine)*S;
  float left2=min(0.5*gap,0.55*max(reach-k2*fine,0.0))-off/S, d2=left2>0.0 ? off2 : length(vec2(off2,left2));
  ice=max(ice, mix(0.35*step(0.0,left2), 0.75*filament(d2,0.005*room,px), smoothstep(0.55,0.2,2.0*px/fine)));   // too fine to see, they are a haze

  float haze=exp(-16.0*min(v.y,1.3*d))*room;
  F.tone=0.06+0.42*haze+0.10*room+0.62*ice;
  F.accent=knobs.w*smoothstep(0.45,0.05,r)*(1.0-ice);
  F.light=0.75+0.35*room;
  F.glow=0.35*pow(max(1.0-2.2*r,0.0),3.0);
}

// Round things lying in a heap, big and small: which of them is on top here? xy: the way from its middle, z: its random number,
// w: its radius, 0 where there is none. clear: how far off the edge of anything lying higher is, which is where its shadow falls.
vec4 heap(vec2 p, out float clear){
  vec2 i=floor(p), f=p-i;
  vec4 best=vec4(0.0,0.0,-1.0,0.0);
  clear=1.0;
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g);
    vec2 r=f-g-0.15-0.7*c.xy;
    float R=0.67+0.465*fract(c.z*13.7), off=length(r)-R;
    if(off<0.0){ if(c.z>best.z) best=vec4(r,c.z,R); }
  }}
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    vec4 c=cell(i+g);
    if(c.z>best.z) clear=min(clear, length(f-g-0.15-0.7*c.xy)-0.67-0.465*fract(c.z*13.7));
  }}
  return best;
}

// 18. Blooms: dahlias in a heap. A flower is ring upon ring of petals, each ring lying on the next larger one.
// knobs: petals to a ring, how much wider each ring is than the last, how pointed petals are, and how far each ring is turned on the last.
void blooms(vec2 s, float pm, vec4 knobs, inout Fields F){
  float clear;
  vec4 b=heap(s,clear);
  F.tone=0.30*noise(s*9.0); F.light=0.75;                  // the dark under the flowers
  if(b.w<=0.0) return;
  float n=floor(knobs.x), wider=log(knobs.y), r=length(b.xy), a=n*(atan(b.y,b.x)/(2.0*PI)+b.z*7.0);
  // Rings are numbered outwards, ending at 0. Start from the smallest that could reach this far and step out until a petal covers it.
  float ring=ceil(log(max(r,1e-4)/b.w)/wider), x=0.0, tip=0.0, above=0.0;
  bool found=false;
  for(int k=-1;k<4;k++){
    float j=ring+float(k);
    if(j>0.5) break;
    x=2.0*abs(fract(a+j*knobs.w)-0.5);                     // 0 along the middle of a petal, 1 between two
    tip=b.w*exp(wider*j)*(1.0-knobs.z*pow(x,1.7));
    if(r<tip && k>=0){ ring=j; found=true; break; }
    above=max(above,tip);
  }
  if(!found) return;
  float size=tip*(1.0-exp(-wider))+1e-4, down=clamp((tip-r)/size,0.0,2.0);      // 0 at the tip of the petal, 1 where the next ring covers it
  float age=clamp(-ring*wider/2.2,0.0,1.0), edge=min(1.2*down, (1.0-x)*PI/n*r/size*1.4), crisp=smoothstep(0.0,max(0.10,1.6*pm/size),edge);
  float tone=mix(0.30,0.86,smoothstep(1.2,0.0,down))-0.12*(1.0-x)*(1.0-x)+0.12*(age-0.4);
  F.tone=mix(0.16,tone,crisp);                             // petals meet at a shared dark value
  F.accent=0.9*(fract(b.z*5.3)<0.4 ? 1.0 : smoothstep(0.55,0.95,age))*crisp*smoothstep(1.25,0.55,F.tone+0.25*down);
  F.light=(0.55+0.45*smoothstep(0.0,0.55,(r-above)/size))*(0.9+0.14*x)*mix(0.45,1.0,smoothstep(0.0,0.22,clear));
  float heart=smoothstep(0.085*b.w+pm,0.085*b.w-pm,r);
  F.tone=mix(F.tone,0.95,heart); F.accent*=1.0-heart;
}

// 19. Caustics: the net of light that sun makes on the floor of a pool.
// knobs: how fine the net is, how thin its threads, how light the floor is, and how strong the accent's patches are.
void caustics(vec2 s, vec4 knobs, inout Fields F){
  vec2 p=s*knobs.x+0.9*vec2(noise(s*0.7),noise(s*0.7+5.0)), i=p;
  float dim=1.0;
  for(int n=1;n<=5;n++){                                   // each ripple bends the light a little further, on its own clock
    float t=uTime*0.045*(1.0-3.5/float(n))+3.7*float(n);
    i=p+vec2(cos(t-i.x)+sin(t+i.y), sin(t-i.y)+cos(t+i.x));
    vec2 q=vec2(sin(i.x+t),cos(i.y+t));
    dim+=0.8*abs(q.x*q.y)/max(length(q),1e-3);
  }
  float lit=clamp(1.17-pow(0.2*dim,1.4),0.0,1.1), net=min(pow(lit,knobs.y),1.0), soft=lit*lit*lit;
  F.tone=knobs.z+0.50*soft+0.85*net;
  F.accent=knobs.w*smoothstep(0.35,0.75,noise(s*0.8+4.0))*smoothstep(0.75,0.35,net);
  F.light=0.8+0.25*soft;
  F.glow=0.25*net*net;
}

// 20. Veins: the ribs of a leaf, or leading in a window. Heavy ones cut it into panes, finer ones cut each pane, and finer ones those.
// knobs: how bent the ribs are, half the width of the heavy ones, 1 for dark ribs and 0 for pale, and the share of panes in the accent.
void veins(vec2 s, float pm, vec4 knobs, inout Fields F){
  vec2 p=s+knobs.x*(vec2(fbm(s*1.2),fbm(s*1.2+7.0))-0.5);
  vec4 a=nearest(p), b=nearest(p*2.7+60.0*a.w), c=nearest(p*7.4+60.0*a.w+80.0*b.w);
  float W=knobs.y, d1=a.z, d2=b.z/2.7, d3=c.z/7.4, px=1.2*pm, w1=W*(1.0+0.8*smoothstep(0.35,0.75,length(a.xy))), w2=0.42*W;
  float ribs=max(filament(d1,w1,px), max(0.95*filament(d2,w2,px), 0.8*filament(d3,0.17*W,px)*smoothstep(0.05,0.02,2.0*pm)));
  float pane=0.34+0.30*(a.w-0.5)+0.22*(b.w-0.5)+0.14*(c.w-0.5)+0.22*smoothstep(0.30,0.0,d1)+0.10*smoothstep(0.0,0.05,d2);
  pane=mix(0.45,pane,smoothstep(0.0,max(0.02,px),min(d1,d2)));            // panes meet at a shared middle value
  F.tone=knobs.z<0.5 ? mix(pane,0.98,ribs) : mix(pane+0.25,0.04,ribs);
  F.accent=0.9*step(fract(a.w*7.7),knobs.w)*(1.0-ribs)*smoothstep(0.0,0.25,d1);
  F.light=mix(0.78+0.25*smoothstep(0.0,0.04,min(d1-w1,d2-w2)), 1.0, ribs);
}

// 21. Whirlpools: arms that wind out of one eye and into the next. They follow a map that turns and resizes but never squashes (the
//     logarithm of a function that is nothing in some places and endless in others, see folds.glsl), so every scale in it keeps its shape, from eye to eye.
// knobs: how many arms, how far they wind, how large the eyes are, and what the arms are made of: 0 a chequer, 1 pearls, 2 ribbons.
//        Arms and winding have to add up to an even number, and ribbons need their arms in fours, or they would not meet.
void whirlpools(vec2 s, float pm, vec4 knobs, inout Fields F){
  vec2 z=s*2.2, slope, f=eyed(z,slope);
  z-=floor(z/PI+0.5)*PI;
  vec2 w=cmul(knobs.xy, vec2(0.5*log(max(dot(f,f),1e-12)), atan(f.y,f.x))/PI);
  w.x-=uTime*0.012;
  float eye=min(length(z), length(abs(z)-0.5*PI)), px=2.2*pm*length(knobs.xy)/PI*(1.0/max(eye,0.02)+0.3);      // a pixel, in scales
  vec2 i=floor(w), q=w-i-0.5;
  float aa=max(0.04,1.3*px), odd=mod(i.x+i.y,2.0), tone, light, tint=0.0;
  if(knobs.w<0.5){                                         // a chequer of pillows
    float edge=0.5-max(abs(q.x),abs(q.y));
    tone=mix(0.48, odd<0.5 ? 0.04 : 0.80+0.2*smoothstep(0.1,0.4,edge), smoothstep(0.0,aa,edge));
    light=0.82+0.25*smoothstep(0.0,0.3,edge);
  } else if(knobs.w<1.5){                                  // pearls, every other one in the accent
    float r=length(q), k=smoothstep(0.46+0.5*aa,0.46-0.5*aa,r), shine=0.40+0.55*smoothstep(0.42,0.1,length(q-0.08));
    tone=mix(0.06,shine,k); tint=k*odd*smoothstep(0.9,0.6,shine);
    light=0.75+0.35*smoothstep(0.46,0.2,r);
  } else {                                                 // ribbons, ribbed like a feather
    float v=abs(q.y), k=smoothstep(0.0,aa,0.5-v), body=sqrt(max(1.0-4.0*v*v,0.0)), kind=mod(i.y,4.0);
    float colour=kind<0.5 ? 0.95 : kind<1.5 ? 0.36 : kind<2.5 ? 0.64 : 0.36;
    tone=mix(0.05, colour*(0.72+0.28*body)+0.10*cos(2.0*PI*(3.0*w.x+2.0*v))*smoothstep(0.3,0.1,px), k);
    tint=kind>2.5 ? k : 0.0;
    light=0.6+0.45*body;
  }
  // an eye where they all meet, dark in the middle
  float iris=smoothstep(knobs.z+3.0*pm,knobs.z-3.0*pm,eye), pupil=smoothstep(0.55*knobs.z+3.0*pm,0.55*knobs.z-3.0*pm,eye);
  F.tone=mix(mix(tone,0.6,iris),0.02,pupil); F.accent=mix(tint,1.0,iris)*(1.0-pupil); F.light=mix(light,1.0,iris);
  F.wash=smoothstep(0.8,2.2,px)*(1.0-iris);
}

// 22. Shells: ammonites in a heap, coiled and ribbed.
// knobs: ribs to a turn, how much wider each turn is than the last, how far ribs lean, and how many shells are striped in the accent.
void shells(vec2 s, float pm, vec4 knobs, inout Fields F){
  float clear;
  vec4 b=heap(s,clear);
  float shadow=mix(0.4,1.0,smoothstep(0.0,0.2,clear)), stone=0.16+0.16*noise(s*6.0);
  F.tone=stone; F.light=0.8*shadow;
  if(b.w<=0.0) return;
  float hand=fract(b.z*17.0)<0.5 ? 1.0 : -1.0, r=length(b.xy), a=fract(hand*atan(b.y,b.x)/(2.0*PI)+b.z*9.0);
  float coil=min(log(max(r,1e-4)/b.w)/log(knobs.y)+a, 0.999), turn=floor(coil), w=coil-turn;       // which turn this is, counted inwards from the mouth, and how far across it
  if(turn>-0.5){ F.light*=mix(0.4,1.0,smoothstep(0.0,0.4,w)); return; }                            // past the last turn: stone, in its shadow
  float px=pm/max(b.w*pow(knobs.y,turn-a)*(knobs.y-1.0),1e-4), tube=sqrt(max(1.0-pow(2.0*w-1.0,2.0),0.0)), ribs=floor(knobs.x+0.5);
  float rib=mix(0.5, 0.5+0.5*cos(2.0*PI*(ribs*a-knobs.z*w*w)), smoothstep(0.35,0.12,0.35*px*ribs));
  float lit=0.5+0.5*dot(normalize(b.xy),vec2(0.6,0.8))*(2.0*w-1.0), seam=smoothstep(0.0,max(0.08,1.5*px),min(w,1.0-w));
  F.tone=mix(0.08, 0.12+0.40*tube+0.30*rib*tube+0.18*lit, seam);
  F.accent=(fract(b.z*5.9)<knobs.w ? 0.85 : 0.0)*seam*(1.0-rib)*smoothstep(0.1,0.5,tube);
  F.light=(0.62+0.30*tube+0.18*rib*tube)*shadow;
  F.glow=0.35*pow(rib*tube,6.0)*smoothstep(0.55,0.75,w)*smoothstep(0.95,0.8,w);
  F.wash=smoothstep(0.4,1.0,px);
}

// 23. Beads: a picture in glass beads, each of one colour throughout.
// knobs: how many beads to a unit, how close together the shapes in the picture are, how turbulent it is, and how many bands it has.
void beads(vec2 s, float pm, vec4 knobs, inout Fields F){
  const vec2 H=vec2(1.0,1.7320508);
  vec2 p=s*knobs.x, a=floor(p/H+0.5)*H, b=(floor(p/H)+0.5)*H, i=dot(p-a,p-a)<dot(p-b,p-b) ? a : b, q=(p-i)/0.49;    // packed as closely as they go
  vec2 at=i/knobs.x*knobs.y;
  float px=pm*knobs.x, kind=mod(floor(knobs.w*fbm(at+knobs.z*fbm(0.9*at))),5.0), shade=cell(floor(i*vec2(2.0,1.1547005)+0.5)).z-0.5;
  float tone=kind<0.5 ? 0.14 : kind<1.5 ? 0.42 : kind<2.5 ? 0.95 : kind<3.5 ? 0.66 : 0.5;
  float r=length(q), near=smoothstep(0.35,0.12,px), k=mix(0.9, smoothstep(1.0+2.0*px,1.0-2.0*px,r), near);      // from too far off, only its colour shows
  F.tone=mix(0.04, tone+0.10*shade, k);
  F.accent=kind>3.5 ? k : 0.0;
  F.light=mix(0.9, 0.45+0.65*sqrt(max(1.0-r*r,0.0))+0.12*smoothstep(1.0,0.4,length(q+vec2(0.25,0.35))), near);
  F.glow=near*(0.75*smoothstep(0.30,0.12,length(q-vec2(0.32,0.38)))+0.12*smoothstep(0.5,0.2,length(q+vec2(0.35,0.42))));   // a lamp, and light that has come through
}

// Whether a build has any use for a texture: see HAS_FAMILY in folds.glsl.
#define HAS_RECIPE(n) (RECIPE_A<0 || RECIPE_A==n || RECIPE_B==n)

// How crowded a pixel counts as because the edge of a tile without an outline runs through it: that takes four looks, or it would be jagged. (Sixteen were twice as slow where tiles are small.)
float bare(Layer L, Fold f, float px){
  float pq=px*f.size;
  return isBare(L) ? 0.23*(1.0-smoothstep(pq,1.6*pq,f.edge)) : 0.0;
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
  if(HAS_RECIPE(0)) if(abs(L.recipe-0.0)<0.5) ribbons(s,rad,L.knobs,F);
  if(HAS_RECIPE(1)) if(abs(L.recipe-1.0)<0.5) crystals(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(2)) if(abs(L.recipe-2.0)<0.5) strata(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(3)) if(abs(L.recipe-3.0)<0.5) foliage(s,L.knobs,F);
  if(HAS_RECIPE(4)) if(abs(L.recipe-4.0)<0.5) polyps(s,pm,L.knobs,F);
  if(HAS_RECIPE(6)) if(abs(L.recipe-6.0)<0.5) silk(s,-(rot(L.mat.z)*(f.q*L.mat.w)),pm,L.knobs,F);
  if(HAS_RECIPE(7)) if(abs(L.recipe-7.0)<0.5) labyrinth(s,pm,L.knobs,F);
  if(HAS_RECIPE(8)) if(abs(L.recipe-8.0)<0.5) feathers(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(9)) if(abs(L.recipe-9.0)<0.5) filigree(L,f,s,pq,presence,F);
  if(HAS_RECIPE(10)) if(abs(L.recipe-10.0)<0.5) chladni(s,pm,L.knobs,F);
  if(HAS_RECIPE(11)) if(abs(L.recipe-11.0)<0.5) quasicrystal(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(12)) if(abs(L.recipe-12.0)<0.5) marble(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(13)) if(abs(L.recipe-13.0)<0.5) agate(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(14)) if(abs(L.recipe-14.0)<0.5) spots(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(15)) if(abs(L.recipe-15.0)<0.5) girih(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(16)) if(abs(L.recipe-16.0)<0.5) knots(s,pm,L.knobs,presence,F);
  if(HAS_RECIPE(17)) if(abs(L.recipe-17.0)<0.5) frost(s,pm,L.knobs,F);
  if(HAS_RECIPE(18)) if(abs(L.recipe-18.0)<0.5) blooms(s,pm,L.knobs,F);
  if(HAS_RECIPE(19)) if(abs(L.recipe-19.0)<0.5) caustics(s,L.knobs,F);
  if(HAS_RECIPE(20)) if(abs(L.recipe-20.0)<0.5) veins(s,pm,L.knobs,F);
  if(HAS_RECIPE(21)) if(abs(L.recipe-21.0)<0.5) whirlpools(s,pm,L.knobs,F);
  if(HAS_RECIPE(22)) if(abs(L.recipe-22.0)<0.5) shells(s,pm,L.knobs,F);
  if(HAS_RECIPE(23)) if(abs(L.recipe-23.0)<0.5) beads(s,pm,L.knobs,F);

  float fine=smoothstep(0.3,0.85,pm);             // 1 where the texture's detail is finer than a pixel
  if(isLimit(L)){                                 // there its tiles go on as plain ones, each in the colour of its kind, down to the size of a pixel
    F.tone=mix(F.tone, f.odd>1.5 ? 0.45 : 0.7, fine); F.accent*=1.0-fine; F.light=mix(F.light,0.95,fine); F.glow*=1.0-fine; F.wash=0.0;
    fine=smoothstep(0.5,1.4,pq/L.p1.w);
  }
  if(isParquet(L)){
    // p1.z: 1 to swap light and dark in half the tiles (and the limit has a third kind, in the accent colour). Under lead they meet at a shared middle value. p1.w: the size of a tile
    if(f.odd>1.5) F.accent=0.75*smoothstep(0.2,0.6,F.tone);
    else if(f.odd*L.p1.z>0.5){ F.tone=1.02-F.tone; F.accent=0.0; }
    float own=isBare(L) ? 1.0 : smoothstep(0.0,max(0.02*L.p1.w,2.0*pq),f.edge);
    F.tone=mix(0.5,F.tone,own); F.accent*=own;
    if(isRose(L)){ F.light=mix(1.0,F.light,own); F.glow*=own; F.bright*=own; }     // its panes do not agree, so here nothing of them may reach the lead
    if(!isBare(L)) F.dark=over(F.dark, 0.9*line(f.edge, 0.016*L.p1.w, 1.6*pq, presence));
  }

  F.wash=max(F.wash, fine);
  F.bright*=1.0-F.wash;                           // the material's own lines wash out with it
  F.dark*=1.0-F.wash;

  // mirror lines, drawn over the material
  float vein=smoothstep(0.0, max(2.0*L.lines.z,2.0*pq), f.edge);
  if((L.recipe>5.5 && L.recipe<7.5) || L.recipe>9.5) vein=1.0;   // silk, labyrinths and the textures after filigree run on across a mirror, so no line is drawn there
  float lined=1.0;
  if(isBare(L)){ vein=1.0; lined=0.0; }           // nor where tiles do without an outline
  if(dwindles(L)){ F.blend=1.0; lined*=1.0-F.wash; }  // where tiles are too small to see, so are their lines
  F.light*=mix(0.91, f.tint, vein);
  F.bright=over(F.bright, line(f.edge-0.5*pq, L.lines.z, 1.5*pq, presence)*L.lines.x*lined);
  F.dark=over(F.dark, line(f.edge, 2.0*L.lines.z, 2.0*pq, presence)*L.lines.y*lined);
  if(f.rimDist<999.0) F.rim=line(f.rimDist, RIM, 1.5*pq, presence)*0.9*L.lines.w*lined*min(1.0,2.0*presence);   // (it is wide, so where little of its scene is left it dims too, or it would leave slivers)
  return F;
}
