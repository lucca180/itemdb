/*
  This file contains some utility functions for itemdb userscripts
*/

// For some pages, we need to watch if we receive the item data from the neo server
// We only watch requests that contains the data from items. Everything else is ignored.

const originalOpen = window.XMLHttpRequest.prototype.open;
const originalFetch = window.fetch;

function idb_watchItemRequests(paramName){
  XMLHttpRequest.prototype.open = function() {
    this.addEventListener("load", function() {
      // files and images (blob, arraybuffer...) are not text
      if (typeof this.response !== 'string' || !this.response.includes("{")) return;

      let requestData;
      try {
        requestData = JSON.parse(this.response);
      } catch {
        return;
      }

      // check if the request contains the item data we want, if not we ignore it
      if (typeof requestData?.[paramName] === 'undefined') return;
      resItemData.push(requestData);
    })
   
    originalOpen.apply(this, arguments);
  }
}

function idb_registerFetchWatcher({ match, eventName }) {
  const targetWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  if (!targetWindow.__idbFetchWatchers) {
    targetWindow.__idbFetchWatchers = [];
  }

  if (!targetWindow.__idbFetchPatched) {
    targetWindow.__idbFetchPatched = true;

    const originalFetch = targetWindow.fetch;

    targetWindow.fetch = async (...args) => {
      const response = await originalFetch(...args);
      const clonedResponse = response.clone();

      let responseText = '';
      try {
        responseText = await clonedResponse.text();
      } catch {
        return response;
      }

      let requestData;
      try {
        requestData = JSON.parse(responseText);
      } catch {
        return response;
      }

      for (const watcher of targetWindow.__idbFetchWatchers) {
        try {
          if (watcher.match({ args, requestData, response })) {
            document.dispatchEvent(
              new CustomEvent(watcher.eventName, { detail: requestData })
            );
          }
        } catch {}
      }

      return response;
    };
  }

  targetWindow.__idbFetchWatchers.push({ match, eventName });
}

// ---------------------------------------------------------------------------
// API error helpers
// Turn an API response into a friendly, user-facing message based on the HTTP
// status code. Works with both the GM_xmlhttpRequest/GM.xmlHttpRequest response
// object (res.status, res.responseHeaders) and a fetch Response (res.headers).
// ---------------------------------------------------------------------------

const idb_TROUBLESHOOT_URL = 'https://itemdb.com.br/tools/troubleshooting';

// Friendly message templates by HTTP status code.
// Templates may contain the {retryAfter} and {troubleshoot} placeholders.
const idb_apiStatusMessages = {
  0: "Couldn't connect. Check your internet connection and try again.",
  400: 'Invalid request.',
  401: "Your session may be invalid or expired. See {troubleshoot} for help.",
  403: "You don't have permission to do this.",
  404: "The requested resource wasn't found.",
  405: "This action isn't allowed.",
  429: 'Request limit reached. Please wait {retryAfter} and try again.',
  500: 'Something went wrong on the server. Please try again in a moment.',
};

// Turns a Retry-After value (in seconds) into a readable string like
// "5 minutes" or "30 seconds". Returns null when there's nothing to show.
function idb_formatRetryAfter(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return null;

  if (total < 60) {
    const s = Math.round(total);
    return `${s} ${s === 1 ? 'second' : 'seconds'}`;
  }

  const minutes = Math.round(total / 60);
  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }

  const hours = Math.round(total / 3600);
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

// Reads the Retry-After header from either a GM response (raw header string)
// or a fetch Response (Headers object). Returns the value in seconds or null.
function idb_getRetryAfterSeconds(res) {
  if (!res) return null;

  try {
    // fetch Response
    if (res.headers && typeof res.headers.get === 'function') {
      const value = res.headers.get('Retry-After');
      return value != null ? Number(value) : null;
    }

    // GM_xmlhttpRequest / GM.xmlHttpRequest: raw header string
    if (typeof res.responseHeaders === 'string') {
      const match = res.responseHeaders.match(/^retry-after:\s*(.+)$/im);
      if (match) return Number(match[1].trim());
    }
  } catch {
    return null;
  }

  return null;
}

// Normalizes any supported response into a small, predictable object.
function idb_parseApiError(res) {
  let status = 0;
  try {
    if (res && typeof res.status === 'number') status = res.status;
  } catch {
    status = 0;
  }

  const retryAfterSeconds = idb_getRetryAfterSeconds(res);
  const retryAfter = idb_formatRetryAfter(retryAfterSeconds);

  return {
    status,
    retryAfterSeconds,
    retryAfter,
    isRateLimited: status === 429,
  };
}

