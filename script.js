import { FibreEngine } from "./fibre-engine.js";

/* ==========================================================================
   Monotone Cubic (Fritsch-Carlson) Keyframe Track
   ========================================================================== */
function createTrack(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]);
  const ys = keys.map((k) => k[1]);
  const ds = new Array(n - 1);
  const ms = new Array(n).fill(0);

  for (let i = 0; i < n - 1; i++) {
    ds[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
  }

  // Flat tangents at both ends, Fritsch-Carlson interior
  for (let i = 1; i < n - 1; i++) {
    if (ds[i - 1] * ds[i] <= 0) {
      ms[i] = 0;
    } else {
      const w1 = 2 * (xs[i + 1] - xs[i]) + (xs[i] - xs[i - 1]);
      const w2 = (xs[i + 1] - xs[i]) + 2 * (xs[i] - xs[i - 1]);
      ms[i] = (w1 + w2) / (w1 / ds[i - 1] + w2 / ds[i]);
    }
  }

  return function evalTrack(x) {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * ys[i] + h10 * h * ms[i] + h01 * ys[i + 1] + h11 * h * ms[i + 1];
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

/* ==========================================================================
   Piecewise-linear sSm -> tau
   s:   0,   2.5, 3.0, 10.5, 11.1, 18.0
   tau: 3.2, 5.7, 7.0, 14.5, 15.7, 22.6
   ========================================================================== */
const S_PTS = [0, 2.5, 3.0, 10.5, 11.1, 18.0];
const TAU_PTS = [3.2, 5.7, 7.0, 14.5, 15.7, 22.6];

function sToTau(s) {
  if (s <= S_PTS[0]) return TAU_PTS[0];
  if (s >= S_PTS[S_PTS.length - 1]) return TAU_PTS[TAU_PTS.length - 1];
  for (let i = 0; i < S_PTS.length - 1; i++) {
    if (s <= S_PTS[i + 1]) {
      const f = (s - S_PTS[i]) / (S_PTS[i + 1] - S_PTS[i]);
      return TAU_PTS[i] + f * (TAU_PTS[i + 1] - TAU_PTS[i]);
    }
  }
  return TAU_PTS[TAU_PTS.length - 1];
}

/* ==========================================================================
   Story Tracks over tau
   ========================================================================== */
const tracks = {
  // Intro length & density (time in seconds)
  introLen: createTrack([[0.2, 0], [0.4, 0.26], [0.6, 0.43], [1.0, 0.72], [1.5, 0.9], [2.1, 1.0]]),

  // Camera
  dolly: createTrack([[3.2, 0], [3.6, 0.5], [4.0, 2.4], [4.4, 3.2], [5.4, 3.5], [7.2, 2.8], [9.5, 0.8], [11.5, 0]]),
  yaw: createTrack([[3.2, 0], [4.4, 0.18], [7.0, 0.14], [9.5, 0.04], [11.5, 0]]),

  // Hero fan
  heroOriginY: createTrack([[3.2, 0.55], [4.6, 0.80], [7.5, 0.80], [10.0, 0.65]]),
  heroOriginX: createTrack([[3.2, 1.0], [9.2, 1.0], [11.6, 1.35]]),
  heroWave: createTrack([[3.2, 0.012], [4.6, 0.23], [7.0, 0.20], [8.4, 0.08]]),
  heroCurl: createTrack([[3.2, 0.0], [4.6, 0.35], [7.0, 0.30], [8.4, 0.12]]),
  heroSpreadMul: createTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.38]]),
  heroDensMul: createTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.30]]),
  heroAlpha: createTrack([[3.2, 1.0], [7.0, 1.0], [8.4, 0.75], [9.2, 0.70], [11.6, 0.0]]),

  // Particle wall 1
  wallX: createTrack([[3.2, 0.47], [3.6, 0.48], [4.6, 0.53], [7.0, 0.55]]),
  wallBeads: createTrack([[3.2, 0.0], [3.4, 1.0], [7.2, 1.0], [8.2, 0.0]]),

  // Brush (460 strands)
  brushReveal: createTrack([[4.6, 0], [4.7, 0.2], [4.85, 0.38], [5.0, 0.52], [5.2, 0.68], [5.5, 0.86], [5.9, 1.0]]),
  brushAlpha: createTrack([[4.15, 0], [4.55, 0.9], [7.0, 1.0], [10.4, 0.9], [11.4, 0.0]]),
  brushWidth: createTrack([[4.6, 2.8], [7.0, 2.8], [8.2, 1.9]]),
  brushDroop: createTrack([[4.6, 2.2], [7.0, 2.0], [7.6, 0.9], [8.2, 0.2], [9.2, 0.1]]),
  brushSpread: createTrack([[4.6, 1.0], [7.0, 1.1], [8.2, 1.8], [9.5, 2.2]]),
  brushOriginX: createTrack([[4.6, 0.60], [7.0, 0.60], [9.6, 1.08]]),
  brushOriginY: createTrack([[4.6, 0.50], [7.0, 0.50], [9.6, 0.18]]),
  w2Dim: createTrack([[8.5, 0.0], [9.05, 1.0]]),
  w2X: createTrack([[8.5, 0.38], [9.1, 0.49], [9.25, 0.52], [9.8, 0.58], [10.5, 0.62], [11.5, 0.70]]),

  // Beam -> Hourglass -> Satin Tube
  beamAlpha: createTrack([[8.95, 0], [9.2, 1.0], [18.2, 1.0], [18.6, 0.0]]),
  beamReveal: createTrack([[9.0, 0], [9.3, 0.2], [9.6, 0.45], [10.0, 0.8], [10.4, 1.0]]),
  beamOriginX: createTrack([[9.0, 0.52], [9.5, 0.58], [10.0, 0.62], [10.5, 0.66], [11.5, 0.50]]),
  beamRoll: createTrack([
    [9.0, 0], [12.0, -0.35], [12.4, -0.52], [12.8, -0.7], [13.1, -1.15],
    [13.4, -1.8], [13.7, -2.62], [14.0, -3.1], [14.5, -Math.PI]
  ]),
  beamRingRad: createTrack([[9.0, 0.04], [10.8, 0.4], [12.0, 0.09], [13.4, 0.62], [14.5, 1.15], [15.7, 1.25], [16.4, 0.03]]),
  beamTwist: createTrack([[12.8, 0.0], [13.8, 0.6], [15.0, 2.75]]),
  beamHourglass: createTrack([[13.0, 0.0], [14.2, 1.0]]),
  beamWidth: createTrack([[9.0, 2.0], [13.4, 3.6], [14.5, 2.88], [16.4, 2.4]]),
  beamFocus: createTrack([[9.0, 6.0], [13.2, 15.0], [13.8, 6.0]]),
  tubeMix: createTrack([[15.7, 0.0], [16.4, 1.0]]),
  tubeScale: createTrack([[16.0, 0.7], [16.5, 0.82], [17.0, 0.98], [17.4, 1.08], [17.8, 1.22], [18.1, 1.5], [18.4, 1.9]]),
  tubeZ: createTrack([[16.0, 0.0], [16.5, 0.6], [17.0, 0.9], [17.4, 1.4], [18.0, 3.0], [18.4, 4.4]]),
  tubeX: createTrack([[16.0, 0.0], [18.4, 0.7]]),
  tubeTilt: createTrack([[16.0, 0.0], [18.4, 0.9]]),

  // Radial Iris
  irisAlpha: createTrack([[18.5, 0.0], [18.75, 1.0], [22.0, 0.75]]),
  irisInner: createTrack([[18.6, 0.03], [18.8, 0.04], [19.2, 0.09], [19.6, 0.16], [20.2, 0.32]]),
  irisOuter: createTrack([[18.6, 0.05], [18.8, 0.09], [19.2, 0.19], [19.6, 0.45], [20.2, 0.95]]),
  irisTilt: createTrack([[18.6, 0.8], [20.2, 0.5]]),
  irisY: createTrack([[18.6, 0.5], [20.2, 0.4]]),

  // Dashboard rise (0 -> 0.45 -> 0.85 -> 1)
  dashProgress: createTrack([[19.3, 0.0], [20.2, 0.45], [21.4, 0.85], [22.6, 1.0]])
};

