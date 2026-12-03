let currentHover = null, playIndex = 0, playlist = [], volume = 0, previousVolume = null, repeatMode = 0,
    touched = null, contextTimeout = null, retryTimeout = null, touchTimeout = null, touchedElement = null,
    playTimeout = null,
    changedQueue = false, isRetrying = false, width = getWidth(), height = getHeight() + 100;

let playlistID = null;

let onInfoCallback = null;
let songDataUpdateGeneration = 0;

let lastScroll = 0;
let overflowTimeout = null;

let seekTimeout = null, seekTime = 0, seekDirection = null;
let pendingSeek = null;

const defaultDelay = 500;

let backgroundProcesses = [];
let sliderTimeout = null, searchTimeout = null;
let pageURL = window.location.protocol + '//' + window.location.host + new URL(window.location).pathname;
let page, prevPage, mouseX = 0, mouseY = 0;

let clickEvent = new Event('click', {
    bubbles: true, cancelable: true,
});

const AUDIO_BUFFER_TARGET = 100;
const AUDIO_BUFFER_LOW = 60;
const AUDIO_BUFFER_BEHIND = 45;
const AUDIO_BUFFER_NEXT = 15;
const AUDIO_BUFFER_CHECK_INTERVAL = 1000;
const AUDIO_BUFFER_END_TOLERANCE = 2;
const AUDIO_BUFFER_PRUNE_MIN_DURATION = 10 * 60;

let lastPlayingPlayer = null;

let lastAudioBufferCheck = 0;
const audioBufferRefilling = new WeakSet();

/*
 * Autor: Bernardo de Oliveira
 *
 * Das Design wird in einem Cookie gespeichert
 * Hier wird dieser ausgelesen und das Design angewendet
 */
let theme = getCookie('theme');
if (!theme) {
    theme = 'dark';
}
document.getElementsByTagName("html")[0].setAttribute("data-theme", theme);

// TODO: Comment
HTMLElement.prototype.animateCallback = function (keyframes, options, callback) {
    let animation = this.animate(keyframes, options);

    animation.onfinish = function () {
        callback();
    }
}

// TODO: Comment
function deleteMultiple(object, toDelete) {
    for (const id of toDelete) {
        delete object[id];
    }
}

/*
 * Funktion: onkeydown()
 * Autor: Bernardo de Oliveira
 *
 * Zuweisung von verschiedenen Tasten
 * Somit kann man z.B. die Wiedergabe mit der Leertaste starten/stoppen
 */
document.onkeydown = function (e) {
    let keys = ["K", "Space", "M", "ArrowLeft", "ArrowRight", "J", "L", "R", "S", "ArrowUp", "ArrowDown"];
    let key = e.code.replace("Key", "");

    if (!(document.activeElement instanceof HTMLInputElement) || document.activeElement.id === "timeline") {
        if (keys.includes(key)) {
            e.preventDefault();

            const playerHTML = document.getElementById("player");
            const song = playlist[playIndex];

            if (typeof song === "undefined") {
                return;
            }

            const player = song["player"];
            switch (key) {
                case "R":
                    let repeatButton = playerHTML.querySelector(".repeat");
                    repeatButton.dispatchEvent(clickEvent);

                    break;
                case "S":
                    let shuffleButton = playerHTML.querySelector(".fa-random");
                    shuffleButton.dispatchEvent(clickEvent);

                    break;
                case "K":
                case "Space":
                    if (player.isPlaying()) {
                        pauseSong();
                    } else {
                        play();
                    }
                    break;
                case "M":
                    muteAudio();
                    break;
                case "ArrowLeft":
                    seek(-5);
                    break;
                case "ArrowRight":
                    seek(5);
                    break;
                case "J":
                    seek(-10);
                    break;
                case "L":
                    seek(10);
                    break;
                case "ArrowUp":
                    volume = volume + 0.1;
                    if (volume > 1) {
                        volume = 1;
                    }

                    setVolume(volume);
                    break;
                case "ArrowDown":
                    volume = volume - 0.1
                    if (volume < 0) {
                        volume = 0;
                    }

                    setVolume(volume);
                    break;
            }
        }
    }
};

let seekLabelTimeout = null;

function showSeekLabel(amount, isRight) {
    const label = document.querySelector(isRight ? ".right-label" : ".left-label");
    const oppositeLabel = document.querySelector(isRight ? ".left-label" : ".right-label");

    label.textContent = (amount > 0 ? "+" : "") + amount;
    label.style.opacity = "1";

    oppositeLabel.style.opacity = "0";

    clearTimeout(seekLabelTimeout);

    seekLabelTimeout = setTimeout(() => {
        label.style.opacity = "0";
    }, 600);
}

function seek(value) {
    clearTimeout(seekTimeout);

    const newSeekDirection = value > 0 ? "forwards" : "backwards";
    if (seekDirection !== newSeekDirection) {
        seekTime = 0;
    }

    seekDirection = newSeekDirection;
    seekTime += value;

    showSeekLabel(seekTime, value > 0);

    const song = playlist[playIndex];

    if (typeof song === "undefined") {
        return;
    }

    const player = song["player"];

    onTimelineRelease(player.getCurrentTime() + value);

    seekTimeout = setTimeout(() => {
        seekTime = 0;
    }, 1000);
}

/*
 * Funktion: anonym
 * Autor: Bernardo de Oliveira
 *
 * Speichert beim Bewegen des Mauszeigers die Koordinaten
 */
document.addEventListener("mousemove", (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
});

/*
 * Funktion: bindEvent()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  eventNames: (String) Event-Name z.B. click
 *  selector: (String) Den Element-Selector z.B. die ID oder Klasse usw.
 *  handler: (Object) Die Funktion welche ausgeführt werden soll
 *
 * Ist das Äquivalent zu .on(eventNames, selector, handler) in jQuery
 */
const bindEvent = (eventNames, selectors, handler) => {
    if (typeof eventNames !== 'string' || typeof selectors !== 'string' || typeof handler !== 'function') {
        throw new Error('Invalid arguments: eventNames and selectors must be strings, and handler must be a function.');
    }

    const eventNameArray = eventNames.split(',').map(eventName => eventName.trim());
    const selectorArray = selectors.split(',').map(selector => selector.trim());

    eventNameArray.some(eventName => {
        document.addEventListener(eventName, function (event) {
            selectorArray.some(selector => {
                if (event.target.matches(selector + ', ' + selector + ' *')) {
                    const element = event.target.closest(selector);
                    handler.bind(this);
                    handler.call(element, event);

                    event.stopImmediatePropagation();
                    return true;
                }
            });
        }, false);
    });
};

/*
 * Funktion: prev()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  element: (Object) Das Element welches geprüft werden soll
 *  className: (String) Wenn eine Klasse mitgegeben wird, wird ein Filter angewendet
 *
 * Ist das Äquivalent zu .prev(selector) in jQuery
 */
const prev = (element, className = "") => {
    let prev = element.previousElementSibling;

    if (!className || prev.classList.contains(className)) {
        return prev;
    }
}

/*
 * Funktion: httpGet()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  url: (String) URL von welcher heruntergeladen werden soll
 *
 * Holt sich den Inhalt einer URL und gibt diesen zurück
 */
function httpGet(url) {
    let xmlHttp = new XMLHttpRequest();

    xmlHttp.open("GET", url, false);

    try {
        xmlHttp.withCredentials = new URL("/", url).host === location.host;
    } catch (e) {
        xmlHttp.withCredentials = true;
    }

    try {
        xmlHttp.send();

        if (xmlHttp.getResponseHeader("X-L7-Challenge") === "required") {
            location.reload();
            return "";
        }

        return xmlHttp.responseText;
    } catch (e) {
        return "<body>There was an error performing this request. Please try again later or reloading the page.</body>";
    }
}

async function httpGetJSON(url) {
    const res = await fetch(url, {
        cache: "no-store"
    });

    if (res.headers.get("X-L7-Challenge") === "required") {
        location.reload();
        return null;
    }

    return res.ok ? res.json() : null;
}

/*
 * Funktion: updateSearch()
 * Autor: Bernardo de Oliveira
 *
 * Aktualisiert die Breite des Suchfeldes
 */
function updateSearch() {
    let search = document.getElementById("search").querySelector("input");

    if (search.style.width !== "") {
        setTimeout(function () {
            showSearch(false);
        }, 200);
    }
}

/*
 * Funktion: clearURL()
 * Autor: Bernardo de Oliveira
 *
 * Löscht alle Parameter aus der URL
 */
function clearURL() {
    location.replace(removeGetParameter(location.href, "s"));
    location.replace(removeGetParameter(location.href, "t"));
    location.replace(removeGetParameter(location.href, "p"));
}

/*
 * Funktion: updatePlaying()
 * Autor: Bernardo de Oliveira
 *
 * Sucht das Lied, welches momentan abgespielt wird
 * Fügt eine Animation hinzu
 *
 * Scrollt zum Lied, welches momentan abgespielt wird
 */
