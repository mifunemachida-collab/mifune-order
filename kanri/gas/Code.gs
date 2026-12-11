/* =========================================================
 * 美舟 店舗管理アプリ　Googleスプレッドシート連携
 * 使い方：
 *  1. 新しいGoogleスプレッドシートを作る
 *  2. 拡張機能 → Apps Script を開く
 *  3. このファイル（Code.gs）と core.gs（core.js の中身）を貼り付ける
 *  4. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
 *     次のユーザーとして実行：自分 ／ アクセスできるユーザー：全員
 *  5. 表示された「ウェブアプリURL」を config.js に貼る
 * ========================================================= */

function doGet(e) {
  return out_({ ok: true, data: 'mifune respo api' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var write = ['publicReserve', 'publicOrder', 'save', 'remove', 'saveSettings', 'checkout'].indexOf(req.action) >= 0;
    if (write) lock.waitLock(20000);
    var data = handle(req, SheetStore);
    return out_({ ok: true, data: data });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

var SHEET_NAMES = { reservations: '予約', products: '商品', sales: '売上', orders: '注文', settings: '設定' };

var SheetStore = {
  _cache: {},
  sheet: function (t) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var name = SHEET_NAMES[t];
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      var cols = t === 'settings' ? ['key', 'value'] : TABLES[t];
      sh.getRange('A:Z').setNumberFormat('@');
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#f3e9dc');
      sh.setFrozenRows(1);
      if (t === 'products') this._seedProducts(sh);
    }
    return sh;
  },
  _seedProducts: function (sh) {
    var P = [['特上握り', '握り', 3800, 8], ['上握り', '握り', 2800, 8], ['並握り', '握り', 1800, 8], ['ちらし寿司', 'ちらし・丼', 2200, 8],
      ['鉄火巻', '巻物', 900, 8], ['かっぱ巻', '巻物', 450, 8], ['茶碗蒸し', '一品', 550, 8], ['赤だし', '一品', 330, 8],
      ['生ビール', '飲み物', 650, 10], ['ウーロン茶', '飲み物', 300, 10]];
    var rows = P.map(function (p, i) { return ['p' + (i + 1), p[0], p[1], String(p[2]), String(p[3]), '1', String(i + 1)]; });
    sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  },
  all: function (t) {
    var sh = this.sheet(t), cols = TABLES[t];
    var last = sh.getLastRow();
    if (last < 2) return [];
    var vals = sh.getRange(2, 1, last - 1, cols.length).getDisplayValues();
    return vals.filter(function (r) { return r[0]; }).map(function (r) {
      var o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o;
    });
  },
  _rowIndex: function (t, id) {
    var sh = this.sheet(t), last = sh.getLastRow();
    if (last < 2) return -1;
    var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
    return -1;
  },
  get: function (t, id) {
    var r = this._rowIndex(t, id);
    if (r < 0) return null;
    var cols = TABLES[t], v = this.sheet(t).getRange(r, 1, 1, cols.length).getDisplayValues()[0], o = {};
    cols.forEach(function (c, i) { o[c] = v[i]; });
    return o;
  },
  insert: function (t, row) {
    var cols = TABLES[t];
    this.sheet(t).appendRow(cols.map(function (c) { return row[c] == null ? '' : String(row[c]); }));
  },
  update: function (t, row) {
    var r = this._rowIndex(t, row.id);
    if (r < 0) return this.insert(t, row);
    var cur = this.get(t, row.id), cols = TABLES[t];
    var vals = cols.map(function (c) { return row[c] !== undefined ? (row[c] == null ? '' : String(row[c])) : cur[c]; });
    this.sheet(t).getRange(r, 1, 1, cols.length).setValues([vals]);
  },
  remove: function (t, id) {
    var r = this._rowIndex(t, id);
    if (r > 0) this.sheet(t).deleteRow(r);
  },
  settings: function () {
    var s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    var sh = this.sheet('settings'), last = sh.getLastRow();
    if (last >= 2) sh.getRange(2, 1, last - 1, 2).getDisplayValues().forEach(function (r) { if (r[0]) s[r[0]] = r[1]; });
    return s;
  },
  saveSettings: function (s) {
    var sh = this.sheet('settings');
    var keys = Object.keys(s);
    if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
    sh.getRange(2, 1, keys.length, 2).setValues(keys.map(function (k) { return [k, String(s[k])]; }));
  },
  now: function () {
    var d = new Date(), tz = 'Asia/Tokyo';
    return {
      date: Utilities.formatDate(d, tz, 'yyyy-MM-dd'),
      time: Utilities.formatDate(d, tz, 'HH:mm'),
      datetime: Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm:ss')
    };
  },
  notify: function (subject, body, customerMail) {
    var s = this.settings();
    try {
      if (s.notifyEmail) MailApp.sendEmail(s.notifyEmail, subject, body);
      if (customerMail && customerMail.to) MailApp.sendEmail(customerMail.to, customerMail.subject, customerMail.body, { name: s.shopName, replyTo: s.notifyEmail || undefined });
    } catch (e) { console.error(e); }
  }
};

/* 最初に一度だけ実行：シートを作り、メール送信の許可を出します */
function setup() {
  ['reservations', 'products', 'sales', 'orders', 'settings'].forEach(function (t) { SheetStore.sheet(t); });
  var s = SheetStore.settings();
  if (!s.notifyEmail) s.notifyEmail = Session.getActiveUser().getEmail();
  SheetStore.saveSettings(s);
  MailApp.getRemainingDailyQuota();
}
