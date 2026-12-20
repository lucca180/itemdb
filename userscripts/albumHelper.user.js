// ==UserScript==
// @name         itemdb - Stamp Album Helper
// @version      2.2.0
// @author       itemdb
// @namespace    itemdb
// @description  Shows the price of your missing stamps, your album progress and imports it to your itemdb checklist
// @icon         https://itemdb.com.br/favicon.ico
// @match        *://*.neopets.com/stamps.phtml?type=album&page_id=*
// @match        *://*.itemdb.com.br/*
// @require      https://itemdb.com.br/js/script-utils.js?v3
// @connect      itemdb.com.br
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// ==/UserScript==

// itemdb troubleshooting - https://itemdb.com.br/tools/troubleshooting
// The previous version lives in albumHelperLegacy.user.js
const script_info = {
  version: GM_info.script.version,
  versionCode: Number(GM_info.script.version.replaceAll(".", ""))
}

if(typeof unsafeWindow !== "undefined")
  unsafeWindow.itemdb_albumHelper = script_info;
else window.itemdb_albumHelper = script_info;

if(!window.location.href.includes("neopets.com")) return;

/****************************************************************************************
 *
 *  < Stamp Album Helper by u/Eat_Wooloo_As_Mutton and updated by itemdb >
 *
 *  - Missing stamps show their image (faded) and price (switch "Prices on stamps" below the album)
 *  - Click a stamp to see its rarity, price and where to search it (arrow keys move between stamps)
 *  - Progress bar with the NP needed to complete the album and an import to your itemdb checklist
 *
 *  This script uses some functionality from diceroll's Search Helper script
 *  (https://github.com/diceroll123/NeoSearchHelper)
 *
 ****************************************************************************************/

const albumID = location.search.match(/page_id=(\d+)/)?.[1];
if (!albumID) return;

const hasPremium = !!$("#sswmenu .imgmenu").length;
// the album is the .content table with the most stamp cells (td > img). Other scripts can add their own
// tables before it (the Pet Sidebar Module does it after this script starts), so never use .first()
const $album = (() => {
  let best = $();
  let bestCount = 0;
  $(".content table").each(function () {
    const count = $(this).children("tbody").children("tr").children("td").children("img").length;
    if (count > bestCount) {
      best = $(this);
      bestCount = count;
    }
  });
  return best;
})();
// the "You have N stamps on this page!" (or "<user> has N stamps on this page!") line
const $youHave = $(".content center").filter(function () {
  return /(?:You have|\S+ has) \d+ stamps?/.test($(this).text());
}).last();

const isOwnAlbum = (() => {
  if (/You have \d+ stamps?/.test($youHave.text())) return true;
  const owner = new URLSearchParams(location.search).get("owner");
  if (!owner) return true;
  const loggedIn = $("#header a[href*='userlookup.phtml?user='], .user a[href*='userlookup.phtml?user=']")
    .first()
    .attr("href")
    ?.match(/user=([^&]+)/i)?.[1];
  return !!loggedIn && loggedIn.toLowerCase() === owner.toLowerCase();
})();

const fmt = new Intl.NumberFormat().format;
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format;

const LOGO = "https://itemdb.com.br/logo_icon.svg";
const ACCENT = "#FFCC00";
const albumLink = `https://itemdb.com.br/api/v1/tools/album-helper/redirect?album_id=${albumID}`;