function updatePlaying() {
    const queueView = document.getElementById("queueView");

    const song = playlist[playIndex];
    if (!song) return;

    let row = null;

    const table = queueView.querySelector(".responsive-table");
    if (table && !changedQueue) {
        row = table.rows[playIndex + 1];
    }

    if (row && typeof song["player"] !== "undefined") {
        let animation = queueView.querySelector(".lds-facebook");
        const animationRow = animation ? animation.closest("tr") : null;

        if (animationRow !== row) {
            if (animation) {
                animation.remove();
            }

            animation = createElementFromHTML("<div class=\"lds-facebook\"><div></div><div></div><div></div></div>");
            row.querySelector("td").appendChild(animation);
        }

        const divs = row.querySelector(".lds-facebook").querySelectorAll("div");
        if (song["player"].isPlaying()) {
            for (const div of divs) div.style.animationPlayState = "running";
        } else {
            for (const div of divs) div.style.animationPlayState = "paused";
        }

        const queue = queueView.querySelector("#queue");
        const imageStyle = window.getComputedStyle(row.querySelector(".cover"));

        const queueBounding = queue.getBoundingClientRect(), rowBounding = row.getBoundingClientRect();
        const top = rowBounding.height + queueBounding.top;

        const marginTop = Number(imageStyle.marginTop.replace("px", ""));
        const scroll = rowBounding.top - top - (marginTop * 2);

        queue.scrollBy(0, scroll);
        queueView.querySelector("#info").scrollTo(0, 0);
    }

    const angleUp = document.getElementsByClassName("fa-angle-up")[0];

    if (angleUp.getAttribute("data-angle") === "up") {
        location.replace(setGetParameter(location.href, "s", playlist[playIndex]["id"]));

        if (playlistID && playlistID.length) {
            location.replace(setGetParameter(location.href, "p", playlistID));
        }
    }
}

/*
 * Funktion: htmlToElement()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  html: (String) HTML String welcher zu einem Element werden soll
 *
 * Wandelt ein String zu einem HTML Element um und gibt dieses zurück
 */
function htmlToElement(html) {
    let parser = new DOMParser();
    return parser.parseFromString(html, "text/html");
}

/*
 * Funktion: setActiveNavbar()
 * Autor: Bernardo de Oliveira
 *
 * Entfernt alle aktiven Menüpunkte
 * Setzt den korrekten Menüpunkt auf aktiv
 */
function setActiveNavbar() {
    document.querySelectorAll("#navigation li.active").forEach(function (element) {
        element.classList.remove("active");
    });

    document.querySelector("[data-page='" + page + "']").parentElement.classList.add("active");
}

/*
 * Funktion: dataIncludeReplace()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  object: (Object) Definiert das HTML
 *
 * Alle HTML Objekte mit dem Attribut "data-include" sowie "data-replace" werden ausgewählt
 * Gefundene Objekte werden mit einer Schleife geladen
 * In der Schleife wird das Attribut ausgelesen
 *
 * Die ausgelesene Datei wird in das Objekt geladen
 * oder das Objekt wird durch die ausgelesene Datei ersetzt
 */
function dataIncludeReplace(object) {
    let elementsInclude = object.querySelectorAll('[data-include]');
    let elementsReplace = object.querySelectorAll('[data-replace]');


    for (let elementInclude of elementsInclude) {
        let url = elementInclude.getAttribute("data-include");
        let data = htmlToElement(httpGet(url));

        let dataElementsInclude = data.querySelectorAll('[data-include]');
        let dataElementsReplace = data.querySelectorAll('[data-replace]');
        if (dataElementsInclude.length || dataElementsReplace.length) {
            dataIncludeReplace(data);
        }

        elementInclude.innerHTML = data.body.innerHTML;
        elementInclude.removeAttribute("data-include");
    }

    for (let elementReplace of elementsReplace) {
        let url = elementReplace.getAttribute("data-replace");
        let data = htmlToElement(httpGet(url));

        let dataElementsInclude = data.querySelectorAll('[data-include]');
        let dataElementsReplace = data.querySelectorAll('[data-replace]');
        if (dataElementsInclude.length || dataElementsReplace.length) {
            dataIncludeReplace(data);
        }

        elementReplace.outerHTML = data.body.innerHTML;
    }
}

/*
 * Funktion: tryParseJSON()
 * Autor: Matt H. [https://stackoverflow.com/questions/3710204/how-to-check-if-a-string-is-a-valid-json-string-in-javascript-without-using-try]
 * Argumente:
 *  jsonString: (String) JSON String welcher auf Gültigkeit überprüft wird
 *
 * Überprüft ob der mitgegebene JSON String gültig ist, sowie ob dieser ein Inhalt besitzt
 * Gibt dieses Objekt zurück, sonst false
 */
function tryParseJSON(jsonString) {
    try {
        let o = JSON.parse(jsonString);

        if (o && typeof o === "object") {
            return o;
        }
    } catch (e) {
    }

    return false;
}

/*
 * Funktion: showConfirmation()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  title: (String) Definiert den Titel der Benachrichtigung
 *  message: (String) Definiert die Nachricht in der Benachrichtigung
 *
 * Zeigt eine Bestätigungsanfrage welche akzeptiert oder abgelehnt werden kann
 * Gibt die Antwort zurück
 */
function showConfirmation(title, message, acceptCallback = () => {
}, cancelCallback = () => {
}) {
    const html = document.getElementsByTagName("html")[0];
    const body = document.getElementsByTagName("body")[0];
    const transparent = document.getElementById('transparent');
    const confirmation = document.getElementById("confirmation");
    const titleElement = confirmation.querySelector(".title");
    const messageElement = confirmation.querySelector(".message");

    const okButton = confirmation.querySelector(".ok");
    const cancelButton = confirmation.querySelector(".cancel");

    titleElement.textContent = title;
    messageElement.textContent = message;
    transparent.style.display = "block";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";

    function accept() {
        okButton.removeEventListener("click", accept);
        cancelButton.removeEventListener("click", cancel);

        hideConfirmation();

        acceptCallback();
    }

    function cancel() {
        okButton.removeEventListener("click", accept);
        cancelButton.removeEventListener("click", cancel);

        hideConfirmation();

        cancelCallback();
    }

    okButton.addEventListener("click", accept);
    cancelButton.addEventListener("click", cancel);
}

// TODO: Comment
function hideConfirmation() {
    const transparent = document.getElementById('transparent');

    if (transparent.style.display !== "block") {
        return;
    }

    const html = document.getElementsByTagName("html")[0];
    const body = document.getElementsByTagName("body")[0];

    transparent.style.display = "none";
    body.style.overflow = "initial";
    html.style.overflow = "initial";
}

// TODO: Comment
function createElementFromHTML(htmlString) {
    const div = document.createElement('div');
    div.innerHTML = htmlString.trim();

    return div.firstChild;
}

/*
 * Funktion: showNotification()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  message: (String) Definiert die Nachricht in der Benachrichtigung
 *  time: (Integer) Definiert wie lange die Benachrichtigung angezeigt werden soll
 *
 * Animiert eine Benachrichtigung in die Anzeige
 * Wenn der Player angezeigt wird, wird die Benachrichtigung drüber angezeigt, sonst ganz unten
 */
function showNotification(message, time) {
    let content = document.getElementById("content");

    let notifications = document.getElementsByClassName("notification");
    for (let notification of notifications) {
        let notificationStyle = window.getComputedStyle(notification);
        let notificationPosition = notification.getBoundingClientRect();

        let bottom = Number(notificationStyle.bottom.replace("px", ""));
        notification.style.bottom = bottom + notificationPosition.height + 5 + "px";
    }

    let notification = document.createElement("div");
    notification.classList.add("notification");

    notification.textContent = message;
    notification.style.left = content.getBoundingClientRect().left + 10 + "px";

    content.parentNode.appendChild(notification);

    let player = document.getElementById("player");
    let playerStyle = window.getComputedStyle(player);

    let timeoutOpacity, timeoutBottom;

    notification.animateCallback([{opacity: 0}, {opacity: 1}], {
        duration: 100, fill: "forwards"
    }, function () {
        timeoutOpacity = setTimeout(() => {
            removeOpacityNotification(notification);
        }, time);
    });

    if (playerStyle.display !== "none") {
        if (getWidth() > 500) {
            notification.animateCallback([{bottom: '10px'}, {bottom: '110px'}], {
                duration: 100
            }, function () {
                notification.style.bottom = "110px";

                timeoutBottom = setTimeout(function () {
                    hideNotification(notification);
                }, time);
            });
        } else {
            notification.style.bottom = "110px";
        }
    }

    setTimeout(() => {
        notification.onmouseover = function () {
            clearTimeout(timeoutOpacity);
            clearTimeout(timeoutBottom);
        }

        notification.onmouseout = function () {
            removeOpacityNotification(notification);
            hideNotification(notification);
        }
    }, 100);
}

/*
 * Funktion: removeOpacityNotification()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  notification: (Object) Definiert die Benachrichtigung
 *
 * Entfernt die Sichtbarkeit von einer Benachrichtigung
 * Entfernt die Benachrichtigung nach Schluss
 */
function removeOpacityNotification(notification) {
    notification.animateCallback([{opacity: 1}, {opacity: 0}], {
        duration: 100, fill: "forwards"
    }, function () {
        notification.remove();
    });
}

/*
 * Funktion: hideNotification()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  notification: (Object) Definiert die Benachrichtigung
 *
 * Bewegt eine Benachrichtigung nach unten um sie zu verstecken
 */
