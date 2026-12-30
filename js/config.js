/* 設定定義、預設值、儲存 */
'use strict';

// 後台畫面由這份表自動產生；要新增參數時在這裡加一筆即可
const SETTING_TABS = [
  { id: 'claw', name: '爪子', groups: [
    { title: '爪力', note: '爪力約 50% 時，剛好抓得住重量 1.0 的商品；商品越重、抓得越偏，需要的爪力越高。', items: [
      { k: 'gripLift', t: 'range', label: '上升爪力', min: 0, max: 100, step: 1, unit: '%', def: 50, help: '閉爪後往上拉時的力道。' },
      { k: 'gripMove', t: 'range', label: '移動爪力', min: 0, max: 100, step: 1, unit: '%', def: 34, help: '到頂之後移往洞口時的力道，調低就容易半路掉。' },
      { k: 'gripVar', t: 'range', label: '爪力浮動', min: 0, max: 50, step: 1, unit: '±%', def: 15, help: '每一局隨機增減的幅度，0 代表每局完全相同。' },
      { k: 'clawSize', t: 'range', label: '爪子大小', min: 80, max: 130, step: 5, unit: '%', def: 100 },
    ]},
    { title: '頂到天車', items: [
      { k: 'topRelease', t: 'select', label: '頂到天車時', def: 'keep', opts: [['keep', '不放爪'], ['weak', '鬆一下（爪力瞬間變弱）'], ['open', '完全放爪']], help: '選「完全放爪」時，商品會帶著甩動的速度飛出去，可以靠甩爪丟進洞口。' },
      { k: 'topShake', t: 'range', label: '撞頂震動', min: 0, max: 100, step: 5, unit: '%', def: 30, help: '撞到天車時的晃動，越大商品越容易滑落。' },
    ]},
    { title: '內丟', items: [
      { k: 'innerDrop', t: 'toggle', label: '開啟內丟', def: false, help: '夾到商品移往洞口的途中，爪子提前鬆開，把商品丟回機台內。' },
      { k: 'innerChance', t: 'range', label: '內丟機率', min: 0, max: 100, step: 5, unit: '%', def: 30, when: 'innerDrop' },
    ]},
    { title: '甩爪', items: [
      { k: 'swing', t: 'toggle', label: '允許甩爪', def: true, help: '關閉後爪子不會晃動。' },
      { k: 'swingGain', t: 'range', label: '甩動幅度', min: 10, max: 100, step: 5, unit: '%', def: 45, when: 'swing' },
      { k: 'swingDamp', t: 'range', label: '停晃速度', min: 5, max: 100, step: 5, unit: '%', def: 35, when: 'swing', help: '越高，甩動後越快靜止。' },
    ]},
    { title: '捏薄', note: '下爪途中，爪尖剛碰到商品上緣時按「收爪」，會捏住上緣把商品往爪子方向拖並翻動。太早收會抓空，太晚收就是一般夾法。', items: [
      { k: 'pinch', t: 'toggle', label: '開啟捏薄', def: true, help: '需同時開啟下方的「下爪途中可再按一次收爪」。上升爪力越大，商品會被提得越高。' },
      { k: 'pinchRange', t: 'range', label: '判定範圍', min: 10, max: 60, step: 5, unit: '%', def: 40, when: 'pinch', help: '爪尖深入商品高度多少以內算捏薄，越大越容易成功。40% 約有 0.17 秒可以按。' },
    ]},
    { title: '速度與操作', items: [
      { k: 'moveSpeed', t: 'range', label: '天車移動速度', min: 40, max: 200, step: 10, unit: '%', def: 100 },
      { k: 'dropSpeed', t: 'range', label: '下爪速度', min: 40, max: 200, step: 10, unit: '%', def: 100 },
      { k: 'liftSpeed', t: 'range', label: '上升速度', min: 40, max: 200, step: 10, unit: '%', def: 100 },
      { k: 'earlyClose', t: 'toggle', label: '下爪途中可再按一次收爪', def: true },
      { k: 'liftControl', t: 'toggle', label: '上升途中可操作搖桿', def: false, help: '開啟後玩家可邊上升邊甩。' },
    ]},
  ]},
  { id: 'rule', name: '規則', groups: [
    { title: '保底', items: [
      { k: 'pity', t: 'toggle', label: '開啟保底', def: true, help: '保底局爪力全滿、不內丟、頂到天車不放爪，直到夾中才重新計算。' },
      { k: 'pityCount', t: 'range', label: '保底遊玩次數', min: 1, max: 100, step: 1, unit: '次', def: 10, when: 'pity', help: '連續沒中時，第幾次開始進入保底。' },
      { k: 'pityAssist', t: 'toggle', label: '保底局自動對位', def: true, when: 'pity', help: '下爪時自動移到最近的商品上方，避免玩家抓空。' },
      { k: 'pityShow', t: 'toggle', label: '讓玩家看到保底進度', def: true, when: 'pity' },
    ]},
    { title: '遊玩', items: [
      { k: 'playTime', t: 'range', label: '每局操作時間', min: 5, max: 99, step: 1, unit: '秒', def: 30, help: '時間到會自動下爪。' },
      { k: 'free', t: 'toggle', label: '免費遊玩', def: false },
      { k: 'price', t: 'range', label: '每局代幣', min: 1, max: 20, step: 1, unit: '枚', def: 1, unless: 'free' },
      { k: 'coins', t: 'range', label: '每次發放代幣', min: 1, max: 200, step: 1, unit: '枚', def: 30, unless: 'free' },
      { k: 'autoCoins', t: 'toggle', label: '代幣用完自動再發放', def: true, unless: 'free' },
    ]},
  ]},
  { id: 'cab', name: '機台', groups: [
    { title: '機台', items: [
      { k: 'name', t: 'text', label: '機台名稱', max: 12, def: '夾夾樂' },
      { k: 'fieldCount', t: 'range', label: '台面商品數量', min: 3, max: 42, step: 1, unit: '個', def: 24 },
      { k: 'baffle', t: 'range', label: '洞口擋板高度', min: 0, max: 200, step: 10, unit: '%', def: 80, help: '越高，甩過來的商品越不容易進洞。沒被夾起的商品不會自己掉進洞。' },
      { k: 'infinite', t: 'toggle', label: '無限庫存', def: true, help: '開啟時，商品的「數量」只當作出現比例；關閉時夾走就會扣庫存。' },
      { k: 'refill', t: 'toggle', label: '夾中後自動補貨', def: true },
      { k: 'sound', t: 'toggle', label: '音效', def: true },
      { k: 'pin', t: 'text', label: '管理密碼', max: 8, def: '0000', numeric: true, help: '只防止玩家誤入後台，不是真正的資安保護。' },
    ]},
  ]},
];

