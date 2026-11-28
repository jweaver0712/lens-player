/* Band Mouse: a swipe-to-move, pinch-to-click cursor for a Meta Ray-Ban Display web app.

   The Neural Band can't send real mouse movement to a web app. A page only gets swipes (arrow keys)
   and pinch (Enter). This file turns those into a mouse pointer, inside the app's own pages:

     • Swipe            → the cursor starts gliding that way (slow at first, then faster).
     • Swipe same way   → faster.
     • Swipe opposite   → stop that direction.     • Swipe sideways while gliding → go diagonal.
     • Pinch            → while gliding: stop (and snap onto the nearest button).
                          while stopped: click whatever is under the cursor.
     • Double pinch     → mouse off (back to normal swipe-and-pinch).
     • Glide into an edge → scrolls the list or page that way.

   Limits (browser security, not ours to change): it can't click inside an embedded video or another
   website's frame, and it disappears if the app navigates away to another site.

   Use:  BandCursor.start({ say(text) })   BandCursor.toggle() / .enable() / .disable()   BandCursor.on
*/
(function () {
  const DP_MS = 280;          // second pinch inside this = mouse off
  const START = 150;          // px/s when a glide starts
  const MAX = 620;            // px/s top speed
  const RAMP = 1.6;           // seconds to reach top speed
  const SNAP = 56;            // px: on stop, jump onto a button this close
  const CLICKABLE = 'a[href],button,input,select,textarea,summary,label,[role="button"],[role="link"],[role="tab"],[onclick],[tabindex]:not([tabindex="-1"]),iframe';
  const DIR = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

  let O = { say: null }, on = false;
  let x = 0, y = 0, dx = 0, dy = 0, speed = 0, t0 = 0, raf = 0, lastT = 0;
  let pinch = null, hover = null;
  let curEl, ringEl, pillEl, pillT, toastEl, toastT;

  function say(t) {
    if (O.say) return O.say(t);
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "bm-toast"; document.body.appendChild(toastEl); }
    toastEl.textContent = t; toastEl.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("on"), 2000);
  }
  const W = () => window.innerWidth, H = () => window.innerHeight;
  const moving = () => dx !== 0 || dy !== 0;

  /* ---- what is under the cursor ---- */
  function under(px, py) {
    const e = document.elementFromPoint(px, py);        // our own layers have pointer-events:none
    return e ? (e.closest(CLICKABLE) || e) : null;
  }
  function clickable(e) { return !!(e && e.matches && e.matches(CLICKABLE)); }
  function nearest(px, py) {
    let best = null, bd = SNAP;
    document.querySelectorAll(CLICKABLE).forEach(e => {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (r.bottom < 0 || r.top > H() || r.right < 0 || r.left > W()) return;
      const cs = getComputedStyle(e); if (cs.visibility === "hidden" || cs.display === "none") return;
      const qx = Math.max(r.left, Math.min(px, r.right)), qy = Math.max(r.top, Math.min(py, r.bottom));
      const d = Math.hypot(px - qx, py - qy);
      if (d < bd && under(qx, qy) === e) { bd = d; best = { e, qx, qy, r }; }
    });
    return best;
  }
  function setHover(e) {
    if (e === hover) return;
    if (hover) hover.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, clientX: x, clientY: y }));
    hover = e;
    if (hover) hover.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: x, clientY: y }));
  }
  function paint() {
    curEl.style.transform = "translate(" + x + "px," + y + "px)";
    const e = under(x, y), c = clickable(e) ? e : null;
    setHover(c);
    if (c) {
      const r = c.getBoundingClientRect();
      ringEl.style.cssText = "display:block;left:" + (r.left - 5) + "px;top:" + (r.top - 5) + "px;width:" + (r.width + 10) + "px;height:" + (r.height + 10) + "px";
      ringEl.classList.toggle("bm-frame", c.tagName === "IFRAME");
    } else ringEl.style.display = "none";
  }

  /* ---- scrolling when the cursor is pushed into an edge ---- */
  function scrollerAt(px, py, ax, ay) {
    let e = document.elementFromPoint(Math.min(Math.max(px, 1), W() - 2), Math.min(Math.max(py, 1), H() - 2));
    for (; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (ay && /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1) return e;
      if (ax && /(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) return e;
    }
    return document.scrollingElement || document.documentElement;
  }

  /* ---- the glide ---- */
  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    if (!on || !moving()) { raf = 0; return; }
    speed = Math.min(MAX, START + (MAX - START) * Math.min(1, (t - t0) / 1000 / RAMP) * Math.min(1, (t - t0) / 1000 / RAMP));
    const n = Math.hypot(dx, dy), vx = dx / n * speed * dt, vy = dy / n * speed * dt;
    let nx = x + vx, ny = y + vy, ox = 0, oy = 0;
    if (nx < 2) { ox = nx - 2; nx = 2; } else if (nx > W() - 3) { ox = nx - (W() - 3); nx = W() - 3; }
    if (ny < 2) { oy = ny - 2; ny = 2; } else if (ny > H() - 3) { oy = ny - (H() - 3); ny = H() - 3; }
    x = nx; y = ny;
    if (ox || oy) { const s = scrollerAt(x, y, ox, oy); s.scrollBy(ox * 1.4, oy * 1.4); }
    paint();
    raf = requestAnimationFrame(frame);
  }
  function go(d) {
    const [ax, ay] = d;
    if (!moving()) { dx = ax; dy = ay; t0 = performance.now(); }
    else if ((ax && ax === -Math.sign(dx)) || (ay && ay === -Math.sign(dy))) {   // opposite: drop that direction
      if (ax) dx = 0; if (ay) dy = 0;
      if (!moving()) return halt();
    }
    else if ((ax && ax === Math.sign(dx)) || (ay && ay === Math.sign(dy))) { t0 -= 600; }  // same way: speed up
    else { if (ax) dx = ax; if (ay) dy = ay; }                                     // sideways: diagonal
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function halt(snap = true) {
    dx = dy = 0; speed = 0; cancelAnimationFrame(raf); raf = 0;
    if (snap && !clickable(under(x, y))) { const n = nearest(x, y); if (n) { x = Math.round(Math.min(Math.max(n.qx, n.r.left + 6), n.r.right - 6)); y = Math.round(Math.min(Math.max(n.qy, n.r.top + 6), n.r.bottom - 6)); } }
    paint();
  }

  /* ---- clicking ---- */
  function click() {
    const raw = document.elementFromPoint(x, y);
    if (!raw) return;
    if (raw.tagName === "IFRAME") { say("That's a video or another site's box. The cursor can't click inside it."); return; }
    const e = raw.closest(CLICKABLE) || raw;
    const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window };
    const P = window.PointerEvent || MouseEvent;
    e.dispatchEvent(new P("pointerdown", Object.assign({ pointerType: "mouse", isPrimary: true }, o)));
    e.dispatchEvent(new MouseEvent("mousedown", o));
    if (e.focus) e.focus({ preventScroll: true });
    e.dispatchEvent(new P("pointerup", Object.assign({ pointerType: "mouse", isPrimary: true }, o)));
    e.dispatchEvent(new MouseEvent("mouseup", o));
    e.dispatchEvent(new MouseEvent("click", Object.assign({ detail: 1 }, o)));
    curEl.classList.remove("bm-click"); void curEl.offsetWidth; curEl.classList.add("bm-click");
    setTimeout(() => { if (on) paint(); }, 60);                         // the page may have changed
  }

  /* ---- keys (window capture, so this runs before the app and band.js) ---- */
  function onKey(e) {
    if (!on || !e.isTrusted || e.altKey || e.ctrlKey || e.metaKey) return;
    const d = DIR[e.key];
    if (!d && e.key !== "Enter") return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (d) { if (pinch) { clearTimeout(pinch); pinch = null; click(); } return go(d); }
    if (e.repeat) return;
    if (moving()) { halt(); return; }                                    // pinch while gliding = stop
    if (pinch) { clearTimeout(pinch); pinch = null; disable(); say("Mouse off"); return; }
    pinch = setTimeout(() => { pinch = null; click(); }, DP_MS);
  }

  function build() {
    const s = document.createElement("style");
    s.textContent = `
.bm-cur{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:34px;height:34px;margin:0;display:none;filter:drop-shadow(0 0 3px #000)}
.bm-cur svg{width:34px;height:34px;display:block}
.bm-cur.bm-click svg{animation:bmc .25s}
@keyframes bmc{50%{transform:scale(.7)}}
.bm-ring{position:fixed;z-index:2147483645;pointer-events:none;border:3px solid #ffd24a;border-radius:14px;box-shadow:0 0 14px #ffd24a88;display:none}
.bm-ring.bm-frame{border-color:#ff7a7a;border-style:dashed;box-shadow:none}
.bm-pill{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483646;pointer-events:none;display:none;white-space:nowrap;padding:6px 14px;border-radius:999px;background:#000c;border:2px solid #ffd24a;color:#fff;font:600 17px system-ui,sans-serif;transition:opacity .6s}
.bm-pill.bm-fade{opacity:0}
.bm-toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);max-width:92vw;padding:10px 18px;border-radius:14px;background:#0d1a2e;border:2px solid #9cc3ff;color:#fff;font:600 22px system-ui,sans-serif;display:none;z-index:2147483647}
.bm-toast.on{display:block}
html.bm-on,html.bm-on *{cursor:none!important}`;
    document.head.appendChild(s);
    curEl = document.createElement("div"); curEl.className = "bm-cur";
    curEl.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 2l17 9.5-7.2 1.6L9.4 20z" fill="#ffd24a" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    ringEl = document.createElement("div"); ringEl.className = "bm-ring";
    pillEl = document.createElement("div"); pillEl.className = "bm-pill";
    pillEl.textContent = "🖱 Swipe = move · pinch = stop / click · double pinch = off";
    document.body.append(ringEl, curEl, pillEl);
  }

  function enable() {
    if (on) return; on = true;
    if (!x && !y) { x = Math.round(W() / 2); y = Math.round(H() / 2); }
    x = Math.min(x, W() - 3); y = Math.min(y, H() - 3);
    curEl.style.display = "block"; pillEl.style.display = "block"; document.documentElement.classList.add("bm-on");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    pillEl.classList.remove("bm-fade"); clearTimeout(pillT); pillT = setTimeout(() => pillEl.classList.add("bm-fade"), 5000);
    paint(); say("Mouse on");
  }
  function disable() {
    if (!on) return; on = false; halt(false);
    if (pinch) { clearTimeout(pinch); pinch = null; }
    setHover(null);
    curEl.style.display = "none"; ringEl.style.display = "none"; pillEl.style.display = "none";
    document.documentElement.classList.remove("bm-on");
  }

  window.BandCursor = {
    start(opts) { O = Object.assign(O, opts || {}); build(); window.addEventListener("keydown", onKey, true); return this; },
    enable, disable,
    toggle() { on ? (disable(), say("Mouse off")) : enable(); },
    get on() { return on; },
    get pos() { return { x, y }; }
  };
})();
