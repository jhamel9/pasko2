/*
 * testtool.js — optional test tools.
 * Delete this file to remove the test panel entirely.
 */

var TEST_KEY = 'monito-test';
var floatTestEl = null;
var floatTestPanel = null;

function maybeMountTestTool(s) {
  if (!s || s.test !== true) return;
  ensureFloatTestTool();
}

function ensureFloatTestTool() {
  if (floatTestEl) { floatTestEl.hidden = false; return; }

  // Inject simple styles
  if (!document.getElementById('test-tool-styles')) {
    var style = document.createElement('style');
    style.id = 'test-tool-styles';
    style.textContent = [
      '.test-tool-trigger { position: fixed; z-index: 9999; width: 46px; height: 46px; border-radius: 50%; background: #222; color: #fff; border: 1px solid #555; display: flex; align-items: center; justify-content: center; cursor: grab; box-shadow: 0 4px 12px rgba(0,0,0,0.4); touch-action: none; user-select: none; }',
      '.test-tool-trigger:active { cursor: grabbing; }',
      '.test-tool-trigger:hover { background: #333; border-color: #777; }',
      '.test-tool-panel { position: fixed; z-index: 9999; width: 240px; background: #222; border: 1px solid #555; border-radius: 12px; padding: 12px; font-family: system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,0.5); display: flex; flex-direction: column; gap: 8px; }',
      '.test-tool-panel[hidden] { display: none; }',
      '.test-tool-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #444; padding-bottom: 8px; margin-bottom: 4px; }',
      '.test-tool-head b { color: #fff; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; }',
      '.test-tool-head button { background: none; border: none; color: #aaa; font-size: 12px; cursor: pointer; padding: 0; }',
      '.test-tool-head button:hover { color: #fff; }',
      '.test-tool-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }',
      '.test-tool-grid button { padding: 8px 4px; background: #333; color: #eee; border: 1px solid #555; border-radius: 6px; font-size: 11px; cursor: pointer; text-align: center; transition: background 0.1s; }',
      '.test-tool-grid button:hover { background: #444; color: #fff; }',
      '.test-tool-out { margin-top: 4px; padding: 8px; background: #111; color: #7ad9ff; border-radius: 6px; font-family: monospace; font-size: 11px; white-space: pre-wrap; min-height: 40px; max-height: 120px; overflow-y: auto; border: 1px solid #333; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // Trigger Button (Gear)
  floatTestEl = document.createElement('button');
  floatTestEl.type = 'button';
  floatTestEl.className = 'test-tool-trigger';
  floatTestEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
  floatTestEl.title = 'Test tools';
  floatTestEl.style.right = '16px';
  floatTestEl.style.bottom = '90px';
  document.body.appendChild(floatTestEl);

  // Panel
  floatTestPanel = document.createElement('div');
  floatTestPanel.className = 'test-tool-panel';
  floatTestPanel.hidden = true;
  floatTestPanel.innerHTML = [
    '<div class="test-tool-head">',
    '<b>Test Tools</b>',
    '<button type="button" data-close>Close</button>',
    '</div>',
    '<div class="test-tool-grid">',
    '<button type="button" data-test="test_fakeusers" data-arg="3">Add 3 fakes</button>',
    '<button type="button" data-test="test_settime" data-arg="1">Draw in 1m</button>',
    '<button type="button" data-test="test_settime" data-arg="0">Draw now</button>',
    '<button type="button" data-test="test_pairs">Show pairs</button>',
    '<button type="button" data-test="test_reset">Reset draw</button>',
    '<button type="button" data-test="test_clearfakes">Clear fakes</button>',
    '</div>',
    '<pre class="test-tool-out">Ready.</pre>'
  ].join('');
  document.body.appendChild(floatTestPanel);

  // Draggable Logic
  var isDragging = false;
  var hasMoved = false;
  var startX, startY, startLeft, startTop;

  function positionPanel(btnLeft, btnTop) {
    var panelWidth = 240;
    var panelHeight = 200; // approximate
    var pLeft = btnLeft;
    var pTop = btnTop + 54; // below the button

    if (pLeft + panelWidth > window.innerWidth - 8) pLeft = window.innerWidth - panelWidth - 8;
    if (pLeft < 8) pLeft = 8;
    
    if (pTop + panelHeight > window.innerHeight - 8) pTop = btnTop - panelHeight - 8; // above the button
    if (pTop < 8) pTop = 8;

    floatTestPanel.style.left = pLeft + 'px';
    floatTestPanel.style.top = pTop + 'px';
    floatTestPanel.style.right = 'auto';
    floatTestPanel.style.bottom = 'auto';
  }

  floatTestEl.addEventListener('pointerdown', function(e) {
    isDragging = true;
    hasMoved = false;
    startX = e.clientX;
    startY = e.clientY;
    var rect = floatTestEl.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    
    floatTestEl.style.right = 'auto';
    floatTestEl.style.bottom = 'auto';
    floatTestEl.style.left = startLeft + 'px';
    floatTestEl.style.top = startTop + 'px';
    
    try { floatTestEl.setPointerCapture(e.pointerId); } catch(err) {}
  });

  floatTestEl.addEventListener('pointermove', function(e) {
    if (!isDragging) return;
    var dx = e.clientX - startX;
    var dy = e.clientY - startY;
    
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;

    var newLeft = startLeft + dx;
    var newTop = startTop + dy;

    newLeft = Math.max(4, Math.min(window.innerWidth - 50, newLeft));
    newTop = Math.max(4, Math.min(window.innerHeight - 50, newTop));

    floatTestEl.style.left = newLeft + 'px';
    floatTestEl.style.top = newTop + 'px';

    if (!floatTestPanel.hidden) {
      positionPanel(newLeft, newTop);
    }
  });

  floatTestEl.addEventListener('pointerup', function(e) {
    if (!isDragging) return;
    isDragging = false;
    try { floatTestEl.releasePointerCapture(e.pointerId); } catch(err) {}
    
    if (!hasMoved) {
      floatTestPanel.hidden = !floatTestPanel.hidden;
      if (!floatTestPanel.hidden) {
        var rect = floatTestEl.getBoundingClientRect();
        positionPanel(rect.left, rect.top);
      }
    }
  });

  // Panel Events
  floatTestPanel.querySelector('[data-close]').addEventListener('click', function () {
    floatTestPanel.hidden = true;
  });

  Array.prototype.forEach.call(floatTestPanel.querySelectorAll('[data-test]'), function (b) {
    b.addEventListener('click', function () {
      runTestAction(b.getAttribute('data-test'), b.getAttribute('data-arg'));
    });
  });
}

async function runTestAction(fn, arg) {
  var out = floatTestPanel && floatTestPanel.querySelector('.test-tool-out');
  if (out) out.textContent = 'Working...';
  try {
    var r = await run(fn, TEST_KEY, arg);
    if (!r.ok) { if (out) out.textContent = 'Error: ' + r.error; return; }
    
    if (fn === 'test_pairs') {
      var v = r.verify;
      var txt = r.pairs.map(function (p) { return p[0] + ' -> ' + p[1]; }).join('\n') +
        '\n\n' + (v.ok ? 'PASS' : 'FAIL') +
        '\ngivers: ' + v.givers +
        '\nreceivers: ' + v.receivers +
        '\ndups: ' + v.duplicates +
        '\nself: ' + v.selfPicks;
      if (out) out.textContent = txt;
    } else {
      if (out) out.textContent = r.msg || 'Done.';
    }
    
    setTimeout(function () { 
      if (typeof currentRenderFn === 'function' && typeof pingOnce === 'function') {
        pingOnce(currentRenderFn); 
      }
    }, 400);
  } catch (e) {
    if (out) out.textContent = 'Cannot reach the server.';
  }
}

if (typeof state !== 'undefined' && state && typeof maybeMountTestTool === 'function') {
  maybeMountTestTool(state);
}
