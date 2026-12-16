const API_URL =
    window.location.origin.startsWith("http") && window.location.port === "5000"
        ? window.location.origin
        : "http://localhost:5000";

const homeLink = document.getElementById("homeLink");
if (homeLink && window.location.port === "5000") {
    homeLink.href = "/frontend/index.html";
}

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
    if (!trimmed) return { empty: true, valid: true, videoId: null };
    if (YOUTUBE_ID_REGEX.test(trimmed)) return { empty: false, valid: true, videoId: trimmed };
    try {
        const u = new URL(trimmed);
        if (!["http:", "https:"].includes(u.protocol)) return { empty: false, valid: false, videoId: null };
        const host = u.hostname.toLowerCase();
        if (!ALLOWED_YT_HOSTS.has(host)) return { empty: false, valid: false, videoId: null };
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
        return id && YOUTUBE_ID_REGEX.test(id)
            ? { empty: false, valid: true, videoId: id }
            : { empty: false, valid: false, videoId: null };
    } catch {
        return { empty: false, valid: false, videoId: null };
    }
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[ch]);
}

function getToken() {
    return localStorage.getItem("streamoraToken") || "";
}

function setStatus(el, text, type = "info") {
    if (!el) return;
    el.textContent = text;
    el.className = `status-msg ${type}`;
}

const adminAuthGate = document.getElementById("adminAuthGate");
const adminWorkspace = document.getElementById("adminWorkspace");
const adminUserBadge = document.getElementById("adminUserBadge");
const adminLogoutBtn = document.getElementById("adminLogoutBtn");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminAuthMessage = document.getElementById("adminAuthMessage");

const movieForm = document.getElementById("movieForm");
const formHeading = document.getElementById("formHeading");
const submitMovieBtn = document.getElementById("submitMovieBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");
const formMessage = document.getElementById("formMessage");
const editingMovieId = document.getElementById("editingMovieId");

const catalogList = document.getElementById("catalogList");
const catalogCount = document.getElementById("catalogCount");
const catalogMessage = document.getElementById("catalogMessage");
const adminSearchInput = document.getElementById("adminSearchInput");

let allCatalogMovies = [];

async function apiRequest(path, options = {}) {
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
        throw new Error(data.message || `Request failed (${response.status})`);
    }
    return data;
}

async function checkAdminSession() {
    const token = getToken();
    if (!token) {
        showAuthGate();
        return;
    }

    try {
        const data = await apiRequest("/api/users/me");
        if (data.user.role !== "admin") {
            showAuthGate(`Signed in as ${data.user.email} (role: ${data.user.role}). Admin role required.`);
            return;
        }
        adminAuthGate.classList.add("hidden");
        adminWorkspace.classList.remove("hidden");
        adminUserBadge.textContent = `${data.user.name} (Admin)`;
        adminUserBadge.classList.remove("hidden");
        adminLogoutBtn.classList.remove("hidden");
        await loadAdminCatalog();
    } catch (error) {
        showAuthGate(error.message);
    }
}

function showAuthGate(message = "") {
    adminWorkspace.classList.add("hidden");
    adminAuthGate.classList.remove("hidden");
    adminUserBadge.classList.add("hidden");
    adminLogoutBtn.classList.add("hidden");
    if (message) {
        setStatus(adminAuthMessage, message, "error");
    }
}

adminLoginForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const email = document.getElementById("adminEmail").value.trim();
    const password = document.getElementById("adminPassword").value;

    try {
        setStatus(adminAuthMessage, "Signing in...", "info");
        const data = await apiRequest("/api/users/login", {
            method: "POST",
            body: JSON.stringify({ email, password })
        });
        localStorage.setItem("streamoraToken", data.token);
        localStorage.setItem("streamoraUser", JSON.stringify(data.user));

        if (data.user.role !== "admin") {
            setStatus(
                adminAuthMessage,
                `Signed in as ${data.user.email}, but this account does not have admin privileges.`,
                "error"
            );
            return;
        }

        setStatus(adminAuthMessage, "", "info");
        await checkAdminSession();
    } catch (error) {
        setStatus(adminAuthMessage, error.message, "error");
    }
});

