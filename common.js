var API_URL = 'https://script.google.com/macros/s/AKfycbzJsF81Q1tzh0ryWh0kcoNZMsTXn9rbL4vxcGpdiQL2UZul9Z2pJMzFmRtpV3woMY37/exec';
var $ = function (id) { return document.getElementById(id); };

var store = {
  get: function () { try { return JSON.parse(localStorage.getItem('mm_session') || 'null'); } catch (e) { return null; } },
  set: function (v) { try { localStorage.setItem('mm_session', JSON.stringify(v)); } catch (e) {} },
  clear: function () { try { localStorage.removeItem('mm_session'); } catch (e) {} }
};
var session = store.get();
var offset = 0;
var offsetReady = false;
var bestRtt = 1e9;
var state = null;
var pingTimer = null;
var inflight = false;
var currentRenderFn = null;

// Start from the last known state so the timer shows right away on page load
// instead of sitting at 0 until the slow server replies.
try {
  var cachedState = JSON.parse(localStorage.getItem('mm_state') || 'null');
  if (cachedState && session && cachedState.u === session.u && cachedState.s && cachedState.s.drawAt) {
    state = cachedState.s;
    offset = Number(cachedState.off) || 0;
    offsetReady = true;
    bestRtt = 1500;
  }
} catch (e) {}

function run(fn, a, b, c, d, e) {
  return fetch(API_URL, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: fn.replace('api_', ''), a: a, b: b, c: c, d: d, e: e })
  }).then(function (r) { return r.json(); });
}

/* ---------- persistent outbox: actions survive page navigation ---------- */

var OUTBOX_KEY = 'mm_outbox';

function outboxRead() {
  try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]') || []; } catch (e) { return []; }
}
function outboxWrite(list) {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)); } catch (e) {}
}
function outboxRemove(id) {
  var list = outboxRead();
  var next = list.filter(function (e) { return e.id !== id; });
  if (next.length !== list.length) outboxWrite(next);
  return next;
}

/**
 * Queue an action so it is sent to the server even if the user leaves the page
 * before the reply arrives. It is retried on every page load, on visibility,
 * on reconnect, and on a timer.
 *
 * Dedupe:
 *   opts.key  - replacing key, "last wins". React/undo/react collapses to one
 *               call. Delete of the same id also collapses.
 *   opts.id   - the client-generated id for creates. Sent to the server as
 *               body.f so a retry cannot create a duplicate row.
 */
function outboxEnqueue(action, a, b, c, d, e, opts) {
  opts = opts || {};
  var list = outboxRead();
  var entry = {
    id: opts.id || ('o_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)),
    action: action, a: a, b: b, c: c, d: d, e: e,
    extra: opts.extra || null, key: opts.key || '', ts: Date.now()
  };
  if (opts.key) list = list.filter(function (x) { return x.key !== opts.key; });
  if (opts.id)  list = list.filter(function (x) { return x.id !== opts.id; });
  list.push(entry);
  outboxWrite(list);
  outboxFlush();
  return entry;
}

var outboxFlushing = false;
var outboxRetryTimer = null;
var outboxOnDone = null;

function scheduleOutboxRetry() {
  if (outboxRetryTimer) return;
  outboxRetryTimer = setTimeout(function () {
    outboxRetryTimer = null;
    outboxFlush();
  }, 8000);
}

async function outboxFlush() {
  if (outboxFlushing || !session) return;
  outboxFlushing = true;
  var progressed = false;
  var blocked = false;
  try {
    var list = outboxRead();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var body = {
        action: String(e.action).replace('api_', ''),
        a: e.a, b: e.b, c: e.c, d: e.d, e: e.e
      };
      if (e.extra) for (var k in e.extra) body[k] = e.extra[k];
      var r;
      try {
        r = await fetch(API_URL, {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body)
        }).then(function (x) { return x.json(); });
      } catch (err) {
        blocked = true;
        break;
      }
      if (!r || !r.ok) {
        if (r && r.auth) { leaveLocal('Please log in again.'); return; }
        // Server rejected this action; drop it so it doesn't jam the queue.
        outboxRemove(e.id);
        if (e.action === 'api_chatsend' && typeof onChatResult === 'function') onChatResult(e, r || { ok: false });
        progressed = true;
        continue;
      }
      outboxRemove(e.id);
      progressed = true;
      if (e.action === 'api_chatsend' && typeof onChatResult === 'function') {
        try { onChatResult(e, r); } catch (er) {}
      }
      if (typeof outboxOnDone === 'function') {
        try { outboxOnDone(e, r); } catch (er) {}
      }
    }
  } finally {
    outboxFlushing = false;
  }
  if (blocked) { scheduleOutboxRetry(); }
  else if (progressed && outboxRead().length > 0) { setTimeout(outboxFlush, 50); }
}

