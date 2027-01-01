'use strict';

/**
 * ALC Ink Phase 1 Behavioral Regression Tests
 *
 * Executes the actual ES5 frontend (`assets/app-settings.js`) inside a Node.js
 * VM with a lightweight mock DOM and mock XMLHttpRequest to verify runtime
 * behavior (not just source-code strings):
 *   1. Offline-first startup (no auto-sync, works unauthenticated if collectionOpen)
 *   2. Collection sync success with media disabled (no /api/sync/media call)
 *   3. Collection sync success + media sync failure / insufficient_storage
 *   4. Collection sync failure (preserves pendingReviews, sticky warning, offline decks)
 *   5. Local state persistence failure (statePersisted: false -> Sync failed, keeps pendingReviews)
 *   6. Full-download required (shows confirmation panel, never auto-overwrites)
 *   7. Graceful close (/api/quit without blocking on network sync)
 *   8. Warning banner CSS layout (in-flow, never position: fixed overlapping nav)
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appJsPath = process.argv[2] || 'assets/app-settings.js';
const appCssPath = process.argv[3] || 'assets/app.css';
const appSource = fs.readFileSync(appJsPath, 'utf8');
const cssSource = fs.readFileSync(appCssPath, 'utf8');

function createHarness(apiHandler) {
  const elements = new Map();
  const requests = [];

  function makeElement(id, tagName) {
    const el = {
      id: id || '',
      tagName: (tagName || 'DIV').toUpperCase(),
      className: id && (id.includes('panel') || id.includes('dialog') || id === 'warning' || id === 'review-view' || id === 'decks-view' || id === 'sync' || id === 'rating-controls' || id === 'show-controls') ? 'hidden' : '',
      innerHTML: '',
      value: '',
      checked: false,
      disabled: false,
      style: {},
      children: [],
      attributes: {},
      onclick: null,
      onchange: null,
      onsubmit: null,
      offsetHeight: 40,
      scrollTop: 0,
      scrollHeight: 100,
      clientHeight: 100,
      appendChild(child) {
        this.children.push(child);
        if (child && typeof child.textContent === 'string') {
          this.innerHTML += child.textContent;
        }
        return child;
      },
      removeChild(child) {
        this.children = this.children.filter((c) => c !== child);
      },
      get firstChild() { return this.children[0] || null; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] || null; },
      removeAttribute(k) { delete this.attributes[k]; },
      getElementsByTagName() { return []; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { top: 100, left: 100, width: 80, height: 40, bottom: 140, right: 180 }; },
      focus() {}
    };
    return el;
  }

  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  }

  // Pre-seed radio groups
  const radioGroups = {
    'page-buttons': [makeElement('rb-pb-1', 'INPUT'), makeElement('rb-pb-2', 'INPUT')],
    'full-refresh': [makeElement('rb-fr-1', 'INPUT'), makeElement('rb-fr-2', 'INPUT'), makeElement('rb-fr-3', 'INPUT')],
    'sync-media': [makeElement('rb-sm-0', 'INPUT'), makeElement('rb-sm-1', 'INPUT')]
  };
  radioGroups['page-buttons'][0].value = 'normal';
  radioGroups['page-buttons'][1].value = 'reversed';
  radioGroups['full-refresh'][0].value = 'manual';
  radioGroups['full-refresh'][1].value = 'every-card';
  radioGroups['full-refresh'][2].value = 'every-five';
  radioGroups['sync-media'][0].value = '0';
  radioGroups['sync-media'][1].value = '1';

  class MockXHR {
    open(method, url) {
      this._method = method;
      this._url = url;
    }
    setRequestHeader() {}
    send(body) {
      const path = this._url.replace(/^http:\/\/127\.0\.0\.1:9257/, '');
      requests.push({ method: this._method, path, body: body || '' });
      const res = apiHandler(this._method, path, body || '');
      this.readyState = 4;
      this.status = res.status || 200;
      this.responseText = JSON.stringify(res.body);
      if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
    }
  }

  const document = {
    body: makeElement('body', 'BODY'),
    documentElement: makeElement('html', 'HTML'),
    getElementById: getEl,
    getElementsByName(name) { return radioGroups[name] || []; },
    getElementsByClassName() { return []; },
    createElement(tag) { return makeElement('', tag); },
    createTextNode(text) { return { nodeType: 3, textContent: String(text) }; },
    addEventListener() {},
    querySelectorAll() { return []; }
  };

  let closed = false;
  const orientationCalls = [];
  const windowObj = {
    document,
    XMLHttpRequest: MockXHR,
    setTimeout(fn) { return 1; },
    clearTimeout() {},
    scrollTo() {},
    addEventListener() {},
    close() { closed = true; },
    kindle: {
      device: {
        setOrientation(val) { orientationCalls.push(val); }
      }
    },
    innerWidth: 1072,
    innerHeight: 1448,
    location: { protocol: 'http:', origin: 'http://127.0.0.1:9257', pathname: '/' }
  };
  windowObj.window = windowObj;

  const sandbox = {
    window: windowObj,
    document,
    XMLHttpRequest: MockXHR,
    setTimeout: windowObj.setTimeout,
    clearTimeout: windowObj.clearTimeout,
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isNaN,
    Math,
    Date,
    RegExp,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    console
  };

  vm.runInNewContext(appSource, sandbox, { filename: appJsPath });

  return {
    getEl,
    radioGroups,
    requests,
    orientationCalls,
    isClosed: () => closed
  };
}

// --- Test 1: Offline-first startup (works even when unauthenticated, zero /api/sync calls) ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 0, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: false, pendingReviews: 0 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [{ id: 1, name: 'Offline Deck', cards: 2, new: 1, learning: 0, review: 1 }] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    return { body: { type: 'ok' } };
  });
  assert.equal(h.requests.filter((r) => r.path === '/api/sync').length, 0, 'Offline-first startup must NOT auto-sync');
  assert.equal(h.getEl('status').innerHTML, 'Offline ready', 'Status should show Offline ready on startup');
  assert.equal(h.getEl('decks-view').className.indexOf('hidden'), -1, 'Decks view must be visible immediately offline');
  assert.notEqual(h.getEl('auth-panel').className.indexOf('hidden'), -1, 'Auth panel must stay hidden when local collection is open');
}

// --- Test 2: Collection sync success with syncMedia=false (no /api/sync/media call) ---
{
  let pending = 2;
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: pending, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: pending } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [{ id: 1, name: 'Deck A', cards: 1, new: 0, learning: 0, review: 1 }] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 2, streak: 1, total: 2 } };
    if (method === 'POST' && path === '/api/sync') {
      pending = 0;
      return { body: { type: 'sync', required: 'none', mediaSynced: false, pendingReviews: 0, statePersisted: true } };
    }
    return { body: { type: 'ok' } };
  });
  assert.match(h.getEl('status').innerHTML, /2 reviews not synced/);
  h.getEl('sync').onclick();
  assert.equal(h.requests.filter((r) => r.path === '/api/sync').length, 1);
  assert.equal(h.requests.filter((r) => r.path === '/api/sync/media').length, 0, 'Must not call /api/sync/media when syncMedia=false');
  assert.equal(h.getEl('status').innerHTML, '&#10003; Synced');
}

// --- Test 3: Collection sync succeeds + media sync fails (partial success preserved!) ---
{
  let pending = 3;
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: pending, syncMedia: true } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: pending } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [{ id: 1, name: 'Deck A', cards: 1, new: 0, learning: 0, review: 1 }] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 3, streak: 1, total: 3 } };
    if (method === 'POST' && path === '/api/sync') {
      pending = 0;
      return { body: { type: 'sync', required: 'none', mediaSynced: false, pendingReviews: 0, statePersisted: true } };
    }
    if (method === 'POST' && path === '/api/sync/media') {
      return { body: { type: 'error', stage: 'preflight', category: 'storage', message: 'Insufficient storage on media storage' } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('sync').onclick();
  assert.equal(h.requests.filter((r) => r.path === '/api/sync').length, 1);
  assert.equal(h.requests.filter((r) => r.path === '/api/sync/media').length, 1);
  assert.equal(h.getEl('status').innerHTML, '&#10003; Cards synced &middot; &#9888; Media failed');
  assert.match(h.getEl('warning').innerHTML, /Insufficient storage.*\(Tap to dismiss\)/);
  assert.equal(h.getEl('decks-view').className.indexOf('hidden'), -1, 'Decks remain accessible after media failure');
}

// --- Test 4: Collection sync failure keeps pendingReviews and sticky error ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 4, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: 4 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [{ id: 1, name: 'Deck A', cards: 1, new: 0, learning: 0, review: 1 }] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/sync') {
      return { body: { type: 'error', stage: 'normal_sync', category: 'network', message: 'Network unreachable' } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('sync').onclick();
  assert.equal(h.getEl('status').innerHTML, '&#9888; Sync failed');
  assert.match(h.getEl('warning').innerHTML, /Network unreachable \(Tap to dismiss\)/);
  assert.equal(typeof h.getEl('warning').onclick, 'function', 'Sticky warning must be dismissible on tap');
}

// --- Test 5: Local state persistence failure reports durability warning ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 1, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: 1 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/sync') {
      return { body: { type: 'sync', required: 'none', pendingReviews: 1, statePersisted: false } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('sync').onclick();
  assert.equal(h.getEl('status').innerHTML, '&#9888; Sync failed');
  assert.match(h.getEl('warning').innerHTML, /could not save its local state.*\(Tap to dismiss\)/);
}

// --- Test 6: Full-download required prompts confirmation, never auto-overwrites ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 0, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: 0 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/sync') {
      return { body: { type: 'sync', required: 'full', downloadAllowed: true, uploadAllowed: true } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('sync').onclick();
  assert.equal(h.getEl('full-sync-panel').className.indexOf('hidden'), -1, 'Full-sync confirmation panel must be shown');
  assert.equal(h.requests.filter((r) => r.path === '/api/sync/full-download').length, 0, 'Must NOT auto-download without confirmation');
}

// --- Test 7: Graceful close calls /api/quit without blocking on /api/sync ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 1, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: 1 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/quit') return { body: { type: 'quitting' } };
    return { body: { type: 'ok' } };
  });
  h.getEl('close').onclick();
  assert.equal(h.requests.filter((r) => r.path === '/api/sync').length, 0, 'Close must not block on network sync');
  assert.equal(h.requests.filter((r) => r.path === '/api/quit').length, 1, 'Close must call /api/quit');
  assert.equal(h.isClosed(), true);
}

// --- Test 8: Failed /api/quit does NOT close UI and warns user before USB mount ---
{
  const h = createHarness((method, path) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 1, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, pendingReviews: 1 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/quit') return { status: 500, body: { type: 'error', message: 'Busy' } };
    return { body: { type: 'ok' } };
  });
  h.getEl('close').onclick();
  assert.equal(h.isClosed(), false, 'Must NOT close interface when /api/quit fails');
  assert.match(h.getEl('warning').innerHTML, /Do not mount USB yet.*\(Tap to dismiss\)/);
}

// --- Test 9: Warning banner CSS must be in-flow (no overlap on nav/deck titles) ---
assert.match(cssSource, /\.warning\s*\{[^}]*position:\s*relative;/, '.warning must use position: relative');
assert.doesNotMatch(cssSource, /\.warning\s*\{[^}]*position:\s*fixed;/, '.warning must not use position: fixed');

// --- Test 10: Login authenticates ONLY (no auto-sync) and displays active server ---
{
  const h = createHarness((method, path, body) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 0, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: false, syncServerType: 'none', syncEndpoint: '', pendingReviews: 0 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [{ id: 1, name: 'Deck A', cards: 1, new: 0, learning: 0, review: 1 }] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/auth/login') {
      assert.match(body, /endpoint=http%3A%2F%2F127\.0\.0\.1%3A8080/);
      return { body: { type: 'authenticated', username: 'u', syncServerType: 'custom', syncEndpoint: 'http://127.0.0.1:8080/' } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('ankiweb-username').value = 'u';
  h.getEl('ankiweb-password').value = 'p';
  h.getEl('ankiweb-endpoint').value = 'http://127.0.0.1:8080';
  h.getEl('auth-submit').onclick();
  assert.equal(h.requests.filter((r) => r.path === '/api/auth/login').length, 1);
  assert.equal(h.requests.filter((r) => r.path === '/api/sync').length, 0, 'Login must NOT auto-trigger /api/sync');
  assert.match(h.getEl('warning').innerHTML, /Tap Sync when ready/);
}

// --- Test 11: Full-download required ALWAYS prompts confirmation even when !uploadAllowed ---
{
  const h = createHarness((method, path, body) => {
    if (path === '/api/settings') return { body: { type: 'settings', pendingReviews: 3, syncMedia: false } };
    if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: true, syncServerType: 'custom', syncEndpoint: 'http://127.0.0.1:8080/', pendingReviews: 3 } };
    if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
    if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
    if (method === 'POST' && path === '/api/sync') {
      return { body: { type: 'sync', required: 'full', downloadAllowed: true, uploadAllowed: false } };
    }
    if (method === 'POST' && path === '/api/sync/full-download') {
      assert.equal(body, 'confirm=1', 'Explicit full download must pass confirm=1');
      return { body: { type: 'sync', required: 'none', fullDownload: true, pendingReviews: 0, statePersisted: true } };
    }
    return { body: { type: 'ok' } };
  });
  h.getEl('sync').onclick();
  assert.equal(h.getEl('full-sync-panel').className.indexOf('hidden'), -1, 'Full-sync panel must appear even when uploadAllowed=false');
  assert.equal(h.requests.filter((r) => r.path === '/api/sync/full-download').length, 0, 'Must NOT auto-download without explicit confirmation');
  assert.match(h.getEl('full-sync-pending-warning').innerHTML, /3 unsynced local reviews/);
  h.getEl('full-download').onclick();
  assert.equal(h.requests.filter((r) => r.path === '/api/sync/full-download').length, 1);
}

// --- Test 12: PW3 orientation guard issues ZERO setOrientation calls (auto, old locked, unknown, button click) ---
{
  for (const settingsResp of [
    { type: 'settings', pendingReviews: 0, rotationMode: 'auto', rotationSupported: false },
    { type: 'settings', pendingReviews: 0, rotationMode: 'locked', rotationSupported: false },
    { type: 'settings', pendingReviews: 0, rotationMode: 'locked' }
  ]) {
    const h = createHarness((method, path) => {
      if (path === '/api/settings') return { body: settingsResp };
      if (path === '/api/status') return { body: { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: false, pendingReviews: 0 } };
      if (path === '/api/decks') return { body: { type: 'decks', decks: [] } };
      if (path === '/api/review-activity') return { body: { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 } };
      return { body: { type: 'ok' } };
    });
    assert.equal(h.orientationCalls.length, 0, 'Startup/settings load must issue ZERO setOrientation calls when unsupported');
    assert.equal(h.getEl('rotation').disabled, true, 'Rotation button must be disabled when unsupported');
    assert.notEqual(h.getEl('rotation').className.indexOf('hidden'), -1, 'Rotation button must be hidden when unsupported');
    h.getEl('rotation').onclick();
    assert.equal(h.orientationCalls.length, 0, 'Clicking rotation button must issue ZERO setOrientation calls when unsupported');
    assert.equal(
      h.requests.filter((r) => r.method === 'POST' && r.path === '/api/settings' && r.body.includes('rotationMode')).length,
      0,
      'Unsupported rotation click must not POST rotationMode'
    );
  }
}

console.log('Phase 1 behavioral regression tests passed (12/12 scenarios)');
