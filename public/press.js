// Buttons drop into their base when pushed, then spring back with a ring of light.
// The "pressed" class stays on just long enough to see, even after a quick phone tap.
(() => {
  const PICK = "button, .btn3d, .navlink", HOLD = 170;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const find = node => { const b = node && node.closest && node.closest(PICK); return b && !b.disabled ? b : null; };
  let held = null, since = 0, timer = 0;
  const drop = () => { clearTimeout(timer); if (held) held.classList.remove("pressed"); held = null; };
  const press = b => { drop(); held = b; since = performance.now(); b.classList.add("pressed"); };
  const release = () => { if (held) { clearTimeout(timer); timer = setTimeout(drop, Math.max(0, HOLD - (performance.now() - since))); } };

  addEventListener("pointerdown", e => { if (e.button === 0) { const b = find(e.target); if (b) press(b); } });
  addEventListener("pointerup", release);
  addEventListener("pointercancel", drop); // the finger turned into a scroll
  addEventListener("blur", drop);

  const isKey = e => e.key === "Enter" || e.key === " ";
  addEventListener("keydown", e => {
    if (!isKey(e) || e.repeat) return;
    const b = find(e.target);
    if (b && (b.tagName === "BUTTON" || e.key === "Enter")) press(b);
  });
  addEventListener("keyup", e => { if (isKey(e)) release(); });

  // The ring starts where you tapped. It waits for a real click, so scrolling doesn't set it off.
  addEventListener("click", e => {
    const b = e.target.closest && e.target.closest(PICK);
    if (!b || calm.matches) return;
    const r = b.getBoundingClientRect();
    const x = e.detail ? e.clientX - r.left : r.width / 2, y = e.detail ? e.clientY - r.top : r.height / 2;
    const size = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    const ring = document.createElement("span");
    ring.className = "ripple";
    ring.setAttribute("aria-hidden", "true");
    Object.assign(ring.style, { width: size + "px", height: size + "px", left: x - size / 2 + "px", top: y - size / 2 + "px" });
    b.append(ring);
    setTimeout(() => ring.remove(), 700);
  });
})();
