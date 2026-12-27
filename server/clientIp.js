const config = require("./config");

// X-Forwarded-For can be faked, so only trust what our own proxies added
function clientIp(req) {
    const named = config.clientIpHeader && req.headers[config.clientIpHeader];
    if (typeof named === "string" && named) return named.trim();

    if (config.trustProxyHops > 0) {
        const chain = String(req.headers["x-forwarded-for"] || "")
            .split(",").map(part => part.trim()).filter(Boolean);
        const ip = chain.at(-config.trustProxyHops) || chain[0];
        if (ip) return ip;
    }

    return req.socket.remoteAddress || "unknown";
}

module.exports = clientIp;
