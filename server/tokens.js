const jwt = require("jsonwebtoken");
const { jwtSecret } = require("./config");

const OPTIONS = { issuer: "krikbuzz-live", audience: "krikbuzz-web" };

function signToken(user) {
    return jwt.sign(
        { userId: user.id, version: user.tokenVersion },
        jwtSecret,
        { ...OPTIONS, algorithm: "HS256", expiresIn: "12h" }
    );
}

function verifyToken(token) {
    return jwt.verify(token, jwtSecret, { ...OPTIONS, algorithms: ["HS256"] });
}

module.exports = { signToken, verifyToken };
