if (typeof window["music"] !== 'undefined') {
    throw new Error("Dieses Skript wurde bereits geladen.");
}

setPositionState(0, 0);

const COLS = 60;
let count = 0, resizeTimeout = null;
const menuItems = {
    "play": {
        "name": "Play", "icon": () => {
            const playDiv = document.createElement('div');
            playDiv.classList.add("icon");
            playDiv.title = 'Play this song';

            const playIcon = createIconElement('fas fa-play');

            playDiv.append(playIcon);
            return playDiv;
        }, "action": (card) => playAction(card)
    }, "queue": {
        "name": "Add to queue", "icon": () => {
            const addDiv = document.createElement('div');
            addDiv.classList.add("icon");
            addDiv.title = 'Add this song to the queue';

            const listIcon = createIconElement('fas fa-list');
            const plusIcon = createIconElement('fas fa-plus');

            const iconDiv = document.createElement('div');
            iconDiv.classList.add("listAdd");

            iconDiv.append(listIcon, plusIcon);

            const helperDiv = document.createElement('div');
            helperDiv.append(iconDiv);

            addDiv.append(helperDiv);
            return addDiv;
        }, "action": (card) => {
            addSongToPlaylist(card, 0, false, true);
            showNotification("Song added to queue", 3000);
        }
    }, "next": {
        "name": "Play as next", "icon": () => {
            const addDiv = document.createElement("div");
            addDiv.classList.add("icon");
            addDiv.title = "Add this song to the queue";

            const listIcon = createIconElement("fas fa-list");
            const plusIcon = createIconElement("fas fa-play");

            const iconDiv = document.createElement("div");
            iconDiv.classList.add("listAdd");

            iconDiv.append(listIcon, plusIcon);

            const helperDiv = document.createElement("div");
            helperDiv.append(iconDiv);

            addDiv.append(helperDiv);

            return addDiv;
        }, "action": async card => {
            await addSongToPlaylist(card, 0, true, true);

            maintainAudioBuffer();

            showNotification("Song will be played next", 3000);
        }
    }, "share": {
        "name": "Share", "icon": () => {
            const addDiv = document.createElement("div");
            addDiv.classList.add("icon");
            addDiv.title = "Share this song";

            const listIcon = createIconElement("fas fa-share");

            addDiv.append(listIcon);
            return addDiv;
        }, "checkbox": {
            "name": "Start at current time"
        }, "action": (card, item) => {
            let url = pageURL + "#!page=music&s=" + card.dataset.id;

            if (card.querySelector("td:nth-child(2) .content") && playlistID && playlistID.length) {
                url += "&p=" + playlistID;
            }

            const checkbox = item.querySelector("input[type=\"checkbox\"]");

            if (checkbox?.checked && playlist[playIndex]?.["id"] === card.dataset.id && typeof playlist[playIndex]?.["player"] !== "undefined") {
                const time = Math.floor(playlist[playIndex]["player"].getCurrentTime());

                if (time > 0) {
                    url += "&t=" + time;
                }
            }

            const nameElement = card.querySelector(".name") ?? card.querySelector("td:nth-child(2) .content");
            const artistElement = card.querySelector(".artist") ?? card.querySelector("td:nth-child(3) .content");

            const title = "Share " + nameElement.textContent + " by " + artistElement.textContent;
            const text = "Check out " + nameElement.textContent + " by " + artistElement.textContent + " on BERNARDO.FM!";

            navigator.share({title: title, text: text, url: url});
        }
    }, "delete": {
        "name": "Remove from queue", "icon": () => {
            const addDiv = document.createElement("div");
            addDiv.classList.add("icon", "listAdd");
            addDiv.title = "Remove this song from the queue";

            const listIcon = createIconElement("fas fa-list");
            const crossIcon = createIconElement("fas fa-times");

            const iconDiv = document.createElement("div");
            iconDiv.classList.add("listAdd");

            iconDiv.append(listIcon, crossIcon);

            const helperDiv = document.createElement("div");
            helperDiv.append(iconDiv);

            addDiv.append(helperDiv);

            return addDiv;
        }, "action": async card => {
            if (changedQueue || !card.isConnected) return;

            const index = card.rowIndex - 1;

            if (!playlist[index]) return;

            const sameIndex = index === playIndex;

            const removedSong = playlist[index];

            if (typeof removedSong["player"] !== "undefined") {
                removedSong["player"].stop();
                removedSong["player"].clear();
            }

            playlist.splice(index, 1);
            playlist = generateNumericalOrder(playlist);

            if (!playlist.length) {
                playIndex = 0;
                playPauseButton("pause");

                const playerHTML = document.getElementById("player");
                playerHTML.style.display = "none";

                card.closest("tr").remove();

                return;
            }

            if (sameIndex) {
                if (index >= playlist.length) {
                    playIndex = playlist.length - 1;
                } else {
                    playIndex = index;
                }

                updateSongData();

                if (!timeIsPlayable(playIndex, 0)) {
                    playPauseButton("load");
                    bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET);
                } else {
                    play();
                }
            } else if (index < playIndex) {
                playIndex--;
            }

            card.closest("tr").remove();

            const queueView = document.getElementById("queueView");
            const queue = queueView.querySelector("#queue");

            queue.style.right = queue.scrollHeight > queue.clientHeight ? "-10px" : "0";
        }
    }
};


