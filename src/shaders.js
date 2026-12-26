// All GLSL. Lights are baked; what moves here is the wave that switches them on,
// the spear's own glow, the wet ground and the camera.

const HASH = `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;

// 0 = dark, 1 = lamps burning; a little hot right behind the front
const WAVE = `
uniform vec4 uWave;  // SqWires front (x), burst radius from the sign, hall front (y), hall?
uniform float uFront; // street front (x): runs on ahead while SqWires waits its turn
float lit(vec3 w){
  if(uWave.w>.5){float d=uWave.z-w.y;return smoothstep(-1.4,1.4,d)*(1.+.55*exp(-max(d,0.)*.45));}
  float own=smoothstep(-6.8,-4.4,w.y)*smoothstep(-27.4,-26.2,w.x)*smoothstep(20.,18.6,w.x);
  float d=mix(uFront,uWave.x,own)-w.x;
  float a=smoothstep(-1.1,1.3,d)*(1.+.4*exp(-max(d,0.)*.35));
  float r=uWave.y-distance(w.xz,vec2(0.,8.3));
  return max(a,smoothstep(0.,2.2,r)*(1.+2.2*exp(-max(r,0.)*.42)));
}
`;

// AgX look. Photos run it backwards first, so they come out the way they were taken.
const TONE = `
const mat3 AX=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
const mat3 AY=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
const vec3 LUM=vec3(.2126,.7152,.0722);
vec3 curve(vec3 v){vec3 x2=v*v,x4=x2*x2;return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;}
vec3 tone(vec3 c,float sat){
  vec3 v=pow(max(curve(clamp((log2(max(AX*c,1e-10))+12.47393)/16.5,0.,1.)),0.),vec3(1.24));
  float l=dot(v,LUM);return AY*(l+sat*(v-l));
}
vec3 untone(vec3 d,float sat){
  vec3 v=AX*d;float l=dot(v,LUM);v=pow(clamp(l+(v-l)/sat,0.,.97),vec3(1./1.24));
  vec3 x=.1356+v*(3.0961+v*(-11.6392+v*(24.6661+v*(-24.7909+v*9.5317))));
  for(int i=0;i<2;i++){vec3 x2=x*x,x4=x2*x2;x-=(curve(x)-v)/max(93.*x4*x-200.7*x4+127.84*x2*x-20.604*x2+.8596*x+.1191,.25);}
  return max(AY*exp2(16.5*clamp(x,0.,1.)-12.47393),0.);
}
`;

const FOG = `
uniform vec4 uFog;   // colour, density
vec3 fog(vec3 c,vec3 w,vec3 eye){float d=distance(w,eye);return mix(uFog.rgb,c,exp(-d*uFog.w));}
`;

export const world = {
  vs: `
layout(location=0) in vec4 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aU;layout(location=3) in vec2 aL;
layout(location=4) in vec4 aC;layout(location=5) in vec4 aA;layout(location=6) in vec4 aB;
uniform mat4 uVP,uM;uniform vec3 uO;uniform float uS,uUv;
out vec3 vW,vN,vA,vB;out vec2 vU,vL;out vec4 vC;
void main(){vec4 w=uM*vec4(uO+aP.xyz*uS,1.);vW=w.xyz;vN=mat3(uM)*aN.xyz;vU=aU/uUv;vL=vec2(aL.x,1.-aL.y);
vC=vec4(aC.rgb*aC.rgb*1.5,aP.w/65535.);vA=aA.rgb;vB=aB.rgb;gl_Position=uVP*w;}`,
  fs: (wet) => `
