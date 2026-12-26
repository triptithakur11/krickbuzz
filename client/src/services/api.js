export const API_URL =
    import.meta.env.VITE_API_URL || "http://localhost:5000";

export const WS_URL = API_URL.replace(/^http/, "ws");

export async function api(path, options = {}) {
    const res = await fetch(`${API_URL}/api${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await res.json();

    if (!res.ok) {
        throw new Error(data.message || "Request failed");
    }

    return data;
}