const jwt = require("jsonwebtoken");
const User = require("../models/User");

function extractBearerToken(req) {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
        return null;
    }
    return authHeader.slice(7).trim() || null;
}

/**
 * Require a valid JWT and load the corresponding user without password.
 */
async function verifyToken(req, res, next) {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication required. Please log in."
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select("-password");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User account no longer exists."
            });
        }

        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired session. Please log in again."
        });
    }
}

/**
 * Attach req.user when a valid JWT is present; otherwise continue anonymously.
 */
async function optionalAuth(req, res, next) {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return next();
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select("-password");
        if (user) {
            req.user = user;
        }
    } catch {
        // Ignore invalid optional tokens so public browsing continues
    }
    next();
}

/**
 * Require an authenticated admin user.
 */
function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({
            success: false,
            message: "Admin privileges required for this action."
        });
    }
    next();
}

module.exports = {
    verifyToken,
    optionalAuth,
    requireAdmin
};
