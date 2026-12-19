// ================= THE PICTURE =================

// How far a pixel has morphed, given its place in the order the morph spreads. The morph is a wave: pixels early
// in the order are finished while late ones have not begun, and those within uBand of the front are in between.
float wave(float order){
  order=clamp(order,0.0,1.0);
  return smoothstep(order-uBand, order+uBand, mix(-uBand, 1.0+uBand, uMorph));
}

// The most samples across a pixel, where the disc's tiles are too small for one to show them: first on an ordinary
// screen, then on one with pixels so small that fewer look the same.
const float FINEST=6.0, FINEST_SHARP=4.0;
const float CROWDED=0.12;                        // how crowded a pixel may be before it needs more of them

// The colour at a point on screen, for a pixel of size px. `crowding` is how large that pixel is against a tile of the
// disc: past 1, the tiles no longer fit. It is 0 where there is no disc. `settled` is 1 where no detail is left at all.
vec3 picture(vec2 p, float px, out float crowding, out float settled){
  float rad=length(p);

  Layer A=uLayer[0];
  Fields F;
  Style style=uStyle[0];
  vec4 light=vec4(0.0);                            // what the fractal's folds trap, where A is the fractal
  float w=0.0;                                     // how far this pixel is from scene A to scene B
  crowding=0.0;

  if(uArrival<=0.0){
    // resting: one scene
    Fold f=fold(A,camFwd(A,p));
    px*=A.cam.w;
    F=fields(A,uStyle[0],f,px,rad,1.0);
    light=f.traps;
    if(isDisc(A)) crowding=px*f.size/A.p1.w;
  } else {
    // changing: B's mirrors fold the screen first, and A is whatever lies behind them
    Layer B=uLayer[1];
    Fold fb=fold(B,camFwd(B,p));
    float pa=px*fb.backSize*A.cam.w, pb=px*B.cam.w;
    float crowdedByB=isDisc(B) ? pb*fb.size/B.p1.w : 0.0;
    crowding=crowdedByB;

    // The order is how far the point is from B's mirrors, so the wave enters along the mirror lines of every
    // reflection alike, and the last of A is a window in the middle of each cell.
    w=wave(0.86*fb.order+0.14*noise(fb.q*3.0+1.7));

    Fields FA=emptyFields(), FB=emptyFields();
    if(w>0.001) FB=fields(B,uStyle[1],fb,pb,rad,w);
    if(w<0.999){
      Fold fa=fold(A,camFwd(A,camInv(B,fb.back)));
      FA=fields(A,uStyle[0],fa,pa,rad,1.0-w);
      if(isDisc(B)) FA.blend=max(FA.blend, smoothstep(0.1,0.5,crowdedByB));   // whatever the disc reflects shrinks away with it
      if(isDisc(A)) crowding=max(crowding, pa*fa.size/A.p1.w);
      // detail lost in the tiniest reflections settles: a texture to its average, the fractal's lights to the dark around them
      if(!isVoid(A)) FA.wash=max(FA.wash,fb.calm);
      light=fa.traps*(1.0-w)*(1.0-fb.calm);                      // covered by the wave, like any material
    }
    F=mixFields(FA,uStyle[0],FB,uStyle[1],w);
    style=mixStyle(uStyle[0],uStyle[1],w);
  }

  settled=isFractal(A) ? 0.0 : F.wash;             // the fractal's lights never settle

  vec3 P[5];
  paletteAt(w,P);
  vec3 col=shade(F,style,P);
  if(isFractal(A)){ paletteAt(0.0,P); col+=emission(light,P); }   // light keeps its own scene's colours
  return clamp(col,0.0,1.0);
}

void main(){
  float px=2.0/min(uRes.x,uRes.y), soft=1.08*px;
  vec2 p=(gl_FragCoord.xy-0.5*uRes)*px;
  float crowding, settled;
  vec3 col=picture(p,soft,crowding,settled);

  // Towards the disc's edge its tiles shrink to nothing. Looking at several points in each pixel follows them further
  // down; only what is left beyond that, a thin line, settles to the texture's average colour.
  float finest=clamp(round(7000.0/min(uRes.x,uRes.y)),FINEST_SHARP,FINEST);
  int n=int(clamp(ceil(crowding/CROWDED),1.0,finest));
  if(n>1){
    vec3 sum=vec3(0.0);
    for(int i=0;i<int(FINEST*FINEST);i++){
      if(i>=n*n) break;
      vec2 at=(vec2(float(i%n),float(i/n))+0.5)/float(n)-0.5;
      // A quarter of the size each of them covers: it keeps detail longer, and averaging so many smooths what that lets through.
      vec3 one=picture(p+at*px, 0.25*soft/float(n), crowding, settled);
      one*=one;                                    // light adds up in squares (nearly), which is how an eye blurs fine detail
      if(settled>0.999){ sum=one*float(n*n); break; }          // and so are all the others in this pixel
      sum+=one;
    }
    col=sqrt(sum/float(n*n));
  }

  col*=1.0-0.28*smoothstep(0.9,2.3,length(p));
  col=mix(col, col*0.4, uCalm);
  col+=(hash21(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)*0.012;
  outColor=vec4(clamp(col,0.0,1.0),1.0);
}
