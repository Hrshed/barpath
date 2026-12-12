import { useEffect, useState } from "react";
import { appUrl } from "../urls";

/** One idle-only reload enables WASM threads on static hosts without headers. */
export function useIsolation(allowed: boolean) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || crossOriginIsolated) return;
    let disposed = false;
    const changed = () => {
      if (!disposed) setVersion((v) => v + 1);
    };
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    void navigator.serviceWorker.ready.then(changed).catch(() => {});
    return () => {
      disposed = true;
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
    };
  }, []);
  useEffect(() => {
    if (
      !allowed ||
      !version ||
      crossOriginIsolated ||
      !navigator.serviceWorker.controller
    )
      return;
    let cancelled = false;
    const key = appUrl("isolation-reloaded-v1");
    void (async () => {
      try {
        if (sessionStorage.getItem(key)) return;
        const response = await fetch(location.href, { cache: "no-store" });
        if (
          cancelled ||
          response.headers.get("Cross-Origin-Opener-Policy") !==
            "same-origin" ||
          response.headers.get("Cross-Origin-Embedder-Policy") !==
            "require-corp"
        )
          return;
        sessionStorage.setItem(key, "1");
        location.reload();
      } catch {
        // Browsers that cannot isolate continue with the single-threaded VIO.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, version]);
}
