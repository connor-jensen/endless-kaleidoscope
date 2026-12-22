vertex float4 cover(uint i [[vertex_id]]){ return float4(i==1 ? 3.0 : -1.0, i==2 ? 3.0 : -1.0, 0.0, 1.0); }

static Picture::Layer layerAt(constant float4 *u){ return Picture::Layer{ u[0].x, u[0].y, u[1], u[2], u[3], u[4], u[5], u[6], u[7] }; }
static Picture::Style styleAt(constant float4 *u){ return Picture::Style{ u[0].xyz, u[1].xyz, u[2], u[3].x, u[3].y, u[4], u[3].z }; }

// u is what director.js packed, in the same order.
fragment float4 kaleidoscope(float4 at [[position]], constant float4 *u [[buffer(0)]], texture2d<float> maze [[texture(0)]],
                             texture2d<float> dice [[texture(1)]]){
  Picture P;
  P.gl_FragCoord=float4(at.x, u[0].y-at.y, at.z, at.w);      // GLSL counts rows from the bottom
  P.uRes=u[0].xy; P.uTime=u[0].z; P.uArrival=u[0].w;
  P.uMorph=u[1].x; P.uBand=u[1].y; P.uCalm=0.0;
  P.uLayer[0]=layerAt(u+2);
  P.uLayer[1]=layerAt(u+10);
  P.uStyle[0]=styleAt(u+18);
  P.uStyle[1]=styleAt(u+23);
  P.uPal=(constant float3 *)(u+28);
  for(int i=0;i<8;i++) P.uMove[i]=u[48+i];
  P.uMaze=maze;
  P.uDice=dice;
  P.run();
  return P.outColor;
}

// Fills in the table of random numbers, once.
fragment float4 rollDice(float4 at [[position]]){ Picture P; return P.dice(int2(at.xy)); }
