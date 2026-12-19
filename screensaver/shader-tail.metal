vertex float4 cover(uint i [[vertex_id]]){ return float4(i==1 ? 3.0 : -1.0, i==2 ? 3.0 : -1.0, 0.0, 1.0); }

static Picture::Layer layerAt(constant float4 *u, int family, int recipe){
  return Picture::Layer{ family<0 ? u[0].x : float(family), recipe<0 ? u[0].y : float(recipe), u[1], u[2], u[3], u[4], u[5], u[6], u[7] };
}
static Picture::Style styleAt(constant float4 *u){ return Picture::Style{ u[0].xyz, u[1].xyz, u[2], u[3].x, u[3].y, u[4], u[3].z }; }

// u is what director.js packed, in the same order.
fragment float4 kaleidoscope(float4 at [[position]], constant float4 *u [[buffer(0)]], texture2d<float> maze [[texture(0)]]){
  Picture P;
  P.gl_FragCoord=float4(at.x, u[0].y-at.y, at.z, at.w);      // GLSL counts rows from the bottom
  P.uRes=u[0].xy; P.uTime=u[0].z; P.uArrival=RESTING ? 0.0 : u[0].w;
  P.uMorph=u[1].x; P.uBand=u[1].y; P.uCalm=0.0;
  P.uLayer[0]=layerAt(u+2, FAMILY_A, RECIPE_A);
  P.uLayer[1]=layerAt(u+10, FAMILY_B, RECIPE_B);
  P.uStyle[0]=styleAt(u+18);
  P.uStyle[1]=styleAt(u+23);
  P.uPal=(constant float3 *)(u+28);
  P.uMaze=maze;
  P.run();
  return P.outColor;
}
