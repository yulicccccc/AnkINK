'use strict';

/**
 * ALC Ink Phase 2.1 Behavioral Tests (UX-001 through UX-007)
 *
 * Verifies real ES5 runtime behavior in `assets/app-settings.js`:
 *   1. Normalized mode unifies front & back base reading font sizes
 *   2. Original layout fallback restores legacy 32px / 26px split & persists
 *   3. Line spacing & margin controls apply immediately & persist via /api/settings
 *   4. Raw [sound:...] markers are replaced by clean badges (never raw filenames)
 *   5. Audio-only front faces display honest PW3 unavailable-audio notice
 *   6. Nested inline font sizes are clamped while protecting sup/sub/.katex
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appJsPath = process.argv[2] || 'assets/app-settings.js';
const appSource = fs.readFileSync(appJsPath, 'utf8');

function runHarness(initialSettings) {
  const elements = new Map();
  const requests = [];

  function makeEl(id, tag) {
    return {
      id: id || '',
      tagName: (tag || 'DIV').toUpperCase(),
      className: id && (id.includes('panel') || id.includes('dialog') || id === 'warning' || id === 'review-view' || id === 'decks-view' || id === 'sync' || id === 'rating-controls' || id === 'show-controls') ? 'hidden' : '',
      innerHTML: '',
      value: '',
      style: {},
      children: [],
      attributes: {},
      onclick: null,
      offsetHeight: 40,
      scrollTop: 0,
      scrollHeight: 100,
      clientHeight: 100,
      appendChild(c) { this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      get firstChild() { return this.children[0] || null; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
      removeAttribute(k) { delete this.attributes[k]; },
      getElementsByTagName() { return []; },
      getElementsByClassName() { return []; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { top: 100, left: 100, width: 80, height: 40, bottom: 140, right: 180 }; },
      focus() {}
    };
  }

  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  }

  const lhBtns = ['compact', 'normal', 'relaxed'].map((v) => { const e = makeEl('lh-' + v, 'BUTTON'); e.setAttribute('data-value', v); return e; });
  const mBtns = ['narrow', 'medium', 'wide'].map((v) => { const e = makeEl('m-' + v, 'BUTTON'); e.setAttribute('data-value', v); return e; });
  const lBtns = ['normalized', 'original'].map((v) => { const e = makeEl('l-' + v, 'BUTTON'); e.setAttribute('data-value', v); return e; });

  const byNameMap = {
    'aa-line-height': lhBtns,
    'aa-margin': mBtns,
    'aa-layout': lBtns
  };

  class MockXHR {
    open(method, url) { this._m = method; this._u = url; }
    setRequestHeader() {}
    send(body) {
      const path = this._u.replace(/^http:\/\/127\.0\.0\.1:9257/, '');
      requests.push({ method: this._m, path, body: body || '' });
      let res = { type: 'ok' };
      if (path === '/api/settings' && this._m === 'GET') res = Object.assign({ type: 'settings', pendingReviews: 0 }, initialSettings || {});
      else if (path === '/api/status') res = { type: 'status', version: '0.5.1', collectionOpen: true, authenticated: false, pendingReviews: 0 };
      else if (path === '/api/decks') res = { type: 'decks', decks: [{ id: 1, name: 'Test', cards: 1, new: 1, learning: 0, review: 0 }] };
      else if (path === '/api/review-activity') res = { type: 'review-activity', days: [], todayCount: 0, streak: 0, total: 0 };
      this.readyState = 4;
      this.status = 200;
      this.responseText = JSON.stringify(res);
      if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
    }
  }

  const document = {
    body: makeEl('body', 'BODY'),
    documentElement: makeEl('html', 'HTML'),
    getElementById: getEl,
    getElementsByName: (n) => byNameMap[n] || [],
    getElementsByClassName: () => [],
    createElement: (t) => makeEl('', t),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    addEventListener() {},
    querySelectorAll: () => []
  };

  const win = {
    document,
    XMLHttpRequest: MockXHR,
    setTimeout: () => 1,
    clearTimeout() {},
    scrollTo() {},
    addEventListener() {},
    close() {},
    innerWidth: 1072,
    innerHeight: 1448,
    location: { protocol: 'http:', origin: 'http://127.0.0.1:9257', pathname: '/' }
  };
  win.window = win;

  // Expose pure helpers for direct unit verification
  const patched = appSource.replace(
    'loadSettings();',
    'window.__alcTest = { transformAudioMarkers: transformAudioMarkers, normalizeCardTypography: normalizeCardTypography }; loadSettings();'
  );

  vm.runInNewContext(patched, {
    window: win, document, XMLHttpRequest: MockXHR,
    setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN,
    Math, Date, RegExp, JSON, Object, Array, String, Number, Boolean, console
  }, { filename: appJsPath });

  return { getEl, requests, lhBtns, mBtns, lBtns, helpers: win.__alcTest };
}

// 1. Default normalized mode: unified front/back base size (32px / 32px) + classes
{
  const h = runHarness({ fontScale: '1', cardLineHeight: 'normal', cardMargin: 'medium', cardLayoutMode: 'normalized' });
  assert.equal(h.getEl('front').style.fontSize, '32px');
  assert.equal(h.getEl('back-face').style.fontSize, '32px', 'Normalized mode must unify front & back base font size');
  assert.match(h.getEl('card').className, /\balc-normalized\b/);
  assert.match(h.getEl('card').className, /\balc-lh-normal\b/);
  assert.match(h.getEl('card').className, /\balc-margin-medium\b/);

  // 2. Toggle to Original layout fallback -> legacy 32px / 26px + strips alc-lh/alc-margin + persisted
  h.lBtns[1].onclick();
  assert.equal(h.getEl('front').style.fontSize, '32px');
  assert.equal(h.getEl('back-face').style.fontSize, '26px', 'Original layout must restore legacy 26px back size');
  assert.doesNotMatch(h.getEl('card').className, /\balc-normalized\b/);
  assert.doesNotMatch(h.getEl('card').className, /\balc-lh-/, 'Original mode must not apply alc-lh overrides');
  assert.doesNotMatch(h.getEl('card').className, /\balc-margin-/, 'Original mode must not apply alc-margin overrides');
  assert(h.requests.some((r) => r.path === '/api/settings' && r.body.includes('key=cardLayoutMode&value=original')));

  // Switch back to Normalized, change line spacing, margins & font -> applied immediately & persisted
  h.lBtns[0].onclick();
  h.lhBtns[2].onclick(); // relaxed
  h.mBtns[2].onclick();  // wide
  assert.match(h.getEl('card').className, /\balc-lh-relaxed\b/);
  assert.match(h.getEl('card').className, /\balc-margin-wide\b/);
  assert(h.requests.some((r) => r.path === '/api/settings' && r.body.includes('key=cardLineHeight&value=relaxed')));
  assert(h.requests.some((r) => r.path === '/api/settings' && r.body.includes('key=cardMargin&value=wide')));

  // 3b. Aa font selector changes cardFont & persists
  h.getEl('aa-card-font').value = 'Helvetica';
  h.getEl('aa-card-font').onchange();
  assert.equal(h.getEl('card-font').value, 'Helvetica');
  assert(h.requests.some((r) => r.path === '/api/settings' && r.body.includes('key=cardFont&value=Helvetica')));
}

// 4. Audio marker transformation (short valid words like own/DNA/RNA must NOT be flagged audio-only)
{
  const h = runHarness({});
  for (const shortWord of ['own', 'DNA', 'RNA', '一']) {
    const opt = h.helpers.transformAudioMarkers(shortWord + ' [sound:word_123.mp3]', true);
    assert.doesNotMatch(opt, /word_123\.mp3/, 'Raw audio filename must be hidden');
    assert.match(opt, /\[Audio\]/, 'Plain monochrome [Audio] badge must be rendered');
    assert.doesNotMatch(opt, /alc-audio-only-notice/, `Valid short word "${shortWord}" must NOT trigger audio-only banner`);
  }

  const audioOnly = h.helpers.transformAudioMarkers('<div>[sound:listen_only.mp3]</div>', true);
  assert.doesNotMatch(audioOnly, /listen_only\.mp3/);
  assert.match(audioOnly, /alc-audio-only-notice/, 'Empty-text audio front face must show honest PW3 unavailable notice');
  assert.match(audioOnly, /\[Audio unavailable on PW3\]/);
}

// 5. Nested inline font clamping is deterministic, idempotent, reversible across repeated A+/A-, and protects sup/sub/.katex
{
  const h = runHarness({ fontScale: '1', cardLayoutMode: 'normalized' });
  const tinyDiv = { tagName: 'DIV', className: '', style: { fontSize: '12px' }, attrs: {}, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const midDiv = { tagName: 'DIV', className: '', style: { fontSize: '30px' }, attrs: {}, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const supEl = { tagName: 'SUP', className: '', style: { fontSize: '11px' }, attrs: {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {} };
  const katexEl = { tagName: 'SPAN', className: 'katex-html', style: { fontSize: '11px' }, attrs: {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {} };
  const fakeContainer = { getElementsByTagName: () => [tinyDiv, midDiv, supEl, katexEl] };

  h.helpers.normalizeCardTypography(fakeContainer);
  const at100Tiny = tinyDiv.style.fontSize;
  const at100Mid = midDiv.style.fontSize;
  assert.equal(at100Tiny, '27px', 'Tiny 12px div must be clamped up to 85% of base (27px)');
  assert.equal(at100Mid, '30px');
  assert.equal(supEl.style.fontSize, '11px', '<sup> must remain untouched');
  assert.equal(katexEl.style.fontSize, '11px', '.katex must remain untouched');

  // Repeated A+ x3 then A- x3 must return EXACTLY to at100 values (no scaling drift!)
  h.getEl('aa-font-plus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  h.getEl('aa-font-plus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  h.getEl('aa-font-plus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  h.getEl('aa-font-minus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  h.getEl('aa-font-minus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  h.getEl('aa-font-minus').onclick(); h.helpers.normalizeCardTypography(fakeContainer);
  assert.equal(tinyDiv.style.fontSize, at100Tiny, 'Repeated A+/A- must return deterministically to 27px without drift');
  assert.equal(midDiv.style.fontSize, at100Mid, 'Repeated A+/A- must return deterministically to 30px without drift');

  // Switch back to original -> restores original 12px / 30px
  h.lBtns[1].onclick();
  h.helpers.normalizeCardTypography(fakeContainer);
  assert.equal(tinyDiv.style.fontSize, '12px', 'Original layout must restore original inline font-size');
  assert.equal(midDiv.style.fontSize, '30px');
}

console.log('Phase 2.1 typography & audio behavioral tests passed (6/6 suites)');