function fmtDate(ms) {
  try {
    return new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(new Date(ms)) + ' (Philippine time)';
  } catch (e) { return new Date(ms).toLocaleString(); }
}
function pad(n) { return n < 10 ? '0' + n : String(n); }

function requireAuth() {
  if (!session || !session.u || !session.t) {
    location.replace('index.html');
    return false;
  }
  return true;
}

function leaveLocal(msg) {
  stopPing();
  store.clear();
  session = null;
  state = null;
  var url = 'index.html';
  if (msg) url += '?msg=' + encodeURIComponent(msg);
  location.replace(url);
}

async function pingOnce(renderFn) {
  if (!session || inflight) return;
  inflight = true;
  var t0 = Date.now();
  try {
    var r = await run('api_ping', session.u, session.t, (window.anonToggleReady && !anonOn()) ? 'monito-anon' : '');
    var t1 = Date.now();
    if (!r.ok) {
      if (r.auth) { leaveLocal('Please log in again.'); return; }
      var net = $('net'); if (net) net.textContent = r.error;
      return;
    }
    // The server is slow and its delay is uneven, so one reply can make the
    // clock estimate jump by seconds. Only trust the replies with the shortest
    // round trip; slower ones are ignored so the countdown never jumps.
    var rtt = t1 - t0;
    var newOff = r.now - (t0 + t1) / 2;
    if (!offsetReady || rtt <= bestRtt) {
      offset = newOff;
      bestRtt = rtt;
      offsetReady = true;
    } else {
      bestRtt += 100;
    }
    state = r;
    try { localStorage.setItem('mm_state', JSON.stringify({ u: session.u, off: offset, s: r })); } catch (e) {}
    try { updateBadges(); } catch (e) {}
    var net = $('net'); if (net) net.textContent = '';
    if (typeof renderFn === 'function') renderFn(r);
    if (typeof maybeMountTestTool === 'function') maybeMountTestTool(r);
  } catch (e) {
    var net = $('net'); if (net) net.textContent = 'Connection lost. Trying again...';
  } finally {
    inflight = false;
  }
}

function startPing(renderFn) {
  currentRenderFn = renderFn;
  stopPing();
  if (document.visibilityState === 'visible') {
    pingOnce(renderFn);
    pingTimer = setInterval(function () { pingOnce(currentRenderFn); }, 20000);
  }
}
function stopPing() { if (pingTimer) { clearInterval(pingTimer); pingTimer = null; } }

document.addEventListener('visibilitychange', function () {
  if (!session) return;
  if (document.visibilityState === 'visible') {
    startPing(currentRenderFn);
    outboxFlush();
  } else stopPing();
});
window.addEventListener('online', function () {
  outboxFlush();
});
window.addEventListener('pagehide', function () {
  if (!session) return;
  // Best effort: the keepalive fetches keep running after the page is gone.
  try { outboxFlush(); } catch (e) {}
  try { navigator.sendBeacon(API_URL, JSON.stringify({ action: 'leave', a: session.u, b: session.t })); } catch (e) {}
});

// On every page load, retry anything a previous page left behind.
setTimeout(function () { try { outboxFlush(); } catch (e) {} }, 200);

function apiLogout() {
  var s = session;
  leaveLocal('');
  try { run('api_logout', s.u, s.t); } catch (e) {}
}

/* ---------- tab bar dots: green = someone else online, red = something new ---------- */

(function () {
  var st = document.createElement('style');
  st.textContent =
    '.tabbar button .nbadge{position:absolute;top:9px;left:calc(50% + 7px);width:11px;height:11px;border-radius:50%;border:2px solid var(--surface);display:none;pointer-events:none;box-sizing:content-box;margin:0;padding:0}' +
    '.tabbar button .nbadge.show{display:block}' +
    '.tabbar button .nbadge.green{background:var(--on)}' +
    '.tabbar button .nbadge.red{background:#E5304A}';
  document.head.appendChild(st);
})();

