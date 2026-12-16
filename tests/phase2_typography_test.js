'use strict';

/**
 * ALC Ink Phase 2.1 + 2.2 Behavioral Tests (UX-001 through UX-011)
 *
 * Verifies real ES5 runtime behavior in `assets/app-settings.js`:
 *   1. Normalized mode unifies front & back base reading font sizes
 *   2. Original layout fallback restores legacy 32px / 26px split & strips alc-* classes
 *   3. Line spacing, margins, alignment & font controls apply immediately & persist
 *   4. Safe DOM text-node transformation for [anki:tts ...]...[/anki:tts] (ZERO spoken answer leak!),
 *      [[type:expression]], [sound:...], [anki:play:...] without mutating HTML attributes
 *   5. Short valid words (own/DNA/RNA/一) never falsely flagged as audio-only
 *   6. Nested inline font clamping is deterministic & reversible across A+ x3 / A- x3
 *   7. Legacy WebKit <details> collapses by default & toggles on <summary> click
 *   8. answerOnly(back, front) strips duplicated FrontSide when no <hr id=answer> exists
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appJsPath = process.argv[2] || 'assets/app-settings.js';
const appSource = fs.readFileSync(appJsPath, 'utf8');

function makeNode(tag, text) {
  const isText = tag === '#text';
  const node = {
    nodeType: isText ? 3 : 1,
    tagName: isText ? undefined : tag.toUpperCase(),
    nodeValue: isText ? String(text || '') : null,
    className: '',
    id: '',
    value: '',
    style: {},
    parentNode: null,
    children: [],
    attributes: {},
    onclick: null,
    offsetHeight: 40,
    scrollTop: 0,
    scrollHeight: 100,
    clientHeight: 100,
    get firstChild() { return this.children[0] || null; },
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 ? (this.parentNode.children[idx + 1] || null) : null;
    },
    appendChild(child) {
      if (child.nodeType === 11) {
        for (const c of child.children.slice()) this.appendChild(c);
        return child;
      }
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    insertBefore(newNode, refNode) {
      if (newNode.nodeType === 11) {
        for (const c of newNode.children.slice()) this.insertBefore(c, refNode);
        return newNode;
      }
      const idx = this.children.indexOf(refNode);
      newNode.parentNode = this;
      if (idx < 0) this.children.push(newNode);
      else this.children.splice(idx, 0, newNode);
      return newNode;
    },
    replaceChild(newNode, oldNode) {
      this.insertBefore(newNode, oldNode);
      this.removeChild(oldNode);
      return oldNode;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    getElementsByTagName(t) {
      const want = t.toUpperCase();
      const out = [];
      (function scan(n) {
        for (const c of n.children) {
          if (c.nodeType === 1) {
            if (want === '*' || c.tagName === want) out.push(c);
            scan(c);
          }
        }
      }(this));
      return out;
    },
    getElementsByClassName() { return []; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 100, left: 100, width: 80, height: 40, bottom: 140, right: 180 }; },
    focus() {}
  };
  return node;
}

function collectText(node) {
  if (node.nodeType === 3) return node.nodeValue || '';
  return (node.children || []).map(collectText).join('');
}

function runHarness(initialSettings) {
  const elements = new Map();
  const requests = [];

  function getEl(id) {
    if (!elements.has(id)) {
      const el = makeNode('DIV');
      el.id = id;
      if (id && (id.includes('panel') || id.includes('dialog') || id === 'warning' || id === 'review-view' || id === 'decks-view' || id === 'sync' || id === 'rating-controls' || id === 'show-controls')) {
        el.className = 'hidden';
      }
      elements.set(id, el);
    }
    return elements.get(id);
  }

  const lhBtns = ['compact', 'normal', 'relaxed'].map((v) => { const e = makeNode('BUTTON'); e.setAttribute('data-value', v); return e; });
  const mBtns = ['narrow', 'medium', 'wide'].map((v) => { const e = makeNode('BUTTON'); e.setAttribute('data-value', v); return e; });
  const aBtns = ['original', 'left', 'center'].map((v) => { const e = makeNode('BUTTON'); e.setAttribute('data-value', v); return e; });
  const lBtns = ['normalized', 'original'].map((v) => { const e = makeNode('BUTTON'); e.setAttribute('data-value', v); return e; });

  const byNameMap = {
    'aa-line-height': lhBtns,
    'aa-margin': mBtns,
    'aa-align': aBtns,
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
    body: makeNode('BODY'),
    documentElement: makeNode('HTML'),
    getElementById: getEl,
    getElementsByName: (n) => byNameMap[n] || [],
    getElementsByClassName: () => [],
    createElement: (t) => makeNode(t),
    createTextNode: (t) => makeNode('#text', t),
    createDocumentFragment: () => ({ nodeType: 11, children: [], appendChild(c) { this.children.push(c); return c; } }),
    addEventListener() {},
    querySelectorAll: () => []
  };

  const win = {
    document, XMLHttpRequest: MockXHR, setTimeout: () => 1, clearTimeout() {},
    scrollTo() {}, addEventListener() {}, close() {},
    innerWidth: 1072, innerHeight: 1448,
    location: { protocol: 'http:', origin: 'http://127.0.0.1:9257', pathname: '/' }
  };
  win.window = win;

  const patched = appSource.replace(
    'loadSettings();',
    'window.__alcTest = { transformAnkiDirectivesInDom: transformAnkiDirectivesInDom, initDetailsFallback: initDetailsFallback, normalizeCardTypography: normalizeCardTypography, answerOnly: answerOnly }; loadSettings();'
  );

  vm.runInNewContext(patched, {
    window: win, document, XMLHttpRequest: MockXHR,
    setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN,
    Math, Date, RegExp, JSON, Object, Array, String, Number, Boolean, console
  }, { filename: appJsPath });

  return { getEl, requests, lhBtns, mBtns, aBtns, lBtns, helpers: win.__alcTest };
}

// 1 & 2 & 3: Normalized layout, Original fallback, alignment/spacing/margins/font persistence
{
  const h = runHarness({ fontScale: '1', cardLineHeight: 'normal', cardMargin: 'medium', cardTextAlign: 'left', cardLayoutMode: 'normalized' });
  assert.equal(h.getEl('front').style.fontSize, '32px');
  assert.equal(h.getEl('back-face').style.fontSize, '32px');
  assert.match(h.getEl('card').className, /\balc-normalized\b/);
  assert.match(h.getEl('card').className, /\balc-align-left\b/);

  // Toggle to Original -> strips all alc-* overrides & restores 32px/26px
  h.lBtns[1].onclick();
  assert.equal(h.getEl('back-face').style.fontSize, '26px');
  assert.doesNotMatch(h.getEl('card').className, /\balc-(normalized|lh-|margin-|align-)/);

  // Back to Normalized -> change align to center, spacing to relaxed, margin to wide, font to Helvetica
  h.lBtns[0].onclick();
  h.aBtns[2].onclick();
  h.lhBtns[2].onclick();
  h.mBtns[2].onclick();
  assert.match(h.getEl('card').className, /\balc-align-center\b/);
  assert.match(h.getEl('card').className, /\balc-lh-relaxed\b/);
  assert.match(h.getEl('card').className, /\balc-margin-wide\b/);
  assert(h.requests.some((r) => r.path === '/api/settings' && r.body.includes('key=cardTextAlign&value=center')));

  h.getEl('aa-card-font').value = 'Helvetica';
  h.getEl('aa-card-font').onchange();
  assert.equal(h.getEl('card-font').value, 'Helvetica');
}

// 4: Safe DOM text-node handling for [anki:tts ...] (ZERO answer leak!), [[type:...]], [sound:...], preserving attributes
{
  const h = runHarness({});
  const root = makeNode('DIV');
  const p1 = makeNode('P');
  p1.setAttribute('data-meta', '[sound:keep_attr.mp3]');
  p1.appendChild(makeNode('#text', '[[type:expression]] [anki:tts lang=en_US voices=AwesomeTTS]SECRET_SPOKEN_'));
  const bold = makeNode('B');
  bold.appendChild(makeNode('#text', 'MORALE_ANSWER'));
  p1.appendChild(bold);
  p1.appendChild(makeNode('#text', '[/anki:tts] Visible prompt text [sound:word.mp3]'));
  root.appendChild(p1);

  h.helpers.transformAnkiDirectivesInDom(root, true);
  const rendered = collectText(root);
  assert.doesNotMatch(rendered, /type:expression/, 'Raw [[type:...]] must not appear');
  assert.doesNotMatch(rendered, /AwesomeTTS|anki:tts/, 'Raw [anki:tts] must not appear');
  assert.doesNotMatch(rendered, /SECRET_SPOKEN_|MORALE_ANSWER/, 'Spoken-only TTS text MUST NOT leak onto screen!');
  assert.doesNotMatch(rendered, /word\.mp3/, 'Raw sound filename must not appear');
  assert.match(rendered, /\[Recall\]/);
  assert.match(rendered, /\[TTS\]/);
  assert.match(rendered, /Visible prompt text/);
  assert.match(rendered, /\[Audio\]/);
  assert.equal(p1.getAttribute('data-meta'), '[sound:keep_attr.mp3]', 'HTML attributes must NEVER be mutated');
}

// 5: Short valid words (own/DNA/RNA/一) NOT misclassified as audio-only; empty audio-only IS flagged
{
  const h = runHarness({});
  for (const w of ['own', 'DNA', 'RNA', '一']) {
    const r = makeNode('DIV');
    r.appendChild(makeNode('#text', w + ' [sound:x.mp3]'));
    h.helpers.transformAnkiDirectivesInDom(r, true);
    assert.doesNotMatch(collectText(r), /Audio unavailable on PW3/, `Valid short word "${w}" must not trigger audio-only notice`);
  }
  const emptyAudio = makeNode('DIV');
  emptyAudio.appendChild(makeNode('#text', '[sound:only.mp3]'));
  h.helpers.transformAnkiDirectivesInDom(emptyAudio, true);
  assert.match(collectText(emptyAudio), /\[Audio unavailable on PW3\]/);
}

// 6: Repeated A+ x3 / A- x3 has ZERO scaling drift
{
  const h = runHarness({ fontScale: '1', cardLayoutMode: 'normalized' });
  const container = makeNode('DIV');
  const tiny = makeNode('DIV'); tiny.style.fontSize = '12px';
  const sup = makeNode('SUP'); sup.style.fontSize = '11px';
  container.appendChild(tiny); container.appendChild(sup);

  h.helpers.normalizeCardTypography(container);
  const base = tiny.style.fontSize;
  assert.equal(base, '27px');
  assert.equal(sup.style.fontSize, '11px');
  for (let k = 0; k < 3; k++) { h.getEl('aa-font-plus').onclick(); h.helpers.normalizeCardTypography(container); }
  for (let k = 0; k < 3; k++) { h.getEl('aa-font-minus').onclick(); h.helpers.normalizeCardTypography(container); }
  assert.equal(tiny.style.fontSize, base, 'Repeated A+/A- must return deterministically with zero drift');
}

// 7: Legacy WebKit <details> collapses by default & toggles on <summary> click
{
  const h = runHarness({});
  const root = makeNode('DIV');
  const det = makeNode('DETAILS');
  const sum = makeNode('SUMMARY'); sum.appendChild(makeNode('#text', 'Hint 1'));
  const body = makeNode('P'); body.appendChild(makeNode('#text', 'Hidden scaffold'));
  det.appendChild(sum); det.appendChild(body); root.appendChild(det);

  h.helpers.initDetailsFallback(root);
  assert.match(det.className, /\balc-details-collapsed\b/, '<details> must start collapsed on legacy WebKit');
  sum.onclick();
  assert.doesNotMatch(det.className, /\balc-details-collapsed\b/, 'Clicking <summary> must expand <details>');
  sum.onclick();
  assert.match(det.className, /\balc-details-collapsed\b/, 'Clicking <summary> again must collapse <details>');
}

// 8: answerOnly(back, front) strips duplicated FrontSide when no <hr id=answer> exists
{
  const h = runHarness({});
  assert.equal(h.helpers.answerOnly('<div class="q">Front</div><div class="a">Back</div>', '<div class="q">Front</div>'), '<div class="a">Back</div>');
  assert.equal(h.helpers.answerOnly('Q<hr id="answer">A', 'Q'), 'A');
}

// 9: Custom self-hosted sync server endpoint is sent on /api/auth/login (without auto-sync)
{
  const h = runHarness({});
  h.getEl('ankiweb-username').value = 'testuser';
  h.getEl('ankiweb-password').value = 'testpass';
  h.getEl('ankiweb-endpoint').value = 'http://127.0.0.1:8080/';
  h.getEl('auth-submit').onclick();
  assert(
    h.requests.some((r) => r.path === '/api/auth/login' && r.body.includes('endpoint=http%3A%2F%2F127.0\.0\.1%3A8080%2F')),
    'Login must forward custom sync server endpoint when provided'
  );
  assert.equal(
    h.requests.filter((r) => r.path === '/api/sync').length,
    0,
    'Login must NOT auto-sync'
  );
}

// 10: Rendering boundary cases (DAILY-007: TTS with IMG/KaTeX, nested <details>, FrontSide edge cases)
{
  const h = runHarness({});

  // 10a: TTS block adjacent to IMG & KaTeX preserves IMG and KaTeX untouched while stripping spoken text
  const root = makeNode('DIV');
  root.appendChild(makeNode('#text', '[anki:tts lang=en_US]SPOKEN_ONLY[/anki:tts]'));
  const img = makeNode('IMG');
  img.setAttribute('src', 'diagram.png');
  root.appendChild(img);
  const katex = makeNode('SPAN');
  katex.className = 'katex';
  katex.appendChild(makeNode('#text', '[sound:not_directive_inside_math] x^2'));
  root.appendChild(katex);
  h.helpers.transformAnkiDirectivesInDom(root, true);
  assert.equal(root.getElementsByTagName('IMG').length, 1, 'IMG must survive directive transform');
  assert.doesNotMatch(collectText(root), /SPOKEN_ONLY/, 'Spoken TTS text must be stripped');
  assert.doesNotMatch(collectText(root), /Audio unavailable on PW3/, 'Card with IMG must NOT be marked audio-only');
  assert.match(collectText(katex), /\[sound:not_directive_inside_math\] x\^2/, 'KaTeX subtree must never be altered');

  // 10b: Nested <details> both start collapsed and toggle independently
  const outer = makeNode('DETAILS');
  const outerSum = makeNode('SUMMARY'); outerSum.appendChild(makeNode('#text', 'Outer Hint'));
  const inner = makeNode('DETAILS');
  const innerSum = makeNode('SUMMARY'); innerSum.appendChild(makeNode('#text', 'Inner Hint'));
  const innerBody = makeNode('DIV'); innerBody.appendChild(makeNode('#text', 'Deep answer'));
  inner.appendChild(innerSum); inner.appendChild(innerBody);
  outer.appendChild(outerSum); outer.appendChild(inner);
  const detWrap = makeNode('DIV'); detWrap.appendChild(outer);
  h.helpers.initDetailsFallback(detWrap);
  assert.match(outer.className, /\balc-details-collapsed\b/);
  assert.match(inner.className, /\balc-details-collapsed\b/);
  outerSum.onclick();
  assert.doesNotMatch(outer.className, /\balc-details-collapsed\b/, 'Outer expands');
  assert.match(inner.className, /\balc-details-collapsed\b/, 'Inner stays collapsed until tapped');
  innerSum.onclick();
  assert.doesNotMatch(inner.className, /\balc-details-collapsed\b/, 'Inner expands independently');

  // 10c: FrontSide dedup preserves back when front is empty or does not match prefix
  assert.equal(h.helpers.answerOnly('<div>Answer Only</div>', ''), '<div>Answer Only</div>');
  assert.equal(h.helpers.answerOnly('<div>Different Front</div><div>Back</div>', '<div>Original Front</div>'), '<div>Different Front</div><div>Back</div>');
}

console.log('Phase 2.1 + 2.2 + 2.3 typography, DOM directives, details & syncEndpoint tests passed (10/10 suites)');
