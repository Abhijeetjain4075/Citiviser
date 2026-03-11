/* eslint-disable no-restricted-globals */
const CACHE_NAME = 'citiviser-cache-v2';

self.addEventListener('install', (event) => {
  console.log('Service Worker: Installed');
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  console.log('Service Worker: Activated');
  event.waitUntil(self.clients.claim());
});

// Chrome strictly requires a fetch event to build a WebAPK
self.addEventListener('fetch', (event) => {
  // Pass through all requests to the network
  event.respondWith(
    fetch(event.request).catch(() => {
      // If offline, return a simple offline response so the app doesn't crash
      return new Response(
        '<html><body style="background:#0A4D92;color:white;font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;text-align:center;"><div><h1>Citiviser is Offline</h1><p>Please check your internet connection.</p></div></body></html>',
        { headers: { 'Content-Type': 'text/html' } }
      );
    })
  );
});

