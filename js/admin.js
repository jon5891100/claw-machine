/* 管理後台 */
'use strict';
const $ = s => document.querySelector(s);
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    if (k in e && k !== 'list') e[k] = props[k]; else e.setAttribute(k, props[k]);
  }
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
function picOf(p) { // 商品縮圖
  const d = el('div', { className: 'pic' });
  d.style.background = (p.color || '#ffc933') + '55';
  const src = p.img || ((p.shape === 'player' || p.shape === 'basketball') && App.r.thumb(cleanProduct(p)));
  if (src) d.append(el('img', { src, alt: '' })); else d.textContent = p.emoji || '🎁';
  return d;
}
function twoTap(btn, fn) { // 按兩次才執行，避免誤觸
  let t = 0; const txt = btn.textContent;
  btn.onclick = () => {
    if (t) { clearTimeout(t); t = 0; btn.textContent = txt; fn(); return; }
    btn.textContent = '再按一次確認';
    t = setTimeout(() => { t = 0; btn.textContent = txt; }, 2500);
  };
  return btn;
}

const Admin = {
  tab: 'prod', dirty: false, sim: 0,
  open(app) {
    this.app = app; this.dirty = false; this.fieldKey = this.key();
    this.render();
    $('#adminTitle').textContent = app.data.settings.name;
    $('#dlgAdmin').showModal();
  },
  key() { const s = this.app.data.settings; return [s.fieldCount, s.infinite].join(); },
  close() {
    this.sim++;
    const refill = this.dirty || this.fieldKey !== this.key();
    this.app.applySettings(refill);
    $('#dlgAdmin').close();
  },
  render() {
    const tabs = [['prod', '商品'], ...SETTING_TABS.map(t => [t.id, t.name]), ['test', '試算'], ['stat', '統計'], ['data', '備份']];
    $('#tabs').replaceChildren(...tabs.map(([id, name]) => el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(id === this.tab), textContent: name,
      onclick: () => { this.sim++; this.tab = id; this.render(); $('#adminBody').scrollTop = 0; },
    })));
    const b = $('#adminBody'); b.replaceChildren();
    const st = SETTING_TABS.find(t => t.id === this.tab);
    if (st) this.settings(b, st); else this[this.tab](b);
  },
  save() { if (!this.app.save()) this.app.toast('儲存空間不足，請減少商品照片'); },

  settings(b, tab) {
    const s = this.app.data.settings;
    if (tab.id === 'claw') {
      b.append(el('h3', {}, '快速套用'), el('p', { className: 'note' }, '一次換成一組參數，之後仍可個別微調。'),
        el('div', { className: 'row' }, ...Object.keys(PRESETS).map(n => el('button', {
          type: 'button', textContent: n, onclick: () => { Object.assign(s, PRESETS[n]); this.save(); this.render(); this.app.toast('已套用「' + n + '」'); },
        }))));
    }
    const rows = [];
    const sync = () => { for (const [r, d] of rows) r.hidden = (d.when && !s[d.when]) || (d.unless && s[d.unless]) || false; };
    for (const g of tab.groups) {
      b.append(el('h3', {}, g.title));
      if (g.note) b.append(el('p', { className: 'note' }, g.note));
      for (const d of g.items) { const r = this.row(d, s, sync); rows.push([r, d]); b.append(r); }
    }
    if (tab.id === 'rule') {
      const add = el('button', { type: 'button', textContent: '發放代幣' });
      add.onclick = () => { this.app.data.coins += s.coins; this.save(); this.app.hud(); this.app.toast('目前代幣 ' + this.app.data.coins + ' 枚'); };
      b.append(el('h3', {}, '手動操作'), el('div', { className: 'row' }, add,
        twoTap(el('button', { type: 'button', textContent: '保底次數歸零' }), () => { this.app.data.miss = 0; this.save(); this.app.hud(); this.app.toast('已歸零'); })));
    }
    if (tab.id === 'cab') {
      b.append(el('h3', {}, '手動操作'), el('div', { className: 'row' }, el('button', { type: 'button', textContent: '重新排列台面商品', onclick: () => { this.dirty = true; this.app.toast('按「完成」後重新排列'); } })));
    }
    sync();
  },
  row(d, s, sync) {
    const id = 'set_' + d.k, hd = el('div', { className: 'hd' }, el('label', { htmlFor: id }, d.label)), r = el('div', { className: 'set' }, hd);
    const set = v => { s[d.k] = v; this.save(); sync(); };
    if (d.t === 'range') {
      const o = el('output', {}), show = () => { o.textContent = d.unit === '±%' ? '±' + s[d.k] + '%' : s[d.k] + ' ' + d.unit; };
      const i = el('input', { type: 'range', id, min: d.min, max: d.max, step: d.step });
      i.value = s[d.k]; i.oninput = () => { s[d.k] = +i.value; show(); }; i.onchange = () => set(+i.value);
      show(); hd.append(o); r.append(i);
    } else if (d.t === 'toggle') {
      hd.append(el('input', { type: 'checkbox', className: 'sw', id, checked: s[d.k], onchange: e => set(e.target.checked) }));
    } else if (d.t === 'select') {
      const i = el('select', { id }, ...d.opts.map(o => el('option', { value: o[0] }, o[1])));
      i.value = s[d.k]; i.onchange = () => set(i.value); hd.append(i);
    } else {
      const i = el('input', { type: 'text', id, maxLength: d.max, value: s[d.k], autocomplete: 'off' });
      if (d.numeric) i.inputMode = 'numeric';
      i.onchange = () => { const v = d.numeric ? i.value.replace(/\D/g, '') : i.value.trim(); if (v) set(v); i.value = s[d.k]; };
      hd.append(i);
    }
    if (d.help) r.append(el('p', { className: 'note' }, d.help));
    return r;
  },

  /* ---------- 商品 ---------- */
  prod(b) {
    const list = this.app.data.products, inf = this.app.data.settings.infinite;
    b.append(el('p', { className: 'note' }, inf ? '目前是無限庫存，「數量」代表出現比例。' : '夾走會扣庫存，數量為 0 就不再出現。'));
    if (!list.length) b.append(el('p', { className: 'empty' }, '還沒有商品，先新增一個吧。'));
    for (const p of list) {
      b.append(el('button', { type: 'button', className: 'prod', onclick: () => this.edit(p) }, picOf(p),
        el('span', {}, p.name, el('small', {}, `${SHAPES.find(s => s[0] === p.shape)[1]}・重量 ${p.weight.toFixed(1)}・數量 ${p.stock}`, this.tag(p))), '編輯'));
    }
    b.append(el('button', { type: 'button', className: 'primary', textContent: '新增商品', onclick: () => this.edit(null) }));
  },
  tag(p) {
    const m = this.app.data.now, st = Dex.stageOf(m, p.id);
    return st ? `・${st.name}${Dex.unlocked(m, st) ? '' : '（未解鎖）'}` : '';
  },
  edit(orig) {
    const p = orig ? { ...orig } : cleanProduct({ id: 'p' + Date.now().toString(36), name: '新商品', emoji: '🎁', stock: 3 });
    const f = $('#prodForm'), dlg = $('#dlgProd');
    const fld = (label, input, extra) => { input.id = input.id || 'f_' + label; return el('div', { className: 'fld' }, el('label', { htmlFor: input.id }, label, extra || ''), input); };
    const slider = (label, k, min, max, step, fmt) => {
      const o = el('output', {}, fmt(p[k])), i = el('input', { type: 'range', min, max, step });
      i.value = p[k]; i.oninput = () => { p[k] = +i.value; o.textContent = fmt(p[k]); };
      return fld(label, i, o);
    };
    const err = el('p', { className: 'err', role: 'alert' });
    const box = el('div', {}), showPic = () => box.replaceChildren(picOf(p));
    showPic();
    const name = el('input', { type: 'text', maxLength: 20, value: p.name });
    const hair = el('select', { onchange: e => { p.hair = e.target.value; showPic(); } }, ...HAIRS.map(s => el('option', { value: s[0] }, s[1])));
    hair.value = p.hair;
    const hairColor = el('input', { type: 'color', value: p.hairColor, oninput: e => { p.hairColor = e.target.value; showPic(); } });
    const skin = el('input', { type: 'color', value: p.skin, oninput: e => { p.skin = e.target.value; showPic(); } });
    const team = el('input', { type: 'text', maxLength: 4, value: p.team, oninput: e => { p.team = e.target.value.trim(); showPic(); } });
    const numb = el('input', { type: 'text', inputMode: 'numeric', maxLength: 2, value: p.num, oninput: e => { p.num = e.target.value.replace(/\D/g, ''); showPic(); } });
    const pick = (k, list) => { const i = el('select', { onchange: e => { p[k] = e.target.value; showPic(); } }, ...list.map(s => el('option', { value: s[0] }, s[1]))); i.value = p[k]; return i; };
    const gold = el('input', { type: 'checkbox', className: 'sw', checked: p.gold, onchange: e => { p.gold = e.target.checked; showPic(); } });
    const extra = el('div', {}, el('div', { className: 'two' }, fld('髮型', hair), fld('髮色', hairColor)),
      el('div', { className: 'two' }, fld('表情', pick('face', FACES)), fld('服裝', pick('outfit', OUTFITS))), fld('金色特別版', gold),
      el('div', { className: 'two' }, fld('球衣文字', team), fld('背號', numb)), fld('膚色', skin));
    const showExtra = () => { extra.hidden = p.shape !== 'player'; };
    showExtra();
    const emoji = el('input', { type: 'text', maxLength: 12, value: p.emoji, oninput: e => { p.emoji = e.target.value.trim(); showPic(); } });
    const color = el('input', { type: 'color', value: p.color, oninput: e => { p.color = e.target.value; showPic(); } });
    const shape = el('select', {}, ...SHAPES.map(s => el('option', { value: s[0] }, s[1])));
    shape.value = p.shape; shape.onchange = () => { p.shape = shape.value; showExtra(); showPic(); };
    const stock = el('input', { type: 'number', min: 0, max: 999, value: p.stock });
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
    const rm = el('button', { type: 'button', textContent: '移除照片', hidden: !p.img, onclick: () => { p.img = ''; rm.hidden = true; showPic(); } });
    file.onchange = async () => {
      err.textContent = '';
      try { if (file.files[0]) { p.img = await shrink(file.files[0]); rm.hidden = false; showPic(); } }
      catch (e) { err.textContent = '無法讀取這張圖片，請換一張 JPG 或 PNG。'; }
      file.value = '';
    };
    f.replaceChildren(el('h2', {}, orig ? '編輯商品' : '新增商品'), box, file,
      el('div', { className: 'row', style: 'margin-bottom:14px' }, el('button', { type: 'button', textContent: '上傳照片', onclick: () => file.click() }), rm),
      fld('商品名稱', name),
      el('div', { className: 'two' }, fld('外型', shape), fld('數量', stock)),
      el('div', { className: 'two' }, fld('圖案（沒有照片時）', emoji), fld('顏色', color)),
      extra, slider('大小', 'size', 40, 72, 1, v => v), slider('重量', 'weight', 0.3, 3, 0.1, v => v.toFixed(1)), err,
      el('div', { className: 'row' },
        orig && twoTap(el('button', { type: 'button', className: 'warn', textContent: '刪除' }), () => {
          this.app.data.products = this.app.data.products.filter(x => x.id !== p.id); done();
        }),
        el('button', { type: 'button', textContent: '取消', onclick: () => dlg.close() }),
        el('button', { type: 'submit', className: 'primary', textContent: '儲存' })));
    const done = () => { this.dirty = true; this.save(); dlg.close(); this.render(); };
    f.onsubmit = e => {
      e.preventDefault();
      if (!name.value.trim()) { err.textContent = '請輸入商品名稱。'; name.focus(); return; }
      p.name = name.value.trim(); p.stock = stock.value;
      const c = cleanProduct(p), l = this.app.data.products, i = l.findIndex(x => x.id === c.id);
      if (i >= 0) l[i] = c; else l.push(c);
      done();
    };
    dlg.showModal();
  },

  /* ---------- 試算 ---------- */
  test(b) {
    const out = el('p', { role: 'status' }), btn = el('button', { type: 'button', className: 'primary', textContent: '開始試算 100 局' });
    b.append(el('h3', {}, '試算中獎率'), el('p', { className: 'note' }, '用目前的設定，讓電腦玩家實際模擬 100 局。電腦會直接瞄準商品（略有誤差）、不會甩爪，結果僅供調整參數參考，不會影響代幣和統計。'), btn, out);
    btn.onclick = async () => {
      const id = ++this.sim;
      if (!this.app.data.products.some(p => p.stock > 0)) { out.textContent = '沒有可用的商品，請先新增商品或補庫存。'; return; }
      btn.disabled = true;
      const r = await simulate(this.app.data.settings, Dex.available(this.app.data.now), 100, (i, n) => { out.textContent = `模擬中 ${i} / ${n} 局`; return this.sim === id; });
      btn.disabled = false;
      if (r.cancelled) return;
      out.replaceChildren(el('strong', {}, `中獎率約 ${Math.round(r.wins / r.rounds * 100)}%`),
        `，平均 ${r.wins ? (r.rounds / r.wins).toFixed(1) : '100 以上'} 局中一次。有抓起商品的局數占 ${Math.round(r.grabs / r.rounds * 100)}%。`);
    };
  },
  stat(b) {
    const st = this.app.data.stats, rate = st.plays ? (st.wins / st.plays * 100).toFixed(1) + '%' : '–';
    const tr = (a, c) => el('tr', {}, el('td', {}, a), el('td', {}, String(c)));
    b.append(el('h3', {}, '營運統計'), el('table', {}, el('tbody', {}, tr('遊玩局數', st.plays), tr('夾中個數', st.wins), tr('每局平均夾中', rate), tr('投入代幣', st.spent), tr('目前連續沒中', this.app.data.miss))));
    b.append(el('h3', {}, '各商品夾出數量'));
    const rows = Object.values(st.by).sort((x, y) => y.n - x.n);
    b.append(rows.length ? el('table', {}, el('tbody', {}, ...rows.map(r => tr(r.name, r.n)))) : el('p', { className: 'note' }, '還沒有商品被夾出。'));
    const m = this.app.data.now;
    if (Dex.stages(m).length) {
      b.append(el('h3', {}, '圖鑑與解鎖'), el('table', {}, el('tbody', {}, ...Dex.stages(m).map(s => tr(s.name + (Dex.unlocked(m, s) ? '' : '（未解鎖）'), `${Dex.caught(m, s)}/${s.ids.length}`)))),
        el('div', { className: 'set' }, el('div', { className: 'hd' }, el('label', { htmlFor: 'unlockAll' }, '直接解鎖全部角色'),
          el('input', { type: 'checkbox', className: 'sw', id: 'unlockAll', checked: m.unlockAll, onchange: e => { m.unlockAll = e.target.checked; this.dirty = true; this.save(); this.render(); } })),
        el('p', { className: 'note' }, '開啟後不看進度，所有角色都會出現；關閉就回到依序解鎖。')),
        el('div', { className: 'row', style: 'margin-top:10px' }, twoTap(el('button', { type: 'button', className: 'warn', textContent: '圖鑑進度歸零' }), () => { m.found = {}; this.dirty = true; this.save(); this.render(); })));
    }
    b.append(el('div', { className: 'row', style: 'margin-top:18px' }, twoTap(el('button', { type: 'button', className: 'warn', textContent: '清除這台統計與全部戰利品' }), () => {
      this.app.data.stats = { plays: 0, wins: 0, spent: 0, by: {} }; this.app.data.bag = []; this.save(); this.app.hud(); this.render();
    })));
  },
  data(b) {
    const msg = el('p', { className: 'err', role: 'alert' }), file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    file.onchange = async () => {
      try {
        const d = JSON.parse(await file.files[0].text());
        if (!Array.isArray(d.products) || !d.settings) throw 0;
        const pin = this.app.data.settings.pin;
        this.app.data.settings = Object.assign(cleanSettings(d.settings), { pin });
        this.app.data.products = d.products.map(cleanProduct);
        const m = this.app.data.now, def = MACHINES[this.app.data.cur];
        if ((d.rev || 1) < (def.rev || 1)) m.products.push(...def.products.filter(p => p.rev && !m.products.some(x => x.id === p.id)).map(cleanProduct)); // 舊備份補上新角色
        if (d.found && typeof d.found === 'object') { m.found = {}; for (const s of Dex.stages(m)) for (const id of s.ids) if (d.found[id] === true) m.found[id] = true; }
        this.dirty = true; this.save(); msg.textContent = ''; this.app.toast('已匯入設定與商品');
      } catch (e) { msg.textContent = '這不是夾娃娃機的備份檔，沒有變更任何設定。'; }
      file.value = '';
    };
    b.append(el('h3', {}, '備份與搬移'), el('p', { className: 'note' }, `目前是「${this.app.data.settings.name}」。匯出和匯入都只針對這一台機台，匯入會覆蓋它的商品與參數。設定只存在這台裝置的瀏覽器裡，備份檔不含管理密碼。`), file,
      el('div', { className: 'row' }, el('button', { type: 'button', textContent: '匯出設定與商品', onclick: () => {
        const settings = { ...this.app.data.settings }; delete settings.pin;
        const u = URL.createObjectURL(new Blob([JSON.stringify({ settings, products: this.app.data.products, found: this.app.data.now.found, rev: this.app.data.now.rev }, null, 1)], { type: 'application/json' }));
        el('a', { href: u, download: `夾娃娃機設定_${this.app.data.settings.name.replace(/[\\/:*?"<>|]/g, '')}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      } }), el('button', { type: 'button', textContent: '匯入', onclick: () => file.click() })), msg,
      el('h3', {}, '還原'), el('div', { className: 'row' }, twoTap(el('button', { type: 'button', className: 'warn', textContent: '參數還原預設值（保留商品）' }), () => {
        this.app.data.settings = Object.assign(defaultSettings(), MACHINES[this.app.data.cur].set, { pin: this.app.data.settings.pin, name: this.app.data.settings.name }); this.save(); this.app.toast('已還原');
      })));
  },
};

// 照片縮到 256px 再存，避免塞爆瀏覽器儲存空間
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, 256 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.85);
  } finally { URL.revokeObjectURL(u); }
}