// ---------- styles ---------- //
$("head").append(`<style>
  .idb { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 13px; color: #E2E8F0; line-height: 1.4; text-align: left; }
  .idb * { box-sizing: border-box; }
  .idb a { color: inherit; }
  .idb-card { background: #1A202C; border: 1px solid #2D3748; border-radius: 10px; padding: 14px; width: 450px; margin: 12px auto; box-shadow: 0 4px 14px rgba(0,0,0,.18); }
  .idb-row { display: flex; align-items: center; gap: 10px; }
  .idb-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .idb-muted { color: #A0AEC0; font-size: 12px; }
  .idb-title { font-weight: 700; font-size: 15px; color: #fff; }
  .idb-hint { color: #718096; font-size: 11px; }
  .idb-badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; white-space: nowrap; }
  .idb-badge.gray   { background: rgba(160,174,192,.16); color: #CBD5E0; }
  .idb-badge.green  { background: rgba(104,211,145,.16); color: #68D391; }
  .idb-badge.pink   { background: rgba(237,100,166,.18); color: #F687B3; }
  .idb-badge.red    { background: rgba(252,129,129,.18); color: #FC8181; }
  .idb-badge.orange { background: rgba(246,173,85,.18); color: #F6AD55; }
  .idb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: none; border-radius: 6px; cursor: pointer; font: 600 12px/1 -apple-system, "Segoe UI", Roboto, sans-serif; height: 30px; padding: 0 10px; flex-shrink: 0; text-decoration: none !important; }
  .idb-btn.primary { background: ${ACCENT}; color: #1A202C !important; }
  .idb-btn.primary:hover { background: #FFD633; }
  .idb-btn.ghost { background: #2D3748; color: #E2E8F0 !important; }
  .idb-btn.ghost:hover { background: #4A5568; }
  .idb-icon-btn { width: 30px; height: 30px; border-radius: 8px; background: #2D3748; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; border: none; }
  .idb-icon-btn:hover { background: #4A5568; }
  .idb-icon-btn img { width: 20px; height: 20px; object-fit: contain; }
  .idb-tile { width: 92px; height: 92px; border-radius: 8px; background: #fff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .idb-arrow { width: 28px; align-self: stretch; border-radius: 6px; background: transparent; border: none; color: #A0AEC0; font-size: 18px; cursor: pointer; }
  .idb-arrow:hover { background: #2D3748; color: #fff; }

  /* progress bar */
  .idb-bar { width: 450px; margin: 12px auto; background: #1A202C; border-radius: 10px; padding: 10px 12px; display: flex; align-items: center; gap: 12px; }
  .idb-bar > img { display: block; flex-shrink: 0; }
  .idb-error { color: #FEB2B2; }
  .idb-error a { color: #fff; }
  /* price toggle (switch below the progress bar) */
  .idb-bar-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .idb-toggle-row { display: inline-flex; align-items: center; gap: 6px; background: none; border: none; padding: 0; margin-left: auto; cursor: pointer; color: #A0AEC0; font: 11px -apple-system, "Segoe UI", Roboto, sans-serif; }
  .idb-toggle-row:hover { color: #fff; }
  .idb-switch { width: 26px; height: 14px; border-radius: 999px; background: #4A5568; position: relative; flex-shrink: 0; transition: background .15s; }
  .idb-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: #fff; transition: left .15s; }
  .idb-toggle-row.on .idb-switch { background: ${ACCENT}; }
  .idb-toggle-row.on .idb-switch::after { left: 14px; }
  .idb-progress { height: 8px; border-radius: 999px; background: #2D3748; overflow: hidden; display: flex; flex: none; }
  .idb-progress > div { height: 100%; background: ${ACCENT}; border-radius: 999px; }
  .idb-progress > .idb-unreleased { margin-left: auto; border-radius: 0 999px 999px 0; background: repeating-linear-gradient(135deg, #4A5568 0 3px, #2D3748 3px 6px); }

  /* album grid */
  .content table img.fake-stamp { opacity: .25 !important; }
  .content table img[data-pos] { cursor: pointer; }
  .idb-cell { position: relative; }
  .idb-cell-selected { box-shadow: inset 0 0 0 3px ${ACCENT}; border-radius: 4px; }
  .idb-chip { position: absolute; left: 50%; bottom: 3px; transform: translateX(-50%); background: rgba(26,32,44,.92); color: #fff; font: 700 10px -apple-system, "Segoe UI", sans-serif; padding: 2px 6px; border-radius: 999px; white-space: nowrap; pointer-events: none; }
  .idb-chip.cheap { background: rgba(39,103,73,.95); }
  .idb-chip.none { background: rgba(113,128,150,.92); }
  .idb-chip.soon { background: rgba(74,85,104,.9); font-weight: 600; }

  /* cheapest pages ranking */
  .idb-ranking { gap: 10px; display: flex; flex-direction: column; }
  .idb-rank-list { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow-y: auto; }
  .idb-rank-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 6px; background: #2D3748; text-decoration: none !important; transition: background .12s; }
  .idb-rank-row:hover { background: #4A5568; }
  .idb-rank-row.current { box-shadow: inset 0 0 0 1px ${ACCENT}; }
  .idb-rank-num { font-weight: 700; font-size: 12px; color: #A0AEC0; min-width: 24px; }
  .idb-rank-row.top .idb-rank-num { color: ${ACCENT}; }
  .idb-rank-name { font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .idb-rank-cost { font-weight: 700; color: #fff; white-space: nowrap; }
  .idb-rank-row.top .idb-rank-cost { color: ${ACCENT}; }
  .idb-rank-section { font-size: 11px; font-weight: 600; color: #A0AEC0; text-transform: uppercase; letter-spacing: .04em; margin-top: 4px; }
  .idb-link-btn { background: none; border: none; padding: 0; color: #A0AEC0; font: 11px -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; text-decoration: underline; }
  .idb-link-btn:hover { color: #fff; }
</style>`);

