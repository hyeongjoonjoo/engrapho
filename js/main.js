/* Engraphō portfolio — vanilla JS, no dependencies.
 *  - full-page paging: one wheel gesture / swipe / key press = one screen
 *  - floating reveal of [data-reveal] elements when a screen becomes active
 *  - hero cross-fade slideshow
 *  - videos: play when their screen is entered, pause when left; Feature 1–3
 *    loop, every other video stops on its last frame
 *  - Concept 4: one line per scroll step
 *  - Gallery + footer: the last screen scrolls inside; scrolling up past its
 *    top pages back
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
    if (s === gallery.screen && dir === "down" && !instant) gallery.scroller.scrollTop = 0;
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
        s.querySelectorAll(".is-on").forEach((el) => el.classList.remove("is-on"));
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
      const ay = Math.abs(e.deltaY);
      if (screens[index] === gallery.screen && !locked) {
        // native scrolling inside the gallery; page back only with a fresh
        // upward gesture that starts at the very top (not on leftover inertia)
        if (gallery.wheel(e)) return;
      }
      e.preventDefault();
      if (locked) {
        armUnlock();
        return;
      }
      if (ay < 4 || Math.abs(e.deltaX) > ay) return;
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
    if (screens[index] === gallery.screen && gallery.key(e)) return;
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
    }
  });

  /* ---------- input: touch swipe ---------- */
  let tStart = null;
  window.addEventListener(
    "touchstart",
    (e) => {
      const p = e.touches[0];
      tStart = { x: p.clientX, y: p.clientY, t: Date.now(), top: gallery.scroller ? gallery.scroller.scrollTop : 0 };
    },
    { passive: true }
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      if (e.target.closest && e.target.closest("video[controls], .scroller")) return;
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
      const tStart_top = tStart.top;
      tStart = null;
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx)) return;
      if (locked) return;
      if (screens[index] === gallery.screen) {
        if (dy > 0 && tStart_top <= 0) prev(); // pull down at the top → back
        return;
      }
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
    else if (a.dataset.goto === "credits") gallery.toFooter();
    else goTo(a.dataset.goto === "last" ? last : +a.dataset.goto);
  });

  // keyboard focus inside another screen → bring that screen in
  document.addEventListener("focusin", (e) => {
    const s = e.target.closest && e.target.closest(".screen");
    if (s && screens.indexOf(s) !== index) goTo(screens.indexOf(s));
    document.scrollingElement.scrollTop = 0;
  });

  /* ---------- videos ----------
   * Some browsers (Safari above all) refuse or drop a play() made while the
   * screen is still sliding in, before data has arrived, or in power-saving
   * modes. So a video that should be playing keeps a "wanted" flag and is
   * started again when data arrives, a little later, or on the next tap / key. */
  const wanted = new Set();
  function startVideo(v) {
    if (!wanted.has(v) || !v.paused || v.dataset.failed) return;
    if (v.ended && !v.loop) return; // stay on the last frame
    v.muted = v.dataset.unmuted ? v.muted : true; // autoplay needs muted; controls can unmute
    v.setAttribute("muted", "");
    if (v.preload !== "auto") v.preload = "auto";
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  }
  function playVideos(s) {
    s.querySelectorAll("video[data-autoplay]").forEach((v) => {
      if (v.ended && !v.loop) return; // already played to the end: keep the last frame
      wanted.add(v);
      startVideo(v);
    });
    // retry while the page settles (after the slide, after the float-in)
    [PAGE_MS * 0.5, PAGE_MS * 1.3, PAGE_MS * 2.5].forEach((ms) =>
      setTimeout(() => s.querySelectorAll("video[data-autoplay]").forEach(startVideo), ms)
    );
  }
  function pauseVideos(s) {
    s.querySelectorAll("video").forEach((v) => {
      wanted.delete(v);
      if (!v.paused) v.pause();
    });
  }
  // last resort: the first user gesture starts whatever should be playing
  ["pointerdown", "touchend", "keydown", "click"].forEach((type) =>
    window.addEventListener(type, () => wanted.forEach(startVideo), { passive: true, capture: true })
  );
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
    v.loop = "loop" in v.dataset; // Feature 1–3 loop; the rest stop on the last frame
    ["loadeddata", "canplay"].forEach((t) => v.addEventListener(t, () => startVideo(v)));
    // the video with controls: once it plays, the viewer is in charge (may pause on purpose)
    if (v.controls) v.addEventListener("playing", () => wanted.delete(v));
    // embedded ones: if the browser pauses one while its screen is showing, start it again
    else v.addEventListener("pause", () => setTimeout(() => startVideo(v), 300));
    v.addEventListener("volumechange", () => { if (!v.muted) v.dataset.unmuted = "1"; });
    // belt and braces for looping: restart if a browser ignores loop
    v.addEventListener("ended", () => {
      if (v.loop && screens[index].contains(v)) {
        v.currentTime = 0;
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      }
    });
    // a missing file must not break anything: keep the poster
    const src = v.querySelector("source");
    if (src) src.addEventListener("error", () => (v.dataset.failed = "1"));
  });

  /* ---------- hero dissolve ---------- */
  const hero = (() => {
    const slides = Array.from(document.querySelectorAll(".hero-slide"));
    const tints = Array.from(document.querySelectorAll(".hero-tint"));
    const logo = document.querySelector(".hero-logo");
    const tones = logo ? (logo.dataset.tones || "").split(" ") : [];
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
          tints.forEach((t, i) => t.classList.toggle("is-current", i === nextI));
          if (logo) logo.classList.toggle("is-light", tones[nextI] === "w");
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

  /* ---------- Concept 3 / Scenario 2: tap shows the veil on touch screens ---------- */
  if (window.matchMedia("(hover: none)").matches) {
    document.querySelectorAll(".mood, .scn-panel").forEach((el) =>
      el.addEventListener("click", () => el.classList.toggle("is-on"))
    );
  }

  /* ---------- Gallery: in-screen scrolling ---------- */
  const gallery = (() => {
    const screen = document.getElementById("gallery");
    const scroller = screen && screen.querySelector(".scroller");
    if (!scroller) return { screen: null, scroller: null, wheel: () => false, key: () => false, toFooter() {} };
    let gestureTop = 0;
    let lastWheel = 0;

    // returns true when the event is left to the browser (native scroll)
    function wheel(e) {
      if (!scroller.contains(e.target)) {
        // e.g. the pointer is over the fixed nav: scroll the gallery by hand
        if (e.deltaY < 0 && scroller.scrollTop <= 0) return false;
        e.preventDefault();
        scroller.scrollBy(0, e.deltaY);
        return true;
      }
      const now = performance.now();
      if (now - lastWheel > 220) gestureTop = scroller.scrollTop; // a new gesture
      lastWheel = now;
      if (e.deltaY < 0 && scroller.scrollTop <= 0) return gestureTop > 0; // page back only from a fresh gesture
      return true;
    }
    function key(e) {
      const k = e.key;
      const page = scroller.clientHeight * 0.85;
      let by = 0;
      if (k === "ArrowDown") by = 90;
      else if (k === "PageDown" || (k === " " && !e.shiftKey)) by = page;
      else if (k === "ArrowUp") by = -90;
      else if (k === "PageUp" || (k === " " && e.shiftKey)) by = -page;
      else if (k === "End") {
        e.preventDefault();
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });
        return true;
      } else return false;
      if (by < 0 && scroller.scrollTop <= 0) return false; // let paging take it
      e.preventDefault();
      scroller.scrollBy({ top: by, behavior: reduceMotion ? "auto" : "smooth" });
      return true;
    }
    function toFooter() {
      const here = screens[index] === screen;
      goTo(screens.indexOf(screen));
      setTimeout(
        () => scroller.scrollTo({ top: scroller.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" }),
        here ? 0 : PAGE_MS * 0.9
      );
    }

    // images float in as they scroll into view
    const items = Array.from(scroller.querySelectorAll(".gal__item"));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) =>
          entries.forEach((en) => {
            if (en.isIntersecting) {
              en.target.classList.add("is-in");
              io.unobserve(en.target);
            }
          }),
        { root: scroller, rootMargin: "0px 0px -6% 0px", threshold: 0.08 }
      );
      items.forEach((el) => io.observe(el));
    } else items.forEach((el) => el.classList.add("is-in"));

    return { screen, scroller, wheel, key, toFooter };
  })();

  /* ---------- boot ---------- */
  screens.forEach((s) => s.setAttribute("inert", ""));
  window.addEventListener("resize", measure);
  window.addEventListener("orientationchange", () => setTimeout(measure, 250));
  measure();

  const fromHash = location.hash.slice(1);
  const start = fromHash in sectionFirst ? sectionFirst[fromHash] : 0;
  if (fromHash === "credits") requestAnimationFrame(() => gallery.toFooter());
  requestAnimationFrame(() => goTo(start, { instant: true, force: true }));
  window.engrapho = { goTo, get index() { return index; } }; // handy for debugging

  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (h in sectionFirst) goTo(sectionFirst[h]);
  });
})();