function hideNotification(notification) {
    let position = window.getComputedStyle(notification);

    notification.animateCallback([{bottom: position.bottom}, {bottom: '10px'}], {
        duration: 100
    }, function () {
        notification.style.bottom = "10px";
    });
}

/*
 * Funktion: isTouchScreen()
 * Autor: bolmaster2 (https://stackoverflow.com/a/4819886)
 *
 * Überprüft, ob ein Gerät touch-fähig ist
 */
function isTouchScreen() {
    return 'ontouchstart' in window || navigator.maxTouchPoints;
}

/*
 * Funktion: getWidth()
 * Autor: Bernardo de Oliveira
 *
 * Gibt die Browser Breite zurück
 */
function getWidth() {
    return Math.max(document.body.scrollWidth, document.documentElement.scrollWidth, document.body.offsetWidth, document.documentElement.offsetWidth, document.documentElement.clientWidth);
}

/*
 * Funktion: getHeight()
 * Autor: Bernardo de Oliveira
 *
 * Gibt die Browser Höhe zurück
 */
function getHeight() {
    return Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, document.body.offsetHeight, document.documentElement.offsetHeight, document.documentElement.clientHeight);
}

/*
 * Funktion: hasGetParameter()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  url: (String) Definiert die zu überprüfende URL-Adresse
 *  parameter: (String) Definiert den zu überprüfenden Parameter
 *
 * Überprüft ob der Parameter in der URL vorhanden ist
 */
function hasGetParameter(url, parameter) {
    let parameters = url.split('#!')[1];
    let includes = false;

    if (parameters) {
        let parameterArr = parameters.split('&');

        parameterArr.forEach(function (singlePair) {
            let pair = singlePair.split("=");
            if (pair[0] === parameter) {
                includes = true;
            }
        });
    }
    return includes;
}

/*
* Funktion: getGetParameters()
* Autor: Bernardo de Oliveira
* Argumente:
*  url: (String) Definiert die zu bearbeitende URL-Adresse
*
* Sucht alle GET Parameter und gibt diese als Objekt zurück
*/
function getGetParameters(url) {
    let parameters = url.split('#!')[1], parameterArr = [], output = {};
    if (parameters) {
        parameterArr = parameters.split('&');

        if (parameterArr.length) {
            Object.values(parameterArr).forEach(parameterPair => {
                let pair = parameterPair.split('=');
                output[pair[0]] = pair[1];
            });
        }
    }

    return output;
}

function getGetParameter(url, parameter) {
    let parameters = getGetParameters(url);

    return parameters[parameter] ?? null;
}

/*
 * Funktion: setGetParameter()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  url: (String) Definiert die zu bearbeitende URL-Adresse
 *  parameter: (String) Definiert den zu setztenden GET Parameter
 *  value: (String) Definiert den Wert von diesem Parameter
 *
 * Setzt ein GET Parameter mit einem Wert
 * Entspricht dem HTTP-GET Standard
 */
function setGetParameter(url, parameter, value) {
    if (hasGetParameter(url, parameter)) {
        url = removeGetParameter(url, parameter);
    }

    if (!url.includes("#!")) {
        url += "#!";
    }

    if (!url.endsWith("!") && !url.endsWith("&")) {
        url += "&";
    }

    if (value) {
        return url + parameter + "=" + value;
    } else {
        if (url.endsWith("&") || url.endsWith("!")) {
            return url.slice(0, -1);
        } else {
            return url;
        }
    }
}

/*
 * Funktion: removeGetParameters()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  url: (String) Definiert die zu bearbeitende URL-Adresse
 *
 * Entfernt alle GET Parameter
 */
function removeGetParameters(url) {
    return url.split('#!')[0];
}

/*
 * Funktion: removeGetParameter()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  url: (String) Definiert die zu bearbeitende Adresse
 *  parameter: (String) Definiert den zu entfernenden Parameter
 *
 * Entfernt alle Parameter
 * Sucht alle Parameter, welche nicht gesucht werden
 * Fügt diese zur URL wieder hinzu
 */
function removeGetParameter(url, parameter) {
    let cleanUrl = removeGetParameters(url) + "#!";
    let parameters = url.split('#!')[1] ?? "";
    let parameterArr = parameters.split('&') ?? {};
    let parameterNum = parameterArr.length, count = 1;

    if (parameters) {
        parameterArr.forEach(function (singlePair) {
            let pair = singlePair.split("=");
            if (pair[0] !== parameter) {
                cleanUrl += pair[0] + "=" + pair[1];
                if (parameterNum !== count && !cleanUrl.endsWith("&")) {
                    cleanUrl += "&";
                }
            }
            count++;
        });
    }

    if (cleanUrl.endsWith("&")) {
        cleanUrl = cleanUrl.slice(0, -1);
    }

    if (cleanUrl.endsWith("!")) {
        cleanUrl = cleanUrl.slice(0, -2);
    }

    return cleanUrl;
}

/*
 * Funktion: getCookie()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  name: (String) Cookie Name
 *
 * Sucht den Cookie über den Namen
 * Gibt den Wert zurück
 */
function getCookie(name) {
    let value = `; ${document.cookie}`, parts = value.split(`; ${name}=`);

    if (parts.length === 2) {
        return parts.pop().split(';').shift();
    } else {
        return "";
    }
}

/*
 * Funktion: setCookie()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  name: (String) Cookie Name
 *  value: (String) Cookie Wert
 *  expiresAt: (String) Auslaufdatum vom Cookie
 *
 * Erstellt einen Cookie und setzt die Werte
 */
function setCookie(name, value, expiresAt = "") {
    document.cookie = `${name}=${value}; Expires=${expiresAt}; Path=/; SameSite=Lax`;
}

/*
 * Funktion: getExpireTime()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  days: (Integer) Definiert die Anzahl Tage
 *
 * Gibt das Ablaufdatum zurück (Cookie) als UTC String
 */
function getExpireTime(days) {
    const now = new Date();
    const time = now.getTime();
    const expireTime = time + 1000 * (86400 * days);
    now.setTime(expireTime);

    return now.toUTCString();
}


/*
 * Funktion: ucFirst()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  string: (String) Zeichenkette
 *
 * Modifiziert eine Zeichenkette, sodass diese mit einem Grossbuchstaben beginnt
 */
function ucFirst(string) {
    return String(string).charAt(0).toUpperCase() + string.slice(1);
}

/*
 * Funktion: getMinutesAndSeconds()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  time: (Integer) Die Sekunden
 *
 * Wandelt Sekunden in Stunden, Minuten und Sekunden um
 */
function getReadableTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    if (h > 0) {
        return h + ":" + m.toString().padStart(2, "0") + ":" + s.toString().padStart(2, "0");
    }

    return m + ":" + s.toString().padStart(2, "0");
}

/*
 * Funktion: createIconElement()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  classes: (String) Definiert die Klassen, welche dem Objekt zugewiesen werden
 *  title: (String) Definiert den Titel des Objekts
 *
 * Erstellt ein Icon Element
 */
function createIconElement(classes, title = "") {
    const icon = document.createElement('i');
    icon.className = classes;
    icon.title = title;
    return icon;
}

/*
 * Funktion: setVolumeIcon()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  volumeIcon: (Object) Definiert das Lautstärke Symbol
 *  volumeSlider: (Object) Definiert den Lautstärkeregler
 *
 * Setzt je nach Lautstärke das richtige Symbol
 */
function setVolumeIcon(volumeIcon, volumeSlider) {
    volumeIcon.classList.remove("fa-volume-*");

    if (volumeSlider.value >= 50) {
        volumeIcon.classList.add("fa-volume-up");
    } else if (volumeSlider.value >= 1) {
        volumeIcon.classList.add("fa-volume-down");
    } else {
        volumeIcon.classList.add("fa-volume-off");
    }
}

/*
 * Funktion: hideVolumeSlider()
 * Autor: Bernardo de Oliveira
 *
 * Versteckt den Lautstärkeregler
 */
function hideVolumeSlider(timeout = 2000) {
    clearTimeout(sliderTimeout);

    sliderTimeout = setTimeout(function () {
        document.getElementsByClassName("volumeBackground")[0].classList.remove("show");
        touched = false;
    }, timeout);
}

/*
 * Funktion: hidePlaylist()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *
 * Versteckt die Playlist-Ansicht
 */
function hidePlaylist() {
    const queueView = document.getElementById("queueView"), html = document.getElementsByTagName("html")[0],
        body = document.getElementsByTagName("body")[0], angleIcon = document.getElementsByClassName("fa-angle-up")[0];

    clearTimeout(overflowTimeout);

    if (angleIcon.getAttribute("data-angle") !== "down") {
        angleIcon.setAttribute("data-angle", "down");

        body.style.overflowY = "initial";
        html.style.overflowY = "initial";

        body.scrollTop = lastScroll;
        html.scrollTop = lastScroll;

        angleIcon.animate([{transform: 'rotate(-180deg)'}, {transform: 'rotate(0deg)'}], {
            duration: 200, fill: "forwards"
        });

        queueView.animateCallback([{top: '60px'}, {top: '100%'}], {
            duration: 200, fill: "forwards",
        }, function () {
            queueView.classList.remove("show");
        });
    }
}

/*
 * Funktion: setVolume()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  volume: (Double) Definiert die neue Lautstärke
 *
 * Ändert die Lautstärke auf den gewünschten Wert
 * Speichert sie in einem Cookie
 */