// ---------- helpers ---------- //
function rarityBadge(r) {
  r = Number(r);
  if (!r) return "";
  let label = `r${r}`, tone = "gray";
  if (r >= 75 && r <= 84) { label += " · uncommon"; tone = "green"; }
  else if (r >= 85 && r <= 89) { label += " · rare"; tone = "green"; }
  else if (r >= 90 && r <= 94) { label += " · very rare"; tone = "green"; }
  else if ((r >= 95 && r <= 98) || r === 100) { label += " · ultra rare"; tone = "green"; }
  else if (r === 99) { label += " · super rare"; tone = "green"; }
  else if (r >= 101 && r <= 104) { label += " · special"; tone = "pink"; }
  else if (r >= 105 && r <= 110) { label += " · MEGA RARE"; tone = "red"; }
  else if (r >= 111 && r <= 179) { tone = "red"; }
  else if (r === 180) { label += " · retired"; tone = "gray"; }
  else if (r === 200) { label += " · artifact"; tone = "red"; }
  return `<span class="idb-badge ${tone}">${label}</span>`;
}

// NC stamps have no NP price and stay out of the cost
const priceOf = (s) => (s.data && !s.data.isNC ? s.data.price?.value ?? null : null);

function priceText(s, short) {
  if (!s.data) return "";
  if (s.data.isNC) return "NC";
  const v = priceOf(s);
  if (!v) return "No price";
  return (short ? compact(v) : fmt(v)) + " NP";
}

const slugify = (text) => text.toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()
  .replace(/\s+/g, "-").replace(/[^\w-]+/g, "").replace(/--+/g, "-");

const SEARCHES = [
  { title: "Shop Wizard", img: "https://images.neopets.com/themes/h5/basic/images/shopwizard-icon.png", url: "https://www.neopets.com/shops/wizard.phtml?string=%s" },
  { title: "Trading Post", img: "https://images.neopets.com/themes/h5/basic/images/tradingpost-icon.png", url: "https://www.neopets.com/island/tradingpost.phtml?type=browse&criteria=item_exact&search_string=%s" },
  { title: "Auctions", img: "https://images.neopets.com/themes/h5/basic/images/auction-icon.png", url: "https://www.neopets.com/genie.phtml?type=process_genie&criteria=exact&auctiongenie=%s" },
  { title: "Safety Deposit Box", img: "https://images.neopets.com/themes/h5/basic/images/v3/safetydeposit-icon.svg", url: "https://www.neopets.com/safetydeposit.phtml?obj_name=%s&category=0" },
];

function searchButtons(name) {
  const ssw = hasPremium
    ? `<button class="idb-icon-btn idb-ssw" data-item="${name}" title="Super Shop Wizard"><img src="https://images.neopets.com/premium/shopwizard/ssw-icon.svg"></button>`
    : "";
  const links = SEARCHES
    .map((s) => `<a class="idb-icon-btn" target="_blank" title="${s.title}" href="${s.url.replace("%s", encodeURIComponent(name))}"><img src="${s.img}"></a>`)
    .join("");
  const idb = `<a class="idb-icon-btn" target="_blank" title="itemdb" href="https://itemdb.com.br/item/${slugify(name)}"><img src="https://itemdb.com.br/favicon.svg"></a>`;
  return ssw + links + idb;
}

