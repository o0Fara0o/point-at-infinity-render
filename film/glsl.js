// GLSL ES 3.00 scene shaders for "The Point at Infinity" (FA)
window.VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

window.FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;
uniform float uTime;
uniform float uScene;
uniform vec4 uP;
uniform vec4 uQ;
uniform vec2 uPar;

#define PI 3.14159265359
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash22(vec2 p){ float n = hash21(p); return vec2(n, hash21(p+n*17.3)); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); float a=hash21(i), b=hash21(i+vec2(1.0,0.0)), c=hash21(i+vec2(0.0,1.0)), d=hash21(i+vec2(1.0,1.0)); return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=rot(0.6)*p*2.03+vec2(7.1,3.3); a*=0.5; } return s; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }

// ---------------------------------------------------------------- dust
vec3 dustLayer(vec2 p, float t, float amount){
  if(amount <= 0.001) return vec3(0.0);
  float dust = 0.0;
  for(int i=0;i<2;i++){
    float fi = float(i);
    float sc = i==0 ? 9.0 : 15.5;
    vec2 drift = vec2(t*0.011*(i==0?1.0:-1.5), t*0.008*(i==0?1.0:0.6));
    vec2 par = uPar*(i==0 ? 0.8 : 2.1);
    vec2 g = p*sc + par + drift + fi*23.17;
    vec2 id = floor(g); vec2 f = fract(g)-0.5;
    vec2 rnd = hash22(id + fi*31.7);
    vec2 off = (rnd-0.5)*0.72;
    float d = length(f-off);
    float tw = 0.55+0.45*sin(t*(0.4+rnd.x*1.8)+rnd.y*30.0);
    dust += exp(-d*d/0.0016)*tw*(0.4+0.6*rnd.x);
  }
  return vec3(0.95,0.80,0.52)*dust*0.115*amount;
}

// ---------------------------------------------------------------- 0: void / point
vec3 scVoid(vec2 p){
  float t = uTime;
  vec3 col = vec3(0.0075,0.0075,0.0115);
  col += vec3(0.010,0.008,0.006)*exp(-dot(p,p)*3.2);
  col += dustLayer(p, t, uQ.x);
  float coreI = uP.x, glowS = uP.y, ringA = uP.z, rayA = uP.w;
  float d = length(p);
  if(coreI > 0.0005){
    float core = exp(-d*d/0.00055)*2.6;
    float g1 = 0.020/(d+0.010);
    float g2 = 0.0042/(d*d+0.0030);
    col += vec3(1.0,0.94,0.82)*core*coreI*glowS;
    col += vec3(1.0,0.76,0.44)*(g1+g2)*coreI;
    float ang = atan(p.y,p.x);
    float rays = pow(abs(sin(ang*3.0 + sin(t*0.17)*1.2)), 14.0)*exp(-d*9.0) + pow(abs(sin(ang*5.0 + 1.3 + cos(t*0.11))), 20.0)*exp(-d*13.0)
               + 0.7*pow(abs(sin(ang*7.0 - t*0.23 + 2.0)), 26.0)*exp(-d*6.5) + 0.5*pow(abs(sin(ang*11.0 + t*0.31)), 34.0)*exp(-d*7.5);
    col += vec3(1.0,0.86,0.62)*rays*0.55*rayA*coreI;
    float cb = fbm(p*6.5 + vec2(t*0.06, -t*0.045));
    float cor = exp(-d*4.6)*(0.35+1.1*cb*cb);
    col += vec3(1.0,0.78,0.46)*cor*coreI*0.42;
    col += vec3(0.45,0.62,0.85)*exp(-d*2.4)*0.045*coreI;
  }
  float rr = uQ.y, rw = max(uQ.z, 0.0005);
  if(ringA > 0.0005 && rr > 0.0){
    float dr = abs(d - rr);
    float ring = exp(-dr*dr/(rw*rw)) + 0.00035/(dr*dr+rw*rw*16.0);
    col += vec3(1.0,0.82,0.55)*ring*ringA*0.9;
    col += vec3(1.0,0.70,0.40)*exp(-abs(d-rr*1.12)*38.0)*0.18*ringA;
  }
  col *= 1.0 - 0.32*smoothstep(0.38, 0.98, length(p*vec2(0.82,1.0)));
  return col * uQ.w;
}

