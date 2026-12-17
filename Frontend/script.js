const API_URL =
    window.location.origin.startsWith("http") && window.location.port === "5000"
        ? window.location.origin
        : "https://streamora-nczp.onrender.com";

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const ALLOWED_YT_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com"
]);

function extractYouTubeId(input) {
    const trimmed = String(input || "").trim();
    if (!trimmed) return null;
    if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;
    try {
        const u = new URL(trimmed);
        if (!["http:", "https:"].includes(u.protocol)) return null;
        const host = u.hostname.toLowerCase();
        if (!ALLOWED_YT_HOSTS.has(host)) return null;
        let id = null;
        if (host === "youtu.be") {
            id = u.pathname.split("/").filter(Boolean)[0] || null;
        } else if (u.pathname === "/watch") {
            id = u.searchParams.get("v");
        } else {
            const parts = u.pathname.split("/").filter(Boolean);
            if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0])) {
                id = parts[1];
            }
        }
        return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    } catch {
        return null;
    }
}

function escapeMovieText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function getToken() {
    return localStorage.getItem("streamoraToken") || "";
}

function getSavedUser() {
    try {
        return JSON.parse(localStorage.getItem("streamoraUser") || "null");
    } catch {
        return null;
    }
}

async function apiFetch(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = getToken();
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    if (options.body && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }
    const response = await fetch(`${API_URL}${path}`, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 401 && token) {
            localStorage.removeItem("streamoraToken");
            localStorage.removeItem("streamoraUser");
        }
        throw new Error(data.message || `Request failed (${response.status})`);
    }
    return data;
}

function openMovie(movieId) {
    window.location.href = `watch.html?id=${encodeURIComponent(movieId)}`;
}

function openDetails(movieId) {
    window.location.href = `movie-details.html?id=${encodeURIComponent(movieId)}`;
}

// =========================
// GLOBAL HEADER AUTH & NAV
// =========================

function initAuthHeader() {
    const savedUser = getSavedUser();
    const token = getToken();
    const profileName = document.getElementById("profileName");
    const avatar = document.querySelector(".profile-avatar");
    const authActionBtn = document.getElementById("authActionBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const adminNavLink = document.getElementById("adminNavLink");

    if (adminNavLink && window.location.port === "5000") {
        adminNavLink.href = "/admin/index.html";
    }

    if (savedUser && token) {
        if (profileName) profileName.textContent = savedUser.name || "User";
        if (avatar) avatar.textContent = (savedUser.name || "U").charAt(0).toUpperCase();
        if (authActionBtn) {
            authActionBtn.textContent = "Logout";
            authActionBtn.onclick = () => {
                localStorage.removeItem("streamoraToken");
                localStorage.removeItem("streamoraUser");
                window.location.href = "login.html";
            };
        }
    } else {
        if (profileName) profileName.textContent = "Guest";
        if (avatar) avatar.textContent = "G";
        if (authActionBtn) {
            authActionBtn.textContent = "Login";
            authActionBtn.onclick = () => {
                window.location.href = "login.html";
            };
        }
    }

    if (logoutBtn) {
        logoutBtn.addEventListener("click", () => {
            localStorage.removeItem("streamoraToken");
            localStorage.removeItem("streamoraUser");
            window.location.href = "login.html";
        });
    }
}

initAuthHeader();

// =========================
// LOGIN & REGISTRATION
// =========================

const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        const email = loginForm.querySelector('input[type="email"]').value.trim();
        const password = loginForm.querySelector('input[type="password"]').value;

        try {
            const data = await apiFetch("/api/users/login", {
                method: "POST",
                body: JSON.stringify({ email, password })
            });

            localStorage.setItem("streamoraToken", data.token);
            localStorage.setItem("streamoraUser", JSON.stringify(data.user));

            loginMessage.textContent = "✓ Login successful! Welcome to Streamora.";
            loginMessage.style.color = "#8b5cf6";

            setTimeout(() => {
                window.location.href = "index.html";
            }, 800);
        } catch (error) {
            loginMessage.textContent = error.message;
            loginMessage.style.color = "#f87171";
        }
    });
}

const registerForm = document.getElementById("registerForm");
const registerMessage = document.getElementById("registerMessage");