function sswopen(item) {
  if ($(".sswdrop").hasClass("panel_hidden")) $("#sswmenu .imgmenu").click();
  if ($("#ssw-tabs-1").hasClass("ui-tabs-hide")) $("#button-new-search").click();
  $("#ssw-criteria").val("exact");
  $("#searchstr").val(item);
}

// Same import as the List Importer: owned stamps by image id, the album picks the checklist
function submitImport() {
  const items = {};
  stamps.forEach((s) => { if (s.owned && s.data) items[s.data.image_id] = 1; });

  const form = document.createElement("form");
  form.action = "https://itemdb.com.br/api/v1/lists/import-session";
  form.method = "POST";
  form.target = "_blank";
  form.style.display = "none";

  const fields = {
    itemDataJson: JSON.stringify(items),
    indexType: "image_id",
    source: "album-helper",
    meta: JSON.stringify({ albumID: Number(albumID) }),
  };

  Object.entries(fields).forEach(([name, value]) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });

  document.body.appendChild(form);
  form.submit();
  form.remove();
}

// ---------- data ---------- //
let stamps = [];
let selected = null;

function loadAlbum() {
  // no stamp grid on the page, usually another script or extension changing the album
  if (!$album.length) return showNoStamps();

  GM_xmlhttpRequest({
    method: "GET",
    url: "https://itemdb.com.br/api/v1/tools/album-helper?album_id=" + albumID,
    headers: { "Content-Type": "application/json" },
    onerror: showError,
    onload: (res) => {
      if (res.status !== 200) return showError(res);
      buildStamps(JSON.parse(res.responseText));
      if (!stamps.length) return showNoStamps();
      saveProgress();
      render();
    },
  });
}

// friendly message by status (script-utils.js), where the progress bar would be
function showError(res) {
  console.error("[itemdb] Failed to fetch album data", res);
  showErrorBox(idb_getApiErrorMessage(res, { html: true }));
}

function showNoStamps() {
  console.error("[itemdb] No stamps found in the album table");
  showErrorBox("No stamps were found on this page. Another userscript or extension may be interfering with the album, try disabling them and reloading the page.");
}

function showErrorBox(message) {
  $(".idb-api-error-box").remove();
  const box = `
    <div class="idb idb-bar idb-api-error-box">
      <img src="${LOGO}" width="22" height="22">
      <div class="idb-col" style="flex:1; gap:2px">
        <span style="font-weight:700; color:#fff">Stamp Album Helper</span>
        <span class="idb-error">${message}</span>
      </div>
    </div>`;

  // below "You have N stamps" or the album; at the top of the page when neither is there
  const $anchor = $youHave.length ? $youHave : $album;
  if ($anchor.length) $anchor.after(box);
  else $(".content").first().prepend(box);
}

function buildStamps(data) {
  stamps = [];
  $album.find("img").each(function (i) {
    const position = i + 1;
    const $img = $(this);
    const owned = $img.attr("alt") !== "No Stamp";
    const entry = data[position];
    const s = { position, owned, data: entry ? entry.itemData : null, $img, $cell: $img.parent() };

    // missing stamps show the real image, faded (.fake-stamp is also what the List Importer skips)
    if (!owned && s.data) {
      $img.addClass("fake-stamp").attr({ src: s.data.image, alt: s.data.name, title: s.data.name });
    }

    $img.attr("data-pos", position);
    stamps.push(s);
  });
}

function stats() {
  const withData = stamps.filter((s) => s.data);
  const missing = withData.filter((s) => !s.owned);

  return {
    total: stamps.length,
    unreleased: stamps.length - withData.length,
    owned: stamps.filter((s) => s.owned).length,
    missing,
    unpriced: missing.filter((s) => !s.data.isNC && !priceOf(s)).length,
    cost: missing.reduce((sum, s) => sum + (priceOf(s) || 0), 0),
  };
}

// ---------- page ranking ---------- //
const esc = (str) => String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function getAlbumName() {
  const selectedOpt = $("select[name='page_id'] option:selected").text().trim();
  if (selectedOpt) return selectedOpt;

  const $firstRow = $album.find("tr").first();
  if ($firstRow.length && !$firstRow.find("img").length) {
    const text = $firstRow.find("td, th").first().text().replace(/^[\s\-–:]+|[\s\-–:]+$/g, "").trim();
    if (text) return text;
  }

  return `Page ${albumID}`;
}

