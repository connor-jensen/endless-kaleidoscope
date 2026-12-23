// ================= THE PICTURE =================
// The shader is built many times over, each time for one kind of moment, so that the compiler can drop every layout and
// texture that moment has no use for. STAGE, FAMILY_A, RECIPE_A, FAMILY_B and RECIPE_B say which: they are buildFor() in
// frame.js, and whoever builds the shader defines them. -1 leaves a choice open, to be read from the inputs instead.

// How far a pixel has morphed, given its place in the order the morph spreads. The morph is a wave: pixels early
// in the order are finished while late ones have not begun, and those within uBand of the front are in between.
float wave(float order){
  order=clamp(order,0.0,1.0);
  return smoothstep(order-uBand, order+uBand, mix(-uBand, 1.0+uBand, uMorph));
}

// The most samples across a pixel, where tiles are too small for one to show them: first on an ordinary
// screen, then on one with pixels so small that fewer look the same.
const float FINEST=6.0, FINEST_SHARP=4.0;
const float CROWDED=0.12;                        // how crowded a pixel may be before it needs more of them

// The colour at a point on screen, for a pixel of size px. `crowding` is how large that pixel is against a tile of the
// layout: past 1, the tiles no longer fit. It is 0 where no tiles shrink away. `settled` is 1 where no detail is left at all.
// The `first` look at a pixel stops short, with no colour, where the pixel turns out to need more than one.
vec3 picture(vec2 p, float px, bool first, out float crowding, out float settled){
  float rad=length(p);

  Layer A=uLayer[0], B=uLayer[1];
  if(FAMILY_A>=0) A.family=float(FAMILY_A);
  if(RECIPE_A>=0) A.recipe=float(RECIPE_A);
  if(FAMILY_B>=0) B.family=float(FAMILY_B);
  if(RECIPE_B>=0) B.recipe=float(RECIPE_B);
  bool resting=STAGE<0 ? uArrival<=0.0 : STAGE==0, morphing=STAGE<0 ? uMorph>0.0 : STAGE==2;
  Fields F;
  Style style=uStyle[0];
  vec4 light=vec4(0.0);                            // what the fractal's folds trap, where A is the fractal
  float w=0.0;                                     // how far this pixel is from scene A to scene B
  crowding=0.0;
  settled=0.0;

  if(resting){
    // resting: one scene
    Fold f=fold(A,camFwd(A,p));
    px*=A.cam.w;
    if(dwindles(A)) crowding=px*f.size/roomOf(A);
    crowding=max(crowding,bare(A,f,px));
    if(first && crowding>CROWDED) return vec3(0.0);
    F=fields(A,uStyle[0],f,px,rad,1.0);
    light=f.traps;
  } else if(STAGE>=10){
    // a transformation. It returns false where the first look has seen that this pixel is crowded, and stops short
    Shown s=Shown(emptyFields(),style,0.0,vec4(0.0),0.0);
    bool whole=true;
    if(STAGE<20) whole=straight(p,px,rad,first,A,B,s);
    else if(STAGE<30) whole=round_(p,px,rad,first,A,B,s);
    else if(STAGE<40) whole=eyes(p,px,rad,first,A,B,s);
    else whole=circles(p,px,rad,first,A,B,s);
    crowding=s.crowding;
    if(first && (!whole || crowding>CROWDED)) return vec3(0.0);
    F=s.F; style=s.style; w=s.w; light=s.light;
  } else {
    // changing: B's mirrors fold the screen first, and A is whatever lies behind them
    Fold fb=fold(B,camFwd(B,p));
    float pa=px*fb.backSize*A.cam.w, pb=px*B.cam.w;
    float crowdedByB=dwindles(B) ? pb*fb.size/roomOf(B) : 0.0;
    crowding=crowdedByB;
    if(first && crowding>FINEST*CROWDED) return vec3(0.0);       // so crowded that the rest could not change how many looks it takes

    // The order is how far the point is from B's mirrors, so the wave enters along the mirror lines of every
    // reflection alike, and the last of A is a window in the middle of each cell.
    if(morphing) w=wave(0.86*fb.order+0.14*noise((isRose(B) ? fb.back : fb.q)*3.0+1.7));      // (from one pane of a rose window to the next, q jumps)

    if(w>0.001) crowding=max(crowding,bare(B,fb,pb));
    Fold fa=plainFold();
    if(w<0.999){
      fa=fold(A,camFwd(A,camInv(B,fb.back)));
      if(dwindles(A)) crowding=max(crowding, pa*fa.size/roomOf(A));
      crowding=max(crowding,bare(A,fa,pa));
    }
    if(first && crowding>CROWDED) return vec3(0.0);

    Fields FA=emptyFields(), FB=emptyFields();
    if(w>0.001) FB=fields(B,uStyle[1],fb,pb,rad,w);
    if(w<0.999){
      FA=fields(A,uStyle[0],fa,pa,rad,1.0-w);
      // Whatever dwindling tiles reflect shrinks away with them, and settles in the same way: a texture to its average.
      FA.blend=max(FA.blend, smoothstep(0.1,0.5,crowdedByB));
      light=fa.traps*(1.0-w);                      // covered by the wave, like any material
    }
    F=FA;
    if(w>0.001){
      F=mixFields(FA,uStyle[0],FB,uStyle[1],w);
      style=mixStyle(uStyle[0],uStyle[1],w);
    }
  }

  bool lights=isFractal(A) || STAGE>=10 && isFractal(B);
  settled=lights ? 0.0 : F.wash;             // the fractal's lights never settle

  vec3 P[5];
  paletteAt(w,P);
  vec3 col=shade(F,style,P);
  if(isFractal(A)) paletteAt(0.0,P);
  if(lights) col+=emission(light,P);   // light keeps its own scene's colours
  return clamp(col,0.0,1.0);
}

