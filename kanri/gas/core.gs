/* =========================================================
 * 美舟 店舗管理アプリ 共通ロジック
 * このファイルはブラウザ（お試しモード）と
 * Google Apps Script（core.gs として貼り付け）の両方で動きます。
 * ========================================================= */

var TABLES = {
  reservations: ['id', 'date', 'time', 'people', 'name', 'kana', 'phone', 'email', 'seat', 'course', 'note', 'status', 'source', 'createdAt'],
  products: ['id', 'name', 'category', 'price', 'taxRate', 'active', 'sort'],
  sales: ['id', 'datetime', 'date', 'time', 'items', 'count', 'total', 'tax8', 'tax10', 'payment', 'received', 'change', 'table', 'people', 'orderId', 'note'],
  orders: ['id', 'datetime', 'date', 'type', 'table', 'name', 'phone', 'pickupDate', 'pickupTime', 'items', 'total', 'note', 'status']
};

var DEFAULT_SETTINGS = {
  shopName: '美舟寿し',
  openTime: '11:00',
  closeTime: '21:00',
  slotMinutes: '30',
  lastReserveMinutes: '90',
  stayMinutes: '90',
  seats: 'カウンター1,カウンター2,カウンター3,テーブル1,テーブル2,座敷',
  courses: '席のみ,おまかせ握り,お祝いコース,法事コース',
  maxPerSlot: '3',
  maxPeopleOnline: '8',
  daysAhead: '60',
  sameDayCutoffMinutes: '60',
  closedWeekdays: '',
  closedDates: '',
  onlineReserve: '1',
  onlineOrder: '1',
  takeoutLeadMinutes: '60',
  notifyEmail: '',
  pin: '1234'
};

var PUBLIC_SETTING_KEYS = ['shopName', 'openTime', 'closeTime', 'slotMinutes', 'lastReserveMinutes', 'courses',
  'maxPeopleOnline', 'daysAhead', 'closedWeekdays', 'closedDates', 'onlineReserve', 'onlineOrder', 'takeoutLeadMinutes'];

var CANCEL_STATUSES = ['キャンセル', '無断キャンセル'];

function uid_() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function toMin_(t) {
  var p = String(t || '0:0').split(':');
  return Number(p[0]) * 60 + Number(p[1] || 0);
}
function toTime_(m) {
  var h = Math.floor(m / 60), mm = m % 60;
  return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
}
function weekday_(dateStr) {
  var p = dateStr.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
}
function addDays_(dateStr, n) {
  var p = dateStr.split('-');
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function splitList_(s) {
  return String(s || '').split(/[,、\n]/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
}
function isClosed_(s, date) {
  var wd = splitList_(s.closedWeekdays).map(Number);
  if (wd.indexOf(weekday_(date)) >= 0) return true;
  return splitList_(s.closedDates).indexOf(date) >= 0;
}
function slots_(s) {
  var out = [], step = Number(s.slotMinutes) || 30;
  var last = toMin_(s.closeTime) - (Number(s.lastReserveMinutes) || 0);
  for (var m = toMin_(s.openTime); m <= last; m += step) out.push(toTime_(m));
  return out;
}
function publicSettings_(s) {
  var o = {};
  PUBLIC_SETTING_KEYS.forEach(function (k) { o[k] = s[k]; });
  return o;
}
function activeProducts_(store) {
  return store.all('products').filter(function (p) { return String(p.active) !== '0'; })
    .sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); });
}
function requireText_(v, label) {
  if (!String(v || '').trim()) throw new Error(label + 'を入力してください');
  return String(v).trim();
}

function availability_(store, s, date) {
  var now = store.now();
  if (date < now.date) return { closed: true, reason: '過ぎた日付です', slots: [] };
  if (date > addDays_(now.date, Number(s.daysAhead) || 60)) return { closed: true, reason: 'まだ予約を受け付けていない日付です', slots: [] };
  if (isClosed_(s, date)) return { closed: true, reason: '定休日・休業日です', slots: [] };
  var resv = store.all('reservations').filter(function (r) {
    return r.date === date && CANCEL_STATUSES.indexOf(r.status) < 0;
  });
  var max = Number(s.maxPerSlot) || 1;
  var cutoff = toMin_(now.time) + (Number(s.sameDayCutoffMinutes) || 0);
  var list = slots_(s).map(function (t) {
    var used = resv.filter(function (r) { return r.time === t; }).length;
    var left = max - used;
    if (date === now.date && toMin_(t) < cutoff) left = 0;
    return { time: t, left: Math.max(0, left) };
  });
  return { closed: false, slots: list };
}

