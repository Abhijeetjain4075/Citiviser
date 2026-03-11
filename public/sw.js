// public/sw.js
self.addEventListener("install", (event) => {
  console.log("Citiviser Service Worker installed.");
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  console.log("Citiviser Service Worker activated.");
});

// This is the "Fetch" event that makes Chrome show the Install button!
self.addEventListener("fetch", (event) => {
  // We leave this empty for now so it doesn't break your live site, 
  // but its presence "tricks" Chrome into allowing the installation.
  event.respondWith(fetch(event.request));
});