in vec3 vW,vN,vA,vB;in vec2 vU,vL;in vec4 vC;out vec4 o;
uniform sampler2D tC,tN,tA,tB;
uniform vec3 uEye,uMoon,uLamp,uSa,uSb,uSc,uNc;uniform vec4 uNp;
uniform vec2 uRange;uniform float uTex,uBump,uRelief,uClip,uGloss,uTime;
${wet ? 'uniform sampler2D tR,tW;uniform vec2 uRes,uPud;uniform float uWet,uLod,uStreet;' + HASH : ''}
${WAVE}${FOG}
void main(){
  if(vW.z<uClip)discard;
  vec2 uv=vec2(vU.x,-vU.y);
  vec3 alb=vC.rgb;if(uTex>.5)alb*=texture(tC,uv).rgb;
${wet ? `
  float paint=0.;
  if(uStreet>.5){ // worn centre line; it rushes past underneath
    float wy=fwidth(vW.y)*.6,wx=fwidth(vW.x)*.12,fx=fract(vW.x/5.);
    paint=smoothstep(.07+wy,.07-wy,abs(vW.y+8.4))*min(1.,.09/max(wy,.001))*smoothstep(0.,.01+wx,fx)*smoothstep(.54+wx,.53,fx);
    paint*=smoothstep(.26,.50,vn(vW.xy*vec2(6.,11.))*.6+vn(vW.xy*37.)*.4)*smoothstep(-21.,-24.,vW.x);
    alb=mix(alb*2.2,vec3(.50,.40,.20),paint);
  }` : ''}
  vec3 N=normalize(vN),V=normalize(uEye-vW),Np=N;
  if(uBump>0.){
    vec2 t=(texture(tN,uv).xy*2.-1.)*uBump;
    vec3 p1=dFdx(vW),p2=dFdy(vW);vec2 d1=dFdx(vU),d2=dFdy(vU);
    vec3 q1=cross(p2,N),q2=cross(N,p1),T=q1*d1.x+q2*d2.x,B=q1*d1.y+q2*d2.y;
    float m=max(dot(T,T),dot(B,B));
    if(m>0.)Np=normalize((T*t.x+B*t.y)*inversesqrt(m)+N);
  }
  vec3 a=texture(tA,vL).rgb,b=texture(tB,vL).rgb;
  a=(a*a+vA*vA)*uRange.x;b=(b*b+vB*vB)*uRange.y;
  float k=lit(vW);
  float rel=max(.25,1.+uRelief*(Np.z-N.z));
  vec3 E=a*uMoon+b*k*uLamp*rel;
  // the spear lights whatever it passes: nearest point on the shaft
  vec3 ab=uSb-uSa;vec3 L=uSa+ab*clamp(dot(vW-uSa,ab)/dot(ab,ab),0.,1.)-vW;
  float d2=dot(L,L);L*=inversesqrt(d2+1e-4);
  float at=1./(d2+.25);
  vec3 S=uSc*at;
  E+=S*max(dot(Np,L),0.);
  vec3 Ln=uNp.xyz-vW;float n2=dot(Ln,Ln);E+=uNc*uNp.w*(max(dot(Np,normalize(Ln)),0.)*.8+.2)/(n2+1.6);
  float gl=max(vC.a,uGloss);
  vec3 H=normalize(L+V);
  float sp=pow(max(dot(Np,H),0.),mix(14.,140.,gl))*mix(.10,1.6,gl);
  vec3 c=alb*E+S*sp;
  // baked light has no direction, so gloss borrows a soft highlight from above
  if(gl>.05){float f=pow(1.-max(dot(Np,V),0.),4.);c+=(b*k*uLamp*.55+a*uMoon*.5)*gl*(f*.55+.05);}
${wet ? `
  float pud=texture(tW,vW.xy*.043).b*.65+texture(tW,vW.yx*.117+.3).b*.35;
  pud=smoothstep(uPud.x,uPud.y,pud);
  vec2 s=gl_FragCoord.xy/uRes;
  float nv=max(dot(N,V),0.);
  float F=mix(.045,1.,pow(1.-nv,4.2));
  vec2 off=vec2(Np.x-N.x,(Np.y-N.y)*1.4)*mix(.075,.018,pud);
  float dist=distance(vW,uEye);
  off*=clamp(6./dist,.12,1.);
  float sm=mix(.055,.006,pud)*clamp(7./dist,.2,1.);
  float lod=mix(uLod,uLod*.35,pud),jit=(h21(gl_FragCoord.xy)-.5)*.5;
  vec3 r=vec3(0.);
  for(int i=0;i<5;i++){float t=(float(i)-2.)/2.+jit;r+=textureLod(tR,s+off+vec2(0.,t*sm),lod).rgb*(1.-.35*abs(t));}
  r/=3.95;
  float wt=uWet*mix(.50,1.,pud)*(1.-.6*paint);
  c=c*(1.-.45*wt)*(1.-F*wt*.6)+r*wt*(F*.95+.085);
` : ''}
  o=vec4(fog(c,vW,uEye),1.);
}`,
};

// ── sky: stars, moon, thin cloud, and the Arch ──
export const sky = {
  vs: `out vec2 vP;void main(){vP=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(vP,.99999,1.);}`,
  fs: `