const PRESETS = {
  '佛心': { gripLift: 85, gripMove: 78, gripVar: 5, topRelease: 'keep', topShake: 10, innerDrop: false, pityCount: 5 },
  '標準': { gripLift: 50, gripMove: 34, gripVar: 15, topRelease: 'keep', topShake: 30, innerDrop: false, pityCount: 10 },
  '困難': { gripLift: 46, gripMove: 30, gripVar: 20, topRelease: 'weak', topShake: 60, innerDrop: true, innerChance: 40, pityCount: 25 },
  '甩爪台': { gripLift: 85, gripMove: 80, gripVar: 5, topRelease: 'open', topShake: 20, innerDrop: false, swing: true, swingGain: 85, swingDamp: 15, liftControl: true, baffle: 40, pityCount: 20 },
};

const SHAPES = [['bear', '小熊玩偶'], ['bunny', '兔子玩偶'], ['ball', '圓球'], ['box', '方盒'], ['player', '球員娃娃'], ['basketball', '籃球']];
const HAIRS = [['buzz', '平頭'], ['pomp', '飛機頭'], ['bangs', '長瀏海'], ['neat', '短髮'], ['curl', '捲髮'], ['flat', '方頭'], ['spiky', '朝天頭'], ['coach', '白髮眼鏡']];

