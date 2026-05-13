# iframe scrollfix · live demo

A one-page demo that shows how to make a cross-origin eko iframe pass
vertical scroll through to the host page on Android Chrome and desktop
browsers (matching what iOS Safari already does natively).

The whole thing is **one script tag + one iframe tag**. No build, no
bundler, no framework.

## What's in this repo

| File | Role |
| --- | --- |
| `test-shopify.html` | The demo page. One iframe, one script tag, some filler so you can see the page scroll. |
| `eko-scroll-passthrough.js` | The parent-side library. ~8 KB, IIFE, auto-installs on load. Listens for `eko.project.scroll` postMessages from the iframe and applies them via `window.scrollBy`. |
| `shared.css` | Page styling for the demo only. Not needed for the actual install. |

## How it works (30-second version)

```
+-------------------+        postMessage         +-------------------+
|  eko iframe       | -------------------------> |  this host page   |
|  (eko runtime)    |  { type:                   |                   |
|                   |    'eko.project.scroll',   |  eko-scroll-      |
|  - wheel          |    data: { deltaY: <n> } } |  passthrough.js   |
|  - vertical touch |                            |                   |
|  - momentum       |                            |  window.scrollBy  |
+-------------------+                            +-------------------+
```

iOS Safari natively passes vertical pan gestures from a cross-origin
iframe to the parent. Android Chrome and desktop browsers do not — the
iframe captures the input and the host page sits still. This demo
proves the relay works against the live eko build deployed at
`batataplay.eko.com`.

## Run it locally

### Prerequisites

- Python 3 (preinstalled on macOS) **or** any other static file server
  you prefer (`npx serve`, `caddy file-server`, etc.).
- A modern browser (Chrome, Safari, Firefox, Edge — all fine).

### Steps

```bash
git clone https://github.com/johnrbell/iframe_scrollfix.git
cd iframe_scrollfix
python3 -m http.server 8080
```

Then open <http://localhost:8080/test-shopify.html> in your browser.
Drag vertically inside the eko iframe — the status pill in the top
right corner should flip to green ("relay live · dy=…") and the page
should scroll under the iframe.

If you'd rather avoid Python:

```bash
npx serve -l 8080
# or
python -m SimpleHTTPServer 8080   # python 2
```

…anything that serves the current directory as static files works.

### Test on a real phone over Wi-Fi

The whole point of this demo is to confirm scroll passthrough on
Android (and to verify it stays working on iOS). To test on your
actual phone:

1. Make sure the phone is on the **same Wi-Fi network** as your
   computer. No guest network with client isolation. No VPN on the
   computer.
2. Bind the dev server to all interfaces, not just loopback:
   ```bash
   python3 -m http.server 8080 --bind 0.0.0.0
   ```
3. Find your computer's LAN IP:
   - macOS:  `ipconfig getifaddr en0`
   - Linux:  `hostname -I | awk '{print $1}'`
   - Windows: `ipconfig` → look for "IPv4 Address"
4. Open `http://<your-lan-ip>:8080/test-shopify.html` on the phone.
   For example, `http://192.168.0.52:8080/test-shopify.html`.
5. Drag vertically inside the iframe and watch the page scroll.

If the phone can't reach the server, the usual culprits are:

- **macOS firewall** silently blocking inbound `:8080`. System
  Settings → Network → Firewall → allow `python3`, or just turn the
  firewall off temporarily.
- **Different subnet.** The phone shows `192.168.1.x` while the laptop
  shows `192.168.0.x`. That's two networks; reconnect to the same one.
- **AP / client isolation** on guest or coffee-shop Wi-Fi. The router
  is dropping device-to-device traffic. Use a personal hotspot, your
  home Wi-Fi, or run a tunnel like `cloudflared tunnel --url
  http://127.0.0.1:8080` instead.

### See what the relay is doing

The demo's status pill (top right) lights up on every accepted scroll
message — that's the cheapest "is it wired up?" signal.

For verbose console logging, edit `test-shopify.html` and flip
`debug: false` to `debug: true` inside the `EkoScrollfixConfig` block
near the bottom of the file. You'll get a `[eko-scrollfix] +<deltaY>`
line in DevTools for every accepted delta.

## Use it in production (Shopify / Webflow / Wix / plain HTML)

The production install is the same two tags you see in
`test-shopify.html`:

1. Upload `eko-scroll-passthrough.js` to your site's static assets.
2. Reference it once on any page that hosts an eko iframe:
   ```html
   <script src="/path/to/eko-scroll-passthrough.js" defer></script>
   ```
3. Make sure your eko iframe uses a `src` from `*.eko.com` (the
   script's origin allowlist is `^https?://(.+\.)?eko\.com$`).

### Shopify recipe

1. Online Store → Themes → ⋯ → Edit code → Assets → Add a new asset →
   upload `eko-scroll-passthrough.js`.
2. In `layout/theme.liquid`, add before the closing `</body>`:
   ```liquid
   <script src="{{ 'eko-scroll-passthrough.js' | asset_url }}" defer></script>
   ```
3. Drop the iframe wherever you want the player (a section, the
   product template, a custom block):
   ```liquid
   <div style="position: relative; width: 100%; aspect-ratio: 9/16; max-width: 480px; margin: 0 auto;">
     <iframe
       src="https://batataplay.eko.com/embed?id=wk6I8vFgP1"
       allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
       allowfullscreen
       referrerpolicy="no-referrer-when-downgrade"
       style="width: 100%; height: 100%; border: 0; display: block;"
     ></iframe>
   </div>
   ```

That's it. Open a product page on your phone and drag in the iframe —
the page should scroll.

## Configuration

Default behavior is "listen for messages from any `*.eko.com` origin,
scroll `window` by the reported delta, coalesce per animation frame,
apply with `behavior: 'instant'`." Override by setting
`window.EkoScrollfixConfig` **before** the script loads:

```html
<script>
  window.EkoScrollfixConfig = {
    origins: [/^https?:\/\/(.+\.)?eko\.com$/i],
    types:   ['eko.project.scroll', 'eko-scrollfix', 'smg-scroll'],
    target:  window,
    onScroll: function (deltaY, messageEvent) { /* return false to suppress default scroll */ },
    debug:   false,
    autoInstall: true
  };
</script>
<script src="eko-scroll-passthrough.js" defer></script>
```

Or call the API imperatively after load:

```js
EkoScrollfix.install({ debug: true });
EkoScrollfix.uninstall();
EkoScrollfix.isInstalled();   // boolean

// Multiple scroll containers? Skip the singleton:
var fix = EkoScrollfix.createInstance({ target: document.scrollingElement });
fix.install();
```

## Troubleshooting

**Drag inside the iframe doesn't scroll the page.** Open DevTools,
flip `debug: true` in `EkoScrollfixConfig`, reload, drag again. If you
see `[eko-scrollfix] +<n>` lines, the parent half is fine and the
problem is something else on the page (a wrapping `overflow:hidden`,
maybe). If you don't see them, the iframe isn't emitting — make sure
the iframe's `src` is on an `*.eko.com` origin and the page deploys
the runtime that includes the relay.

**Touches inside the iframe stop working.** This script doesn't touch
the iframe; it only listens for postMessages on `window`. If iframe
interactions break, it's unrelated.

**iOS doesn't seem to do anything.** It's not supposed to. iOS Safari
already passes vertical pan gestures from cross-origin iframes to the
parent, so the relay no-ops on iOS. Loading the script there is
harmless.

## License

MIT.
