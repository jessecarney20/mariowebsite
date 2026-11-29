// The 3D feel: parts of the page lean toward your finger or mouse, and the leather wall behind them shifts the other way.
// On a phone, slide a finger sideways to lean it. Swiping up and down still scrolls.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const wall = document.querySelector(".wall");
  const half = v => Math.max(-.5, Math.min(.5, v));
  document.querySelectorAll("[data-tilt]").forEach(zone => {
    const much = Number(zone.dataset.tilt) || 1;
    let start = null;
    const rest = () => {
      start = null;
      zone.style.transform = "";
      zone.style.removeProperty("--tx"); zone.style.removeProperty("--ty");
      if (wall) wall.style.translate = "";
    };
    zone.addEventListener("pointerdown", e => { start = { x: e.clientX, y: e.clientY }; });
    zone.addEventListener("pointermove", e => {
      // The chair, text boxes and videos handle the finger themselves.
      if (e.target.closest("canvas, input, select, iframe") || (e.pointerType === "mouse" && e.buttons)) return;
      // A tap that wobbles a little should not move anything.
      if (e.pointerType !== "mouse" && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
      const r = zone.getBoundingClientRect();
      const x = half((e.clientX - r.left - r.width / 2) / r.width), y = half(e.clientY / innerHeight - .5);
      zone.style.transform = "perspective(1100px) rotateX(" + (-y * 6 * much).toFixed(2) + "deg) rotateY(" + (x * 9 * much).toFixed(2) + "deg)";
      zone.style.setProperty("--tx", x.toFixed(3)); zone.style.setProperty("--ty", y.toFixed(3));
      if (wall) wall.style.translate = (-x * 22 * much).toFixed(1) + "px " + (-y * 16 * much).toFixed(1) + "px";
    });
    zone.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") rest(); });
    zone.addEventListener("pointercancel", rest);
    zone.addEventListener("pointerleave", rest);
  });
})();