in vec2 vP;out vec4 o;
uniform vec3 uR,uU,uF,uMoonDir,uArchDir;uniform vec2 uTan;uniform float uTime,uGlow,uArch,uOff;
${HASH}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){
  vec2 sp=vec2(vP.x,vP.y-uOff)*uTan;
  vec3 d=normalize(uF+uR*sp.x+uU*sp.y);
  float z=max(d.z,0.);
  vec3 c=mix(vec3(.0105,.0150,.030),vec3(.0016,.0030,.0085),pow(z,.45));
  c+=vec3(.060,.034,.016)*uGlow*exp(-max(d.z,0.)*7.);
  // stars on a cube-ish lattice
  vec3 a=abs(d);vec2 q=a.z>a.x&&a.z>a.y?d.xy/a.z:a.x>a.y?d.yz/a.x:d.xz/a.y;
  float face=a.z>a.x&&a.z>a.y?1.:a.x>a.y?2.:3.;
  for(int i=0;i<2;i++){
    vec2 g=q*(i==0?46.:95.)+face*17.;vec2 id=floor(g);vec2 r=h22(id+float(i)*9.);
    float s=length(fract(g)-.2-.6*r);
    float m=pow(h21(id+3.7),i==0?9.:13.);
    float px=min(fwidth(g.x)*.9,.16)+.02;
    c+=mix(vec3(.75,.85,1.),vec3(1.,.86,.7),r.x)*m*smoothstep(px+.045,0.,s)*(.75+.25*sin(uTime*(1.+3.*r.y)+r.x*40.))*(i==0?1.7:.9)*smoothstep(-.02,.22,d.z);
  }
  // cloud, lit from below by the city and above by the moon
  vec2 p=d.xy/(z+.16);
  float cl=smoothstep(.46,.86,fbm(p*1.25+vec2(uTime*.006,2.)))*smoothstep(.02,.22,d.z);
  float mo=dot(d,uMoonDir);
  c=mix(c,vec3(.017,.021,.034)+vec3(.12,.14,.18)*pow(max(mo,0.),14.)+vec3(.030,.017,.008)*uGlow*(1.-z),cl*.62);
  // moon
  float mf=dot(uMoonDir,uF);
  vec2 mu=mf>.05?(sp-vec2(dot(uMoonDir,uR),dot(uMoonDir,uU))/mf)*mf/.036:vec2(99.);
  float r=length(mu)*.036;
  float disc=smoothstep(1.02,.96,r/.036);
  float mare=.72+.4*fbm(mu*1.6+3.)-.35*smoothstep(.45,.7,fbm(mu*1.1+9.));
  c=mix(c,vec3(1.,.95,.84)*mare*1.5*(.55+.45*smoothstep(1.,.2,r/.036)),disc*(1.-cl*.5));
  c+=vec3(.55,.62,.8)*(.020/(1.+pow(r*22.,2.))+.006*exp(-r*5.));
  // the Arch: the real weighted catenary, in feet
  if(uArch>0.&&dot(d,uArchDir)>0.){
    vec3 ax=normalize(cross(uArchDir,vec3(0,0,1)));
    float w=dot(d,vec3(uArchDir.xy,0.));
    vec2 f=vec2(dot(d,ax),d.z)/w/uArch*625.;
    float k=clamp(.0100333*f.x,-4.,4.),sl=.69*sinh(k),e=(f.y-693.8597+68.7672*cosh(k))/sqrt(1.+sl*sl);
    float wd=mix(27.,9.,clamp(f.y/625.,0.,1.));
    float px=fwidth(f.y)+.5;
    float m=smoothstep(wd+px,wd-px,abs(e))*step(-5.,f.y)*step(abs(f.x),312.);
    float side=e/wd*dot(vec2(sl,1.)/sqrt(1.+sl*sl),vec2(-.90,.44));      // steel turning away from the light
    vec3 st=mix(vec3(.085,.10,.14),vec3(.27,.30,.37),smoothstep(-.45,.70,side));
    st+=vec3(.55,.33,.15)*uGlow*exp(-max(f.y,0.)/190.)*.8;
    c=mix(c,st*.75,m);
  }
  o=vec4(c,1.);
}`,
};

// ── bulbs and their halo ──
export const glow = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in float aR;layout(location=2) in vec3 aC;layout(location=3) in float aF;
uniform mat4 uVP;uniform vec2 uRes;uniform float uPx,uTime,uGain,uClip,uFar;
${WAVE}
out vec2 vP;out vec3 vC;out float vK;out vec2 vF;
const float Q=11.;
void main(){
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  vec4 q=uVP*vec4(aP,1.);
  float f=1.+(aF>1.?.16*sin(uTime*11.+aF*50.)+.13*sin(uTime*17.3+aF*91.):.05*sin(uTime*2.1+aF*60.));
  float k=lit(aP)*f*uGain;
  float r=aR*uPx/max(q.w,.05),m=max(r,.62);
  vK=k*pow(r/m,1.2);vC=aC;vP=c*Q;vF=vec2(aF>1.?smoothstep(.62,1.6,r):0.,.35*sin(uTime*3.1+aF*70.)+.2*sin(uTime*7.7+aF*31.));
  q.z=(1.000381-.16003/max(q.w-.10,.09))*q.w;       // 10 cm nearer, so a bulb never sinks into its own fitting
  q.xy+=c*m*Q/uRes*2.*q.w;
  if(aP.z<uClip||aP.y<uFar||k<.004)q=vec4(2,2,2,1);
  gl_Position=q;
}`,
  fs: `
in vec2 vP;in vec3 vC;in float vK;in vec2 vF;out vec4 o;
void main(){float r=length(vP);float w=max(0.,1.-r/11.);w*=w;
vec2 f=vP-vec2(0.,.7);f.x=(f.x-vF.y*max(f.y,0.)*.35)*(1.45+.62*clamp(f.y,-.4,2.));f.y*=f.y>0.?.44:.95;   // candle flames are drops, not balls
float c=smoothstep(1.25,.70,mix(r,length(f),vF.x));
o=vec4((mix(vC,vec3(1.,.88,.68),.65*c)*c*7.+vC*(.55/(1.+r*r*.55)+.020)*w)*vK,1.);}`,
};

