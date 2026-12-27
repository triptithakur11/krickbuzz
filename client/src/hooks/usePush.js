import { useEffect, useState } from "react";
import { api } from "../services/api";

const supported = "serviceWorker" in navigator &&
    "PushManager" in window && "Notification" in window;

function toBytes(base64) {
    const text = atob(base64.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(text, c => c.charCodeAt(0));
}

export default function usePush(session) {
    const [status, setStatus] = useState("hidden");
    const [key, setKey] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!supported) return;
        let stopped = false;

        (async () => {
            const data = await api("/push/key");
            // ready waits for a first-time install
            const worker = await navigator.serviceWorker.ready;
            if (stopped || !data.key) return;

            const existing = await worker.pushManager.getSubscription();
            if (stopped) return;
            setKey(data.key);
            setStatus(Notification.permission === "denied" ? "blocked"
                : existing ? "on" : "off");
        })().catch(() => {});

        return () => { stopped = true; };
    }, []);

    async function toggle() {
        setError("");
        const before = status;
        setStatus("busy");

        try {
            const worker = await navigator.serviceWorker.ready;
            const existing = await worker.pushManager.getSubscription();

            if (before === "on") {
                if (existing) {
                    await api("/push/subscribe", {
                        method: "DELETE", token: session.token,
                        body: { endpoint: existing.endpoint }
                    });
                    await existing.unsubscribe();
                }
                return setStatus("off");
            }

            if (await Notification.requestPermission() !== "granted") {
                return setStatus(
                    Notification.permission === "denied" ? "blocked" : "off");
            }

            const subscription = existing ||
                await worker.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: toBytes(key)
                });
            const { endpoint, keys } = subscription.toJSON();
            await api("/push/subscribe", {
                method: "POST", token: session.token, body: { endpoint, keys }
            });
            setStatus("on");
        } catch (err) {
            setStatus(before);
            setError(err.message || "Couldn't change wicket alerts.");
        }
    }

    return { status, toggle, error };
}