adminLogoutBtn?.addEventListener("click", () => {
    localStorage.removeItem("streamoraToken");
    localStorage.removeItem("streamoraUser");
    showAuthGate("Logged out.");
});

// Live YouTube ID and poster previews
function updateYouTubeHint(inputId, hintId) {
    const inputEl = document.getElementById(inputId);
    const hintEl = document.getElementById(hintId);
    if (!inputEl || !hintEl) return;

    const result = extractYouTubeId(inputEl.value);
    if (result.empty) {
        hintEl.textContent = "";
        hintEl.className = "field-hint";
    } else if (result.valid) {
        hintEl.textContent = `✓ Valid YouTube ID: ${result.videoId}`;
        hintEl.className = "field-hint ok";
    } else {
        hintEl.textContent = "Invalid YouTube URL or 11-character video ID.";
        hintEl.className = "field-hint err";
    }
}

document.getElementById("movieVideoUrl")?.addEventListener("input", () => {
    updateYouTubeHint("movieVideoUrl", "videoIdHint");
});

document.getElementById("movieTrailerUrl")?.addEventListener("input", () => {
    updateYouTubeHint("movieTrailerUrl", "trailerIdHint");
});

const moviePosterInput = document.getElementById("moviePoster");
const posterPreviewBox = document.getElementById("posterPreviewBox");
const posterPreviewImg = document.getElementById("posterPreviewImg");

moviePosterInput?.addEventListener("input", () => {
    const url = moviePosterInput.value.trim();
    if (!url) {
        posterPreviewBox.classList.add("hidden");
        posterPreviewImg.removeAttribute("src");
        return;
    }
    posterPreviewImg.src = url;
    posterPreviewBox.classList.remove("hidden");
});

posterPreviewImg?.addEventListener("error", () => {
    posterPreviewBox.classList.add("hidden");
});

async function loadAdminCatalog() {
    try {
        setStatus(catalogMessage, "Loading catalog...", "info");
        const data = await apiRequest("/api/movies?includeInactive=true");
        allCatalogMovies = data.movies || [];
        renderCatalog();
        setStatus(
            catalogMessage,
            allCatalogMovies.length ? "" : "No movies in database yet. Add your first title on the left.",
            "info"
        );
    } catch (error) {
        setStatus(catalogMessage, error.message, "error");
    }
}

