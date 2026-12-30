/* 主程式：操作、流程、畫面更新 */
'use strict';
const App = {
  data: Store.load(), keys: {}, wins: [], lastSec: -1,

  init() {
    try { this.r = new Renderer($('#cv')); }
    catch (e) { $('#hint').textContent = '這個瀏覽器不支援 WebGL 2，請改用新版 Chrome、Edge 或 Safari。'; $('#go').disabled = true; console.error(e); return; }
    this.ms = []; this.useMachine(this.data.cur);
    this.input();
    this.ui();
    let last = performance.now(), acc = 0;
    const loop = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.readKeys();
      if (!document.querySelector('dialog[open]')) { // 開著視窗時暫停
        acc += dt;
        while (acc >= DT) { this.m.step(DT); acc -= DT; }
      }
      this.frame(); this.r.draw(this.m, now / 1000, dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('離線功能未啟用', e));
  },
  save() { return Store.save(this.data); },
  useMachine(i) { // 每台各自保留台面、參數、保底與統計；代幣和戰利品共用
    const d = this.data, fresh = !this.ms[i];
    d.cur = i;
    if (fresh) this.ms[i] = new Machine(d.settings, d.products, {
      getMiss: () => d.miss, event: (n, x) => this.on(n, x),
      want: prizes => Dex.want(d.machines[i], prizes), weight: p => Dex.weight(d.machines[i], p),
    });
    this.m = this.ms[i];
    document.body.dataset.machine = d.now.id;
    this.r.setTheme(THEMES[d.now.id]);
    this.applySettings(fresh);
  },
  switchMachine() {
    if (this.m.phase !== 'idle') { this.toast('請等這一局結束'); return; }
    this.setJoy(0, 0);
    this.useMachine((this.data.cur + 1) % this.data.machines.length);
    this.save(); Sfx.tick(); this.toast(this.data.settings.name);
  },
  findProduct(w) { // 戰利品可能來自任何一台
    for (const m of this.data.machines) { const p = m.products.find(x => x.id === w.id && x.name === w.name); if (p) return p; }
    return w;
  },
  applySettings(refill) {
    const s = this.data.settings, m = this.m;
    m.s = s; m.products = Dex.available(this.data.now); m.buildBoxes();
    Sfx.on = s.sound; document.title = s.name; this.r.setName(s.name);
    if (refill) m.fill();
    this.hud();
  },

  /* ---------- 事件 ---------- */
  on(n, d) {
    if (n === 'phase') {
      if (d === 'drop') Sfx.drop();
      if (d === 'close') Sfx.close();
      if (d === 'top') { Sfx.top(); if (navigator.vibrate) navigator.vibrate(30); }
      this.hud();
    } else if (n === 'slip') { Sfx.slip(); this.toast('滑掉了'); }
    else if (n === 'pinch') { Sfx.tick(); this.toast('捏薄'); if (navigator.vibrate) navigator.vibrate(20); }
    else if (n === 'inner') { Sfx.slip(); this.toast('內丟'); }
    else if (n === 'toprelease') Sfx.slip();
    else if (n === 'win') {
      const st = this.data.stats, by = st.by[d.id] || (st.by[d.id] = { name: d.name, n: 0 });
      by.name = d.name; by.n++; st.wins++;
      this.data.miss = 0;
      if (!this.data.settings.infinite) { const p = this.data.products.find(x => x.id === d.id); if (p) p.stock = Math.max(0, p.stock - 1); }
      this.data.bag.unshift({ id: d.id, name: d.name, emoji: d.emoji, color: d.color }); this.data.bag.length = Math.min(200, this.data.bag.length);
      this.save(); this.hud(); Sfx.win(); if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
      this.wins.push(...this.collect(d)); setTimeout(() => this.showWin(), 150);
    } else if (n === 'end') {
      if (!d.won) { this.data.miss++; this.toast(this.pityReady() ? '下一局保底' : '差一點，再試一次'); }
      if (this.newStage) { this.newStage = false; this.applySettings(true); } // 新角色登場，重新鋪滿台面
      if (!this.m.prizes.length) this.toast('台面沒有商品了，請管理者補貨');
      this.save(); this.hud();
    }
  },
  pityReady() { const s = this.data.settings; return s.pity && this.data.miss >= s.pityCount - 1; },
  collect(p) { // 登錄圖鑑，回傳要依序跳出的訊息
    const m = this.data.now, st = Dex.stageOf(m, p.id), all = Dex.stages(m), item = { p, eye: '夾到了', sub: '' };
    if (!st || m.found[p.id]) return [item];
    const was = all.filter(s => Dex.unlocked(m, s));
    m.found[p.id] = true; this.save();
    item.eye = st.secret ? '隱藏角色' : '新角色';
    item.sub = `${st.name} ${Dex.caught(m, st)}/${st.ids.length}`;
    const out = [item], fresh = all.filter(s => Dex.unlocked(m, s) && !was.includes(s));
    for (const s of fresh) out.push({ stage: s, eye: '解鎖新角色', sub: s.hideName ? '傳說中的金色娃娃出現了' : '已經出現在台面上' });
    if (fresh.length) this.newStage = true;
    if (all.every(s => Dex.done(m, s))) out.push({ stage: st, eye: '圖鑑全部完成', name: '恭喜全制霸', sub: `${all.reduce((n, s) => n + Dex.caught(m, s), 0)} 個角色都抓到了` });
    return out;
  },
  showWin() {
    if ($('#dlgWin').open || !this.wins.length) return;
    const w = this.wins.shift(), m = this.data.now;
    const pic = w.p ? picOf(w.p) : el('div', { className: 'team' }, ...w.stage.ids.map(id => m.products.find(p => p.id === id)).filter(Boolean).map(picOf));
    pic.id = 'winPic'; $('#winPic').replaceWith(pic);
    $('#winEye').textContent = w.eye; $('#winSub').textContent = w.sub; $('#winSub').hidden = !w.sub;
    $('#winName').textContent = w.p ? w.p.name : w.name || w.stage.name;
    if (w.stage) Sfx.win();
    $('#dlgWin').showModal(); this.confetti();
  },
  openDex() {
    const m = this.data.now, all = Dex.stages(m);
    $('#dexList').replaceChildren(...all.map(st => {
      const open = Dex.unlocked(m, st), n = Dex.caught(m, st), hide = st.hideName && !open;
      const need = st.need.map(id => all.find(s => s.id === id).name).join('、');
      return el('section', { className: open ? '' : 'locked' },
        el('h3', {}, hide ? '？？？' : st.name, el('b', {}, open ? `${n}/${st.ids.length}` : '未解鎖')),
        open ? null : el('p', { className: 'note' }, hide ? '抓齊所有角色後揭曉' : `抓齊「${need}」後解鎖`),
        el('div', { className: 'grid' }, ...st.ids.map(id => {
          const p = m.products.find(x => x.id === id), got = m.found[id];
          if (!p && !got) return null;
          const show = got || (open && !st.secret);
          const pic = p && !hide ? picOf(p) : el('div', { className: 'pic' }, '？');
          if (!got) pic.classList.add('shade');
          return el('div', {}, pic, show && p ? p.name : '？？？');
        })));
    }));
    $('#dlgDex').showModal();
  },
  confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('#confetti'), g = c.getContext('2d'); c.width = c.clientWidth; c.height = c.clientHeight;
    const col = ['#ff5a4a', '#ffc933', '#1d8a80', '#7d8fd1'];
    const a = Array.from({ length: 60 }, (_, i) => ({ x: rand(0, c.width), y: rand(-c.height, 0), v: rand(90, 220), s: rand(5, 10), r: rand(0, 6), c: col[i % 4] }));
    let l = performance.now();
    const f = n => {
      if (!$('#dlgWin').open) return;
      const dt = Math.min(0.05, (n - l) / 1000); l = n; g.clearRect(0, 0, c.width, c.height);
      let live = false;
      for (const p of a) { p.y += p.v * dt; p.r += dt * 4; if (p.y < c.height + 10) live = true; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
      if (live) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  },

  /* ---------- 操作 ---------- */
  press() {
    Sfx.unlock();
    const s = this.data.settings, m = this.m;
    if (m.phase !== 'idle') { m.press(); return; }
    if (!m.prizes.length) { this.toast('台面沒有商品，請管理者補貨'); return; }
    if (!s.free) {
      if (this.data.coins < s.price) {
        if (!s.autoCoins) { this.toast('代幣不足，請管理者發放'); return; }
        this.data.coins += Math.max(s.coins, s.price); this.toast('已補發代幣');
      }
      this.data.coins -= s.price; this.data.stats.spent += s.price;
    }
    this.data.stats.plays++; this.save(); Sfx.coin(); m.start();
    if (m.pity) this.toast('保底局，爪力全開');
  },
  input() {
    const joy = $('#joy'), st = $('#stick'); let id = null;
    const move = e => {
      const r = joy.getBoundingClientRect(), R = r.width * 0.32;
      let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const l = Math.hypot(x, y);
      if (l > R) { x *= R / l; y *= R / l; }
      const dead = l < 6; this.setJoy(dead ? 0 : x / R, dead ? 0 : y / R);
    };
    joy.addEventListener('pointerdown', e => { Sfx.unlock(); id = e.pointerId; joy.setPointerCapture(id); move(e); e.preventDefault(); });
    joy.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) joy.addEventListener(n, e => { if (e.pointerId === id) { id = null; this.setJoy(0, 0); } });
    joy.addEventListener('contextmenu', e => e.preventDefault());

    const K = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
    addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]')) return;
      if (K[e.code]) { this.keys[K[e.code]] = 1; e.preventDefault(); }
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && (document.activeElement === document.body || document.activeElement === $('#go'))) { e.preventDefault(); this.press(); }
    });
    addEventListener('keyup', e => { if (K[e.code]) delete this.keys[K[e.code]]; });
    addEventListener('blur', () => { this.keys = {}; });

    const cv = $('#cv'); let cx = null; // 拖曳畫面轉視角
    cv.addEventListener('pointerdown', e => { cx = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (cx === null) return; this.view(clamp(this.r.azTo - (e.clientX - cx) * 0.006, -1.25, 1.25)); cx = e.clientX; });
    for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { cx = null; });
  },
  setJoy(x, z) {
    this.m.joy.x = x; this.m.joy.z = z;
    $('#stick').style.transform = `translate(${x * 34}px, ${z * 34}px)`;
  },
  readKeys() {
    const k = this.keys, any = k.l || k.r || k.u || k.d;
    if (!any && !this.keyOn) return;
    this.keyOn = any;
    const x = (k.r || 0) - (k.l || 0), z = (k.d || 0) - (k.u || 0), n = Math.hypot(x, z) || 1;
    this.setJoy(x / n, z / n);
  },
  view(a) {
    this.r.azTo = a;
    document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', Math.abs(b.dataset.v * 1.2 - a) < 0.25));
  },

  /* ---------- 介面 ---------- */
  ui() {
    // 一指按著搖桿時，第二指不會產生 click，所以手指一碰到就下爪；click 只留給輔助工具
    $('#go').addEventListener('pointerdown', e => { if (e.button === 0) this.press(); });
    $('#go').onclick = e => { if (e.detail === 0) this.press(); };
    $('#go').addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointerup', () => Sfx.unlock()); // iOS 要在手指放開時才能啟用聲音
    document.querySelectorAll('#views button').forEach(b => { b.onclick = () => this.view(b.dataset.v * 1.2); });
    document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
    $('#dlgWin').addEventListener('close', () => setTimeout(() => this.showWin(), 200));
    $('#btnBag').onclick = () => {
      const l = this.data.bag.map(w => { return el('div', {}, picOf(this.findProduct(w)), w.name); });
      $('#bagList').replaceChildren(...(l.length ? l : [el('p', { className: 'empty' }, '還沒有戰利品，夾到的商品會收在這裡。')]));
      $('#dlgBag').showModal();
    };
    $('#btnDex').onclick = () => this.openDex();
    $('#btnSwap').onclick = () => this.switchMachine();
    $('#btnAdmin').onclick = () => {
      if (this.m.phase !== 'idle') { this.toast('請等這一局結束'); return; }
      $('#pin').value = ''; $('#pinErr').textContent = ''; $('#dlgPin').showModal(); $('#pin').focus();
    };
    $('#pinForm').onsubmit = e => {
      e.preventDefault();
      if ($('#pin').value !== this.data.settings.pin) { $('#pinErr').textContent = '密碼不正確'; $('#pin').select(); return; }
      $('#dlgPin').close(); Admin.open(this);
    };
    $('#adminDone').onclick = () => Admin.close();
    $('#dlgAdmin').addEventListener('cancel', e => { e.preventDefault(); if (e.target === $('#dlgAdmin')) Admin.close(); });
  },
  toast(t) {
    const e = $('#toast'), host = document.querySelector('#dlgAdmin[open]') || $('#stage'); // 後台開啟時移到後台內才看得到
    if (e.parentNode !== host) host.append(e);
    e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 1700);
  },
  hud() {
    const d = this.data, s = d.settings, ph = this.m.phase;
    $('#coins').textContent = s.free ? '免費' : d.coins;
    $('#bagN').textContent = d.bag.length;
    const st = Dex.stages(d.now);
    document.body.classList.toggle('hasDex', st.length > 0);
    $('#dexN').textContent = `${st.reduce((n, x) => n + Dex.caught(d.now, x), 0)}/${st.reduce((n, x) => n + x.ids.length, 0)}`;
    $('#swapN').textContent = (d.cur + 1) + '/' + d.machines.length;
    $('#pityBox').hidden = !(s.pity && s.pityShow);
    $('#pity').textContent = this.pityReady() ? '啟動' : `${d.miss + 1}/${s.pityCount}`;
    $('#pityBox').classList.toggle('hot', this.pityReady());
    const go = $('#go'), early = ph === 'drop' && s.earlyClose;
    $('#goTxt').textContent = ph === 'idle' ? (s.free ? '開始' : '投幣開始') : ph === 'aim' ? '下爪' : early ? '收爪' : '等待';
    go.disabled = !(ph === 'idle' || ph === 'aim' || early);
    $('#hint').textContent = ph === 'idle' ? '鍵盤也能玩：方向鍵移動，空白鍵下爪'
      : ph === 'aim' ? (s.swing ? '來回推搖桿甩爪，甩動中也能直接下爪' : '看影子對準落點') : early ? (s.pinch ? '爪尖剛碰到商品上緣時收爪，可以捏薄' : '再按一次可提前收爪')
      : ph === 'lift' && s.liftControl ? '上升時也能推搖桿甩爪' : '';
  },
  frame() {
    const m = this.m, sec = m.phase === 'aim' ? Math.ceil(m.timer) : -1;
    if (sec !== this.lastSec) {
      this.lastSec = sec; $('#time').textContent = sec < 0 ? '--' : sec;
      $('#time').parentNode.classList.toggle('hot', sec >= 0 && sec <= 5);
      if (sec > 0 && sec <= 5) Sfx.tick();
    }
    const v = Math.hypot(m.gvx, m.gvz) / 2.6, paused = !!document.querySelector('dialog[open]');
    Sfx.hum(paused ? 0 : Math.min(1, v + (m.phase === 'drop' || m.phase === 'lift' ? 0.6 : 0)));
  },
};
App.init();