const DEFAULT_PRODUCTS = [
  { id: 'p1', name: '奶茶小熊', shape: 'bear', color: '#c98d5a', emoji: '🧋', img: '', size: 58, weight: 1.0, stock: 6 },
  { id: 'p2', name: '草莓兔兔', shape: 'bunny', color: '#f7a8b8', emoji: '🍓', img: '', size: 56, weight: 0.9, stock: 6 },
  { id: 'p3', name: '扭蛋球', shape: 'ball', color: '#2fb5a8', emoji: '⭐', img: '', size: 46, weight: 0.7, stock: 5 },
  { id: 'p4', name: '零食箱', shape: 'box', color: '#ffb52e', emoji: '🍪', img: '', size: 56, weight: 1.2, stock: 4 },
  { id: 'p5', name: '藍牙耳機', shape: 'box', color: '#e9edf0', emoji: '🎧', img: '', size: 48, weight: 0.8, stock: 2 },
  { id: 'p6', name: '巨無霸熊', shape: 'bear', color: '#7d8fd1', emoji: '💎', img: '', size: 70, weight: 1.4, stock: 1 },
];

const SLAM_PRODUCTS = [
  { id: 's1', name: '櫻木花道', shape: 'player', color: '#c8202f', team: '湘北', num: '10', hair: 'buzz', hairColor: '#d2351f', skin: '#f3c9a0', emoji: '🏀', size: 60, weight: 1.0, stock: 5 },
  { id: 's2', name: '流川楓', shape: 'player', color: '#c8202f', team: '湘北', num: '11', hair: 'bangs', hairColor: '#17171c', skin: '#f7d8b8', emoji: '🏀', size: 59, weight: 1.0, stock: 5 },
  { id: 's3', name: '三井壽', shape: 'player', color: '#c8202f', team: '湘北', num: '14', hair: 'neat', hairColor: '#20232e', skin: '#f3c9a0', emoji: '🏀', size: 58, weight: 0.9, stock: 5 },
  { id: 's4', name: '宮城良田', shape: 'player', color: '#c8202f', team: '湘北', num: '7', hair: 'curl', hairColor: '#4a2f22', skin: '#dba775', emoji: '🏀', size: 54, weight: 0.8, stock: 5 },
  { id: 's5', name: '赤木剛憲', shape: 'player', color: '#c8202f', team: '湘北', num: '4', hair: 'flat', hairColor: '#1a1a1a', skin: '#c98f60', emoji: '🏀', size: 68, weight: 1.4, stock: 3 },
  { id: 's6', name: '仙道彰', shape: 'player', color: '#f4f6fa', team: '陵南', num: '7', hair: 'spiky', hairColor: '#1c1f2b', skin: '#f3c9a0', emoji: '🏀', size: 57, weight: 1.0, stock: 3 },
  { id: 's7', name: '安西教練', shape: 'player', color: '#e8e2d2', team: '', num: '', hair: 'coach', hairColor: '#f2f2f2', skin: '#f3c9a0', emoji: '🏀', size: 66, weight: 1.3, stock: 2 },
  { id: 's8', name: '籃球', shape: 'basketball', color: '#d9702b', emoji: '🏀', size: 50, weight: 0.8, stock: 4 },
];

// 內建機台；要再加一台時，在這裡加一筆並在 style.css 補上同名的面板配色
const MACHINES = [
  { id: 'classic', name: '夾夾樂', products: DEFAULT_PRODUCTS, set: {} },
  { id: 'slam', name: '灌籃高手', products: SLAM_PRODUCTS, set: { fieldCount: 22 } },
];
const THEMES = {
  classic: { body: '#ffc933', trim: '#ff5a4a', wall: 'rays', floor: 'check' },
  slam: { body: '#b81d2b', trim: '#1f1a1a', wall: 'gym', floor: 'wood' },
};
const GLOBAL_KEYS = ['pin', 'sound', 'coins', 'autoCoins']; // 所有機台共用的設定