// ---------------------------------------------------------------- 1: mandelbrot
vec3 mpal(float t){
  vec3 c0=vec3(0.010,0.014,0.045), c1=vec3(0.10,0.05,0.10), c2=vec3(0.50,0.17,0.07), c3=vec3(1.0,0.58,0.20), c4=vec3(1.0,0.85,0.55), c5=vec3(1.0,0.98,0.90);
  if(t<0.22) return mix(c0,c1,t/0.22);
  if(t<0.48) return mix(c1,c2,(t-0.22)/0.26);
  if(t<0.72) return mix(c2,c3,(t-0.48)/0.24);
  if(t<0.90) return mix(c3,c4,(t-0.72)/0.18);
  return mix(c4,c5,(t-0.90)/0.10);
}
vec3 scMandel(vec2 p){
  vec2 c = uP.xy + p*uP.z;
  vec2 z = vec2(0.0); float m2 = 0.0; float it = 0.0; float trap = 1e9;
  int maxI = int(uQ.x);
  for(int i=0;i<560;i++){
    if(i>=maxI) break;
    z = vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y) + c;
    m2 = dot(z,z);
    if(i > 3) trap = min(trap, length(z - vec2(0.0, 0.0)));
    if(m2 > 512.0){ it = float(i); break; }
  }
  vec3 col;
  if(m2 > 512.0){
    float sm = it + 1.0 - log2(max(log2(m2)*0.5, 1.0));
    float k = clamp(sm / float(maxI), 0.0, 1.0);
    float tt = clamp(pow(k, 0.42), 0.0, 1.0);
    float band = 0.5 + 0.5*sin(6.28318*(log(sm+2.0)*2.6 + uQ.z));
    vec3 pc = mpal(tt);
    pc *= (0.25 + 1.05*pow(tt, 1.5)) * smoothstep(0.015, 0.26, k);
    pc *= 0.80 + 0.26*band;
    float trg = exp(-trap*trap*5.0);
    col = pc * uQ.y * uQ.w + mix(vec3(1.0,0.72,0.36), vec3(0.55,0.85,0.95), 0.5+0.5*sin(sm*0.07)) * trg * 0.24 * uQ.y * uQ.w;
    col += dustLayer(p, uTime*0.8, 0.35)*uQ.y;
  } else {
    float inn = fbm(vec2(atan(p.y, p.x)*3.0, log(length(p)+0.05)*8.0) + uTime*0.05);
    float innerGlow = exp(-trap*trap*2.5);
    col = (vec3(0.006,0.008,0.020) + vec3(0.055,0.030,0.048)*inn*inn + vec3(0.10,0.05,0.06)*innerGlow*0.5) * uQ.y * uQ.w;
  }
  return col;
}

// ---------------------------------------------------------------- 2: orbit z^2 + c
vec3 scOrbit(vec2 p){
  vec2 c = uP.xy; float reveal = uP.z;
  vec2 cen = uQ.yz; float sc = uQ.x;
  vec2 q = (p - cen)/sc;
  vec2 z = vec2(0.0), prev = vec2(0.0);
  float glow = 0.0; float head = 0.0;
  for(int i=0;i<72;i++){
    float fi = float(i);
    if(fi > reveal + 0.001) break;
    z = vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y) + c;
    float vis = clamp(reveal - fi, 0.0, 1.0);
    vec2 zz = mix(prev, z, vis);
    if(length(z) < 16.0){
      float d = sdSeg(q, prev, zz)*sc;
      float w = 0.0042;
      float fall = 1.0 - fi/80.0;
      glow += exp(-d*d/(w*w))*fall + 0.00010/(d*d+0.0016)*fall;
    }
    float hd = length(q - zz);
    head = max(head, exp(-hd*hd/0.00016));
    prev = z;
  }
  vec3 col = vec3(0.0075,0.0075,0.0115) + dustLayer(p, uTime, 0.5)*uQ.w;
  vec3 lineC = mix(vec3(1.0,0.82,0.52), vec3(1.0,0.60,0.34), uQ.w);
  col += lineC*glow*1.35*uP.w + vec3(1.0,0.96,0.88)*head*1.15*uP.w;
  col += lineC*pow(clamp(glow*0.22,0.0,1.0), 2.0)*0.5*uP.w;
  col *= 1.0 - 0.30*smoothstep(0.4, 0.98, length(p*vec2(0.82,1.0)));
  return col;
}