// ── lit windows, curtains, frosted door glass, night outside the hall ──
export const pane = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in vec2 aU;layout(location=2) in vec4 aK;
uniform mat4 uVP,uM;out vec3 vW;out vec2 vU;out vec4 vK;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vU=aU;vK=aK;gl_Position=uVP*w;}`,
  fs: `
in vec3 vW;in vec2 vU;in vec4 vK;out vec4 o;  // kind, seed, lit, aspect
uniform vec3 uEye;uniform float uTime,uClip,uInside;
${HASH}${WAVE}${FOG}
void main(){
  if(vW.z<uClip)discard;
  vec2 u=vU;float k=vK.x,s=vK.y;vec3 c;
  vec3 V=normalize(vW-uEye);
  if(k<.5){ // curtain
    float x=abs(u.x-.5)*2.;
    float drape=smoothstep(.40,.52,x+.10*u.y*u.y);
    float fold=.62+.38*sin(u.x*92.+sin(u.y*3.+s*9.)*1.2);
    float g=exp(-dot(u-vec2(.5,.52),u-vec2(.5,.52))*5.);
    vec3 room=vec3(1.,.60,.27)*(.30+1.15*g)*(.94+.06*sin(u.x*170.));
    room*=1.-.35*smoothstep(.30,.0,u.y);
    c=mix(room,vec3(.62,.20,.13)*(.18+.75*g)*fold,drape);
    c+=vec3(1.,.72,.40)*1.6*smoothstep(.085,.05,length((u-vec2(.5,.60))*vec2(1.,1.25)))*(1.-drape);
  }else if(k<1.5){ // old wavy glass, candle-lit room behind
    float n=vn(u*vec2(7.,3.)*vK.w+s*30.)*.6+vn(u*vec2(21.,8.)*vK.w+s*11.)*.4;
    float g=exp(-pow((u.y-.32)*1.7,2.));
    c=vec3(1.,.56,.23)*(.16+.62*g)*(.72+.56*n);
    c+=vec3(1.,.70,.36)*.8*smoothstep(.62,.9,vn(u*vec2(9.,13.)*vK.w+vec2(s*7.,uTime*.12)))*g;
    c*=1.-uInside*.8;
  }else if(k<2.5){ // townhouses
    float t=lit(vW+vec3(h11(s*91.)*5.,0.,0.))*vK.z;
    float x=abs(u.x-.5)*2.;
    vec3 on=vec3(1.,.62,.30)*(.20+.55*exp(-dot(u-.5,u-.5)*4.))*mix(1.,.35+.2*sin(u.x*70.),smoothstep(.5,.7,x));
    vec3 off=vec3(.010,.014,.024)*(1.+2.*u.y);
    c=mix(off,on,min(t,1.4));
  }else{ // night seen from inside
    c=mix(vec3(.013,.020,.040),vec3(.0035,.0070,.019),u.y);
    c+=vec3(.05,.026,.010)*exp(-u.y*5.);
    vec2 g=vec2(u.x*vK.w,u.y)*13.+V.xy*3.+s*13.;vec2 id=floor(g);vec2 r=h22(id);
    c+=mix(vec3(.8,.88,1.),vec3(1.,.86,.68),r.x)*.16*pow(h21(id+4.),7.)*smoothstep(.16,.02,length(fract(g)-.25-.5*r))*smoothstep(.15,.5,u.y);
  }
  o=vec4(fog(c,vW,uEye),1.);
}`,
};

// ── a photo with depth, set back behind the glass ──
export const photo = {
  vs: `
