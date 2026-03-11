/* eslint-disable no-restricted-globals */

// Citiviser PWA: Service Worker
const CACHE_NAME = 'citiviser-cache-v1';

// 1. Install Event: Occurs when the browser first discovers the SW
self.addEventListener("install", (event) => {
  console.log("Citiviser SW: Installed");
  self.skipWaiting();
});

// 2. Activate Event: Occurs once the SW takes control of the page
self.addEventListener("activate", (event) => {
  console.log("Citiviser SW: Activated");
  event.waitUntil(self.clients.claim()); // Takes control of all open tabs immediately
});

// 3. Fetch Event: Required for the "Install" prompt to appear
self.addEventListener("fetch", (event) => {
  // Logic: Network-first approach. 
  // We try to get the latest data from the internet.
  event.respondWith(
    fetch(event.request).catch(() => {
      // If the internet is down, this is where we would serve a "You're Offline" page
      return caches.match(event.request);
    })
  );
});