var currentTab = '';
/* Anonymous mode: always ON, unless testtool.js is present and switched OFF. */
function anonOn() {
  if (!window.anonToggleReady) return true;
  try { return localStorage.getItem('mm_anon') !== '0'; } catch (e) { return true; }
}

function seenKey(t) { return 'mm_seen_' + t + '_' + (session && session.u ? String(session.u).toLowerCase() : ''); }
function getSeen(t) { try { return Number(localStorage.getItem(seenKey(t))) || 0; } catch (e) { return 0; } }
function setSeen(t, v) { try { localStorage.setItem(seenKey(t), String(v)); } catch (e) {} }

function setBadge(tab, kind) {
  var b = document.querySelector('.tabbar button[data-tab="' + tab + '"] .nbadge');
  if (!b) return;
  b.className = 'nbadge' + (kind ? ' show ' + kind : '');
}

/** thread = 'give' or 'get': is there a message I have not opened yet? */
function chatUnread(thread) {
  if (!state) return false;
  var last = Number({ give: state.chatGive, get: state.chatGet, all: state.chatAll }[thread]) || 0;
  return last > getSeen('chat_' + thread);
}
function updateBadges() {
  if (!state || !session) return;
  var tab = currentTab;

  // People: green when somebody other than me is online.
  var othersOnline = (state.users || []).some(function (u) { return u.on && !u.me; });
  setBadge('people', othersOnline && !(anonOn() && state.status === 'drawn') ? 'green' : '');
  if (typeof renderChatHead === 'function') renderChatHead();

  // Album: red when someone else commented since I last looked.
  var al = Number(state.albumLast) || 0;
  if (tab === 'album') setSeen('album', Math.max(getSeen('album'), al));
  setBadge('album', al > getSeen('album') ? 'red' : '');

  // Interact: red when someone else stuck a new note since I last looked.
  var nl = Number(state.noteLast) || 0;
  if (tab === 'interact') setSeen('interact', Math.max(getSeen('interact'), nl));
  setBadge('interact', nl > getSeen('interact') ? 'red' : '');

  // Draw: red once the draw is done until I open the Draw tab.
  var drawn = state.status === 'drawn';
  if (tab === 'draw' && drawn) setSeen('draw', 1);
  setBadge('draw', drawn && !getSeen('draw') ? 'red' : '');
}

function setupTabbar(activeTab) {
  var map = { home: 'home.html', people: 'people.html', draw: 'draw.html', album: 'album.html', interact: 'interact.html' };
  var btns = document.querySelectorAll('.tabbar button[data-tab]');
  currentTab = activeTab;
  for (var j = 0; j < btns.length; j++) {
    if (!btns[j].querySelector('.nbadge')) {
      var bd = document.createElement('i');
      bd.className = 'nbadge';
      btns[j].appendChild(bd);
    }
  }
  if (state) updateBadges();
  // Album and Interact do not ping on their own; keep the dots (and online status) fresh there too.
  if (session && (activeTab === 'album' || activeTab === 'interact')) startPing(null);
  for (var i = 0; i < btns.length; i++) {
    (function (btn) {
      var t = btn.getAttribute('data-tab');
      btn.setAttribute('aria-selected', t === activeTab ? 'true' : 'false');
      btn.addEventListener('click', function () {
        if (t === activeTab) return;
        location.href = map[t] || 'home.html';
      });
    })(btns[i]);
  }
}

/* Global #net indicator (connection status) so every page has it. */
(function () {
  if (document.getElementById('net')) return;
  var p = document.createElement('p');
  p.id = 'net';
  p.className = 'muted small';
  p.style.cssText = 'position:fixed;bottom:calc(80px + env(safe-area-inset-bottom));left:16px;right:16px;text-align:center;z-index:20;pointer-events:none;font-size:12px';
  document.body.appendChild(p);
})();

/* ---------- floating chat, on every logged in page ---------- */
(function () {
  if (!session) return;
  var s = document.createElement('script');
  s.src = 'chat.js';
  document.head.appendChild(s);
})();
/* ---------- optional test tool (delete testtool.js to remove) ---------- */
(function () {
  var s = document.createElement('script');
  s.src = 'testtool.js';
  s.onerror = function () { /* silently ignore if the file is absent */ };
  document.head.appendChild(s);
})();



