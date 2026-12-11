/* 美舟 店舗管理アプリ 共通部品 */
(function () {
  var API_URL = (window.RESPO_CONFIG && window.RESPO_CONFIG.API_URL) || '';
  window.DEMO = !API_URL;

  /* ---------- お試しモード用：この端末に保存 ---------- */
  var KEY = 'mifune_respo_demo_v1';
  function load() {
    try { var d = JSON.parse(localStorage.getItem(KEY)); if (d && d.reservations) return d; } catch (e) {}
    return seed();
  }
  function persist(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function seed() {
    var db = { reservations: [], products: [], sales: [], orders: [], settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) };
    var P = [
      ['特上握り', '握り', 3800, 8], ['上握り', '握り', 2800, 8], ['並握り', '握り', 1800, 8],
      ['ちらし寿司', 'ちらし・丼', 2200, 8], ['海鮮丼', 'ちらし・丼', 2000, 8],
      ['鉄火巻', '巻物', 900, 8], ['かっぱ巻', '巻物', 450, 8], ['太巻', '巻物', 1200, 8],
      ['茶碗蒸し', '一品', 550, 8], ['赤だし', '一品', 330, 8],
      ['生ビール', '飲み物', 650, 10], ['瓶ビール', '飲み物', 750, 10], ['日本酒 一合', '飲み物', 800, 10], ['ウーロン茶', '飲み物', 300, 10]
    ];
    P.forEach(function (p, i) { db.products.push({ id: 'p' + (i + 1), name: p[0], category: p[1], price: String(p[2]), taxRate: String(p[3]), active: '1', sort: String(i + 1) }); });
    var n = now();
    [['12:00', 2, '山田', 'カウンター1', 'おまかせ握り'], ['18:00', 4, '佐藤', 'テーブル1', 'お祝いコース'], ['19:00', 6, '鈴木', '座敷', '法事コース']].forEach(function (r) {
      db.reservations.push({ id: Math.random().toString(36).slice(2), date: n.date, time: r[0], people: String(r[1]), name: r[2], kana: '', phone: '090-0000-0000', email: '', seat: r[3], course: r[4], note: '', status: '予約', source: '電話', createdAt: n.datetime });
    });
    persist(db);
    return db;
  }
  function now() {
    var d = new Date();
    var p = function (x) { return ('0' + x).slice(-2); };
    var date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    var time = p(d.getHours()) + ':' + p(d.getMinutes());
    return { date: date, time: time, datetime: date + ' ' + time + ':' + p(d.getSeconds()) };
  }
  var demoStore = {
    db: null,
    _db: function () { return this.db || (this.db = load()); },
    all: function (t) { return JSON.parse(JSON.stringify(this._db()[t] || [])); },
    get: function (t, id) { var r = (this._db()[t] || []).filter(function (x) { return x.id === id; })[0]; return r ? JSON.parse(JSON.stringify(r)) : null; },
    insert: function (t, row) { var o = {}; TABLES[t].forEach(function (c) { o[c] = row[c] == null ? '' : String(row[c]); }); this._db()[t].push(o); persist(this.db); },
    update: function (t, row) { var arr = this._db()[t]; for (var i = 0; i < arr.length; i++) if (arr[i].id === row.id) { TABLES[t].forEach(function (c) { if (row[c] !== undefined) arr[i][c] = row[c] == null ? '' : String(row[c]); }); } persist(this.db); },
    remove: function (t, id) { this._db()[t] = this._db()[t].filter(function (x) { return x.id !== id; }); persist(this.db); },
    settings: function () { var s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)); var cur = this._db().settings || {}; Object.keys(cur).forEach(function (k) { s[k] = cur[k]; }); return s; },
    saveSettings: function (s) { this._db().settings = s; persist(this.db); },
    now: now,
    notify: function () {}
  };

  window.api = function (action, data) {
    var req = Object.assign({ action: action }, data || {});
    if (window.DEMO) {
      return new Promise(function (resolve, reject) {
        try { demoStore.db = load(); resolve(JSON.parse(JSON.stringify(handle(req, demoStore)))); } catch (e) { reject(e); }
      });
    }
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'エラーが発生しました'); return j.data; });
  };
  window.resetDemo = function () { localStorage.removeItem(KEY); };

  /* ---------- 便利関数 ---------- */
  window.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.yen = function (n) { return '¥' + (Number(n) || 0).toLocaleString(); };
  window.$ = function (s, el) { return (el || document).querySelector(s); };
  window.$$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  window.WD = ['日', '月', '火', '水', '木', '金', '土'];
  window.fmtDate = function (d) { if (!d) return ''; var p = d.split('-'); return Number(p[1]) + '月' + Number(p[2]) + '日(' + WD[weekday_(d)] + ')'; };
  window.parseItems = function (s) { try { return JSON.parse(s) || []; } catch (e) { return []; } };
  window.toast = function (msg, bad) {
    var t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  };
  window.nowLocal = now;
})();
