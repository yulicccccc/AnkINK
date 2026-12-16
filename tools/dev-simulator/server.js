#!/usr/bin/env node
'use strict';

/**
 * ALC Ink Windows-compatible Frontend Development Simulator
 *
 * Serves the official AnkINK `simulator/` shell and `assets/` UI over
 * http://127.0.0.1:9257/simulator/ backed strictly by synthetic fixtures.
 *
 * - ZERO real AnkiWeb network traffic
 * - ZERO personal Anki databases, media, or credentials
 *
 * Usage:
 *   node tools/dev-simulator/server.js
 *   ALC_SIM_SYNC_ERROR=1 node tools/dev-simulator/server.js
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const ASSETS_DIR = path.join(REPO_ROOT, 'assets');
const SIMULATOR_DIR = path.join(REPO_ROOT, 'simulator');
const PORT = Number(process.env.ALC_SIM_PORT || 9257);
const SIMULATE_SYNC_ERROR = process.env.ALC_SIM_SYNC_ERROR === '1' || process.argv.includes('--simulate-sync-error');
const SIMULATE_MEDIA_ERROR = process.env.ALC_SIM_MEDIA_ERROR === '1' || process.argv.includes('--simulate-media-error');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

// Synthetic settings state (in-memory only)
const settings = {
  fontFamily: 'serif',
  fontScale: '100',
  rotationMode: 'portrait',
  fullRefreshEvery: '10',
  pageButtonMode: 'normal',
  nightMode: '0',
  nightModeAvailable: false,
  syncMedia: false,
  cardLineHeight: 'normal',
  cardMargin: 'medium',
  cardLayoutMode: 'normalized',
  cardTextAlign: 'left',
  simulator: true
};

// Synthetic decks and cards (purely fictional test fixtures)
const syntheticDecks = [
  { id: 101, name: 'ALC::Synthetic Foundations', new: 3, learning: 1, review: 4 },
  { id: 102, name: 'ALC::E-Ink Typography Test', new: 2, learning: 0, review: 2 },
  { id: 103, name: 'ALC::Math & Code Samples', new: 1, learning: 0, review: 3 }
];

const syntheticCardsByDeck = {
  101: [
    {
      id: 1001,
      flag: 0,
      front: '<div class="alc-card"><div class="alc-tag">SYNTHETIC FIXTURE</div><h2>Why does ALC Ink separate collection data from <code>/var/local</code> on PW3?</h2><p class="alc-hint">Think about partition sizes on Kindle Paperwhite 3.</p></div>',
      back: '<div class="alc-card"><div class="alc-tag">SYNTHETIC FIXTURE</div><h2>Why does ALC Ink separate collection data from <code>/var/local</code> on PW3?</h2><hr id="answer"><p><code>/var/local</code> is only <strong>60 MB</strong>. Storing <code>collection.anki2</code> and media under <code>/mnt/us/ankink/data</code> (~2.5 GB free) prevents <code>ENOSPC</code> while keeping credentials isolated in <code>/var/local/ankink</code>.</p></div>',
      css: '.alc-card { font-family: Georgia, serif; line-height: 1.5; } .alc-tag { font-size: 0.75em; letter-spacing: 0.08em; border: 1px solid #000; display: inline-block; padding: 2px 6px; margin-bottom: 10px; } .alc-hint { font-style: italic; margin-top: 12px; }'
    },
    {
      id: 1002,
      flag: 1,
      front: '<div class="alc-card"><div class="alc-tag">SYNTHETIC FIXTURE</div><h2>What JavaScript standard must Mesquite frontend code follow?</h2></div>',
      back: '<div class="alc-card"><div class="alc-tag">SYNTHETIC FIXTURE</div><h2>What JavaScript standard must Mesquite frontend code follow?</h2><hr id="answer"><p>Strict <strong>ES5</strong> (no <code>const</code>/<code>let</code>, arrow functions, or <code>fetch</code>) for compatibility with legacy Kindle WebKit.</p></div>',
      css: '.alc-card { font-family: Georgia, serif; line-height: 1.5; } .alc-tag { font-size: 0.75em; border: 1px solid #000; display: inline-block; padding: 2px 6px; margin-bottom: 10px; }'
    }
  ],
  102: [
    {
      id: 2001,
      flag: 0,
      front: '<div class="alc-card"><h2>E-Ink Contrast Check</h2><p>High-contrast monochrome text, borders, and spacing for 1072×1448 Paperwhite 3.</p></div>',
      back: '<div class="alc-card"><h2>E-Ink Contrast Check</h2><hr id="answer"><p>Verified clean grayscale rendering with zero external font or script dependencies.</p></div>',
      css: '.alc-card { border-left: 4px solid #000; padding-left: 14px; }'
    }
  ],
  103: [
    {
      id: 3001,
      flag: 2,
      front: '<div class="alc-card"><h2>Synthetic Complexity Question</h2><p>What is the worst-case lookup complexity of a balanced binary search tree?</p></div>',
      back: '<div class="alc-card"><h2>Synthetic Complexity Question</h2><hr id="answer"><p><strong>O(log n)</strong>.</p></div>',
      css: '.alc-card { line-height: 1.55; }'
    }
  ]
};

let pendingReviews = 0;
let reviewToken = 1;
const deckCursor = { 101: 0, 102: 0, 103: 0 };
const undoStack = [];

function buildSyntheticActivity() {
  const days = [];
  const today = new Date();
  let total = 0;
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const count = i < 14 ? ((i * 7 + 13) % 28) + 4 : (i % 5 === 0 ? 0 : ((i * 11) % 24));
    total += count;
    days.push({ date: iso, count });
  }
  return {
    type: 'review-activity',
    startDate: days[0].date,
    endDate: days[days.length - 1].date,
    days,
    todayCount: days[days.length - 1].count,
    streak: 14,
    total
  };
}

function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveStatic(res, rootDir, relPath) {
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(rootDir, safePath);
  if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found: ' + relPath);
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(fullPath).pipe(res);
}

function parseForm(body) {
  const params = new URLSearchParams(body);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'GET') {
    if (pathname === '/simulator' || pathname === '/simulator/') {
      return serveStatic(res, SIMULATOR_DIR, 'index.html');
    }
    if (pathname.startsWith('/simulator/')) {
      return serveStatic(res, SIMULATOR_DIR, pathname.slice('/simulator/'.length));
    }
    if (pathname === '/' || pathname === '/index.html') {
      return serveStatic(res, ASSETS_DIR, 'index.html');
    }
    if (pathname === '/api/status' || pathname === '/health') {
      return sendJson(res, 200, {
        type: 'status',
        version: '0.5.1-alc-dev',
        collectionOpen: true,
        authenticated: true,
        collection: 'synthetic://alc-ink-dev-fixture',
        pendingReviews,
        error: ''
      });
    }
    if (pathname === '/api/settings') {
      return sendJson(res, 200, Object.assign({ type: 'settings' }, settings));
    }
    if (pathname === '/api/update-status') {
      return sendJson(res, 200, { type: 'update-status', available: false, dismissed: false });
    }
    if (pathname === '/api/decks') {
      const decks = syntheticDecks.map((d) => ({
        id: d.id,
        name: d.name,
        cards: d.new + d.learning + d.review,
        new: d.new,
        learning: d.learning,
        review: d.review
      }));
      return sendJson(res, 200, { type: 'decks', path: 'synthetic://alc-ink-dev-fixture', decks });
    }
    if (pathname === '/api/review-activity') {
      return sendJson(res, 200, buildSyntheticActivity());
    }
    const nextMatch = pathname.match(/^\/api\/decks\/(\d+)\/next$/);
    if (nextMatch) {
      const deckId = Number(nextMatch[1]);
      const cards = syntheticCardsByDeck[deckId] || [];
      const idx = deckCursor[deckId] || 0;
      if (idx >= cards.length) {
        return sendJson(res, 200, { type: 'complete', deckId });
      }
      const card = cards[idx];
      const deck = syntheticDecks.find((d) => d.id === deckId) || { new: 0, learning: 0, review: 0 };
      reviewToken += 1;
      return sendJson(res, 200, {
        type: 'card',
        deckId,
        id: card.id,
        flag: card.flag,
        reviewToken,
        front: card.front,
        back: card.back,
        css: card.css,
        counts: { new: deck.new, learning: deck.learning, review: deck.review },
        buttons: [
          { rating: 1, label: 'Again', interval: '1m' },
          { rating: 2, label: 'Hard', interval: '6m' },
          { rating: 3, label: 'Good', interval: '1d' },
          { rating: 4, label: 'Easy', interval: '4d' }
        ]
      });
    }
    // Serve static assets from assets/
    return serveStatic(res, ASSETS_DIR, pathname.slice(1));
  }

  // POST endpoints
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    const form = parseForm(body);
    if (pathname === '/api/sync') {
      if (SIMULATE_SYNC_ERROR) {
        return sendJson(res, 200, {
          type: 'error',
          message: 'Simulated offline sync error (synthetic dev fixture)',
          pendingReviews,
          statePersisted: true
        });
      }
      pendingReviews = 0;
      return sendJson(res, 200, {
        type: 'sync',
        required: 'none',
        uploadAllowed: false,
        downloadAllowed: false,
        message: '',
        mediaSynced: false,
        pendingReviews: 0,
        statePersisted: true
      });
    }
    if (pathname === '/api/sync/media') {
      if (SIMULATE_MEDIA_ERROR) {
        return sendJson(res, 200, {
          type: 'error',
          stage: 'preflight',
          category: 'storage',
          message: 'Simulated insufficient media storage (synthetic dev fixture)'
        });
      }
      return sendJson(res, 200, {
        type: 'media-sync',
        stage: 'media_sync',
        mediaSynced: true
      });
    }
    if (pathname === '/api/settings') {
      if (form.key && Object.prototype.hasOwnProperty.call(settings, form.key)) {
        settings[form.key] = form.key === 'syncMedia' ? (form.value === '1') : form.value;
      }
      return sendJson(res, 200, Object.assign({ type: 'settings' }, settings));
    }
    if (pathname === '/api/answer') {
      const cardId = Number(form.card);
      for (const deck of syntheticDecks) {
        const list = syntheticCardsByDeck[deck.id] || [];
        const idx = deckCursor[deck.id] || 0;
        if (list[idx] && list[idx].id === cardId) {
          undoStack.push({ deckId: deck.id, prevIdx: idx });
          deckCursor[deck.id] = idx + 1;
          if (deck.review > 0) deck.review -= 1;
          else if (deck.new > 0) deck.new -= 1;
          pendingReviews += 1;
          break;
        }
      }
      return sendJson(res, 200, { type: 'answered', pendingReviews, statePersisted: true });
    }
    if (pathname === '/api/undo') {
      const last = undoStack.pop();
      if (last) {
        deckCursor[last.deckId] = last.prevIdx;
        const deck = syntheticDecks.find((d) => d.id === last.deckId);
        if (deck) deck.review += 1;
        if (pendingReviews > 0) pendingReviews -= 1;
      }
      return sendJson(res, 200, { type: 'undone', pendingReviews, statePersisted: true });
    }
    if (pathname === '/api/refresh') {
      return sendJson(res, 200, { type: 'refreshed', simulated: true });
    }
    if (pathname === '/api/night-mode') {
      return sendJson(res, 503, { type: 'error', message: 'Night Mode is unavailable in host simulator' });
    }
    if (pathname === '/api/quit') {
      return sendJson(res, 200, { type: 'quitting' });
    }
    sendJson(res, 404, { type: 'error', message: 'Unknown simulator endpoint: ' + pathname });
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`ALC Ink Windows Dev Simulator listening at http://127.0.0.1:${PORT}/simulator/`);
  console.log(`Synthetic fixtures only | simulateSyncError=${SIMULATE_SYNC_ERROR}`);
});
