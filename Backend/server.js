const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const User = require("./models/User");
const Movie = require("./models/Movie");
const { ALLOWED_MOODS } = require("./models/Movie");
const MyList = require("./models/MyList");
const PlaybackProgress = require("./models/PlaybackProgress");
const WatchHistory = require("./models/WatchHistory");
const { verifyToken, optionalAuth, requireAdmin } = require("./middleware/auth");
const { extractYouTubeId, isValidPosterUrl } = require("./utils/youtube");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve static Frontend and Admin interfaces cleanly while preserving API routes
app.use("/frontend", express.static(path.join(__dirname, "../Frontend")));
app.use("/admin", express.static(path.join(__dirname, "../admin")));

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serializeMovie(movieDoc) {
    const obj = typeof movieDoc.toObject === "function" ? movieDoc.toObject() : { ...movieDoc };
    const videoInfo = extractYouTubeId(obj.videoUrl || "");
    const trailerInfo = extractYouTubeId(obj.trailerUrl || "");

    return {
        ...obj,
        type: obj.type || "movie",
        rating: typeof obj.rating === "number" ? obj.rating : 0,
        moods: Array.isArray(obj.moods) ? obj.moods : [],
        featured: Boolean(obj.featured),
        trending: Boolean(obj.trending),
        active: obj.active !== false,
        youtubeVideoId: videoInfo.valid ? videoInfo.videoId : null,
        youtubeTrailerId: trailerInfo.valid ? trailerInfo.videoId : null
    };
}

function parseMoods(rawMoods) {
    if (rawMoods === undefined) return undefined;
    const list = Array.isArray(rawMoods)
        ? rawMoods
        : typeof rawMoods === "string"
            ? rawMoods.split(",")
            : [];

    const normalized = [...new Set(
        list
            .map(m => String(m).trim().toLowerCase())
            .filter(Boolean)
    )];

    const invalid = normalized.filter(m => !ALLOWED_MOODS.includes(m));
    if (invalid.length > 0) {
        return { error: `Invalid mood tag(s): ${invalid.join(", ")}` };
    }
    return { value: normalized };
}