function setVolume(volume) {
    let volumeSlider = document.getElementById("player").querySelector(".volumeSlider");

    previousVolume = null;
    playlist[playIndex]["player"].setVolume(volume);
    volumeSlider.value = volume * 100;

    setVolumeIcon(prev(volumeSlider.closest(".volumeBackground")), volumeSlider);
    setCookie("volume", volume, getExpireTime(8));
    setCookie("muted", false, getExpireTime(8));
}

/*
 * Funktion: muteAudio()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  e: (Event) Definiert das ausgelöste Event
 *
 * Setzt das Lied auf Stumm oder machts rückgängig
 * Speichert den Status in einen Cookie
 *
 * Wenn man auf einem Touchgerät ist, muss man zweimal drücken
 */
function muteAudio() {
    if (!isTouchScreen() || touched === true) {
        let volumeSlider = document.getElementById("player").querySelector(".volumeSlider"),
            volumeIcon = prev(volumeSlider.closest(".volumeBackground"));

        if (previousVolume) {
            volumeSlider.value = previousVolume * 100;
            setVolumeIcon(volumeIcon, volumeSlider);
            volume = previousVolume;
            previousVolume = null;
            setCookie("muted", false, getExpireTime(8));
        } else {
            volumeIcon.classList.remove("fa-volume-*");
            volumeIcon.classList.add("fa-volume-mute");
            previousVolume = volume;
            volumeSlider.value = volume = 0;
            setCookie("muted", true, getExpireTime(8));
        }

        if (typeof playlist[playIndex] !== 'undefined') {
            playlist[playIndex]["player"].setVolume(volume);
        }

        hideVolumeSlider();
    } else {
        touched = true;
    }
}

/*
 * Funktion: showSearch()
 * Autor: Bernardo de Oliveira
 *
 * Zeigt das Suchfeld und fügt ein Fokus hinzu
 */
function showSearch(focus = true) {
    let searchToggler = document.getElementsByClassName("search-toggler")[0];
    let input = searchToggler.closest(".icons").querySelector("#search input");
    let width = "";

    if (getWidth() <= 345) {
        width = getWidth() - 215 + "px";
    } else if (getWidth() <= 1150) {
        width = getWidth() - 235 + "px";
    }

    input.style.width = width;
    input.classList.add("show");

    if (focus) {
        input.focus();

        setTimeout(() => input.focus());
    }
}

/*
 * Funktion: getLengthByString()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  stringTime: (String) Die Zeit als Text [hh:mm:ss]
 *
 * Nimmt die Textzeit und teilt diese beim Doppelpunkt auf
 * Gibt die Zeit in Sekunden zurück
 */
function getLengthByString(stringTime) {
    let split = stringTime.split(":"), length = 0;

    switch (split.length) {
        case 1:
            length = Number(split[0]);
            break;
        case 2:
            length = Number(split[0]) * 60 + Number(split[1]);
            break;
        case 3:
            length = Number(split[0]) * 60 * 60 + Number(split[1]) * 60 + Number(split[2]);
            break;
    }

    return length;
}

// TODO: Comment
async function updateSongData() {
    const generation = ++songDataUpdateGeneration;
    let song = playlist[playIndex];
    if (!song) return;
    let length = getLengthByString(song["length"]);

    let songLength = document.querySelector("#timeInfo #length");
    let queueView = document.getElementById("queueView");
    let cover = queueView.querySelector("#playingCover .cover");
    let size = Math.round(width / 100 * 80);

    if (size > 1024) {
        size = 1024;
    }

    cover.style.backgroundImage = "url(\"" + song["cover"] + "?size=" + size + "\")";

    songLength.textContent = song["length"];

    let playerHTML = document.getElementById("player");
    playerHTML.querySelector("#timeline").max = length;
    playerHTML.querySelector("#name").innerHTML = "<div class='truncate'>" + "<div class='content' data-title='" + song["name"] + "'>" + song["name"] + "</div>" + "<div class='spacer'>" + song["name"] + "</div>" + "<span>&nbsp;</span>" + "</div>";
    playerHTML.querySelector("#artist").innerHTML = "<div class='truncate'>" + "<div class='content' data-title='" + song["artist"] + "'>" + song["artist"] + "</div>" + "<div class='spacer'>" + song["artist"] + "</div>" + "<span>&nbsp;</span>" + "</div>";
    playerHTML.style.display = "initial";

    updateBufferedTimeline(song["player"]);

    let data = await httpGetJSON(pageURL + "system/info/" + song["id"]);

    // A previous song's late response must not overwrite the active song's UI.
    if (generation !== songDataUpdateGeneration || playlist[playIndex] !== song) return;

    let infoBox = queueView.querySelector("#info");

    if (data && Object.keys(data).length) {
        infoBox.innerHTML = "";
        for (let info of Object.values(data)) {
            if (!info || typeof info["name"] === "undefined") {
                infoBox.innerHTML += `<h3>${song["artist"]}</h3><p>No description found..</p>`;
                continue;
            }

            infoBox.innerHTML += `<h3>${info["name"]}</h3><p>${info["description"]}</p>`;
        }
    } else {
        infoBox.innerHTML = "<h3>No description found..</h3>";
    }

    onInfoCallback = () => {
        infoBox.scrollTop = 0;
    }

    updatePlaying();
}

/*
 * Update the visible view after returning from another app. In particular,
 * do not route passive time updates through onTimelineRelease(): it seeks and
 * starts playback, including after an intentional Media Session pause.
 */
function refreshPlayerState() {
    const song = playlist[playIndex];
    const player = song?.["player"];
    if (!player) return;

    // Update title, artwork, song/artist, duration, description and queue.
    void updateSongData();

    // The current (possibly different) song and its actual clock are authoritative.
    const title = document.querySelector("title");
    const suffix = title.textContent.split(" - ").slice(1).join(" - ");
    if (suffix) title.textContent = song["name"] + " - " + suffix;

    const isPlaying = player.isPlaying();
    playPauseButton(isPlaying ? "play" : (player.isBuffering() ? "load" : "pause"));
    updatePlaying();

    if (isPlaying) {
        player.addTimeUpdate();
    } else {
        player.removeTimeUpdate();
    }

    // Exactly one read-only time notification, even when playback is paused
    // or the track ended while the page was hidden.
    player.refreshTimeUpdate();

    // updateSongData() refreshes queue rows asynchronously. This immediate
    // update also synchronizes the existing row's animation on return.
    const animation = document.querySelector("#queueView .lds-facebook");
    if (animation) {
        for (const div of animation.querySelectorAll("div")) {
            div.style.animationPlayState = isPlaying ? "running" : "paused";
        }
    }
}

/*
 * Funktion: play()
 * Autor: Bernardo de Oliveira
 *
 * Fügt die neuen Informationen vom Lied in den Player ein und in die MediaSession API ein
 * Beginnt die Wiedergabe
 */
function play() {
    clearTimeout(playTimeout);

    if (typeof playlist[playIndex]["player"] === "undefined") {
        bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET);
        return;
    }

    const player = playlist[playIndex]["player"];

    // Der Handler für den Abschluss des Sprungs ist für den Neustart verantwortlich, während sein Ziel
    // abgerufen bzw. dekodiert wird. Eine Initialisierung ohne abspielbaren Abschnitt würde
    // `pauseSong()` aufrufen, diesen Download verwerfen und `pendingSeek` dauerhaft verlieren.
    if (pendingSeek?.["player"] === player) {
        player.requestBuffering();
        playPauseButton("load");
        return;
    }

    clearTimeout(retryTimeout);

    // Nur eine explizite Wiedergabeaktion startet einen bereits abgespielten Song neu. Seine
    // Endposition muss bis zu dieser Aktion sichtbar bleiben, auch bei Navigation.
    if (!player.isPlaying() && player.getCurrentTime() >= player.getDuration()) {
        player.reset(false);

        if (!timeIsPlayable(playIndex, 0)) {
            playPauseButton("load");
            bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET, true);
            return;
        }
    }

    /*
     * Falls die Wiedergabe genau am Ende eines alten Parts steht,
     * auf den Part wechseln welcher die aktuelle Zeit enthält
     */
    if (!player.isPlaying()) {
        const currentTime = player.getCurrentTime();
        const currentPart = player.getCurrentPart();
        const partInfo = player.getPartByTime(currentTime);

        if (
            partInfo[2] !== null
            && partInfo[2] !== currentPart[2]
            && player.partIsPlayable(partInfo[2])
        ) {
            player.setCurrentIndex(partInfo[2]);
            player.setOffset(Math.max(0, currentTime - Number(partInfo[0])), partInfo[2]);
        }
    }

    const song = playlist[playIndex];
    const title = document.querySelector("title");
    const nextTitle = song["name"] + " - " + title.textContent.split(" - ")[1];

    if (title.textContent !== nextTitle) {
        title.textContent = nextTitle;

        if (!document.hidden) {
            updateSongData();
        }

        const actionHandlers = {
            "play": () => play(),
            "pause": () => pauseSong(),
            "previoustrack": () => previousSong(),
            "nexttrack": () => nextSong(),
            "stop": () => stopSongs(),
            "seekbackward": (details = {}) => {
                if ('seekOffset' in details) {
                    seek(-Math.abs(parseInt(details.seekOffset)));
                } else {
                    seek(-10);
                }
            },
            "seekforward": (details = {}) => {
                if ('seekOffset' in details) {
                    seek(Math.abs(parseInt(details.seekOffset)));
                } else {
                    seek(10);
                }
            },
            "seekto": (details = {}) => {
                if ('seekTime' in details) {
                    const time = parseInt(details.seekTime);
                    onTimelineRelease(time);
                }
            }
        }

        for (const [action, handler] of Object.entries(actionHandlers)) player.setActionHandler(action, handler);

        player.setMetadata(song["name"], song["artist"], song["cover"]);
        player.setVolume(volume);

        if (player.getCurrentTime() === 0) {
            player.reset();
        }
    }

    if (!player.isPlaying()) {
        player.initialize().then(initialized => {
            if (!initialized) return;

            if (
                typeof playlist[playIndex] === "undefined"
                || playlist[playIndex]["player"] !== player
            ) {
                return;
            }

            const currentPart = player.getCurrentPart();
            if (!currentPart[1] || !player.partIsPlayable(currentPart[2])) {
                pauseSong();

                prepareNextPart();
                return;
            }

            hideConfirmation();
            player.playNext();

            if (!document.hidden) {
                let animation = document.getElementsByClassName("lds-facebook")[0];
                if (animation) {
                    let divs = animation.querySelectorAll("div");
                    for (let div of divs) {
                        if (div.style.animationPlayState === "paused") {
                            div.style.animationPlayState = "running";
                        }
                    }
                }
            }
        }).catch((e) => {
            if (e.toString().includes("AbortError")) {
                return;
            }
            showConfirmation("Confirmation", "An error occurred while trying to automatically start the playback. Confirm to play the song.", () => play(), pauseSong);
        });
    }
}

