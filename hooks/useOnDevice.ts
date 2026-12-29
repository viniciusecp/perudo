"use client";

// What the screens outside the local game know about the phone. The pages are
// prerendered without any of it, so each starts from a default.

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { savedThemeId, saveThemeId } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES, type Theme, type ThemeId } from "@/lib/themes";

const neverChanges = () => () => {};

/** False while the page is prerendered and hydrating, when nothing saved can be read. */
export function useOnDevice(): boolean {
  return useSyncExternalStore(neverChanges, () => true, () => false);
}

const themeListeners = new Set<() => void>();

function listenToTheme(listener: () => void) {
  themeListeners.add(listener);
  window.addEventListener("pageshow", listener); // another page may have changed it
  return () => {
    themeListeners.delete(listener);
    window.removeEventListener("pageshow", listener);
  };
}

/** The saved style, and how to change it without touching a saved game. */
export function useSavedTheme(): [Theme, (id: ThemeId) => void] {
  const id = useSyncExternalStore(listenToTheme, savedThemeId, () => DEFAULT_THEME);
  const choose = useCallback((next: ThemeId) => {
    saveThemeId(next);
    themeListeners.forEach((listener) => listener());
  }, []);
  return [THEMES[id], choose];
}

function listenToNetwork(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(listenToNetwork, () => navigator.onLine, () => true);
}

/**
 * Goes up each time the page is left: Next.js keeps a page it left, hidden, and
 * one that is keyed by this starts over when shown again.
 */
export function useVisit(): number {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((count) => count + 1), []);
  return visit;
}