function eachSetting(fn) {
  for (const tab of SETTING_TABS) for (const g of tab.groups) for (const s of g.items) fn(s);
}
function defaultSettings() {
  const o = {};
  eachSetting(s => { o[s.k] = s.def; });
  return o;
}
// 匯入或讀檔的資料一律經過這裡，避免壞值進入遊戲
function cleanSettings(raw) {
  const o = defaultSettings();
  if (!raw || typeof raw !== 'object') return o;
  eachSetting(s => {
    const v = raw[s.k];
    if (v === undefined || v === null) return;
    if (s.t === 'range') { const n = Number(v); if (isFinite(n)) o[s.k] = Math.min(s.max, Math.max(s.min, n)); }
    else if (s.t === 'toggle') o[s.k] = v === true;
    else if (s.t === 'select') { if (s.opts.some(x => x[0] === v)) o[s.k] = v; }
    else {
      let str = String(v).slice(0, s.max);
      if (s.numeric) str = str.replace(/\D/g, '');
      if (str.trim()) o[s.k] = str;
    }
  });
  return o;
}
function cleanProduct(p, i) {
  const num = (v, a, b, d) => { const n = Number(v); return isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
  p = p || {};
  return {
    id: String(p.id || 'p' + Date.now() + '_' + i).slice(0, 40),
    name: String(p.name || '未命名商品').slice(0, 20),
    shape: SHAPES.some(s => s[0] === p.shape) ? p.shape : 'box',
    color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#ffb52e',
    team: String(p.team || '').slice(0, 4),
    num: String(p.num === undefined || p.num === null ? '' : p.num).replace(/\D/g, '').slice(0, 2),
    hair: HAIRS.some(h => h[0] === p.hair) ? p.hair : 'neat',
    hairColor: /^#[0-9a-f]{6}$/i.test(p.hairColor) ? p.hairColor : '#20232e',
    skin: /^#[0-9a-f]{6}$/i.test(p.skin) ? p.skin : '#f3c9a0',
    emoji: String(p.emoji || '').slice(0, 12),
    img: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.img || '') ? p.img : '',
    size: num(p.size, 40, 72, 55),
    weight: num(p.weight, 0.3, 3, 1),
    stock: Math.round(num(p.stock, 0, 999, 1)),
  };
}

const Store = {
  KEY: 'claw-pwa-v1',
  load() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { /* 首次使用或資料損壞 */ }
    // 舊版只有一台機台：原有的商品、參數、統計整組搬到第一台
    const saved = Array.isArray(d.machines) ? d.machines : (d.settings || d.products) ? [{ ...d, id: 'classic' }] : [];
    const machines = MACHINES.map(def => {
      const m = saved.find(x => x && x.id === def.id) || {}, st = m.stats || {};
      return {
        id: def.id,
        settings: cleanSettings(m.settings || { ...def.set, name: def.name }),
        products: (Array.isArray(m.products) ? m.products : def.products).map(cleanProduct),
        miss: Number.isFinite(m.miss) ? m.miss : 0,
        stats: { plays: +st.plays || 0, wins: +st.wins || 0, spent: +st.spent || 0, by: (st.by && typeof st.by === 'object') ? st.by : {} },
      };
    });
    const data = {
      machines, cur: Math.max(0, machines.findIndex(m => m.id === d.cur)),
      coins: Number.isFinite(d.coins) ? d.coins : machines[0].settings.coins,
      bag: Array.isArray(d.bag) ? d.bag.slice(0, 200) : [],
      get now() { return this.machines[this.cur]; },
      syncGlobal() { for (const m of this.machines) for (const k of GLOBAL_KEYS) m.settings[k] = this.now.settings[k]; },
    };
    // data.settings、products、miss、stats 一律指向目前這台
    for (const k of ['settings', 'products', 'miss', 'stats']) Object.defineProperty(data, k, { get() { return this.now[k]; }, set(v) { this.now[k] = v; } });
    if (!Array.isArray(d.machines)) { const c = data.cur; data.cur = 0; data.syncGlobal(); data.cur = c; }
    return data;
  },
  save(data) {
    try {
      data.syncGlobal();
      localStorage.setItem(this.KEY, JSON.stringify({ machines: data.machines, cur: data.now.id, coins: data.coins, bag: data.bag }));
      return true;
    } catch (e) { return false; }
  },
};