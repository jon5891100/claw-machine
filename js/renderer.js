/* WebGL2 繪圖：不使用任何外部函式庫，離線也能跑 */
'use strict';

const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  },
  look(e, c) {
    let z = norm3([e[0] - c[0], e[1] - c[1], e[2] - c[2]]);
    const x = norm3([z[2], 0, -z[0]]);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const d = a => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
  },
  ts(x, y, z, sx, sy, sz) { return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]); },
  tr(x, y, z, q) {
    const a = qAxis(q, 0), b = qAxis(q, 1), c = qAxis(q, 2);
    return new Float32Array([a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, x, y, z, 1]);
  },
  seg(a, b, r) { // 以兩端點擺放圓柱
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1e-6, u = d.map(v => v / l);
    const h = Math.abs(u[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const x = norm3([h[1] * u[2] - h[2] * u[1], h[2] * u[0] - h[0] * u[2], h[0] * u[1] - h[1] * u[0]]);
    const z = [x[1] * u[2] - x[2] * u[1], x[2] * u[0] - x[0] * u[2], x[0] * u[1] - x[1] * u[0]];
    return new Float32Array([x[0] * r, x[1] * r, x[2] * r, 0, d[0], d[1], d[2], 0, z[0] * r, z[1] * r, z[2] * r, 0,
      (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1]);
  },
};
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function hexRgb(h) { return [1, 3, 5].map(i => Math.pow(parseInt(h.substr(i, 2), 16) / 255, 2.2)); }

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 t;
uniform mat4 V, M; out vec3 N, W; out vec2 T;
void main(){ mat3 m = mat3(M); vec4 w = M*vec4(p,1.);
 N = m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))); W = w.xyz; T = t; gl_Position = V*w; }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 N, W; in vec2 T; out vec4 o;
