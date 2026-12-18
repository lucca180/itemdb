# Analytics (Umami)

itemdb uses a self-hosted [Umami](https://umami.is/docs) for pageviews, custom events and anonymous session data. Analytics must stay anonymous: we measure how features are used, never who uses them.

- Official docs: [Track events](https://umami.is/docs/track-events), [Tracker functions](https://umami.is/docs/tracker-functions), [Tracker configuration](https://umami.is/docs/tracker-configuration).

---

## Setup

| Piece | Where | What it does |
|---|---|---|
| Tracker script | [`app/AppScripts.tsx`](../app/AppScripts.tsx) | Loads the tracker with `strategy="lazyOnload"` and `data-domains="itemdb.com.br"`. |
| `beforeSend` | [`utils/umamiBeforeSend.ts`](../utils/umamiBeforeSend.ts) | Drops `token` and `email` from `url` and `referrer` (login links), and removes the locale prefix, so a page counts once for all languages. |
| Helpers | [`utils/umami.ts`](../utils/umami.ts) | `trackEventWhenReady`, `trackFiltersApply`. |
| Link tracking | [`components/Utils/MainLink.tsx`](../components/Utils/MainLink.tsx) | `trackEvent` / `trackEventLabel` / `trackEventData` props. |
| Session data | [`components/Utils/UmamiSessionData.tsx`](../components/Utils/UmamiSessionData.tsx) | Sends anonymous session properties (see [Session data](#session-data)). |
| Types | [`types/types.d.ts`](../types/types.d.ts) | `window.umami` (`track`, `identify`). |

Two consequences of the script setup:

- **`lazyOnload`:** `window.umami` may not exist yet when a component mounts. Calls made during load need `trackEventWhenReady`, which retries for a few seconds. Calls made in click handlers can use `window.umami?.track(...)`.
- **`data-domains`:** the tracker only sends data from `itemdb.com.br`. On localhost, calls run but nothing reaches Umami (see [Testing locally](#testing-locally)).

---

## Privacy rules

- **Never send personal data:** emails, usernames, user ids, Neopets usernames, tokens, or free text typed by the user. Send names of things (an option, a filter, a source), not the user's input.
- **`umami.identify` only gets a data object without `id`.** An `id` (or `data-distinct-id`) turns on Umami's Distinct ID and ties sessions to a person. Never add it.
- **Umami records the full URL, query string included.** Never put secrets in page URLs. If a page must carry one (e.g. login links), strip it in `beforeSend`.

---

## Tracking events

### Pick the method

| Case | Use |
|---|---|
| Click on a link (internal or external) | `MainLink` with `trackEvent`, `trackEventLabel`, `trackEventData` |
| Click on a button or other non-link element | `data-umami-event="name"` + `data-umami-event-<prop>="value"` |
| Result of code: success, error, step reached, async outcome | `window.umami?.track('name', { ... })` |
| Event fired on load or mount (views, restored state) | `trackEventWhenReady('name', { ... })` |

```tsx
// ImportPageClient.tsx
<MainLink href={…} trackEvent="import-page-link" trackEventLabel="advanced-import">…</MainLink>

// GoalCounterButton.tsx
<Button data-umami-event="goal-counter-open" data-umami-event-label={sample} data-umami-event-kind={kind}>…</Button>

// ImportItemsV2.tsx, after the import succeeds
window.umami?.track('import-v2-success', { source: importSource, action, processed: … });

// ApiKeysClient.tsx, on mount
trackEventWhenReady('api-keys-view', { keys: initialKeysCount, canCreate: canCreateKeys });
```

### Never

- **Never put `data-umami-event` on an `<a>`**, including components that render an anchor. In production the tracker intercepts the click, waits for the event and then sets `location.href`, so a soft navigation becomes a full page reload. Localhost does not reproduce it. `MainLink` drops `data-umami-event` on purpose, so on a `MainLink` it records nothing: use `trackEvent`.
- **Don't add `utm_content` to internal links.** Use `trackEvent`. Older links still carry it; don't migrate them without asking, because older baselines rely on those values.

### Naming

- `kebab-case`, starting with the feature: `<feature>-<thing>[-<action>]`.
  - e.g. `import-v2-loaded`, `import-v2-success`, `goal-counter-open`, `search-filters-apply`, `dynamic-list-create`, `api-keys-view`.
- Max 50 characters (Umami limit).
- When extending a feature, reuse its prefix and look up existing names first (`git grep "<prefix>-" app components`).
- Don't rename or remove an existing event without asking: comparisons with older periods depend on the name.

### Properties

- Common keys: `label` (which instance of the element), `source` (where the action started), `from`, `type`, `variant`. Reuse them before inventing new keys.
- Values sent through `data-umami-event-*` are stored as strings. Use the JavaScript method when you need numbers or booleans.
- Umami limits: strings up to 500 characters, numbers with up to 4 decimal places, at most 50 properties per event.
- To count usage per option, send each option as its own key: `{ source, category: true, price: true }` (see `trackFiltersApply`). One key with a joined list can't be counted per option.

### When to track (and when not)

Every event should answer a question we expect to ask: "do people use X?", "which entry point brings people to Y?", "how many who start Z finish it?". If you can't name the question, don't add the event.

**Track:**

- **Entry points and CTAs**, when the same destination can be reached from several places and we want to know which one works (`import-page-link` with a `label` per CTA). This replaces `utm_content`.
- **Actions the URL doesn't show:** opening a modal or panel, toggles, copy buttons, tabs, accordions, in-page steps.
- **Outcomes**, not only clicks. A click on "Create" or "Submit" doesn't tell whether it worked. Fire a success event (and an error event, with the error code) where the result is known, e.g. `import-v2-success` / `import-v2-error`, `login-success`.
- **The first step of a funnel** when nothing else marks it: a view of a gate, a tool or a promo (`nc-report-login-gate-view`, `api-keys-view`).
- **New features and redesigns**, so there is a baseline: the main CTA, the outcome and the main secondary actions.

**Don't track:**

- **What pageviews and the URL already record:** navigation to a page with its own URL, and state kept in the query string (search filters, pagination). Measure those from pageviews.
- **High-frequency interactions:** hovers, scrolls, keystrokes, drags. If an input matters, fire once after the user stops (e.g. after ~1.5 s idle), never per keystroke.
- **The same thing twice:** if an event already covers the action, add a property (`source`, `label`) instead of a new event.
- **Purely decorative or obvious clicks** whose answer wouldn't change any decision.

**When you build a feature, instrument it yourself** following this section; don't wait for approval. In the final report, list every event you added or changed: name, properties, and the question it answers. The user asks for changes if needed.

When a change touches a tracked flow, keep the existing events working, and note the deploy date: events only count after the deploy, and comparisons with older periods start there.

---

## Session data

`UmamiSessionData` (rendered by the header auth button) calls:

```ts
umami.identify({ loggedIn, scripts, script_<name> });
```

| Property | Value |
|---|---|
| `loggedIn` | `"true"` / `"false"` |
| `scripts` | comma list of installed userscripts (`extractor,listImporter,…`) or `"none"` |
| `script_<name>` | installed version of each userscript, only for installed ones |

- Values are stored as strings and attach to Umami's session, which lasts the month: the last value sent wins.
- `identify` merges keys: properties sent once stay in the session even after the code stops sending them.
- New session properties must be anonymous and low-cardinality (a state or a version, never an id).

---

## Testing locally

- Because of `data-domains`, events from localhost never reach the dashboard. To check what a page sends, wrap the tracker in the browser console and use the page:

  ```js
  const track = window.umami.track;
  window.umami.track = (...args) => (console.log('umami', ...args), track(...args));
  ```

  This catches calls made from code (`MainLink`, `window.umami.track`, `trackEventWhenReady`). Clicks on `data-umami-event` elements go through the tracker's internal function, not `window.umami.track`, so the wrapper doesn't see them: check their attributes in the DOM instead.

- The anchor hard-reload problem only shows in production. Don't use a localhost test as proof that a tracked link keeps soft navigation.

---

## Analysing data

Agents can query Umami through the Umami MCP (read-only).

- Start with `list_websites` to get the website id, and check the time zone of the dates you pass.
- Custom event properties: `get_event_properties` with the event name (no property name returns every key).
- `get_event_series` with an event filter sometimes returns empty. Use `get_events` and count by day instead.
- The MCP can't aggregate by session property. Use a saved segment (`list_segments`, then `filters.segment`), or sample sessions with `get_session`.
- Judge reach by **visitors**, not pageviews or event counts: a few heavy users can dominate the totals.
- URL state can be measured with a regex on the query string, e.g. `query: "re.(^|&)zone(=|\\[|%5B)"` on `path: "/search"`. Exclude internal links that produce the same parameters.
- Bot traffic inflates visits. Exclude it before computing shares (`city: "neq.<city>"` works as a filter).
- Umami has no Web Vitals for the site: `AppScripts` doesn't enable `data-performance`. Use Sentry for performance data.
