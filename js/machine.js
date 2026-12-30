/* 機台模擬：物理、三爪、遊戲流程。不碰畫面，因此後台試算可以另開一台來跑 */
'use strict';

const CAB = { W: 3, D: 2.5, TOP: 6.2, ROPE0: 1.0 };
const CHUTE = { x0: -3, x1: -1.2, z0: 0.8, z1: 2.5 };
const HOME = { x: -2.1, z: 1.65 };
const LIMIT = { x: 2.2, z: 1.7 };
const GRAV = 14, DT = 1 / 120;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);

function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function qAxis(q, i) { // 旋轉後的第 i 軸
  const [x, y, z, w] = q;
  if (i === 0) return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)];
  if (i === 1) return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  return [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
}

class Machine {
  /* hooks: event(name, data)；getMiss()：目前連續沒中的次數 */
  constructor(settings, products, hooks) {
    this.s = settings; this.products = products; this.h = hooks;
    this.prizes = []; this.nextId = 1;
    this.joy = { x: 0, z: 0 };
    this.gx = HOME.x; this.gz = HOME.z; this.gvx = 0; this.gvz = 0;
    this.L = CAB.ROPE0; this.ax = 0; this.az = 0; this.wx = 0; this.wz = 0; // 擺角與角速度
    this.open = 0.25; this.openTo = 0.25;
    this.phase = 'idle'; this.t = 0; this.timer = 0;
    this.held = null; this.cand = null; this.pity = false; this.roundWins = 0;
    this.time = 0; this.silent = false;
    this.hub = { x: 0, y: 0, z: 0 }; this.hv = { x: 0, y: 0, z: 0 };
    this.buildBoxes(); this.updateHub(0);
  }
  emit(n, d) { if (!this.silent) this.h.event(n, d); }
  get cs() { return this.s.clawSize / 100; }
  get baffleH() { return 1.1 * this.s.baffle / 100; }

  buildBoxes() {
    const W = CAB.W, D = CAB.D, c = CHUTE, h = this.baffleH;
    this.boxes = [
      { x0: c.x1, x1: W + 1, y0: -2, y1: 0, z0: -D - 1, z1: D + 1 },
      { x0: -W - 1, x1: c.x1, y0: -2, y1: 0, z0: -D - 1, z1: c.z0 },
    ];
    if (h > 0.01) {
      this.boxes.push({ x0: c.x1 - 0.04, x1: c.x1 + 0.04, y0: 0, y1: h, z0: c.z0 - 0.04, z1: D, wall: 1 });
      this.boxes.push({ x0: -W, x1: c.x1 + 0.04, y0: 0, y1: h, z0: c.z0 - 0.04, z1: c.z0 + 0.04, wall: 1 });
    }
  }

  /* ---------- 商品 ---------- */
  pickProduct() {
    const first = this.h.want && this.h.want(this.prizes); // 圖鑑優先補的角色
    if (first) return first;
    const w = this.products.map(p => {
      const k = this.h.weight ? this.h.weight(p) : 1;
      if (this.s.infinite) return p.stock * k;
      return Math.max(0, p.stock - this.prizes.filter(q => q.p.id === p.id).length) * k;
    });
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { if (w[i] > 0 && (r -= w[i]) <= 0) return this.products[i]; }
    return null;
  }
  addPrize(y) {
    const p = this.pickProduct();
    if (!p) return false;
    let x, z;
    do { x = rand(-2.4, 2.4); z = rand(-1.9, 1.9); } while (x < CHUTE.x1 + 0.7 && z > CHUTE.z0 - 0.7);
    const a = rand(-0.6, 0.6);
    this.prizes.push({
      id: this.nextId++, p, r: p.size / 100, w: p.weight,
      x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0,
      q: [0, Math.sin(a / 2), 0, Math.cos(a / 2)], om: [0, 0, 0], touch: 0, ghost: 0, held: false,
    });
    return true;
  }
  fill() {
    this.prizes = []; this.held = null; this.cand = null;
    const was = this.silent;
    this.silent = true;
    // 分批落下並預先模擬，開場時商品已經堆好
    for (let pass = 0; pass < 3; pass++) {
      const need = this.s.fieldCount - this.prizes.length;
      for (let i = 0; i < need; i++) {
        if (!this.addPrize(1 + Math.floor(i / 6) * 1.1)) break;
      }
      for (let i = 0; i < 300; i++) this.physics(DT);
      this.prizes = this.prizes.filter(b => !this.inChute(b));
    }
    this.silent = was;
  }
  refill() {
    let n = this.s.fieldCount - this.prizes.length;
    for (let i = 0; i < n; i++) if (!this.addPrize(3.2 + i * 0.6)) break;
  }
  inChute(b) { return b.x < CHUTE.x1 && b.z > CHUTE.z0 && b.y < this.baffleH * 0.5 + 0.2; }