function saveProgress() {
  if (!isOwnAlbum) return;
  const st = stats();
  const progress = GM_getValue("albumProgress", {}) || {};
  progress[albumID] = {
    id: albumID,
    name: getAlbumName(),
    owned: st.owned,
    total: st.total,
    unreleased: st.unreleased,
    missing: st.missing.length,
    unpriced: st.unpriced,
    cost: st.cost,
    updatedAt: Date.now(),
  };
  GM_setValue("albumProgress", progress);
}

function rankedAlbums() {
  const entries = Object.values(GM_getValue("albumProgress", {}) || {})
    .filter((p) => p && p.id && typeof p.cost === "number");

  const incomplete = entries
    .filter((p) => p.missing > 0)
    .sort((a, b) =>
      Number(a.cost === 0 && a.unpriced > 0) - Number(b.cost === 0 && b.unpriced > 0) ||
      a.cost - b.cost ||
      (a.unpriced || 0) - (b.unpriced || 0) ||
      (b.owned / (b.total || 1)) - (a.owned / (a.total || 1)) ||
      String(a.name).localeCompare(String(b.name))
    );

  const completed = entries
    .filter((p) => p.missing === 0)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  return { incomplete, completed };
}

let showRanking = GM_getValue("showRanking", false);

function rankingToggle() {
  const { incomplete, completed } = rankedAlbums();
  const count = incomplete.length + completed.length;
  const next = incomplete[0];
  const label = count ? `Ranking (${count})` : "Ranking";
  const title = next
    ? `Cheapest next: ${next.name} (${compact(next.cost)} NP)`
    : "View cheapest pages to complete";
  return `<button class="idb-toggle-row idb-ranking-toggle ${showRanking ? "on" : ""}" title="${esc(title)}" aria-pressed="${showRanking}" style="margin-left:0">
      <span class="idb-switch"></span>${label}
    </button>`;
}

function toggleRanking() {
  showRanking = !showRanking;
  GM_setValue("showRanking", showRanking);
  render();
}

function clearRanking() {
  GM_setValue("albumProgress", {});
  saveProgress();
  render();
}

function rankingCostLabel(p) {
  if (p.cost > 0) {
    const plus = p.unpriced ? "+" : "";
    const tip = `${fmt(p.cost)} NP${p.unpriced ? ` (+ ${p.unpriced} unpriced)` : ""}`;
    return `<span class="idb-rank-cost" title="${tip}">${compact(p.cost)} NP${plus}</span>`;
  }
  if (p.unpriced > 0) {
    return `<span class="idb-muted" title="${p.unpriced} missing stamp${p.unpriced > 1 ? "s" : ""} without price">? (${p.unpriced} unpriced)</span>`;
  }
  return `<span class="idb-rank-cost">0 NP</span>`;
}

function rankingPanel() {
  const { incomplete, completed } = rankedAlbums();
  const totalTracked = incomplete.length + completed.length;

  const badge = incomplete.length
    ? `<span class="idb-badge gray">${incomplete.length} remaining</span>`
    : totalTracked
      ? `<span class="idb-badge green">All tracked complete!</span>`
      : "";

  const rowHtml = (p, idx) => {
    const isCurrent = String(p.id) === String(albumID);
    const rank = idx != null ? `<span class="idb-rank-num">#${idx + 1}</span>` : "";
    const right = p.missing > 0
      ? `<span class="idb-muted">${p.owned}/${p.total}</span>${rankingCostLabel(p)}`
      : `<span class="idb-badge green">✓ Complete</span>`;
    return `<a class="idb-rank-row ${idx === 0 ? "top" : ""} ${isCurrent ? "current" : ""}" href="/stamps.phtml?type=album&page_id=${encodeURIComponent(p.id)}">
      <div class="idb-row" style="gap:6px; min-width:0; flex:1">
        ${rank}
        <span class="idb-rank-name" title="${esc(p.name)}">${esc(p.name)}</span>
        ${isCurrent ? '<span class="idb-badge gray">Current</span>' : ""}
      </div>
      <div class="idb-row" style="gap:8px; flex-shrink:0">${right}</div>
    </a>`;
  };

  const body = !totalTracked
    ? `<div class="idb-muted">Visit your own stamp album pages to build your ranking.</div>`
    : `<div class="idb-rank-list">
        ${incomplete.map((p, i) => rowHtml(p, i)).join("")}
        ${completed.length ? `<div class="idb-rank-section">Completed (${completed.length})</div>${completed.map((p) => rowHtml(p, null)).join("")}` : ""}
      </div>`;

  return `<div class="idb idb-card idb-ranking">
    <div class="idb-row" style="justify-content:space-between">
      <div class="idb-row" style="gap:8px">
        <span class="idb-title" style="font-size:14px">Cheapest pages to complete</span>
        ${badge}
      </div>
      ${totalTracked ? '<button class="idb-link-btn idb-ranking-clear" title="Clear saved page progress">Clear</button>' : ""}
    </div>
    ${body}
    <div class="idb-row" style="justify-content:space-between">
      <span class="idb-hint">Updates automatically as you visit each album page.</span>
      <a class="idb-hint" href="https://itemdb.com.br/lists/official/cat/stamps" target="_blank">All pages on itemdb →</a>
    </div>
  </div>`;
}