/* ==========================================================================
   Text Scramble Helper
   ========================================================================== */
const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

class TextScramble {
  constructor(el, text, delay = 0) {
    this.el = el;
    this.text = text;
    this.delay = delay;
    this.started = false;
    this.done = false;
    this.startTime = 0;
  }

  trigger(now, immediate = false) {
    if (this.started) return;
    this.started = true;
    this.startTime = now + this.delay;
    if (immediate) {
      this.el.textContent = this.text;
      this.done = true;
    }
  }

  reset() {
    this.started = false;
    this.done = false;
  }

  update(now) {
    if (!this.started || this.done) return;
    const elapsed = now - this.startTime;
    if (elapsed < 0) return;

    const perGlyph = 0.028;
    const resolved = Math.floor(elapsed / perGlyph);
    if (resolved >= this.text.length) {
      this.el.textContent = this.text;
      this.done = true;
      return;
    }

    let html = "";
    for (let i = 0; i < this.text.length; i++) {
      const ch = this.text[i];
      if (ch === " " || i < resolved) {
        html += ch;
      } else {
        const rnd = SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
        html += `<span style="opacity:0.45">${rnd}</span>`;
      }
    }
    this.el.innerHTML = html;
  }
}

/* ==========================================================================
   Main Controller
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.getElementById("gl-canvas");
  const engine = new FibreEngine(canvas);

  const nav = document.getElementById("site-nav");
  const heroEl = document.getElementById("moment-hero");
  const heroDesc = heroEl.querySelector(".hero-desc");
  const heroPrimaryBtn = document.getElementById("hero-primary-btn");
  const heroSecBtns = [
    document.getElementById("hero-github-btn"),
    document.getElementById("hero-linkedin-btn"),
    document.getElementById("hero-email-btn")
  ];
  const secBEl = document.getElementById("moment-b");
  const secCEl = document.getElementById("moment-c");
  const dashEl = document.getElementById("dashboard-card");

  // Setup scrambles
  const heroScrambles = [];
  heroEl.querySelectorAll("[data-scramble]").forEach((el) => {
    const target = el.querySelector(".scramble-text") || el;
    const delay = parseFloat(el.dataset.delay || "0");
    heroScrambles.push(new TextScramble(target, el.dataset.scramble, delay));
  });

  const secBScrambles = [];
  secBEl.querySelectorAll("[data-scramble]").forEach((el) => {
    const target = el.querySelector(".scramble-text") || el;
    const delay = parseFloat(el.dataset.delay || "0");
    secBScrambles.push(new TextScramble(target, el.dataset.scramble, delay));
  });

  const secCScrambles = [];
  secCEl.querySelectorAll("[data-scramble]").forEach((el) => {
    const target = el.querySelector(".scramble-text") || el;
    const delay = parseFloat(el.dataset.delay || "0");
    secCScrambles.push(new TextScramble(target, el.dataset.scramble, delay));
  });

  // Dashboard tabs
  const tabButtons = document.querySelectorAll("[data-tab-btn]");
  const tabPanels = document.querySelectorAll("[data-tab-panel]");

  function activateTab(tabName) {
    tabButtons.forEach((btn) => {
      const active = btn.dataset.tabBtn === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    tabPanels.forEach((panel) => {
      const active = panel.dataset.tabPanel === tabName;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
    if (tabName === "certifications") {
      requestAnimationFrame(measurePdfPills);
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tabBtn));
  });

  // Jump links (nav & hero CTA)
  document.querySelectorAll("[data-jump-s]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      const targetS = parseFloat(el.dataset.jumpS || "0");
      const k = 0.22 * window.innerHeight;
      window.scrollTo({
        top: targetS * k,
        behavior: reducedMotion ? "auto" : "smooth"
      });
      if (el.dataset.tab) {
        activateTab(el.dataset.tab);
      }
    });
  });

  // Copy email helper
  const copyBtn = document.querySelector("[data-copy-email]");
  const copyFeedback = document.querySelector(".copy-feedback");
  if (copyBtn && copyFeedback) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(copyBtn.dataset.copyEmail);
        copyFeedback.textContent = "Copied!";
      } catch {
        copyFeedback.textContent = "Use email link";
      }
      setTimeout(() => { copyFeedback.textContent = ""; }, 2400);
    });
  }

  window.addEventListener("resize", () => engine.resize());

  // Measure PillNav-style rising circle fill diameter for .pill-pdf buttons
  function measurePdfPills() {
    document.querySelectorAll(".pill-pdf").forEach((pill) => {
      const w = pill.offsetWidth;
      const h = pill.offsetHeight;
      if (w > 0 && h > 0) {
        const reach = Math.ceil(2 * Math.sqrt((w / 2) ** 2 + h ** 2)) + 2;
        pill.style.setProperty("--pn-fill", `${reach}px`);
      }
    });
  }
  measurePdfPills();
  window.addEventListener("resize", measurePdfPills);

  // Animation loop state
  let sSm = 0;
  let lastTs = performance.now();
  const startTs = lastTs;
  let heroScrambleDone = false;

  if (reducedMotion) {
    nav.classList.add("is-visible");
    heroDesc.style.opacity = "1";
    heroPrimaryBtn.style.clipPath = "inset(0 0% 0 0 round 999px)";
    heroSecBtns.forEach((b) => { if (b) b.style.opacity = "1"; });
    heroScrambles.forEach((sc) => sc.trigger(0, true));
  }

  function tick(now) {
    const dt = Math.min(100, now - lastTs);
    lastTs = now;
    const tSec = (now - startTs) / 1000;

    // 1. Scroll smoothing
    const k = Math.max(1, 0.22 * window.innerHeight);
    const sTarget = Math.max(0, Math.min(18, window.scrollY / k));
    if (reducedMotion) {
      sSm = sTarget;
    } else {
      sSm = sTarget + (sSm - sTarget) * Math.exp(-dt / 150);
    }
    const tau = sToTau(sSm);

    // 2. Load intro (time-based)
    if (!reducedMotion) {
      if (tSec >= 0.067) nav.classList.add("is-visible");
      if (tSec >= 0.13 && !heroScrambleDone) {
        heroScrambles.forEach((sc) => sc.trigger(tSec, false));
        heroScrambleDone = true;
      }
      if (tSec >= 0.83) {
        const p = easeOutCubic((tSec - 0.83) / 0.30);
        heroPrimaryBtn.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0 round 999px)`;
      }
      if (tSec >= 0.97) {
        heroDesc.style.opacity = String(clamp01((tSec - 0.97) / 0.33));
      }
      if (tSec >= 1.17) {
        const op = String(clamp01((tSec - 1.17) / 0.13));
        heroSecBtns.forEach((b) => { if (b) b.style.opacity = op; });
      }
    }

    heroScrambles.forEach((sc) => sc.update(tSec));
    secBScrambles.forEach((sc) => sc.update(tSec));
    secCScrambles.forEach((sc) => sc.update(tSec));

    // 3. Text moments visibility & transforms
    // Hero slides up 75vh and fades out over tau 3.6 - 3.95
    const heroOut = smoothstep(3.6, 3.95, tau);
    heroEl.style.opacity = String(1 - heroOut);
    heroEl.classList.toggle("is-interactive", heroOut < 0.5);
    const isNarrow = window.innerWidth <= 820 || window.innerWidth < window.innerHeight;
    if (!isNarrow) {
      heroEl.style.transform = `translateY(calc(-50% - 140 * var(--u) - ${heroOut * 75}vh))`;
    } else {
      heroEl.style.transform = `translateY(${-heroOut * 40}vh)`;
    }

    // Section B: appears at tau 4.8, slides up & fades 7.0 - 7.9
    if (tau >= 4.75 && tau < 8.0) {
      secBScrambles.forEach((sc) => sc.trigger(tSec, reducedMotion));
    }
    const bIn = smoothstep(4.75, 5.15, tau);
    const bOut = smoothstep(7.0, 7.9, tau);
    secBEl.style.opacity = String(bIn * (1 - bOut));
    if (!isNarrow) {
      secBEl.style.transform = `translateY(calc(-50% + 66 * var(--u) - ${bOut * 55}vh))`;
    } else {
      secBEl.style.transform = `translateY(${-bOut * 35}vh)`;
    }

    // Section C: appears at tau 14.0, slides up & fades 15.75 - 16.45
    if (tau >= 13.95 && tau < 16.5) {
      secCScrambles.forEach((sc) => sc.trigger(tSec, reducedMotion));
    }
    const cIn = smoothstep(13.95, 14.35, tau);
    const cOut = smoothstep(15.75, 16.45, tau);
    secCEl.style.opacity = String(cIn * (1 - cOut));
    if (!isNarrow) {
      secCEl.style.transform = `translate(-50%, ${-cOut * 55}vh)`;
    } else {
      secCEl.style.transform = `translateY(${-cOut * 35}vh)`;
    }

    // Dashboard: rises from 62vh below, tilts 48deg -> 0deg over tau 19.3 - 22.6
    const dp = tracks.dashProgress(tau);
    const dashOpacity = smoothstep(19.2, 19.8, tau);
    dashEl.style.opacity = String(dashOpacity);
    dashEl.classList.toggle("is-interactive", dashOpacity > 0.4);
    const tilt = (1 - dp) * 48;
    const yOff = (1 - dp) * 62;
    dashEl.style.transform = `translate(-50%, ${yOff}vh) rotateX(${tilt}deg)`;

    // 4. WebGL2 render state
    const portrait = isNarrow ? 1.0 : 0.0;
    const introLen = reducedMotion ? 1.0 : tracks.introLen(tSec);
    const introDens = reducedMotion ? 1.0 : 0.3 + 0.7 * clamp01((tSec - 0.3) / 1.7);
    const bokehIntro = reducedMotion ? 1.0 : clamp01((tSec - 0.9) / 0.9);
    const bokehOut = 1.0 - smoothstep(3.3, 4.6, tau);
    const aspect = Math.max(0.4, window.innerWidth / Math.max(1, window.innerHeight));
    const hh = Math.tan((15 * Math.PI) / 180) * 6.0;
    const hw = hh * aspect;

    const dolly = tracks.dolly(tau);
    const yaw = tracks.yaw(tau);
    const heroLen = 2.1 * hw * (isNarrow ? 1.5 : 1.0);
    const heroSpread = 2.05 * (isNarrow ? 0.85 : 1.0) * tracks.heroSpreadMul(tau);
    const heroOrigY = isNarrow ? 0.36 : tracks.heroOriginY(tau);

    engine.render({
      time: tSec,
      tau,
      intro: introLen,
      scroll: sSm,
      portrait,
      hero: {
        mode: 0,
        dolly,
        yaw,
        focus: 6.0 - dolly * 0.9,
        dof: 0.38,
        width: 1.55,
        originX: tracks.heroOriginX(tau),
        originY: heroOrigY,
        length: heroLen,
        spread: heroSpread,
        reveal: introLen,
        density: introDens * tracks.heroDensMul(tau),
        alpha: tracks.heroAlpha(tau),
        waveAmp: tracks.heroWave(tau),
        droop: 0.15,
        curl: tracks.heroCurl(tau),
        wallX: tracks.wallX(tau),
        wallDim: reducedMotion ? 1.0 : clamp01((tSec - 1.9) / 1.1)
      },
      beads: {
        dolly,
        yaw,
        wallX: tracks.wallX(tau),
        alpha: tracks.wallBeads(tau),
        originY: heroOrigY,
        spread: heroSpread,
        length: heroLen,
        waveAmp: tracks.heroWave(tau),
        droop: 0.15
      },
      bokeh: {
        alpha: bokehIntro * bokehOut
      },
      brush: {
        mode: 1,
        dolly,
        yaw,
        focus: 6.0 + 2.8 * (1 - smoothstep(7.0, 8.0, tau)),
        dof: 0.35,
        width: tracks.brushWidth(tau),
        originX: tracks.brushOriginX(tau),
        originY: tracks.brushOriginY(tau),
        length: 1.3 * hw * (isNarrow ? 1.2 : 1.0),
        spread: tracks.brushSpread(tau),
        reveal: tracks.brushReveal(tau),
        density: 1.0,
        alpha: tracks.brushAlpha(tau),
        waveAmp: 0.16,
        droop: tracks.brushDroop(tau),
        curl: 0.12,
        wallX: tracks.w2X(tau),
        wallDim: tracks.w2Dim(tau)
      },
      beam: {
        mode: 2,
        dolly: 0,
        yaw: 0,
        focus: tracks.beamFocus(tau),
        dof: 0.42,
        width: tracks.beamWidth(tau),
        originX: tracks.beamOriginX(tau),
        originY: isNarrow ? 0.36 : 0.5,
        length: 1.6 * hw * (isNarrow ? 0.72 : 1.0),
        spread: 1.0,
        reveal: tracks.beamReveal(tau),
        density: 1.0,
        alpha: tracks.beamAlpha(tau),
        waveAmp: 0,
        droop: 0,
        curl: 0,
        wallX: 0,
        wallDim: 0,
        roll: tracks.beamRoll(tau),
        ringRad: tracks.beamRingRad(tau) * (isNarrow ? 0.68 : 1.0),
        twist: tracks.beamTwist(tau),
        hourglass: tracks.beamHourglass(tau),
        tubeMix: tracks.tubeMix(tau),
        tubeScale: tracks.tubeScale(tau) * (isNarrow ? 0.72 : 1.0),
        tubeZ: tracks.tubeZ(tau),
        tubeX: tracks.tubeX(tau),
        tubeTilt: tracks.tubeTilt(tau)
      },
      iris: {
        mode: 3,
        dolly: 0,
        yaw: 0,
        focus: 6.0,
        dof: 0.25,
        width: 1.4,
        originX: 0.5,
        originY: 0.5,
        length: 1.0,
        spread: 1.0,
        reveal: 1.0,
        density: 1.0,
        alpha: tracks.irisAlpha(tau),
        waveAmp: 0,
        droop: 0,
        curl: 0,
        wallX: 0,
        wallDim: 0,
        irisInner: tracks.irisInner(tau) * (isNarrow ? 0.68 : 1.0),
        irisOuter: tracks.irisOuter(tau) * (isNarrow ? 0.68 : 1.0),
        irisTilt: tracks.irisTilt(tau),
        irisY: isNarrow ? 0.32 : tracks.irisY(tau)
      }
    });

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
});