  /* 商品壓到洞口範圍（含擋板）時，回傳要往外推多少 */
  keepOut(b) {
    const X = CHUTE.x1 + 0.04, Z = CHUTE.z0 - 0.04, r = b.r * (b.p.shape === 'box' ? 1.08 : 1);
    const dx = b.x - Math.min(b.x, X), dz = b.z - Math.max(b.z, Z); // 到洞口範圍最近點的向量
    const d = Math.hypot(dx, dz);
    if (d >= r) return null;
    if (d > 1e-6) return [dx / d * (r - d), dz / d * (r - d)];
    return X - b.x < b.z - Z ? [X - b.x + r, 0] : [0, Z - b.z - r]; // 中心已在範圍內，走最近的一邊
  }

  /* ---------- 爪子幾何 ---------- */
  clawBasis() {
    const sx = Math.sin(this.ax), sz = Math.sin(this.az);
    const cy = Math.sqrt(Math.max(0.05, 1 - sx * sx - sz * sz));
    const up = [-sx, cy, -sz];
    const n = Math.hypot(up[1], up[0]);
    const X = [up[1] / n, -up[0] / n, 0];
    const Z = [X[1] * up[2] - X[2] * up[1], X[2] * up[0] - X[0] * up[2], X[0] * up[1] - X[1] * up[0]];
    return { up, X, Z };
  }
  fingers() { // 每支爪三個點：肩、肘、爪尖（世界座標）
    const b = this.clawBasis(), s = this.cs, o = this.open;
    const hr = this.held ? this.held.r * (this.pinch ? 1.5 : 1) : 0;
    const tipClosed = Math.max(0.1, hr * 0.5) / s, elbClosed = Math.max(0.62, hr * 1.02 / s);
    const er = elbClosed + (0.98 - elbClosed) * o, ey = -0.72 + 0.14 * o;
    const tr = tipClosed + (1.08 - tipClosed) * o, ty = -1.55 + 0.08 * o;
    const out = [];
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + i * Math.PI * 2 / 3, c = Math.cos(a), d = Math.sin(a);
      const pt = (r, y) => [0, 1, 2].map(k =>
        [this.hub.x, this.hub.y, this.hub.z][k] + s * (b.X[k] * c * r + b.Z[k] * d * r + b.up[k] * y));
      const f = [pt(0.26, -0.08), pt(er, ey), pt(tr, ty)];
      for (const q of f) { q[0] = clamp(q[0], 0.07 - CAB.W, CAB.W - 0.07); q[2] = clamp(q[2], 0.07 - CAB.D, CAB.D - 0.07); } // 爪子不穿出玻璃
      out.push(f);
    }
    return out;
  }
  updateHub(dt) {
    const b = this.clawBasis(), o = this.hub;
    const x = clamp(this.gx - b.up[0] * this.L, -CAB.W + 0.35, CAB.W - 0.35);
    const z = clamp(this.gz - b.up[2] * this.L, -CAB.D + 0.35, CAB.D - 0.35);
    const y = CAB.TOP - b.up[1] * this.L;
    if (dt) { this.hv.x = (x - o.x) / dt; this.hv.y = (y - o.y) / dt; this.hv.z = (z - o.z) / dt; }
    o.x = x; o.y = y; o.z = z;
  }

  /* ---------- 物理 ---------- */
  physics(dt) {
    const P = this.prizes, n = P.length;
    for (const b of P) {
      if (b.ghost > 0) b.ghost -= dt;
      b.touch = 0; b.nudge = 0;
      if (b.held) continue;
      b.vy -= GRAV * dt;
      b.px = b.x; b.py = b.y; b.pz = b.z;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    }
    // 爪子碰撞點
    const pts = [];
    if (this.hub.y < 4.6) {
      for (const f of this.fingers()) {
        const [, e, t] = f;
        pts.push([e[0], e[1], e[2]], [(e[0] + t[0]) / 2, (e[1] + t[1]) / 2, (e[2] + t[2]) / 2], t);
      }
    }
    for (let it = 0; it < 5; it++) {
      if (pts.length) for (const b of P) {
        if (b.held || b === this.cand || b.ghost > 0) continue;
        for (const p of pts) this.pushOut(b, p[0], p[1], p[2], 0.09);
        this.pushOut(b, this.hub.x, this.hub.y, this.hub.z, 0.32 * this.cs);
      }
      for (let i = 0; i < n; i++) {
        const a = P[i];
        for (let j = i + 1; j < n; j++) {
          const b = P[j], R = a.r + b.r;
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          if (dy > R || dy < -R || dx > R || dx < -R || dz > R || dz < -R) continue;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= R * R || d2 < 1e-9) continue;
          if (a.held && b.held) continue;
          const d = Math.sqrt(d2), pen = (R - d) / d;
          let wa = a.held ? 0 : 1 / a.w, wb = b.held ? 0 : 1 / b.w;
          const s = pen / (wa + wb) * 0.9;
          wa *= s; wb *= s;
          a.x -= dx * wa; a.y -= dy * wa; a.z -= dz * wa;
          b.x += dx * wb; b.y += dy * wb; b.z += dz * wb;
          a.touch = b.touch = 1;
        }
      }
      for (const b of P) if (!b.held) this.solveWorld(b);
    }
    const drag = Math.exp(-5 * dt);
    for (let i = P.length - 1; i >= 0; i--) {
      const b = P[i];
      if (b.held) { b.vx = this.hv.x; b.vy = this.hv.y; b.vz = this.hv.z; this.spin(b, dt); continue; }
      b.vx = (b.x - b.px) / dt; b.vy = (b.y - b.py) / dt; b.vz = (b.z - b.pz) / dt;
      const sv = Math.hypot(b.vx, b.vz);
      if (sv > 6) { b.vx *= 6 / sv; b.vz *= 6 / sv; }
      if (b.touch) {
        b.vx *= drag; b.vz *= drag;
        if (b.vy > 1.2) b.vy = 1.2;
        const v = Math.hypot(b.vx, b.vz);
        if (v > 4) { b.vx *= 4 / v; b.vz *= 4 / v; }
        if (v < 0.03 && Math.abs(b.vy) < 0.05 && !b.nudge) { b.x = b.px; b.y = b.py; b.z = b.pz; b.vx = b.vy = b.vz = 0; }
        if (b.loose && v < 0.15 && Math.abs(b.vy) < 0.2 && !b.nudge) { // 已在台面停妥（貼著擋板也算）
          const k = this.keepOut(b);
          if (!k || Math.hypot(k[0], k[1]) < 0.12) b.loose = false;
        }
        if (b.nudge) b.vx += b.nudge; // 卡在擋板頂端時給一點推力
      }
      this.spin(b, dt);
      if (b.y < -1.5 && !this.silent) {
        P.splice(i, 1);
        this.roundWins++;
        this.emit('win', b.p);
      }
    }
  }
  pushOut(b, x, y, z, r) {
    const dx = b.x - x, dy = b.y - y, dz = b.z - z, R = b.r + r;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= R * R || d2 < 1e-9) return;
    const d = Math.sqrt(d2), k = (R - d) / d * 0.6;
    b.x += dx * k; b.y += dy * k; b.z += dz * k; b.touch = 1;
  }
  solveWorld(b) {
    const W = CAB.W - b.r, D = CAB.D - b.r;
    // 碰到玻璃只停下來，不把推回的距離算成速度，否則商品會被彈飛
    if (b.x > W) b.px = b.x = W; else if (b.x < -W) b.px = b.x = -W;
    if (b.z > D) b.pz = b.z = D; else if (b.z < -D) b.pz = b.z = -D;
    // 只有被爪子夾起過的商品能進洞；其他商品不會被擠過擋板
    if (!b.loose) { const k = this.keepOut(b); if (k) { b.x += k[0]; b.z += k[1]; } }
    for (const o of this.boxes) {
      const cx = clamp(b.x, o.x0, o.x1), cy = clamp(b.y, o.y0, o.y1), cz = clamp(b.z, o.z0, o.z1);
      const dx = b.x - cx, dy = b.y - cy, dz = b.z - cz, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= b.r * b.r) continue;
      if (d2 < 1e-9) { if (!o.wall) b.y = o.y1 + b.r; continue; }
      const d = Math.sqrt(d2), k = (b.r - d) / d;
      b.x += dx * k; b.y += dy * k; b.z += dz * k; b.touch = 1;
      if (o.wall && dy / d > 0.75) b.nudge = (b.id % 2 ? 1 : -1) * 0.04;
    }
  }
  spin(b, dt) {
    const w = b.om;
    if (b.held) { w[0] *= 0.95; w[1] *= 0.95; w[2] *= 0.95; }
    else if (b.touch) {
      const k = Math.min(1, 10 * dt), f = b.p.shape === 'box' ? 0.45 : 0.9;
      w[0] += (b.vz / b.r * f - w[0]) * k;
      w[2] += (-b.vx / b.r * f - w[2]) * k;
      w[1] *= 1 - 3 * dt;
      // 慢慢回正：方盒貼平最近的面，其他形狀轉回站姿
      let a = qAxis(b.q, 1), s = 14;
      if (b.p.shape === 'box') {
        s = 40;
        for (const i of [0, 2]) { const c = qAxis(b.q, i); if (Math.abs(c[1]) > Math.abs(a[1])) a = c; }
        if (a[1] < 0) a = [-a[0], -a[1], -a[2]];
      }
      w[0] += -a[2] * s * dt; w[2] += a[0] * s * dt;
      if (b.p.shape !== 'box' && a[1] < -0.95) w[0] += 6 * dt;
    }
    const m = Math.hypot(w[0], w[1], w[2]);
    if (m < 0.01) return;
    if (m > 12) { w[0] *= 12 / m; w[1] *= 12 / m; w[2] *= 12 / m; }
    const h = dt / 2, q = qMul([w[0] * h, w[1] * h, w[2] * h, 1], b.q);
    const l = Math.hypot(q[0], q[1], q[2], q[3]);
    b.q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }

  /* ---------- 流程 ---------- */
  start() {
    if (this.phase !== 'idle') return false;
    const v = this.s.gripVar / 100;
    this.luck = 1 + rand(-v, v);
    this.pity = this.s.pity && this.h.getMiss() >= this.s.pityCount - 1;
    this.roundWins = 0; this.weak = 0;
    this.timer = this.s.playTime;
    for (const b of this.prizes) if (b.x > CHUTE.x1 || b.z < CHUTE.z0) b.loose = false; // 上一局留在台面的不再算剛夾起
    this.openTo = 1;
    this.go('aim');
    return true;
  }
  go(p) { this.phase = p; this.t = 0; this.emit('phase', p); }
  press() { // 大按鈕
    if (this.phase === 'aim') { this.beginDrop(); return true; }
    if (this.phase === 'drop' && this.s.earlyClose && this.t > 0.25) { this.beginClose(true); return true; }
    return false;
  }
  beginDrop() {
    this.target = null;
    if (this.pity && this.s.pityAssist) this.target = this.nearestPrize();
    this.go('drop');
  }
  nearestPrize() {
    let best = null, bd = 1e9;
    for (const b of this.prizes) {
      if (Math.abs(b.x) > LIMIT.x + 0.35 || Math.abs(b.z) > LIMIT.z + 0.35 || this.inChute(b)) continue;
      const covered = this.prizes.some(c => c !== b && c.y > b.y + 0.3 && Math.hypot(c.x - b.x, c.z - b.z) < b.r + c.r * 0.6);
      const d = Math.hypot(b.x - this.hub.x, b.z - this.hub.z) + (covered ? 4 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  beginClose(early) { // early：玩家二收
    // 找出爪心附近的商品當作抓取對象
    const s = this.cs, R = 0.88 * s, h = this.hub, up = this.clawBasis().up;
    // 捏薄：二收時爪尖只吃進商品上緣一小段（保底局一律當一般夾法）
    const canPinch = early && this.s.pinch && !this.pity, tipY = h.y - 1.48 * s * up[1];
    let best = null, bs = 1e9;
    this.pinch = false;
    for (const b of this.prizes) {
      const dx = b.x - h.x, dy = b.y - h.y, dz = b.z - h.z;
      const v = dx * up[0] + dy * up[1] + dz * up[2];
      const d = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - v * v));
      const depth = (b.y + b.r - tipY) / (2 * b.r); // 爪尖深入商品高度的比例
      const pinch = canPinch && depth <= this.s.pinchRange / 100;
      if (pinch ? (depth < 0.03 || d > 1.1 * s) : (d > R || v > -0.3 * s || v < -1.75 * s)) continue;
      const sc = d + (pinch ? 0.3 : 0.5 * Math.abs(v + 1.0 * s));
      if (sc < bs) { bs = sc; best = b; this.pinch = pinch; this.quality = 1.05 - 0.9 * (d / R) * (d / R); }
    }
    this.cand = best;
    if (best) {
      best.held = true; this.held = best; this.slip = 0;
      const b = this.clawBasis(), d = [best.x - h.x, best.y - h.y, best.z - h.z];
      const dot = a => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
      this.off = [dot(b.X), dot(b.up), dot(b.Z)];
      if (this.pinch) {
        const l = Math.hypot(d[0], d[2]) || 1;
        this.pull = [-d[0] / l, -d[2] / l, Math.min(1, l / best.r)]; // 拖動方向與偏心程度
        // 爪力越大、商品越輕，提得越高才滑掉
        this.pinchTo = h.y + clamp(0.3 + 1.6 * this.s.gripLift / 100 * this.luck / best.w, 0.4, 2.4);
        this.emit('pinch');
      }
    }
    this.openTo = 0;
    this.go('close');
  }
  release() {
    const b = this.held;
    this.pinch = false;
    this.openTo = 1;
    if (!b) return;
    b.held = false; b.loose = true; b.ghost = 0.7; this.held = null; this.cand = null;
    b.vx = this.hv.x; b.vy = Math.min(0, this.hv.y); b.vz = this.hv.z;
    b.om = [b.vz * 0.6, 0, -b.vx * 0.6];
  }
  grip() { // 目前爪力，1 約等於能抓住重量 1 的商品
    if (this.pity) return 99;
    const pct = (this.phase === 'close' || this.phase === 'lift') ? this.s.gripLift : this.s.gripMove;
    return pct / 100 * 2 * this.quality * this.luck * (this.weak > 0 ? 0.3 : 1);
  }

  step(dt) {
    this.time += dt; this.t += dt;
    const s = this.s, sp = s.moveSpeed / 100 * 2.6;
    let tx = 0, tz = 0, auto = false;
    if (this.weak > 0) this.weak -= dt;

    switch (this.phase) {
      case 'aim':
        this.timer -= dt;
        tx = this.joy.x * sp; tz = this.joy.z * sp;
        if (this.timer <= 0) { this.timer = 0; this.beginDrop(); }
        break;
      case 'drop': {
        if (this.target && this.prizes.includes(this.target)) {
          const ex = clamp(this.target.x, -LIMIT.x, LIMIT.x) - this.gx, ez = clamp(this.target.z, -LIMIT.z, LIMIT.z) - this.gz;
          tx = clamp(ex * 5, -4, 4); tz = clamp(ez * 5, -4, 4);
          this.wx *= 0.96; this.wz *= 0.96; auto = true;
          if (Math.hypot(ex, ez) > 0.1 && this.hub.y < 4.4 && this.t < 5) break; // 先對準再下降
        }
        this.L += s.dropSpeed / 100 * 2.6 * dt;
        const min = 1.62 * this.cs;
        const hit = this.prizes.some(b => Math.hypot(b.x - this.hub.x, b.z - this.hub.z) < b.r * 0.75 && b.y + b.r > this.hub.y - 0.42 * this.cs);
        if (this.hub.y <= min || hit) this.beginClose();
        break;
      }
      case 'close':
        if (this.t > 0.6) this.go('lift');
        break;
      case 'lift':
        if (s.liftControl) { tx = this.joy.x * sp; tz = this.joy.z * sp; }
        this.L -= s.liftSpeed / 100 * 3.2 * dt;
        if (this.L <= CAB.ROPE0) { this.L = CAB.ROPE0; this.hitTop(); }
        break;
      case 'top':
        if (this.t > (this.held ? 0.3 : 0.1)) this.beginReturn();
        break;
      case 'return': {
        auto = true;
        const dx = HOME.x - this.gx, dz = HOME.z - this.gz, d = Math.hypot(dx, dz);
        if (this.dropAt >= 0 && this.held && d <= this.retDist * (1 - this.dropAt)) { this.dropAt = -1; const b = this.held; this.release(); b.vx *= 0.1; b.vz *= 0.1; this.emit('inner'); }
        if (d < 0.06) {
          this.arrived += dt;
          if (!this.held || this.calm() || this.arrived > 0.6) { this.release(); this.go('settle'); }
        } else { const v = Math.min(sp * (this.held ? 1.5 : 2.2), d * 8 + 0.2); // 空爪回程更快
          tx = dx / d * v; tz = dz / d * v; }
        break;
      }
      case 'settle': {
        // 夾中就立刻結束；沒有商品還在掉落也不必再等
        const falling = this.prizes.some(b => b.loose && ((b.x < CHUTE.x1 && b.z > CHUTE.z0) || Math.hypot(b.vx, b.vy, b.vz) > 0.8));
        if (this.roundWins || (this.t > 0.15 && !falling) || this.t > 2.5) {
          this.openTo = 0.25;
          const won = this.roundWins;
          this.go('idle');
          if (s.refill) this.refill();
          this.emit('end', { won, pity: this.pity });
        }
        break;
      }
    }
    this.moveGantry(tx, tz, dt, auto);
    this.open += clamp(this.openTo - this.open, -dt * 1.7, dt * (this.openTo === 1 ? 4 : 2));
    this.updateHub(dt);
    this.updateHeld(dt);
    this.physics(dt);
  }
  calm() { return Math.hypot(this.ax, this.az) < 0.05 && Math.hypot(this.wx, this.wz) < 0.2; }

  moveGantry(tx, tz, dt, auto) {
    const A = 14 * dt, ox = this.gvx, oz = this.gvz;
    this.gvx += clamp(tx - this.gvx, -A, A); this.gvz += clamp(tz - this.gvz, -A, A);
    let nx = this.gx + this.gvx * dt, nz = this.gz + this.gvz * dt;
    if (Math.abs(nx) > LIMIT.x) { nx = clamp(nx, -LIMIT.x, LIMIT.x); this.gvx = 0; }
    if (Math.abs(nz) > LIMIT.z) { nz = clamp(nz, -LIMIT.z, LIMIT.z); this.gvz = 0; }
    this.gx = nx; this.gz = nz;
    if (!this.s.swing) { this.ax = this.az = this.wx = this.wz = 0; return; }
    // 單擺：天車加減速帶動爪子，繩長變化時角動量守恆
    const g = this.s.swingGain / 100 * (auto ? 0.25 : 1), L = this.L;
    const dL = this.lastL ? (L - this.lastL) / dt : 0;
    this.lastL = L;
    const damp = 0.15 + this.s.swingDamp / 100 * 2.6 * (auto ? 1.8 : 1) + (this.phase === 'return' ? 2.5 : 0); // 回程加速停晃
    this.wx += -(this.gvx - ox) * g / L * Math.cos(this.ax);
    this.wz += -(this.gvz - oz) * g / L * Math.cos(this.az);
    this.wx += (-GRAV / L * Math.sin(this.ax) - (damp + 1.2 * dL / L) * this.wx) * dt;
    this.wz += (-GRAV / L * Math.sin(this.az) - (damp + 1.2 * dL / L) * this.wz) * dt;
    this.ax += this.wx * dt; this.az += this.wz * dt;
    // 爪子甩到玻璃就彈回：依天車離玻璃的距離算出最大擺角
    const c = this.cs, reach = Math.max((0.45 + 0.5 * this.open) * c, this.held ? this.held.r : 0);
    const lim = room => Math.min(0.85, Math.asin(clamp((room - reach) / (L + 1.4 * c), 0, 0.75)));
    const hit = (a, w, lo, hi) => a > hi ? [hi, w > 0 ? -0.35 * w : w] : a < -lo ? [-lo, w < 0 ? -0.35 * w : w] : [a, w];
    [this.ax, this.wx] = hit(this.ax, this.wx, lim(CAB.W + this.gx), lim(CAB.W - this.gx));
    [this.az, this.wz] = hit(this.az, this.wz, lim(CAB.D + this.gz), lim(CAB.D - this.gz));
  }

  updateHeld(dt) {
    const b = this.held;
    if (!b) return;
    const s = this.cs, k = Math.min(1, (this.pinch ? 4.5 : 7) * dt), o = this.off;
    o[0] -= o[0] * k; o[2] -= o[2] * k;
    if (!this.pinch) o[1] += (-1.0 * s - this.slip * b.r * 0.75 - o[1]) * k;
    const B = this.clawBasis(), h = this.hub;
    b.x = h.x + B.X[0] * o[0] + B.up[0] * o[1] + B.Z[0] * o[2];
    b.y = h.y + B.X[1] * o[0] + B.up[1] * o[1] + B.Z[1] * o[2];
    b.z = h.z + B.X[2] * o[0] + B.up[2] * o[1] + B.Z[2] * o[2];
    const gx = clamp(b.x, b.r - CAB.W, CAB.W - b.r) - b.x, gz = clamp(b.z, b.r - CAB.D, CAB.D - b.r) - b.z;
    if (gx || gz) { // 夾著的商品也不能超出玻璃
      b.x += gx; b.z += gz;
      o[0] += gx * B.X[0] + gz * B.X[2]; o[1] += gx * B.up[0] + gz * B.up[2]; o[2] += gx * B.Z[0] + gz * B.Z[2];
    }
    if (b.y - b.r < this.baffleH) { // 還沒拉過擋板高度前，不能穿過擋板
      const p = this.keepOut(b);
      if (p) {
        b.x += p[0]; b.z += p[1];
        o[0] += p[0] * B.X[0] + p[1] * B.X[2]; o[1] += p[0] * B.up[0] + p[1] * B.up[2]; o[2] += p[0] * B.Z[0] + p[1] * B.Z[2];
      }
    }
    if (this.pinch) {
      if (this.phase === 'close') return;
      const [ux, uz, e] = this.pull; // 靠爪子的一側先被提起，商品跟著翻
      b.om = [-uz * 3.2 * e, 0, ux * 3.2 * e];
      if (this.hub.y >= this.pinchTo) {
        const om = b.om;
        this.release();
        b.vx += ux * 0.9 * e; b.vz += uz * 0.9 * e; b.om = om;
      }
      return;
    }
    if (this.phase === 'close' || this.phase === 'settle') return;
    // 甩得越大離心力越大，負載超過爪力時商品逐漸滑出
    const w2 = this.wx * this.wx + this.wz * this.wz;
    const load = b.w * (1 + 0.5 * w2 * this.L / GRAV);
    const f = this.grip();
    if (load > f) this.slip += (load - f) * 3.2 * dt;
    if (this.slip > 1) {
      b.held = false; b.loose = true; b.ghost = 0.5; this.held = null; this.cand = null;
      b.vx = this.hv.x; b.vy = Math.min(0, this.hv.y); b.vz = this.hv.z;
      this.emit('slip');
    }
  }
  hitTop() {
    this.go('top');
    const q = this.s.topShake / 100;
    if (this.s.swing) { this.wx += rand(-1, 1) * q * 1.6; this.wz += rand(-1, 1) * q * 1.6; }
    if (!this.held || this.pity) return;
    if (this.pinch) { this.release(); return; }
    this.slip += 0.35 * q * this.held.w / Math.max(0.2, this.grip());
    if (this.s.topRelease === 'open') { this.release(); this.emit('toprelease'); }
    else if (this.s.topRelease === 'weak') this.weak = 0.4;
  }
  beginReturn() {
    this.retDist = Math.max(0.01, Math.hypot(HOME.x - this.gx, HOME.z - this.gz));
    this.dropAt = -1; this.arrived = 0;
    if (this.held && !this.pity && this.s.innerDrop && Math.random() * 100 < this.s.innerChance) this.dropAt = rand(0, Math.max(0, Math.min(0.5, 1 - 2.2 / this.retDist))); // 離洞口至少 2.2 才丟
    this.go('return');
  }
}

