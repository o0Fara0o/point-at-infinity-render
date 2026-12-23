// "The Point at Infinity" — Farsi film engine (WebGL2 shaders + Canvas2D vector overlay + HUD)
(function(){
'use strict';
const TL = window.TIMELINE;
const W = 1920, H = 1080, CX = 960, CY = 540;
const TAU = Math.PI*2;

// ------------------------------------------------------------ math utils
const clamp = (x,a,b)=> x<a?a:(x>b?b:x);
const clamp01 = x => x<0?0:(x>1?1:x);
const lerp = (a,b,t)=> a+(b-a)*t;
const sstep = (a,b,x)=>{ const t=clamp01((x-a)/(b-a)); return t*t*(3-2*t); };
const seg = (t,a,b)=> clamp01((t-a)/(b-a));
const ease = t=>{ t=clamp01(t); return t<0.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2; };
const easeOut = t=>{ t=clamp01(t); return 1-Math.pow(1-t,3); };
const fadeIO = (t,a,b,fi,fo)=> sstep(a,a+fi,t)*(1-sstep(b-fo,b,t));
function frac(x){ return x - Math.floor(x); }
function mulberry(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function faDigits(s){ return String(s).replace(/[0-9]/g, d=>'۰۱۲۳۴۵۶۷۸۹'[+d]); }

// ------------------------------------------------------------ palette
const C = {
  gold:[255,208,140], ivory:[255,246,230], amber:[255,162,74], teal:[111,227,225],
  coral:[255,138,107], rose:[255,159,176], violet:[183,155,255], blue:[127,180,255],
  green:[155,232,155], red:[255,110,90]
};
const rgb = (c,a=1)=> `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ------------------------------------------------------------ canvases
const QSP = new URLSearchParams(location.search);
const OW = Math.max(320, parseInt(QSP.get('ow') || '1920', 10));
const OH = Math.round(OW * 9 / 16);
const OS = OW / W;
const glc = document.getElementById('gl');
const uic = document.getElementById('ui');
const outc = document.getElementById('out');
const _glw = Math.max(320, parseInt(QSP.get('glw') || '1280', 10));
glc.width = _glw; glc.height = Math.round(_glw * 9 / 16);
outc.width = OW; outc.height = OH;
const wic = document.createElement('canvas'); wic.width = 1920; wic.height = 1080;
const wictx = wic.getContext('2d');
const uictx = uic.getContext('2d');
const octx = outc.getContext('2d');
let CUR_PAR = [0, 0];
const snap = document.createElement('canvas'); snap.width = 1280; snap.height = 720;
const snapCtx = snap.getContext('2d');

// ------------------------------------------------------------ drawing primitives
const spriteCache = new Map();
function sprite(col){
  const key = col.join(',');
  let s = spriteCache.get(key);
  if(!s){
    s = document.createElement('canvas'); s.width = s.height = 128;
    const c = s.getContext('2d');
    const g = c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0, rgb(col,1)); g.addColorStop(0.10, rgb(col,0.9)); g.addColorStop(0.25, rgb(col,0.36));
    g.addColorStop(0.5, rgb(col,0.10)); g.addColorStop(0.8, rgb(col,0.018)); g.addColorStop(1, rgb(col,0));
    c.fillStyle = g; c.fillRect(0,0,128,128);
    spriteCache.set(key, s);
  }
  return s;
}
function gdot(ctx, mx, my, rPx, col, a=1){
  if(a <= 0.003) return;
  const px = CX + mx*H, py = CY - my*H, size = rPx*5.2;
  if(px < -size || px > W+size || py < -size || py > H+size) return;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp01(a);
  ctx.drawImage(sprite(col), px-size/2, py-size/2, size, size);
  ctx.globalAlpha = 1;
}
function toPx(pts){ const o = new Array(pts.length); for(let i=0;i<pts.length;i++){ o[i] = [CX + pts[i][0]*H, CY - pts[i][1]*H]; } return o; }
function mp(x,y){ return [CX + x*H, CY - y*H]; }
function arcPts(cx,cy,r,a0,a1,n){ const o=[]; for(let i=0;i<=n;i++){ const a=a0+(a1-a0)*i/n; o.push([cx+r*Math.cos(a), cy+r*Math.sin(a)]); } return o; }
function bez(p0,p1,p2,p3,n){ const o=[]; for(let i=0;i<=n;i++){ const t=i/n, u=1-t; o.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0], u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]]); } return o; }
function poly(ctx, pts, col, w=1.6, glow=1, closed=false, alpha=1){
  if(alpha <= 0.003 || pts.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const passes = [[w*7, 0.055*glow], [w*3, 0.14*glow], [w*1.15, 0.95]];
  for(const ps of passes){
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for(let i=1;i<pts.length;i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if(closed) ctx.closePath();
    ctx.lineWidth = ps[0]; ctx.strokeStyle = rgb(col, clamp01(ps[1]*alpha)); ctx.stroke();
  }
  ctx.restore();
}
function gtext(ctx, str, px, py, font, col, opt){
  opt = opt || {};
  ctx.save();
  ctx.font = font;
  ctx.direction = opt.dir || 'rtl';
  ctx.textAlign = opt.align || 'center';
  ctx.textBaseline = 'alphabetic';
  if(opt.ls !== undefined) ctx.letterSpacing = opt.ls + 'px';
  const a = opt.a === undefined ? 1 : opt.a;
  if(opt.glow){
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = `blur(${opt.glow*14}px)`;
    ctx.fillStyle = rgb(col, 0.55*a);
    ctx.fillText(str, px, py);
    ctx.filter = `blur(${Math.max(1, opt.glow*3.5)}px)`;
    ctx.fillStyle = rgb(col, 0.7*a);
    ctx.fillText(str, px, py);
    ctx.filter = 'none';
    ctx.fillStyle = rgb(col, a);
    ctx.fillText(str, px, py);
  } else {
    ctx.fillStyle = rgb(col, a);
    ctx.fillText(str, px, py);
  }
  ctx.restore();
}
function sparkleRing(ctx, cx, cy, r, tl, n, a, col){
  if(a <= 0.004) return;
  for(let i=0;i<n;i++){
    const th = i/n*TAU + tl*0.15 + i*1.7;
    const tw = 0.5+0.5*Math.sin(tl*1.3 + i*2.3);
    gdot(ctx, cx + r*Math.cos(th), cy + r*Math.sin(th), 1.6+1.2*tw, col, a*(0.3+0.7*tw));
  }
}

// ------------------------------------------------------------ WebGL
let gl = null, U = null;
function initGL(){
  gl = glc.getContext('webgl2', {antialias:false, preserveDrawingBuffer:true, alpha:false, powerPreference:'high-performance'});
  if(!gl) throw new Error('WebGL2 unavailable');
  const sh = (type, src)=>{ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader compile: '+gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, window.VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, window.FRAG));
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program link: '+gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  U = { res: gl.getUniformLocation(prog,'uRes'), time: gl.getUniformLocation(prog,'uTime'), scene: gl.getUniformLocation(prog,'uScene'), P: gl.getUniformLocation(prog,'uP'), Q: gl.getUniformLocation(prog,'uQ'), par: gl.getUniformLocation(prog,'uPar') };
  gl.viewport(0,0,glc.width,glc.height);
}
function glRender(scene, P, Q, time){
  gl.uniform2f(U.res, glc.width, glc.height);
  gl.uniform1f(U.time, time);
  gl.uniform1f(U.scene, scene);
  gl.uniform4f(U.P, P[0], P[1], P[2], P[3]);
  gl.uniform4f(U.Q, Q[0], Q[1], Q[2], Q[3]);
  if(U.par) gl.uniform2f(U.par, CUR_PAR[0], CUR_PAR[1]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function glDraw(plan){
  glRender(plan.a[0], plan.a[1], plan.a[2], plan.time);
  if(plan.b){ snapCtx.drawImage(glc, 0, 0); glRender(plan.b[0], plan.b[1], plan.b[2], plan.time); }
}

// ------------------------------------------------------------ datasets
const COLLATZ = (function(){ let n = 27n; const a = [27n]; while(n !== 1n){ n = (n % 2n === 0n) ? n/2n : 3n*n + 1n; a.push(n); } return a.map(Number); })();

const FIB_K = 30;
const FIB_BASES = (function(){ const a=[]; for(let k=0;k<FIB_K;k++){ const z = 1 - 2*(k+0.5)/FIB_K; const r = Math.sqrt(Math.max(0,1-z*z)); const phi = k*2.39996323; a.push([r*Math.cos(phi), r*Math.sin(phi), z]); } return a; })();
FIB_BASES.push([0,0,1]); // the fibre through the point at infinity
function qmul(a,b){ return [ a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3], a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2], a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1], a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0] ]; }

const MIND = (function(){
  const r = mulberry(7001);
  const nodes = [];
  for(let i=0;i<116;i++){ const ang = r()*TAU, rr = Math.pow(r(),0.62); nodes.push([Math.cos(ang)*rr*0.43, Math.sin(ang)*rr*0.295]); }
  const edges = []; const deg = new Array(nodes.length).fill(0);
  for(let i=0;i<nodes.length;i++){
    for(let j=i+1;j<nodes.length;j++){
      if(deg[i] >= 4 || deg[j] >= 4) continue;
      const dx = nodes[i][0]-nodes[j][0], dy = nodes[i][1]-nodes[j][1];
      if(Math.hypot(dx,dy) < 0.115 && r() < 0.75){ edges.push({a:i, b:j, sp:0.20+r()*0.30, ph:r(), teal: r()<0.3}); deg[i]++; deg[j]++; }
    }
  }
  return {nodes, edges};
})();
const WH = (function(){ const r = mulberry(8102); const a=[]; for(let i=0;i<1150;i++){ const u = r(); a.push({u, arm: Math.floor(r()*4), jit: (r()-0.5)*0.55, sz: 1.0 + 1.8*(1-u), hue: r()}); } return a; })();
const THOUGHTS = (function(){ const r = mulberry(9303); const a=[]; for(let i=0;i<120;i++){ a.push({x:(r()-0.5)*1.5, y:(r()-0.5)*0.66, vx:(r()-0.5)*0.16, vy:(r()-0.5)*0.08, ph:r()*TAU, t0: 51.2 + r()*15.2, life: 2.0+r()*1.8, sz: 3.6+r()*3.6, c: Math.floor(r()*4)}); } return a; })();
const RETP = (function(){ const r = mulberry(5504); const a=[]; for(let i=0;i<520;i++){ a.push({u:r(), a0:r()*TAU, w: 0.6+r()*1.2, sz: 1.2+1.3*(1-r()), c: r()}); } return a; })();
const WEB = (function(){
  const r = mulberry(90210);
  const hubs = [[0.10,0.02],[-0.42,0.16],[0.46,-0.14],[-0.20,-0.24],[0.36,0.24],[0.66,0.08],[-0.62,-0.10],[0.0,0.30]];
  const pairs = [[0,1],[0,2],[0,3],[0,4],[0,6],[2,5],[1,6],[4,5],[3,7],[7,1],[7,4],[2,5],[0,7]];
  const fils = [];
  for(const [a,b] of pairs){
    const A = hubs[a], B = hubs[b];
    const dx = B[0]-A[0], dy = B[1]-A[1];
    const bend = (r()-0.5)*0.5;
    const c1 = [A[0]+dx*0.33 - dy*bend, A[1]+dy*0.33 + dx*bend];
    const c2 = [A[0]+dx*0.66 - dy*bend, A[1]+dy*0.66 + dx*bend];
    fils.push({pts: bez(A,c1,c2,B,44), th: r()*0.4});
  }
  const gal = [];
  for(const f of fils){
    const n = 26 + Math.floor(r()*14);
    for(let i=0;i<n;i++){
      const idx = Math.min(43, Math.floor(r()*43));
      const p = f.pts[idx], j = 0.014;
      gal.push({x:p[0]+(r()-0.5)*j*2, y:p[1]+(r()-0.5)*j*2, s: 0.8+r()*1.8, th: f.th + r()*0.08, c: r()});
    }
  }
  for(const h of hubs){ for(let i=0;i<10;i++){ gal.push({x:h[0]+(r()-0.5)*0.05, y:h[1]+(r()-0.5)*0.05, s:1.6+r()*2.4, th: r()*0.08, c: r()}); } }
  for(let i=0;i<120;i++){ gal.push({x:(r()-0.5)*1.7, y:(r()-0.5)*0.85, s:0.6+r()*0.7, th:0.3+r()*0.6, c:r()}); }
  return {fils, gal};
})();
const TORUS = (function(){ const r = mulberry(6060); const a=[]; for(let i=0;i<1700;i++){ a.push({ th: r()*TAU, ph: r()*TAU, sz: 1.2+r()*2.2, c: r(), tw: r()*TAU }); } return a; })();
const LAST_STARS = (function(){ const r = mulberry(1212); const a=[]; for(let i=0;i<190;i++){ a.push({ x:(r()-0.5)*1.9, y:(r()-0.5)*1.05, s: 1.4+r()*2.4, c: r() }); } return a; })();

// ------------------------------------------------------------ shared sub-drawings
function drawEye(ctx, cx, cy, w, hh, open, tl, env){
  if(open <= 0.01 || env <= 0.003) return;
  const h = hh*open;
  const upper = [], lower = [];
  for(let i=0;i<=40;i++){ const s = i/40; const x = -w + 2*w*s; const y = h*Math.pow(Math.sin(Math.PI*s), 0.9); upper.push([cx+x, cy+y]); lower.push([cx+x, cy-y]); }
  const up = toPx(upper), lo = toPx(lower);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath(); ctx.moveTo(up[0][0], up[0][1]);
  for(let i=1;i<up.length;i++) ctx.lineTo(up[i][0], up[i][1]);
  for(let i=lo.length-1;i>=0;i--) ctx.lineTo(lo[i][0], lo[i][1]);
  ctx.closePath(); ctx.clip();
  const ipx = CX + cx*H, ipy = CY - cy*H, ir = 0.094*H*(w/0.265);
  const g = ctx.createRadialGradient(ipx, ipy, ir*0.25, ipx, ipy, ir*1.05);
  g.addColorStop(0, rgb(C.teal, 0.55*env)); g.addColorStop(0.55, rgb(C.violet, 0.30*env)); g.addColorStop(0.9, rgb(C.gold, 0.22*env)); g.addColorStop(1, rgb(C.gold, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ipx, ipy, ir*1.05, 0, TAU); ctx.fill();
  const nf = w > 0.1 ? 54 : 22;
  for(let i=0;i<nf;i++){
    const a = i/nf*TAU + tl*0.12;
    const r0 = ir*0.38, r1 = ir*(0.86 + 0.12*Math.sin(i*3.3 + tl*0.8));
    ctx.strokeStyle = rgb(i%3===0 ? C.gold : C.teal, 0.35*env); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(ipx + r0*Math.cos(a), ipy - r0*Math.sin(a)); ctx.lineTo(ipx + r1*Math.cos(a), ipy - r1*Math.sin(a)); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.92)'; ctx.beginPath(); ctx.arc(ipx, ipy, ir*0.40, 0, TAU); ctx.fill();
  ctx.restore();
  poly(ctx, toPx(arcPts(cx, cy, 0.094*0.40*(w/0.265), 0, TAU, 40)), C.gold, 1.3, 0.8, true, 0.8*env);
  gdot(ctx, cx - 0.030*(w/0.265), cy + 0.030*(w/0.265), 6*(w/0.265), C.ivory, 0.9*env);
  poly(ctx, up, C.ivory, 2.2, 1.0, false, 0.95*env);
  poly(ctx, lo, C.ivory, 2.2, 1.0, false, 0.95*env);
  gdot(ctx, cx - w, cy, 5, C.gold, 0.8*env); gdot(ctx, cx + w, cy, 5, C.gold, 0.8*env);
}

function drawGem(ctx, tl, env){
  const rot = 0.22*tl, cr = Math.cos(rot), sr = Math.sin(rot);
  const T = p=>[p[0]*cr - p[1]*sr, p[0]*sr + p[1]*cr];
  const A = [[0,0.18],[0.125,0.05],[0,-0.19],[-0.125,0.05]].map(T), Cc = T([0,-0.055]);
  const pp = toPx(A);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(pp[0][0], pp[0][1], pp[2][0], pp[2][1]);
  g.addColorStop(0, rgb(C.ivory, 0.12*env)); g.addColorStop(0.5, rgb(C.teal, 0.05*env)); g.addColorStop(1, rgb(C.gold, 0.11*env));
  ctx.beginPath(); ctx.moveTo(pp[0][0], pp[0][1]); for(let i=1;i<4;i++) ctx.lineTo(pp[i][0], pp[i][1]); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
  poly(ctx, pp, C.gold, 2.0, 0.95, true, 0.95*env);
  poly(ctx, toPx([A[0], Cc]), C.ivory, 1.2, 0.6, false, 0.7*env);
  poly(ctx, toPx([Cc, A[2]]), C.ivory, 1.2, 0.6, false, 0.7*env);
  poly(ctx, toPx([A[3], Cc]), C.gold, 1.1, 0.5, false, 0.6*env);
  poly(ctx, toPx([A[1], Cc]), C.gold, 1.1, 0.5, false, 0.6*env);
  poly(ctx, toPx([A[0], A[2]]), C.teal, 1.0, 0.5, false, 0.32*env);
  poly(ctx, toPx([A[3], A[1]]), C.teal, 1.0, 0.5, false, 0.28*env);
  const ks = [A[0], A[1], A[2], A[3], Cc];
  for(let i=0;i<5;i++){ const tw = 0.5+0.5*Math.sin(tl*2.4 + i*1.9); gdot(ctx, ks[i][0], ks[i][1], 4+3*tw, i%2 ? C.ivory : C.gold, (0.5+0.5*tw)*env); }
  for(let i=0;i<26;i++){
    const a = i*2.399 + tl*0.25, rr = 0.22 + 0.05*frac(i*0.618);
    gdot(ctx, Math.cos(a)*rr, Math.sin(a)*rr*0.8, 1.7, C.gold, 0.35*env*(0.5+0.5*Math.sin(tl*1.5+i)));
  }
}

function drawVesica(ctx, tl, env){
  const r = 0.205, d = 0.105, h = Math.sqrt(r*r - d*d);
  const cL = [-d,0], cR = [d,0];
  const fillCirc = (c, col, a)=>{ const p = mp(c[0], c[1]); const g = ctx.createRadialGradient(p[0],p[1],4,p[0],p[1],r*H); g.addColorStop(0, rgb(col, a*env)); g.addColorStop(1, rgb(col, 0.02*env)); ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.beginPath(); ctx.arc(p[0],p[1],r*H,0,TAU); ctx.fillStyle = g; ctx.fill(); ctx.restore(); };
  fillCirc(cL, C.gold, 0.10); fillCirc(cR, C.teal, 0.07);
  const pr = mulberry(31);
  for(let i=0;i<18;i++){
    const ang = pr()*TAU, rr = Math.pow(pr(),0.6)*r*0.66;
    const x = cL[0]+Math.cos(ang)*rr, y = Math.sin(ang)*rr;
    gdot(ctx, x, y, 2.6, C.ivory, 0.6*env*(0.5+0.5*Math.sin(tl*1.6+i)));
    poly(ctx, toPx([[cL[0],0],[x,y]]), C.gold, 0.8, 0.4, false, 0.12*env);
  }
  for(let k=0;k<4;k++){
    const pts = [];
    for(let j=0;j<=30;j++){ const a = k*Math.PI/2 + 0.6 + j/30*2.1 + tl*0.5; const rr = r*0.12 + r*0.72*j/30; pts.push([cR[0]+rr*Math.cos(a), rr*Math.sin(a)]); }
    poly(ctx, toPx(pts), k%2 ? C.violet : C.teal, 1.4, 0.7, false, 0.4*env);
  }
  const a1 = Math.atan2(h, -d);
  const lens = arcPts(cR[0], 0, r, a1, TAU - a1, 40).concat(arcPts(cL[0], 0, r, -a1, a1, 40));
  const lp = toPx(lens);
  ctx.save(); ctx.globalCompositeOperation='lighter';
  ctx.beginPath(); ctx.moveTo(lp[0][0], lp[0][1]); for(let i=1;i<lp.length;i++) ctx.lineTo(lp[i][0], lp[i][1]); ctx.closePath();
  const cg = ctx.createRadialGradient(CX, CY, 2, CX, CY, 0.16*H);
  cg.addColorStop(0, rgb(C.ivory, 0.30*env)); cg.addColorStop(0.6, rgb(C.gold, 0.12*env)); cg.addColorStop(1, rgb(C.gold, 0.05*env));
  ctx.fillStyle = cg; ctx.fill(); ctx.restore();
  poly(ctx, lp, C.ivory, 1.8, 0.95, true, 0.85*env);
  poly(ctx, toPx(arcPts(cL[0], 0, r, 0, TAU, 110)), C.gold, 2.0, 0.95, true, 0.9*env);
  poly(ctx, toPx(arcPts(cR[0], 0, r, 0, TAU, 110)), C.teal, 2.0, 0.95, true, 0.8*env);
  const ph = frac(tl*0.5);
  gdot(ctx, lerp(cL[0], cR[0], ph), 0, 5, C.ivory, 0.85*env*Math.sin(Math.PI*ph));
}

function drawMorphs(ctx, tl){
  const pieces = [[45.6,47.05],[46.95,48.25],[48.15,49.55],[49.45,51.4]];
  for(let pi=0; pi<4; pi++){
    const a = pieces[pi][0], b = pieces[pi][1];
    if(tl < a-0.05 || tl > b+0.05) continue;
    const env = fadeIO(tl, a, b, 0.2, 0.2);
    if(env <= 0.002) continue;
    const lt = tl - a;
    if(pi === 0){ // flame
      const pts = [];
      const n = 36;
      for(let i=0;i<=n;i++){ const y = lerp(-0.125, 0.155, i/n); const k = Math.pow(Math.max(0, Math.cos((y-0.015)/0.15*Math.PI/2)), 1.25); const fl = 1 + 0.14*Math.sin(lt*11 + y*26); pts.push([0.082*k*fl*(1-0.25*Math.sin(i/n*Math.PI)), y]); }
      const p1 = pts.concat(pts.slice(0,-1).reverse().map(p=>[-p[0], p[1]]));
      poly(ctx, toPx(p1), C.amber, 2.0, 0.95, true, 0.95*env);
      const inner = pts.map(p=>[p[0]*0.52, -0.02 + (p[1]+0.02)*0.62]);
      const p2 = inner.concat(inner.slice(0,-1).reverse().map(p=>[-p[0], p[1]]));
      poly(ctx, toPx(p2), C.gold, 1.5, 0.8, true, 0.75*env);
      gdot(ctx, 0.01*Math.sin(lt*9), -0.06, 7, C.ivory, 0.6*env);
    } else if(pi === 1){ // wave
      for(let k=0;k<2;k++){
        const pts = [];
        for(let i=0;i<=50;i++){ const x = lerp(-0.26, 0.26, i/50); pts.push([x, 0.07*Math.sin(7*x + lt*7 + k*1.3) + (k===0?0.035:-0.035)]); }
        poly(ctx, toPx(pts), k===0 ? C.teal : C.ivory, 2.2, 0.95, false, 0.9*env);
      }
    } else if(pi === 2){ // cell dividing
      const r = 0.135, sep = 0.05*ease(seg(lt, 0.3, 1.2));
      poly(ctx, toPx(arcPts(0,0,r,0,TAU,70)), C.green, 2.2, 0.95, true, 0.9*env);
      poly(ctx, toPx(arcPts(0,0,r*0.86,0,TAU,60)), C.green, 1.2, 0.6, true, 0.5*env);
      poly(ctx, toPx(arcPts(-sep, 0, r*0.8, -1.0, 1.0, 24)), C.ivory, 1.6, 0.8, false, 0.7*env);
      poly(ctx, toPx(arcPts(sep, 0, r*0.8, Math.PI-1.0, Math.PI+1.0, 24)), C.ivory, 1.6, 0.8, false, 0.7*env);
      gdot(ctx, -sep*1.4, 0.01, 6, C.gold, 0.85*env); gdot(ctx, sep*1.4, -0.01, 6, C.gold, 0.85*env);
    } else { // spiral galaxy
      for(let arm=0; arm<3; arm++){
        for(let j=0;j<44;j++){
          const u = j/44, rr = 0.018 + 0.185*u;
          const ang = arm*TAU/3 + 3.4*u + lt*3.0 + 0.15*frac(Math.sin(j*17.7+arm)*437.5);
          gdot(ctx, rr*Math.cos(ang), rr*Math.sin(ang)*0.92, 3.0*(1-0.5*u), u<0.25 ? C.ivory : C.gold, 0.8*env*(1-0.55*u));
        }
      }
      gdot(ctx, 0, 0, 9, C.ivory, 0.9*env);
    }
  }
}

// ------------------------------------------------------------ TITLE / PROLOGUE
function scenePrologue(ctx, tl, t){
  const r = 0.175;
  const env = sstep(0.2, 1.4, tl);
  poly(ctx, toPx(arcPts(0, 0, r, 0, TAU, 110)), C.gold, 1.1, 0.55, true, 0.24*env);
  poly(ctx, toPx(arcPts(0, 0, r*1.55, 0, TAU, 110)), C.gold, 0.9, 0.45, true, 0.10*env);
  const a = Math.PI/2 - tl*0.55;
  for(let j=0;j<=26;j++){
    const aa = a + j*0.05;
    gdot(ctx, r*Math.cos(aa), r*Math.sin(aa), j===0 ? 5.4 : (4.2 - j*0.11), j===0 ? C.ivory : C.gold, (1 - j/28)*(j===0?1:0.6)*env);
  }
  // small tick diamonds on the ring
  for(let k=0;k<6;k++){
    const aa = k*TAU/6 + 0.3;
    gdot(ctx, r*1.26*Math.cos(aa), r*1.26*Math.sin(aa), 2.2, C.teal, 0.55*env*(0.5+0.5*Math.sin(tl*1.1 + k*1.3)));
  }
}

// ------------------------------------------------------------ CIRCLE
function sceneCircle(ctx, tl, t){
  const G=C.gold, IV=C.ivory, AM=C.amber;
  if(tl < 24.2){
    const mv = ease(seg(tl, 18.0, 23.6));
    const cx = lerp(0, -0.40, mv), r = lerp(0.235, 0.165, mv);
    const draw = ease(seg(tl, 1.9, 8.2));
    const head = draw*TAU;
    poly(ctx, toPx(arcPts(cx, 0, r, 0, TAU, 120)), G, 1.2, 0.6, true, 0.22);
    if(draw > 0.002){
      const a0 = Math.PI/2;
      const pts = arcPts(cx, 0, r, a0, a0 - head, Math.max(2, Math.ceil(140*draw)));
      poly(ctx, toPx(pts), G, 2.0, 1.0);
      const ha = a0 - head;
      gdot(ctx, cx + r*Math.cos(ha), r*Math.sin(ha), 7, IV, 0.95);
      if(draw >= 1){
        const th = Math.PI/2 - tl*0.62;
        const x1 = cx + r*Math.cos(th), y1 = r*Math.sin(th);
        poly(ctx, toPx([[cx,0],[x1,y1]]), IV, 1.1, 0.5, false, 0.75);
        gdot(ctx, x1, y1, 6.5, IV, 0.95);
        gdot(ctx, cx, 0, 4, G, 0.8);
      }
    }
    sparkleRing(ctx, cx, 0, r*1.32, tl, 26, 0.35, G);
  } else if(tl < 52.3){
    const cx = -0.40, r = 0.165;
    const tt = tl - 24.2;
    const step = Math.min(Math.floor(tt/1.62), 17);
    const n = 3*Math.pow(2, step);
    const ro = r/Math.cos(Math.PI/n);
    const rot = 0.035*tl;
    const env = sstep(24.2, 24.9, tl);
    if(n <= 240){
      const pin = [], pout = [];
      for(let k=0;k<=n;k++){ const a = rot + k*TAU/n; pin.push([cx + r*Math.cos(a), r*Math.sin(a)]); }
      for(let k=0;k<=n;k++){ const a = rot + (k+0.5)*TAU/n; pout.push([cx + ro*Math.cos(a), r*Math.sin(a)]); }
      const pp = toPx(pin);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath(); ctx.moveTo(pp[0][0], pp[0][1]); for(let i=1;i<pp.length;i++) ctx.lineTo(pp[i][0], pp[i][1]); ctx.closePath();
      ctx.fillStyle = rgb(G, 0.05*env); ctx.fill(); ctx.restore();
      poly(ctx, pp, G, 1.9, 0.9, true, 0.95*env);
      poly(ctx, toPx(pout), AM, 1.6, 0.8, true, 0.85*env);
      if(n <= 48){ for(let k=0;k<n;k++){ gdot(ctx, pin[k][0], pin[k][1], 4.2, IV, 0.85*env); gdot(ctx, pout[k][0], pout[k][1], 3.4, AM, 0.75*env); } }
      if(n === 96){ const ph = frac((tt - 8.1)/1.62); const pr = r*(1+0.05*easeOut(ph)); poly(ctx, toPx(arcPts(cx,0,pr,0,TAU,120)), IV, 1.6, 1.0, true, 0.55*(1-ph)*env); }
    } else {
      const ph = frac(tt/1.62);
      poly(ctx, toPx(arcPts(cx,0,r,0,TAU,160)), G, 2.0, 1.0, true, env);
      poly(ctx, toPx(arcPts(cx,0,r*(1+0.16*easeOut(ph)),0,TAU,120)), IV, 1.3, 0.8, true, 0.45*(1-ph)*env);
    }
    gtext(ctx, 'π', CX + 0.40*H, CY + 130, 'italic 400 380px Georgia, "Times New Roman", serif', G, { glow: 0.9, a: 0.9*env });
    gtext(ctx, '۳٫۱۴۱۵۹۲۶۵۳۵۸۹۷۹۳…', CX + 0.40*H, CY + 190, '300 30px Vazirmatn', C.ivory, { align:'center', a: 0.5*env });
  } else if(tl < 61.4){
    const env = sstep(52.3, 53.3, tl)*(1-sstep(60.4, 61.4, tl));
    const r = 0.215;
    poly(ctx, toPx([[-0.58,0],[0.58,0]]), G, 1.0, 0.5, false, 0.25*env);
    poly(ctx, toPx([[0,-0.34],[0,0.34]]), G, 1.0, 0.5, false, 0.25*env);
    poly(ctx, toPx(arcPts(0,0,r,0,TAU,140)), G, 1.9, 0.9, true, 0.95*env);
    const th = 0.8*tl;
    const x1 = r*Math.cos(th), y1 = r*Math.sin(th);
    poly(ctx, toPx(arcPts(0,0,r, th, th-0.9, 30)), IV, 2.4, 1.0, false, 0.7*env);
    poly(ctx, toPx([[0,0],[x1,y1]]), IV, 1.2, 0.6, false, 0.8*env);
    poly(ctx, toPx([[x1,0],[x1,y1]]), C.teal, 1.0, 0.6, false, 0.5*env);
    poly(ctx, toPx([[0,y1],[x1,y1]]), C.teal, 1.0, 0.6, false, 0.5*env);
    gdot(ctx, x1, y1, 7, IV, 0.95*env);
    gdot(ctx, x1, 0, 4, C.teal, 0.7*env);
    gdot(ctx, 0, y1, 4, C.teal, 0.7*env);
    sparkleRing(ctx, 0, 0, r*1.3, tl, 20, 0.3*env, G);
  } else if(tl < 77.6){
    const env = sstep(61.4, 62.2, tl)*(1-sstep(76.6, 77.8, tl));
    const r = 0.185;
    const sq = lerp(1, 0.015, ease(seg(tl, 61.8, 64.6)));
    const cx = lerp(-0.5, -0.56, ease(seg(tl, 65.0, 67.4)));
    const th = 1.1*tl;
    const ep = [];
    for(let i=0;i<=100;i++){ const a = i/100*TAU; ep.push([cx + r*Math.cos(a)*sq, r*Math.sin(a)]); }
    poly(ctx, toPx(ep), G, 1.6, 0.8, true, 0.6*env);
    const tr = [];
    for(let i=0;i<=26;i++){ const a = th - i/26*1.3; tr.push([cx + r*Math.cos(a)*sq, r*Math.sin(a)]); }
    poly(ctx, toPx(tr), IV, 2.2, 1.0, false, 0.55*env);
    const hx = cx + r*Math.cos(th)*sq, hy = r*Math.sin(th);
    gdot(ctx, hx, hy, 7, IV, 0.95*env);
    const wEnv = sstep(66.8, 68.6, tl);
    if(wEnv > 0.002){
      const x0 = cx, x1 = lerp(cx, 0.80, ease(seg(tl, 67.2, 73.6)));
      const k = TAU/0.50, w = 2.2;
      const pts = [];
      for(let i=0;i<=160;i++){ const x = x0 + (x1-x0)*i/160; pts.push([x, r*Math.sin(k*(x-x0) - w*tl)]); }
      poly(ctx, toPx(pts), G, 1.9, 0.95, false, 0.95*wEnv*env);
      if(x1 > x0+0.02) poly(ctx, toPx([[x0,0],[x0,hy]]), IV, 1.0, 0.5, false, 0.45*wEnv*env);
    }
  } else {
    const env = sstep(76.6, 78.0, tl);
    const r = 0.185, cx = -0.56;
    const k = TAU/0.46, w = 2.3;
    const th = w*tl;
    poly(ctx, toPx(arcPts(cx, 0, r, 0, TAU, 120)), G, 1.8, 0.9, true, 0.9*env);
    const px1 = cx + r*Math.cos(th), py1 = r*Math.sin(th);
    poly(ctx, toPx([[cx,0],[px1,py1]]), IV, 1.2, 0.6, false, 0.8*env);
    gdot(ctx, px1, py1, 6, IV, 0.95*env);
    gdot(ctx, cx, 0, 4, G, 0.85*env);
    const xEnd = 0.82;
    const pts = [];
    for(let i=0;i<=220;i++){ const x = cx + (xEnd-cx)*i/220; pts.push([x, r*Math.sin(k*(x-cx) - th)]); }
    poly(ctx, toPx(pts), G, 1.9, 0.95, false, 0.95*env);
    for(let j=1;j<=6;j++){ gdot(ctx, cx, py1*j/7, 2.4, C.teal, 0.5*env); }
    const xd = cx + frac(tl*0.30)*(xEnd-cx);
    const yd = r*Math.sin(k*(xd-cx) - th);
    poly(ctx, toPx([[xd,0],[xd,yd]]), C.teal, 1.0, 0.5, false, 0.4*env);
    gdot(ctx, xd, yd, 8, IV, 0.98*env);
    gdot(ctx, xd, yd, 16, G, 0.25*env);
    poly(ctx, toPx([[cx-0.22,0],[xEnd+0.02,0]]), G, 1.0, 0.4, false, 0.22*env);
    sparkleRing(ctx, cx, 0, r*1.36, tl, 16, 0.3*env, G);
  }
}

// ------------------------------------------------------------ INFINITY
function sceneInfinity(ctx, tl, t){
  const G=C.gold, IV=C.ivory, AM=C.amber;
  const rotA = 0.045*tl;
  const ca = Math.cos(rotA), sa = Math.sin(rotA);
  const R2 = p=>[p[0]*ca - p[1]*sa, p[0]*sa + p[1]*ca];
  const closeEnv = 1 - sstep(36.0, 38.6, tl);
  const irrEnv = sstep(36.3, 38.8, tl);
  if(closeEnv > 0.002){
    const N_R = 64;
    for(let k=0;k<N_R;k++){
      const s = k/N_R*TAU;
      const vis = sstep(0, 0.6, tl - (6.0 + k*0.045));
      if(vis <= 0.002) continue;
      const c = R2([0.40*Math.sin(s), 0.24*Math.sin(2*s)]);
      const rho = 0.040 + 0.013*Math.sin(k*2.1);
      poly(ctx, toPx(arcPts(c[0], c[1], rho, 0, TAU, 26)), G, 0.9, 0.45, true, 0.30*vis*closeEnv);
      const ang = tl*(1.1 + 0.5*frac(k*0.37)) + k*1.3;
      gdot(ctx, c[0] + rho*Math.cos(ang), c[1] + rho*Math.sin(ang), 3.0, IV, 0.85*vis*closeEnv);
    }
    const sm = TAU*ease(seg(tl, 1.4, 6.6));
    if(sm > 0.01){
      const n = Math.max(4, Math.ceil(180*sm/TAU));
      const pts = [];
      for(let i=0;i<=n;i++){ const s = sm*i/n; pts.push(R2([0.58*Math.sin(s), 0.35*Math.sin(2*s)])); }
      poly(ctx, toPx(pts), G, 2.0, 1.0, false, closeEnv);
      const hp = R2([0.40*Math.sin(sm), 0.24*Math.sin(2*sm)]);
      gdot(ctx, hp[0], hp[1], 6.5, IV, 0.95*closeEnv);
    }
    if(sm >= TAU - 0.001){
      const sd = frac(tl*0.11)*TAU;
      const dp = R2([0.40*Math.sin(sd), 0.24*Math.sin(2*sd)]);
      gdot(ctx, dp[0], dp[1], 7, IV, 0.95*closeEnv);
      gdot(ctx, dp[0], dp[1], 15, G, 0.22*closeEnv);
    }
  }
  if(irrEnv > 0.002){
    const Wn = lerp(9, 16, seg(tl, 38, 58));
    const NC = 14, SUB = 24;
    const w1 = 0.82, w2 = 0.82*2.8284271;
    const f = tau => [0.60*Math.sin(w1*tau), 0.36*Math.sin(w2*tau + 0.6)];
    for(let c=0;c<NC;c++){
      const t0 = tl - Wn + Wn*c/NC, t1 = tl - Wn + Wn*(c+1)/NC;
      const pts = [];
      for(let i=0;i<=SUB;i++){ pts.push(f(lerp(t0,t1,i/SUB))); }
      const a = Math.pow((c+1)/NC, 1.7)*0.85;
      poly(ctx, toPx(pts), c%2===0 ? G : AM, 1.5, 0.85, false, a*irrEnv);
    }
    const hp = f(tl);
    gdot(ctx, hp[0], hp[1], 8, IV, 0.97*irrEnv);
    gdot(ctx, hp[0], hp[1], 18, G, 0.25*irrEnv);
    const ph = frac(tl/0.9);
    poly(ctx, toPx(arcPts(hp[0], hp[1], 0.02 + 0.10*easeOut(ph), 0, TAU, 30)), IV, 1.2, 0.8, true, (1-ph)*0.45*irrEnv);
  }
}

// ------------------------------------------------------------ MACHINE (collatz canvas part)
function sceneMachine(ctx, tl, t){
  if(tl >= 41.8) return;
  const env = 1 - sstep(40.2, 41.5, tl);
  const N = COLLATZ.length;
  const X = i => lerp(-0.80, 0.78, i/(N-1));
  const Y = v => lerp(-0.32, 0.25, Math.log2(v)/Math.log2(9232));
  const pts = COLLATZ.map((v,i)=>[X(i), Y(v)]);
  for(let k=0;k<=13;k++){ const y = Y(Math.pow(2,k)); poly(ctx, toPx([[-0.82,y],[0.80,y]]), C.gold, 0.8, 0.35, false, 0.07*env); }
  let kf;
  if(tl < 9.4) kf = 0;
  else if(tl < 14.6) kf = lerp(0, 5, ease(seg(tl, 9.4, 14.6)));
  else kf = lerp(5, N-1, ease(seg(tl, 14.6, 25.4)));
  if(kf >= N-1) poly(ctx, toPx(pts), C.gold, 1.4, 0.6, false, 0.28*env);
  if(kf > 0.01){
    const ki = Math.floor(kf), kfr = kf - ki;
    const shown = pts.slice(0, ki+1);
    let hx, hy;
    if(ki < N-1){ hx = lerp(pts[ki][0], pts[ki+1][0], kfr); hy = lerp(pts[ki][1], pts[ki+1][1], kfr); shown.push([hx,hy]); }
    else { hx = pts[N-1][0]; hy = pts[N-1][1]; }
    poly(ctx, toPx(shown), C.gold, 1.8, 0.95, false, env);
    for(let i=0;i<=ki;i++){ gdot(ctx, pts[i][0], pts[i][1], 2.6, C.ivory, 0.7*env); }
    gdot(ctx, hx, hy, 7, C.ivory, 0.96*env);
    gdot(ctx, hx, hy, 15, C.gold, 0.22*env);
    if(tl < 27.5){ const ph = frac(tl*1.2); poly(ctx, toPx(arcPts(hx,hy, 0.012+0.035*ph, 0, TAU, 24)), C.ivory, 1.1, 0.7, true, (1-ph)*0.5*env); }
  }
  const pi = COLLATZ.indexOf(9232);
  const pEnv = fadeIO(tl, 14.5, 19.4, 0.4, 0.8);
  if(pEnv > 0.002 && kf > pi){
    const ph = frac(tl*0.8);
    poly(ctx, toPx(arcPts(pts[pi][0], pts[pi][1], 0.02+0.05*easeOut(ph), 0, TAU, 30)), C.amber, 1.4, 0.9, true, (1-ph)*0.7*pEnv*env);
    gdot(ctx, pts[pi][0], pts[pi][1], 7, C.amber, 0.9*pEnv*env);
  }
  const cEnv = sstep(20.3, 21.6, tl)*env;
  if(cEnv > 0.002 && kf > N-2){
    const ccx = 0.58, ccy = 0.15, cr = 0.058;
    poly(ctx, toPx(arcPts(ccx, ccy, cr, 0, TAU, 40)), C.gold, 1.4, 0.8, true, 0.75*cEnv);
    for(let k=0;k<3;k++){
      const a0 = tl*1.15 + k*TAU/3 + 0.5, a1 = a0 + 1.35;
      poly(ctx, toPx(arcPts(ccx, ccy, cr, a0, a1, 14)), C.ivory, 2.0, 0.9, false, 0.75*cEnv);
      const tip = [ccx + cr*Math.cos(a1), ccy + cr*Math.sin(a1)];
      const dir = a1 + Math.PI/2, hw = 0.016;
      poly(ctx, toPx([tip, [tip[0]+hw*Math.cos(dir+2.5), tip[1]+hw*Math.sin(dir+2.5)], [tip[0]+hw*Math.cos(dir-2.5), tip[1]+hw*Math.sin(dir-2.5)], tip]), C.ivory, 1.6, 0.8, false, 0.75*cEnv);
    }
    const labs = ['۴','۲','۱'];
    for(let k=0;k<3;k++){
      const a = -tl*1.15 + k*TAU/3;
      const px1 = ccx + cr*Math.cos(a), py1 = ccy + cr*Math.sin(a);
      gdot(ctx, px1, py1, 6.5 - k*1.2, k===0 ? C.ivory : C.gold, 0.95*cEnv);
      gtext(ctx, labs[k], CX + (ccx + (cr+0.05)*Math.cos(a))*H, CY - (ccy + (cr+0.05)*Math.sin(a))*H + 8, '600 24px Vazirmatn', C.ivory, { a: 0.7*cEnv });
    }
  }
  if(tl >= 27.3 && kf >= N-1){
    const wvEnv = sstep(27.3, 28.0, tl)*env;
    const p = frac((tl-27.3)*0.22)*(N-1);
    for(let j=0;j<6;j++){
      const idx = p - j*0.8; if(idx < 0) break;
      const i0 = Math.floor(idx), f2 = idx - i0; if(i0 >= N-1) continue;
      const x = lerp(pts[i0][0], pts[i0+1][0], f2), y = lerp(pts[i0][1], pts[i0+1][1], f2);
      gdot(ctx, x, y, 6.5 - j*0.9, j===0 ? C.ivory : C.amber, (j===0?0.95:0.45*(1-j/6))*wvEnv);
    }
  }
}

// ------------------------------------------------------------ SPHERE (stereographic / Riemann)
function sceneSphere(ctx, tl, t){
  const cx = 0, cy = 0.07, R = 0.20, kz = 0.16;
  const a = 0.20*tl;
  const ca = Math.cos(a), sa = Math.sin(a);
  const proj = (X,Y,Z)=>{ const Xr = X*ca + Z*sa, Zr = -X*sa + Z*ca; return [cx + R*Xr, cy - R*Y + kz*R*Zr]; };
  const wireEnv = sstep(0.5, 2.8, tl);
  for(let li=-3; li<=3; li++){
    const la = li*0.245, Y = Math.sin(la), rr = Math.cos(la), pts = [];
    for(let i=0;i<=48;i++){ const th = i/48*TAU; pts.push(proj(rr*Math.cos(th), Y, rr*Math.sin(th))); }
    poly(ctx, toPx(pts), C.gold, 0.9, 0.5, true, 0.20*wireEnv);
  }
  for(let mi=0; mi<8; mi++){
    const ph = mi/8*Math.PI, pts = [];
    for(let i=0;i<=48;i++){ const th = i/48*TAU; pts.push(proj(Math.sin(th)*Math.cos(ph), Math.cos(th), Math.sin(th)*Math.sin(ph))); }
    poly(ctx, toPx(pts), C.gold, 0.9, 0.5, true, 0.15*wireEnv);
  }
  const N = proj(0,1,0);
  const escEnv = fadeIO(tl, 0.9, 7.2, 0.8, 1.0);
  if(escEnv > 0.002){
    const ph = frac((tl-0.9)/5.6);
    const pos = [lerp(0.0, N[0], ease(ph)), lerp(-0.36, N[1], ease(ph))];
    const rr = lerp(0.16, 0.008, ease(ph));
    poly(ctx, toPx(arcPts(pos[0], pos[1], rr, 0, TAU, 48)), C.gold, 2.0, 0.95, true, (1-ph*0.6)*escEnv);
    gdot(ctx, pos[0], pos[1], 5, C.ivory, 0.8*escEnv);
  }
  gdot(ctx, N[0], N[1], 5.5, C.ivory, 0.9*wireEnv);
  gdot(ctx, N[0], N[1], 13, C.gold, 0.25*wireEnv);
  const plY = -0.315, plZ = 0.105;
  const PX = (u,v)=>[u, plY + plZ*v];
  const plEnv = sstep(7.2, 9.2, tl);
  if(plEnv > 0.002){
    for(let i=-5;i<=5;i++){ const u = i*0.15; poly(ctx, toPx([PX(u,-0.42), PX(u,0.42)]), C.gold, 0.8, 0.4, false, 0.14*plEnv); }
    for(let j=-3;j<=3;j++){ const v = j*0.14; poly(ctx, toPx([PX(-0.78,v), PX(0.78,v)]), C.gold, 0.8, 0.4, false, 0.14*plEnv); }
  }
  const inv = (u,v)=>{ const r2 = u*u+v*v; return [2*u/(1+r2), (r2-1)/(1+r2), 2*v/(1+r2)]; };
  const spPt = (u,v)=>{ const p3 = inv(u,v); return proj(p3[0],p3[1],p3[2]); };
  const rayEnv = sstep(7.4, 9.0, tl);
  const walkEnv = sstep(11.4, 12.3, tl)*(1-sstep(21.8, 23.4, tl));
  const mapEnv = sstep(23.1, 24.4, tl)*(1-sstep(34.8, 36.4, tl));
  if(rayEnv > 0.002){
    for(let k=0;k<8;k++){
      const ang = k*Math.PI/4 + 0.3;
      const u = 0.34*Math.cos(ang), v = 0.34*Math.sin(ang);
      const sp = spPt(u,v), pp = PX(u,v);
      poly(ctx, toPx([N, sp, pp]), C.teal, 0.9, 0.5, false, 0.30*rayEnv*(1-0.6*walkEnv));
      gdot(ctx, sp[0], sp[1], 3.6, C.teal, 0.75*rayEnv);
      gdot(ctx, pp[0], pp[1], 3.2, C.teal, 0.75*rayEnv);
    }
  }
  if(walkEnv > 0.002){
    const wk = ease(seg(tl, 11.9, 20.8));
    const u = lerp(-1.9, 1.9, wk), v = 0.16;
    const sp = spPt(u,v), pp = PX(u,v);
    poly(ctx, toPx([N, sp, pp]), C.ivory, 1.3, 0.7, false, 0.7*walkEnv);
    for(let j=1;j<=14;j++){
      const uj = u - Math.sign(u||1)*j*0.11; if(Math.abs(uj) > 2.6) break;
      const q = spPt(uj, v);
      gdot(ctx, q[0], q[1], 3.2, C.gold, (1-j/15)*0.55*walkEnv);
    }
    gdot(ctx, pp[0], pp[1], 7, C.teal, 0.95*walkEnv);
    gdot(ctx, sp[0], sp[1], 7.5, C.ivory, 0.97*walkEnv);
    gdot(ctx, sp[0], sp[1], 16, C.gold, 0.28*walkEnv);
  }
  if(mapEnv > 0.002){
    const lines = [['u',0],['v',0],['u',0.20],['v',0.20],['u',-0.20],['v',-0.20],['u',0.42],['v',0.42],['u',-0.42],['v',-0.42],['u',0.72],['v',0.72],['u',-0.72],['v',-0.72],['u',1.1],['v',1.1],['u',-1.1],['v',-1.1]];
    const kf = seg(tl, 23.4, 32.6)*lines.length;
    for(let ci=0; ci<lines.length; ci++){
      const vv = clamp01(kf - ci); if(vv <= 0.002) continue;
      const kind = lines[ci][0], c = lines[ci][1];
      const pts = [];
      for(let j=0;j<=64;j++){ const psi = lerp(-1.62, 1.62, j/64); const s = Math.tan(psi); const p3 = kind==='u' ? inv(c, s) : inv(s, c); pts.push(proj(p3[0],p3[1],p3[2])); }
      poly(ctx, toPx(pts), ci%2===0 ? C.gold : C.ivory, 1.5, 0.8, false, 0.6*mapEnv*vv);
    }
  }
  const convEnv = fadeIO(tl, 35.3, 44.2, 0.9, 1.6);
  if(convEnv > 0.002){
    for(let k=0;k<14;k++){
      const ph = frac((tl-35.3)/2.9 + k/14 + 0.003);
      const S = [0.42*Math.cos(2.399*k + 0.7), -0.34 + 0.10*Math.sin(2.399*k)];
      const pos = [lerp(S[0], N[0], ease(ph)), lerp(S[1], N[1], ease(ph))];
      const rr = 0.085*(1-ease(ph)) + 0.004;
      const al = Math.pow(Math.sin(Math.PI*ph), 0.8)*0.8*convEnv;
      poly(ctx, toPx(arcPts(pos[0], pos[1], rr, 0, TAU, 30)), k%2===0 ? C.gold : C.teal, 1.5, 0.85, true, al);
    }
  }
  const finEnv = sstep(43.0, 44.6, tl);
  if(finEnv > 0.002){
    const pr = 0.045 + 0.018*Math.sin(tl*1.3);
    poly(ctx, toPx(arcPts(N[0], N[1], pr, 0, TAU, 40)), C.ivory, 1.8, 0.95, true, 0.85*finEnv);
    const a2 = tl*1.6;
    gdot(ctx, N[0] + pr*Math.cos(a2), N[1] + pr*Math.sin(a2), 5.5, C.gold, 0.95*finEnv);
    gdot(ctx, N[0], N[1], 9, C.ivory, 0.9*finEnv);
  }
  for(let i=0;i<40;i++){
    const ph = i*2.399 + tl*0.05, rr = 0.30 + 0.12*frac(i*0.618);
    gdot(ctx, Math.cos(ph)*rr, 0.05 + Math.sin(ph)*rr*0.55, 1.8, C.gold, 0.22*wireEnv*(0.5+0.5*Math.sin(tl+i)));
  }
}

// ------------------------------------------------------------ FIBRES (Hopf fibration)
function sceneFibres(ctx, tl, t){
  const aA = 0.42*tl + (tl>35.7 ? 0.35*Math.pow(tl-35.7, 1.5) : 0);
  const bB = -0.30*tl - (tl>35.7 ? 0.26*Math.pow(tl-35.7, 1.45) : 0);
  const qL = [Math.cos(aA), Math.sin(aA), 0, 0];
  const qR = [Math.cos(bB), 0, Math.sin(bB), 0];
  const sc = 0.27 + 0.035*sstep(38, 56, tl);
  const tilt = -0.50, ct = Math.cos(tilt), st = Math.sin(tilt);
  const envIn = sstep(0.4, 2.4, tl);
  const envOut = 1 - sstep(63.6, 65.9, tl);
  const K = FIB_BASES.length;
  const reveal = seg(tl, 1.6, 13.4)*K;
  for(let k=0;k<K;k++){
    const vis = clamp01(reveal - k - 0.001);
    if(vis <= 0.002) continue;
    const base = FIB_BASES[k];
    const Z = base[2], X = base[0], Y = base[1];
    const psi = Math.atan2(Y, X);
    const ca = Math.sqrt((1+Z)/2), sa = Math.sqrt(Math.max(0,(1-Z)/2));
    let col, al, wd;
    if(k === K-1){ col = C.ivory; al = 0.9*vis*envIn*envOut; wd = 2.0; }
    else if(k%6 === 2){ col = C.teal; al = 0.34*vis*envIn*envOut; wd = 1.3; }
    else if(k%6 === 4){ col = C.coral; al = 0.30*vis*envIn*envOut; wd = 1.3; }
    else { col = (k%3===0) ? C.gold : C.amber; al = 0.58*vis*envIn*envOut; wd = 1.5; }
    const NS = 60;
    let run = [];
    let first = null;
    for(let i=0;i<=NS;i++){
      const th = i/NS*TAU;
      const q0 = [ca*Math.cos(th), ca*Math.sin(th), sa*Math.cos(psi+th), sa*Math.sin(psi+th)];
      const q1 = qmul(qmul(qL, q0), qR);
      const den = 1 + q1[0];
      if(den < 0.16){
        if(run.length > 1) poly(ctx, toPx(run), col, wd, 0.9, false, al);
        run = [];
        continue;
      }
      const X3 = q1[1]/den, Y3 = q1[2]/den, Z3 = q1[3]/den;
      const y2 = Y3*ct - Z3*st;
      const pt = [sc*X3, sc*y2];
      if(i === Math.floor(NS*0.18)) first = pt;
      run.push(pt);
    }
    if(run.length > 1) poly(ctx, toPx(run), col, wd, 0.9, false, al);
    if(first && vis > 0.5) gdot(ctx, first[0], first[1], 3.2, k===K-1 ? C.ivory : col, 0.85*vis*envIn*envOut);
  }
}

// ------------------------------------------------------------ AEON (diamonds + web; GL does the rest)
const WEB_Z = { v: 1 };
function drawWebPhase(ctx, tl){
  const G=C.gold, IV=C.ivory, TLc=C.teal, VI=C.violet;
  const daEnv = sstep(89.6, 91.2, tl)*(1-sstep(93.8, 96.0, tl));
  if(daEnv > 0.002){
    for(let i=0;i<70;i++){
      const h1 = frac(Math.sin(i*12.9898)*43758.5453), h2 = frac(Math.sin(i*78.233)*43758.5453), h3 = frac(Math.sin(i*39.425)*43758.5453);
      const x = (h1-0.5)*1.6 + 0.01*Math.sin(tl*0.3+i), y = (h2-0.5)*0.78 + 0.008*Math.cos(tl*0.25+i*2);
      const tw = 0.5+0.5*Math.sin(tl*(0.6+h3)+i);
      gdot(ctx, x, y, 1.4+1.4*h3, C.red, (0.22+0.25*tw)*daEnv);
    }
  }
  const stEnv = sstep(94.3, 95.0, tl)*(1-sstep(105.6, 107.8, tl));
  if(stEnv > 0.002){
    for(let i=0;i<46;i++){
      const h1 = frac(Math.sin(i*12.9898+4.1)*43758.5453), h2 = frac(Math.sin(i*78.233+1.7)*43758.5453), h3 = frac(Math.sin(i*39.425+9.2)*43758.5453);
      const tOn = 94.65 + h3*2.9;
      if(tl < tOn) continue;
      const age = tl - tOn;
      const x = (h1-0.5)*1.5, y = (h2-0.5)*0.72;
      const col = h3 < 0.25 ? C.blue : (h3 < 0.5 ? C.amber : IV);
      const tw = 0.75+0.25*Math.sin(tl*(1.2+h1*2)+i);
      const ap = sstep(0, 0.25, age);
      gdot(ctx, x, y, 2.6+2.2*h1, col, 0.85*ap*tw*stEnv);
      if(age < 1.3){ const ph = age/1.3; poly(ctx, toPx(arcPts(x,y, 0.012+0.07*easeOut(ph), 0, TAU, 26)), col, 1.2, 0.8, true, (1-ph)*0.7*stEnv); }
    }
  }
  const zs = 1 - 0.40*ease(seg(tl, 104.4, 107.6));
  const webA = 1 - 0.3*seg(tl, 104.4, 107.2);
  for(const f of WEB.fils){
    const v = sstep(98.9 + f.th, 99.0 + f.th + 0.9, tl); if(v <= 0.002) continue;
    poly(ctx, toPx(f.pts.map(p=>[p[0]*zs, p[1]*zs])), TLc, 2.6, 0.8, false, 0.10*v*webA);
    poly(ctx, toPx(f.pts.map(p=>[p[0]*zs, p[1]*zs])), VI, 1.1, 0.5, false, 0.16*v*webA);
  }
  for(const g of WEB.gal){
    const v = sstep(99.3 + g.th, 99.3 + g.th + 0.7, tl); if(v <= 0.002) continue;
    const col = g.c < 0.12 ? TLc : (g.c < 0.20 ? C.coral : (g.c < 0.62 ? C.gold : IV));
    gdot(ctx, g.x*zs, g.y*zs, g.s, col, 0.8*v*webA);
  }
}

function sceneAeon(ctx, tl, t){
  if(tl < 32.0){
    const h = 0.37, w = 0.40;
    const rightEdge = bez([0,-h],[w*0.92,-h*0.5],[w*0.92,h*0.5],[0,h], 44);
    const outline = rightEdge.concat(rightEdge.slice(0,-1).reverse().map(p=>[-p[0], p[1]]));
    const xAt = y=>{
      for(let i=0;i<rightEdge.length-1;i++){ const a = rightEdge[i], b = rightEdge[i+1]; if(y >= a[1] && y <= b[1]){ const f = (y-a[1])/(b[1]-a[1]+1e-9); return lerp(a[0], b[0], f); } }
      return 0;
    };
    const nb = 9;
    const zig = [[0,-h]];
    for(let k=0;k<nb;k++){
      const yb = -h + (k+0.5)*(2*h/nb);
      const dir = (k%2===0) ? 1 : -1;
      zig.push([dir*xAt(yb), yb]);
    }
    zig.push([0,h]);
    const cum = [0];
    for(let i=1;i<zig.length;i++){ cum.push(cum[i-1] + Math.hypot(zig[i][0]-zig[i-1][0], zig[i][1]-zig[i-1][1])); }
    const total = cum[cum.length-1];
    const cut = prog=>{
      const L = prog*total; const out = [zig[0]];
      for(let i=1;i<zig.length;i++){
        if(cum[i] <= L) out.push(zig[i]);
        else { const f = (L-cum[i-1])/(cum[i]-cum[i-1]); out.push([lerp(zig[i-1][0],zig[i][0],f), lerp(zig[i-1][1],zig[i][1],f)]); break; }
      }
      return out;
    };
    const drawDiamond = (cy0, alpha, gridA, zigProg, edgeProg)=>{
      if(alpha <= 0.004) return;
      const off = p=>[p[0], p[1]+cy0];
      if(edgeProg >= 1){
        const pp = toPx(outline.map(off));
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const gy = CY - cy0*H;
        const g = ctx.createRadialGradient(CX, gy, 10, CX, gy, 0.48*H);
        g.addColorStop(0, rgb(C.amber, 0.10*alpha)); g.addColorStop(0.7, rgb(C.amber, 0.045*alpha)); g.addColorStop(1, rgb(C.amber, 0));
        ctx.beginPath(); ctx.moveTo(pp[0][0], pp[0][1]); for(let i=1;i<pp.length;i++) ctx.lineTo(pp[i][0], pp[i][1]); ctx.closePath();
        ctx.fillStyle = g; ctx.fill(); ctx.restore();
      }
      if(gridA > 0.002 && edgeProg >= 1){
        for(let gi=-3; gi<=3; gi++){
          const x0 = gi*0.095, pts = [];
          for(let j=0;j<=36;j++){ const y = lerp(-h*0.985, h*0.985, j/36); const f = Math.pow(Math.max(0,Math.cos(y/h*Math.PI/2)), 0.75); pts.push([x0*f, y+cy0]); }
          poly(ctx, toPx(pts), C.gold, 0.8, 0.4, false, 0.13*gridA*alpha);
        }
        for(const yc of [-0.24,-0.12,0,0.12,0.24]){
          const xw = xAt(yc)*0.96, pts = [];
          for(let j=0;j<=30;j++){ const x = lerp(-xw, xw, j/30); pts.push([x, yc + 0.035*(1-Math.pow(x/xw,2)) + cy0]); }
          poly(ctx, toPx(pts), C.gold, 0.8, 0.4, false, 0.10*gridA*alpha);
        }
      }
      if(edgeProg < 1){
        const n = Math.max(2, Math.ceil(outline.length*edgeProg));
        poly(ctx, toPx(outline.slice(0, n).map(off)), C.gold, 2.2, 1.0, false, alpha);
        const hp = outline[Math.min(n-1, outline.length-1)];
        gdot(ctx, hp[0], hp[1]+cy0, 7, C.ivory, 0.95*alpha);
      } else {
        poly(ctx, toPx(outline.map(off)), C.gold, 2.0, 1.0, true, alpha);
        gdot(ctx, 0, h+cy0, 6, C.ivory, 0.9*alpha);
        gdot(ctx, 0, -h+cy0, 6, C.ivory, 0.9*alpha);
      }
      if(zigProg > 0.001){
        const zp = cut(zigProg).map(off);
        poly(ctx, toPx(zp), C.ivory, 1.8, 0.95, false, 0.9*alpha);
        const hp = zp[zp.length-1];
        gdot(ctx, hp[0], hp[1], 7, C.ivory, 0.97*alpha);
        gdot(ctx, hp[0], hp[1], 15, C.gold, 0.25*alpha);
      }
    };
    const outEnv = 1 - sstep(29.8, 31.6, tl);
    if(tl < 19.6){
      const edgeProg = ease(seg(tl, 0.8, 5.4));
      const gridA = sstep(5.2, 6.8, tl);
      const zigProg = ease(seg(tl, 10.8, 19.4));
      drawDiamond(0, outEnv, gridA, zigProg, edgeProg);
    } else {
      const scroll = ease(seg(tl, 21.2, 30.6))*0.74;
      for(let k=1;k>=-2;k--){
        const cyk = k*0.74 + scroll;
        if(Math.abs(cyk) > 1.14) continue;
        const a = sstep(1.14, 0.76, Math.abs(cyk)) * outEnv;
        drawDiamond(cyk, a, 1, k===0 ? 1 : 0, 1);
      }
      for(let k=0;k>=-2;k--){
        const yj = k*0.74 + scroll + 0.37;
        const fl = Math.exp(-yj*yj/0.0026);
        if(fl < 0.02) continue;
        gdot(ctx, 0, yj, 8, C.ivory, 0.95*fl*outEnv);
        for(let r=0;r<14;r++){
          const ang = r/14*TAU + k;
          const r0 = 0.02+0.03*(1-fl), r1 = r0+0.05+0.06*fl;
          poly(ctx, toPx([[r0*Math.cos(ang), yj+r0*Math.sin(ang)*1.2],[r1*Math.cos(ang), yj+r1*Math.sin(ang)*1.2]]), C.gold, 1.2, 0.8, false, 0.6*fl*outEnv);
        }
      }
    }
  }
  const bEnv = fadeIO(tl, 64.3, 67.6, 0.25, 2.4);
  if(bEnv > 0.002){
    const e = easeOut(seg(tl, 64.3, 66.6));
    for(let k=0;k<48;k++){
      const ang = k/48*TAU + 0.37*k;
      const r0 = 0.04 + 0.50*e*(0.55+0.45*frac(k*0.618));
      const r1 = r0 + 0.06 + 0.12*(1-e);
      poly(ctx, toPx([[r0*Math.cos(ang), r0*Math.sin(ang)],[r1*Math.cos(ang), r1*Math.sin(ang)]]), k%3===0 ? C.ivory : C.gold, 1.6, 0.9, false, bEnv*0.8);
      gdot(ctx, r1*Math.cos(ang), r1*Math.sin(ang), 3.4, C.ivory, bEnv*0.85);
    }
    const ph = seg(tl, 64.3, 66.4);
    poly(ctx, toPx(arcPts(0, 0, 0.05+0.62*easeOut(ph), 0, TAU, 80)), C.ivory, 1.8, 0.9, true, (1-ph)*0.6*bEnv);
  }
  if(tl > 89.4 && tl < 108.6) drawWebPhase(ctx, tl);
}

// ------------------------------------------------------------ MIND
function sceneMind(ctx, tl, t){
  const G=C.gold, IV=C.ivory, TLc=C.teal, VI=C.violet;
  const netA = sstep(0.3, 2.4, tl) * (1 - 0.6*sstep(12.6, 15.8, tl)) * (1 - sstep(21.6, 23.4, tl));
  if(netA > 0.002){
    const br = 1 + 0.018*Math.sin(tl*0.9);
    for(const e of MIND.edges){
      const a = MIND.nodes[e.a], b = MIND.nodes[e.b];
      poly(ctx, toPx([[a[0]*br, a[1]*br],[b[0]*br, b[1]*br]]), e.teal ? TLc : G, 0.9, 0.45, false, 0.16*netA);
      if(tl > 1.2){
        const ph = frac(tl*e.sp + e.ph);
        gdot(ctx, lerp(a[0], b[0], ph)*br, lerp(a[1], b[1], ph)*br, 2.8, e.teal ? TLc : IV, 0.8*netA*Math.sin(Math.PI*ph));
      }
    }
    for(let i=0;i<MIND.nodes.length;i++){
      const n = MIND.nodes[i];
      const tw = 0.6+0.4*Math.sin(tl*1.3 + i*1.7);
      gdot(ctx, n[0]*br, n[1]*br, 3.2+1.2*tw, IV, (0.45+0.4*tw)*netA);
    }
  }
  const eyeEnv = sstep(12.3, 14.0, tl)*(1 - sstep(21.4, 23.2, tl));
  if(eyeEnv > 0.002){
    drawEye(ctx, 0, 0.0, 0.265, 0.135, ease(seg(tl, 12.5, 14.8))*(1-ease(seg(tl, 21.2, 22.9))), tl, eyeEnv);
  }
  const gemEnv = sstep(22.8, 24.4, tl)*(1 - sstep(32.8, 34.3, tl));
  if(gemEnv > 0.002) drawGem(ctx, tl, gemEnv);
  const vesEnv = sstep(23.2, 24.6, tl)*(1 - sstep(33.2, 34.4, tl));
  if(vesEnv > 0.002) drawVesica(ctx, tl, vesEnv);
  const whEnv = sstep(33.8, 35.8, tl)*(1 - sstep(44.8, 46.2, tl));
  if(whEnv > 0.002){
    const rs = 1 - 0.18*seg(tl, 34.5, 45.8);
    for(let arm=0;arm<4;arm++){
      const pts = [];
      for(let j=0;j<=40;j++){ const rr = (0.025 + 0.40*j/40)*rs; const ang = arm*Math.PI/2 + Math.log(rr/0.025+0.001)*2.3 + (tl*0.55)*(1/(0.35+rr*2.2)) + tl*0.12; pts.push([rr*Math.cos(ang), rr*Math.sin(ang)*0.92]); }
      poly(ctx, toPx(pts), arm%2 ? TLc : G, 1.2, 0.5, false, 0.16*whEnv);
    }
    for(const q of WH){
      const rr = (0.025 + 0.40*q.u)*rs;
      const ang = q.arm*Math.PI/2 + Math.log(rr/0.025+0.001)*2.3 + q.jit + (tl*0.55)*(1/(0.35+rr*2.2)) + tl*0.12;
      const col = q.hue < 0.16 ? IV : q.hue < 0.5 ? G : q.hue < 0.8 ? TLc : VI;
      gdot(ctx, rr*Math.cos(ang), rr*Math.sin(ang)*0.92, q.sz*(0.75+0.25*rs), col, 0.62*whEnv*(0.35+0.65*(1-q.u)));
    }
  }
  drawMorphs(ctx, tl);
  const thEnv = sstep(51.0, 52.0, tl)*(1 - sstep(68.2, 70.0, tl));
  if(thEnv > 0.002){
    for(let i=0;i<220;i++){
      const h1 = frac(Math.sin(i*12.9898+2.2)*43758.5453), h2 = frac(Math.sin(i*78.233+7.7)*43758.5453);
      gdot(ctx, (h1-0.5)*1.6, (h2-0.5)*0.74, 1.3, G, 0.22*thEnv);
    }
    const cols = [G, TLc, VI, C.rose];
    for(const q of THOUGHTS){
      const age = tl - q.t0;
      const col = cols[q.c];
      if(age < 0){
        // not yet born: dim waiting star
        gdot(ctx, q.x, q.y, q.sz*0.34, col, 0.26*thEnv);
        continue;
      }
      // born thought lingers as a faint constellation star
      gdot(ctx, q.x, q.y, q.sz*0.42, col, 0.34*thEnv*sstep(0, 0.4, age));
      if(age > q.life) continue;
      const ph = age/q.life;
      for(let j=0;j<9;j++){
        const ag = age - j*0.075; if(ag < 0) break;
        const x = q.x + q.vx*ag + 0.05*Math.sin(ag*1.3+q.ph), y = q.y + q.vy*ag + 0.04*Math.cos(ag*1.1+q.ph);
        gdot(ctx, x, y, (j===0 ? q.sz*1.15 : q.sz*0.6), col, (1-j/9)*(j===0?1:0.5)*Math.pow(Math.sin(Math.PI*ph), 0.8)*thEnv);
      }
    }
  }
  const retEnv = sstep(67.6, 69.6, tl)*(1 - sstep(80.6, 82.0, tl));
  if(retEnv > 0.002){
    const cp = ease(seg(tl, 68.4, 77.8));
    for(const q of RETP){
      const r0 = 0.03 + 0.43*q.u;
      const rr = r0*(1 - cp*0.985);
      const ang = q.a0 + (tl-67.6)*q.w*(0.5 + 2.0*(1-q.u))*0.5;
      const col = q.c < 0.2 ? IV : q.c < 0.6 ? G : TLc;
      gdot(ctx, rr*Math.cos(ang), rr*Math.sin(ang), q.sz, col, 0.55*retEnv*(0.3+0.7*(1-q.u)));
    }
    const prog = ease(seg(tl, 74.6, 78.7));
    if(prog > 0.002){
      const a0 = Math.PI/2, rr = 0.17;
      const pts = arcPts(0, 0, rr, a0, a0 + TAU*prog, Math.max(2, Math.ceil(120*prog)));
      poly(ctx, toPx(pts), G, 2.0, 1.0, false, 0.95*retEnv);
      const ha = a0 + TAU*prog;
      gdot(ctx, rr*Math.cos(ha), rr*Math.sin(ha), 7, IV, 0.97*retEnv);
    }
    if(tl > 78.6){
      const ph = frac((tl-78.6)/1.6);
      poly(ctx, toPx(arcPts(0, 0, 0.17 + 0.14*easeOut(ph), 0, TAU, 60)), IV, 1.5, 0.9, true, (1-ph)*0.6*retEnv);
    }
    gdot(ctx, 0, 0, 10, IV, 0.9*retEnv*seg(tl, 70, 77));
  }
}

// ------------------------------------------------------------ OBSERVER
function sceneObserver(ctx, tl, t){
  const G=C.gold, IV=C.ivory, TLc=C.teal;
  // A: Wheeler's U
  const aEnv = sstep(0.3, 1.0, tl)*(1 - sstep(10.8, 11.9, tl));
  if(aEnv > 0.002){
    const Uc = bez([0.50,0.24],[0.56,-0.42],[-0.56,-0.42],[-0.50,0.24], 140);
    const cum = [0];
    for(let i=1;i<Uc.length;i++) cum.push(cum[i-1]+Math.hypot(Uc[i][0]-Uc[i-1][0], Uc[i][1]-Uc[i-1][1]));
    const tot = cum[cum.length-1];
    const at = s=>{ const L = s*tot; for(let i=1;i<Uc.length;i++){ if(cum[i] >= L){ const f = (L-cum[i-1])/(cum[i]-cum[i-1]+1e-9); return [lerp(Uc[i-1][0],Uc[i][0],f), lerp(Uc[i-1][1],Uc[i][1],f)]; } } return Uc[Uc.length-1]; };
    const prog = ease(seg(tl, 0.7, 5.2));
    poly(ctx, toPx(Uc), G, 1.2, 0.5, false, 0.18*aEnv);
    if(prog > 0.004){
      const n = Math.max(2, Math.ceil(Uc.length*prog));
      poly(ctx, toPx(Uc.slice(0,n)), G, 2.2, 1.0, false, aEnv);
      const hp = at(prog);
      gdot(ctx, hp[0], hp[1], 7, IV, 0.95*aEnv);
      gdot(ctx, hp[0], hp[1], 15, G, 0.25*aEnv);
    }
    const bAge = tl - 0.7;
    if(bAge > 0 && bAge < 2.6){
      const ph = bAge/2.6;
      gdot(ctx, 0.50, 0.24, 12*(1-ph)+4, IV, (1-ph)*0.95*aEnv);
      for(let k=0;k<22;k++){
        const ang = k/22*TAU + 0.2, r0 = 0.02+0.16*easeOut(ph), r1 = r0+0.03+0.05*(1-ph);
        poly(ctx, toPx([[0.50+r0*Math.cos(ang), 0.24+r0*Math.sin(ang)],[0.50+r1*Math.cos(ang), 0.24+r1*Math.sin(ang)]]), G, 1.3, 0.8, false, (1-ph)*0.75*aEnv);
      }
      poly(ctx, toPx(arcPts(0.50,0.24, 0.02+0.20*easeOut(ph), 0, TAU, 40)), IV, 1.3, 0.8, true, (1-ph)*0.5*aEnv);
    }
    if(tl > 1.4){
      for(let k=0;k<14;k++){
        const s = frac(tl*0.085 + k/14);
        const p = at(s);
        gdot(ctx, p[0], p[1], 3.4, k%3===0 ? TLc : IV, 0.8*aEnv*Math.sin(Math.PI*s));
      }
    }
    const eyeOpen = ease(seg(tl, 5.0, 6.4));
    if(eyeOpen > 0.01) drawEye(ctx, -0.50, 0.268, 0.058, 0.032, eyeOpen, tl, aEnv);
    const arrP = ease(seg(tl, 6.8, 10.6));
    if(arrP > 0.004){
      const A2 = bez([-0.46,0.305],[-0.16,0.40],[0.18,0.40],[0.44,0.305], 60);
      const n = Math.max(2, Math.ceil(A2.length*arrP));
      for(let i=0;i<n-1;i+=2){ poly(ctx, toPx([A2[i], A2[Math.min(n-1,i+1)]]), TLc, 1.6, 0.85, false, 0.85*aEnv); }
      gdot(ctx, A2[n-1][0], A2[n-1][1], 6, TLc, 0.9*aEnv);
    }
  }
  // B: double slit
  const bE = sstep(11.3, 12.4, tl)*(1 - sstep(25.4, 26.6, tl));
  if(bE > 0.002){
    const sx = -0.66, bx = -0.20, scx = 0.62;
    const sy1 = 0.085, sy2 = -0.085, slitW = 0.022;
    poly(ctx, toPx([[bx,-0.30],[bx,sy2-slitW]]), G, 2.0, 0.8, false, 0.8*bE);
    poly(ctx, toPx([[bx,sy2+slitW],[bx,sy1-slitW]]), G, 2.0, 0.8, false, 0.8*bE);
    poly(ctx, toPx([[bx,sy1+slitW],[bx,0.30]]), G, 2.0, 0.8, false, 0.8*bE);
    poly(ctx, toPx([[scx,-0.30],[scx,0.30]]), G, 2.4, 0.8, false, 0.8*bE);
    ctx.save(); ctx.beginPath(); { const a = mp(-0.92, 0.32), b = mp(bx, -0.32); ctx.rect(a[0], a[1], b[0]-a[0], b[1]-a[1]); } ctx.clip();
    for(let k=0;k<9;k++){
      const ph = frac((tl-11.6)*0.42 + k/9);
      poly(ctx, toPx(arcPts(sx, 0, ph*0.56, -1.1, 1.1, 30)), IV, 1.5, 0.8, false, (1-ph)*0.5*bE);
    }
    ctx.restore();
    ctx.save(); ctx.beginPath(); { const a = mp(bx, -0.32), b = mp(scx, 0.32); ctx.rect(a[0], a[1], b[0]-a[0], b[1]-a[1]); } ctx.clip();
    for(let k=0;k<10;k++){
      const ph = frac((tl-11.6)*0.42 + k/10);
      for(const sy of [sy1, sy2]) poly(ctx, toPx(arcPts(bx, sy, ph*0.84, -1.3, 1.3, 46)), k%2 ? TLc : G, 1.5, 0.8, false, (1-ph)*0.42*bE);
    }
    ctx.restore();
    const mixT = ease(seg(tl, 21.6, 24.0));
    for(let j=0;j<=90;j++){
      const y = lerp(-0.29, 0.29, j/90);
      const Iint = Math.pow(Math.cos(y*58), 2.0);
      const Iwh = Math.exp(-Math.pow((Math.abs(y)-0.085)/0.022, 2));
      const v = lerp(Iint, Iwh, mixT);
      if(v < 0.03) continue;
      const x0 = scx + 0.022, x1 = x0 + 0.03 + 0.10*v;
      poly(ctx, toPx([[x0, y],[x1, y]]), v > 0.75 ? IV : G, 2.6, 0.9, false, 0.85*v*bE);
    }
    gdot(ctx, sx, 0, 7, IV, 0.95*bE);
    for(let e=0;e<3;e++){
      const ph = frac((tl-11.6)/0.9 + e/3);
      if(ph < 0.30){ const f = ph/0.30; gdot(ctx, lerp(sx, bx, f), 0, 4.5, IV, 0.85*bE*Math.sin(Math.PI*ph/0.30)); }
      else {
        const f = (ph-0.30)/0.70;
        for(const sy of [sy1, sy2]){
          gdot(ctx, lerp(bx, scx, f), lerp(sy, 0.17*Math.sin(e*3.1 + 0.4), f), 4.2, TLc, 0.8*bE*Math.sin(Math.PI*f));
        }
      }
    }
    const det = ease(seg(tl, 21.3, 22.6));
    if(det > 0.003){
      const dx = lerp(0.42, bx+0.16, det);
      drawEye(ctx, dx, 0.0, 0.06, 0.034, det, tl, bE);
      gdot(ctx, dx, 0.0, 10, TLc, 0.4*det*bE);
    }
  }
  // C: entangled pair
  const cE = sstep(26.1, 27.1, tl)*(1 - sstep(34.3, 35.3, tl));
  if(cE > 0.002){
    const sep = ease(seg(tl, 26.5, 30.2))*0.46;
    const th = tl*1.9;
    const tp = [];
    for(let i=0;i<=80;i++){ const f = i/80; tp.push([lerp(-sep, sep, f), 0.018*Math.sin(f*34 - tl*9)*Math.sin(Math.PI*f)]); }
    poly(ctx, toPx(tp), TLc, 1.5, 0.85, false, 0.6*cE);
    const fp = frac(tl*1.9/Math.PI);
    gdot(ctx, lerp(-sep, sep, fp), 0, 5, IV, 0.85*cE*Math.sin(Math.PI*fp));
    for(const sgn of [-1, 1]){
      const px0 = sgn*sep;
      gdot(ctx, px0, 0, 11, sgn<0 ? G : TLc, 0.95*cE);
      gdot(ctx, px0, 0, 5, IV, 0.95*cE);
      const a = th + (sgn<0 ? 0 : Math.PI);
      poly(ctx, toPx([[px0 - 0.085*Math.cos(a), -0.042*Math.sin(a)],[px0 + 0.085*Math.cos(a), 0.042*Math.sin(a)]]), IV, 2.0, 0.9, false, 0.85*cE);
      gdot(ctx, px0 + 0.085*Math.cos(a), 0.042*Math.sin(a), 5, IV, 0.9*cE);
    }
    gtext(ctx, 'آ', CX + (-sep-0.12)*H, CY + 8, '600 30px Vazirmatn', G, { a: 0.6*cE });
    gtext(ctx, 'ب', CX + (sep+0.12)*H, CY + 8, '600 30px Vazirmatn', TLc, { a: 0.6*cE });
  }
  // D: cosmic self-observation loop
  const dE = sstep(34.7, 35.9, tl)*(1 - sstep(48.8, 50.0, tl));
  if(dE > 0.002){
    const r = 0.285, rot = -tl*0.25 + 0.6;
    const arcSpan = TAU - 0.55;
    poly(ctx, toPx(arcPts(0, 0, r, rot, rot + arcSpan, 120)), G, 2.2, 1.0, false, 0.9*dE);
    const tipA = rot + arcSpan;
    poly(ctx, toPx([[r*Math.cos(tipA), r*Math.sin(tipA)], [(r+0.045)*Math.cos(tipA+0.10), (r+0.045)*Math.sin(tipA+0.10)], [(r-0.045)*Math.cos(tipA+0.10), (r-0.045)*Math.sin(tipA+0.10)], [r*Math.cos(tipA), r*Math.sin(tipA)]]), G, 2.0, 0.9, false, 0.9*dE);
    for(let k=0;k<5;k++){
      const f = frac(tl*0.07 + k/5), a = rot + f*arcSpan;
      gdot(ctx, r*Math.cos(a), r*Math.sin(a), 4.5, IV, 0.8*dE*Math.sin(Math.PI*f));
    }
    for(let i=0;i<70;i++){
      const h1 = frac(Math.sin(i*12.9898)*43758.5453), h2 = frac(Math.sin(i*78.233)*43758.5453);
      const rr = 0.04 + 0.20*h1, a = h2*TAU + tl*0.12*(1/(0.3+rr*3));
      gdot(ctx, rr*Math.cos(a), rr*Math.sin(a), 1.6+1.2*h2, i%4===0 ? TLc : G, 0.3*dE*(0.5+0.5*Math.sin(tl+i)));
    }
    drawEye(ctx, r*Math.cos(rot), r*Math.sin(rot), 0.062, 0.034, 1, tl, dE);
    const nMore = Math.floor(seg(tl, 41.3, 45.0)*7);
    for(let k=1;k<=nMore;k++){
      const a = rot + 0.7 + k*0.82;
      const open = clamp01(seg(tl, 41.3 + k*0.45, 42.0 + k*0.45));
      drawEye(ctx, r*0.62*Math.cos(a), r*0.62*Math.sin(a), 0.038, 0.021, open, tl, dE*0.85);
    }
  }
  // E: seeing & seen arise together
  const eE = sstep(49.6, 50.8, tl)*(1 - sstep(62.6, 64.0, tl));
  if(eE > 0.002){
    const r = 0.235;
    const slow = seg(tl, 57.0, 63.5);
    const rotA = 0.9*tl*(1 - 0.85*ease(slow)) + 9.0*ease(slow);
    const half = Math.PI*(1 - 0.06*Math.sin(tl*0.7));
    poly(ctx, toPx(arcPts(0, 0, r, rotA, rotA + half, 70)), G, 2.4, 1.0, false, 0.95*eE);
    poly(ctx, toPx(arcPts(0, 0, r, rotA + Math.PI, rotA + Math.PI + half, 70)), TLc, 2.4, 1.0, false, 0.9*eE);
    gdot(ctx, r*Math.cos(rotA+half), r*Math.sin(rotA+half), 8, IV, 0.97*eE);
    gdot(ctx, r*Math.cos(rotA+Math.PI+half), r*Math.sin(rotA+Math.PI+half), 8, IV, 0.97*eE);
    gdot(ctx, r*Math.cos(rotA), r*Math.sin(rotA), 4, G, 0.85*eE);
    gdot(ctx, r*Math.cos(rotA+Math.PI), r*Math.sin(rotA+Math.PI), 4, TLc, 0.85*eE);
    const settle = ease(seg(tl, 56.0, 62.0));
    if(settle > 0.002){
      poly(ctx, toPx(arcPts(0, 0, r*0.72, 0, TAU*settle, 70)), G, 1.4, 0.7, true, 0.5*eE);
      poly(ctx, toPx(arcPts(0, 0, r*0.50, 0, TAU*settle, 60)), TLc, 1.2, 0.6, true, 0.4*eE);
      gdot(ctx, 0, 0, 8, IV, 0.9*eE*settle);
    }
    sparkleRing(ctx, 0, 0, r*1.35, tl, 22, 0.3*eE, G);
  }
}

// ------------------------------------------------------------ POINT
function scenePoint(ctx, tl, t){
  const G=C.gold, IV=C.ivory, TLc=C.teal;
  const glyphs = [
    { t0: 0.8, t1: 3.2, phi: 2.5, kind: 'reel' },
    { t0: 5.4, t1: 7.4, phi: 0.6, kind: 'circle' },
    { t0: 8.8, t1: 10.3, phi: 3.5, kind: 'line' },
    { t0: 12.2, t1: 14.0, phi: 5.4, kind: 'spiral' },
    { t0: 15.9, t1: 17.4, phi: 1.9, kind: 'eye' },
  ];
  for(const g of glyphs){
    if(tl < g.t0 || tl > g.t1 + 0.35) continue;
    const inP = ease(seg(tl, g.t0, g.t0 + 0.7));
    const mv = ease(seg(tl, g.t0 + 0.45, g.t1));
    const pos = [lerp(0.36*Math.cos(g.phi), 0, mv), lerp(0.36*Math.sin(g.phi)*0.75, 0, mv)];
    const sc = lerp(1, 0.12, mv) * inP;
    const al = inP * (1 - sstep(0.82, 1.0, mv));
    if(al > 0.003){
      if(g.kind === 'reel'){ for(let k=0;k<3;k++){ poly(ctx, toPx(arcPts(pos[0], pos[1], 0.085*sc/(k*0.5+1), 0, TAU, 40)), k%2 ? G : IV, 1.6, 0.85, true, al); } gdot(ctx, pos[0], pos[1], 5*sc, IV, al); }
      else if(g.kind === 'circle'){ poly(ctx, toPx(arcPts(pos[0], pos[1], 0.085*sc, 0, TAU, 48)), G, 1.8, 0.9, true, al); gdot(ctx, pos[0]+0.085*sc, pos[1], 4.5*sc, IV, al); }
      else if(g.kind === 'line'){ poly(ctx, toPx([[pos[0]-0.12*sc, pos[1]],[pos[0]+0.12*sc, pos[1]]]), G, 1.8, 0.9, false, al); gdot(ctx, pos[0]+0.12*sc, pos[1], 4.5*sc, IV, al); }
      else if(g.kind === 'spiral'){ const pts = []; for(let j=0;j<=40;j++){ const a = j/40*TAU*2.2, rr = 0.012+0.072*j/40; pts.push([pos[0]+rr*sc*Math.cos(a+tl), pos[1]+rr*sc*Math.sin(a+tl)]); } poly(ctx, toPx(pts), G, 1.6, 0.85, false, al); }
      else { drawEye(ctx, pos[0], pos[1], 0.085*sc, 0.048*sc, 1, tl, al); }
    }
    const arr = seg(tl, g.t1, g.t1 + 0.35);
    if(arr > 0 && arr < 1) poly(ctx, toPx(arcPts(0, 0, 0.02 + 0.07*easeOut(arr), 0, TAU, 34)), IV, 1.4, 0.85, true, (1-arr)*0.6);
  }
  const outE = fadeIO(tl, 19.4, 30.4, 0.8, 1.4);
  if(outE > 0.002){
    const ex = ease(seg(tl, 20.0, 25.2));
    for(let ring=0; ring<4; ring++){
      const rr0 = 0.13 + 0.10*ring;
      const rr = rr0*(1 + 2.6*ex*(0.7+0.3*ring/3));
      const fade = 1 - sstep(0.55, 1.0, ex)*(ring<2 ? 0.6 : 1);
      for(let k=0;k<44;k++){
        const a = k/44*TAU + tl*0.22*(ring%2?1:-1) + ring*0.7;
        gdot(ctx, rr*Math.cos(a), rr*Math.sin(a), 2.8, ring%2 ? TLc : G, 0.6*outE*fade);
      }
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 100)), G, 1.0, 0.5, true, 0.25*outE*fade);
    }
    if(ex > 0.25 && ex < 1){
      for(let k=0;k<26;k++){
        const a = 0.40 + k*0.021;
        const r0 = 0.30 + 0.5*frac(k*0.37), r1 = r0 + 0.16;
        poly(ctx, toPx([[r0*Math.cos(a), r0*Math.sin(a)],[r1*Math.cos(a), r1*Math.sin(a)]]), G, 1.1, 0.7, false, 0.45*Math.sin(Math.PI*ex));
      }
    }
  }
  const thereX = 0.60, thereY = 0.235;
  const thEnv = sstep(27.6, 29.6, tl)*(1 - sstep(32.4, 33.0, tl));
  if(thEnv > 0.002){
    gdot(ctx, thereX, thereY, 9, IV, 0.95*thEnv);
    gdot(ctx, thereX, thereY, 22, G, 0.30*thEnv);
    const ph = frac((tl-29.6)/1.1);
    if(tl > 29.6 && ph < 0.98) poly(ctx, toPx(arcPts(thereX, thereY, 0.02+0.10*easeOut(ph), 0, TAU, 40)), IV, 1.5, 0.9, true, (1-ph)*0.6*thEnv);
  }
  const trP = ease(seg(tl, 32.6, 37.2));
  if(trP > 0.002 && trP < 1){
    const cp = [0.28, 0.44];
    const bx = (1-trP)*(1-trP)*thereX + 2*(1-trP)*trP*cp[0];
    const by = (1-trP)*(1-trP)*thereY + 2*(1-trP)*trP*cp[1];
    for(let j=1;j<=10;j++){
      const f = Math.max(0, trP - j*0.018);
      const fx = (1-f)*(1-f)*thereX + 2*(1-f)*f*cp[0], fy = (1-f)*(1-f)*thereY + 2*(1-f)*f*cp[1];
      gdot(ctx, fx, fy, 7*(1-j/12), G, 0.45*(1-j/12));
    }
    gdot(ctx, bx, by, 9, IV, 0.97); gdot(ctx, bx, by, 20, G, 0.3);
  }
  const arrP = seg(tl, 37.2, 38.2);
  if(arrP > 0 && arrP < 1) poly(ctx, toPx(arcPts(0, 0, 0.03 + 0.12*easeOut(arrP), 0, TAU, 50)), IV, 1.8, 0.9, true, (1-arrP)*0.75);
  const hzE = fadeIO(tl, 36.4, 41.2, 0.8, 1.0);
  if(hzE > 0.002){
    const c = ease(seg(tl, 36.6, 40.6));
    for(let k=0;k<3;k++){
      const rr = lerp(0.34 + k*0.11, 0.02, c);
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 90)), k%2 ? TLc : G, 1.6, 0.8, true, 0.6*hzE*(1-k*0.2));
    }
  }
  const hereE = fadeIO(tl, 38.8, 41.2, 0.5, 0.9);
  if(hereE > 0.002){
    gdot(ctx, 0, 0, 12, IV, 0.95*hereE); gdot(ctx, 0, 0, 28, G, 0.3*hereE);
  }
  const skyE = fadeIO(tl, 40.8, 51.6, 1.0, 1.6);
  if(skyE > 0.002){
    const c = ease(seg(tl, 42.6, 49.4));
    for(let ring=0; ring<5; ring++){
      const rr = (0.10 + 0.085*ring)*(1 + 2.4*c);
      const fade = 1 - sstep(0.5, 1.0, c)*0.9;
      for(let k=0;k<40;k++){
        const a = k/40*TAU + tl*0.16*(ring%2?1:-1);
        gdot(ctx, rr*Math.cos(a), rr*Math.sin(a), 2.6, ring%2 ? TLc : G, 0.5*skyE*fade);
      }
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 110)), G, 1.0, 0.5, true, 0.22*skyE*fade);
    }
    for(let ring=0; ring<4; ring++){
      const rr = (0.30 - 0.07*ring)*(1 - 0.93*c);
      const fade = 0.3 + 0.7*sstep(0.1, 0.5, c);
      for(let k=0;k<36;k++){
        const a = k/36*TAU - tl*0.2*(ring%2?1:-1);
        gdot(ctx, rr*Math.cos(a), rr*Math.sin(a), 2.2, ring%2 ? G : IV, 0.45*skyE*fade);
      }
    }
  }
}

// ------------------------------------------------------------ LAST
function sceneLast(ctx, tl, t){
  const G=C.gold, IV=C.ivory, TLc=C.teal, AM=C.amber;
  const torEnv = sstep(0.35, 1.7, tl)*(1 - sstep(13.0, 14.4, tl));
  if(torEnv > 0.002){
    const col12 = ease(seg(tl, 12.4, 14.4));
    const sc3 = lerp(1, 0.03, col12);
    const Rmaj = 0.295, rmin = 0.105;
    const yaw = 0.33*tl, tilt = -0.50;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const proj = (x,y,z)=>{ const x1 = x*cyw - z*syw, z1 = x*syw + z*cyw; const y2 = y*ct - z1*st; return [x1*sc3, y2*sc3]; };
    const dimOld = 1 - 0.35*seg(tl, 9.8, 13.0);
    for(let j=0;j<14;j++){
      const th = j/14*TAU + 0.033*tl;
      const pts = [];
      for(let i=0;i<=40;i++){ const ph = i/40*TAU; const rad = Rmaj + rmin*Math.cos(ph); pts.push(proj(rad*Math.cos(th), rad*Math.sin(th), rmin*Math.sin(ph))); }
      poly(ctx, toPx(pts), j%4===0 ? IV : G, j%4===0 ? 1.8 : 1.3, 0.85, true, (j%4===0 ? 0.55 : 0.42)*torEnv*dimOld);
    }
    for(const q of TORUS){
      const th = q.th + 0.033*tl + 0.2*Math.sin(tl*0.4 + q.tw);
      const ph = q.ph + 0.12*tl;
      const rad = Rmaj + rmin*Math.cos(ph);
      const p = proj(rad*Math.cos(th), rad*Math.sin(th), rmin*Math.sin(ph));
      const col = q.c < 0.1 ? TLc : q.c < 0.17 ? C.coral : q.c < 0.7 ? G : IV;
      gdot(ctx, p[0], p[1], q.sz*sc3, col, 0.55*torEnv*dimOld*(0.5+0.5*Math.sin(tl*1.3+q.tw)));
    }
    gdot(ctx, 0, 0, 10*sc3, IV, 0.85*torEnv*dimOld);
  }
  const inE = sstep(30.6, 32.2, tl)*(1 - sstep(44.6, 47.4, tl));
  if(inE > 0.002){
    const grow = ease(seg(tl, 31.2, 36.4));
    const shrink = ease(seg(tl, 37.8, 44.6));
    const scale = (0.04 + 0.96*grow)*(1 - 0.985*shrink);
    for(let i=0;i<LAST_STARS.length;i++){
      const s = LAST_STARS[i];
      const tw = 0.6+0.4*Math.sin(tl*1.2 + i*1.9);
      const col = s.c < 0.15 ? TLc : s.c < 0.3 ? AM : (s.c < 0.8 ? IV : G);
      gdot(ctx, s.x*scale, s.y*scale, s.s*(0.5+0.5*Math.min(1, scale*2)), col, 0.7*tw*inE*Math.min(1, scale*3+0.15));
    }
    if(tl < 37.6){
      const rr = 0.02 + 0.95*grow;
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 160)), G, 2.0, 1.0, true, 0.85*inE*sstep(30.9, 32.2, tl));
    }
    if(tl > 36.9){
      const rr = 0.97*(1 - shrink) + 0.03;
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 160)), G, 2.0, 1.0, true, 0.8*inE);
    }
  }
  const hE = fadeIO(tl, 14.3, 49.6, 1.1, 2.4);
  if(hE > 0.002){
    for(let k=0;k<3;k++){
      const ph = frac((tl-14.3)/3.0 + k/3);
      const rr = 0.035 + 0.24*easeOut(ph);
      poly(ctx, toPx(arcPts(0, 0, rr, 0, TAU, 70)), k===0 ? IV : G, 1.3, 0.8, true, (1-ph)*0.42*hE);
    }
  }
}

const SCENES = { prologue: scenePrologue, circle: sceneCircle, infinity: sceneInfinity, machine: sceneMachine, sphere: sceneSphere, fibres: sceneFibres, aeon: sceneAeon, mind: sceneMind, observer: sceneObserver, point: scenePoint, last: sceneLast };

// ------------------------------------------------------------ GL plans
function orbitCycle(tl, t){ return [2, [-0.8, 0.156, clamp((tl-41.2)*6.2, 0, 70), 1.0], [0.82, 0.323, 0.0656, 0.0]]; }
function orbitEscape(tl, t){ return [2, [-0.2, 0.75, clamp((tl-49.4)*11.0, 0, 64), 1.0], [0.9, 0.2669, -0.3519, 1.0]]; }
function mandel(tl, t){
  const p = seg(tl, 56.2, 95.2);
  const pz = 0.5*p + 0.5*(p*p*(3-2*p));
  const width = 1.25 / Math.pow(10, 4.2*pz);
  const mv = ease(seg(p, 0.0, 0.35));
  const cx = lerp(-0.62, -0.743643887037151, mv);
  const cy = lerp(0.05, 0.13182590420533, mv);
  return [1, [cx, cy, width, 0], [Math.round(160 + 380*pz), 1.0, tl*0.20, 1.0]];
}
function aeonLight(tl, t){
  const fadeP = ease(seg(tl, 31.0, 35.3));
  const bhP = seg(tl, 34.9, 39.8);
  const glowP = 0.95*sstep(39.2, 43.4, tl);
  return [4, [fadeP, bhP, glowP, 1.0], [0.86, 0.20, 0.30, 4.2]];
}
function aeonCosmos(tl, t){
  let R;
  if(tl < 64.5) R = lerp(0.016, 0.030, seg(tl, 63.2, 64.5));
  else if(tl < 67.3) R = 0.030*Math.pow(0.80/0.030, ease(seg(tl, 64.5, 67.3)));
  else if(tl < 75.8) R = 0.80;
  else R = lerp(0.80, 0.275, ease(seg(tl, 75.8, 78.6)));
  let sm;
  if(tl < 67.3) sm = 1;
  else if(tl < 68.9) sm = 1 - ease(seg(tl, 67.3, 68.9));
  else if(tl < 75.4) sm = 0;
  else if(tl < 78.8) sm = ease(seg(tl, 75.4, 78.8));
  else sm = 1;
  const nsc = tl < 75.5 ? lerp(0.95, 1.28, seg(tl, 64.5, 75.5)) : 1.28;
  const clear = 0.34 + 0.38*sstep(tl, 65.2, 68.5) + 0.26*sstep(tl, 75.8, 78.6);
  let shift;
  if(tl < 67.6) shift = 1;
  else if(tl < 70.5) shift = lerp(1, 0.55, ease(seg(tl, 67.6, 70.5)));
  else if(tl < 75.8) shift = 0.55;
  else shift = lerp(0.55, 0.0, ease(seg(tl, 75.8, 78.6)));
  const rings = sstep(tl, 82.8, 84.3);
  const alpha = sstep(63.2, 64.2, tl)*(1 - sstep(88.3, 89.7, tl));
  return [3, [sm, R, clear, rings], [nsc, alpha, shift, tl*0.1]];
}
function glPlanFor(t, mode, ch, tl){
  if(mode === 'card') return { a: [0, [0,1,0,0], [0.5, 0, 0.001, 1]], time: t };
  if(mode === 'title'){
    const fade = sstep(0, 0.9, t);
    const core = 1.12*sstep(0.35, 1.7, t)*(1 + 0.07*Math.sin(t*1.15));
    const ringR = 0.03 + 0.15*ease(seg(t, 0.9, 6.6));
    const ringA = 0.55*sstep(1.0, 2.4, t);
    return { a: [0, [core, 1.0, ringA, 0.85], [0.55, ringR, 0.003, fade]], time: t };
  }
  const id = ch.id;
  const dust = (alpha=0.7)=> ({ a: [0, [0,1,0,0], [alpha, 0, 0.001, 1]], time: t });
  if(id === 'prologue'){
    const core = 1.12*(1 + 0.07*Math.sin(t*1.1));
    const ringR = 0.175 + 0.012*Math.sin(t*0.55);
    return { a: [0, [core, 1.0, 0.42, 0.75], [0.55, ringR, 0.003, 1]], time: t };
  }
  if(id === 'circle' || id === 'infinity' || id === 'sphere' || id === 'fibres') return dust(0.7);
  if(id === 'machine'){
    if(tl < 40.3) return dust(0.7);
    if(tl < 41.9){ return { a: [0,[0,1,0,0],[0.7,0.001,0.001,1]], b: orbitCycle(tl, t), k: ease(seg(tl, 40.3, 41.9)), time: t }; }
    if(tl < 49.2) return { a: orbitCycle(tl, t), time: t };
    if(tl < 50.6){ return { a: orbitCycle(tl, t), b: orbitEscape(tl, t), k: ease(seg(tl, 49.2, 50.6)), time: t }; }
    if(tl < 55.3) return { a: orbitEscape(tl, t), time: t };
    if(tl < 57.6){ return { a: orbitEscape(tl, t), b: mandel(tl, t), k: ease(seg(tl, 55.3, 57.6)), time: t }; }
    if(tl < 97.6) return { a: mandel(tl, t), time: t };
    if(tl < 99.8){ return { a: mandel(tl, t), b: [0,[0,1,0,0],[0.35,0,0.001,1]], k: ease(seg(tl, 97.6, 99.8)), time: t }; }
    return dust(0.35);
  }
  if(id === 'aeon'){
    if(tl < 30.1) return dust(0.65);
    if(tl < 31.7){ return { a: [0,[0,1,0,0],[0.4,0,0.001,1]], b: aeonLight(tl, t), k: ease(seg(tl, 30.1, 31.7)), time: t }; }
    if(tl < 63.2) return { a: aeonLight(tl, t), time: t };
    if(tl < 64.6){ return { a: aeonLight(tl, t), b: aeonCosmos(tl, t), k: ease(seg(tl, 63.2, 64.6)), time: t }; }
    if(tl < 88.4) return { a: aeonCosmos(tl, t), time: t };
    if(tl < 89.9){ return { a: aeonCosmos(tl, t), b: [0,[0,1,0,0],[0.55,0,0.001,1]], k: ease(seg(tl, 88.4, 89.9)), time: t }; }
    return dust(0.55);
  }
  if(id === 'mind'){
    const core = sstep(69.0, 77.0, tl)*0.92;
    const qw = 1 - sstep(80.8, 82.0, tl);
    return { a: [0, [core, 1.0, 0, 0.5], [0.5, 0, 0.001, qw]], time: t };
  }
  if(id === 'observer') return dust(0.6);
  if(id === 'point'){
    let core;
    if(tl < 12) core = 0.82;
    else if(tl < 19.2) core = lerp(0.82, 0.9, seg(tl, 12, 19.2));
    else if(tl < 24) core = 0.85;
    else if(tl < 33) core = lerp(0.85, 0.42, ease(seg(tl, 24, 27)));
    else if(tl < 38.5) core = lerp(0.42, 1.08, ease(seg(tl, 33, 38.5)));
    else if(tl < 41.5) core = 1.08 + 0.42*Math.exp(-Math.pow((tl-39.4)/0.75, 2));
    else if(tl < 47) core = 1.0;
    else if(tl < 50.5) core = lerp(1.0, 0.6, ease(seg(tl, 47, 50.5)));
    else core = lerp(0.6, 0.2, seg(tl, 50.5, 52));
    const ringR = lerp(0.34, 0.02, ease(seg(tl, 36.2, 40.2)));
    const ringA = (tl > 36.2 && tl < 40.4) ? 0.5*Math.pow(Math.sin(Math.PI*seg(tl, 36.2, 40.4)), 0.7) : 0;
    const qw = 1 - 0.55*sstep(50.8, 52, tl);
    return { a: [0, [core, 1.0, ringA, 0.7], [0.5, ringR, 0.004, qw]], time: t };
  }
  if(id === 'last'){
    let core;
    if(tl < 1.3) core = 0.95*ease(seg(tl, 0.05, 1.3));
    else if(tl < 13.2) core = 0.95*(1+0.05*Math.sin(tl));
    else if(tl < 14.8) core = lerp(0.95, 1.22, ease(seg(tl, 13.2, 14.8)));
    else if(tl < 30.2) core = 1.06*(1+0.07*Math.sin(tl*1.05));
    else if(tl < 36.6) core = 0.95*(1+0.05*Math.sin(tl));
    else if(tl < 43.6) core = lerp(0.95, 1.14, ease(seg(tl, 36.6, 43.6)));
    else if(tl < 47.2) core = 1.12*(1+0.06*Math.sin(tl*0.9));
    else core = lerp(1.1, 0.0, ease(seg(tl, 47.2, 49.8)));
    const ringA = 0.34*sstep(14.5, 16.2, tl)*(1 - sstep(46.0, 48.2, tl));
    const ringR = 0.075 + 0.015*Math.sin(tl*0.85 + 1.0);
    const qw = 1 - sstep(49.0, 50.0, tl);
    return { a: [0, [core, 1.0, ringA, 0.6], [0.45*(1-sstep(47.5,49.7,tl)), ringR, 0.0035, qw]], time: t };
  }
  return dust(0.6);
}

// ------------------------------------------------------------ HUD / captions / cards / title
const HUD_EQ = {
  prologue: '۰ ↦ ∞ ↦ ۰', circle: 'π ≈ ۳٫۱۴۱۵۹۲۶۵۳۵۸۹', infinity: 'x = sin t ، y = sin 2t',
  machine: 'z ↦ z² + c', sphere: 'z ↦ z² + c ، ∞ ↦ ∞', fibres: 'S¹ ↪ S³ → S²',
  aeon: 'ds² = ۰', mind: 'E = mc²', observer: 'ψ = α|۱⟩ + β|۲⟩', point: 'r ↦ R² ∕ r', last: '∞ ↦ ۰'
};

function drawHUD(ctx, ch, tl, t){
  const env = sstep(0.15, 1.1, tl);
  if(env <= 0.002) return;
  ctx.save();
  let g = ctx.createLinearGradient(0, H-260, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.50)');
  ctx.fillStyle = g; ctx.fillRect(0, H-260, W, 260);
  g = ctx.createLinearGradient(0, 0, 0, 150);
  g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 150);
  const vg = ctx.createRadialGradient(CX, CY, H*0.42, CX, CY, H*0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = env;
  // top-left
  ctx.save();
  ctx.translate(70, 62); ctx.rotate(Math.PI/4);
  ctx.fillStyle = rgb(C.gold, 0.95); ctx.fillRect(-5, -5, 10, 10);
  ctx.restore();
  ctx.direction = 'rtl'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '500 25px Vazirmatn'; ctx.fillStyle = rgb(C.ivory, 0.86);
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
  ctx.fillText(TL.title_fa, 92, 71);
  ctx.font = '300 19px Vazirmatn'; ctx.fillStyle = rgb(C.gold, 0.72);
  ctx.fillText(ch.num_fa + ' · ' + ch.title_fa, 92, 103);
  // top-right
  ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.font = '300 19px Vazirmatn'; ctx.fillStyle = rgb(C.ivory, 0.36);
  ctx.fillText(TL.subtitle_fa, W-64, 70);
  ctx.restore();
  // bottom-left equation
  ctx.save();
  ctx.globalAlpha = env*0.85;
  ctx.save();
  ctx.translate(70, H-52); ctx.rotate(Math.PI/4); ctx.fillStyle = rgb(C.gold, 0.8); ctx.fillRect(-4, -4, 8, 8);
  ctx.restore();
  ctx.font = '400 23px Vazirmatn'; ctx.direction = 'ltr'; ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 8;
  ctx.fillStyle = rgb(C.gold, 0.82);
  ctx.fillText(HUD_EQ[ch.id] || '', 90, H-44);
  ctx.restore();
  // bottom-right ring + timecode
  ctx.save();
  ctx.globalAlpha = env;
  const rx = W-92, ry = H-82, rr = 21;
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(rx, ry, rr, 0, TAU); ctx.stroke();
  const pr = clamp01(t / TL.total);
  ctx.strokeStyle = rgb(C.gold, 0.95); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(rx, ry, rr, -Math.PI/2, -Math.PI/2 + TAU*pr); ctx.stroke();
  const ha = -Math.PI/2 + TAU*pr;
  ctx.fillStyle = rgb(C.ivory, 0.95); ctx.beginPath(); ctx.arc(rx + rr*Math.cos(ha), ry + rr*Math.sin(ha), 3.4, 0, TAU); ctx.fill();
  const tt = Math.max(0, Math.floor(t));
  const tc = faDigits(String(Math.floor(tt/60)).padStart(2,'0') + ':' + String(tt%60).padStart(2,'0'));
  const tot = Math.floor(TL.total);
  const tcT = faDigits(String(Math.floor(tot/60)).padStart(2,'0') + ':' + String(tot%60).padStart(2,'0'));
  ctx.font = '600 21px Vazirmatn'; ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 8;
  ctx.fillStyle = rgb(C.ivory, 0.88);
  ctx.fillText(tc, rx - 42, ry - 1);
  ctx.font = '300 16px Vazirmatn'; ctx.fillStyle = rgb(C.ivory, 0.42);
  ctx.fillText('از ' + tcT, rx - 42, ry + 23);
  ctx.restore();
}

function drawCaption(ctx, ch, tl, t){
  for(const ln of ch.lines){
    const a = (typeof ln.abs === 'number') ? (ln.abs - ch.start) : ln.t;
    if(tl < a - 0.05 || tl > a + ln.dur + 0.6) continue;
    const env = sstep(a, a + 0.24, tl) * (1 - sstep(a + ln.dur + 0.10, a + ln.dur + 0.42, tl));
    if(env <= 0.002) continue;
    ctx.save();
    ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '500 37px Vazirmatn';
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 2;
    ctx.fillStyle = rgb(C.ivory, 0.97*env);
    const maxW = 1440;
    let lines = [ln.text];
    if(ctx.measureText(ln.text).width > maxW){
      const words = ln.text.split(' ');
      let best = null, bestDiff = 1e9;
      for(let i=1;i<words.length;i++){
        const l1 = words.slice(0,i).join(' '), l2 = words.slice(i).join(' ');
        const w1 = ctx.measureText(l1).width, w2 = ctx.measureText(l2).width;
        if(Math.max(w1,w2) <= maxW + 40){ const diff = Math.abs(w1-w2); if(diff < bestDiff){ bestDiff = diff; best = [l1, l2]; } }
      }
      if(best) lines = best;
    }
    const baseY = H - 104;
    if(lines.length === 1) ctx.fillText(lines[0], CX, baseY);
    else { ctx.fillText(lines[0], CX, baseY - 48); ctx.fillText(lines[1], CX, baseY); }
    if(ln.note){
      const nEnv = sstep(a + ln.dur*0.30, a + ln.dur*0.30 + 0.5, tl) * (1 - sstep(a + ln.dur + 0.75, a + ln.dur + 1.25, tl));
      if(nEnv > 0.002){
        ctx.font = '300 22px Vazirmatn';
        ctx.fillStyle = rgb(C.gold, 0.64*nEnv);
        ctx.shadowBlur = 10;
        ctx.fillText(ln.note, CX, H - 52);
      }
    }
    ctx.restore();
  }
}

function drawCard(ctx, ch, cd){
  const D = TL.card_sec;
  const env = sstep(0.05, 0.7, cd)*(1 - sstep(D-0.65, D-0.02, cd));
  ctx.save();
  ctx.fillStyle = `rgba(2,2,5,${0.62*env})`; ctx.fillRect(0, 0, W, H);
  const vg = ctx.createRadialGradient(CX, CY, 40, CX, CY, H*0.85);
  vg.addColorStop(0, `rgba(24,16,7,${0.35*env})`); vg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  if(env <= 0.002) return;
  const k = ease(seg(cd, 0.05, 0.9));
  const rise = (1-k)*16;
  gtext(ctx, ch.num_fa, CX, CY - 128 + rise, '400 36px Vazirmatn', C.gold, { a: 0.9*env, ls: 2 });
  gtext(ctx, ch.title_fa, CX, CY + 44 + rise, '800 150px Vazirmatn', C.ivory, { a: env, glow: 0.8, ls: -1 });
  const hw = 0.11*H*k;
  poly(ctx, toPx([[-0.11*k, -0.095],[0.11*k, -0.095]]), C.gold, 1.6, 0.9, false, 0.85*env);
  gdot(ctx, 0, -0.095, 5, C.ivory, 0.85*env);
  gtext(ctx, ch.sub_fa, CX, CY + 0.142*H + 20 + rise, '300 36px Vazirmatn', C.ivory, { a: 0.68*env });
  gtext(ctx, ch.title_en, CX, CY + 0.142*H + 74 + rise, '300 19px Vazirmatn', C.gold, { a: 0.42*env, ls: 7, dir: 'ltr' });
}

function drawTitle(ctx, t){
  const env = sstep(1.0, 2.3, t)*(1 - sstep(5.7, 6.85, t));
  if(env <= 0.002) return;
  // vignette for legibility
  ctx.save();
  const vg = ctx.createRadialGradient(CX, CY, H*0.42, CX, CY, H*0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.40)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  const rise = (1-ease(seg(t, 1.0, 2.6)))*14;
  gtext(ctx, 'هومینا کالکشن تقدیم می‌کند', CX, CY + 185 + rise, '400 30px Vazirmatn', C.gold, { a: 0.85*env, ls: 1 });
  gtext(ctx, TL.title_fa, CX, CY + 315 + rise, '800 128px Vazirmatn', C.ivory, { a: env, glow: 0.7, ls: -1 });
  poly(ctx, toPx([[-0.11*ease(seg(t,1.4,2.8)), -0.165],[0.11*ease(seg(t,1.4,2.8)), -0.165]]), C.gold, 1.6, 0.9, false, 0.8*env);
  gdot(ctx, 0, -0.165, 5, C.ivory, 0.8*env);
  gtext(ctx, TL.subtitle_fa, CX, CY + 420 + rise, '300 34px Vazirmatn', C.ivory, { a: 0.72*env });
  gtext(ctx, TL.title_en, CX, CY + 470 + rise, '300 20px Vazirmatn', C.gold, { a: 0.42*env, ls: 8, dir: 'ltr' });
}

function drawFadeEnds(ctx, t){
  const fin = 1 - sstep(0.0, 0.8, t);
  const fout = sstep(TL.total - 1.4, TL.total - 0.05, t);
  const a = Math.max(fin, fout);
  if(a > 0.003){ ctx.save(); ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

// ------------------------------------------------------------ frame renderer
function findSegment(t){
  if(t < TL.title_sec) return { mode: 'title', ch: null, tl: t };
  for(const c of TL.cards){
    if(t >= c.start && t < c.start + TL.card_sec){
      let ch = null; for(const k of TL.chapters){ if(k.id === c.chapter){ ch = k; break; } }
      return { mode: 'card', ch, tl: t - c.start };
    }
  }
  for(const c of TL.chapters){
    if(t >= c.start && t < c.start + c.dur) return { mode: 'chapter', ch: c, tl: t - c.start };
  }
  return { mode: 'card', ch: TL.chapters[TL.chapters.length-1], tl: TL.card_sec*0.5 };
}

// ------------------------------------------------------------ pro camera + atmosphere
const CAM_P = 13.0;
const _camKeys = new Map();
function camKey(k){
  let v = _camKeys.get(k);
  if(!v){
    const r = mulberry((Math.imul(k, 2654435761) ^ 0x9e3779b9) >>> 0);
    const pick = (lo, hi)=> lo + (hi-lo)*r();
    v = { dz: pick(-0.10, 0.13), rot: pick(-0.040, 0.040), vx: pick(-155, 155), vy: pick(-95, 95) };
    if(k % 2 === 0) v.dz = pick(0.02, 0.14); else v.dz = pick(-0.11, 0.0);
    _camKeys.set(k, v);
  }
  return v;
}
function cr(p0, p1, p2, p3, u){
  const u2 = u*u, u3 = u2*u;
  return 0.5*((2*p1) + (-p0+p2)*u + (2*p0-5*p1+4*p2-p3)*u2 + (-p0+3*p1-3*p2+p3)*u3);
}
function cameraAt(t){
  const k = Math.floor(t / CAM_P);
  const u = (t - k*CAM_P) / CAM_P;
  const a = camKey(k-1), b = camKey(k), c = camKey(k+1), d = camKey(k+2);
  const uu = lerp(u, u*u*u*(u*(u*6-15)+30), 0.35);
  let z = 1.15 + cr(a.dz, b.dz, c.dz, d.dz, uu);
  let rot = cr(a.rot, b.rot, c.rot, d.rot, uu);
  let vx = cr(a.vx, b.vx, c.vx, d.vx, uu);
  let vy = cr(a.vy, b.vy, c.vy, d.vy, uu);
  z += 0.005*Math.sin(t*0.53) + 0.003*Math.sin(t*1.21 + 0.7);
  rot += 0.0018*Math.sin(t*0.41 + 1.1) + 0.0007*Math.sin(t*1.9);
  vx += 5.0*Math.sin(t*0.37) + 2.2*Math.sin(t*1.13 + 2.0);
  vy += 4.0*Math.cos(t*0.31) + 1.8*Math.sin(t*0.97 + 0.5);
  z = clamp(z, 1.03, 1.38);
  rot = clamp(rot, -0.07, 0.07);
  vx = clamp(vx, -230, 230);
  vy = clamp(vy, -145, 145);
  return { z, rot, vx, vy };
}
function applyCamera(ctx, cam){
  const c = Math.abs(Math.cos(cam.rot)), s = Math.abs(Math.sin(cam.rot));
  const m = 8;
  const zX = ((W*0.5)*c + (H*0.5)*s) / Math.max(10, CX - m - Math.abs(cam.vx));
  const zY = ((W*0.5)*s + (H*0.5)*c) / Math.max(10, CY - m - Math.abs(cam.vy));
  const z = Math.max(cam.z, zX, zY);
  ctx.translate(CX, CY);
  ctx.rotate(cam.rot);
  ctx.scale(z, z);
  ctx.translate(-(CX + cam.vx), -(CY + cam.vy));
  return z;
}

const BOKEH = (function(){
  const r = mulberry(90210), arr = [];
  for(let i=0;i<22;i++) arr.push({ x: r()*2200-140, y: r()*1300-110, rad: 18+r()*52, sp: 6+r()*16, ph: r()*TAU, col: i%3===0 ? C.gold : (i%3===1 ? C.ivory : C.amber), a: 0.025+r()*0.05, depth: 0.6+r()*1.4 });
  return arr;
})();
function drawBokeh(ctx, t, cam){
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for(const b of BOKEH){
    const x = ((b.x + t*b.sp - cam.vx*b.depth*1.6) % 2300 + 2300) % 2300 - 190;
    const y = ((b.y + t*b.sp*0.35 - cam.vy*b.depth*1.6) % 1360 + 1360) % 1360 - 140;
    const tw = 0.65 + 0.35*Math.sin(t*0.8 + b.ph);
    const r = b.rad;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = b.a * tw;
    g.addColorStop(0, rgb(b.col, a*0.55));
    g.addColorStop(0.72, rgb(b.col, a));
    g.addColorStop(0.88, rgb(b.col, a*0.8));
    g.addColorStop(1, rgb(b.col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function renderAt(t){
  t = clamp(t, 0, TL.total - 1/30);
  const sg = findSegment(t);
  const cam = cameraAt(t);
  CUR_PAR = [-cam.vx / H * 0.55, cam.vy / H * 0.55];
  const plan = glPlanFor(t, sg.mode, sg.ch, sg.tl);
  glDraw(plan);

  wictx.setTransform(1,0,0,1,0,0);
  wictx.globalAlpha = 1; wictx.globalCompositeOperation = 'source-over'; wictx.filter = 'none';
  wictx.clearRect(0, 0, W, H);
  if(sg.mode === 'chapter'){
    const sc = SCENES[sg.ch.id];
    if(sc){ wictx.save(); sc(wictx, sg.tl, t); wictx.restore(); }
  }

  uictx.setTransform(1,0,0,1,0,0);
  uictx.globalAlpha = 1; uictx.globalCompositeOperation = 'source-over'; uictx.filter = 'none';
  uictx.clearRect(0, 0, W, H);
  if(sg.mode === 'chapter'){
    drawBokeh(uictx, t, cam);
    uictx.save(); drawHUD(uictx, sg.ch, sg.tl, t); uictx.restore();
    uictx.save(); drawCaption(uictx, sg.ch, sg.tl, t); uictx.restore();
  } else if(sg.mode === 'title'){
    drawBokeh(uictx, t, cam);
    uictx.save(); drawTitle(uictx, t); uictx.restore();
  } else {
    drawBokeh(uictx, t, cam);
    uictx.save(); drawCard(uictx, sg.ch, sg.tl); uictx.restore();
  }
  uictx.save(); drawFadeEnds(uictx, t); uictx.restore();

  octx.setTransform(OS, 0, 0, OS, 0, 0);
  octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1; octx.filter = 'none';
  octx.fillStyle = '#000'; octx.fillRect(0, 0, W, H);
  octx.imageSmoothingEnabled = true; octx.imageSmoothingQuality = 'high';
  octx.save();
  applyCamera(octx, cam);
  if(plan.b){
    octx.globalAlpha = 1 - plan.k; octx.drawImage(snap, 0, 0, W, H);
    octx.globalAlpha = plan.k; octx.drawImage(glc, 0, 0, W, H);
    octx.globalAlpha = 1;
  } else {
    octx.drawImage(glc, 0, 0, W, H);
  }
  octx.drawImage(wic, 0, 0, W, H);
  octx.restore();
  octx.setTransform(OS, 0, 0, OS, 0, 0);
  octx.drawImage(uic, 0, 0, W, H);
  return outc.toDataURL('image/jpeg', 0.94);
}
function renderStillAt(t){
  renderAt(t);
  return outc.toDataURL('image/png');
}

// ------------------------------------------------------------ init
window.renderAt = renderAt;
window.cameraAt = cameraAt;
window.renderStillAt = renderStillAt;
window.TL_TOTAL = TL.total;
window.ready = false; window.readyError = null;

(function init(){
  const fw = ['300','400','500','600','700','800'];
  Promise.all(fw.map(w => document.fonts.load(`${w} 40px Vazirmatn`, 'نقطهٔ در بینهایت ۰۱۲۳۴۵۶۷۸۹').catch(()=>null)))
    .then(()=> initGL())
    .then(()=>{ window.ready = true; })
    .catch(e=>{ window.readyError = String(e && e.stack || e); });
})();

})();