uniform mat4 uVP;uniform vec3 uC;uniform vec2 uH;out vec3 vW;out vec2 vU;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);vU=c;vW=uC+vec3((c.x*2.-1.)*uH.x,0.,(c.y*2.-1.)*uH.y);gl_Position=uVP*vec4(vW,1.);}`,
  fs: `
in vec3 vW;in vec2 vU;out vec4 o;
uniform sampler2D tP,tD;uniform vec3 uEye,uFrom;uniform vec2 uH,uWay;uniform float uOn,uAmp,uClip,uShade,uExp,uSat,uTime;   // the light starts at uFrom (x, z) and sweeps uWay, or spreads in a circle (uFrom.z)
${HASH}${FOG}${TONE}
void main(){
  if(vW.z<uClip)discard;
  vec3 v=vW-uEye;vec2 sl=v.xz/max(v.y,.2)/(uH*2.);
  vec2 uv=vU;float A=uAmp;
  // walk the view ray through the depth map
  float h=.5*A,st=A/9.,ph=h,pd=0.;
  for(int i=0;i<10;i++){
    vec2 q=vU-sl*h;float d=(texture(tD,vec2(q.x,1.-q.y)).r-.5)*A;
    if(h<=d){float a=d-h,b=ph-pd;float t=a/(a+b+1e-5);uv=vU-sl*mix(h,ph,t);break;}
    ph=h;pd=d;h-=st;uv=q;
  }
  vec3 c=untone(texture(tP,vec2(uv.x,1.-uv.y)).rgb*.945,uSat)/uExp;
  vec2 e=smoothstep(vec2(0.),vec2(.07,.05),vU)*smoothstep(vec2(0.),vec2(.07,.05),1.-vU);
  c*=mix(1.,e.x*e.y,uShade);
  if(uOn<1.){ // the spear's light runs across it: bright edge, hot just behind, then the picture as it is
    vec2 p=vW.xz;float k=uOn*1.45-dot(p-uFrom.xy,uWay)-distance(p,uFrom.xy)*uFrom.z-.10*vn(p*5.+uTime*.7)-.06*vn(p*17.-uTime),go=smoothstep(0.,.05,uOn)*(1.-smoothstep(.72,1.,uOn));
    vec2 g=p*64.;vec2 n=floor(g);float gold=(exp(-k*k*420.)*.6+exp(-k*k*70.)*9.*pow(h21(n+floor(uTime*18.)),20.)*smoothstep(.26,.04,length(fract(g)-.26-.48*h22(n+3.1))))*go;
    c=c*mix(vec3(.010,.015,.027),vec3(1.+1.3*exp(-max(k,0.)*8.)*go),smoothstep(0.,.15,k))+vec3(1.,.55,.18)*gold;
  }
  o=vec4(fog(c,vW,uEye),1.);
}`,
};

// ── framed prints along the hall ──
export const print = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in vec2 aU;uniform mat4 uVP;out vec3 vW;out vec2 vU;
void main(){vW=aP;vU=aU;gl_Position=uVP*vec4(aP,1.);}`,
  fs: `
in vec3 vW;in vec2 vU;out vec4 o;uniform sampler2D tP;uniform vec3 uEye;uniform float uClip,uExp,uSat;
${WAVE}${FOG}${TONE}
void main(){if(vW.z<uClip)discard;o=vec4(fog(untone(texture(tP,vU).rgb*.92,uSat)/uExp*(.015+.62*lit(vW)),vW,uEye),1.);}`,
};

