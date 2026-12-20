import React from 'react';

export const LATEST_VERSIONS_CODE = {
  itemdb_script: 211,
  itemdb_restock: 204,
  itemdb_sdbPricer: 212,
  itemdb_albumHelper: 221,
  itemdb_listImporter: 230,
  itemdb_sortGallery: 110,
};

export const DETECTABLE_SCRIPTS = [
  'Item Data Extractor',
  'Restock Tracker',
  'SDB Pricer',
  'Album Helper',
  'Price Checker & List Importer',
  'Gallery Sorter',
] as const;

export const showScriptCTA = (): false | 'notFound' | 'outdated' => {
  if (typeof window === 'undefined') return false;

  const hasScript = !!(
    window.itemdb_restock ||
    window.itemdb_script ||
    window.itemdb_sdbPricer ||
    window.itemdb_albumHelper ||
    window.itemdb_listImporter ||
    window.itemdb_sortGallery
  );

  if (!hasScript) return false;

  if (hasScript && !window.itemdb_script) {
    return 'notFound';
  }

  if (
    window.itemdb_script &&
    window.itemdb_script.versionCode < LATEST_VERSIONS_CODE.itemdb_script
  ) {
    return 'outdated';
  }

  return false;
};

export const getScriptStatus = () => {
  try {
    return _getScriptStatus();
  } catch (error) {
    console.error('Error getting script status:', error);
    return null;
  }
};

const _getScriptStatus = () => {
  if (typeof window === 'undefined') return null;
  const hasScript = !!(
    window.itemdb_restock ||
    window.itemdb_script ||
    window.itemdb_sdbPricer ||
    window.itemdb_albumHelper ||
    window.itemdb_listImporter ||
    window.itemdb_sortGallery
  );

  if (!hasScript) return null;

  const scriptStatus = {
    itemdb_script: {
      name: 'Item Data Extractor',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_script?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/itemDataExtractor.user.js',
    },
    itemdb_restock: {
      name: 'Restock Tracker',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_restock?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/restockTracker.user.js',
    },
    itemdb_sdbPricer: {
      name: 'SDB Pricer',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_sdbPricer?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/sdbPricer.user.js',
    },
    itemdb_albumHelper: {
      name: 'Album Helper',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_albumHelper?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/albumHelper.user.js',
    },
    itemdb_listImporter: {
      name: 'Price Checker & List Importer',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_listImporter?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/listImporter.user.js',
    },
    itemdb_sortGallery: {
      name: 'Gallery Sorter',
      status: 'notFound',
      versionCode: 0,
      version: window.itemdb_sortGallery?.version || '',
      link: 'https://github.com/lucca180/itemdb/raw/main/userscripts/sortGallery.user.js',
    },
  };

  const keys = Object.keys(scriptStatus) as (keyof typeof scriptStatus)[];

  for (const key of keys) {
    const script = (window as any)[key];
    if (!script) continue;

    scriptStatus[key].status = script.versionCode >= LATEST_VERSIONS_CODE[key] ? 'ok' : 'outdated';

    // custom override
    if (key === 'itemdb_script') {
      // version 1.10 and above would have versionCode >= 1100 but that is lower than 2.0.0
      const isUpdated =
        script.versionCode >= LATEST_VERSIONS_CODE[key] && script.versionCode < 1100;

      scriptStatus[key].status = isUpdated ? 'ok' : 'outdated';
    }
  }

  return scriptStatus;
};

// window key set by each userscript → short name used in Umami session data
const UMAMI_SCRIPT_NAMES = {
  itemdb_script: 'extractor',
  itemdb_restock: 'restock',
  itemdb_sdbPricer: 'sdbPricer',
  itemdb_albumHelper: 'albumHelper',
  itemdb_albumHelperLegacy: 'albumHelperLegacy',
  itemdb_listImporter: 'listImporter',
  itemdb_sortGallery: 'sortGallery',
} as const;

type WindowScriptInfo = { version?: string; versionCode?: number; scriptVersion?: number };

/**
 * Userscript versions as Umami session data: `scripts` lists the installed ones
 * (`"extractor,restock"` or `"none"`) and each installed one gets a `script_<name>` version.
 */
export const getUmamiScriptData = () => {
  const data: Record<string, string> = {};
  const installed: string[] = [];

  for (const [key, name] of Object.entries(UMAMI_SCRIPT_NAMES)) {
    const info = (window as unknown as Record<string, WindowScriptInfo | undefined>)[key];
    if (!info) continue;

    installed.push(name);
    // old Restock Tracker versions only expose `scriptVersion`
    data[`script_${name}`] = info.version || String(info.versionCode ?? info.scriptVersion ?? '');
  }

  data.scripts = installed.length ? installed.join(',') : 'none';
  return data;
};

// scripts without `@run-at document-start` only register after DOMContentLoaded
const SCRIPT_DETECTION_DELAY_MS = 1000;
let userscriptsReady: Promise<void> | undefined;

/** Resolves once userscripts had time to register their `window.itemdb_*` info. */
export const waitForUserscripts = () => {
  userscriptsReady ??= new Promise((resolve) => {
    const done = () => setTimeout(resolve, SCRIPT_DETECTION_DELAY_MS);
    if (document.readyState === 'complete') done();
    else window.addEventListener('load', done, { once: true });
  });

  return userscriptsReady;
};

const emptySubscribe = () => () => {};

let scriptStatusSnapshot: ReturnType<typeof getScriptStatus> = null;

// useSyncExternalStore needs the same object while nothing changed, and getScriptStatus
// builds a new one per call
const getScriptStatusSnapshot = () => {
  const status = getScriptStatus();
  if (JSON.stringify(status) !== JSON.stringify(scriptStatusSnapshot)) {
    scriptStatusSnapshot = status;
  }
  return scriptStatusSnapshot;
};

/** Installed userscripts; `isLoading` is true on the server and during hydration. */
export const useScriptStatus = () => {
  const scriptStatus = React.useSyncExternalStore(
    emptySubscribe,
    getScriptStatusSnapshot,
    () => null
  );
  const isLoading = React.useSyncExternalStore(
    emptySubscribe,
    () => false,
    () => true
  );

  return { isLoading, scriptStatus };
};
