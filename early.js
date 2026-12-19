// TogOtter Watch Party Bridge v5.9 - Early guard (starts with the page, before the movie player)
// Movie players (Netflix, Max, ...) often catch every click on the page. This tiny script listens first,
// so presses on the TogOtter card in the movie (the button and the x) reach the card and not the player.
(function () {
    if (globalThis.__togotterEarly) return;
    globalThis.__togotterEarly = true;
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'].forEach(function (type) {
        window.addEventListener(type, function (e) {
            var press = globalThis.__togotterPress;      // set by content.js once it runs
            if (typeof press === 'function') press(e, type);
        }, true);
    });
})();
