/* Service Worker der Web-Fassung. Er hält nur die App-Dateien bereit; an die Daten der App (IndexedDB) geht er nie.
   Eine neue Fassung wird im Hintergrund geladen, aber erst benutzt, wenn in der App „Neu laden“ getippt wurde,
   auch nicht nach einem Neustart. Er merkt sich dafür, welcher Cache gerade gilt. */
const FASSUNG = '53c3d12d0532';
const DATEIEN = ["manifest.webmanifest","icons/apple-touch-icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png"];
const VOR = `athletik|${self.registration.scope}|`;   /* andere Apps unter derselben Adresse bleiben unberührt */
const EIGEN = VOR + FASSUNG, MERKER = VOR + 'gilt';

async function gilt() {
  const r = await (await caches.open(MERKER)).match('gilt');
  const name = r && await r.text();
  return name && await caches.has(name) ? name : null;
}
const merke = async name => (await caches.open(MERKER)).put('gilt', new Response(name));
/* alte Programmstände dieser App wegräumen; das sind nur Kopien der App-Dateien.
   Nur beim Aktivieren und nicht, solange eine weitere Fassung lädt: deren Cache ist noch im Aufbau. */
async function raeumeAuf() {
  if (self.registration.installing) return;
  const bleibt = [EIGEN, MERKER, await gilt()];
  for (const n of await caches.keys()) if (n.startsWith(VOR) && !bleibt.includes(n)) await caches.delete(n);
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(EIGEN);
  await cache.addAll(['./', ...DATEIEN].map(d => new Request(d, { cache: 'reload' })));
  /* liefert ein Zwischenspeicher noch die alte Seite, wird es später noch einmal versucht */
  if (!(await (await cache.match('./')).text()).includes(FASSUNG)) {
    await caches.delete(EIGEN);
    throw new Error('index.html gehört noch nicht zu dieser Fassung');
  }
  if (!await gilt()) await merke(EIGEN);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  await raeumeAuf();
  for (const c of await self.clients.matchAll()) c.postMessage({ typ: 'stand' });
})()));

self.addEventListener('message', e => {
  const antworte = d => e.ports[0]?.postMessage(d);
  if (e.data?.typ === 'stand') antworte({ fassung: FASSUNG });
  if (e.data?.typ === 'nehmen') e.waitUntil((async () => {
    const bisher = await gilt();
    await merke(EIGEN);
    if (bisher && bisher !== EIGEN) await caches.delete(bisher);   /* nur den abgelösten Stand, nie fremde */
    antworte({ fassung: FASSUNG });
  })());
});

self.addEventListener('fetch', e => {
  const anfrage = e.request, url = new URL(anfrage.url), basis = new URL(self.registration.scope);
  if (anfrage.method !== 'GET' || url.origin !== basis.origin || !url.pathname.startsWith(basis.pathname)) return;
  const rest = url.pathname.slice(basis.pathname.length);
  const seite = anfrage.mode === 'navigate' && (rest === '' || rest === 'index.html');
  if (!seite && !DATEIEN.includes(rest)) return;
  e.respondWith((async () => {
    const cache = await caches.open(await gilt() || EIGEN);
    return await cache.match(seite ? './' : anfrage, { ignoreSearch: true }) || fetch(anfrage);
  })());
});
