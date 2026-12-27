const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export const WS_URL = (API_URL || window.location.origin).replace(/^http/, "ws");

let onSignedOut = () => {};
export function whenSignedOut(handler) {
    onSignedOut = handler;
}

export async function api(path, { token, body, ...options } = {}) {
    let res;

    try {
        res = await fetch(`${API_URL}/api${path}`, {
            ...options,
            body: body === undefined ? undefined : JSON.stringify(body),
            headers: {
                ...(body !== undefined && { "Content-Type": "application/json" }),
                ...(token && { Authorization: `Bearer ${token}` })
            }
        });
    } catch {
        throw new Error("Can't reach the server. Check your connection.");
    }

    const data = await res.json().catch(() => null);

    if (res.status === 401 && token) onSignedOut();

    if (!res.ok) {
        throw Object.assign(
            new Error(data?.message || "Something went wrong. Try again."),
            { status: res.status }
        );
    }

    return data;
}