void main(){
  float px=2.0/min(uRes.x,uRes.y), soft=1.08*px;
  vec2 p=(gl_FragCoord.xy-0.5*uRes)*px;
  float crowding, settled;
  vec3 col=picture(p,soft,true,crowding,settled);

  // At the disc's edge, the spiral's centre and deep inside the bubbles, tiles shrink to nothing. Looking at several points in
  // each pixel follows them further down; only what is left beyond that, a thin line or a dot, settles to the texture's
  // average colour.
  float finest=clamp(round(7000.0/min(uRes.x,uRes.y)),FINEST_SHARP,FINEST);
#ifdef PHONE
  finest=3.0;                                      // a phone's picture is small in pixels, but so are the pixels
#endif
  float sharpest=finest;
  // The bubbles', the gasket's, the coast's, the quilt's and the lagoons' are crowded in so many places that more would be too slow.
  if(FAMILY_A==6 || FAMILY_B==6 || FAMILY_A==7 || FAMILY_B==7 || FAMILY_A==11 || FAMILY_B==11 || FAMILY_A==22 || FAMILY_B==22 ) finest=3.0;
  if(FAMILY_A==24 || FAMILY_B==24) finest=2.0;
  if(STAGE>=20 && STAGE<30) finest=min(sharpest,mostLooks);       // there each pixel goes by the scene it shows
  int n=int(clamp(ceil(crowding/CROWDED),1.0,finest));
  if(n>1){
    // The change from one look to many comes on gently, or it would show as a ring where the pattern turns brighter.
    float many=smoothstep(CROWDED, 5.0*CROWDED, crowding), size=soft*pow(0.25/float(n), many), eye=1.0+many;
    vec3 sum=vec3(0.0);
    placeHeld=true;
    for(int i=0;i<int(FINEST*FINEST);i++){
      if(i>=n*n) break;
      vec2 at=(vec2(float(i%n),float(i/n))+0.5)/float(n)-0.5;
      // In the end, a quarter of the size each of them covers: it keeps detail longer, and averaging so many smooths what that lets
      // through. And light adds up in squares (nearly), which is how an eye blurs fine detail.
      vec3 one=pow(picture(p+at*px, size, false, crowding, settled), vec3(eye));
      if(settled>0.999){ sum=one*float(n*n); break; }          // and so are all the others in this pixel
      sum+=one;
    }
    col=pow(sum/float(n*n), vec3(1.0/eye));
  }

  col*=1.0-0.28*smoothstep(0.9,2.3,length(p));
  col=mix(col, col*0.4, uCalm);
  col+=(hash21(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)*0.012;
  outColor=vec4(clamp(col,0.0,1.0),1.0);
}
