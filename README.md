# Omkar S. Tupe — Personal Portfolio

Interactive, scroll-driven personal portfolio website for **Omkar S. Tupe**, student at NIAT (NxtWave), Alard University.

Built with plain **HTML**, **CSS**, **JavaScript (ES modules)**, and a custom **WebGL2** glowing gold fibre engine with two-level Gaussian bloom, no build step, and configured for **Firebase Hosting**.

## Project Structure

- `index.html` — Fixed stage, scroll track, 4 story moments, and interactive portfolio dashboard
- `styles.css` — Warm near-black (`#0e0904`) & gold palette, `--u` responsive scaling, `360px+` mobile layout, and `prefers-reduced-motion` support
- `fibre-engine.js` — WebGL2 instanced strand, particle wall, bokeh, Catmull-Rom satin tube, radial iris, and 2-level separable bloom renderer
- `script.js` — Exponential scroll smoothing, monotone cubic (Fritsch–Carlson) keyframe tracks, glyph scramble, and dashboard tab controls
- `firebase.json` — Firebase Hosting configuration serving the root directory

## Local Setup

Because `script.js` uses ES modules (`type="module"`), serve the folder over a local HTTP server rather than opening `index.html` via `file://`:

```bash
# Python 3
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Deploy to Firebase Hosting

1. Install the Firebase CLI (if not already installed):

```bash
npm install -g firebase-tools
```

2. Sign in to Firebase:

```bash
firebase login
```

3. Connect this folder to your Firebase project:

```bash
firebase use --add
```

4. Deploy to Firebase Hosting:

```bash
firebase deploy --only hosting
```