/*
 * Funktion: nextSongIndex()
 * Autor: Bernardo de Oliveira
 *
 * Holt sich die Array-ID des nächsten Liedes
 */
function nextSongIndex() {
    const nextIndex = Number(playIndex) + 1;
    switch (repeatMode) {
        case 0:
            if (typeof playlist[nextIndex] === 'undefined') {
                return playIndex;
            }
            break;
        case 1:
            if (typeof playlist[nextIndex] === 'undefined') {
                return 0;
            }
            break;
        case 2:
            return playIndex;
    }
    return nextIndex;
}

/*
 * Funktion: previousSongIndex()
 * Autor: Bernardo de Oliveira
 *
 * Holt sich die Array-ID des vorherigen Liedes
 */
function previousSongIndex() {
    const previousIndex = Number(playIndex) - 1;

    switch (repeatMode) {
        case 0:
        case 1:
            if (typeof playlist[previousIndex] === "undefined") {
                return 0;
            }
            break;

        case 2:
            return playIndex;
    }

    if (
        typeof playlist[playIndex] !== "undefined"
        && typeof playlist[playIndex]["player"] !== "undefined"
        && playlist[playIndex]["player"].getCurrentTime() > 10
    ) {
        return playIndex;
    }

    return previousIndex;
}

/*
 * Funktion: playPauseButton()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  play: (Boolean) Definiert ob gerade abgespielt wird
 *
 * Ändert das Icon von "abspielen/pausieren"
 */
function playPauseButton(option = "pause") {
    if (getCurrentButton() !== option) {
        const button = document.getElementById("player").querySelector("#dynamicButton");
        button.innerHTML = "";

        if (option === "play") {
            button.appendChild(createIconElement('fas fa-pause'));
        } else if (option === "pause") {
            button.appendChild(createIconElement('fas fa-play'));
        } else if (option === "load") {
            const ldsRing = document.createElement("div");
            ldsRing.classList.add("lds-ring");

            ldsRing.append(...Array.from({length: 4}, () => document.createElement('div')));
            button.appendChild(ldsRing);
        }
    }
}

function getCurrentButton() {
    const button = document.getElementById("player").querySelector("#dynamicButton");

    if (!button || button.querySelector(".fa-pause")) {
        return "play";
    }

    if (button.querySelector(".fa-play")) {
        return "pause";
    }

    if (button.querySelector(".lds-ring")) {
        return "load";
    }

    return "play";
}

/*
 * Funktion: clearSong()
 * Autor: Bernardo de Oliveira
 *
 * Löscht alle Teile aller Lieder
 */
function clearSongs() {
    lastPlayingPlayer = null;

    for (let index of Object.keys(playlist)) {
        if (typeof playlist[index]["player"] !== 'undefined') {
            playlist[index]["player"].stop();
            playlist[index]["player"].clear();
        }
    }

    playIndex = 0;

    playlist = [];

    changedQueue = true;
}

/*
 * Funktion: pauseSong()
 * Autor: Bernardo de Oliveira
 *
 * Pausiert die Wiedergabe
 */
function pauseSong(keepPendingSeek = false) {
    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    if (!keepPendingSeek) {
        pendingSeek = null;
    }

    playlist[playIndex]["player"].pause();
    playPauseButton("pause");

    if (!document.hidden) {
        let animation = document.getElementsByClassName("lds-facebook")[0];
        if (animation) {
            let divs = animation.querySelectorAll("div");
            for (let div of divs) {
                if (div.style.animationPlayState === "running") {
                    div.style.animationPlayState = "paused";
                }
            }
        }
    }
}

function stopSongs() {
    pendingSeek = null;

    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    if (typeof playlist[playIndex]["player"] !== 'undefined') {
        playlist[playIndex]["player"].stop();
    }

    for (const index of Object.keys(playlist)) {
        if (typeof playlist[index]["player"] !== 'undefined') {
            playlist[index]["player"].stop();
        }
    }
}

/*
 * Funktion: onTimelinePress()
 * Autor: Bernardo de Oliveira
 *
 * Sobald die Timeline angedrückt wird, wird die Zeit Information mit dem jetzigen Fortschritt des Liedes angezeigt
 * Die Wiedergabe wird pausiert
 */
function onTimelinePress() {
    const timeInfo = document.getElementById("timeInfo");
    timeInfo.style.display = "initial";

    if (typeof playlist[playIndex]["player"] !== "undefined") {
        playlist[playIndex]["player"].removeTimeUpdate();
    }
}

// Checks if the event occurred on the element with a 40px buffer
function onElement(element, event) {
    const buffer = 40;

    let clientX, clientY;
    if (event.type === "touchend") {
        clientX = event.changedTouches[0].clientX;
        clientY = event.changedTouches[0].clientY;
    } else {
        clientX = event.clientX;
        clientY = event.clientY;
    }

    return clientX >= (element.left - buffer) && clientX <= (element.right + buffer) && clientY >= (element.top - buffer) && clientY <= (element.bottom + buffer);
}

/*
 * Funktion: onTimelineRelease()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  value: (Integer) Definiert die Zeit, zu welcher gesprungen wurde
 *
 * Berechnet den Part, welcher die Zeit beinhaltet
 * Falls kein Part verfügbar ist, wird dieser heruntergeladen
 *
 * Falls verfügbar, wird die Position in diesem Part berechnet und gesetzt
 *
 * Die Wiedergabe beginnt
 */
function onTimelineRelease(value, rangeEvent = null) {
    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    const player = playlist[playIndex]["player"];
    const timeline = document.getElementById("timeline");

    if (value >= player.getDuration()) {
        pendingSeek = null;
        player.finish();

        return;
    }

    if (value < 0) {
        value = 0;
    }

    value = parseInt(value);

    if (!document.hidden) {
        document.getElementById("timeInfo").style.display = "none";

        if (rangeEvent !== null) {
            const rect = timeline.getBoundingClientRect();

            if (!onElement(rect, rangeEvent)) {
                player.addTimeUpdate();
                return;
            }
        }
    }

    pendingSeek = {
        "player": player,
        "time": value
    };

    pauseSong(true);

    player.setCurrentTime(value, true);

    const partInfo = player.getPartByTime(value);
    const nextPartIndex = partInfo[2];

    /*
     * Kein Part vorhanden und wir befinden uns bereits innerhalb der
     * End-Toleranz. Es wird absichtlich kein weiterer Part geladen,
     * deshalb muss der Song hier beendet werden.
     */
    if (
        nextPartIndex === null
        && player.getDuration() - value <= AUDIO_BUFFER_END_TOLERANCE
    ) {
        pendingSeek = null;
        player.finish();

        return;
    }

    if (nextPartIndex === null) {
        playPauseButton("load");

        player.setCurrentIndex(player.getNextFreePartIndex());

        bufferSong(playIndex, value, AUDIO_BUFFER_TARGET, true);

        return;
    }

    pendingSeek = null;

    player.setOffset(value - parseInt(partInfo[0]), nextPartIndex);
    player.setCurrentIndex(nextPartIndex);

    play();
}

/*
 * Funktion: timeIsPlayable()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  sIndex: (Integer) Der Index des Songs
 *  time: (Integer) Die gewünschte Position
 *
 * Prüft ob für die gewünschte Zeit bereits ein spielbarer Part vorhanden ist
 */
function timeIsPlayable(sIndex, time) {
    const song = playlist[sIndex];

    if (
        typeof song === "undefined"
        || typeof song["player"] === "undefined"
    ) {
        return false;
    }

    const partInfo = song["player"].getPartByTime(time);

    return partInfo[2] !== null && song["player"].partIsPlayable(partInfo[2]);
}