if (registerForm) {
    registerForm.addEventListener("submit", async event => {
        event.preventDefault();
        const name = document.getElementById("registerName").value.trim();
        const email = document.getElementById("registerEmail").value.trim();
        const password = document.getElementById("registerPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;

        if (password !== confirmPassword) {
            registerMessage.textContent = "Passwords do not match!";
            registerMessage.style.color = "#f87171";
            return;
        }

        try {
            await apiFetch("/api/users/register", {
                method: "POST",
                body: JSON.stringify({ name, email, password })
            });

            registerMessage.textContent = "✓ Registration successful! Please login.";
            registerMessage.style.color = "#8b5cf6";
            registerForm.reset();

            setTimeout(() => {
                window.location.href = "login.html";
            }, 1200);
        } catch (error) {
            registerMessage.textContent = error.message;
            registerMessage.style.color = "#f87171";
        }
    });
}

// =========================
// SHARED CARD RENDERER & MY LIST STATE
// =========================

let userMyListIds = new Set();

async function refreshMyListIds() {
    if (!getToken()) {
        userMyListIds = new Set();
        return;
    }
    try {
        const data = await apiFetch("/api/my-list");
        userMyListIds = new Set((data.movies || []).map(m => m._id));
    } catch {
        userMyListIds = new Set();
    }
}

async function toggleMyList(movieId, buttonEl) {
    if (!getToken()) {
        window.location.href = "login.html";
        return;
    }
    const isCurrentlySaved = userMyListIds.has(movieId);
    try {
        if (isCurrentlySaved) {
            await apiFetch(`/api/my-list/${movieId}`, { method: "DELETE" });
            userMyListIds.delete(movieId);
        } else {
            await apiFetch(`/api/my-list/${movieId}`, { method: "POST" });
            userMyListIds.add(movieId);
        }

        // Sync every matching My List button on the page
        document.querySelectorAll(`[data-mylist-id="${movieId}"]`).forEach(btn => {
            const added = userMyListIds.has(movieId);
            if (btn.classList.contains("add-list")) {
                btn.textContent = added ? "✓" : "＋";
                btn.title = added ? "Remove from My List" : "Add to My List";
                btn.classList.toggle("added", added);
            } else {
                btn.textContent = added ? "✓ In My List" : "＋ My List";
            }
        });

        if (buttonEl && buttonEl.dataset.removeCardOnDelete === "true" && isCurrentlySaved) {
            const card = buttonEl.closest(".movie-card");
            if (card) card.remove();
        }
    } catch (error) {
        alert(error.message);
    }
}

function buildPosterMarkup(movie) {
    const safeTitle = escapeMovieText(movie.title);
    if (movie.poster) {
        return `
            <img class="poster-img" src="${escapeMovieText(movie.poster)}" alt="${safeTitle}"
                loading="lazy"
                onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');">
            <div class="poster-fallback hidden"><span>${safeTitle}</span></div>
        `;
    }
    return `<div class="poster-fallback"><span>${safeTitle}</span></div>`;
}

function createMovieCardHtml(movie, { isContinueWatching = false, progress = null, isMyListPage = false } = {}) {
    const id = escapeMovieText(movie._id);
    const title = escapeMovieText(movie.title);
    const year = escapeMovieText(movie.year || "N/A");
    const genre = escapeMovieText(movie.genre || "General");
    const language = escapeMovieText(movie.language || "English");
    const typeLabel = movie.type === "series" ? "Series" : "Movie";
    const quality = escapeMovieText(movie.quality || "HD");
    const ratingValue = typeof movie.rating === "number" && movie.rating > 0 ? movie.rating.toFixed(1) : "NR";
    const inList = userMyListIds.has(movie._id);

    const cardActionAttr = isContinueWatching
        ? `data-action="play" data-id="${id}"`
        : `data-action="details" data-id="${id}"`;

    const progressHtml = isContinueWatching && progress
        ? `
            <div class="progress-container">
                <div class="progress">
                    <span style="width: ${Math.min(100, Math.max(2, progress.percentage || 0))}%;"></span>
                </div>
                <small>${progress.percentage || 0}%</small>
            </div>
        `
        : `
            <div class="card-meta-bottom">
                <span class="rating">⭐ <span>${ratingValue}</span></span>
                <span class="type-pill">${typeLabel}</span>
            </div>
        `;

    const listBtnHtml = isContinueWatching
        ? `<button class="add-list info-quick-btn" type="button" data-action="details" data-id="${id}" title="View Details">ℹ</button>`
        : `<button class="add-list ${inList ? "added" : ""}" type="button" data-action="mylist" data-mylist-id="${id}" data-id="${id}" ${isMyListPage ? 'data-remove-card-on-delete="true"' : ""} title="${inList ? "Remove from My List" : "Add to My List"}">${inList ? "✓" : "＋"}</button>`;

    return `
        <article class="movie-card" ${cardActionAttr}>
            <div class="poster">
                ${buildPosterMarkup(movie)}
                <span class="quality">${quality}</span>
                <button class="play-overlay" type="button" data-action="play" data-id="${id}" aria-label="Watch ${title}">
                    ▶
                </button>
                ${listBtnHtml}
            </div>
            <div class="movie-info">
                <h3>${title}</h3>
                <p>${year} • ${genre}</p>
                <p class="movie-language">${language}</p>
                ${progressHtml}
            </div>
        </article>
    `;
}

// Delegate card clicks cleanly across homepage, moods, and My List
document.addEventListener("click", event => {
    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    const movieId = actionEl.dataset.id;
    if (!movieId) return;

    if (action === "play") {
        event.stopPropagation();
        openMovie(movieId);
    } else if (action === "mylist") {
        event.stopPropagation();
        toggleMyList(movieId, actionEl);
    } else if (action === "details") {
        event.stopPropagation();
        openDetails(movieId);
    }
});

// =========================
// HOMEPAGE INITIALIZATION
// =========================

const isHomePage = Boolean(document.getElementById("heroSection") && document.getElementById("backendMovies"));

if (isHomePage) {
    let allActiveMovies = [];
    let featuredMovies = [];
    let heroIndex = 0;
    let selectedType = "";
    let selectedMood = "";
    let filterDebounceTimer = null;

    const heroTitle = document.getElementById("heroTitle");
    const heroMeta = document.getElementById("heroMeta");
    const heroDescription = document.getElementById("heroDescription");
    const heroBadge = document.getElementById("heroBadge");
    const heroBackdrop = document.getElementById("heroBackdrop");
    const heroWatchBtn = document.getElementById("heroWatchBtn");
    const heroListBtn = document.getElementById("heroListBtn");
    const heroDetailsBtn = document.getElementById("heroDetailsBtn");
    const heroIndicators = document.getElementById("heroIndicators");
    const heroPrev = document.getElementById("heroPrev");
    const heroNext = document.getElementById("heroNext");

    function renderHeroSlide(index) {
        if (featuredMovies.length === 0) {
            heroBadge.textContent = "Streamora Catalog";
            heroTitle.textContent = "Welcome to Streamora";
            heroMeta.innerHTML = "";
            heroDescription.textContent = "Add movies or web series from Manage Movies to feature them here.";
            heroBackdrop.style.backgroundImage = "";
            heroIndicators.innerHTML = "";
            return;
        }

        heroIndex = ((index % featuredMovies.length) + featuredMovies.length) % featuredMovies.length;
        const movie = featuredMovies[heroIndex];

        heroBadge.textContent = movie.featured ? "🔥 Featured" : "🎬 Now Streaming";
        heroTitle.textContent = movie.title;
        heroDescription.textContent = movie.description || "Stream now on Streamora.";

        const metaParts = [
            movie.year,
            movie.duration || (movie.type === "series" ? "Web Series" : "Movie"),
            movie.ageRating || null,
            movie.genre,
            movie.language,
            movie.rating > 0 ? `⭐ ${movie.rating.toFixed(1)}` : null
        ].filter(Boolean);

        heroMeta.innerHTML = metaParts
            .map(item => `<span>${escapeMovieText(item)}</span>`)
            .join("<span>•</span>");

        if (movie.poster) {
            heroBackdrop.style.backgroundImage = `url('${movie.poster.replace(/'/g, "%27")}')`;
        } else {
            heroBackdrop.style.backgroundImage = "";
        }

        heroWatchBtn.onclick = () => openMovie(movie._id);
        heroDetailsBtn.onclick = () => openDetails(movie._id);
        heroListBtn.dataset.mylistId = movie._id;
        heroListBtn.textContent = userMyListIds.has(movie._id) ? "✓ In My List" : "＋ My List";
        heroListBtn.onclick = () => toggleMyList(movie._id, heroListBtn);

        heroIndicators.innerHTML = featuredMovies
            .map((_, i) => `<button type="button" class="indicator ${i === heroIndex ? "active" : ""}" data-hero-dot="${i}" aria-label="Slide ${i + 1}"></button>`)
            .join("");
    }

    heroPrev?.addEventListener("click", () => renderHeroSlide(heroIndex - 1));
    heroNext?.addEventListener("click", () => renderHeroSlide(heroIndex + 1));
    heroIndicators?.addEventListener("click", event => {
        const dot = event.target.closest("[data-hero-dot]");
        if (dot) renderHeroSlide(Number(dot.dataset.heroDot));
    });

    async function loadContinueWatching() {
        const row = document.getElementById("continueWatchingRow");
        const msg = document.getElementById("continueWatchingMessage");
        if (!row || !msg) return;

        if (!getToken()) {
            row.innerHTML = "";
            msg.innerHTML = `Sign in to save and resume playback progress. <a href="login.html" class="view-all">Login →</a>`;
            return;
        }

        try {
            msg.textContent = "Loading your progress...";
            const data = await apiFetch("/api/progress");
            const items = data.items || [];

            if (items.length === 0) {
                row.innerHTML = "";
                msg.textContent = "No in-progress titles yet. Start watching any movie or series to pick up where you left off.";
                return;
            }

            msg.textContent = "";
            row.innerHTML = items
                .map(item => createMovieCardHtml(item.movie, { isContinueWatching: true, progress: item }))
                .join("");
        } catch (error) {
            row.innerHTML = "";
            msg.textContent = error.message;
        }
    }

    function populateYearFilter(movies) {
        const yearSelect = document.getElementById("year");
        if (!yearSelect) return;
        const currentVal = yearSelect.value;
        const years = [...new Set(movies.map(m => m.year).filter(Boolean))].sort((a, b) => b - a);
        yearSelect.innerHTML = `<option value="">Any Year</option>` +
            years.map(y => `<option value="${y}">${y}</option>`).join("");
        if (years.includes(Number(currentVal))) {
            yearSelect.value = currentVal;
        }
    }

    function renderTrendingSections(movies) {
        const trendingMoviesRow = document.getElementById("trendingMoviesRow");
        const trendingMoviesMsg = document.getElementById("trendingMoviesMessage");
        const trendingSeriesRow = document.getElementById("trendingSeriesRow");
        const trendingSeriesMsg = document.getElementById("trendingSeriesMessage");

        const trendingMovies = movies.filter(m => m.type !== "series" && m.trending);
        const trendingSeries = movies.filter(m => m.type === "series" && m.trending);

        if (trendingMoviesRow && trendingMoviesMsg) {
            if (trendingMovies.length === 0) {
                trendingMoviesRow.innerHTML = "";
                trendingMoviesMsg.textContent = "No trending movies marked yet.";
            } else {
                trendingMoviesMsg.textContent = "";
                trendingMoviesRow.innerHTML = trendingMovies.map(m => createMovieCardHtml(m)).join("");
            }
        }

        if (trendingSeriesRow && trendingSeriesMsg) {
            if (trendingSeries.length === 0) {
                trendingSeriesRow.innerHTML = "";
                trendingSeriesMsg.textContent = "No trending web series marked yet.";
            } else {
                trendingSeriesMsg.textContent = "";
                trendingSeriesRow.innerHTML = trendingSeries.map(m => createMovieCardHtml(m)).join("");
            }
        }
    }

    async function applyCatalogFilters() {
        const container = document.getElementById("backendMovies");
        const message = document.getElementById("backendMessage");
        const searchMessage = document.getElementById("searchMessage");
        if (!container) return;

        const search = document.getElementById("searchInput")?.value.trim() || "";
        const genre = document.getElementById("genre")?.value.trim() || "";
        const language = document.getElementById("language")?.value.trim() || "";
        const year = document.getElementById("year")?.value.trim() || "";
        const minRating = document.getElementById("rating")?.value.trim() || "";

        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (genre) params.set("genre", genre);
        if (language) params.set("language", language);
        if (year) params.set("year", year);
        if (minRating) params.set("minRating", minRating);
        if (selectedType) params.set("type", selectedType);

        const hasActiveFilter = Boolean(search || genre || language || year || minRating || selectedType);

        try {
            if (message) message.textContent = "Loading titles...";
            const endpoint = hasActiveFilter
                ? `/api/movies/search?${params.toString()}`
                : "/api/movies";
            const data = await apiFetch(endpoint);
            const movies = data.movies || [];

            if (movies.length === 0) {
                container.innerHTML = "";
                if (message) {
                    message.textContent = hasActiveFilter
                        ? "No movies or web series matched your search and filters."
                        : "No movies available in the database yet.";
                }
            } else {
                if (message) message.textContent = "";
                container.innerHTML = movies.map(m => createMovieCardHtml(m)).join("");
            }

            if (searchMessage) {
                searchMessage.textContent = hasActiveFilter
                    ? `Showing ${movies.length} matching result(s)`
                    : "";
            }
        } catch (error) {
            container.innerHTML = "";
            if (message) message.textContent = "Unable to load movies. Ensure the backend server is running.";
            console.error(error);
        }
    }

    function setTypeFilter(type) {
        selectedType = type;
        document.querySelectorAll(".tab-pill[data-type]").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.type === type);
        });
        applyCatalogFilters();
    }

    document.querySelectorAll(".tab-pill[data-type]").forEach(btn => {
        btn.addEventListener("click", () => setTypeFilter(btn.dataset.type));
    });

    document.getElementById("searchInput")?.addEventListener("input", () => {
        clearTimeout(filterDebounceTimer);
        filterDebounceTimer = setTimeout(applyCatalogFilters, 220);
    });

    ["genre", "language", "year", "rating"].forEach(id => {
        document.getElementById(id)?.addEventListener("change", applyCatalogFilters);
    });

    document.getElementById("applyFiltersBtn")?.addEventListener("click", applyCatalogFilters);

    document.getElementById("resetFiltersBtn")?.addEventListener("click", () => {
        const searchInput = document.getElementById("searchInput");
        if (searchInput) searchInput.value = "";
        ["genre", "language", "year", "rating"].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = "";
        });
        setTypeFilter("");
    });

    // Sidebar navigation & genre shortcuts
    document.querySelectorAll(".sidebar-nav a[data-nav]").forEach(link => {
        link.addEventListener("click", event => {
            const nav = link.dataset.nav;
            document.querySelectorAll(".sidebar-nav a").forEach(a => a.classList.remove("active"));
            link.classList.add("active");

            if (nav === "movies") {
                event.preventDefault();
                setTypeFilter("movie");
                document.getElementById("catalogSection")?.scrollIntoView({ behavior: "smooth" });
            } else if (nav === "series") {
                event.preventDefault();
                setTypeFilter("series");
                document.getElementById("catalogSection")?.scrollIntoView({ behavior: "smooth" });
            } else if (nav === "home") {
                setTypeFilter("");
            }
        });
    });

    document.querySelectorAll("#sidebarGenreNav a[data-genre]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            const genreSelect = document.getElementById("genre");
            if (genreSelect) genreSelect.value = link.dataset.genre;
            applyCatalogFilters();
            document.getElementById("catalogSection")?.scrollIntoView({ behavior: "smooth" });
        });
    });

    document.querySelectorAll(".view-all[data-view]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            const v = link.dataset.view;
            setTypeFilter(v === "series" ? "series" : "movie");
            document.getElementById("catalogSection")?.scrollIntoView({ behavior: "smooth" });
        });
    });

    // Mood-Based Categories (uses MongoDB moods tags)
    const moodMessage = document.getElementById("moodMessage");
    const moodResults = document.getElementById("moodResultsContainer");
    const clearMoodBtn = document.getElementById("clearMoodBtn");

    async function loadMoodMovies(moodSlug, moodLabel) {
        if (!moodResults || !moodMessage) return;
        selectedMood = moodSlug;
        document.querySelectorAll(".mood-card").forEach(c => {
            c.classList.toggle("active-mood", c.dataset.mood === moodSlug);
        });
        clearMoodBtn?.classList.remove("hidden");

        try {
            moodMessage.textContent = `Loading "${moodLabel}" titles...`;
            const data = await apiFetch(`/api/movies?mood=${encodeURIComponent(moodSlug)}`);
            const movies = data.movies || [];

            if (movies.length === 0) {
                moodResults.innerHTML = "";
                moodMessage.textContent = `No titles tagged with "${moodLabel}" yet. You can add mood tags in Manage Movies.`;
                return;
            }

            moodMessage.textContent = `${movies.length} "${moodLabel}" title(s) found:`;
            moodResults.innerHTML = movies.map(m => createMovieCardHtml(m)).join("");
        } catch (error) {
            moodResults.innerHTML = "";
            moodMessage.textContent = error.message;
        }
    }

    document.querySelectorAll(".mood-card[data-mood]").forEach(card => {
        card.addEventListener("click", () => {
            const label = card.querySelector("h3")?.textContent || card.dataset.mood;
            loadMoodMovies(card.dataset.mood, label);
        });
    });

    clearMoodBtn?.addEventListener("click", () => {
        selectedMood = "";
        document.querySelectorAll(".mood-card").forEach(c => c.classList.remove("active-mood"));
        if (moodMessage) moodMessage.textContent = "";
        if (moodResults) moodResults.innerHTML = "";
        clearMoodBtn.classList.add("hidden");
    });

    async function initHomepage() {
        await refreshMyListIds();

        try {
            const data = await apiFetch("/api/movies");
            allActiveMovies = data.movies || [];

            const flaggedFeatured = allActiveMovies.filter(m => m.featured);
            featuredMovies = flaggedFeatured.length > 0 ? flaggedFeatured : allActiveMovies.slice(0, 4);

            renderHeroSlide(0);
            populateYearFilter(allActiveMovies);
            renderTrendingSections(allActiveMovies);
            await applyCatalogFilters();
        } catch (error) {
            console.error("Failed to initialize catalog:", error);
            if (heroTitle) heroTitle.textContent = "Backend Unavailable";
            if (heroDescription) heroDescription.textContent = "Please start the Streamora backend server to load movies.";
            const backendMessage = document.getElementById("backendMessage");
            if (backendMessage) backendMessage.textContent = "Unable to connect to Streamora API.";
        }

        await loadContinueWatching();
    }

    initHomepage();
}

