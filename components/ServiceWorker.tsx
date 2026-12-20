"use client";

import { useEffect } from "react";

/**
 * Registers the service worker in production builds, then hands it every file
 * this page already loaded so the app opens offline from the second visit on.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(location.origin));
        registration.active?.postMessage({ type: "cache-urls", urls: ["/", ...urls] });
      })
      .catch(() => {
        // The game works the same without offline support.
      });
  }, []);
  return null;
}