/*
 * Funktion: nextSong()
 * Autor: Bernardo de Oliveira
 *
 * Überprüft, ob der nächste Index in der Playlist verfügbar ist
 * Die Wiedergabe wird gestartet
 */
function nextSong(bypass = false) {
    pendingSeek = null;

    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    if (!bypass) {
        stopSongs();
    }

    playPauseButton("load");

    const nextIndex = nextSongIndex();

    if (typeof playlist[nextIndex] !== "undefined") {
        playIndex = nextIndex;

        updateSongData();

        if (!timeIsPlayable(playIndex, 0)) {
            /*
             * Songwechsel ist eine direkte User Aktion.
             * Der Anfang des Songs hat Priorität vor alten Buffer Downloads.
             */
            bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET, true);
        } else {
            play();
        }
    } else {
        playPauseButton("pause");
    }
}

/*
 * Funktion: previousSong()
 * Autor: Bernardo de Oliveira
 *
 * Überprüft, ob der vorherige Index in der Playlist verfügbar ist
 * Die Wiedergabe wird gestartet
 */
function previousSong(bypass = false) {
    pendingSeek = null;

    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    if (
        typeof playlist[playIndex] === "undefined"
        || typeof playlist[playIndex]["player"] === "undefined"
    ) {
        return;
    }

    const player = playlist[playIndex]["player"];
    const currentTime = player.getCurrentTime();
    const previousIndex = previousSongIndex();

    if (!bypass) {
        stopSongs();
    }

    playPauseButton("load");

    /*
     * Falls der aktuelle Song bereits einige Sekunden läuft,
     * wird zuerst derselbe Song von vorne gestartet
     */
    if (currentTime >= 5) {
        if (!timeIsPlayable(playIndex, 0)) {
            bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET, true);
        } else {
            play();
        }

        return;
    }

    if (typeof playlist[previousIndex] === "undefined") {
        playPauseButton("pause");

        return;
    }

    playIndex = previousIndex;

    updateSongData();

    /*
     * Part Index 0 ist nicht zwingend die Zeit 0.
     * Nach dem Pruning kann der Anfang einen anderen Part Index besitzen.
     */
    if (!timeIsPlayable(playIndex, 0)) {
        bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET, true);
    } else {
        play();
    }
}

function updateBufferedTimeline(player) {
    const timeline = document.getElementById("timeline");
    const duration = player?.getDuration();

    if (!duration) {
        timeline.style.removeProperty("--buffer-background");
        return;
    }

    const gradients = player.getBufferedRanges()
        .map(range => {
            const from = Math.max(0, Math.min(100, range.from / duration * 100));
            const till = Math.max(0, Math.min(100, range.till / duration * 100));

            return `linear-gradient(
                to right,
                transparent ${from}%,
                var(--buffer-color) ${from}% ${till}%,
                transparent ${till}%
            )`;
        });

    if (!gradients.length) {
        timeline.style.removeProperty("--buffer-background");
        return;
    }

    timeline.style.setProperty(
        "--buffer-background",
        gradients.join(", ") + ", var(--range-background)"
    );
}

/*
 * Funktion: bufferSong()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  sIndex: (Integer) Der Index des Songs
 *  time: (Integer) Die aktuelle Position
 *  target: (Integer) Die gewünschte Buffer Länge
 *  priority: (Boolean) Gibt an ob der Download Priorität hat
 *
 * Lädt Audiodaten bis ungefähr zur gewünschten Buffer Länge
 */
function bufferSong(sIndex, time = 0, target = AUDIO_BUFFER_TARGET, priority = false) {
    const song = playlist[sIndex];

    if (!song || typeof song["id"] === "undefined") return;

    time = Math.max(0, Number(time) || 0);

    if (typeof song["player"] === "undefined") {
        const remaining = getLengthByString(song["length"]) - time;

        if (remaining <= AUDIO_BUFFER_END_TOLERANCE) {
            if (sIndex === playIndex) preloadNextSong();

            return;
        }

        const length = Math.min(target, remaining);

        downloadPart(time, sIndex, 0, length, priority);

        if (sIndex === playIndex && getCurrentButton() === "load") {
            song["player"]?.requestBuffering();
        }

        return;
    }

    const player = song["player"];

    if (sIndex === playIndex && getCurrentButton() === "load") {
        player.requestBuffering();
    }

    if (player.isDecoding() && !priority) return;

    const bufferedEnd = player.getBufferedEnd(time);
    const bufferedAhead = Math.max(0, bufferedEnd - time);

    if (bufferedAhead >= target) return;

    let downloadTime = bufferedEnd;
    let downloadLength = target - bufferedAhead;

    const remaining = player.getDuration() - downloadTime;

    /*
     * Nur winzige Reststücke direkt am Ende des Songs ignorieren
     */
    if (remaining <= AUDIO_BUFFER_END_TOLERANCE) {
        if (sIndex === playIndex) preloadNextSong();

        return;
    }

    downloadLength = Math.min(downloadLength, remaining);

    const nextBufferedStart = player.getNextBufferedStart(downloadTime);

    /*
     * Falls später bereits Daten vorhanden sind, nur die Lücke laden
     * Kleine interne Lücken dürfen nicht wegen END_TOLERANCE übersprungen werden
     */
    if (nextBufferedStart !== null && nextBufferedStart > downloadTime) {
        downloadLength = Math.min(downloadLength, nextBufferedStart - downloadTime);
    }

    downloadTime = Math.max(0, Math.floor(downloadTime));
    downloadLength = Math.max(0, Math.ceil(downloadLength));

    if (downloadLength <= 0) return;

    downloadPart(
        downloadTime,
        sIndex,
        player.getNextFreePartIndex(),
        downloadLength,
        priority
    );
}

/*
 * Funktion: prepareNextPart()
 * Autor: Bernardo de Oliveira
 *
 * Bereitet den nächsten Audio Teil für eine lückenlose Wiedergabe vor
 * Hält gleichzeitig den Wiedergabe Buffer gefüllt
 */
function prepareNextPart() {
    clearTimeout(playTimeout);
    clearTimeout(retryTimeout);

    if (typeof playlist[playIndex] === "undefined" || typeof playlist[playIndex]["player"] === "undefined") {
        return;
    }

    const player = playlist[playIndex]["player"];
    const currentPart = player.getCurrentPart();

    if (currentPart[2] !== null && player.partIsPlayable(currentPart[2])) {
        const nextTime = Number(currentPart[1]);

        /*
         * Falls die Wiedergabe wegen Buffering angehalten wurde und der
         * aktuelle Teil wieder verfügbar ist, diesen direkt starten
         */
        if (player.isBuffering() && isFinite(nextTime) && player.getCurrentTime() < nextTime) {
            play();
            return;
        }

        if (isFinite(nextTime)) {
            const nextPart = player.getPartByStartTime(nextTime);
            const nextPartIndex = nextPart[2];

            if (nextPartIndex !== null && player.partIsPlayable(nextPartIndex)) {
                /*
                 * Der vorherige Teil ist bereits beendet
                 */
                if (player.isBuffering() && player.getCurrentTime() >= nextTime) {
                    player.setOffset(0, nextPartIndex);
                    player.setCurrentIndex(nextPartIndex);
                    player.setCurrentTime(nextTime, true);

                    play();
                    return;
                }

                /*
                 * Der nächste Teil ist bereits geladen und kann für eine
                 * lückenlose Wiedergabe eingeplant werden
                 */
                if (player.isPlaying()) {
                    player.queueTrack(nextPartIndex);
                }
            }
        }
    }

    maintainAudioBuffer();
}


/*
 * Funktion: preloadNextSong()
 * Autor: Bernardo de Oliveira
 *
 * Puffert einen kleinen Teil des nächsten Songs vor
 * Bei Wiederholung desselben Songs wird dessen Anfang vorgeladen
 */
function preloadNextSong() {
    const nextIndex = nextSongIndex();

    if (
        typeof playlist[nextIndex] === "undefined"
        || (nextIndex === playIndex && repeatMode === 0)
    ) {
        return;
    }

    const song = playlist[nextIndex];

    /*
     * Falls bereits ungefähr genug vorgeladen wurde,
     * keinen kleinen Rest mehr nachladen
     */
    if (
        typeof song["player"] !== "undefined"
        && song["player"].getBufferedAhead(0) >= AUDIO_BUFFER_NEXT - AUDIO_BUFFER_END_TOLERANCE
    ) {
        return;
    }

    bufferSong(nextIndex, 0, AUDIO_BUFFER_NEXT);
}

/*
 * Funktion: maintainAudioBuffer()
 * Autor: Bernardo de Oliveira
 *
 * Hält den Audio Buffer zwischen Low und Target
 * Sobald Low unterschritten wird, wird bis Target nachgeladen
 */