function validateAndNormalizeMovieInput(body, { isCreate = false, existingMovie = null } = {}) {
    const errors = [];
    const data = {};

    if (isCreate || body.title !== undefined) {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) {
            errors.push("Title is required.");
        } else {
            data.title = title;
        }
    }

    if (isCreate || body.genre !== undefined) {
        const genre = typeof body.genre === "string" ? body.genre.trim() : "";
        if (!genre) {
            errors.push("Genre is required.");
        } else {
            data.genre = genre;
        }
    }

    if (isCreate || body.language !== undefined) {
        const language = typeof body.language === "string" ? body.language.trim() : "";
        if (isCreate && !language) {
            errors.push("Language is required.");
        } else if (language) {
            data.language = language;
        }
    }

    if (isCreate || body.year !== undefined) {
        if (body.year === "" || body.year === null || body.year === undefined) {
            if (isCreate) {
                errors.push("Release year is required.");
            }
        } else {
            const parsedYear = Number(body.year);
            if (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2100) {
                errors.push("Release year must be a valid year between 1888 and 2100.");
            } else {
                data.year = parsedYear;
            }
        }
    }

    if (body.description !== undefined) {
        data.description = typeof body.description === "string" ? body.description.trim() : "";
    }

    if (body.poster !== undefined) {
        if (!isValidPosterUrl(body.poster)) {
            errors.push("Poster must be a valid http(s) URL or relative path.");
        } else {
            data.poster = typeof body.poster === "string" ? body.poster.trim() : "";
        }
    }

    if (body.videoUrl !== undefined) {
        const rawVideo = typeof body.videoUrl === "string" ? body.videoUrl.trim() : "";
        if (!rawVideo) {
            data.videoUrl = "";
        } else if (existingMovie && rawVideo === existingMovie.videoUrl) {
            // Preserve legacy non-YouTube URL on existing record if unchanged during metadata edit
            data.videoUrl = rawVideo;
        } else {
            const yt = extractYouTubeId(rawVideo);
            if (!yt.valid) {
                errors.push("Video URL must be a valid YouTube URL or 11-character YouTube video ID.");
            } else {
                data.videoUrl = yt.watchUrl;
            }
        }
    }

    if (body.trailerUrl !== undefined) {
        const rawTrailer = typeof body.trailerUrl === "string" ? body.trailerUrl.trim() : "";
        if (!rawTrailer) {
            data.trailerUrl = "";
        } else {
            const yt = extractYouTubeId(rawTrailer);
            if (!yt.valid) {
                errors.push("Trailer URL must be a valid YouTube URL or 11-character YouTube video ID.");
            } else {
                data.trailerUrl = yt.watchUrl;
            }
        }
    }

    if (body.rating !== undefined && body.rating !== "") {
        const parsedRating = Number(body.rating);
        if (Number.isNaN(parsedRating) || parsedRating < 0 || parsedRating > 10) {
            errors.push("Rating must be a number between 0 and 10.");
        } else {
            data.rating = Math.round(parsedRating * 10) / 10;
        }
    } else if (body.rating === "") {
        data.rating = 0;
    }

    if (isCreate || body.type !== undefined) {
        const rawType = typeof body.type === "string" ? body.type.trim().toLowerCase() : "movie";
        if (!["movie", "series"].includes(rawType)) {
            errors.push("Type must be 'movie' or 'series'.");
        } else {
            data.type = rawType;
        }
    }

    if (body.moods !== undefined) {
        const parsedMoods = parseMoods(body.moods);
        if (parsedMoods.error) {
            errors.push(parsedMoods.error);
        } else {
            data.moods = parsedMoods.value;
        }
    }

    if (body.featured !== undefined) data.featured = Boolean(body.featured);
    if (body.trending !== undefined) data.trending = Boolean(body.trending);
    if (body.active !== undefined) data.active = Boolean(body.active);
    if (body.duration !== undefined) {
        data.duration = typeof body.duration === "string" ? body.duration.trim() : "";
    }
    if (body.ageRating !== undefined) {
        data.ageRating = typeof body.ageRating === "string" ? body.ageRating.trim() : "";
    }
    if (body.cast !== undefined) {
        data.cast = typeof body.cast === "string" ? body.cast.trim() : "";
    }
    if (body.quality !== undefined) {
        const q = typeof body.quality === "string" ? body.quality.trim() : "";
        if (!["HD", "Full HD", "4K", ""].includes(q)) {
            errors.push("Quality must be HD, Full HD, or 4K.");
        } else {
            data.quality = q;
        }
    }

    return { errors, data };
}

function buildMovieFilterQuery(queryParams, { allowInactive = false } = {}) {
    const filter = {};
    const andConditions = [];

    if (!(allowInactive && queryParams.includeInactive === "true")) {
        andConditions.push({ active: { $ne: false } });
    }

    const searchTerm = (queryParams.search || queryParams.q || queryParams.title || "").trim();
    if (searchTerm) {
        const regex = new RegExp(escapeRegex(searchTerm), "i");
        andConditions.push({
            $or: [{ title: regex }, { genre: regex }]
        });
    }

    if (queryParams.genre && queryParams.genre.trim()) {
        andConditions.push({
            genre: new RegExp(escapeRegex(queryParams.genre.trim()), "i")
        });
    }

    if (queryParams.language && queryParams.language.trim()) {
        andConditions.push({
            language: new RegExp(`^${escapeRegex(queryParams.language.trim())}$`, "i")
        });
    }

    if (queryParams.year && String(queryParams.year).trim()) {
        const parsedYear = Number(queryParams.year);
        if (!Number.isNaN(parsedYear)) {
            andConditions.push({ year: parsedYear });
        }
    }

    const minRatingRaw = queryParams.minRating ?? queryParams.rating;
    if (minRatingRaw !== undefined && String(minRatingRaw).trim() !== "") {
        const parsedRating = Number(minRatingRaw);
        if (!Number.isNaN(parsedRating)) {
            andConditions.push({ rating: { $gte: parsedRating } });
        }
    }

    if (queryParams.type && queryParams.type.trim()) {
        const normalizedType = queryParams.type.trim().toLowerCase();
        if (normalizedType === "movie") {
            andConditions.push({
                $or: [{ type: "movie" }, { type: { $exists: false } }]
            });
        } else if (normalizedType === "series") {
            andConditions.push({ type: "series" });
        }
    }

    if (queryParams.mood && queryParams.mood.trim()) {
        andConditions.push({
            moods: queryParams.mood.trim().toLowerCase()
        });
    }

    if (queryParams.featured === "true") {
        andConditions.push({ featured: true });
    }

    if (queryParams.trending === "true") {
        andConditions.push({ trending: true });
    }

    if (andConditions.length === 1) {
        return andConditions[0];
    }
    if (andConditions.length > 1) {
        filter.$and = andConditions;
    }
    return filter;
}