/* 後台「試算中獎率」：另開一台看不見的機台，由電腦玩家瞄準商品連續遊玩 */
async function simulate(settings, products, rounds, onProgress) {
  let miss = 0, wins = 0, grabs = 0, ended = false, alive = true;
  const s = Object.assign({}, settings, { refill: true, infinite: true, playTime: 30 });
  const m = new Machine(s, products, {
    getMiss: () => miss,
    event: (n, d) => {
      if (n === 'end') { ended = true; if (d.won) { wins++; miss = 0; } else miss++; }
    },
  });
  m.fill();
  let last = performance.now();
  for (let i = 0; i < rounds && alive; i++) {
    if (!m.prizes.length) break;
    ended = false;
    m.start();
    const open = m.prizes.filter(b => Math.abs(b.x) < 2.3 && Math.abs(b.z) < 1.8);
    const list = open.length ? open : m.prizes;
    const t = list[Math.floor(Math.random() * list.length)];
    const ex = t.x + rand(-0.25, 0.25), ez = t.z + rand(-0.25, 0.25);
    let g = false;
    for (let k = 0; k < 120 * 60 && !ended; k++) {
      if (m.phase === 'aim') {
        const dx = clamp(ex, -LIMIT.x, LIMIT.x) - m.gx, dz = clamp(ez, -LIMIT.z, LIMIT.z) - m.gz;
        m.joy.x = clamp(dx * 2, -1, 1); m.joy.z = clamp(dz * 2, -1, 1);
        if (Math.hypot(dx, dz) < 0.04 && (m.calm() || m.timer < 20)) { m.joy.x = m.joy.z = 0; m.press(); }
      }
      if (m.held && m.phase === 'lift') g = true;
      m.step(DT);
      if (k % 60 === 0 && performance.now() - last > 30) {
        alive = onProgress(i, rounds) !== false;
        await new Promise(r => setTimeout(r, 0));
        last = performance.now();
        if (!alive) break;
      }
    }
    if (g) grabs++;
  }
  return { rounds, wins, grabs, cancelled: !alive };
}
