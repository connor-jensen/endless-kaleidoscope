// ================= THE PICTURE =================

// How far a pixel has morphed, given its place in the order the morph spreads. The morph is a wave: pixels early
// in the order are finished while late ones have not begun, and those within uBand of the front are in between.
float wave(float order){
  order=clamp(order,0.0,1.0);
  return smoothstep(order-uBand, order+uBand, mix(-uBand, 1.0+uBand, uMorph));
}

void main(){
  vec2 p=(gl_FragCoord.xy-0.5*uRes)/min(uRes.x,uRes.y)*2.0;
  float rad=length(p);

  Layer A=uLayer[0];
  Fields F;
  Style style=uStyle[0];
  vec4 light=vec4(0.0);                            // what the fractal's folds trap, where A is the fractal
  float w=0.0;                                     // how far this pixel is from scene A to scene B

  if(uArrival<=0.0){
    // resting: one scene
    Fold f=fold(A,camFwd(A,p));
    F=fields(A,uStyle[0],f,rad,1.0);
    light=f.traps;
  } else {
    // changing: B's mirrors fold the screen first, and A is whatever lies behind them
    Layer B=uLayer[1];
    Fold fb=fold(B,camFwd(B,p));

    // The order is how far the point is from B's mirrors, so the wave enters along the mirror lines of every
    // reflection alike, and the last of A is a window in the middle of each cell.
    w=wave(0.86*fb.order+0.14*noise(fb.q*3.0+1.7));

    Fields FA=emptyFields(), FB=emptyFields();
    if(w>0.001) FB=fields(B,uStyle[1],fb,rad,w);
    if(w<0.999){
      Fold fa=fold(A,camFwd(A,camInv(B,fb.back)));
      FA=fields(A,uStyle[0],fa,rad,1.0-w);
      // detail lost in the tiniest reflections settles: a texture to its average, the fractal's lights to the dark around them
      if(!isVoid(A)) FA.wash=max(FA.wash,fb.calm);
      light=fa.traps*(1.0-w)*(1.0-fb.calm);                      // covered by the wave, like any material
    }
    F=mixFields(FA,uStyle[0],FB,uStyle[1],w);
    style=mixStyle(uStyle[0],uStyle[1],w);
  }

  vec3 P[5];
  paletteAt(w,P);
  vec3 col=shade(F,style,P);
  if(isFractal(A)){ paletteAt(0.0,P); col+=emission(light,P); }   // light keeps its own scene's colours

  col*=1.0-0.28*smoothstep(0.9,2.3,rad);
  col=mix(col, col*0.4, uCalm);
  col+=(hash21(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)*0.012;
  outColor=vec4(clamp(col,0.0,1.0),1.0);
}
