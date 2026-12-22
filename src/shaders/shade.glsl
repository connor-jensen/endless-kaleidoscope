// ================= COLOUR =================
// The one place numbers become colour. Everything on screen passes through shade() exactly once.

// The five colours at a point w of the way from the scene on screen (0) to the scene arriving (1).
// The palettes in between were worked out on the hue wheel, so a pixel part-way there is a vivid in-between hue.
void paletteAt(float w, out vec3 P[5]){
  float x=clamp(w,0.0,1.0)*3.0;
  float a=clamp(x,0.0,1.0), b=clamp(x-1.0,0.0,1.0), c=clamp(x-2.0,0.0,1.0);
  for(int i=0;i<5;i++) P[i]=mix(mix(mix(uPal[i],uPal[5+i],a),uPal[10+i],b),uPal[15+i],c);
}

Style mixStyle(Style a, Style b, float w){
  return Style(mix(a.stops,b.stops,w), mix(a.soft,b.soft,w), mix(a.accent,b.accent,w), mix(a.pivot,b.pivot,w), mix(a.spread,b.spread,w),
               mix(a.average,b.average,w), mix(a.averageAccent,b.averageAccent,w));
}

// A pixel that is w of the way from scene a to scene b. This is the morph: the two scenes' numbers are mixed
// here, before any colour exists, and shade() then draws a single picture from the mixture.
Fields mixFields(Fields a, Style sa, Fields b, Style sb, float w){
  float u=1.0-w;
  // Two unrelated textures averaged are flatter than either of them, and a flat tone would sit in the middle of
  // the ramp as mud. Restore the contrast the average lost, so the hybrid is as crisp as its parents.
  // (The void has no contrast to lose: against it the gain is 1.)
  float flatter=length(vec2(u*sa.spread,w*sb.spread));
  float gain=flatter>1e-4 ? (u*sa.spread+w*sb.spread)/flatter : 1.0;
  Fields F;
  F.tone=mix(sa.pivot,sb.pivot,w)+(u*(a.tone-sa.pivot)+w*(b.tone-sb.pivot))*gain;
  F.accent=0.5+(mix(a.accent,b.accent,w)-0.5)*gain;
  F.light=mix(a.light,b.light,w);
  F.glow=mix(a.glow,b.glow,w);
  F.wash=mix(a.wash,b.wash,w);
  F.blend=mix(a.blend,b.blend,w);
  F.bright=over(a.bright,b.bright);   // lines were already thinned by each scene's presence
  F.dark=over(a.dark,b.dark);
  F.rim=over(a.rim,b.rim);
  return F;
}

vec3 shade(Fields F, Style st, vec3 P[5]){
  // the ramp: dark base > deep > mid > bright, crossing at the style's stops
  vec3 k=smoothstep(st.stops-st.soft, st.stops+st.soft, vec3(F.tone));
  float accent=smoothstep(st.accent.x, st.accent.y, F.accent)*st.accent.z;
  vec3 mid=mix(P[2], P[4], accent*st.accent.w);            // a gated accent only tints what the tone has lit
  vec3 col=mix(mix(mix(P[0],P[1],k.x), mid, k.y), P[3], k.z);
  col=mix(col, P[4], accent*(1.0-st.accent.w));            // an ungated one paints over everything
  col*=F.light;
  col+=P[3]*F.glow;
  vec4 a=st.average;
  vec3 average=sqrt(a.x*P[0]*P[0]+a.y*P[1]*P[1]+a.z*P[2]*P[2]+a.w*P[3]*P[3]+st.averageAccent*P[4]*P[4]);   // in squares, as light adds up
  col=mix(col, mix(0.5*(P[1]+P[2]),average,F.blend), F.wash);
  col=mix(col, P[3], F.bright);
  col=mix(col, P[0]*0.8, F.dark);
  return mix(col, P[3], F.rim);
}

// The light trapped by the fractal's folds, in the palette's colours.
vec3 emission(vec4 traps, vec3 P[5]){
  vec3 glow=P[2]*traps.x+P[1]*traps.y+P[4]*traps.z+mix(P[2],P[3],0.5)*traps.w;
  return pow(min(glow,vec3(1.5)),vec3(1.7));
}

// What a transformation has to say about a point: see picture() in main.glsl, which goes on from there.
struct Shown {
  Fields F;
  Style style;
  float w;                                         // how far this point is from scene A's colours to scene B's
  vec4 light;                                      // what the fractal traps here, where it shows
  float crowding;                                  // how large the pixel is against a tile
};
