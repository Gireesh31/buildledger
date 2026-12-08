"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

/**
 * Makes sure a page shown instantly (prepared in advance, or seen a moment ago) has the latest entries: each time
 * it's shown, and when you come back to the browser, it asks the server for the current version and reloads the
 * page's data only if something changed, for example on your phone or by someone else on the project.
 */
export function KeepFresh({ url, version }: { url: string; version: string }) {
  const router = useRouter();
  useEffect(() => {
    let current = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(url, { cache: "no-store" });
        // Signed out or no longer allowed (4xx) counts as changed too; a server or network hiccup doesn't.
        if (response.status >= 500) return;
        const latest = response.ok ? ((await response.json()) as { version: string }).version : null;
        if (current && latest !== version) startTransition(() => router.refresh());
      } catch {
        // Offline: keep showing what we have.
      }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", check);
    };
  }, [router, url, version]);
  return null;
}