// Returns a friendly, user-facing message for an API error response.
// options: { html = false, fallback }
//  - html: when true, the troubleshooting link is rendered as an <a> tag,
//    otherwise it's plain text with the URL in parentheses.
//  - fallback: message to use when the status has no specific template.
function idb_getApiErrorMessage(res, options) {
  const { html = false, fallback } = options || {};
  const { status, retryAfter } = idb_parseApiError(res);

  let template = idb_apiStatusMessages[status];
  if (!template && status >= 500 && status <= 599) {
    template = idb_apiStatusMessages[500];
  }
  if (!template) {
    template = fallback || 'Something went wrong. Please try again.';
  }

  // Resolve the retry time. When there's no Retry-After we fall back to a
  // generic "later" phrasing instead of leaving an empty wait time.
  let message;
  if (retryAfter) {
    message = template.replace('{retryAfter}', retryAfter);
  } else {
    message = template
      .replace('Please wait {retryAfter} and try again.', 'Please try again later.')
      .replace('{retryAfter}', 'a moment');
  }

  const troubleshoot = html
    ? `<a href="${idb_TROUBLESHOOT_URL}" target="_blank">the troubleshooting page</a>`
    : `the troubleshooting page (${idb_TROUBLESHOOT_URL})`;
  message = message.replace('{troubleshoot}', troubleshoot);

  return message;
}

// Convenience predicates.
function idb_isRateLimited(res) {
  return idb_parseApiError(res).status === 429;
}

function idb_isAuthError(res) {
  const { status } = idb_parseApiError(res);
  return status === 401 || status === 403;
}

// ---------------------------------------------------------------------------
// NP openables (bags, chests, booster packs...)
//
// Neopets doesn't list what came out of an NP item, so we read your NP inventory (from
// the Quick Stock list, the same request that page makes) once when you choose an action
// in the item popup and once when Neopets answers it. The difference is what came out:
// objects with an id newer than any you had before, plus the used item itself if it
// turned into another item. That's 2 extra requests per use (4 with more than 100
// items); actions that only move the item read nothing, and past 200 items we stop.
//
// Sent to itemdb: the name and image of the item you used, and the name and item id of
// what came out. The inventory readings stay in this tab. If anything looks off, nothing
// is sent. Stored in your browser: only the time of your last item use (see below).
// ---------------------------------------------------------------------------

// Stored in your browser (Tampermonkey storage): { end, useId } of the last item use in
// any tab. useId is the use time plus a random id for the tab - nothing else.
const idb_NP_ACTIVITY_KEY = 'idb_lastNeoActivity';

const idb_NP_OPENING_CONFIG = {
  // the "before" reading must be at most this old when the item is used
  maxBeforeAge: 60 * 1000,
  // items per Quick Stock page (the page accepts 20, 50 or 100)
  perPage: 100,
  // inventories bigger than this many pages are left alone
  maxPages: 2,
};

// Actions that only move the item somewhere else: nothing comes out of them, so we
// don't read anything for them.
const idb_NP_IGNORED_ACTIONS = [
  'safetydeposit',
  'donate',
  'drop',
  'stockshop',
  'stockgallery',
  'give',
  'auction',
  'stamp',
  'tradingpost',
];

// Random id for this tab, only used to tell this tab's item uses apart from other tabs'
const idb_npTabId = Math.random().toString(36).slice(2);

// Request times from the page (Resource Timing) use this tab's own clock. Other tabs
// can only be compared through the computer clock, so we convert them to it.
function idb_perfToEpoch(perfTime) {
  const drift = Date.now() - (performance.timeOrigin + performance.now());
  return performance.timeOrigin + perfTime + drift;
}

// Reads one page of your NP items from the Quick Stock list (the same request the
// Quick Stock page makes when you choose its unstacked view). Only the object id,
// item id and name of each object are kept.
async function idb_fetchQuickstockPage(page) {
  const params = new URLSearchParams({ page, per_page: idb_NP_OPENING_CONFIG.perPage, filter: 'np', sort: 'recent', stack: 0 });
  const res = await fetch(`/np-templates/ajax/quickstock/get_items.php?${params}`);
  const data = await res.json();
  if (!data?.success || !Array.isArray(data.items)) throw new Error('quickstock');

  const objects = data.items.map((item) => ({ objId: Number(item.objId), itemId: Number(item.oii), name: item.name }));
  if (objects.some((obj) => !obj.objId || !obj.itemId || !obj.name)) throw new Error('quickstock');

  return { totalPages: Number(data.total_pages) || 1, objects };
}

