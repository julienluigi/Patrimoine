const CACHE = "patrimoine-v176-b9958c02626e874e";
const SHELL = ["./assets/patrimoine-46626240167a91c3.js","./icon-180.png","./icon-192.png","./icon-32.png","./icon-512.png","./icon.svg","./index.html","./manifest.json","./mon-patrimoine.css","./mon-patrimoine.html","./mon-patrimoine.js"];
const workerScope = self;
/* ── Install : précache atomique du SHELL (tout ou rien) ── */
workerScope.addEventListener("install", (e) => {
	e.waitUntil((async () => {
		const cache = await caches.open(CACHE);
		try {
			await Promise.all(SHELL.map(async (rel) => {
				const url = new URL(rel, workerScope.registration.scope).href;
				const resp = await fetch(new Request(url, { cache: "reload" }));
				if (!resp.ok) throw new Error("Précache impossible : " + rel + " (" + resp.status + ")");
				await cache.put(url, resp);
			}));
		} catch (err) {
			await caches.delete(CACHE);
			throw err;
		}
		await workerScope.skipWaiting();
	})());
});
/* ── Activate : supprime les caches des anciennes versions ── */
workerScope.addEventListener("activate", (e) => {
	e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => /^patrimoine-v[0-9]+(?:-[a-f0-9]{16})?$/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => workerScope.clients.claim()));
});
/* Clé SHELL (« ./js/core/ui.ts ») d'une requête, ou null si elle doit aller au réseau.
Correspondance sur le CHEMIN exact sous le scope du SW (plus sur le seul nom de fichier :
account.js existe dans js/screens/ et js/modals/). */
function shellKey(url, req) {
	const scopePath = new URL(workerScope.registration.scope).pathname;
	if (!url.pathname.startsWith(scopePath)) return null;
	if (req.cache === "no-store" || req.cache === "reload") return null;
	if (url.search && req.mode !== "navigate") return null;
	const key = "./" + (url.pathname.slice(scopePath.length) || "index.html");
	return SHELL.includes(key) ? key : null;
}
/* ── Fetch ── */
workerScope.addEventListener("fetch", (e) => {
	const req = e.request;
	if (req.method !== "GET") return;
	const url = new URL(req.url);
	/* Google Fonts – cache-first (fonts don't change) */
	if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
		e.respondWith(cacheFirst(req));
		return;
	}
	/* Autres origines (proxy prix, CoinGecko, FMP…) – réseau direct, jamais de cache. */
	if (url.origin !== workerScope.location.origin) return;
	/* Fichiers de l'app – cache-first dans le cache de la version */
	const key = shellKey(url, req);
	if (key) {
		e.respondWith(shellFirst(req, key));
		return;
	}
	/* Tout le reste – network-first */
	e.respondWith(networkFirst(req));
});
/* ── Strategies ── */
async function shellFirst(req, key) {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(new URL(key, workerScope.registration.scope).href);
	return hit || networkFirst(req);
}
async function cacheFirst(req) {
	const cached = await caches.match(req);
	if (cached) return cached;
	const resp = await fetch(req);
	if (resp.ok) {
		const c = await caches.open(CACHE);
		c.put(req, resp.clone());
	}
	return resp;
}
async function networkFirst(req) {
	try {
		const resp = await fetch(req);
		if (resp.ok) {
			const c = await caches.open(CACHE);
			c.put(req, resp.clone());
		}
		return resp;
	} catch {
		const cached = await caches.match(req);
		if (cached) return cached;
		return new Response("Offline", {
			status: 503,
			statusText: "Service Unavailable"
		});
	}
}