// ── the spear ──
export const spear = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in vec4 aN;uniform mat4 uVP,uM;uniform float uK;
out vec3 vW,vN,vL;out float vP;
void main(){vL=aP;vec4 w=uM*vec4((aP-vec3(.5,0.,0.))*uK,1.);vW=w.xyz;vN=mat3(uM)*aN.xyz;vP=aN.w*127.;gl_Position=uVP*w;}`,
  fs: `
in vec3 vW,vN,vL;in float vP;out vec4 o;
uniform vec3 uEye;uniform float uGlow,uTime,uAmb,uClip,uRise,uBand;
vec3 env(vec3 r){
  vec3 c=mix(vec3(.035,.026,.022),vec3(.020,.030,.062),smoothstep(-.4,.7,r.z));
  c+=vec3(1.,.62,.30)*(1.5*pow(max(dot(r,normalize(vec3(-.4,-.6,.70))),0.),18.)+.9*pow(max(dot(r,normalize(vec3(.75,-.35,.45))),0.),30.)+.5*pow(max(dot(r,normalize(vec3(.1,.9,.4))),0.),10.));
  c+=vec3(.9,.6,.32)*.40*smoothstep(.16,.0,abs(r.z-.10));
  float b=abs(fract(vW.x*.18+vW.y*.12+r.x*.5)-.5);
  c+=vec3(1.,.66,.34)*smoothstep(.09,.0,b)*.55*smoothstep(-.2,.4,r.z);
  return c;
}
void main(){
  if(vW.z<uClip)discard;
  vec3 N=normalize(vN),V=normalize(uEye-vW);if(dot(N,V)<0.)N=-N;
  vec3 r=reflect(-V,N);float f=pow(1.-max(dot(N,V),0.),5.);
  vec3 g=vec3(1.,.66,.25);float rough=vP<.5?.0:vP<1.5?.25:vP<2.5?.05:1.;
  vec3 e=mix(env(r),env(N)*.8,rough);
  vec3 c=e*mix(g,vec3(1.),f)*(vP>2.5?.35:1.25)*uAmb;
  if(vP>2.5)c*=vec3(.55,.34,.24)*(1.+.3*sin(vL.x*2600.));
  float tip=smoothstep(.45,.0,vL.x);
  float rim=pow(1.-max(dot(N,V),0.),1.6);
  float flow=pow(.5+.5*sin(vL.x*26.+uTime*13.),6.)*smoothstep(.95,.3,vL.x);
  c+=vec3(1.,.47,.13)*uGlow*(.06+1.1*f+tip*(vP<.5?1.:.4)*(.14+1.5*rim)+.55*flow*(.25+rim));
  float b=vL.x-uRise;c+=vec3(1.,.66,.28)*uBand*(exp(-b*b*900.)*2.6+.7*exp(-max(b,0.)*9.)*step(0.,b));
  o=vec4(c,1.);
}`,
};

// ── light ribbons: the spear's wake, and the names it writes ──
export const ribbon = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in vec3 aT;layout(location=2) in vec3 aS;  // side, distance along, cap
uniform mat4 uVP,uM;uniform vec3 uEye;uniform float uW,uTaper;
out vec3 vS;out vec3 vW;
void main(){vec4 w=uM*vec4(aP,1.);vec3 T=mat3(uM)*aT;vec3 s=cross(T,uEye-w.xyz);s/=max(length(s),1e-5);
w.xyz+=s*aS.x*uW*mix(1.,aS.y,uTaper)+T*aS.z*uW;vS=aS;vW=w.xyz;gl_Position=uVP*w;}`,
  names: `
in vec3 vS;in vec3 vW;out vec4 o;uniform float uHead,uTime,uGain,uClip;uniform vec3 uCol;
void main(){
  if(vS.y>uHead||vW.z<uClip)discard;
  float s=min(length(vS.xz),1.),d=uHead-vS.y;
  float hot=exp(-d*2.2);
  float core=smoothstep(.30,.14,s);
  float hum=.93+.07*sin(uTime*2.3+vS.y*3.)*sin(uTime*1.1+vS.y*.7);
  vec3 c=mix(vec3(1.,.50,.15),vec3(1.,.80,.50),smoothstep(.24,.04,s)*.85+hot*.5)*core*(1.9+9.*hot)+uCol*(exp(-s*3.4)*.95*(1.+3.*hot)+exp(-s*s*6.)*.16)*(1.-s);
  o=vec4(c*hum*uGain,1.);
}`,
  // light racing round a window: a hot head, a long tail, and a glow that stays a moment
  trace: `
in vec3 vS;in vec3 vW;out vec4 o;uniform float uHead,uTime,uGain,uStay,uClip;uniform vec3 uCol;${HASH}
void main(){
  float d=uHead-vS.y;if(d<0.||vW.z<uClip)discard;
  float s=min(length(vS.xz),1.)/mix(.25,1.,smoothstep(0.,.5,d));if(s>1.)discard;
  float near=exp(-d*1.7)*uGain,bead=pow(vn(vec2(vS.y*7.,uTime*5.)),3.)*uStay;
  o=vec4((mix(uCol,vec3(1.,.78,.42),.7)*smoothstep(.30,.02,s)*(8.*near+.22*uStay+2.6*bead)+uCol*exp(-s*s*7.)*(1.7*near+.10*uStay+.5*bead))*(1.-s*s),1.);
}`,
  wake: `
in vec3 vS;in vec3 vW;out vec4 o;uniform float uTime,uGain,uClip,uCore,uSeed;uniform vec3 uCol;${HASH}
void main(){
  if(vW.z<uClip)discard;
  float s=abs(vS.x),a=vS.y,edge=1.-s*s;
  float flow=vn(vec2(vS.x*2.5+uSeed*9.,a*8.-uTime*6.)),bead=pow(vn(vec2(uSeed*31.,a*15.-uTime*9.)),4.);
  vec3 haze=uCol*exp(-s*s*5.)*a*(.35+.9*flow);
  vec3 wisp=mix(uCol,vec3(1.,.80,.46),.75)*smoothstep(.30,.02,s)*a*a*(1.1+11.*bead)+uCol*exp(-s*s*7.)*a*a*(.35+1.8*bead);
  o=vec4(mix(haze,wisp,uCore)*uGain*edge,1.);
}`,
};