// TODO: Kommentar ergänzen
async function playAction(card) {
    if (!card.dataset.id) {
        return;
    }

    playlistID = null;

    clearSongs();

    await addSongToPlaylist(card, 0, false, false, true);

    playPauseButton("load");
    bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET);
}

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Findet heraus welches Lied abgespielt werden soll
 * Spielt das Lied ab
 */
bindEvent("click", "#queueView tr[data-id]", function () {
    if (changedQueue) return;

    const index = this.rowIndex - 1;

    if (!playlist[index]) return;

    stopSongs();
    playPauseButton("load");

    playIndex = index;

    if (!timeIsPlayable(playIndex, 0)) {
        bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET);
    } else {
        play();
    }
});

/*
 * Funktion: Diverse Funktionen
 * Autor: Bernardo de Oliveira
 *
 * Diverse Funktionen welche durch Benutzereingaben ausgelöst werden
 */
bindEvent("click", ".card", function () {
    playAction(this.closest(".card"));
});
bindEvent("contextmenu", ".card", function (e) {
    e.preventDefault();
    if (!isTouchScreen()) {
        showContext(e, this.closest(".card"), ["play", "queue", "next", "share"]);
    }
});
bindEvent("touchstart", ".card", function (e) {
    if (isTouchScreen()) {
        contextTimeout = setTimeout(() => {
            showContext(e, this.closest(".card"), ["play", "queue", "next", "share"]);
        }, defaultDelay);
    }
});
bindEvent("contextmenu", "#queueView tr[data-id]", function (e) {
    e.preventDefault();
    if (!isTouchScreen()) {
        showContext(e, this, ["delete", "share"]);
    }
});
bindEvent("touchstart", "#queueView tr[data-id]", function (e) {
    if (isTouchScreen()) {
        contextTimeout = setTimeout(() => {
            showContext(e, this, ["delete", "share"]);
        }, defaultDelay);
    }
});
bindEvent("touchend", ".card, #queueView tr[data-id]", function () {
    if (isTouchScreen()) {
        clearTimeout(contextTimeout);
    }
});
bindEvent("touchmove", ".card, #queueView tr[data-id]", function () {
    if (isTouchScreen()) {
        clearTimeout(contextTimeout);
    }
});

bindEvent("touchcancel", ".card, #queueView tr[data-id]", function () {
    clearTimeout(contextTimeout);
});

let suppressContextClick = false;
let contextRequest = 0;
let contextOpening = false;

// Eine neue Benutzereingabe hebt die Klicksperre auf.
document.addEventListener("pointerdown", () => {
    suppressContextClick = false;
}, true);

/*
 * Schliesst das Kontextmenü und verwirft ausstehende Anfragen.
 */
function closeContext() {
    contextRequest++;
    contextOpening = false;

    const contextMenu = document.getElementById("contextMenu");

    if (contextMenu) {
        contextMenu.style.display = "none";
        contextMenu.innerHTML = "";
    }
}

/*
 * Verarbeitet Klicks bei geöffnetem Kontextmenü.
 */