// Connect to MongoDB
async function startServer() {
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            autoSelectFamily: false,
            serverSelectionTimeoutMS: 15000
        });

        console.log("MongoDB connected successfully!");

        app.listen(PORT, () => {
            console.log(`Streamora server running at http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
    }
}

startServer();

mongoose.connection.on("disconnected", () => {
    console.log("MongoDB disconnected!");
});

mongoose.connection.on("error", (error) => {
    console.log("MongoDB error:", error.message);
});

mongoose.connection.once("open", () => {
    console.log("Streamora database is ready!");
});

// =========================
// AUTH ROUTES
// =========================

// Register a new user
app.post("/api/users/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please fill all fields"
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 6 characters"
            });
        }

        const normalizedEmail = email.toLowerCase().trim();
        const existingUser = await User.findOne({ email: normalizedEmail });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role: "user"
        });

        res.status(201).json({
            success: true,
            message: "Registration successful!",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Registration failed",
            error: error.message
        });
    }
});

// Login user
app.post("/api/users/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please enter email and password"
            });
        }

        const user = await User.findOne({
            email: email.toLowerCase().trim()
        });

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const role = user.role || "user";
        const token = jwt.sign(
            { id: user._id, role },
            process.env.JWT_SECRET,
            { expiresIn: "1d" }
        );

        res.json({
            success: true,
            message: "Login successful!",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Login failed",
            error: error.message
        });
    }
});

// Get current authenticated user
app.get("/api/users/me", verifyToken, (req, res) => {
    res.json({
        success: true,
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role || "user"
        }
    });
});

// =========================
// HEALTH & HOME ROUTES
// =========================

app.get("/", (req, res) => {
    res.send("Welcome to Streamora Backend!");
});

app.get("/api/db-status", (req, res) => {
    res.json({
        readyState: mongoose.connection.readyState
    });
});

// =========================
// MOVIE ROUTES
// =========================

// Get movies from MongoDB (with optional filters; admins can request includeInactive=true)
app.get("/api/movies", optionalAuth, async (req, res) => {
    try {
        const isAdmin = req.user && req.user.role === "admin";
        const filter = buildMovieFilterQuery(req.query, { allowInactive: isAdmin });

        const movies = await Movie.find(filter).sort({ createdAt: -1, _id: -1 });
        const serialized = movies.map(serializeMovie);

        res.json({
            success: true,
            count: serialized.length,
            movies: serialized
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch movies",
            error: error.message
        });
    }
});

// Search and filter movies
app.get("/api/movies/search", optionalAuth, async (req, res) => {
    try {
        const isAdmin = req.user && req.user.role === "admin";
        const filter = buildMovieFilterQuery(req.query, { allowInactive: isAdmin });

        const movies = await Movie.find(filter).sort({ createdAt: -1, _id: -1 });
        const serialized = movies.map(serializeMovie);

        res.json({
            success: true,
            count: serialized.length,
            movies: serialized
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to search movies",
            error: error.message
        });
    }
});

// Get single movie by ID
app.get("/api/movies/:id", optionalAuth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const movie = await Movie.findById(req.params.id);
        const isAdmin = req.user && req.user.role === "admin";

        if (!movie || (!isAdmin && movie.active === false)) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        res.json({
            success: true,
            movie: serializeMovie(movie)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch movie details",
            error: error.message
        });
    }
});

// Add a movie to MongoDB (Admin only)
app.post("/api/movies", verifyToken, requireAdmin, async (req, res) => {
    try {
        const { errors, data } = validateAndNormalizeMovieInput(req.body, { isCreate: true });

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors.join(" ")
            });
        }

        const duplicateQuery = {
            title: new RegExp(`^${escapeRegex(data.title)}$`, "i"),
            year: data.year,
            $or: data.type === "movie"
                ? [{ type: "movie" }, { type: { $exists: false } }]
                : [{ type: data.type }]
        };

        const existingMovie = await Movie.findOne(duplicateQuery);
        if (existingMovie) {
            return res.status(409).json({
                success: false,
                message: `A ${data.type} titled "${data.title}" (${data.year}) already exists.`
            });
        }

        const movie = await Movie.create(data);

        res.status(201).json({
            success: true,
            message: "Movie added successfully!",
            movie: serializeMovie(movie)
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to add movie",
            error: error.message
        });
    }
});

// Edit an existing movie (Admin only; supports full or partial updates)
app.put("/api/movies/:id", verifyToken, requireAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const existingMovie = await Movie.findById(req.params.id);
        if (!existingMovie) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        const { errors, data } = validateAndNormalizeMovieInput(req.body, {
            isCreate: false,
            existingMovie
        });

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: errors.join(" ")
            });
        }

        if (Object.keys(data).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid fields provided for update."
            });
        }

        const nextTitle = data.title ?? existingMovie.title;
        const nextYear = data.year ?? existingMovie.year;
        const nextType = data.type ?? (existingMovie.type || "movie");

        const duplicateConflict = await Movie.findOne({
            _id: { $ne: existingMovie._id },
            title: new RegExp(`^${escapeRegex(nextTitle)}$`, "i"),
            year: nextYear,
            $or: nextType === "movie"
                ? [{ type: "movie" }, { type: { $exists: false } }]
                : [{ type: nextType }]
        });

        if (duplicateConflict) {
            return res.status(409).json({
                success: false,
                message: `Another ${nextType} titled "${nextTitle}" (${nextYear}) already exists.`
            });
        }

        const updatedMovie = await Movie.findByIdAndUpdate(
            req.params.id,
            { $set: data },
            { new: true, runValidators: true }
        );

        res.json({
            success: true,
            message: "Movie updated successfully!",
            movie: serializeMovie(updatedMovie)
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to update movie",
            error: error.message
        });
    }
});

// Toggle or set movie active status (Admin only)
app.patch("/api/movies/:id/status", verifyToken, requireAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const movie = await Movie.findById(req.params.id);
        if (!movie) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        const currentActive = movie.active !== false;
        movie.active = typeof req.body.active === "boolean" ? req.body.active : !currentActive;
        await movie.save();

        res.json({
            success: true,
            message: movie.active ? "Movie activated." : "Movie deactivated.",
            movie: serializeMovie(movie)
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to update movie status",
            error: error.message
        });
    }
});

// Delete a movie safely and clean up user references (Admin only)
app.delete("/api/movies/:id", verifyToken, requireAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const deletedMovie = await Movie.findByIdAndDelete(req.params.id);
        if (!deletedMovie) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        await Promise.all([
            MyList.deleteMany({ movie: deletedMovie._id }),
            PlaybackProgress.deleteMany({ movie: deletedMovie._id }),
            WatchHistory.deleteMany({ movie: deletedMovie._id })
        ]);

        res.json({
            success: true,
            message: `"${deletedMovie.title}" deleted successfully.`
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to delete movie",
            error: error.message
        });
    }
});

// =========================
// MY LIST ROUTES (User-specific)
// =========================

app.get("/api/my-list", verifyToken, async (req, res) => {
    try {
        const entries = await MyList.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .populate("movie");

        const movies = entries
            .filter(entry => entry.movie && entry.movie.active !== false)
            .map(entry => serializeMovie(entry.movie));

        res.json({
            success: true,
            count: movies.length,
            movies
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to load My List",
            error: error.message
        });
    }
});

app.post("/api/my-list/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const movie = await Movie.findById(req.params.movieId);
        if (!movie || movie.active === false) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        await MyList.findOneAndUpdate(
            { user: req.user._id, movie: movie._id },
            { $setOnInsert: { user: req.user._id, movie: movie._id } },
            { upsert: true, new: true }
        );

        res.status(201).json({
            success: true,
            message: "Added to My List",
            movieId: movie._id
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to add to My List",
            error: error.message
        });
    }
});

app.delete("/api/my-list/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        await MyList.findOneAndDelete({
            user: req.user._id,
            movie: req.params.movieId
        });

        res.json({
            success: true,
            message: "Removed from My List"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to remove from My List",
            error: error.message
        });
    }
});

// =========================
// CONTINUE WATCHING / PLAYBACK PROGRESS ROUTES
// =========================

app.get("/api/progress", verifyToken, async (req, res) => {
    try {
        const includeCompleted = req.query.includeCompleted === "true";
        const query = { user: req.user._id };

        if (!includeCompleted) {
            query.completed = false;
            query.position = { $gt: 0 };
        }

        const records = await PlaybackProgress.find(query)
            .sort({ lastWatchedAt: -1 })
            .populate("movie");

        const items = records
            .filter(record => record.movie && record.movie.active !== false)
            .map(record => ({
                _id: record._id,
                movie: serializeMovie(record.movie),
                position: record.position,
                duration: record.duration,
                percentage: record.percentage,
                completed: record.completed,
                lastWatchedAt: record.lastWatchedAt
            }));

        res.json({
            success: true,
            count: items.length,
            items
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch Continue Watching list",
            error: error.message
        });
    }
});

app.get("/api/progress/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const record = await PlaybackProgress.findOne({
            user: req.user._id,
            movie: req.params.movieId
        });

        res.json({
            success: true,
            progress: record
                ? {
                    position: record.position,
                    duration: record.duration,
                    percentage: record.percentage,
                    completed: record.completed,
                    lastWatchedAt: record.lastWatchedAt
                }
                : null
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to load playback progress",
            error: error.message
        });
    }
});

app.put("/api/progress/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const movie = await Movie.findById(req.params.movieId);
        if (!movie || movie.active === false) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        const position = Math.max(0, Number(req.body.position) || 0);
        const duration = Math.max(0, Number(req.body.duration) || 0);
        const percentage = duration > 0
            ? Math.min(100, Math.round((position / duration) * 100))
            : 0;

        const completed = Boolean(req.body.completed) || (duration > 0 && percentage >= 92);

        const updated = await PlaybackProgress.findOneAndUpdate(
            { user: req.user._id, movie: movie._id },
            {
                $set: {
                    position: completed ? 0 : Math.floor(position),
                    duration: Math.floor(duration),
                    percentage: completed ? 100 : percentage,
                    completed,
                    lastWatchedAt: new Date()
                }
            },
            { upsert: true, new: true }
        );

        res.json({
            success: true,
            progress: {
                position: updated.position,
                duration: updated.duration,
                percentage: updated.percentage,
                completed: updated.completed,
                lastWatchedAt: updated.lastWatchedAt
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to save playback progress",
            error: error.message
        });
    }
});

app.delete("/api/progress/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        await PlaybackProgress.findOneAndDelete({
            user: req.user._id,
            movie: req.params.movieId
        });

        res.json({
            success: true,
            message: "Playback progress cleared"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to clear playback progress",
            error: error.message
        });
    }
});

// =========================
// WATCH HISTORY ROUTES (User-specific)
// =========================

app.get("/api/history", verifyToken, async (req, res) => {
    try {
        const records = await WatchHistory.find({ user: req.user._id })
            .sort({ lastWatchedAt: -1 })
            .populate("movie");

        const items = records
            .filter(record => record.movie && record.movie.active !== false)
            .map(record => ({
                _id: record._id,
                movie: serializeMovie(record.movie),
                lastWatchedAt: record.lastWatchedAt
            }));

        res.json({
            success: true,
            count: items.length,
            items
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to fetch watch history",
            error: error.message
        });
    }
});

app.post("/api/history/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        const movie = await Movie.findById(req.params.movieId);
        if (!movie || movie.active === false) {
            return res.status(404).json({
                success: false,
                message: "Movie not found"
            });
        }

        const entry = await WatchHistory.findOneAndUpdate(
            { user: req.user._id, movie: movie._id },
            { $set: { lastWatchedAt: new Date() } },
            { upsert: true, new: true }
        );

        res.status(201).json({
            success: true,
            message: "Watch history updated",
            entry: {
                _id: entry._id,
                movieId: movie._id,
                lastWatchedAt: entry.lastWatchedAt
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update watch history",
            error: error.message
        });
    }
});

app.delete("/api/history/:movieId", verifyToken, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.movieId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid movie ID"
            });
        }

        await WatchHistory.findOneAndDelete({
            user: req.user._id,
            movie: req.params.movieId
        });

        res.json({
            success: true,
            message: "Removed from watch history"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to remove watch history record",
            error: error.message
        });
    }
});

app.delete("/api/history", verifyToken, async (req, res) => {
    try {
        await WatchHistory.deleteMany({ user: req.user._id });
        res.json({
            success: true,
            message: "Watch history cleared"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to clear watch history",
            error: error.message
        });
    }
});