// =========================
// MOVIE DETAILS PAGE & OFFICIAL TRAILER
// =========================

const detailsMain = document.getElementById("detailsMain");

if (detailsMain) {
    let detailsMovie = null;
    let trailerYtPlayer = null;

    const params = new URLSearchParams(window.location.search);
    const movieId = params.get("id");
    const movieTitleParam = params.get("title");

    const posterBox = document.getElementById("detailsPosterBox");
    const badgeEl = document.getElementById("detailsBadge");
    const titleEl = document.getElementById("detailsTitle");
    const metaEl = document.getElementById("detailsMeta");
    const ratingEl = document.getElementById("detailsRating");
    const descEl = document.getElementById("detailsDescription");
    const genreEl = document.getElementById("detailsGenre");
    const langEl = document.getElementById("detailsLanguage");
    const castRow = document.getElementById("detailsCastRow");
    const castEl = document.getElementById("detailsCast");
    const moodsRow = document.getElementById("detailsMoodsRow");
    const moodsEl = document.getElementById("detailsMoods");
    const watchBtn = document.getElementById("detailsWatchBtn");
    const myListBtn = document.getElementById("myListButton");
    const watchTrailerBtn = document.getElementById("watchTrailerBtn");
    const statusMsg = document.getElementById("detailsStatusMessage");

    const trailerSection = document.getElementById("trailerSection");
    const trailerContainer = document.getElementById("trailerPlayerContainer");
    const trailerNotice = document.getElementById("trailerNotice");
    const closeTrailerBtn = document.getElementById("closeTrailerBtn");

    function loadYouTubeApi() {
        return new Promise((resolve, reject) => {
            if (window.YT && typeof window.YT.Player === "function") {
                resolve(window.YT);
                return;
            }
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = () => {
                if (typeof prev === "function") prev();
                resolve(window.YT);
            };
            if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
                const s = document.createElement("script");
                s.src = "https://www.youtube.com/iframe_api";
                s.onerror = () => reject(new Error("Could not load YouTube IFrame API."));
                document.head.appendChild(s);
            }
        });
    }

    closeTrailerBtn?.addEventListener("click", () => {
        if (trailerYtPlayer && typeof trailerYtPlayer.destroy === "function") {
            trailerYtPlayer.destroy();
            trailerYtPlayer = null;
        }
        trailerContainer.innerHTML = "";
        trailerSection.classList.add("hidden");
    });

    watchTrailerBtn?.addEventListener("click", async () => {
        if (!detailsMovie) return;
        trailerSection.classList.remove("hidden");
        trailerSection.scrollIntoView({ behavior: "smooth", block: "nearest" });

        const trailerId = detailsMovie.youtubeTrailerId || extractYouTubeId(detailsMovie.trailerUrl);
        if (!trailerId) {
            trailerContainer.innerHTML = "";
            trailerNotice.textContent = "Official trailer is not available for this title yet.";
            return;
        }

        trailerNotice.textContent = "Loading official trailer...";
        trailerContainer.innerHTML = `<div id="trailerYtHost"></div>`;

        try {
            const YT = await loadYouTubeApi();
            if (trailerYtPlayer && typeof trailerYtPlayer.destroy === "function") {
                trailerYtPlayer.destroy();
            }
            trailerYtPlayer = new YT.Player("trailerYtHost", {
                videoId: trailerId,
                playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
                events: {
                    onReady: () => {
                        trailerNotice.textContent = "Official YouTube trailer loaded.";
                    },
                    onError: event => {
                        const msg = [101, 150].includes(event.data)
                            ? "Official trailer embedding is disabled by the video owner on YouTube."
                            : "This official trailer could not be played.";
                        trailerNotice.textContent = msg;
                    }
                }
            });
        } catch (error) {
            trailerNotice.textContent = error.message;
        }
    });

    async function initDetailsPage() {
        if (!movieId && !movieTitleParam) {
            titleEl.textContent = "No Movie Selected";
            descEl.textContent = "Return to the homepage and click any movie or web series card.";
            watchBtn.disabled = true;
            myListBtn.disabled = true;
            watchTrailerBtn.disabled = true;
            return;
        }

        await refreshMyListIds();

        try {
            if (movieId) {
                const data = await apiFetch(`/api/movies/${encodeURIComponent(movieId)}`);
                detailsMovie = data.movie;
            } else {
                const data = await apiFetch(`/api/movies/search?title=${encodeURIComponent(movieTitleParam)}`);
                detailsMovie = (data.movies || []).find(
                    m => m.title.toLowerCase() === movieTitleParam.trim().toLowerCase()
                ) || (data.movies || [])[0] || null;
            }

            if (!detailsMovie) {
                titleEl.textContent = "Title Not Found";
                descEl.textContent = "This movie or web series is unavailable or inactive.";
                return;
            }

            document.title = `${detailsMovie.title} - Streamora`;
            titleEl.textContent = detailsMovie.title;
            descEl.textContent = detailsMovie.description || "No description provided.";
            genreEl.textContent = detailsMovie.genre || "—";
            langEl.textContent = detailsMovie.language || "English";

            if (detailsMovie.trending || detailsMovie.featured) {
                badgeEl.textContent = detailsMovie.featured ? "🔥 Featured" : "🔥 Trending";
                badgeEl.classList.remove("hidden");
            }

            const metaItems = [
                detailsMovie.type === "series" ? "Web Series" : "Movie",
                detailsMovie.year,
                detailsMovie.duration,
                detailsMovie.ageRating,
                detailsMovie.quality
            ].filter(Boolean);
            metaEl.innerHTML = metaItems
                .map(x => `<span>${escapeMovieText(x)}</span>`)
                .join("<span>•</span>");

            ratingEl.innerHTML = detailsMovie.rating > 0
                ? `⭐ ${escapeMovieText(detailsMovie.rating.toFixed(1))} <span>/ 10</span>`
                : `⭐ <span>Not Rated</span>`;

            if (detailsMovie.cast) {
                castEl.textContent = detailsMovie.cast;
                castRow.classList.remove("hidden");
            }
            if (detailsMovie.moods && detailsMovie.moods.length > 0) {
                moodsEl.textContent = detailsMovie.moods.join(", ");
                moodsRow.classList.remove("hidden");
            }

            if (detailsMovie.poster) {
                posterBox.innerHTML = `
                    <img src="${escapeMovieText(detailsMovie.poster)}" alt="${escapeMovieText(detailsMovie.title)}"
                        onerror="this.parentElement.innerHTML='<span>${escapeMovieText(detailsMovie.title)}</span>'">
                `;
            } else {
                posterBox.innerHTML = `<span>${escapeMovieText(detailsMovie.title)}</span>`;
            }

            watchBtn.onclick = () => openMovie(detailsMovie._id);

            myListBtn.dataset.mylistId = detailsMovie._id;
            myListBtn.textContent = userMyListIds.has(detailsMovie._id) ? "✓ In My List" : "＋ My List";
            myListBtn.onclick = () => toggleMyList(detailsMovie._id, myListBtn);

            const hasTrailer = Boolean(detailsMovie.youtubeTrailerId || extractYouTubeId(detailsMovie.trailerUrl));
            if (!hasTrailer) {
                watchTrailerBtn.textContent = "🎬 Trailer Unavailable";
            }
        } catch (error) {
            titleEl.textContent = "Failed to Load Details";
            descEl.textContent = error.message;
            if (statusMsg) statusMsg.textContent = "Please make sure the backend server is running.";
        }
    }

    initDetailsPage();
}

