/* Engraphō portfolio — vanilla JS, no dependencies.
 *  - full-page paging: one wheel gesture / swipe / key press = one screen
 *  - floating reveal of [data-reveal] elements when a screen becomes active
 *  - hero cross-fade slideshow
 *  - videos: play when their screen is entered, pause when left, no loop
 *  - Concept 4: one line per scroll step
 *  - orthographic carousel (arrows, drag / swipe, horizontal wheel, ← →)
 */
(() => {
  "use strict";

  const root = document.documentElement;
  const fp = document.getElementById("fp");
  const nav = document.getElementById("nav");
  const screens = Array.from(fp.querySelectorAll(".screen"));
  const last = screens.length - 1;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PAGE_MS = reduceMotion ? 50 : 1000;

  let index = 0;
  let locked = false;
  let animating = false;
  let quietTimer = 0;
  let animTimer = 0;
  const leaveTimers = new Map();

  /* ---------- viewport height (mobile browser bars) ---------- */
  let vh = window.innerHeight;
  function measure() {
    vh = window.innerHeight;
    root.style.setProperty("--app-h", vh + "px");
    fp.classList.add("no-anim");
    fp.style.transform = `translate3d(0, ${-index * vh}px, 0)`;
    void fp.offsetHeight;
    fp.classList.remove("no-anim");
    ortho && ortho.layout();
  }

  /* ---------- reveal order (stagger index per screen) ---------- */
  screens.forEach((s) => {
    s.querySelectorAll("[data-reveal]").forEach((el, i) => el.style.setProperty("--ri", i));
  });

  /* ---------- navigation helpers ---------- */
  const sectionFirst = {};
  screens.forEach((s, i) => {
    const sec = s.dataset.section;
    if (!(sec in sectionFirst)) sectionFirst[sec] = i;
  });
  const navLinks = Array.from(nav.querySelectorAll(".nav__variant--main [data-goto-section]"));

  function updateNav() {
    const s = screens[index];
    nav.dataset.theme = s.dataset.nav || "light";
    navLinks.forEach((a) => {
      const on = a.dataset.gotoSection === s.dataset.section;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
    const id = s.dataset.section;
    if (location.hash.slice(1) !== id) {
      history.replaceState(null, "", id === "hero" ? location.pathname + location.search : "#" + id);
    }
  }

  /* ---------- core paging ---------- */
  function lockFor(ms) {
    locked = true;
    animating = true;
    clearTimeout(animTimer);
    animTimer = setTimeout(() => {
      animating = false;
      armUnlock();
    }, ms);
  }
  // unlock only once the gesture has gone quiet (trackpad inertia keeps firing)
  function armUnlock() {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
      if (!animating) locked = false;
    }, 160);
  }

  function goTo(target, opts = {}) {
    target = Math.max(0, Math.min(last, target));
    if (target === index && !opts.force) return;
    const prev = index;
    index = target;

    fp.classList.toggle("no-anim", !!opts.instant);
    fp.style.transform = `translate3d(0, ${-index * vh}px, 0)`;
    if (opts.instant) {
      void fp.offsetHeight;
      fp.classList.remove("no-anim");
    }

    activate(screens[index], prev < index ? "down" : "up", opts.instant);
    if (prev !== index) deactivate(screens[prev], opts.instant);
    updateNav();
    warmVideos();
    if (!opts.instant) lockFor(PAGE_MS);
  }

  function activate(s, dir, instant) {
    clearTimeout(leaveTimers.get(s));
    s.classList.add("is-active");
    s.removeAttribute("inert");
    if (s === lines.screen) lines.enter(dir, instant);
    if (s.id === "hero") hero.start();
    // start videos once the page has (nearly) arrived
    setTimeout(() => {
      if (screens[index] === s) playVideos(s);
    }, instant ? 0 : PAGE_MS * 0.55);
  }

  function deactivate(s, instant) {
    pauseVideos(s);
    if (s.id === "hero") hero.stop();
    s.setAttribute("inert", "");
    // keep content visible while it slides away, then reset so it re-floats next time
    leaveTimers.set(
      s,
      setTimeout(() => {
        s.classList.remove("is-active");
        if (s === lines.screen) lines.reset();
        if (s.querySelector(".mood")) s.querySelector(".mood").classList.remove("is-on");
      }, instant ? 0 : PAGE_MS)
    );
  }

  function next() {
    if (screens[index] === lines.screen && lines.step()) {
      lockFor(650);
      return;
    }
    goTo(index + 1);
  }
  function prev() {
    goTo(index - 1);
  }

  /* ---------- input: wheel ---------- */
  window.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const ax = Math.abs(e.deltaX);
      const ay = Math.abs(e.deltaY);
      if (ax > ay && screens[index] === ortho.screen) {
        ortho.wheel(e.deltaX);
        return;
      }
      if (locked) {
        armUnlock();
        return;
      }
      if (ay < 4) return;
      e.deltaY > 0 ? next() : prev();
    },
    { passive: false }
  );

  /* ---------- input: keyboard ---------- */
  window.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    const inVideo = t && t.tagName === "VIDEO";
    const k = e.key;
    if (k === "ArrowDown" || k === "PageDown" || (k === " " && !inVideo && !e.shiftKey)) {
      e.preventDefault();
      if (!locked) next();
    } else if (k === "ArrowUp" || k === "PageUp" || (k === " " && e.shiftKey)) {
      e.preventDefault();
      if (!locked) prev();
    } else if (k === "Home") {
      e.preventDefault();
      goTo(0);
    } else if (k === "End") {
      e.preventDefault();
      goTo(last);
    } else if ((k === "ArrowLeft" || k === "ArrowRight") && screens[index] === ortho.screen && !inVideo) {
      e.preventDefault();
      ortho.go(k === "ArrowRight" ? 1 : -1);
    }
  });

  /* ---------- input: touch swipe ---------- */
  let tStart = null;
  window.addEventListener(
    "touchstart",
    (e) => {
      const p = e.touches[0];
      tStart = { x: p.clientX, y: p.clientY, t: Date.now() };
    },
    { passive: true }
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      if (e.target.closest && e.target.closest("video[controls]")) return;
      e.preventDefault(); // no rubber-band scrolling of the page itself
    },
    { passive: false }
  );
  window.addEventListener(
    "touchend",
    (e) => {
      if (!tStart) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - tStart.x;
      const dy = p.clientY - tStart.y;
      tStart = null;
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx)) return;
      if (locked) return;
      dy < 0 ? next() : prev();
    },
    { passive: true }
  );

  /* ---------- nav clicks ---------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-goto], [data-goto-section]");
    if (!a) return;
    e.preventDefault();
    if (a.dataset.gotoSection) goTo(sectionFirst[a.dataset.gotoSection]);
    else goTo(a.dataset.goto === "last" ? last : +a.dataset.goto);
  });

  // keyboard focus inside another screen → bring that screen in
  document.addEventListener("focusin", (e) => {
    const s = e.target.closest && e.target.closest(".screen");
    if (s && screens.indexOf(s) !== index) goTo(screens.indexOf(s));
    document.scrollingElement.scrollTop = 0;
  });

  /* ---------- videos ---------- */
  function playVideos(s) {
    s.querySelectorAll("video[data-autoplay]").forEach((v) => {
      if (v.ended || v.dataset.failed) return; // stay on the last frame
      if (!v.dataset.started) v.muted = true; // autoplay policy; controls can unmute
      v.dataset.started = "1";
      if (v.preload !== "auto") v.preload = "auto";
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    });
  }
  function pauseVideos(s) {
    s.querySelectorAll("video").forEach((v) => {
      if (!v.paused) v.pause();
    });
  }
  // buffer the neighbours of the current screen
  function warmVideos() {
    [index - 1, index + 1].forEach((i) => {
      const s = screens[i];
      if (!s) return;
      s.querySelectorAll("video[data-autoplay]").forEach((v) => {
        if (v.preload === "none") v.preload = "metadata";
      });
    });
  }
  document.querySelectorAll("video").forEach((v) => {
    v.loop = false;
    // a missing file must not break anything: keep the poster
    const src = v.querySelector("source");
    if (src) src.addEventListener("error", () => (v.dataset.failed = "1"));
  });

  /* ---------- hero dissolve ---------- */
  const hero = (() => {
    const slides = Array.from(document.querySelectorAll(".hero-slide"));
    let cur = 0;
    let timer = 0;
    const HOLD = 3800;
    function advance() {
      const nextI = (cur + 1) % slides.length;
      const img = slides[nextI];
      const ready = img.complete && img.naturalWidth ? Promise.resolve() : img.decode ? img.decode() : Promise.resolve();
      ready
        .catch(() => {})
        .then(() => {
          slides[cur].classList.remove("is-current");
          img.classList.add("is-current");
          cur = nextI;
          timer = setTimeout(advance, HOLD);
        });
    }
    return {
      start() {
        if (timer || slides.length < 2) return;
        timer = setTimeout(advance, HOLD);
      },
      stop() {
        clearTimeout(timer);
        timer = 0;
      },
    };
  })();

  /* ---------- Concept 4: line by line ---------- */
  const lines = (() => {
    const screen = document.querySelector('[data-steps="lines"]');
    const items = screen ? Array.from(screen.querySelectorAll(".line")) : [];
    let shown = 0;
    let t = 0;
    function render() {
      items.forEach((el, i) => el.classList.toggle("is-shown", i < shown));
    }
    return {
      screen,
      enter(dir, instant) {
        clearTimeout(t);
        if (dir === "up" || reduceMotion) {
          // coming back from below: show everything, staggered
          items.forEach((el, i) => {
            el.style.transitionDelay = instant ? "0s" : 250 + i * 120 + "ms";
          });
          shown = items.length;
          render();
          setTimeout(() => items.forEach((el) => (el.style.transitionDelay = "")), 1200);
        } else {
          shown = 0;
          render();
          t = setTimeout(() => {
            shown = Math.max(shown, 1);
            render();
          }, instant ? 0 : PAGE_MS * 0.6);
        }
      },
      step() {
        if (shown >= items.length) return false;
        shown++;
        render();
        return true;
      },
      reset() {
        clearTimeout(t);
        shown = 0;
        render();
      },
    };
  })();

  /* ---------- Concept 3: tap to show the veil on touch screens ---------- */
  const mood = document.querySelector(".mood");
  if (mood && window.matchMedia("(hover: none)").matches) {
    mood.addEventListener("click", () => mood.classList.toggle("is-on"));
  }

  /* ---------- orthographic carousel ---------- */
  const ortho = (() => {
    const screen = document.querySelector(".s-ortho") && document.querySelector(".s-ortho").closest(".screen");
    if (!screen) return { screen: null, layout() {}, go() {}, wheel() {} };
    const viewport = screen.querySelector(".ortho__viewport");
    const slides = Array.from(screen.querySelectorAll(".ortho__slide"));
    const labels = Array.from(screen.querySelectorAll(".ortho__label"));
    const n = slides.length;
    let pos = 0; // continuous position (may grow beyond n; wrapped when drawn)
    let wheelAcc = 0;
    let wheelLock = false;

    const mod = (a, m) => ((a % m) + m) % m;
    const compact = () => window.matchMedia("(max-aspect-ratio: 6/5), (max-width: 760px)").matches;
    function spacing() {
      const u = Math.min(window.innerWidth / 1440, vh / 900);
      return compact() ? window.innerWidth * 0.62 : 560 * u;
    }
    function layout(p = pos) {
      const sp = spacing();
      slides.forEach((el, i) => {
        let d = mod(i - p + n / 2, n) - n / 2; // shortest signed distance
        const ad = Math.abs(d);
        const scale = 1 - Math.min(ad, 1) * 0.3;
        const op = ad <= 1 ? 1 - ad * 0.82 : Math.max(0, 0.18 * (2 - ad));
        el.style.transform = `translate3d(${d * sp}px,0,0) scale(${scale})`;
        el.style.opacity = op.toFixed(3);
        el.style.zIndex = String(10 - Math.round(ad * 2));
        el.setAttribute("aria-hidden", ad > 0.5 ? "true" : "false");
      });
      const cur = mod(Math.round(p), n);
      labels.forEach((l, i) => l.classList.toggle("is-current", i === cur));
    }
    function go(dir) {
      pos = Math.round(pos) + dir;
      layout();
    }

    // drag / swipe
    let drag = null;
    viewport.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, start: pos, moved: false, id: e.pointerId };
      viewport.setPointerCapture(e.pointerId);
    });
    viewport.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        viewport.classList.add("is-dragging");
      }
      pos = drag.start - dx / spacing();
      layout();
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      viewport.classList.remove("is-dragging");
      if (drag.moved) {
        const th = Math.min(80, spacing() * 0.12);
        pos = drag.start + (dx < -th ? 1 : dx > th ? -1 : 0);
        layout();
      }
      drag = null;
    }
    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
    // a horizontal swipe on touch must not also page vertically
    viewport.addEventListener("touchend", (e) => e.stopPropagation(), { passive: true });

    screen.querySelector(".ortho__arrow--prev").addEventListener("click", () => go(-1));
    screen.querySelector(".ortho__arrow--next").addEventListener("click", () => go(1));

    function wheel(dx) {
      if (wheelLock) return;
      wheelAcc += dx;
      if (Math.abs(wheelAcc) > 40) {
        go(wheelAcc > 0 ? 1 : -1);
        wheelAcc = 0;
        wheelLock = true;
        setTimeout(() => (wheelLock = false), 750);
      }
    }

    layout();
    return { screen, layout, go, wheel };
  })();

  /* ---------- boot ---------- */
  screens.forEach((s) => s.setAttribute("inert", ""));
  window.addEventListener("resize", measure);
  window.addEventListener("orientationchange", () => setTimeout(measure, 250));
  measure();

  const fromHash = location.hash.slice(1);
  const start = fromHash in sectionFirst ? sectionFirst[fromHash] : 0;
  requestAnimationFrame(() => goTo(start, { instant: true, force: true }));
  window.engrapho = { goTo, get index() { return index; } }; // handy for debugging

  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (h in sectionFirst) goTo(sectionFirst[h]);
  });
})();