function renderCatalog() {
    const q = (adminSearchInput?.value || "").trim().toLowerCase();
    const filtered = allCatalogMovies.filter(m => {
        if (!q) return true;
        return (
            m.title.toLowerCase().includes(q) ||
            (m.genre || "").toLowerCase().includes(q) ||
            (m.language || "").toLowerCase().includes(q) ||
            (m.type || "").toLowerCase().includes(q)
        );
    });

    catalogCount.textContent = String(filtered.length);

    if (filtered.length === 0) {
        catalogList.innerHTML = `<p class="muted">No matching titles found.</p>`;
        return;
    }

    catalogList.innerHTML = filtered.map(movie => {
        const isActive = movie.active !== false;
        const moodBadges = (movie.moods || []).map(m => `<span class="tag">${escapeHtml(m)}</span>`).join("");
        const posterHtml = movie.poster
            ? `<img src="${escapeHtml(movie.poster)}" alt="${escapeHtml(movie.title)}" onerror="this.parentElement.textContent='${escapeHtml(movie.title)}'">`
            : `<span>${escapeHtml(movie.title)}</span>`;

        return `
            <article class="catalog-item ${isActive ? "" : "inactive"}">
                <div class="catalog-thumb">${posterHtml}</div>
                <div class="catalog-meta">
                    <h3>${escapeHtml(movie.title)}</h3>
                    <p>${escapeHtml(movie.type === "series" ? "Web Series" : "Movie")} • ${escapeHtml(String(movie.year || "N/A"))} • ${escapeHtml(movie.genre)} • ${escapeHtml(movie.language || "English")} • ⭐ ${escapeHtml(String(movie.rating ?? 0))}</p>
                    <div class="tag-row">
                        <span class="tag ${isActive ? "active-tag" : "inactive-tag"}">${isActive ? "Active" : "Inactive"}</span>
                        ${movie.featured ? `<span class="tag featured-tag">Featured</span>` : ""}
                        ${movie.trending ? `<span class="tag featured-tag">Trending</span>` : ""}
                        ${movie.youtubeVideoId ? `<span class="tag">YT Video: ${escapeHtml(movie.youtubeVideoId)}</span>` : `<span class="tag">No YT Video</span>`}
                        ${movie.youtubeTrailerId ? `<span class="tag">Trailer: ${escapeHtml(movie.youtubeTrailerId)}</span>` : ""}
                        ${moodBadges}
                    </div>
                </div>
                <div class="catalog-actions">
                    <button class="btn-secondary btn-sm" type="button" data-action="edit" data-id="${movie._id}">Edit</button>
                    <button class="btn-secondary btn-sm" type="button" data-action="toggle" data-id="${movie._id}">${isActive ? "Deactivate" : "Activate"}</button>
                    <button class="btn-danger btn-sm" type="button" data-action="delete" data-id="${movie._id}">Delete</button>
                </div>
            </article>
        `;
    }).join("");
}

adminSearchInput?.addEventListener("input", renderCatalog);

catalogList?.addEventListener("click", async event => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const movie = allCatalogMovies.find(m => m._id === id);
    if (!movie) return;

    if (action === "edit") {
        startEditMovie(movie);
    } else if (action === "toggle") {
        try {
            const data = await apiRequest(`/api/movies/${id}/status`, {
                method: "PATCH",
                body: JSON.stringify({ active: movie.active === false })
            });
            setStatus(catalogMessage, data.message, "success");
            await loadAdminCatalog();
        } catch (error) {
            setStatus(catalogMessage, error.message, "error");
        }
    } else if (action === "delete") {
        const confirmed = window.confirm(`Delete "${movie.title}" permanently? This also removes it from user lists and history.`);
        if (!confirmed) return;
        try {
            const data = await apiRequest(`/api/movies/${id}`, { method: "DELETE" });
            if (editingMovieId.value === id) resetForm();
            setStatus(catalogMessage, data.message, "success");
            await loadAdminCatalog();
        } catch (error) {
            setStatus(catalogMessage, error.message, "error");
        }
    }
});

function startEditMovie(movie) {
    editingMovieId.value = movie._id;
    formHeading.textContent = `Edit: ${movie.title}`;
    submitMovieBtn.textContent = "Save Changes";
    cancelEditBtn.classList.remove("hidden");

    document.getElementById("movieTitle").value = movie.title || "";
    document.getElementById("movieType").value = movie.type || "movie";
    document.getElementById("movieGenre").value = movie.genre || "";
    document.getElementById("movieLanguage").value = movie.language || "English";
    document.getElementById("movieYear").value = movie.year || "";
    document.getElementById("movieRating").value = movie.rating ?? "";
    document.getElementById("movieQuality").value = movie.quality || "HD";
    document.getElementById("movieDuration").value = movie.duration || "";
    document.getElementById("movieAgeRating").value = movie.ageRating || "";
    document.getElementById("movieCast").value = movie.cast || "";
    document.getElementById("moviePoster").value = movie.poster || "";
    document.getElementById("movieVideoUrl").value = movie.videoUrl || "";
    document.getElementById("movieTrailerUrl").value = movie.trailerUrl || "";
    document.getElementById("movieDescription").value = movie.description || "";
    document.getElementById("movieActive").checked = movie.active !== false;
    document.getElementById("movieFeatured").checked = Boolean(movie.featured);
    document.getElementById("movieTrending").checked = Boolean(movie.trending);

    const moodSet = new Set(movie.moods || []);
    document.querySelectorAll("#moodCheckboxes input[type='checkbox']").forEach(cb => {
        cb.checked = moodSet.has(cb.value);
    });

    updateYouTubeHint("movieVideoUrl", "videoIdHint");
    updateYouTubeHint("movieTrailerUrl", "trailerIdHint");
    moviePosterInput.dispatchEvent(new Event("input"));
    setStatus(formMessage, "Editing existing record.", "info");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
    movieForm.reset();
    editingMovieId.value = "";
    formHeading.textContent = "Add New Movie / Series";
    submitMovieBtn.textContent = "Add Movie";
    cancelEditBtn.classList.add("hidden");
    document.getElementById("movieActive").checked = true;
    posterPreviewBox.classList.add("hidden");
    updateYouTubeHint("movieVideoUrl", "videoIdHint");
    updateYouTubeHint("movieTrailerUrl", "trailerIdHint");
}

