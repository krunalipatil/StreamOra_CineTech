const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com"
]);

/**
 * Extract and validate a YouTube video ID from a URL or raw 11-character ID.
 * Returns normalized metadata when valid, or { valid: false, ... } when invalid.
 */
function extractYouTubeId(input) {
    if (typeof input !== "string") {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    const trimmed = input.trim();
    if (!trimmed) {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    if (YOUTUBE_ID_REGEX.test(trimmed)) {
        return buildResult(trimmed);
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(trimmed);
    } catch {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    let candidateId = null;

    if (hostname === "youtu.be") {
        const segments = parsedUrl.pathname.split("/").filter(Boolean);
        candidateId = segments[0] || null;
    } else if (parsedUrl.pathname === "/watch") {
        candidateId = parsedUrl.searchParams.get("v");
    } else {
        const segments = parsedUrl.pathname.split("/").filter(Boolean);
        if (
            segments.length >= 2 &&
            ["embed", "shorts", "live", "v"].includes(segments[0])
        ) {
            candidateId = segments[1];
        }
    }

    if (!candidateId || !YOUTUBE_ID_REGEX.test(candidateId)) {
        return { valid: false, videoId: null, embedUrl: null, watchUrl: null };
    }

    return buildResult(candidateId);
}

function buildResult(videoId) {
    return {
        valid: true,
        videoId,
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`
    };
}

/**
 * Validate poster image URLs (allows empty string, http/https URLs, or local relative paths).
 */
function isValidPosterUrl(value) {
    if (value === undefined || value === null || value === "") {
        return true;
    }
    if (typeof value !== "string") {
        return false;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return true;
    }
    if (trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("assets/")) {
        return true;
    }
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
        return false;
    }
}

module.exports = {
    extractYouTubeId,
    isValidPosterUrl,
    YOUTUBE_ID_REGEX
};