function itemsFromRequest_(store, items) {
  var prods = {};
  store.all('products').forEach(function (p) { prods[p.id] = p; });
  var out = [];
  (items || []).forEach(function (it) {
    var p = prods[it.id];
    var qty = Math.floor(Number(it.qty) || 0);
    if (!p || String(p.active) === '0' || qty <= 0) return;
    out.push({ id: p.id, name: p.name, price: Number(p.price), taxRate: Number(p.taxRate) || 8, qty: qty });
  });
  if (!out.length) throw new Error('商品を選んでください');
  return out;
}
function sum_(items) {
  return items.reduce(function (a, it) { return a + Number(it.price) * Number(it.qty); }, 0);
}
function itemsText_(items) {
  return items.map(function (it) { return '・' + it.name + ' ×' + it.qty + '  ' + (it.price * it.qty).toLocaleString() + '円'; }).join('\n');
}

/* ---------- メイン処理 ---------- */
function handle(req, store) {
  var a = req.action;
  var s = store.settings();
  var now = store.now();

  /* ---- お客様用（PIN不要） ---- */
  if (a === 'publicInfo') {
    return { settings: publicSettings_(s), products: activeProducts_(store), today: now.date, nowTime: now.time };
  }
  if (a === 'availability') {
    return availability_(store, s, String(req.date));
  }
  if (a === 'publicReserve') {
    if (String(s.onlineReserve) !== '1') throw new Error('現在ネット予約は受け付けていません');
    var r = req.data || {};
    var date = String(r.date), time = String(r.time);
    var people = Math.floor(Number(r.people) || 0);
    if (people < 1) throw new Error('人数を選んでください');
    if (people > (Number(s.maxPeopleOnline) || 99)) throw new Error(s.maxPeopleOnline + '名様を超えるご予約はお電話でお願いします');
    var av = availability_(store, s, date);
    if (av.closed) throw new Error(av.reason);
    var slot = av.slots.filter(function (x) { return x.time === time; })[0];
    if (!slot || slot.left <= 0) throw new Error('その時間は満席になりました。別の時間をお選びください');
    var rec = {
      id: uid_(), date: date, time: time, people: people,
      name: requireText_(r.name, 'お名前'), kana: r.kana || '',
      phone: requireText_(r.phone, '電話番号'), email: r.email || '',
      seat: '', course: r.course || '', note: r.note || '',
      status: '予約', source: 'ネット', createdAt: now.datetime
    };
    store.insert('reservations', rec);
    store.notify('【ネット予約】' + date + ' ' + time + ' ' + people + '名 ' + rec.name + '様',
      '新しいネット予約が入りました。\n\n日時：' + date + ' ' + time + '\n人数：' + people + '名\nお名前：' + rec.name +
      (rec.kana ? '（' + rec.kana + '）' : '') + '\n電話：' + rec.phone + '\nメール：' + rec.email +
      '\nコース：' + rec.course + '\nご要望：' + rec.note, rec.email ? {
        to: rec.email,
        subject: '【' + s.shopName + '】ご予約を承りました',
        body: rec.name + '様\n\n' + s.shopName + 'をご予約いただきありがとうございます。\n\n日時：' + date + ' ' + time +
          '\n人数：' + people + '名\nコース：' + rec.course + '\n\n変更・キャンセルはお電話でご連絡ください。'
      } : null);
    return { id: rec.id };
  }
  if (a === 'publicOrder') {
    if (String(s.onlineOrder) !== '1') throw new Error('現在ネット注文は受け付けていません');
    var o = req.data || {};
    var items = itemsFromRequest_(store, o.items);
    var type = o.table ? '店内' : 'テイクアウト';
    var ord = {
      id: uid_(), datetime: now.datetime, date: now.date, type: type,
      table: o.table || '', name: type === '店内' ? (o.name || '') : requireText_(o.name, 'お名前'),
      phone: type === '店内' ? '' : requireText_(o.phone, '電話番号'),
      pickupDate: type === '店内' ? now.date : requireText_(o.pickupDate, '受取日'),
      pickupTime: type === '店内' ? '' : requireText_(o.pickupTime, '受取時間'),
      items: JSON.stringify(items), total: sum_(items), note: o.note || '', status: '新規'
    };
    if (type === 'テイクアウト' && isClosed_(s, ord.pickupDate)) throw new Error('その日は休業日です');
    store.insert('orders', ord);
    store.notify('【' + type + '注文】' + (ord.table ? ord.table + '番卓' : ord.pickupDate + ' ' + ord.pickupTime + ' ' + ord.name + '様') + ' ' + ord.total.toLocaleString() + '円',
      type + 'の注文が入りました。\n\n' + (ord.table ? '卓：' + ord.table + '\n' : '受取：' + ord.pickupDate + ' ' + ord.pickupTime + '\nお名前：' + ord.name + '\n電話：' + ord.phone + '\n') +
      '\n' + itemsText_(items) + '\n\n合計：' + ord.total.toLocaleString() + '円（税込）\nご要望：' + ord.note);
    return { id: ord.id, total: ord.total };
  }

  /* ---- お店用（PIN必要） ---- */
  if (String(req.pin || '') !== String(s.pin)) throw new Error('暗証番号が違います');

  if (a === 'login') return { settings: s, products: store.all('products'), now: now };
  if (a === 'list') {
    var t = req.table;
    if (!TABLES[t]) throw new Error('不明な表です');
    var rows = store.all(t);
    if (req.from || req.to) {
      var inRange = function (d) { return !!d && (!req.from || d >= req.from) && (!req.to || d <= req.to); };
      rows = rows.filter(function (x) {
        return inRange(x.date) || (t === 'orders' && inRange(x.pickupDate));
      });
    }
    return { rows: rows, now: now };
  }
  if (a === 'save') {
    var tb = req.table, row = req.row || {};
    if (!TABLES[tb]) throw new Error('不明な表です');
    if (tb === 'reservations') {
      requireText_(row.date, '日付'); requireText_(row.time, '時間'); requireText_(row.name, 'お名前');
      if (!row.status) row.status = '予約';
    }
    if (tb === 'products') { requireText_(row.name, '商品名'); if (row.active === undefined || row.active === '') row.active = '1'; }
    if (row.id && store.get(tb, row.id)) {
      store.update(tb, row);
    } else {
      row.id = uid_();
      if (tb === 'reservations') { row.createdAt = now.datetime; if (!row.source) row.source = '店舗'; }
      store.insert(tb, row);
    }
    return { row: store.get(tb, row.id) };
  }
  if (a === 'remove') {
    if (!TABLES[req.table]) throw new Error('不明な表です');
    store.remove(req.table, req.id);
    return { ok: true };
  }
  if (a === 'saveSettings') {
    var ns = req.settings || {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      if (ns[k] !== undefined) s[k] = String(ns[k]);
    });
    if (!String(s.pin).trim()) throw new Error('暗証番号は空にできません');
    store.saveSettings(s);
    return { settings: s };
  }
  if (a === 'checkout') {
    var c = req.data || {};
    var its = (c.items || []).map(function (it) {
      return { id: it.id || '', name: String(it.name), price: Number(it.price) || 0, taxRate: Number(it.taxRate) || 8, qty: Math.floor(Number(it.qty) || 0) };
    }).filter(function (it) { return it.qty > 0; });
    if (!its.length) throw new Error('商品がありません');
    var total = sum_(its) - (Math.floor(Number(c.discount) || 0));
    var t8 = 0, t10 = 0;
    its.forEach(function (it) {
      var amt = it.price * it.qty;
      if (it.taxRate === 10) t10 += amt; else t8 += amt;
    });
    var received = Math.floor(Number(c.received) || 0);
    if (c.payment === '現金' && received && received < total) throw new Error('お預かり金額が足りません');
    var sale = {
      id: uid_(), datetime: now.datetime, date: now.date, time: now.time,
      items: JSON.stringify(its), count: its.reduce(function (x, it) { return x + it.qty; }, 0),
      total: total, tax8: Math.floor(t8 * 8 / 108), tax10: Math.floor(t10 * 10 / 110),
      payment: c.payment || '現金', received: c.payment === '現金' ? (received || total) : total,
      change: c.payment === '現金' ? Math.max(0, (received || total) - total) : 0,
      table: c.table || '', people: c.people || '', orderId: c.orderId || '',
      note: (Number(c.discount) ? '値引' + Number(c.discount) + '円 ' : '') + (c.note || '')
    };
    store.insert('sales', sale);
    if (c.orderId) {
      var od = store.get('orders', c.orderId);
      if (od) { od.status = '会計済'; store.update('orders', od); }
    }
    return { sale: sale };
  }
  throw new Error('不明な操作です: ' + a);
}
