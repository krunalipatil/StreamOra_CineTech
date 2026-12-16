
// SEARCH FUNCTION


const searchInput = document.getElementById("searchInput");
const searchMessage = document.getElementById("searchMessage");

if (searchInput) {

    searchInput.addEventListener("input", function () {

        const searchText = this.value.toLowerCase().trim();
        const movieCards = document.querySelectorAll(".movie-card");

        let visibleCards = 0;

        movieCards.forEach(function (card) {

            const title = card.querySelector("h3").textContent.toLowerCase();
            const details = card.querySelector("p").textContent.toLowerCase();

            if (
                title.includes(searchText) ||
                details.includes(searchText)
            ) {
                card.style.display = "";
                visibleCards++;
            } else {
                card.style.display = "none";
            }

        });

        if (searchText === "") {
            searchMessage.textContent = "";
        } 
        else if (visibleCards === 0) {
            searchMessage.textContent =
                `No results found for "${this.value}"`;
        } 
        else {
            searchMessage.textContent =
                `${visibleCards} result(s) found`;
        }

    });

}

// MY LIST BUTTON

const myListButton = document.getElementById("myListButton");

if (myListButton) {

    const movieAdded = localStorage.getItem("theBatman");

    if (movieAdded === "true") {
        myListButton.textContent = "✓ Added";
    }

    myListButton.addEventListener("click", function () {

        if (localStorage.getItem("theBatman") === "true") {

            localStorage.removeItem("theBatman");
            this.textContent = "＋ My List";

        } else {

            localStorage.setItem("theBatman", "true");
            this.textContent = "✓ Added";

        }

    });
}


const myListContainer = document.getElementById("myListContainer");

if (myListContainer) {

    const movieAdded = localStorage.getItem("theBatman");

    if (movieAdded === "true") {

        myListContainer.innerHTML = `
            <div class="movie-card">
                <div class="poster poster-1">
                    <span class="quality">HD</span>

                    <button class="play-overlay">
                        ▶
                    </button>
                </div>

                <div class="movie-info">

                    <h3>The Batman</h3>

                    <p>2022 • Action</p>

                    <div class="rating">
                        ⭐ 4.8
                        <span>/ 5</span>
                    </div>

                </div>
            </div>
        `;

    } else {

        myListContainer.innerHTML = `
            <p class="empty-list">
                Your My List is empty 🔖
            </p>
        `;

    }
}

// =========================
// LOGIN FUNCTION
// =========================

const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

if (loginForm) {
    loginForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const email = loginForm.querySelector('input[type="email"]').value;
        const password = loginForm.querySelector('input[type="password"]').value;

        if (email && password) {
            loginMessage.textContent = "✓ Login successful! Welcome to Streamora.";

            loginMessage.style.color = "#8b5cf6";
            loginMessage.style.marginTop = "15px";

            setTimeout(function () {
                window.location.href = "index.html";
            }, 1500);
        }
    });
}