// ── sparks and drifting dust ──
export const spark = {
  vs: `
layout(location=0) in vec4 aP;layout(location=1) in vec3 aV;layout(location=2) in vec4 aC;
uniform mat4 uVP;uniform vec3 uEye;uniform vec2 uRes;
out vec2 vP;out vec4 vC;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
vec4 a=uVP*vec4(aP.xyz,1.),b=uVP*vec4(aP.xyz-aV,1.);
vec2 asp=vec2(uRes.x/uRes.y,1.);vec2 d=(a.xy/a.w-b.xy/b.w)*asp;float l=length(d);d=l>1e-4?d/l:vec2(1,0);
float r=clamp(aP.w/a.w,1.1/uRes.y,.008);
vec4 q=c.x>0.?a:b;if(a.w<.1||b.w<.1){gl_Position=vec4(2,2,2,1);return;}
q.xy+=(d*c.x+vec2(-d.y,d.x)*c.y)*r/asp*q.w;
vP=vec2(c.x*(1.+l/(2.*r)),c.y);vC=vec4(aC.rgb*smoothstep(.4,2.,a.w),l/(2.*r));      // motes right at the lens stay small and faint
gl_Position=q;}`,
  fs: `
in vec2 vP;in vec4 vC;out vec4 o;
void main(){float x=max(abs(vP.x)-vC.a,0.);float d=length(vec2(x,vP.y));float a=max(0.,1.-d);o=vec4(vC.rgb*a*a,1.);}`,
};

// ── a glint: a hot point with a soft halo and four fine rays ──
export const flare = {
  vs: `uniform mat4 uVP;uniform vec3 uP,uR,uU;uniform vec2 uTurn;out vec2 vP,vQ;
void main(){vP=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vQ=vec2(vP.x*uTurn.x-vP.y*uTurn.y,vP.x*uTurn.y+vP.y*uTurn.x);gl_Position=uVP*vec4(uP+uR*vP.x+uU*vP.y,1.);}`,
  fs: `
in vec2 vP,vQ;out vec4 o;uniform float uGain,uRay,uRing;   // uRing: a shockwave this far out, instead of a point
void main(){float r=length(vP);if(r>1.)discard;float c;
if(uRing>0.){float d=r-uRing;c=(exp(-d*d*11000.)+.14*exp(-d*d*240.)*step(d,0.))*(1.-r);}
else{vec2 q=abs(vQ);c=(.010/(r*r+.0040)+.34*exp(-r*r*12.)+uRay*(exp(-q.y*60.-q.x*5.5)+exp(-q.x*60.-q.y*5.5)))*(1.-r)*(1.-r);}
o=vec4(mix(vec3(1.,.44,.11),vec3(1.,.74,.40),min(c*.5,1.))*c*uGain,1.);}`,
};