// =========================
// MY LIST PAGE
// =========================

const myListContainer = document.getElementById("myListContainer");
const myListMessage = document.getElementById("myListMessage");

if (myListContainer) {
    async function loadMyListPage() {
        if (!getToken()) {
            myListContainer.innerHTML = "";
            if (myListMessage) {
                myListMessage.innerHTML = `Please <a href="login.html" class="view-all">login</a> to view and manage your saved My List.`;
            }
            return;
        }

        try {
            if (myListMessage) myListMessage.textContent = "Loading your saved titles...";
            const data = await apiFetch("/api/my-list");
            const movies = data.movies || [];
            userMyListIds = new Set(movies.map(m => m._id));

            if (movies.length === 0) {
                myListContainer.innerHTML = "";
                if (myListMessage) {
                    myListMessage.innerHTML = `Your My List is empty. <a href="index.html" class="view-all">Browse movies & series →</a>`;
                }
                return;
            }

            if (myListMessage) myListMessage.textContent = `${movies.length} saved title(s)`;
            myListContainer.innerHTML = movies
                .map(movie => createMovieCardHtml(movie, { isMyListPage: true }))
                .join("");
        } catch (error) {
            myListContainer.innerHTML = "";
            if (myListMessage) myListMessage.textContent = error.message;
        }
    }

    loadMyListPage();
}

