import { clientsClaim } from "workbox-core";
import type { WorkboxPlugin } from "workbox-core";
import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string | null }[];
};

// GitHub Pages cannot configure custom response headers. Add isolation to
// precached responses in the SAME worker that provides offline support.
// This avoids two service workers competing for the application's scope.
const isolationHeaders: WorkboxPlugin = {
  async handlerWillRespond({ response }) {
    if (!response || response.status === 0) return response;
    const headers = new Headers(response.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
addPlugins([isolationHeaders]);
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(
  new NavigationRoute(
    createHandlerBoundToURL(
      new URL("index.html", self.registration.scope).pathname,
    ),
  ),
);
cleanupOutdatedCaches();
clientsClaim();

// Updates remain user initiated; the UI exposes this only outside capture.
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});