// ---------- price toggle ---------- //
// on by default, saved per browser; hides the chips on the stamps (price and "Not out yet")
let showPrices = GM_getValue("showPrices", true);

function priceToggle() {
  const title = showPrices ? "Hide prices on the stamps" : "Show prices on the stamps";
  return `<button class="idb-toggle-row idb-price-toggle ${showPrices ? "on" : ""}" title="${title}" aria-pressed="${showPrices}">
      <span class="idb-switch"></span>Prices on stamps
    </button>`;
}

function togglePrices() {
  showPrices = !showPrices;
  GM_setValue("showPrices", showPrices);
  render();
}

// ---------- grid ---------- //
// price chip on each missing stamp (green = cheaper half), "Not out yet" on the empty slots
function gridOverlays() {
  const prices = stats().missing.map(priceOf).filter(Boolean).sort((a, b) => a - b);
  const cheapLimit = prices[Math.floor(prices.length / 2)] ?? 0;

  stamps.forEach((s) => {
    s.$cell.addClass("idb-cell").find(".idb-chip").remove();

    if (s.owned || !showPrices) return;
    if (s.data) {
      const p = priceOf(s);
      s.$cell.append(`<span class="idb-chip ${!p ? "none" : p <= cheapLimit ? "cheap" : ""}">${priceText(s, true)}</span>`);
    } else s.$cell.append('<span class="idb-chip soon">Not out yet</span>');
  });
}

// ---------- stamp panel ---------- //
function infoPanel(s) {
  const nav = (dir, label) =>
    `<button class="idb-arrow" data-dir="${dir}" title="${label} (arrow keys)">${dir < 0 ? "‹" : "›"}</button>`;

  const body = !s.data
    ? `<div class="idb-col" style="flex:1; justify-content:center">
        <span class="idb-title">Empty slot</span>
        <span class="idb-muted">Position ${s.position} · this stamp hasn't been released yet.</span>
      </div>`
    : `<div class="idb-col" style="flex:1">
        <a class="idb-title" href="https://itemdb.com.br/item/${s.data.slug}" target="_blank" style="text-decoration:none">${s.data.name}</a>
        <div class="idb-row" style="gap:6px; flex-wrap:wrap">
          ${rarityBadge(s.data.rarity)}
          <span class="idb-badge gray">#${s.position} of ${stamps.length}</span>
          ${s.owned ? '<span class="idb-badge green">✓ Collected</span>' : '<span class="idb-badge red">Missing</span>'}
        </div>
        <div class="idb-row" style="gap:8px">
          <a href="https://itemdb.com.br/item/${s.data.slug}" target="_blank" style="text-decoration:none; font-size:18px; font-weight:700; color:${priceOf(s) ? "#fff" : "#A0AEC0"}">${priceText(s)}</a>
          ${s.data.price?.inflated ? '<span class="idb-badge orange" title="Price may be inflated">⚠ inflated</span>' : ""}
        </div>
        <div class="idb-row" style="gap:6px; flex-wrap:wrap">${searchButtons(s.data.name)}</div>
      </div>`;

  return `<div class="idb idb-card idb-info"><div class="idb-row" style="align-items:stretch">
      ${nav(-1, "Previous")}
      <div class="idb-tile"><img src="${s.data ? s.data.image : s.$img.attr("src")}" width="80" height="80" style="${s.owned || !s.data ? "" : "opacity:.45"}"></div>
      ${body}
      ${nav(1, "Next")}
    </div></div>`;
}

