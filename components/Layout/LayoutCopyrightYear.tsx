'use client';

import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

/** Current year on the client; a fixed year on the server, which can't read the clock in a prerender. */
export function LayoutCopyrightYear() {
  return useSyncExternalStore(
    noopSubscribe,
    () => new Date().getFullYear(),
    () => 2026
  );
}