// Reads every NP object in your inventory (1 or 2 requests). Returns null when the
// inventory has more than maxPages pages or when a request fails: then the item use
// is simply not reported.
async function idb_fetchNpInventory() {
  const start = Date.now();
  try {
    const first = await idb_fetchQuickstockPage(1);
    if (first.totalPages > idb_NP_OPENING_CONFIG.maxPages) return null;

    const objects = [...first.objects];
    for (let page = 2; page <= first.totalPages; page++) objects.push(...(await idb_fetchQuickstockPage(page)).objects);

    return { start, end: Date.now(), objects };
  } catch {
    return null;
  }
}

// Works out what came out of one item use. No requests here, only the comparison.
// parent: { objId, itemId } - the item you used, as it was before the use
// maxObjId: the biggest object id in your inventory before the use
// after: every NP object ({ objId, itemId, name }) after the use
function idb_evaluateNpOpening({ parent, maxObjId, after }) {
  // objects that didn't exist before the use
  const drops = after.filter((obj) => obj.objId > maxObjId);

  // the item you used may keep its object id and turn into one of the items it gave
  const inherited = after.find((obj) => obj.objId === parent.objId);
  if (inherited && inherited.itemId !== parent.itemId) drops.push(inherited);

  // only the name and item id of each item that came out
  return drops.map((drop) => ({ name: drop.name, item_id: drop.itemId, isLE: false }));
}

// Watches your inventory page and calls onOpening(items, parentItem) for every NP item
// use whose result could be worked out for sure. Items are sent with their item id
// because the Quick Stock list has no images.
// debug(step, details) is optional and only used when we test the script locally.
function idb_handleNPOpenables({ onOpening, debug = () => {} }) {
  if (typeof PerformanceObserver === 'undefined' || !performance?.timeOrigin) return;
  GM_deleteValue('prevInventory'); // removes what older versions of the script stored

  let current = null; // the item whose info popup is open

  // 1. You clicked an item: remember which one (name and image from your inventory page)
  const onItemInfo = (objId) => {
    const el = document.querySelector(`.item-img[data-objid="${objId}"]`);
    const parent = el?.dataset.itemname && el.dataset.image
      ? { objId, name: el.dataset.itemname, img: el.dataset.image }
      : null;

    current = { parent, before: null, ignored: true, used: false };
    debug('item info', { objId, parent });
  };

  // 3. Neopets answered your action: read the inventory again and compare.
  // Every check below exists to make sure nothing that didn't come out of this item
  // is reported as if it did. When in doubt, nothing is sent.
  const onItemUse = async (use) => {
    const useId = `${Math.round(use.start)}-${idb_npTabId}`;
    const prevActivity = GM_getValue(idb_NP_ACTIVITY_KEY, null);
    // let other tabs (and this one) know an item was just used
    GM_setValue(idb_NP_ACTIVITY_KEY, { end: use.end, useId });

    const discard = (reason, details) => debug(`discarded: ${reason}`, details);

    // only one use per popup: a second one would need a new "before" reading
    const opening = current;
    if (!opening || opening.used) return discard('no fresh item info for this use (second use?)');
    opening.used = true;

    if (!opening.parent) return discard('used item not found in the grid');
    if (opening.ignored || !opening.before) return discard('no snapshot (ignored or no action chosen)');

    const before = await opening.before;
    if (!before) return discard('before snapshot failed (or more than maxPages)');

    // the "before" reading must have finished before the use, and be recent
    if (before.end >= use.start || use.start - before.end > idb_NP_OPENING_CONFIG.maxBeforeAge)
      return discard('before snapshot not finished before the use, or too old', { before: [before.start, before.end], use });

    // an item used in another tab after the "before" reading could mix its items with ours
    if (prevActivity && prevActivity.end >= before.start)
      return discard('another use happened after the snapshot', { prevActivity, before: [before.start, before.end] });

    const parent = before.objects.find((obj) => obj.objId === opening.parent.objId);
    if (!parent) return discard('used item not in the before snapshot', { parent: opening.parent });

    const maxObjId = Math.max(...before.objects.map((obj) => obj.objId));
    const after = await idb_fetchNpInventory();
    if (!after) return discard('after snapshot failed (or more than maxPages)');

    // same as above, for an item used anywhere (this tab included) while we were reading
    const lastActivity = GM_getValue(idb_NP_ACTIVITY_KEY, null);
    if (lastActivity && lastActivity.useId !== useId && lastActivity.end >= before.start)
      return discard('another use happened before the after snapshot', { lastActivity, before: [before.start, before.end] });

    const items = idb_evaluateNpOpening({ parent, maxObjId, after: after.objects });
    if (!items.length) return discard('no drops found', { parent, maxObjId });

    const parentItem = { name: opening.parent.name, img: opening.parent.img };
    debug('opening', { parentItem, items, maxObjId, parentObjId: parent.objId });
    onOpening(items, parentItem);
  };

  // The browser keeps a list of the requests the page made (Resource Timing). We only
  // look at two of them: the item info popup and the item use. We see their address and
  // timing, never their content, and we don't touch the page's own code.
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const url = new URL(entry.name, location.href);

      // NP items use obj_id, NC items use cash_obj_id (NC items are not handled here)
      if (url.pathname.endsWith('/np-templates/views/iteminfo.phtml') && url.searchParams.get('obj_id'))
        onItemInfo(Number(url.searchParams.get('obj_id')));

      if (url.pathname.endsWith('/np-templates/views/useobject.phtml'))
        onItemUse({ start: idb_perfToEpoch(entry.startTime), end: idb_perfToEpoch(entry.responseEnd) });
    }
  }).observe({ type: 'resource' });

  // 2. You chose an action in the popup: read the inventory now, the last moment before
  // the use. It is read once per popup, even if you change your mind. Moving actions
  // (see idb_NP_IGNORED_ACTIONS) read nothing, and if one of them is the action you end
  // up using, the inventory is not read again after it either.
  document.addEventListener('change', (e) => {
    if (!current || current.used || !e.target.matches?.('#iteminfo_select_action select')) return;

    const action = (e.target.value || '').toLowerCase();
    current.ignored = idb_isIgnoredNpAction(action);
    if (!current.ignored && !current.before) current.before = idb_fetchNpInventory();
    debug('action chosen', { action, ignored: current.ignored, snapshot: !!current.before });
  }, true);
}