function select(position) {
  const s = stamps.find((x) => x.position === position);
  if (!s) return;

  selected = position;
  $album.find("td").removeClass("idb-cell-selected");
  s.$cell.addClass("idb-cell-selected");
  $("#idb-info-slot").html(infoPanel(s));
}

function step(dir) {
  if (selected == null) return;
  const n = stamps.length;
  select(((selected - 1 + dir + n) % n) + 1);
}

// ---------- progress bar ---------- //
function progressBar() {
  const st = stats();
  const pct = (n) => (n / st.total) * 100;
  const status = st.missing.length
    ? `${compact(st.cost)} NP to complete`
    : st.unreleased
      ? `<b style="color:${ACCENT}">All released stamps!</b>`
      : `<b style="color:${ACCENT}">Complete!</b>`;
  const importButton = `<button class="idb-btn primary idb-import" title="Import to my itemdb checklist"><img src="${LOGO}" width="16"> Import</button>`;

  return `<div class="idb idb-bar">
    <img src="${LOGO}" width="22" height="22">
    <div class="idb-col" style="flex:1; gap:6px">
      <div class="idb-row" style="justify-content:space-between">
        <span style="font-weight:700; color:#fff">${st.owned} / ${st.total} collected</span>
        <span class="idb-muted">${status}</span>
      </div>
      <div class="idb-progress" title="${st.unreleased ? `${st.unreleased} not released yet` : ""}">
        <div style="width:${pct(st.owned)}%"></div>
        ${st.unreleased ? `<div class="idb-unreleased" style="width:${pct(st.unreleased)}%"></div>` : ""}
      </div>
      <div class="idb-bar-footer" style="flex-wrap:wrap">
        ${st.unreleased ? `<span class="idb-hint">${st.unreleased} stamp${st.unreleased > 1 ? "s" : ""} not released yet</span>` : ""}
        <div class="idb-row" style="margin-left:auto; gap:10px">
          ${rankingToggle()}
          ${priceToggle()}
        </div>
      </div>
    </div>
    ${importButton}
    <a class="idb-btn ghost" href="${albumLink}" target="_blank" title="View on itemdb">→</a>
  </div>`;
}

// ---------- render ---------- //
// everything goes below Neopets' "You have N stamps on this page!" (below the album when it's missing):
// stamp panel, progress bar, SSW tip
function render() {
  $(".idb").remove();
  $("#idb-info-slot").remove();

  const $anchor = $youHave.length ? $youHave : $album;
  $anchor.after('<div id="idb-info-slot"></div>');
  $("#idb-info-slot").after(progressBar());
  if (showRanking) $(".idb-bar").after(rankingPanel());
  if (hasPremium)
    $(".idb-bar").after('<div class="idb idb-hint" style="text-align:center; margin-top:6px">Double-click a stamp to search it on the Super Shop Wizard</div>');

  gridOverlays();
  if (selected) select(selected);
}

// ---------- events ---------- //
$("body")
  .on("click", ".content table img[data-pos]", function () {
    select(Number($(this).attr("data-pos")));
  })
  .on("dblclick", ".content table img[data-pos]", function () {
    const s = stamps.find((x) => x.position === Number($(this).attr("data-pos")));
    if (hasPremium && s?.data) sswopen(s.data.name);
  })
  .on("click", ".idb-arrow", function () { step(Number($(this).attr("data-dir"))); })
  .on("click", ".idb-ssw", function () { sswopen($(this).attr("data-item")); })
  .on("click", ".idb-import", submitImport)
  .on("click", ".idb-price-toggle", togglePrices)
  .on("click", ".idb-ranking-toggle", toggleRanking)
  .on("click", ".idb-ranking-clear", clearRanking);

$(document).on("keydown", (e) => {
  if (selected == null || $(e.target).is("input, textarea, select")) return;
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});

loadAlbum();