function hideContext(e) {
    const contextMenu = document.getElementById("contextMenu");

    // Unterdrückt den Klick nach einem langen Drücken.
    if (suppressContextClick) {
        suppressContextClick = false;

        e.preventDefault();
        e.stopImmediatePropagation();

        return;
    }

    if (!contextMenu) {
        return;
    }

    if (contextMenu.style.display !== "block" && !contextOpening) {
        return;
    }

    // Rechtsklicks werden nicht abgefangen.
    if (e.button !== 0) {
        return;
    }

    // Aktionen innerhalb des Kontextmenüs bleiben erlaubt.
    if (contextMenu.contains(e.target)) {
        return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    closeContext();
}

document.addEventListener("click", hideContext, true);

async function showContext(e, card, items) {
    // Unterdrückt das nachfolgende Klickereignis bei langem Drücken.
    if (e.type === "touchstart") {
        suppressContextClick = true;
    }

    closeContext();

    const request = contextRequest;
    contextOpening = true;

    const contextMenu = document.getElementById("contextMenu");
    if (!isTouchScreen()) {
        const computedStyle = window.getComputedStyle(contextMenu);
        const contextPadding = Number(computedStyle.padding.replace("px", "")) * 2;
        const contextWidth = Number(computedStyle.maxWidth.replace("px", "")) + contextPadding;
        const coords = [e.clientX, e.clientY];

        if (width - e.clientX > contextWidth) {
            contextMenu.style.left = coords[0] - 10 + "px";
            contextMenu.style.top = coords[1] - 10 + "px";
        } else {
            contextMenu.style.left = width - contextWidth + 10 + "px";
            contextMenu.style.top = coords[1] - 10 + "px";
        }
    }

    let data;

    try {
        data = await httpGetJSON(pageURL + "system/song/" + card.dataset.id + "/single");
    } catch (error) {
        if (request === contextRequest) {
            closeContext();
        }

        console.error(error);
        return;
    }

    // Veraltete Anfragen dürfen das Kontextmenü nicht überschreiben.
    if (request !== contextRequest) {
        return;
    }

    contextOpening = false;
    const marquee = document.createElement("div");
    marquee.classList.add("marquee");

    const nameElement = card.querySelector(".name") ?? card.querySelector("td:nth-child(2) .content");
    const songName = document.createElement("div");
    songName.classList.add("songName");
    songName.textContent = nameElement.textContent;
    marquee.append(songName);

    const artistElement = card.querySelector(".artist") ?? card.querySelector("td:nth-child(3) .content");
    const songArtist = document.createElement("div");
    songArtist.classList.add("songArtist");
    songArtist.textContent = artistElement.textContent;

    if (typeof data["count"] !== "undefined") {
        songArtist.textContent += " • " + data["count"] + " Tracks";
    }

    const row = document.createElement("div");
    row.classList.add("row");
    row.append(marquee, songArtist);

    const cover = document.createElement("div");
    cover.classList.add("cover");
    if (typeof data["cover"] !== "undefined") {
        cover.style.backgroundImage = "url('" + data["cover"] + "?size=64" + "')";
    } else {
        const coverElement = card.querySelector(".cover");
        cover.style.backgroundImage = coverElement.style.backgroundImage;
        cover.style.backgroundSize = "64px";
    }

    const songInfo = document.createElement("div");
    songInfo.classList.add("songInfo");
    songInfo.append(cover, row);

    contextMenu.appendChild(songInfo);
    const divider = document.createElement("div");
    divider.classList.add("divider");

    contextMenu.appendChild(divider);

    const menu = document.createElement("div");
    menu.classList.add("menu");

    for (let menuItem of items) {
        menuItem = menuItems[menuItem];

        const item = document.createElement("div");
        item.classList.add("item");

        const text = document.createElement("span");
        text.classList.add("label");
        text.textContent = menuItem["name"];

        item.append(menuItem["icon"](), text);
        if (typeof menuItem["checkbox"] !== "undefined" && playlist[playIndex]?.["id"] === card.dataset.id) {
            const label = document.createElement("label");
            label.classList.add("checkbox");

            const checkbox = document.createElement("input");
            checkbox.classList.add("time-start");
            checkbox.type = "checkbox";

            const checkboxText = document.createElement("span");
            checkboxText.textContent = menuItem["checkbox"]["name"];

            label.append(checkbox, checkboxText);
            item.append(label);

            label.addEventListener("click", event => {
                event.stopPropagation();
            });
        }

        item.addEventListener("click", event => {
            if (event.target.closest("label.checkbox")) {
                return;
            }

            event.stopPropagation();

            menuItem["action"](card, item);

            closeContext();
        });

        menu.appendChild(item);
    }

    contextMenu.appendChild(menu);
    contextMenu.style.display = "block";

    setTimeout(() => {
        const computedStyle = window.getComputedStyle(songName);
        const textWidth = getTextWidth(songName.textContent, computedStyle.font, computedStyle.fontSize) + 20;

        if (textWidth >= marquee.offsetWidth) {
            marquee.classList.add("scrolling");
        }
    }, defaultDelay);
}

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Generiert und zeigt die Wiedergabeliste
 */
bindEvent("click", "[data-angle='down']", function () {
    const queueView = document.getElementById("queueView"), navbar = document.getElementById("navbar"),
        html = document.getElementsByTagName("html")[0], body = document.getElementsByTagName("body")[0];

    lastScroll = Math.max(html.scrollTop, body.scrollTop);

    this.setAttribute("data-angle", "up");

    navbar.classList.remove("shadow");

    clearTimeout(overflowTimeout);
    overflowTimeout = setTimeout(() => {
        body.style.overflowY = "hidden";
        html.style.overflowY = "hidden";
    }, 200);

    this.animate([{transform: 'rotate(0deg)'}, {transform: 'rotate(-180deg)'}], {
        duration: 200, fill: "forwards"
    });

    if (changedQueue) {
        void refreshQueueView().catch(console.error);
    } else {
        updatePlaying();
    }

    queueView.animateCallback([{top: '100%'}, {top: '60px'}], {
        duration: 200, fill: "forwards"
    }, function() {
        queueView.classList.add("show");
    });
});

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Versteckt die Wiedergabeliste
 */
bindEvent("click", "[data-angle='up']", function () {
    let navbar = document.getElementById("navbar");

    hidePlaylist();
    clearURL();

    if (window.scrollY !== 0) {
        navbar.classList.add("shadow");
    }
});

bindEvent("click", "#playingCover", function (event) {
    clearTimeout(playTimeout);

    // Ein Doppeltipp löst auf Touch-Geräten ebenfalls Klickereignisse aus. Lass niemals zu,
    // dass deren verzögerte Einzeltipp-Aktion einen Suchvorgang unterbricht, der noch geladen wird.
    if (Date.now() < ignoreCoverClickUntil) {
        return;
    }

    playTimeout = setTimeout(() => {
        const element = event.target.closest(".cover");

        if (!element) {
            return;
        }

        const player = playlist[playIndex]?.["player"];
        if (!player || pendingSeek?.["player"] === player) {
            return;
        }

        if (player.isPlaying()) {
            pauseSong();
        } else {
            play();
        }
    }, 300);
});

let lastTap = 0;
let ignoreCoverClickUntil = 0;

bindEvent("touchstart", "#playingCover", function (event) {
    const currentTime = new Date().getTime();
    const tapLength = currentTime - lastTap;

    clearTimeout(playTimeout);

    if (tapLength < 300 && tapLength > 0) {
        ignoreCoverClickUntil = currentTime + 650;

        const touch = event.touches[0];
        const element = event.target.closest("#playingCover");
        const rect = element.getBoundingClientRect();
        const isRight = touch.clientX > rect.left + rect.width / 2;

        // Doppeltippen
        seek(isRight ? 10 : -10);
    }

    lastTap = currentTime;
});

bindEvent("dblclick", "#playingCover", function (event) {
    if (isTouchScreen()) {
        return;
    }

    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    const element = event.target.closest("#playingCover");
    const rect = element.getBoundingClientRect();
    const isRight = event.clientX > rect.left + rect.width / 2;

    // Doppelklick
    seek(isRight ? 10 : -10);
});

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Mischt die Playlist durch und aktualisiert die Playlist-Ansicht
 */
let lastShuffleNotification = -Infinity;
let shuffleRenderTimeout = null;

bindEvent("click", ".fa-random", function () {
    const currentSong = playlist[playIndex];

    if (!currentSong || playlist.length < 2) return;

    const shuffled = playlist.slice();

    shuffled.splice(playIndex, 1);

    // Fisher-Yates shuffle
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    playlist = [currentSong, ...shuffled];
    playIndex = 0;

    changedQueue = true;

    clearTimeout(shuffleRenderTimeout);

    if (document.querySelector("#player [data-angle=\"up\"]")) {
        shuffleRenderTimeout = setTimeout(() => {
            if (
                changedQueue
                && document.querySelector("#player [data-angle=\"up\"]")
            ) {
                void refreshQueueView().catch(console.error);
            }
        }, 100);
    }

    const now = performance.now();

    if (now - lastShuffleNotification >= 2000) {
        lastShuffleNotification = now;

        showNotification("Playlist has been shuffled", 2000);
    }
});

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Scrollt am PC vorwärts binnen der Musikkategorie
 * Löscht den Knopf, wenn das Ende erreicht wird
 */
bindEvent("click", ".scrollForward", function () {
    let element = this, categoryView = element.nextElementSibling;
    let parentDiv = element.parentElement;


    prev(element).style.display = "flex";
    categoryView.scrollBy({left: parentDiv.getBoundingClientRect().width - 200, top: 0, behavior: 'smooth'});

    setTimeout(function () {
        let scrolled = Math.round(100 * categoryView.scrollLeft / (categoryView.scrollWidth - categoryView.clientWidth));
        if (scrolled === 100) {
            element.style.display = "none";
            categoryView.parentElement.classList.remove("right-shaodw");
        }
    }, defaultDelay);
});

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Scrollt am PC rückwärts binnen der Musikkategorie
 * Löscht den Knopf, wenn das Ende erreicht wird
 */
bindEvent("click", ".scrollBack", function () {
    let element = this, categoryView = element.nextElementSibling.nextElementSibling;
    let parentDiv = element.parentElement;

    element.nextElementSibling.style.display = "flex";
    categoryView.scrollBy({left: -(parentDiv.getBoundingClientRect().width - 200), top: 0, behavior: 'smooth'});

    setTimeout(function () {
        let scrolled = Math.round(100 * categoryView.scrollLeft / (categoryView.scrollWidth - categoryView.clientWidth));
        if (scrolled === 0) {
            element.style.display = "none";
            categoryView.parentElement.classList.remove("left-shadow");
        }
    }, defaultDelay);
});

/*
 * Funktion: Anonym
 * Autor: Bernardo de Oliveira
 *
 * Bei einer Veränderung der Grösse wird die Seite neu generiert
 * Dazu da damit genug viele Lieder angezeigt werden
 */
window.addEventListener("resize", function () {
    // TODO: Nur bei Bedarf weitere Songs herunterladen
    let newWidth = getWidth();
    if (width !== newWidth) {
        width = newWidth;

        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(function () {
            if (getGetParameter(location.href, "page") === "music") {
                loadPage();

                if (typeof playlist[playIndex] !== "undefined") {
                    updateSongData();
                }
            }
        }, 200);
    }
});

/*
 * Funktion: music
 * Autor: Bernardo de Oliveira
 *
 * Lädt die Musik Seite und rendert alle notwendigen Dinge
 */
window["music"] = async () => {    /*
     * Author: Bernardo de Oliveira
     *
     * Die Lautstärke wird in einem Cookie gespeichert
     * Hier wird dieser ausgelesen und gesetzt
     * Nur wenn der Ton nicht auf Stumm war
     */
    if (getCookie("muted") !== "true") {
        let vol = getCookie("volume");
        if (vol === "") {
            vol = 0.5;
        }
        volume = Number(vol);
    }

    /*
     * Author: Bernardo de Oliveira
     *
     * Setzt den je nach Lautstärke das richtige Icon und den richtigen Wert (UI)
     */
    let volumeSlider = document.getElementsByClassName("volume")[0].querySelector(".volumeSlider");;
    volumeSlider.value = volume * 100;

    setVolumeIcon(prev(volumeSlider.closest(".volumeBackground")), volumeSlider);

    /*
     * Author: Bernardo de Oliveira
     *
     * Geht alle Elemente mit einem data-url Attribut durch und lädt die Informationen herunter
     * Zum Link wird noch eine Suche hinzugefügt, wenn vorhanden
     *
     * Je nach Ansicht wird diese generiert
     */
    let objects = document.querySelectorAll("[data-url]"), search = document.querySelector("#search input");
    for (let object of objects) {
        let data = {};
        count = Math.round(getWidth() / 160) + 2;

        if (search.value !== "") {
            data = await httpGetJSON(object.dataset.url + "/" + search.value + "/" + count);

            let div = document.createElement("div");
            div.classList.add("searchterm");

            let h3 = document.createElement("h3");
            h3.textContent = "Search results for '" + search.value + "'";

            div.appendChild(h3);

            object.parentNode.insertBefore(div, object);
        } else {
            data = await httpGetJSON(object.dataset.url + "/" + count);
        }


        if (data && Object.keys(data).length > 0) {
            let cover = "", coverCols = COLS;
            if (typeof data["cover"] !== 'undefined' && typeof data["coverCols"] !== 'undefined') {
                cover = data["cover"];
                coverCols = data["coverCols"];

                data = removeFromObject(data, "cover", false);
                data = removeFromObject(data, "coverCols", false);
            }

            let gridView = document.createElement("div");
            gridView.classList.add("songGrid");

            for (let category in data) {
                let songs = data[category], title = document.createElement("h2");

                title.textContent = category;
                gridView.appendChild(title);

                let div = document.createElement("div"), categoryView = document.createElement("div");
                categoryView.classList.add("songCategory");

                div.setAttribute("data-page", "1");
                div.setAttribute("data-url", object.dataset.url);

                if (songs.length === count) {
                    div.setAttribute("data-load", String(1));
                }

                let fetching = false;
                /*
                 * Funktion: handler()
                 * Author: Bernardo de Oliveira
                 * Argumente:
                 *  e: (Event) Das jetzige Event
                 *
                 * Lädt neue Lieder nach, sobald mehr 60% gescrollt wurde
                 * Wenn kein Touchgerät, dann werden die Knöpfe je nach Scroll-Position angepasst
                 */
                div.addEventListener("scroll", async function handler(e) {
                    if (fetching) {
                        return;
                    }

                    const element = e.target;
                    const rects = element.getBoundingClientRect();

                    const scrollRight = element.scrollWidth - (element.scrollLeft + rects.width);
                    const currentPage = Number(element.dataset.page);

                    if (scrollRight < 400) {
                        fetching = true;

                        const search = document.querySelector("#search input");
                        const catPage = currentPage + 1;
                        const catCategory = prev(element.parentElement).textContent;

                        let data;
                        if (search.value !== "") {
                            data = await httpGetJSON(element.dataset.url + "/" + search.value + "/" + catCategory + "/" + catPage + "/" + count);
                        } else {
                            data = await httpGetJSON(element.dataset.url + "/" + catCategory + "/" + catPage + "/" + count);
                        }

                        let cover = "", coverCols = COLS;
                        if (typeof data["cover"] !== 'undefined' && typeof data["coverCols"] !== 'undefined') {
                            cover = data["cover"];
                            coverCols = data["coverCols"];
                            data = removeFromObject(data, "cover", false);
                            data = removeFromObject(data, "coverCols", false);
                        }

                        if (Object.keys(data).length > 0) {
                            element.setAttribute("data-page", String(catPage));
                            await generateBlockView(data, element.querySelector(".songCategory"), cover, coverCols);

                            element.dispatchEvent(new Event("scroll"));
                        } else {
                            element.removeEventListener("scroll", handler);
                        }

                        fetching = false;
                    }
                });

                div.addEventListener("scroll", function (e) {
                    let element = e.target;
                    let scrolled = Math.round(100 * element.scrollLeft / (element.scrollWidth - element.clientWidth));

                    if (!isTouchScreen()) {
                        let scrollBack = div.parentElement.querySelector(".scrollBack");
                        scrollBack.style.display = (scrolled === 0) ? "none" : "flex";

                        let scrollForward = div.parentElement.querySelector(".scrollForward");
                        scrollForward.style.display = (scrolled === 100) ? "none" : "flex";
                    }

                    if (scrolled === 0) {
                        div.parentElement.classList.remove("left-shadow");
                    } else {
                        div.parentElement.classList.add("left-shadow");
                    }

                    if (scrolled === 100) {
                        div.parentElement.classList.remove("right-shadow");
                    } else {
                        div.parentElement.classList.add("right-shadow");
                    }
                });

                await generateBlockView(songs, categoryView, cover, coverCols);

                let parent = document.createElement("div");

                div.appendChild(categoryView);

                if (!isTouchScreen()) {
                    let scrollBack = document.createElement("div");
                    scrollBack.classList.add("scrollBack");
                    scrollBack.innerHTML = "<i class='fas fa-arrow-left'></i>";
                    parent.appendChild(scrollBack);

                    let scrollForward = document.createElement("div");
                    scrollForward.classList.add("scrollForward");
                    scrollForward.innerHTML = "<i class='fas fa-arrow-right'></i>";
                    parent.appendChild(scrollForward);

                    if (Object.keys(songs).length > count - 3) {
                        scrollForward.style.display = "flex";
                    }
                }

                if (Object.keys(songs).length > count - 3) {
                    parent.classList.add("right-shadow");
                }

                parent.appendChild(div);
                gridView.appendChild(parent);
            }

            if (object.parentNode !== null) {
                object.parentNode.insertBefore(gridView, object);
            }
        } else {
            let div = document.createElement("div");
            div.classList.add("info");

            let span = document.createElement("span");
            span.textContent = "We couldn't find any song with that search term";

            div.appendChild(span);

            if (object.parentNode !== null) {
                object.parentNode.insertBefore(div, object);
            }
        }

        object.remove();
    }

    if (typeof playlist[playIndex] !== "undefined") {
        return;
    }

    /*
     * Funktion: Keine
     * Author: Bernardo de Oliveira
     *
     * Dafür da, damit man ein Lied teilen kann und dieses sofort anfängt zu spielen
     */
    if (hasGetParameter(location.href, "s") || hasGetParameter(location.href, "p")) {
        let songID = getGetParameter(location.href, "s");
        playlistID = getGetParameter(location.href, "p");

        let playlistSongID = null;
        if (playlistID && playlistID.length) {
            playlistSongID = songID;
            songID = playlistID;
        }

        let time = 0;
        if (hasGetParameter(location.href, "t")) {
            time = Number(getGetParameter(location.href, "t"));
        }

        await addSongToPlaylist(null, songID);

        if (playlistSongID && playlistSongID.length) {
            playIndex = playlist.findIndex(song => song.id === playlistSongID);
        }

        if (typeof playlist[playIndex] !== 'undefined' && playlist[playIndex]) {
            const player = document.querySelector("#player");
            player.querySelector("[data-angle]").dispatchEvent(clickEvent);

            playPauseButton("load");
            bufferSong(playIndex, time, AUDIO_BUFFER_TARGET);

            if (time > 0) {
                playlist[playIndex]["player"].setCurrentTime(time, true);
            }
        } else {
            clearURL();
        }
    }
}

/*
 * Funktion: addSongToPlaylist()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  element: (Object) Das Element, welches überprüft werden soll
 *
 * Liest die ID vom Lied aus den Objekt-Eigenschaften aus
 * Lädt die Informationen vom Lied herunter und fügt diese zur Wiedergabenliste hinzu
 */
async function addSongToPlaylist(element, id = 0, next = false, single = false, start = false) {
    let songID = id;
    if (element) {
        songID = element.dataset.id;
        playlistID = Boolean(Number(element.dataset.playlist)) && start ? element.dataset.id : null;
    }

    let url = pageURL + "system/song/" + songID;

    if (single) {
        url = url + "/single";
    }

    let data = await httpGetJSON(url);
    if (!Object.values(data).length) {
        return;
    }

    if (typeof data[0] === "undefined") {
        data = [data];
    } else {
        deleteMultiple(data, ["cover", "name", "count"]);
    }

    const songs = Object.values(data);
    const length = playlist.length;
    if (!next) {
        playlist = [...playlist, ...songs];
    } else {
        playlist = [...playlist.slice(0, playIndex + 1), ...songs, ...playlist.slice(playIndex + 1)]
    }
    changedQueue = true;

    if (document.querySelector("#player [data-angle=\"up\"]")) {
        void refreshQueueView().catch(console.error);
    }

    if (!length && !document.hidden) {
        updateSongData();
    }
}

/*
 * Funktion: generateBlockView()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  songs: (Object) Definiert die Songs in der Kategorie
 *  categoryView: (Object) Definiert die Musikkategorie
 *  cover: (String) Definiert das Sprites Cover, falls vorhanden
 *
 * Generiert aus den Daten -> Cards 
 * Generiert auch Playlist Cards
 */
async function generateBlockView(songs, categoryView, cover, coverCols) {
    const fragment = document.createDocumentFragment();

    for (let arrayID in songs) {
        let song = songs[arrayID];
        let card;

        if (typeof song["coverPosX"] !== "undefined") {
            card = document.createElement('div');
            card.classList.add("songCard", "card");
            card.dataset.id = song.id;
            card.dataset.playlist = Number(typeof song.playlist !== "undefined").toString();

            const darker = document.createElement('div');
            darker.className = 'darker';

            const playButton = document.createElement('div');
            playButton.className = 'playButton';
            playButton.appendChild(createIconElement('fas fa-play'));

            const SRC_TILE = 200;
            const DST_TILE = 160;

            const scale = DST_TILE / SRC_TILE;

            const coverDiv = document.createElement('div');
            coverDiv.className = 'cover';
            coverDiv.style.backgroundImage = `url(${cover})`;
            coverDiv.style.backgroundRepeat = "no-repeat";

            let $cols = Math.min(COLS, coverCols);

            coverDiv.style.backgroundSize = `${$cols * DST_TILE}px auto`;
            coverDiv.style.backgroundPosition = `-${song['coverPosX'] * scale}px -${song['coverPosY'] * scale}px`;

            const nameSpan = document.createElement('span');
            nameSpan.className = 'name';
            nameSpan.dataset.title = song.name;
            nameSpan.textContent = song.name;

            const artistSpan = document.createElement('span');
            artistSpan.className = 'artist';
            artistSpan.dataset.title = song.artist;
            artistSpan.textContent = song.artist;

            card.append(darker, playButton, coverDiv, nameSpan, artistSpan);

            if (typeof song.length !== "undefined") {
                const lengthSpan = document.createElement('span');
                lengthSpan.className = 'length';
                lengthSpan.textContent = song.length;

                card.append(lengthSpan);
            }
        } else {
            let info = await generatePlaylistInfo(song);

            card = document.createElement('div');
            card.classList.add("playlistCard", "card");
            card.dataset.id = song.id;
            card.dataset.playlist = Number(true).toString();

            const darkerDiv = document.createElement('div');
            darkerDiv.className = 'darker';

            const playButton = document.createElement('div');
            playButton.className = 'playButton';
            playButton.appendChild(createIconElement('fas fa-play'));

            const coverDiv = document.createElement('div');
            coverDiv.className = 'cover';
            coverDiv.style.backgroundImage = `url('${info.cover}')`;

            const nameSpan = document.createElement('span');
            nameSpan.className = 'name';
            nameSpan.dataset.title = song.name;
            nameSpan.textContent = song.name;

            const artistSpan = document.createElement('span');
            artistSpan.className = 'artist';
            artistSpan.dataset.title = info.artists;
            artistSpan.textContent = info.artists;

            card.append(darkerDiv, playButton, coverDiv, nameSpan, artistSpan);
        }

        fragment.appendChild(card);
    }

    categoryView.appendChild(fragment);
}

/*
 * Funktion: generateQueueView()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  data: (Object) Die Daten, welche verarbeitet werden sollen
 *  cover: (String) Definiert das Sprites Cover, falls vorhanden
 *
 * Generiert eine Tabelle aus den Daten (Table body) und Schlüssel (Table head)
 */
async function generateQueueView(data, cover) {
    let table = document.createElement("table");
    table.classList.add("responsive-table");

    const columns = ["Cover", "Name", "Artist", "Length"];
    table.appendChild(generateTableHead(columns));
    table.appendChild(await generateTableBody(data, columns, null, cover));
    return table;
}