function maintainAudioBuffer() {
    const song = playlist[playIndex];

    if (!song || typeof song["player"] === "undefined") return;

    const player = song["player"];
    const currentTime = player.getCurrentTime();
    const bufferedAhead = player.getBufferedAhead(currentTime);
    const remaining = player.getDuration() - currentTime;
    const nextIndex = nextSongIndex();

    /*
     * Falls derselbe Song als nächstes gespielt wird, den vorgeladenen
     * Songanfang beim Pruning erhalten
     *
     * Dies betrifft Repeat Current sowie eine Playlist mit nur einem Song
     * bei Repeat Playlist
     */
    const repeatSameSong = repeatMode !== 0 && nextIndex === playIndex;

    if (player.getDuration() > AUDIO_BUFFER_PRUNE_MIN_DURATION) {
        player.pruneBuffer(
            AUDIO_BUFFER_BEHIND,
            AUDIO_BUFFER_NEXT
        );
    }

    if (bufferedAhead < AUDIO_BUFFER_LOW) {
        audioBufferRefilling.add(player);
    }

    if (audioBufferRefilling.has(player)) {
        if (bufferedAhead >= AUDIO_BUFFER_TARGET - 10) {
            audioBufferRefilling.delete(player);
        } else if (!player.isDecoding()) {
            bufferSong(playIndex, currentTime, AUDIO_BUFFER_TARGET);
        }
    }

    /*
     * Beim Wiederholen desselben Songs den Anfang sofort vorladen.
     *
     * Bei normalen Songwechseln reicht es weiterhin, dies innerhalb
     * der letzten TARGET Sekunden zu machen.
     */
    if (repeatSameSong || remaining <= AUDIO_BUFFER_TARGET) {
        preloadNextSong();
    }
}

function resetPlayer() {
    clearSongs();

    let playerHTML = document.getElementById("player");
    playerHTML.style.display = "none";
}

/*
 * Funktion: downloadPart()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  time: (Integer) Die Startzeit
 *  sIndex: (Integer) Der Index des Songs
 *  pIndex: (Integer) Der Index des Teils
 *  length: (Integer) Die gewünschte Länge des Teils
 *
 * Lädt einen Teil eines Songs herunter
 */
function downloadPart(time, sIndex, pIndex, length = null, priority = false) {
    const song = playlist[sIndex];

    if (!song || typeof song["id"] === "undefined") {
        resetPlayer();
        return;
    }

    const songID = song["id"];
    let player = song["player"];

    if (typeof player === "undefined") {
        const songLength = getLengthByString(song["length"]);

        player = song["player"] = new MultiTrackPlayer(songLength, AUDIO_BUFFER_END_TOLERANCE);

        addEvents(player);
    }

    let url = pageURL + "system/song/" + songID + "/" + time;

    if (length !== null && length > 0) {
        url += "/" + Math.ceil(length);
    }

    player.addTrack(url, (indexes, index) => {
        return parseInt(indexes[index]["url"].match(/system\/song\/[^\/]+\/(\d+)(?:\/\d+)?$/)?.[1]);
    }, priority);

}

/*
 * Funktion: addEvents()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  player: (Object) Der Player, welchem die Events zugewiesen werden
 *
 * Fügt Events zum Player hinzu
 */
function addEvents(player) {
    /*
     * Funktion: onplay()
     * Autor: Bernardo de Oliveira
     *
     * Sobald die Wiedergabe beginnt, soll der nächste Teil im Hintergrund heruntergeladen werden
     */
    player.addEventListener("play", () => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        if (lastPlayingPlayer !== player) {
            const previousPlayer = lastPlayingPlayer;

            lastPlayingPlayer = player;

            if (previousPlayer !== null) {
                previousPlayer.pruneBuffer(
                    0,
                    AUDIO_BUFFER_NEXT,
                    true
                );
            }
        }

        clearTimeout(playTimeout);
        clearTimeout(retryTimeout);

        isRetrying = false;

        playPauseButton("play");

        prepareNextPart();
    });

    player.addEventListener("end", () => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        const nextIndex = nextSongIndex();

        /*
         * Repeat ist deaktiviert und es existiert kein weiterer Song
         */
        if (repeatMode === 0 && nextIndex === playIndex) {
            // Keep the finished track at its actual duration. Resetting it to
            // zero made a background completion appear as a restart on return.
            pauseSong();
            return;
        }

        /*
         * Derselbe Song soll erneut gespielt werden.
         *
         * Dies betrifft:
         * - Repeat Current
         * - Repeat Playlist bei einer Playlist mit nur einem Song
         */
        if (nextIndex === playIndex) {
            player.reset(false);

            playPauseButton("load");

            if (!timeIsPlayable(playIndex, 0)) {
                bufferSong(playIndex, 0, AUDIO_BUFFER_TARGET, true);
            } else {
                play();
            }

            return;
        }

        /*
         * Normaler Songwechsel oder Repeat Playlist vom letzten
         * zurück zum ersten Song
         */
        nextSong(true);
    });

    player.addEventListener("processed", (e) => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        /*
         * Ein anstehender Suchvorgang hat immer Vorrang vor dem normalen sequenziellen Laden.
         */
        if (pendingSeek !== null && pendingSeek["player"] === player) {
            const partInfo = player.getPartByTime(pendingSeek["time"]);

            if (partInfo[2] !== null && player.partIsPlayable(partInfo[2])) {
                const time = pendingSeek["time"];

                pendingSeek = null;

                player.setOffset(time - parseInt(partInfo[0]), partInfo[2]);
                player.setCurrentIndex(partInfo[2]);
                player.setCurrentTime(time, true);

                play();
            }

            /*
             * Die Funktion `prepareNextPart()` darf nicht ausgeführt werden, während auf das Suchziel gewartet wird.
             */
            return;
        }

        if (!e.detail.set) {
            return;
        }

        prepareNextPart();
    });

    player.addEventListener("processing", () => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        // Die Hintergrundpufferung bei einem absichtlich angehaltenen Song darf nicht dazu führen,
        // dass in der Benutzeroberfläche ein endloser Ladekreisel angezeigt wird.
        if (!player.isPlaying() && (player.isBuffering() || pendingSeek?.["player"] === player)) {
            playPauseButton("load");
        }
    });

    player.addEventListener("downloadError", e => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        /*
         * HTTP 200 aber Audio konnte nicht decodiert werden
         * Derselbe Teil soll nicht erneut heruntergeladen werden
         */
        if (e.detail?.type === "decode" && e.detail?.status === 200) {
            isRetrying = false;

            const remaining = player.getDuration() - player.getCurrentTime();

            if (remaining <= AUDIO_BUFFER_TARGET) {
                preloadNextSong();
            }

            return;
        }

        /*
         * Netzwerk- und HTTP Fehler erneut versuchen
         */
        isRetrying = true;

        if (!player.isPlaying() && (player.isBuffering() || pendingSeek?.["player"] === player)) {
            playPauseButton("load");
        }

        retryTimeout = setTimeout(() => {
            prepareNextPart();
        }, 2000);
    });

    player.addEventListener("pause", (e) => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        /*
         * Wenn der aktuelle Part beendet wurde während der nächste Part
         * noch heruntergeladen wird, ist dies Buffering und keine normale Pause.
         *
         * isDecoding() bleibt als zusätzliche Absicherung erhalten.
         */
        if (e.detail?.buffering === true || player.isDecoding()) {
            playPauseButton("load");
        } else {
            playPauseButton("pause");
        }
    });

    player.addEventListener("volumechange", (e) => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        // Only HTMLMediaElement.volume/muted changes can be observed. System
        // volume and focus ducking are managed by Android outside JavaScript.
        volume = e.detail.volume;
        const volumeSlider = document.querySelector("#player .volumeSlider");
        if (!volumeSlider) return;

        volumeSlider.value = (e.detail.muted ? 0 : volume) * 100;
        setVolumeIcon(prev(volumeSlider.closest(".volumeBackground")), volumeSlider);
    });

    player.addEventListener("timeupdate", (e) => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        if (!document.hidden) {
            const timeline = document.getElementById("timeline");
            timeline.value = e.detail.value;
        }

        // Only ongoing playback/buffering may schedule more downloads.
        // A paused player's timeupdate (including visibility restoration)
        // must NEVER seek, invoke play(), or trigger implicit auto-resume.
        if (player.isPlaying() || player.isBuffering()) {
            const now = performance.now();
            if (now - lastAudioBufferCheck >= AUDIO_BUFFER_CHECK_INTERVAL) {
                lastAudioBufferCheck = now;
                maintainAudioBuffer();
            }
        }
    });

    player.addEventListener("bufferupdate", () => {
        if (typeof playlist[playIndex] === "undefined" || playlist[playIndex]["player"] !== player) {
            return;
        }

        if (!document.hidden) {
            updateBufferedTimeline(player);
        }
    });
}

/*
 * Funktion: onTimelineMove()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  rangeEvent: (Event) Das ausgelöste Ereignis
 *
 * Die Zeit Information wird an die letzte bekannte Position der Maus verschoben
 * In der Zeit Information wird der Fortschritt des Liedes aktualisiert
 */
function onTimelineMove(rangeEvent) {
    let timeInfo = document.getElementById("timeInfo");
    let measurementTimeInfo = timeInfo.getBoundingClientRect();
    let measurementRange = rangeEvent.target.getBoundingClientRect();
    let leftPos = mouseX - (measurementTimeInfo["width"] / 2);

    playlist[playIndex]["player"].removeTimeUpdate();

    if (leftPos < 0) {
        leftPos = 0;
    } else if ((leftPos + measurementTimeInfo["width"]) > getWidth()) {
        leftPos = getWidth() - measurementTimeInfo["width"];
    }

    timeInfo.style.top = (measurementRange["top"] - measurementTimeInfo["height"] - 10) + "px";
    timeInfo.style.left = leftPos + "px";

    let currentTime = timeInfo.querySelector("#current");
    currentTime.textContent = getReadableTime(rangeEvent.target.value);
}