// true for actions that only move the item (or when no action was chosen)
function idb_isIgnoredNpAction(action) {
  return !action || idb_NP_IGNORED_ACTIONS.includes(action) || action.includes('groom');
}

// Removes the value this feature stores in your browser
function idb_clearNPRecords() {
  GM_deleteValue(idb_NP_ACTIVITY_KEY);
}

// this is used to convert shop ids to item categories
const idb_shopIDToCategory={'1':'food','2':'magic item','3':'toy','4':'clothes','5':'grooming','7':'book','8':'collectable card','9':'battle magic','10':'defence magic','12':'gardening','13':'medicine','14':'candy','15':'baked','16':'healthy food','17':'gift','18':'smoothie','20':'tropical food','21':'island merchandise','22':'space food','23':'space battle','24':'space defence','25':'petpet','26':'robot petpet','27':'aquatic petpet','30':'spooky food','31':'spooky petpet','34':'coffee','35':'slushie','36':'ice crystal','37':'snow food','38':'faerie book','39':'faerie food','40':'faerie petpet','41':'furniture','42':'tyrannian food','43':'tyrannian furniture','44':'tyrannian petpet','45':'tyrannian weaponry','46':'hot dog','47':'pizza','48':'usuki doll','49':'desert food','50':'desert petpet','51':'desert scroll','53':'school','54':'desert weapon','55':'desert pottery','56':'medieval food','57':'medieval petpet','58':'stamp','59':'haunted weaponry','60':'spooky furniture','61':'wintery petpet','62':'jelly food','63':'refreshments','66':'kiko lake food','67':'kiko lake carpentry','68':'collectibles','69':'petpet supplies','70':'booktastic book','71':'kreludan furniture','72':'kreludan food','73':'meridell potion','74':'darigan toy','75':'faerie furniture','76':'roo island merchandise','77':'brightvale books','78':'brightvale scroll','79':'brightvale windows','80':'brightvale armour','81':'brightvale fruit','82':'brightvale motes','83':'brightvale potions','84':'instrument','85':'medical cures','86':'sea shells','87':'maractite weaponry','88':'maraquan petpets','89':'geraptiku petpet','90':'qasalan food','91':'qasalan weaponry','92':'qasalan tablets','93':'faerie weapon shop','94':'altadorian armour','95':'altadorian food','96':'altadorian magic','97':'altadorian petpets','98':'plushies','100':'wonderous weaponry','101':'exotic foods','102':'remarkable restoratives','103':'fanciful fauna','104':'neovian antiques','105':'neovian pastries','106':'neovian press','107':'neovian attire','108':'mystical surroundings','110':"lampwyck's lights fantastic",'111':"cog's togs",'112':'molten morsels','113':'moltaran petpets','114':'moltaran books','116':'springy things','117':'ugga shinies','118':'bookshelf decor',};