cancelEditBtn?.addEventListener("click", () => {
    resetForm();
    setStatus(formMessage, "", "info");
});

movieForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const title = document.getElementById("movieTitle").value.trim();
    const type = document.getElementById("movieType").value;
    const genre = document.getElementById("movieGenre").value.trim();
    const language = document.getElementById("movieLanguage").value.trim();
    const yearRaw = document.getElementById("movieYear").value.trim();
    const ratingRaw = document.getElementById("movieRating").value.trim();
    const videoUrl = document.getElementById("movieVideoUrl").value.trim();
    const trailerUrl = document.getElementById("movieTrailerUrl").value.trim();

    if (!title || !genre || !language || !yearRaw) {
        setStatus(formMessage, "Please fill all required fields (Title, Type, Genre, Language, Year).", "error");
        return;
    }

    const editingId = editingMovieId.value;
    const existing = editingId ? allCatalogMovies.find(m => m._id === editingId) : null;

    if (videoUrl && !(existing && videoUrl === existing.videoUrl)) {
        if (!extractYouTubeId(videoUrl).valid) {
            setStatus(formMessage, "Please enter a valid YouTube Video URL or 11-character video ID.", "error");
            return;
        }
    }

    if (trailerUrl && !extractYouTubeId(trailerUrl).valid) {
        setStatus(formMessage, "Please enter a valid YouTube Trailer URL or 11-character video ID.", "error");
        return;
    }

    const moods = Array.from(document.querySelectorAll("#moodCheckboxes input[type='checkbox']:checked"))
        .map(cb => cb.value);

    const payload = {
        title,
        type,
        genre,
        language,
        year: Number(yearRaw),
        rating: ratingRaw === "" ? 0 : Number(ratingRaw),
        quality: document.getElementById("movieQuality").value,
        duration: document.getElementById("movieDuration").value.trim(),
        ageRating: document.getElementById("movieAgeRating").value.trim(),
        cast: document.getElementById("movieCast").value.trim(),
        poster: document.getElementById("moviePoster").value.trim(),
        videoUrl,
        trailerUrl,
        description: document.getElementById("movieDescription").value.trim(),
        moods,
        active: document.getElementById("movieActive").checked,
        featured: document.getElementById("movieFeatured").checked,
        trending: document.getElementById("movieTrending").checked
    };

    try {
        submitMovieBtn.disabled = true;
        setStatus(formMessage, editingId ? "Saving changes..." : "Adding movie...", "info");

        const data = editingId
            ? await apiRequest(`/api/movies/${editingId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            })
            : await apiRequest("/api/movies", {
                method: "POST",
                body: JSON.stringify(payload)
            });

        setStatus(formMessage, data.message, "success");
        resetForm();
        await loadAdminCatalog();
    } catch (error) {
        setStatus(formMessage, error.message, "error");
    } finally {
        submitMovieBtn.disabled = false;
    }
});

checkAdminSession();