// ── wine glasses, drawn as rims of light ──
export const glass = {
  vs: `
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec3 aI;uniform mat4 uVP;out vec3 vW,vN;
void main(){vW=aP+aI;vN=aN;gl_Position=uVP*vec4(vW,1.);}`,
  fs: `
in vec3 vW,vN;out vec4 o;uniform vec3 uEye;uniform float uClip;${WAVE}
void main(){if(vW.z<uClip)discard;vec3 N=normalize(vN),V=normalize(uEye-vW);float f=pow(1.-abs(dot(N,V)),2.6);
vec3 r=reflect(-V,N);float s=pow(max(dot(r,normalize(vec3(.2*sign(vW.x),-.2,1.))),0.),40.)+.6*pow(max(dot(r,normalize(vec3(-.5,.6,.5))),0.),60.);
float k=lit(vW);o=vec4((vec3(1.,.70,.42)*(f*.16+s*1.6)*k+vec3(.3,.4,.6)*f*.02),1.);}`,
};

// ── post ──
const FULL = `out vec2 vU;void main(){vU=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(vU*2.-1.,0.,1.);}`;
export const down = {
  vs: FULL,
  fs: `in vec2 vU;out vec4 o;uniform sampler2D tS;uniform vec2 uT;uniform float uFirst;
vec3 s(vec2 d){vec3 c=texture(tS,vU+d*uT).rgb;return min(c,vec3(40.));}
float w(vec3 c){return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))*.35):1.;}
void main(){
  vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(0));
  float wa=w(a),wb=w(b),wc=w(c),wd=w(d),we=w(e)*2.;
  o=vec4((a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we),1.);}`,
};
export const up = {
  vs: FULL,
  fs: `in vec2 vU;out vec4 o;uniform sampler2D tS;uniform vec2 uT;uniform float uA;
void main(){vec3 c=texture(tS,vU).rgb*4.;
c+=(texture(tS,vU+vec2(uT.x,0)).rgb+texture(tS,vU-vec2(uT.x,0)).rgb+texture(tS,vU+vec2(0,uT.y)).rgb+texture(tS,vU-vec2(0,uT.y)).rgb)*2.;
c+=texture(tS,vU+uT).rgb+texture(tS,vU-uT).rgb+texture(tS,vU+vec2(uT.x,-uT.y)).rgb+texture(tS,vU+vec2(-uT.x,uT.y)).rgb;
o=vec4(c/16.*uA,1.);}`,
};
export const final = {
  vs: FULL,
  fs: `in vec2 vU;out vec4 o;
uniform sampler2D tS,tB,tF;uniform vec2 uRes,uVan,uPan;uniform float uExp,uBloom,uBlur,uSpeed,uTime,uVig,uFade,uSat;
${HASH}${TONE}
void main(){
  vec2 d=vU-uVan;vec3 c;
  if(uSpeed>.002||abs(uPan.x)>.002){
    c=vec3(0.);float j=h21(gl_FragCoord.xy+fract(uTime)*60.);
    for(int i=0;i<7;i++){float t=(float(i)+j)/7.;c+=texture(tS,vU-d*t*uSpeed*smoothstep(.02,.55,length(d))+uPan*(t-.5)).rgb;}
    c/=7.;
  }else c=texture(tS,vU).rgb;
  vec3 b=texture(tB,vU).rgb;
  if(uBlur>.001)c=mix(c,texture(tF,vU).rgb,uBlur);
  c=mix(c,b,uBloom);
  c*=uExp*(1.-uVig*smoothstep(.25,1.05,length((vU-uVan)*vec2(.92,1.12))*1.25));
  c=tone(c,uSat);
  float g=h21(gl_FragCoord.xy+fract(uTime*7.)*91.)-.5;
  c+=g*.022*(1.-.5*dot(c,vec3(.33)));
  o=vec4(c*uFade,1.);
}`,
};
