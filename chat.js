/*
 * chat.js - one floating chat icon (Messenger style) for the anonymous chats.
 * Loaded by common.js on every logged in page. Shows only after the draw.
 */
(function () {
  if (!session) return;

  var SIZE = 58, GAP = 12, POS_KEY = 'mm_head';
  var chatData = null;
  var chatThread = 'give';
  var chatTimer = null;
  var chatSending = false;
  var chatEpoch = 0;
  var chatSig = '';
  var drafts = { give: '', get: '', all: '' };

  var fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'chat-fab idle'; // faded until touched
  fab.hidden = true;
  fab.setAttribute('aria-label', 'Messages');
  fab.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.9 8.9 0 0 1-3.8-.9L3 21l2-5.2A8.4 8.4 0 1 1 21 11.5z"/></svg><i class="chat-dot" hidden></i>';
  document.body.appendChild(fab);

  var overlay = document.createElement('div');
  overlay.className = 'sheet msgr';
  overlay.hidden = true;
  overlay.innerHTML = [
    '<div class="msgr-heads" role="tablist">',
    '<button type="button" class="msgr-head" role="tab" data-thread="give"><span class="msgr-av give"><b>?</b><i class="chat-dot" hidden></i></span><span class="msgr-name">Your pick</span></button>',
    '<button type="button" class="msgr-head" role="tab" data-thread="get"><span class="msgr-av get"><b>?</b><i class="chat-dot" hidden></i></span><span class="msgr-name">Monito/Monita</span></button>',
    '<button type="button" class="msgr-head" role="tab" data-thread="all"><span class="msgr-av all"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7"/><path d="M18 14.3c2.2.6 3.5 2.6 3.5 5.7"/></svg><i class="chat-dot" hidden></i></span><span class="msgr-name">Everyone</span></button>',
    '</div>',
    '<div class="sheet-card msgr-card" role="dialog" aria-modal="true">',
    '<div class="chat-top">',
    '<span class="chat-hav"></span>',
    '<div class="chat-who"><h2 class="chat-title"></h2><p class="chat-note"></p></div>',
    '<button class="x-close" type="button" aria-label="Close">&times;</button>',
    '</div>',
    '<div class="chat-list" aria-live="polite"></div>',
    '<p class="err" role="alert"></p>',
    '<div class="chat-editbar" hidden><span>Editing message</span><button type="button" class="chat-editx">Cancel</button></div>',
    '<form class="chat-form">',
    '<input maxlength="300" placeholder="Write a message..." aria-label="Message" autocomplete="off" enterkeyhint="send">',
    '<button class="chat-send" type="submit" aria-label="Send"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg></button>',
    '</form>',
    '</div>'
  ].join('');
  document.body.appendChild(overlay);

  function q(sel) { return overlay.querySelector(sel); }
  var input = q('input');
  var sendBtn = q('.chat-send');
  var list = q('.chat-list');
  var errEl = q('.err');
  var heads = overlay.querySelectorAll('.msgr-head');
  var editBar = q('.chat-editbar');
  var actionId = '';
  var editId = '';

  /* ---------- icon + unread dots ---------- */

  window.renderChatHead = function () {
    fab.hidden = !session || !state || state.status !== 'drawn';
    fab.querySelector('.chat-dot').hidden = !(chatUnread('give') || chatUnread('get') || chatUnread('all'));
    Array.prototype.forEach.call(heads, function (h) {
      h.querySelector('.chat-dot').hidden = !chatUnread(h.getAttribute('data-thread'));
    });
  };

  function markSeen() {
    var t = chatData && chatData[chatThread];
    if (!t || overlay.hidden || document.visibilityState !== 'visible') return;
    var last = getSeen('chat_' + chatThread);
    t.msgs.forEach(function (m) { if (!m.m && m.d > last) last = m.d; });
    setSeen('chat_' + chatThread, last);
    reportSeen(chatThread, last);
    updateBadges();
    renderChatHead();
  }

  /* ---------- conversation ---------- */

  var shownThread = '';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dayLabel(ms) {
    var f = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
    var day = f.format(new Date(ms));
    if (day === f.format(new Date())) return 'Today';
    if (day === f.format(new Date(Date.now() - 86400000))) return 'Yesterday';
    return day;
  }
  function timeLabel(ms) {
    return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })
      .format(new Date(ms));
  }
  function hueOf(name) {
    var hue = 0;
    for (var i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    return hue;
  }
  /* Messages from the same sender within 5 minutes are grouped together. */
  function sameGroup(a, b) {
    return !!a && !!b && a.m === b.m && a.u === b.u && b.d - a.d < 300000 && dayLabel(a.d) === dayLabel(b.d);
  }

  function renderMessages(t, give, pick) {
    var hav = q('.chat-hav');
    hav.className = 'chat-hav ' + chatThread;
    hav.textContent = '';
    if (chatThread === 'all') hav.appendChild(heads[2].querySelector('svg').cloneNode(true));
    else hav.textContent = give && pick ? pick.charAt(0).toUpperCase() : '?';

    var sig = JSON.stringify([chatThread, !!chatData, t, actionId, editId]);
    if (sig === chatSig) return;

    // Stay where the reader scrolled, unless they were already at the bottom.
    var top = list.scrollTop;
    var newest = t && t.msgs[t.msgs.length - 1];
    var stick = chatSig === '' || shownThread !== chatThread || (newest && newest.m) ||
                list.scrollHeight - top - list.clientHeight < 60;
    chatSig = sig;
    shownThread = chatThread;
    list.textContent = '';

    var title = '', sub = '';
    if (!chatData) title = 'Loading...';
    else if (!t) {
      title = give ? 'No pick yet' : 'No one here yet';
      sub = give ? 'Draw your name first on the Draw tab.' : 'Check back in a bit.';
    } else if (!t.msgs.length) {
      title = 'Say hi!';
      sub = give ? 'They will not know it is you.' : 'Start the conversation.';
    }
    if (title) {
      var box = el('div', 'chat-empty');
      box.appendChild(el('span', null, '\uD83D\uDC4B'));
      box.appendChild(el('b', null, title));
      if (sub) box.appendChild(el('small', null, sub));
      list.appendChild(box);
      return;
    }

    var lastMine = -1, lastSeen = -1;
    t.msgs.forEach(function (m, n) {
      if (m.m) lastMine = n;
      if (isSeen(t, m)) lastSeen = n;
    });
    t.msgs.forEach(function (m, i) {
      var prev = t.msgs[i - 1], next = t.msgs[i + 1];
      var first = !sameGroup(prev, m), last = !sameGroup(m, next);
      var day = dayLabel(m.d);
      if (!prev || dayLabel(prev.d) !== day) list.appendChild(el('div', 'chat-day', day));

      var group = chatThread === 'all' && !m.m;
      var row = el('div', 'chat-msg' + (m.m ? ' mine' : '') + (first ? ' first' : '') + (last ? ' last' : ''));
      if (group) {
        var mini = el('span', 'chat-mini' + (last ? '' : ' ghost'), String(m.u || '?').charAt(0).toUpperCase());
        mini.style.background = 'hsl(' + hueOf(String(m.u || '')) + ', 55%, 45%)';
        row.appendChild(mini);
      }
      var col = el('div', 'chat-col');
      if (group && first) col.appendChild(el('b', 'chat-name', m.u));
      var bub = el('div', 'chat-bub', m.t);
      var own = m.m && !m.st;
      if (own) {
        bub.classList.add('own');
        bub.addEventListener('click', function () {
          actionId = actionId === m.i ? '' : m.i;
          render();
        });
      }
      col.appendChild(bub);
      if (own && actionId === m.i) {
        var acts = el('div', 'chat-acts');
        var eb = el('button', null, 'Edit');
        eb.type = 'button';
        eb.addEventListener('click', function () { startEdit(m); });
        var db = el('button', 'del', 'Delete');
        db.type = 'button';
        db.addEventListener('click', function () { deleteMsg(m); });
        acts.appendChild(eb);
        acts.appendChild(db);
        col.appendChild(acts);
      }
      if (m.st) row.classList.add(m.st);
      if (last && !(anonOn() && chatThread !== 'all')) col.appendChild(el('small', 'chat-time', timeLabel(m.d)));
      var status = statusFor(t, m, i, lastMine, lastSeen);
      if (status) col.appendChild(status);
      row.appendChild(col);
      list.appendChild(row);
    });
    list.scrollTop = stick ? list.scrollHeight : top;
  }
  var failed = [];
  var reported = {};

  /* Tells the server how far I have read, so the other side can show "Seen". */
  function reportSeen(thread, last) {
    if (!last || last <= (reported[thread] || 0)) return;
    reported[thread] = last;
    run('api_chatseen', session.u, session.t, thread, last).then(function (r) {
      if (!r.ok) reported[thread] = 0;
    }).catch(function () { reported[thread] = 0; });
  }

  /* Server messages plus the ones still on their way. */
  function withOutgoing(t) {
    if (!t) return t;
    var have = {};
    t.msgs.forEach(function (m) { have[m.i] = true; });
    var mineName = chatThread === 'all' ? '' : undefined;
    var waiting = outboxRead().filter(function (e) {
      return e.action === 'api_chatsend' && e.c === chatThread && !have[e.e] &&
             String(e.a).toLowerCase() === String(session.u).toLowerCase();
    }).map(function (e) {
      return { i: e.e, m: true, u: mineName, t: e.d, d: e.ts, st: 'sending' };
    });
    var bad = failed.filter(function (f) { return f.thread === chatThread; });
    return { msgs: t.msgs.concat(bad, waiting), seen: t.seen || 0, reads: t.reads || [] };
  }

  function readers(t, m) {
    return t.reads.filter(function (r) { return r.at >= m.d; }).map(function (r) { return r.u; });
  }
  function isSeen(t, m) {
    if (!m.m || m.st) return false;
    return chatThread === 'all' ? readers(t, m).length > 0 : t.seen >= m.d;
  }

  function statusFor(t, m, i, lastMine, lastSeen) {
    if (!m.m) return null;
    var text = '';
    if (m.st === 'failed') text = 'Not sent. Tap to retry';
    else if (m.st === 'sending') { if (i === lastMine) text = 'Sending...'; }
    else if (i === lastSeen && !(anonOn() && chatThread !== 'all')) {
      text = 'Seen';
      if (chatThread === 'all') {
        var names = readers(t, m);
        text = 'Seen by ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '');
      }
    } else if (i === lastMine) text = 'Sent';
    if (!text) return null;

    var s = el(m.st === 'failed' ? 'button' : 'small', 'chat-status' + (m.st === 'failed' ? ' failed' : ''), text);
    if (m.st === 'failed') {
      s.type = 'button';
      s.addEventListener('click', function () {
        failed = failed.filter(function (f) { return f.i !== m.i; });
        errEl.textContent = '';
        queue(chatThread, m.t);
      });
    }
    return s;
  }

  function stopEdit() {
    editId = '';
    actionId = '';
    editBar.hidden = true;
    input.value = drafts[chatThread] || '';
  }

  function startEdit(m) {
    drafts[chatThread] = input.value;
    editId = m.i;
    actionId = '';
    editBar.hidden = false;
    input.value = m.t;
    render();
    input.focus();
  }

  function saveEdit(text) {
    var thread = chatThread, id = editId;
    var t = chatData && chatData[thread];
    var msg = t && t.msgs.filter(function (x) { return x.i === id; })[0];
    stopEdit();
    if (!msg || msg.t === text) { render(); return; }
    msg.t = text;
    chatEpoch++;
    errEl.textContent = '';
    render();
    run('api_chatedit', session.u, session.t, thread, id, text).then(function (r) {
      if (r.ok) return;
      if (r.auth) { leaveLocal('Please log in again.'); return; }
      errEl.textContent = r.error || 'Could not edit.';
      pull();
    }).catch(function () {
      errEl.textContent = 'Cannot reach the server.';
      pull();
    });
  }

  function deleteMsg(m) {
    if (!window.confirm('Delete this message?')) return;
    var thread = chatThread;
    var t = chatData && chatData[thread];
    actionId = '';
    if (editId === m.i) stopEdit();
    if (t) t.msgs = t.msgs.filter(function (x) { return x.i !== m.i; });
    chatEpoch++;
    errEl.textContent = '';
    render();
    run('api_chatdel', session.u, session.t, thread, m.i).then(function (r) {
      if (r.ok) return;
      if (r.auth) { leaveLocal('Please log in again.'); return; }
      errEl.textContent = r.error || 'Could not delete.';
      pull();
    }).catch(function () {
      errEl.textContent = 'Cannot reach the server.';
      pull();
    });
  }

  function queue(thread, text) {
    var id = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    outboxEnqueue('api_chatsend', session.u, session.t, thread, text, id, { id: id });
    render();
  }

  /* Called by the outbox in common.js when the server answers. */
  window.onChatResult = function (e, r) {
    var thread = e.c;
    if (r.ok) {
      var t = chatData && chatData[thread];
      if (t && !t.msgs.some(function (m) { return m.i === r.msg.i; })) t.msgs.push(r.msg);
      chatEpoch++;
    } else {
      failed.push({ i: e.e, thread: thread, m: true, u: thread === 'all' ? '' : undefined,
                    t: e.d, d: e.ts, st: 'failed' });
      errEl.textContent = r.error || 'Could not send.';
    }
    if (!overlay.hidden) render();
  };
  function render() {
    var t = chatData && chatData[chatThread];
    var give = chatThread === 'give';
    var pick = chatData && chatData.give ? chatData.give.name : '';

    Array.prototype.forEach.call(heads, function (h) {
      h.setAttribute('aria-selected', String(h.getAttribute('data-thread') === chatThread));
    });
    heads[0].querySelector('.msgr-av b').textContent = pick ? pick.charAt(0).toUpperCase() : '?';
    heads[0].querySelector('.msgr-name').textContent = pick || 'Your pick';

    q('.chat-title').textContent = give ? (pick || 'Your pick') : 'Your Monito/Monita';
    q('.chat-note').textContent = give
      ? 'You are anonymous. They only see "Your Monito/Monita". Messages disappear after 30 days.'
      : 'This is whoever drew your name. Messages disappear after 30 days.';
    if (chatThread === 'all') {
      q('.chat-title').textContent = 'Everyone';
      q('.chat-note').textContent = 'Everyone can see your name here. Only the newest 50 messages are kept.';
    }
    input.disabled = !t;
    sendBtn.disabled = !t || chatSending;

    renderMessages(withOutgoing(t), give, pick);
    markSeen();
  }

  async function pull() {
    if (!session) return;
    var ep = chatEpoch;
    try {
      var r = await run('api_chat', session.u, session.t);
      if (!r.ok) {
        if (r.auth) { leaveLocal('Please log in again.'); return; }
        errEl.textContent = r.error || 'Could not load messages.';
        return;
      }
      if (ep !== chatEpoch) return;
      errEl.textContent = '';
      chatData = r;
      render();
    } catch (e) {
      errEl.textContent = 'Cannot reach the server. Retrying...';
    }
  }

  function open() {
    // Jump to the chat that has something new.
    if (!chatUnread(chatThread)) {
      chatThread = ['give', 'get', 'all'].filter(function (th) { return chatUnread(th); })[0] || chatThread;
    }
    overlay.hidden = false;
    errEl.textContent = '';
    input.value = drafts[chatThread];
    chatSig = '';
    fit();
    render();
    pull();
    clearInterval(chatTimer);
    chatTimer = setInterval(function () {
      if (document.visibilityState === 'visible') pull();
    }, 6000);
  }

  function close() {
    if (overlay.hidden) return;
    if (editId) stopEdit();
    drafts[chatThread] = input.value;
    actionId = '';
    overlay.hidden = true;
    clearInterval(chatTimer);
  }

  function switchThread(thread) {
    if (editId) stopEdit();
    actionId = '';
    drafts[chatThread] = input.value;
    chatThread = thread;
    input.value = drafts[thread];
    errEl.textContent = '';
    render();
  }

  /* The message shows at once; the outbox delivers it, even if you leave the page. */
  function send(e) {
    e.preventDefault();
    var text = input.value.trim();
    if (editId) { if (text) saveEdit(text); return; }
    if (!text || !chatData || !chatData[chatThread]) return;
    input.value = '';
    drafts[chatThread] = '';
    errEl.textContent = '';
    queue(chatThread, text);
    input.focus();
  }
  // Tapping Send must not close the phone keyboard.
  sendBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); });

  /* Keeps the chat window above the phone keyboard. */
  function fit() {
    var vv = window.visualViewport;
    if (!vv) return;
    overlay.style.top = vv.offsetTop + 'px';
    overlay.style.height = vv.height + 'px';
    overlay.style.bottom = 'auto';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fit);
    window.visualViewport.addEventListener('scroll', fit);
  }

  /* ---------- floating icon: tap to open, drag to move, snaps to a side ---------- */

  var idleTimer = null;
  function fadeLater() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { fab.classList.add('idle'); }, 3000);
  }
  var pos = null;
  var dragging = false, moved = false, suppress = false;
  var sx = 0, sy = 0, ox = 0, oy = 0;
  try { pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) {}

  function column() {
    var width = Math.min(window.innerWidth, 440);
    return { left: (window.innerWidth - width) / 2, width: width };
  }
  function clampTop(y) {
    return Math.max(GAP, Math.min(window.innerHeight - SIZE - 74, y));
  }
  function place() {
    var c = column();
    var side = pos ? pos.side : 'r';
    var top = (pos ? pos.y : 0.16) * window.innerHeight;
    fab.style.left = (side === 'l' ? c.left + GAP : c.left + c.width - SIZE - GAP) + 'px';
    fab.style.top = clampTop(top) + 'px';
  }

  fab.addEventListener('pointerdown', function (e) {
    dragging = true; moved = false; suppress = false;
    clearTimeout(idleTimer);
    fab.classList.remove('idle');
    sx = e.clientX; sy = e.clientY;
    ox = parseFloat(fab.style.left) || 0;
    oy = parseFloat(fab.style.top) || 0;
    try { fab.setPointerCapture(e.pointerId); } catch (err) {}
  });
  fab.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
    if (!moved) return;
    fab.classList.add('dragging');
    fab.style.left = Math.max(0, Math.min(window.innerWidth - SIZE, ox + dx)) + 'px';
    fab.style.top = clampTop(oy + dy) + 'px';
  });
  function drop() {
    if (!dragging) return;
    dragging = false;
    fab.classList.remove('dragging');
    fadeLater();
    if (!moved) return;
    suppress = true;
    var c = column();
    pos = {
      side: (parseFloat(fab.style.left) + SIZE / 2) < (c.left + c.width / 2) ? 'l' : 'r',
      y: parseFloat(fab.style.top) / window.innerHeight
    };
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (e) {}
    place();
  }
  fab.addEventListener('pointerup', drop);
  fab.addEventListener('pointercancel', drop);
  fab.addEventListener('click', function () {
    if (suppress) { suppress = false; return; }
    open();
  });
  window.addEventListener('resize', place);

  Array.prototype.forEach.call(heads, function (h) {
    h.addEventListener('click', function () { switchThread(h.getAttribute('data-thread')); });
  });
  q('.x-close').addEventListener('click', close);
  overlay.addEventListener('click', function (e) { if (e.target === this) close(); });
  q('form').addEventListener('submit', send);
  q('.chat-editx').addEventListener('click', function () { stopEdit(); render(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  place();
  renderChatHead();
})();
