'use strict';

const assert = require('assert');
const fs = require('fs');

const appJsPath = process.argv[2] || 'assets/app-settings.js';
const src = fs.readFileSync(appJsPath, 'utf8');

// 1. Verify ES5-compatible syncError state and status indicator
assert(src.includes('var syncError = "";'), 'syncError state variable must exist');
assert(
  src.includes('if (syncError) {\n      byId("status").innerHTML = "&#9888; Sync failed";\n      return;\n    }'),
  'updateSyncStatus must render Sync failed when syncError is non-empty'
);

// 2. Verify sticky warning support with tap-to-dismiss
assert(
  src.includes('function warning(message, sticky)'),
  'warning() must accept sticky parameter'
);
assert(
  src.includes('sticky ? message + " (Tap to dismiss)" : message'),
  'sticky warnings must include tap-to-dismiss hint'
);
assert(
  src.includes('if (!sticky) {\n        warningTimer = window.setTimeout('),
  'sticky warnings must not auto-dismiss after 2000ms'
);

// 3. Verify startup sync failure still loads local decks while preserving sticky warning
assert(
  src.includes('function loadDecks(preserveWarning)'),
  'loadDecks must support preserveWarning'
);
assert(
  src.includes('syncNow(function (ok) {') && src.includes('loadDecks(!ok);'),
  'startup sync callback must pass !ok to loadDecks'
);
assert(
  src.includes('if (!preserveWarning) {\n      warning(""); byId("status").innerHTML = "Connecting to AnkINK engine...";\n    }'),
  'loadDecks must preserve sticky warning and status when preserveWarning is true'
);

// 4. Verify syncNow and fullDownload error paths set syncError and show sticky warning
assert(
  src.includes('syncError = message;') && src.includes('warning(message, true);'),
  'sync error paths must set syncError and show sticky warning'
);

// 5. Verify decoupled media sync setting and dedicated /api/sync/media action
assert(src.includes('var syncMedia = false;'), 'syncMedia must default to false');
assert(
  src.includes('function syncMediaNow(done)') &&
    src.includes('request("POST", "/api/sync/media"'),
  'syncMediaNow must invoke dedicated /api/sync/media endpoint'
);
assert(
  src.includes('saveSetting("syncMedia", syncMedia ? "1" : "0")'),
  'media sync toggle must persist syncMedia setting via saveSetting'
);

// 6. Verify warning banner pushes content views down instead of overlapping
assert(
  src.includes('function syncWarningLayout()') &&
    src.includes('show(el);\n      syncWarningLayout();') &&
    src.includes('hide(el);\n      syncWarningLayout();'),
  'warning() must invoke syncWarningLayout() when showing and hiding banners'
);

console.log('Sync error handling contract tests passed');
