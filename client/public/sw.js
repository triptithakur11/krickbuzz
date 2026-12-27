const CACHE = "krikbuzz-v1";

async function precache() {
    const cache = await caches.open(CACHE);
    const page = await fetch("/", { cache: "no-cache" });
    const html = await page.clone().text();
    await cache.put("/", page);

    const files = html.match(/\/assets\/[\w.-]+/g) || [];
    await cache.addAll([...new Set(files), "/favicon.svg", "/manifest.webmanifest"]);

    for (const css of files.filter(f => f.endsWith(".css"))) {
        const text = await (await cache.match(css)).text();
        await cache.addAll(new Set(text.match(/\/assets\/[\w.-]+\.woff2/g) || []));
    }
}

self.addEventListener("install", event => {
    event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        for (const name of await caches.keys()) {
            if (name !== CACHE) await caches.delete(name);
        }
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    if (event.request.method !== "GET" || url.origin !== location.origin) return;
    if (url.pathname.startsWith("/api") || url.pathname === "/ws") return;

    if (event.request.mode === "navigate") {
        event.respondWith((async () => {
            try {
                const fresh = await fetch(event.request);
                if (fresh.ok) {
                    const cache = await caches.open(CACHE);
                    await cache.put("/", fresh.clone());
                }
                return fresh;
            } catch {
                return (await caches.match("/")) || Response.error();
            }
        })());
        return;
    }

    event.respondWith((async () => {
        const saved = await caches.match(event.request);
        if (saved) return saved;

        const fresh = await fetch(event.request);
        if (fresh.ok && url.pathname.startsWith("/assets/")) {
            const cache = await caches.open(CACHE);
            await cache.put(event.request, fresh.clone());
        }
        return fresh;
    })());
});

self.addEventListener("push", event => {
    let data = {};
    try { data = event.data.json(); } catch { /* use default text */ }

    event.waitUntil(self.registration.showNotification(
        data.title || "Wicket!",
        {
            body: data.body || "Open the match to see what happened.",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: "wicket",
            renotify: true
        }
    ));
});

self.addEventListener("notificationclick", event => {
    event.notification.close();
    event.waitUntil((async () => {
        const [open] = await self.clients.matchAll({
            type: "window", includeUncontrolled: true
        });
        return open ? open.focus() : self.clients.openWindow("/");
    })());
});