uniform vec4 C; uniform vec3 E; uniform float glow, spec, useTex; uniform sampler2D tex; uniform sampler2DShadow sh; uniform mat4 S;
void main(){
 vec4 c = C;
 if(useTex>.5){ vec4 x = texture(tex,T); c = vec4(mix(c.rgb, pow(x.rgb,vec3(2.2)), x.a), max(c.a, x.a)); }
 vec3 n = normalize(N), v = normalize(E-W); if(dot(n,v)<0.) n=-n;
 vec4 s = S*vec4(W + n*.03,1.); vec3 q = s.xyz*.5+.5; float l = 0.;
 for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) l += texture(sh, vec3(q.xy+vec2(i,j)*.0022, q.z-.003));
 l /= 9.; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) l = 1.;
 float top = max(n.y,0.)*l, key = max(dot(n,normalize(vec3(.35,.55,.8))),0.);
 vec3 amb = mix(vec3(.30,.25,.22), vec3(.52,.56,.60), n.y*.5+.5);
 vec3 r = c.rgb*(amb*(.62+.38*l) + vec3(1.,.96,.88)*top*.62 + vec3(1.,.97,.93)*key*.42);
 vec3 h = normalize(v+normalize(vec3(.2,1.,.6))); r += spec*pow(max(dot(n,h),0.),48.)*(.4+.6*l);
 r += c.rgb*pow(1.-max(dot(n,v),0.),3.)*.22;
 r = mix(r, c.rgb, glow);
 o = vec4(pow(clamp(r,0.,1.),vec3(1./2.2)), c.a);
}`;
const FS0 = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.az = 0; this.azTo = 0; this.pitch = 0.3;
    this.icons = new Map(); this.cache = new Map(); this.thumbs = new Map(); this.theme = THEMES.classic;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) throw new Error('webgl2');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.cache.clear(); this.nameTex = null; this.init(); this.setName(this.name); });
    this.init();
  }
  init() {
    const gl = this.gl;
    this.main = this.program(VS, FS); this.depth = this.program(VS, FS0);
    this.box = this.mesh(this.geoBox()); this.sph = this.mesh(this.geoSphere(28, 18)); this.cyl = this.mesh(this.geoCyl(18));
    this.shTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // 光從正上方打下，影子位置就是爪子的落點
    this.S = new Float32Array([1 / 3.4, 0, 0, 0, 0, 0, -2 / 8.6, 0, 0, -1 / 2.9, 0, 0, 0, 0, 2 * 7 / 8.6 - 1, 1]);
    this.glass = this.texture(this.paintGlass());
    this.wall = this.floorTex = null; this.setTheme(this.theme);
  }
  setTheme(t) {
    this.theme = t;
    for (const x of [this.wall, this.floorTex]) if (x) this.gl.deleteTexture(x);
    this.wall = this.texture(t.wall === 'gym' ? this.paintGym() : this.paintWall());
    this.floorTex = this.texture(t.floor === 'wood' ? this.paintWood() : this.paintFloor());
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    const u = {};
    for (const n of ['V', 'M', 'C', 'E', 'glow', 'spec', 'useTex', 'tex', 'sh', 'S']) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  mesh(g) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.v), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: g.i.length };
  }
  geoBox() {
    const v = [], idx = [];
    const F = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
      [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
    F.forEach(([n, a, b], f) => {
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        v.push(...[0, 1, 2].map(k => (n[k] + a[k] * s + b[k] * t) / 2), ...n, (s + 1) / 2, (1 - t) / 2);
      idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
    });
    return { v, i: idx };
  }
  geoSphere(a, b) {
    const v = [], idx = [];
    for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) {
      const u = i / a, w = j / b, t = (u - 0.5) * Math.PI * 2, f = w * Math.PI;
      const n = [Math.sin(f) * Math.sin(t), Math.cos(f), Math.sin(f) * Math.cos(t)];
      v.push(...n, ...n, u, w);
    }
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const k = j * (a + 1) + i; idx.push(k, k + 1, k + a + 1, k + 1, k + a + 2, k + a + 1); }
    return { v, i: idx };
  }
  geoCyl(a) {
    const v = [], idx = [];
    for (let i = 0; i <= a; i++) {
      const t = i / a * Math.PI * 2, x = Math.cos(t), z = Math.sin(t);
      v.push(x, -0.5, z, x, 0, z, i / a, 1, x, 0.5, z, x, 0, z, i / a, 0);
      if (i < a) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    for (const y of [-0.5, 0.5]) {
      const c = v.length / 8; v.push(0, y, 0, 0, Math.sign(y), 0, 0.5, 0.5);
      for (let i = 0; i <= a; i++) { const t = i / a * Math.PI * 2; v.push(Math.cos(t), y, Math.sin(t), 0, Math.sign(y), 0, 0.5, 0.5); }
      for (let i = 0; i < a; i++) idx.push(c, c + 1 + i, c + 2 + i);
    }
    return { v, i: idx };
  }

  /* ---------- 貼圖 ---------- */
  texture(cv) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }
  canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  paintWall() {
    const [c, g] = this.canvas(512, 512);
    g.fillStyle = '#ffe9b0'; g.fillRect(0, 0, 512, 512);
    g.translate(256, 300);
    for (let i = 0; i < 24; i += 2) { g.fillStyle = '#ffd666'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 520, i * Math.PI / 12, (i + 1) * Math.PI / 12); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#ff6f5c';
    for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(i * 46 + 3, 0, 23, 0, 7); g.fill(); }
    return c;
  }
  paintGym() { // 體育館背景：看台光束與籃框
    const [c, g] = this.canvas(512, 512);
    g.fillStyle = '#f0c48a'; g.fillRect(0, 0, 512, 512);
    g.translate(256, 190);
    for (let i = 0; i < 24; i += 2) { g.fillStyle = '#e6ae6b'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 520, i * Math.PI / 12, (i + 1) * Math.PI / 12); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#b81d2b'; g.fillRect(0, 0, 512, 34); g.fillStyle = '#1f1a1a'; g.fillRect(0, 34, 512, 8);
    g.fillStyle = '#5b4a42'; g.fillRect(248, 42, 16, 40);
    g.fillStyle = '#fffaf0'; g.strokeStyle = '#1f1a1a'; g.lineWidth = 7; g.beginPath(); g.roundRect(166, 74, 180, 122, 6); g.fill(); g.stroke();
    g.strokeStyle = '#b81d2b'; g.lineWidth = 6; g.strokeRect(222, 122, 68, 50);
    g.strokeStyle = '#fffaf0'; g.lineWidth = 4;
    for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(214 + i * 14, 192); g.lineTo(226 + i * 10, 262); g.stroke(); g.beginPath(); g.moveTo(214 + i * 14, 192); g.lineTo(226 + (6 - i) * 10, 262); g.stroke(); }
    g.strokeStyle = '#e2571e'; g.lineWidth = 9; g.beginPath(); g.ellipse(256, 192, 46, 11, 0, 0, 7); g.stroke();
    return c;
  }
  paintWood() {
    const [c, g] = this.canvas(512, 512), tone = ['#e2a865', '#dba05c', '#e8b274', '#d99b57'];
    for (let i = 0; i < 16; i++) for (let j = -1; j < 4; j++) { g.fillStyle = tone[(i * 5 + j * 3 + 8) % 4]; g.fillRect(i * 32, j * 170 + (i % 3) * 56, 31, 169); g.fillStyle = '#c08443'; g.fillRect(i * 32 + 31, 0, 1, 512); }
    return c;
  }
  paintFloor() {
    const [c, g] = this.canvas(256, 256);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#fff4d9' : '#a8ded6'; g.fillRect(i * 32, j * 32, 32, 32); }
    return c;
  }
  paintGlass() {
    const [c, g] = this.canvas(256, 256);
    g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,.09)';
    for (const [x, w] of [[30, 34], [76, 10]]) { g.beginPath(); g.moveTo(x + 90, 0); g.lineTo(x + 90 + w, 0); g.lineTo(x + w - 30, 256); g.lineTo(x - 30, 256); g.fill(); }
    return c;
  }
  setName(name) {
    this.name = name;
    const [c, g] = this.canvas(1024, 160);
    g.fillStyle = this.theme.trim; g.fillRect(0, 0, 1024, 160);
    for (let i = 0; i < 26; i++) for (const y of [14, 146]) { g.fillStyle = i % 2 ? '#fff6e0' : '#ffc933'; g.beginPath(); g.arc(20 + i * 39.4, y, 7, 0, 7); g.fill(); }
    let fs = 96; const font = () => { g.font = `900 ${fs}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`; };
    font(); while (g.measureText(name).width > 900 && fs > 30) { fs -= 4; font(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff6e0'; g.fillText(name, 512, 84);
    if (this.nameTex) this.gl.deleteTexture(this.nameTex);
    this.nameTex = this.texture(c);
  }
  thumb(p) { // 把立體商品拍成小圖，給戰利品與後台列表使用
    const key = this.look(p).key, old = this.thumbs.get(key);
    if (old) return old;
    const gl = this.gl, cv = this.cv, n = Math.min(200, cv.width, cv.height);
    if (this.lost || n < 60) return '';
    this.list = [];
    this.prize({ p, x: 0, y: 0, z: 0, r: 1, q: [0, 0.13, 0, 0.99] });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, n, n); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const E = [0, 0.9, 5.4], far = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 0, 1]); // 不套用影子
    this.begin(M4.mul(M4.persp(0.5, 1, 1, 20), M4.look(E, [0, 0.1, 0])), E, far);
    this.list.forEach(i => this.put(i)); gl.bindVertexArray(null);
    const [c, g] = this.canvas(n, n); g.drawImage(cv, 0, cv.height - n, n, n, 0, 0, n, n);
    const url = c.toDataURL('image/png'); this.thumbs.set(key, url);
    return url;
  }
  drawIcon(g, p, x, y, s) { // 商品照片或 emoji
    const im = p.img && this.icons.get(p.img);
    if (im && im.complete && im.naturalWidth) {
      const k = s / Math.max(im.naturalWidth, im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      g.drawImage(im, x - w / 2, y - h / 2, w, h);
    } else if (p.emoji) {
      g.font = `${s * 0.8}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#333'; g.fillText(p.emoji, x, y + s * 0.05);
    }
  }
  look(p) { // 每個商品的貼圖，設定變更後自動重畫
    const key = [p.id, p.shape, p.color, p.emoji, p.name, p.img.length, p.img.slice(-40), p.team, p.num, p.hair, p.hairColor, p.skin, p.face, p.outfit, p.gold, p.wide].join('|');
    let e = this.cache.get(p.id);
    if (e && e.key === key) return e;
    if (p.img && !this.icons.has(p.img)) {
      const im = new Image();
      im.onload = () => { const x = this.cache.get(p.id); if (x) x.key = ''; };
      im.src = p.img; this.icons.set(p.img, im);
    }
    if (e) for (const t of e.tex) this.gl.deleteTexture(t);
    e = { key, rgb: hexRgb(p.color), tex: [] };
    if (p.shape === 'box') {
      const [c, g] = this.canvas(256, 256);
      g.fillStyle = p.color; g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(20, 20, 216, 168, 14); g.fill();
      this.drawIcon(g, p, 128, 104, 156);
      let fs = 38; do { g.font = `800 ${fs}px "Noto Sans TC","Microsoft JhengHei",sans-serif`; fs -= 2; } while (g.measureText(p.name).width > 224 && fs > 12);
      g.fillStyle = (e.rgb[0] + e.rgb[1] + e.rgb[2]) > 0.75 ? '#20383b' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.name, 128, 219);
      e.tex.push(this.texture(c));
    } else if (p.shape === 'ball') {
      const [c, g] = this.canvas(512, 256);
      g.fillStyle = p.color; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff8ea'; g.fillRect(0, 128, 512, 128);
      g.fillStyle = '#20383b'; g.fillRect(0, 122, 512, 9);
      for (const x of [0, 256, 512]) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, 126, 50, 50, 0, 0, 7); g.fill(); this.drawIcon(g, p, x, 126, 76); }
      e.tex.push(this.texture(c));
    } else if (p.shape === 'basketball') {
      const [c, g] = this.canvas(512, 256);
      g.fillStyle = p.color; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#2a1712'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); for (const x of [0, 128, 256, 384, 512]) { g.moveTo(x, 0); g.lineTo(x, 256); } g.stroke();
      for (const x of [64, 192, 320, 448]) { g.beginPath(); g.ellipse(x, 128, 34, 84, 0, 0, 7); g.stroke(); }
      e.tex.push(this.texture(c));
    } else if (p.shape === 'player') {
      e.skin = p.gold ? [1, 0.68, 0.2] : hexRgb(p.skin); e.hair = hexRgb(p.hairColor);
      e.tex.push(this.texture(this.paintFace(p)), this.texture(this.paintJersey(p, e.rgb)));
    } else {
      const [c, g] = this.canvas(512, 256); // 臉
      g.fillStyle = '#fff6e8'; g.beginPath(); g.ellipse(256, 150, 42, 32, 0, 0, 7); g.fill();
      g.fillStyle = '#2a1d18';
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(256 + s * 42, 116, 10, 13, 0, 0, 7); g.fill(); }
      g.beginPath(); g.ellipse(256, 138, 12, 8, 0, 0, 7); g.fill();
      g.strokeStyle = '#2a1d18'; g.lineWidth = 4; g.beginPath(); g.arc(245, 150, 11, 0.2, 2.9); g.stroke(); g.beginPath(); g.arc(267, 150, 11, 0.2, 2.9); g.stroke();
      g.fillStyle = 'rgba(255,110,110,.55)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(256 + s * 66, 146, 14, 9, 0, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.arc(259 + s * 42, 111, 4, 0, 7); g.fill(); }
      const [c2, g2] = this.canvas(512, 256); // 肚子
      g2.fillStyle = '#fff6e8'; g2.beginPath(); g2.ellipse(256, 128, 66, 60, 0, 0, 7); g2.fill();
      this.drawIcon(g2, p, 256, 128, 92);
      e.tex.push(this.texture(c), this.texture(c2));
    }
    this.cache.set(p.id, e);
    return e;
  }

  paintFace(p) {
    const [c, g] = this.canvas(512, 256), ink = '#201a1a', f = p.face;
    g.lineCap = 'round'; g.strokeStyle = ink;
    const line = (a, b, x, y, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); };
    for (const s of [-1, 1]) {
      const x = 256 + s * 34;
      if (f === 'coach') { g.fillStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.beginPath(); g.arc(x, 122, 23, 0, 7); g.fill(); g.stroke(); continue; }
      g.fillStyle = ink;
      if (f === 'sleepy') line(x - 12, 123, x + 12, 123, 7);
      else {
        g.beginPath(); g.ellipse(x, 122, f === 'lady' ? 10 : 8, f === 'cool' ? 8 : f === 'lady' ? 15 : 12, 0, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 3, 117, f === 'lady' ? 4 : 3, 0, 7); g.fill();
      }
      if (f === 'cool') line(x - 13, 115, x + 13, 115, 5);
      if (f === 'lady') { line(x + s * 9, 112, x + s * 17, 106, 4); g.fillStyle = 'rgba(255,110,110,.45)'; g.beginPath(); g.ellipse(x + s * 16, 144, 11, 7, 0, 0, 7); g.fill(); }
      if (f === 'glasses') { g.lineWidth = 5; g.beginPath(); g.arc(x, 122, 22, 0, 7); g.stroke(); }
      const soft = f === 'lady' || f === 'sleepy';
      line(x - s * 15, soft ? 97 : 102, x + s * 15, soft ? 97 : 94, f === 'strict' ? 11 : soft ? 4 : 7);
    }
    if (f === 'coach' || f === 'glasses') line(245, 122, 267, 122, 5);
    if (f === 'coach') { g.fillStyle = '#f4f4f4'; g.beginPath(); g.ellipse(256, 152, 26, 9, 0, 0, 7); g.fill(); }
    if (f === 'beard') { g.fillStyle = ink; g.beginPath(); g.ellipse(256, 149, 20, 5, 0, 0, 7); g.fill(); }
    g.lineWidth = 5; g.beginPath();
    if (f === 'cool' || f === 'strict' || f === 'sleepy') { g.moveTo(244, 160); g.lineTo(268, 160); } else g.arc(256, 150, 15, 0.35, 2.8);
    g.stroke();
    return c;
  }
  paintJersey(p, rgb) {
    const [c, g] = this.canvas(512, 256), light = rgb[0] * 0.3 + rgb[1] * 0.6 + rgb[2] * 0.1 > 0.5;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = p.gold ? '#5a3300' : light ? '#1c3f94' : '#fff';
    for (const x of [0, 256, 512]) {
      if (p.team) { g.font = '900 27px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; g.fillText(p.team, x, p.num ? 88 : 118); }
      g.font = '900 66px Arial,sans-serif'; g.fillText(p.num, x, 137);
    }
    if (p.outfit === 'suit') {
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(228, 60); g.lineTo(284, 60); g.lineTo(256, 150); g.fill();
      g.fillStyle = '#8b2332'; g.beginPath(); g.moveTo(248, 70); g.lineTo(264, 70); g.lineTo(269, 140); g.lineTo(256, 158); g.lineTo(243, 140); g.fill();
    } else if (p.outfit === 'gakuran') {
      g.strokeStyle = '#3a3c46'; g.lineWidth = 3; g.beginPath(); g.moveTo(256, 60); g.lineTo(256, 230); g.stroke();
      g.fillStyle = '#e0b045'; for (const y of [88, 112, 136, 160]) { g.beginPath(); g.arc(256, y, 6, 0, 7); g.fill(); }
    } else if (p.outfit === 'sailor') {
      g.strokeStyle = '#1f2f55'; g.lineWidth = 12; g.beginPath(); g.moveTo(214, 62); g.lineTo(256, 112); g.lineTo(298, 62); g.stroke();
      g.fillStyle = '#d2351f'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256, 112); g.lineTo(256 + s * 30, 98); g.lineTo(256 + s * 24, 134); g.fill(); }
    }
    return c;
  }
  player(raw, p, L) {
    const part = p.gold ? (m, x, y, z, a, b, c, col, o) => raw(m, x, y, z, a, b, c, col, { spec: 1, ...o }) : raw;
    const S = this.sph, sk = L.skin, h = L.hair, k = p.wide ? 1.2 : 1, o = p.outfit, navy = [0.03, 0.05, 0.13], gold = [0.9, 0.5, 0.05];
    const sleeve = o === 'suit' || o === 'gakuran';
    const pants = o === 'jersey' ? L.rgb : o === 'suit' || o === 'gakuran' ? L.rgb.map(v => v * 0.8) : navy;
    const shoe = p.gold ? gold : sleeve ? [0.08, 0.06, 0.06] : [0.9, 0.9, 0.9];
    part(S, 0, -0.38, 0, 0.42 * k, 0.42, 0.37 * k, L.rgb, { tex: L.tex[1] });
    if (o === 'sailor') part(S, 0, -0.62, 0, 0.52, 0.17, 0.47, pants); else part(S, 0, -0.64, 0, 0.42 * k, 0.22, 0.38 * k, pants);
    part(S, 0, 0.32, 0.03, 0.54, 0.5, 0.5, sk, { tex: L.tex[0] });
    if (p.hair === 'shaved') part(S, 0, 0.385, -0.055, 0.555, 0.5, 0.52, h.map((v, i) => v * 0.7 + sk[i] * 0.3));
    else part(S, 0, 0.42, -0.07, 0.57, 0.5, 0.53, h);
    for (const s of [-1, 1]) {
      part(S, s * 0.55, 0.28, 0.02, 0.09, 0.12, 0.08, sk);
      part(S, s * 0.47 * k, -0.33, 0.08, 0.13, 0.29, 0.14, sleeve ? L.rgb : sk);
      if (o === 'tshirt' || o === 'sailor') part(S, s * 0.44, -0.22, 0.05, 0.15, 0.17, 0.16, L.rgb);
      part(S, s * 0.2, -0.8, 0.08, 0.14, 0.17, 0.15, sleeve || o === 'tshirt' ? pants : sk);
      part(S, s * 0.2, -0.92, 0.17, 0.17, 0.1, 0.26, shoe);
    }
    const tuft = (x, y, z, a, b, c) => part(S, x, y, z, a, b, c, h);
    if (p.hair === 'bangs') {
      for (const [x, y, l] of [[-0.36, 0.56, 0.24], [-0.19, 0.62, 0.24], [0, 0.6, 0.27], [0.18, 0.63, 0.22], [0.35, 0.56, 0.25]]) tuft(x, y, 0.44 - Math.abs(x) * 0.35, 0.11, l, 0.09);
      for (const s of [-1, 1]) tuft(s * 0.51, 0.34, 0.14, 0.08, 0.34, 0.15);
    } else if (p.hair === 'flat') part(this.box, 0, 0.83, -0.07, 0.84, 0.26, 0.76, h);
    else if (p.hair === 'curl') {
      for (let i = 0; i < 9; i++) { const a = i * 0.7; tuft(Math.cos(a) * 0.3, 0.86, Math.sin(a) * 0.26, 0.17, 0.15, 0.17); }
      tuft(0, 0.96, 0, 0.22, 0.14, 0.22); part(S, 0.63, 0.21, 0.04, 0.035, 0.035, 0.035, [1, 0.9, 0.5], { spec: 0.9 });
    } else if (p.hair === 'neat') for (const [x, y, a] of [[-0.26, 0.69, 0.17], [-0.02, 0.73, 0.18], [0.24, 0.7, 0.17]]) tuft(x, y, 0.36, a, 0.13, 0.12);
    else if (p.hair === 'spiky') for (const [x, z, l] of [[-0.38, 0, 0.3], [-0.2, 0.2, 0.38], [0, 0.26, 0.42], [0.2, 0.2, 0.38], [0.38, 0, 0.3], [-0.15, -0.15, 0.42], [0.15, -0.15, 0.42]]) tuft(x, 0.86, z, 0.13, l, 0.13);
    else if (p.hair === 'pomp') { tuft(0, 0.84, 0.36, 0.34, 0.18, 0.3); tuft(0, 0.8, 0.1, 0.4, 0.2, 0.4); }
    else if (p.hair === 'slick') for (const x of [-0.32, -0.16, 0, 0.16, 0.32]) tuft(x, 0.8 - x * x * 1.2, -0.04, 0.1, 0.17, 0.46);
    else if (p.hair === 'bob') {
      for (const [x, y] of [[-0.3, 0.62], [-0.1, 0.66], [0.1, 0.66], [0.3, 0.62]]) tuft(x, y, 0.42 - Math.abs(x) * 0.35, 0.13, 0.17, 0.09);
      for (const s of [-1, 1]) tuft(s * 0.5, 0.16, 0, 0.13, 0.44, 0.3);
      tuft(0, 0.1, -0.32, 0.46, 0.46, 0.24);
    } else if (p.hair === 'wavy') {
      for (const s of [-1, 1]) { tuft(s * 0.53, 0.42, 0.02, 0.19, 0.2, 0.28); tuft(s * 0.6, 0.12, -0.03, 0.2, 0.22, 0.26); tuft(s * 0.52, -0.14, -0.08, 0.2, 0.19, 0.22); tuft(s * 0.24, 0.7, 0.32, 0.24, 0.14, 0.14); }
      tuft(0, 0.02, -0.38, 0.48, 0.52, 0.22);
    } else if (p.hair === 'band') {
      for (const s of [-1, 1]) { tuft(s * 0.5, 0.1, -0.1, 0.14, 0.42, 0.26); tuft(s * 0.22, 0.86, 0.12, 0.2, 0.17, 0.22); }
      tuft(0, 0.02, -0.34, 0.44, 0.5, 0.2); part(S, 0, 0.57, -0.01, 0.6, 0.08, 0.57, [0.75, 0.6, 0.95]);
    }
  }
  /* ---------- 組場景 ---------- */
  add(m, M, c, o) { this.list.push({ m, M, c, a: 1, glow: 0, spec: 0.12, tex: null, cast: false, ...o }); }
  prize(b) {
    const L = this.look(b.p), T = M4.tr(b.x, b.y, b.z, b.q), r = b.r;
    const part = (mesh, x, y, z, sx, sy, sz, c, o) => this.add(mesh, M4.mul(T, M4.ts(x * r, y * r, z * r, sx * r, sy * r, sz * r)), c, { cast: true, spec: 0.04, ...o });
    if (b.p.shape === 'box') return part(this.box, 0, 0, 0, 1.55, 1.55, 1.55, L.rgb, { tex: L.tex[0], spec: 0.2 });
    if (b.p.shape === 'player') return this.player(part, b.p, L);
    if (b.p.shape === 'ball' || b.p.shape === 'basketball') return part(this.sph, 0, 0, 0, 1, 1, 1, L.rgb, { tex: L.tex[0], spec: 0.6 });
    const c = L.rgb, d = c.map(v => v * 0.72), light = [0.95, 0.85, 0.72], S = this.sph;
    part(S, 0, -0.38, 0, 0.6, 0.58, 0.54, c, { tex: L.tex[1] });
    part(S, 0, 0.36, 0.04, 0.6, 0.53, 0.54, c, { tex: L.tex[0] });
    for (const s of [-1, 1]) {
      if (b.p.shape === 'bunny') {
        part(S, s * 0.24, 0.92, -0.04, 0.14, 0.42, 0.1, c);
        part(S, s * 0.24, 0.92, 0.04, 0.08, 0.32, 0.05, light);
      } else {
        part(S, s * 0.43, 0.75, 0, 0.2, 0.2, 0.12, c);
        part(S, s * 0.43, 0.75, 0.08, 0.12, 0.12, 0.07, light);
      }
      part(S, s * 0.56, -0.2, 0.18, 0.18, 0.32, 0.18, d);
      part(S, s * 0.36, -0.74, 0.34, 0.24, 0.22, 0.32, d);
      part(S, s * 0.36, -0.74, 0.62, 0.13, 0.13, 0.06, light);
    }
  }
  cabinet(m, time) {
    const { W, D, TOP } = CAB, B = this.box, c = CHUTE;
    const box = (x0, x1, y0, y1, z0, z1, col, o) => this.add(B, M4.ts((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0), col, o);
    const yel = hexRgb(this.theme.body), red = hexRgb(this.theme.trim), ink = hexRgb('#12363b'), cream = hexRgb('#fff6e0'), steel = [0.55, 0.6, 0.62];
    // 地板（洞口處留空）
    box(c.x1, W, -0.5, 0, -D, D, cream, { tex: this.floorTex });
    box(-W, c.x1, -0.5, 0, -D, c.z0, cream, { tex: this.floorTex });
    box(-W, c.x1, -1.62, -1.6, c.z0, D, ink);
    box(c.x1, c.x1 + 0.02, -1.6, -0.5, c.z0, D, ink); box(-W, c.x1, -1.6, -0.5, c.z0 - 0.02, c.z0, ink);
    // 背板、機殼
    box(-W, W, 0, TOP + 0.5, -D - 0.1, -D, cream, { tex: this.wall, spec: 0 });
    box(-W - 0.2, W + 0.2, -2.5, 0, D, D + 0.2, yel); box(-W - 0.2, -W, -2.5, 0, -D, D, yel); box(W, W + 0.2, -2.5, 0, -D, D, yel);
    // 取物口
    box(-2.75, -1.45, -1.95, -0.6, D + 0.2, D + 0.26, ink); box(-2.65, -1.55, -1.85, -0.7, D + 0.24, D + 0.29, [0.05, 0.16, 0.18], { spec: 0.6 });
    box(-0.9, 2.8, -1.95, -0.6, D + 0.2, D + 0.24, red);
    for (const x of [-W - 0.1, W + 0.1]) for (const z of [-D, D + 0.05]) box(x - 0.11, x + 0.11, 0, TOP + 0.4, z - 0.11, z + 0.11, yel);
    // 招牌與跑馬燈
    box(-W - 0.2, W + 0.2, TOP + 0.4, TOP + 1.5, -D - 0.1, D + 0.15, red);
    box(-W - 0.15, W + 0.15, TOP + 0.45, TOP + 1.45, D + 0.15, D + 0.2, red, { tex: this.nameTex, glow: 0.92 });
    for (let i = 0; i < 16; i++) {
      const on = (Math.floor(time * 4) + i) % 4 === 0;
      this.add(this.sph, M4.ts(-W + 0.2 + i * 0.373, -0.24, D + 0.22, 0.07, 0.07, 0.07), on ? [1, 1, 0.85] : [0.75, 0.3, 0.12], { glow: on ? 1 : 0.4 });
    }
    // 天車
    for (const x of [-W + 0.12, W - 0.12]) box(x - 0.06, x + 0.06, TOP + 0.12, TOP + 0.26, -D, D, steel, { spec: 0.6 });
    box(-W + 0.1, W - 0.1, TOP + 0.02, TOP + 0.16, m.gz - 0.1, m.gz + 0.1, steel, { spec: 0.6 });
    box(m.gx - 0.36, m.gx + 0.36, TOP - 0.08, TOP + 0.3, m.gz - 0.3, m.gz + 0.3, ink, { spec: 0.3 });
    box(m.gx - 0.2, m.gx + 0.2, TOP + 0.02, TOP + 0.16, m.gz + 0.3, m.gz + 0.32, m.pity && m.phase !== 'idle' ? [1, 0.75, 0.1] : [0.2, 0.9, 0.6], { glow: 1 });
  }
  claw(m) {
    const h = m.hub, b = m.clawBasis(), s = m.cs, chrome = [0.72, 0.76, 0.78], o = { cast: true, spec: 0.9 };
    const at = (y) => [h.x + b.up[0] * y, h.y + b.up[1] * y, h.z + b.up[2] * y];
    this.add(this.cyl, M4.seg([m.gx, CAB.TOP - 0.05, m.gz], at(0.4 * s), 0.035), [0.12, 0.14, 0.15], { cast: true });
    this.add(this.cyl, M4.seg(at(0.02), at(0.42 * s), 0.2 * s), hexRgb('#ff5a4a'), { cast: true, spec: 0.5 });
    this.add(this.cyl, M4.seg(at(-0.16 * s), at(0.04), 0.33 * s), chrome, o);
    this.add(this.cyl, M4.seg(at(-0.3 * s), at(-0.16 * s), 0.12 * s), [0.3, 0.33, 0.35], o);
    for (const [a, e, t] of m.fingers()) {
      this.add(this.cyl, M4.seg(a, e, 0.065 * s), chrome, o);
      this.add(this.cyl, M4.seg(e, t, 0.058 * s), chrome, o);
      this.add(this.sph, M4.ts(...a, 0.1 * s, 0.1 * s, 0.1 * s), [0.3, 0.33, 0.35], o);
      this.add(this.sph, M4.ts(...e, 0.095 * s, 0.095 * s, 0.095 * s), hexRgb('#ff5a4a'), o);
      this.add(this.sph, M4.ts(...t, 0.1 * s, 0.075 * s, 0.1 * s), hexRgb('#ffc933'), o);
    }
  }
  begin(V, E, S) {
    const gl = this.gl, P = this.main; gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.V, false, V); gl.uniformMatrix4fv(P.u.S, false, S); gl.uniform3fv(P.u.E, E);
    gl.uniform1i(P.u.tex, 0); gl.uniform1i(P.u.sh, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.activeTexture(gl.TEXTURE0);
  }
  put(i) {
    const gl = this.gl, P = this.main;
    gl.uniformMatrix4fv(P.u.M, false, i.M); gl.uniform4f(P.u.C, i.c[0], i.c[1], i.c[2], i.a);
    gl.uniform1f(P.u.glow, i.glow); gl.uniform1f(P.u.spec, i.spec); gl.uniform1f(P.u.useTex, i.tex ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, i.tex || this.wall);
    gl.bindVertexArray(i.m.vao); gl.drawElements(gl.TRIANGLES, i.m.n, gl.UNSIGNED_SHORT, 0);
  }
  draw(m, time, dt) {
    if (this.lost) return;
    const gl = this.gl, cv = this.cv;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    this.az += (this.azTo - this.az) * Math.min(1, dt * 8);
    this.list = [];
    this.cabinet(m, time); this.claw(m);
    for (const b of m.prizes) this.prize(b);

    // 影子
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, 1024, 1024);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
    let P = this.depth; gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.V, false, this.S);
    for (const i of this.list) if (i.cast) { gl.uniformMatrix4fv(P.u.M, false, i.M); gl.bindVertexArray(i.m.vao); gl.drawElements(gl.TRIANGLES, i.m.n, gl.UNSIGNED_SHORT, 0); }

    // 主畫面：鏡頭距離依畫面比例自動調整，讓整台機器都看得到
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = w / h, fov = 0.5, half = Math.tan(fov / 2);
    const wide = 3.45 * Math.cos(this.az) + 2.9 * Math.abs(Math.sin(this.az));
    const dist = Math.max(5.25 / half, wide / (half * asp)) + 2.6 * Math.cos(this.az) + 3 * Math.abs(Math.sin(this.az));
    const cy = 2.75, E = [Math.sin(this.az) * Math.cos(this.pitch) * dist, cy + Math.sin(this.pitch) * dist, Math.cos(this.az) * Math.cos(this.pitch) * dist];
    const V = M4.mul(M4.persp(fov, asp, 1, 90), M4.look(E, [0, cy, 0]));
    this.begin(V, E, this.S);
    const put = i => this.put(i);
    this.list.forEach(put);
    // 透明：洞口擋板與玻璃
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const { W, D, TOP } = CAB, c = CHUTE, H = m.baffleH, pane = (x, y, z, sx, sy, sz, a, col, tex) =>
      put({ m: this.box, M: M4.ts(x, y, z, sx, sy, sz), c: col, a, glow: tex ? 1 : 0.35, spec: 0.7, tex });
    if (H > 0.01) {
      const t = [0.25, 0.75, 0.8];
      pane((c.x0 + c.x1) / 2, H / 2, c.z0, c.x1 - c.x0, H, 0.06, 0.3, t); pane(c.x1, H / 2, (c.z0 + D) / 2, 0.06, H, D - c.z0, 0.3, t);
      pane((c.x0 + c.x1) / 2, H, c.z0, c.x1 - c.x0, 0.06, 0.08, 0.9, [1, 0.3, 0.2]); pane(c.x1, H, (c.z0 + D) / 2, 0.08, 0.06, D - c.z0, 0.9, [1, 0.3, 0.2]);
    }
    const g = [1, 1, 1];
    pane(0, TOP / 2, D + 0.05, W * 2, TOP, 0.01, 0, g, this.glass);
    if (Math.abs(this.az) > 0.1) pane(Math.sign(this.az) * (W + 0.05), TOP / 2, 0, 0.01, TOP, D * 2, 0, g, this.glass);
    gl.depthMask(true); gl.bindVertexArray(null);
  }
}
