"use client";

import { useSyncExternalStore } from "react";

const FINE = "(pointer: fine)";
const watchPointer = (changed: () => void) => {
  const query = window.matchMedia(FINE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Whether the pointer can drag. A finger cannot: it has to scroll the page. */
export const useCanDrag = () =>
  useSyncExternalStore(
    watchPointer,
    () => window.matchMedia(FINE).matches,
    () => false,
  );