/*
 * Funktion: generatePlaylistInfo()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  song: (Object) Die Songs, welche in der Playlist sind
 *
 * Generiert ein Cover aus vier Liedern für eine Playlist
 * Generiert die Künstler für die Playlist
 */
async function generatePlaylistInfo(song) {
    const info = {"cover": null, "artists": ""};
    const count = song["playlist"]["count"];

    delete song["playlist"]["count"];

    let playlist = Object.values(song["playlist"])
    playlist = playlist.sort(() => 0.5 - Math.random());

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.canvas.width = 160;
    context.canvas.height = 160;

    for (let i = 0, j = 0; i < 4; i++) {
        if (i % 2 === 0 && i !== 0) {
            j++;
        }

        const image = new Image();
        image.src = "system/img/" + playlist[i]["cover"].toString() + "?size=80";

        await new Promise((resolve) => {
            image.onload = () => {
                context.drawImage(image, (i % 2) * 80, (j % 2) * 80, 80, 80);
                resolve();
            };
        });
    }

    info["cover"] = context.canvas.toDataURL("image/png");

    let artistCount = 0;
    for (let i = 0; i < count; i++) {
        if (artistCount >= 4) {
            break;
        }
        const artists = song["playlist"][i]["artist"].split(/[,&]+/).map(artist => artist.trim());
        for (let artist of artists) {
            if (artistCount >= 4) {
                break;
            }
            if (info["artists"].includes(artist)) {
                continue;
            }
            info["artists"] += artist + ", ";
            artistCount++;
        }
    }

    info["artists"] = info["artists"].substring(0, info["artists"].length - 2)
    if (artistCount > 4) {
        info["artists"] += " and more..";
    }

    return info;
}

// TODO: Comment
function getTextWidth(text, font, size) {
    const tempElement = document.createElement("span");
    tempElement.innerHTML = text;
    tempElement.style.font = font;
    tempElement.style.fontSize = size;
    tempElement.style.visibility = "hidden";
    tempElement.style.whiteSpace = "nowrap";

    document.body.appendChild(tempElement);

    const textWidth = tempElement.offsetWidth;

    document.body.removeChild(tempElement);

    return textWidth;
}

/*
 * Funktion: generateTableHead()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  columns: (Object) Die Daten, welche verarbeitet werden sollen
 *
 * Generiert eine Tabelle aus den Schlüssel (Table head)
 */
function generateTableHead(columns) {
    const fragment = document.createDocumentFragment();
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");

    for (const column of columns) {
        const th = document.createElement("th");
        th.textContent = column;
        tr.appendChild(th);
    }

    thead.appendChild(tr);
    fragment.appendChild(thead);

    return fragment;
}

/*
 * Funktion: generateTableBody()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  content: (String) Der Inhalt der Zelle
 *
 * Generiert eine Zelle mit dem Inhalt
 * Je nach Inhalt wird die Zelle zusätzlich grün oder rot
 * */
function createCell(content) {
    const cell = document.createElement('td');
    const div = document.createElement('div');
    div.className = 'truncate';

    const contentDiv = document.createElement('div');
    contentDiv.className = `content ${(() => {
        switch (content) {
            case 'ACCEPT':
                return 'green';
            case 'DROP':
                return 'red';
            default:
                return '';
        }
    })()}`;
    contentDiv.dataset.title = content;
    contentDiv.textContent = content;

    const spacer = document.createElement('div');
    spacer.className = 'spacer';
    spacer.textContent = content;

    const span = document.createElement('span');
    span.innerHTML = '&nbsp';

    div.append(contentDiv, spacer, span);
    cell.appendChild(div);

    return cell;
}

/*
 * Funktion: generateTableBody()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  data: (Object) Die Daten, welche verarbeitet werden sollen
 *  columns: (Array) Definiert die Spalten der Tabelle
 *  tbody: (Object) Definiert den Table Body
 *
 * Erstellt einen Table Body, wenn keiner mitgesendet wird
 * Generiert die Tabellenzeilen aus den Daten
 */
async function generateTableBody(data, columns, tbody = null, cover = null, callback = null) {
    if (!tbody) {
        tbody = document.createElement('tbody');
    }

    const fragment = document.createDocumentFragment();
    const lowerColumns = columns.map(column => column.toLowerCase());
    const rows = Object.values(data);

    for (const [index, row] of rows.entries()) {

        const tr = document.createElement('tr');
        if (tr && row.id) {
            tr.dataset.id = row.id;
        }

        tr.dataset.key = index;

        if (!row['playlist']) {
            if (cover) {
                const td = document.createElement('td');
                const div = document.createElement('div');

                div.className = 'cover';
                div.style.backgroundImage = `url('${cover}')`;
                div.style.backgroundPositionX = `-${row['coverPos'] / 200 * 35}px`;

                td.appendChild(div);
                tr.appendChild(td);
            } else if (row.cover) {
                const td = document.createElement('td');
                const div = document.createElement('div');

                div.className = 'cover';
                div.style.backgroundImage = `url('${row.cover + "?size=35"}')`;

                td.appendChild(div);
                tr.appendChild(td);
            }

            lowerColumns.forEach(column => {
                if (column !== 'cover') {
                    const content = row[column] !== undefined ? row[column] : '';
                    const cell = createCell(content, column);
                    tr.appendChild(cell);
                }
            });
        } else {
            const info = await generatePlaylistInfo(row);

            const coverDiv = document.createElement('div');
            coverDiv.className = 'cover';
            coverDiv.style.backgroundImage = `url('${info.cover}')`;

            const coverTd = document.createElement('td');
            coverTd.appendChild(coverDiv);

            const nameTd = createCell(row.name);
            const artistTd = createCell(info.artists);
            artistTd.colSpan = 2;

            tr.append(coverTd, nameTd, artistTd);
        }

        fragment.appendChild(tr);

        if (typeof callback === "function") {
            callback(row, fragment, tr, index);
        }
    }

    tbody.appendChild(fragment);
    return tbody;
}

// TODO: Comment
function setPositionState(length, position) {
    if ('mediaSession' in navigator) {
        navigator.mediaSession.setPositionState({
            duration: length, playbackRate: 1, position: position
        });
    }
}

/*
 * Funktion: removeFromObject()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  object: (Object): Das zu bearbeitende Objekt
 *  toRemove: (Object/String): Die Schlüssel die entfernt werden sollen
 *
 * Entfernt ein oder mehrere Schlüssel in einem Objekt, rekursiv
 */
function removeFromObject(object, toRemove = null, recursive = true) {
    let cleaned;

    if (object instanceof Object && object instanceof Array) {
        cleaned = [];

        for (let value of object) {
            if (value !== toRemove && !toRemove.includes(value)) {
                cleaned.push(value);
            }
        }
    } else {
        cleaned = {};

        for (let [key, value] of Object.entries(object)) {

            if (key !== toRemove && !toRemove.includes(key)) {
                if (typeof value === 'object' && recursive) {
                    cleaned[key] = removeFromObject(Object.assign({}, value), toRemove);
                } else {
                    if (!isNum(key)) {
                        cleaned[key] = value;
                    } else {
                        if (!Array.isArray(cleaned)) {
                            cleaned = [];
                        }
                        cleaned.push(value);
                    }
                }
            }
        }
    }

    return cleaned;
}

/*
 * Funktion: generateNumericalOrder()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  object: (Object): Das zu bearbeitende Objekt
 *
 * Erstellt ein neues Array ohne Lücken
 * Generiert den Index neu (zählt um eins hoch)
 */
function generateNumericalOrder(object) {
    let cleaned = [];

    for (let value of Object.values(object)) {
        cleaned.push(value);
    }

    return cleaned;
}

/*
 * Funktion: isNum()
 * Autor: Bernardo de Oliveira
 * Argumente:
 *  val: (String) Definiert die Zeichenkette welche überprüft werden soll
 *
 * isNaN überprüft, ob eine Zeichenkette keine Zahl ist
 * Falls es keine ist, wird TRUE zurückgegeben
 * Falls es eine ist, wird FALSE zurückgegeben
 *
 * Durch das Ausrufezeichen vor dem Return negiert die Ausgabe, somit ist eine Zahl TRUE und keine FALSE
 */
function isNum(val) {
    return !isNaN(val);
}


let queueRenderGeneration = 0;

async function refreshQueueView() {
    const generation = ++queueRenderGeneration;
    const snapshot = playlist.slice();

    changedQueue = true;

    const listView = await generateQueueView(snapshot);

    // A newer rendering operation has already been requested.
    if (generation !== queueRenderGeneration) {
        return;
    }

    // The playlist has changed while the view was being generated.
    if (
        snapshot.length !== playlist.length
        || snapshot.some((song, index) => song !== playlist[index])
    ) {
        return;
    }

    const queue = document.querySelector("#queueView #queue");

    queue.replaceChildren(listView);

    queue.style.right = queue.scrollHeight > queue.clientHeight
        ? "-10px"
        : "0";

    changedQueue = false;

    updatePlaying();
}