// ---------------------------------------------------------------- 3: cosmos plasma / CMB sphere
vec3 cmap(float v, float shift){
  vec3 deep = vec3(0.015,0.03,0.09), cold = vec3(0.05,0.18,0.42), mid = vec3(0.08,0.42,0.55), warm = vec3(0.92,0.52,0.20), hot = vec3(1.0,0.88,0.64);
  vec3 hdeep = vec3(0.06,0.03,0.06), hcold = vec3(0.22,0.10,0.20), hmid = vec3(0.70,0.30,0.22), hwarm = vec3(1.0,0.62,0.26), hhot = vec3(1.0,0.94,0.78);
  vec3 d = mix(deep, hdeep, shift), co = mix(cold, hcold, shift), mi = mix(mid, hmid, shift), wa = mix(warm, hwarm, shift), ho = mix(hot, hhot, shift);
  vec3 c = mix(d, co, smoothstep(0.22,0.42,v));
  c = mix(c, mi, smoothstep(0.40,0.55,v));
  c = mix(c, wa, smoothstep(0.53,0.68,v));
  c = mix(c, ho, smoothstep(0.66,0.84,v));
  return c;
}
vec3 scCosmos(vec2 p){
  float t = uTime;
  float sphereMix = uP.x, Rr = max(uP.y, 0.001), clear = uP.z, ringA = uP.w;
  float nsc = uQ.x, alpha = uQ.y, shift = uQ.z, ph = uQ.w;
  vec2 q = p*(4.1/nsc) + vec2(ph*0.35, ph*0.12);
  float f1 = fbm(q + vec2(t*0.022, -t*0.016));
  float f2 = fbm(q*2.05 - f1*1.6 + vec2(5.2,1.3) + t*0.018);
  float f3 = fbm(q*4.4 + f2*1.9 + vec2(1.7,8.4));
  float v = f1*0.5 + f2*0.32 + f3*0.18 + (clear-0.45)*0.34;
  vec3 plasma = cmap(clamp(v,0.0,1.0), shift);
  plasma *= 0.08 + 0.95*smoothstep(0.33, 0.84, v);
  float fil = smoothstep(0.42, 0.62, f3*f2*2.4);
  plasma += vec3(1.0,0.86,0.62)*fil*0.26*smoothstep(0.5,0.95,clear)*smoothstep(0.34,0.7,v);
  plasma *= 0.66;
  vec3 col = plasma;
  if(sphereMix > 0.001){
    float r = length(p);
    float inS = smoothstep(Rr, Rr*0.985, r);
    vec2 sp = p/Rr;
    float zz = sqrt(max(0.0, 1.0 - min(dot(sp,sp),1.0)));
    float big = fbm(sp*1.5 + vec2(ph + t*0.008, 2.0));
    float fine = fbm(sp*4.4 + big*1.4 + vec2(3.1,7.7));
    float tiny = fbm(sp*11.0 + fine + vec2(1.0,4.0));
    float vv = clamp(mix(v, big*0.5 + fine*0.33 + tiny*0.17, inS), 0.0, 1.0);
    vec3 sc = cmap(vv, shift);
    sc *= 0.42 + 0.80*pow(max(zz,0.0), 0.55);
    sc *= 0.72 + 0.55*smoothstep(0.25,0.8,vv);
    float dr = r - Rr;
    sc += vec3(1.0,0.88,0.66)*(exp(-dr*dr/0.000018)*0.30 + 0.000045/(dr*dr+0.00003)*0.5);
    col = mix(plasma*0.07, sc, inS);
    if(ringA > 0.001 && inS > 0.5){
      for(int k=0;k<3;k++){
        vec2 rc = (k==0 ? vec2(-0.10,0.06) : (k==1 ? vec2(0.12,-0.03) : vec2(0.03,-0.14)))*Rr/0.28;
        float rrk = Rr*(0.17 + 0.10*float(k)) + 0.012*sin(t*0.75 + float(k)*2.1);
        float dd = abs(length(p - rc) - rrk);
        float rg = exp(-dd*dd/0.0000013)*0.85 + 0.000025/(dd*dd+0.00003)*0.6;
        col += vec3(1.0,0.87,0.62)*rg*ringA*0.85;
      }
    }
  }
  {
    vec2 sp = (p + uPar*1.8)*24.0;
    vec2 id = floor(sp); vec2 f = fract(sp)-0.5; vec2 rr = hash22(id+7.7);
    float dd = length(f - (rr-0.5)*0.62);
    float st = exp(-dd*dd/0.0035)*step(0.87, rr.x)*(0.45+0.55*sin(t*1.3+rr.y*40.0));
    col += vec3(1.0,0.92,0.76)*st*0.30*alpha*(0.4+0.6*clear);
  }
  return col * alpha;
}

