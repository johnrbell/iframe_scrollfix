/*!
 * eko-scroll-passthrough — v1.3.0
 *
 * Drop-in parent-side listener that lets touch / wheel input starting
 * inside an eko iframe scroll the host page. Pairs with the iframe-side
 * relay built into eko's runtime EmbedApiBridge.
 *
 * Two message envelopes are accepted:
 *
 *   1. EmbedAPI v2 envelope (current — emitted by every eko iframe):
 *        { source: 'eko.embedapi', type: 'eko.project.scroll',
 *          data: { deltaY: <number> }, ... }
 *
 *   2. Legacy flat shape (older brand-themed relays):
 *        { type: 'eko-scrollfix' | 'smg-scroll', deltaY: <number> }
 *
 * Incoming deltas are coalesced per animation frame and applied with
 * `behavior: 'instant'` so no browser-level smooth-scroll layer kicks in.
 * The iframe already coalesces its emissions per animation frame, so the
 * net path is iframe-rAF -> postMessage -> parent-rAF -> instant scrollBy.
 *
 * Out of the box (zero config): include this script anywhere on a page
 * that hosts an eko iframe and the page will scroll naturally on Android
 * and desktop the way it already does on iOS Safari.
 *
 *   <script src="eko-scroll-passthrough.js" defer></script>
 *
 * To override defaults, set window.EkoScrollfixConfig BEFORE this script
 * runs, or call EkoScrollfix.install(config) imperatively. See README.md.
 *
 * License: MIT
 */
(function (root) {
    'use strict';

    var DEFAULT_CONFIG = {
        // RegExp(s) (or strings) of trusted iframe origins. A message must
        // come from an origin matching one of these patterns to be honored.
        origins: [/^https?:\/\/(.+\.)?eko\.com$/i],

        // postMessage `data.type` strings to handle. The current eko runtime
        // emits `eko.project.scroll`; the other two are kept for backward
        // compatibility with older brand-themed relays (`eko-scrollfix`,
        // `smg-scroll`).
        types: ['eko.project.scroll', 'eko-scrollfix', 'smg-scroll'],

        // Element or window-like object to scroll. Anything with a
        // `scrollBy(x, y)` method works.
        target: null, // resolved to `window` at install time

        // Optional hook called for every accepted delta before scroll is
        // applied. Return `false` to suppress the default scroll for that
        // delta (useful if you want custom scroll containers, smooth
        // scroll, analytics, etc.).
        onScroll: null,

        // Set true to log accepted/rejected messages to the console (debug).
        debug: false
    };

    function makeOriginMatcher(origins) {
        var patterns = (origins || []).map(function (o) {
            if (o instanceof RegExp) return o;
            if (typeof o === 'string') {
                // Treat plain strings as exact-match origins
                return new RegExp('^' + o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
            }
            return null;
        }).filter(Boolean);
        return function (origin) {
            for (var i = 0; i < patterns.length; i++) {
                if (patterns[i].test(origin)) return true;
            }
            return false;
        };
    }

    function createInstance(userConfig) {
        var config = {};
        var k;
        for (k in DEFAULT_CONFIG) {
            if (Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, k)) {
                config[k] = DEFAULT_CONFIG[k];
            }
        }
        if (userConfig) {
            for (k in userConfig) {
                if (Object.prototype.hasOwnProperty.call(userConfig, k)) {
                    config[k] = userConfig[k];
                }
            }
        }
        if (!config.target) config.target = root;

        var originAllowed = makeOriginMatcher(config.origins);
        var typeSet = {};
        (config.types || []).forEach(function (t) { typeSet[t] = true; });

        var listening = false;
        var rafFn = root.requestAnimationFrame
            || function (cb) { return root.setTimeout(cb, 16); };

        var pendingDelta = 0;
        var rafScheduled = false;

        function flush() {
            rafScheduled = false;
            var dy = pendingDelta;
            pendingDelta = 0;
            if (!dy || !config.target || typeof config.target.scrollBy !== 'function') return;
            // Object form with behavior:'instant' opts out of any browser-level
            // smooth-scroll layer (CSS `scroll-behavior: smooth`, OS reduce-
            // motion, etc.) that would otherwise feel laggy/floaty.
            config.target.scrollBy({ top: dy, left: 0, behavior: 'instant' });
        }

        // Resolves a delta from either envelope shape:
        //   - EmbedAPI v2:   { type, data: { deltaY }, ... }   (deltaY nested)
        //   - Legacy flat:   { type, deltaY }                  (deltaY top-level)
        function extractDeltaY(data) {
            if (typeof data.deltaY === 'number' && isFinite(data.deltaY)) {
                return data.deltaY;
            }
            if (data.data && typeof data.data.deltaY === 'number' && isFinite(data.data.deltaY)) {
                return data.data.deltaY;
            }
            return null;
        }

        function onMessage(e) {
            if (!originAllowed(e.origin)) {
                if (config.debug) console.log('[eko-scrollfix] reject origin', e.origin);
                return;
            }
            var data = e.data;
            if (!data || typeof data !== 'object' || !typeSet[data.type]) return;
            var dy = extractDeltaY(data);
            if (dy === null || !dy) return;

            if (typeof config.onScroll === 'function') {
                if (config.onScroll(dy, e) === false) return;
            }

            pendingDelta += dy;
            if (!rafScheduled) {
                rafScheduled = true;
                rafFn(flush);
            }
            if (config.debug) console.log('[eko-scrollfix] +', dy);
        }

        function install() {
            if (listening) return api;
            root.addEventListener('message', onMessage, false);
            listening = true;
            return api;
        }

        function uninstall() {
            if (!listening) return api;
            root.removeEventListener('message', onMessage, false);
            listening = false;
            pendingDelta = 0;
            rafScheduled = false;
            return api;
        }

        var api = {
            install: install,
            uninstall: uninstall,
            isInstalled: function () { return listening; },
            getConfig: function () { return config; }
        };
        return api;
    }

    // Public API. Singleton-by-default (most pages will only call install()
    // once with no args), but createInstance() is exposed for power users
    // who want multiple targets or extra origins on the same page.
    var defaultInstance = null;
    var EkoScrollfix = {
        install: function (config) {
            if (!defaultInstance) defaultInstance = createInstance(config || root.EkoScrollfixConfig);
            return defaultInstance.install();
        },
        uninstall: function () { return defaultInstance && defaultInstance.uninstall(); },
        isInstalled: function () { return !!defaultInstance && defaultInstance.isInstalled(); },
        createInstance: createInstance,
        version: '1.3.0'
    };

    // UMD-ish export
    if (typeof module === 'object' && module && typeof module.exports === 'object') {
        module.exports = EkoScrollfix;
    } else {
        root.EkoScrollfix = EkoScrollfix;
    }

    // Auto-install on script load unless explicitly disabled by setting
    // window.EkoScrollfixConfig = { autoInstall: false } before this loads.
    var auto = root.EkoScrollfixConfig;
    if (!auto || auto.autoInstall !== false) {
        EkoScrollfix.install(auto);
    }
})(typeof window !== 'undefined' ? window : this);