// =========================
// WATCH HISTORY PAGE
// =========================

const historyContainer = document.getElementById("historyContainer");
const historyMessage = document.getElementById("historyMessage");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

if (historyContainer) {
    async function loadWatchHistoryPage() {
        if (!getToken()) {
            historyContainer.innerHTML = "";
            if (historyMessage) {
                historyMessage.innerHTML = `Please <a href="login.html" class="view-all">login</a> to view your Watch History.`;
            }
            return;
        }

        try {
            if (historyMessage) historyMessage.textContent = "Loading watch history...";
            const data = await apiFetch("/api/history");
            const items = data.items || [];

            if (items.length === 0) {
                historyContainer.innerHTML = "";
                clearHistoryBtn?.classList.add("hidden");
                if (historyMessage) {
                    historyMessage.innerHTML = `No watch history yet. <a href="index.html" class="view-all">Start watching →</a>`;
                }
                return;
            }

            clearHistoryBtn?.classList.remove("hidden");
            if (historyMessage) historyMessage.textContent = `${items.length} watched title(s)`;

            historyContainer.innerHTML = items.map(entry => {
                const m = entry.movie;
                const watchedDate = entry.lastWatchedAt
                    ? new Date(entry.lastWatchedAt).toLocaleString()
                    : "Recently";
                const posterHtml = m.poster
                    ? `<img src="${escapeMovieText(m.poster)}" alt="${escapeMovieText(m.title)}" onerror="this.parentElement.innerHTML='<span>${escapeMovieText(m.title)}</span>'">`
                    : `<span>${escapeMovieText(m.title)}</span>`;

                return `
                    <article class="history-item">
                        <div class="history-thumb" data-action="details" data-id="${escapeMovieText(m._id)}">${posterHtml}</div>
                        <div class="history-info">
                            <h3 data-action="details" data-id="${escapeMovieText(m._id)}" style="cursor:pointer;">${escapeMovieText(m.title)}</h3>
                            <p>${escapeMovieText(m.type === "series" ? "Web Series" : "Movie")} • ${escapeMovieText(String(m.year || ""))} • ${escapeMovieText(m.genre)}</p>
                            <small class="history-date">Last watched: ${escapeMovieText(watchedDate)}</small>
                        </div>
                        <div class="history-actions">
                            <button type="button" class="watch-btn btn-compact" data-action="play" data-id="${escapeMovieText(m._id)}">▶ Watch</button>
                            <button type="button" class="list-btn btn-compact" data-action="details" data-id="${escapeMovieText(m._id)}">Details</button>
                            <button type="button" class="btn-remove-history" data-remove-history="${escapeMovieText(m._id)}">Remove</button>
                        </div>
                    </article>
                `;
            }).join("");
        } catch (error) {
            historyContainer.innerHTML = "";
            if (historyMessage) historyMessage.textContent = error.message;
        }
    }

    historyContainer.addEventListener("click", async event => {
        const removeBtn = event.target.closest("[data-remove-history]");
        if (!removeBtn) return;
        const movieId = removeBtn.dataset.removeHistory;
        try {
            await apiFetch(`/api/history/${movieId}`, { method: "DELETE" });
            await loadWatchHistoryPage();
        } catch (error) {
            if (historyMessage) historyMessage.textContent = error.message;
        }
    });

    clearHistoryBtn?.addEventListener("click", async () => {
        if (!window.confirm("Clear your entire Watch History?")) return;
        try {
            await apiFetch("/api/history", { method: "DELETE" });
            await loadWatchHistoryPage();
        } catch (error) {
            if (historyMessage) historyMessage.textContent = error.message;
        }
    });

    loadWatchHistoryPage();
}