// ---------------------------------------------------------------- 4: last light
vec3 scLight(vec2 p){
  float t = uTime;
  float fadeP = uP.x, bhP = uP.y, glowP = uP.z, alpha = uP.w;
  float dens = uQ.x, redFrac = uQ.y, hue = uQ.z, seed = uQ.w;
  vec3 col = vec3(0.006,0.006,0.009);
  float warm = 0.0, other = 0.0;
  for(int L=0; L<3; L++){
    float fl = float(L);
    float sc = (L==0 ? 10.0 : (L==1 ? 18.0 : 30.0));
    vec2 g = p*sc + fl*17.13 + seed;
    vec2 id = floor(g); vec2 f = fract(g)-0.5;
    vec2 rnd = hash22(id + fl*5.7);
    vec2 off = (rnd-0.5)*0.72;
    float d = length(f-off);
    float sz = (L==0 ? 0.050 : (L==1 ? 0.036 : 0.026));
    float on = step(hash21(id*1.37 + 3.3 + fl), dens*(L==0 ? 0.5 : (L==1 ? 0.45 : 0.32)));
    float tw = 0.62 + 0.38*sin(t*(0.5+rnd.x*1.8) + rnd.y*40.0);
    float isRed = step(hash21(id*4.9+1.1+fl), redFrac);
    float rl = hash21(id*2.71 + 9.1 + fl*3.0);
    float life = isRed > 0.5 ? 0.62 + 0.38*rl : 0.62*rl;
    float alive = 1.0 - smoothstep(life-0.02, life+0.05, fadeP);
    float lum = exp(-d*d/(sz*sz))*on*tw*alive;
    warm += lum*isRed;
    other += lum*(1.0-isRed);
  }
  col += vec3(0.92,0.90,1.0)*other*0.95 + mix(vec3(1.0,0.62,0.40), vec3(1.0,0.42,0.30), hue)*warm*1.15;
  if(bhP > 0.0005){
    for(int k=0;k<3;k++){
      float fk = float(k);
      vec2 cpos = (k==0 ? vec2(-0.30,0.10) : (k==1 ? vec2(0.24,-0.12) : vec2(0.02,0.21)));
      float R0 = (k==0 ? 0.036 : (k==1 ? 0.027 : 0.019));
      float ev = clamp(bhP*1.25 - fk*0.125, 0.0, 1.0);
      float rk = R0*(1.0-ev) + 0.0035;
      vec2 dp = p - cpos; float r = length(dp);
      vec2 dq = vec2(dp.x, dp.y*3.4);
      float rd = length(dq);
      float disk = exp(-pow((rd - rk*2.0)/(rk*0.55), 2.0))*exp(-rd*3.2);
      float ring = exp(-pow((r - rk)/0.0020, 2.0)) + 0.00016/((r-rk)*(r-rk)+0.000045)*0.8;
      float hole = smoothstep(rk, rk*0.6, r);
      float vis = 1.0 - smoothstep(0.85, 1.0, ev);
      col += vec3(1.0,0.70,0.36)*(disk*0.75 + ring*0.7)*(1.0 - hole*0.92)*vis;
      col += vec3(1.0,0.9,0.78)*exp(-r*r/(rk*rk*4.0 + 0.0004))*0.9*ev*ev*vis;
    }
  }
  if(glowP > 0.0005){
    float hz = fbm(p*2.0 + vec2(t*0.018, t*0.010) + seed);
    float hz2 = fbm(p*4.6 - hz*1.5 + 4.0);
    float vv = clamp(hz*0.72 + hz2*0.38 - 0.10, 0.0, 1.0);
    float lum = pow(vv, 2.2)*1.9;
    col += vec3(1.0,0.74,0.44)*glowP*lum*0.40;
    col += vec3(1.0,0.90,0.74)*glowP*pow(vv, 5.0)*0.45;
    col *= 0.35 + 0.65*smoothstep(1.05, 0.25, length(p*vec2(0.82,1.0)));
  }
  return col * alpha;
}

// ---------------------------------------------------------------- 5: haze
vec3 scHaze(vec2 p){
  float t = uTime;
  vec2 q = p*2.2 + vec2(t*0.012, -t*0.008);
  float f1 = fbm(q + 3.1);
  float f2 = fbm(q*2.2 + f1*1.3 + t*0.01);
  float v = f1*0.6 + f2*0.4;
  vec3 col = mix(vec3(0.02,0.014,0.012), vec3(0.34,0.20,0.09), smoothstep(0.35,0.85,v));
  col += vec3(0.5,0.32,0.14)*pow(smoothstep(0.55,0.95,v), 2.0);
  col *= 1.0 - 0.55*smoothstep(0.15,0.8,length(p));
  return col * uP.x * (0.6+0.4*v);
}

void main(){
  vec2 p = (gl_FragCoord.xy - 0.5*uRes.xy)/uRes.y;
  vec3 col;
  int s = int(uScene + 0.5);
  if(s == 0) col = scVoid(p);
  else if(s == 1) col = scMandel(p);
  else if(s == 2) col = scOrbit(p);
  else if(s == 3) col = scCosmos(p);
  else if(s == 4) col = scLight(p);
  else col = scHaze(p);
  col = aces(col*1.08);
  float lum = dot(col, vec3(0.2126,0.7152,0.0722));
  col = max(mix(vec3(lum), col, 1.10), 0.0);
  float g = hash21(gl_FragCoord.xy + fract(uTime*0.37)*61.0) - 0.5;
  col += g*(1.8/255.0);
  outColor = vec4(max(col, 0.0), 1.0);
}
`;
