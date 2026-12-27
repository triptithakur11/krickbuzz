const prisma = require("../db");
const { verifyToken } = require("../tokens");

// Role is read from the database so changes apply immediately
async function findUser(req) {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;

    let claims;
    try {
        claims = verifyToken(header.slice(7));
    } catch {
        return null;
    }
    if (typeof claims.userId !== "string") return null;

    const user = await prisma.user.findUnique({
        where: { id: claims.userId },
        select: {
            id: true, name: true, email: true, role: true, tokenVersion: true
        }
    });

    if (!user || user.tokenVersion !== claims.version) return null;
    return { ...user, userId: user.id };
}

async function authenticate(req, res, next) {
    const user = await findUser(req);

    if (!user) {
        return res.status(401).json({
            message: req.headers.authorization
                ? "Invalid or expired token"
                : "Authentication required"
        });
    }

    req.user = user;
    next();
}

async function optionalAuth(req, res, next) {
    req.user = await findUser(req);
    next();
}

module.exports = authenticate;
module.exports.optionalAuth = optionalAuth;
