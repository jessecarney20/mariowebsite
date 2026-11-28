// The glossy 3D barber pole at the top, lit red from the left and blue from the right. Plain WebGL.
// Visitors can grab it with a finger or a mouse and spin it around; it springs back when they let go.
(() => {
  const cv = document.getElementById("pole3d");
  if (!cv) return;
  const flat = () => cv.classList.add("flat"); // striped stand-in when 3D isn't available
  const gl = cv.getContext("webgl", { antialias: true });
  if (!gl) return flat();
  const VS = `attribute vec3 p;attribute vec3 n;attribute float m;uniform float rx;uniform float ry;uniform float asp;
  varying vec3 N;varying vec3 P;varying float M;
  void main(){float a=cos(ry),b=sin(ry),c=cos(rx),d=sin(rx);
  mat3 R=mat3(1.,0.,0.,0.,c,d,0.,-d,c)*mat3(a,0.,-b,0.,1.,0.,b,0.,a);
  vec3 v=R*p;N=R*n;P=p;M=m;float z=6.0-v.z;gl_Position=vec4(v.x*3.3/asp,v.y*3.3,(z-6.0)*z*.25,z);}`;
  // "studio" paints what the chrome reflects: two soft light strips, a red lamp and a blue lamp.
  const FS = `precision mediump float;varying vec3 N;varying vec3 P;varying float M;uniform float t;
  float strip(float x,float w){return 1.-smoothstep(0.,w,abs(x));}
  vec3 studio(vec3 r){vec3 c=mix(vec3(.05,.05,.07),vec3(.62,.66,.74),smoothstep(-.1,.85,r.y));
  c+=vec3(.9)*strip(r.y-.22,.1);c+=vec3(.45,.47,.54)*strip(r.y+.45,.07);
  c+=vec3(1.,.07,.2)*pow(max(dot(r,normalize(vec3(-1.,0.,.15))),0.),5.)*1.3;
  c+=vec3(.14,.33,1.)*pow(max(dot(r,normalize(vec3(1.,0.,.15))),0.),5.)*1.4;return c;}
  void main(){vec3 n=normalize(N);vec3 col;
  if(M<.5){float s=fract(atan(P.x,P.z)/6.28318*2.+P.y*1.2-t*.32);
  vec3 base=mix(vec3(.95,.95,.98),vec3(.88,.02,.13),smoothstep(0.,.012,s)*(1.-smoothstep(.238,.25,s)));
  base=mix(base,vec3(.05,.19,.78),smoothstep(.5,.512,s)*(1.-smoothstep(.738,.75,s)));
  col=base*(.2+.8*max(dot(n,normalize(vec3(-.2,.3,.93))),0.));
  col+=vec3(1.,.04,.18)*pow(clamp(-n.x,0.,1.),2.6)*.8;col+=vec3(.08,.28,1.)*pow(clamp(n.x,0.,1.),2.6)*.95;
  col+=vec3(1.)*(strip(n.x+.5,.09)*.5+strip(n.x+.33,.03)*.35+strip(n.x-.64,.04)*.3);
  col*=.74+.26*(1.-smoothstep(.78,1.06,abs(P.y)));}
  else{col=studio(reflect(vec3(0.,0.,-1.),n));}
  gl_FragColor=vec4(col,1.);}`;
  const prog = gl.createProgram();
  [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); });
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return flat();
  gl.useProgram(prog);
  const data = [], N = 72;
  // Revolve a profile of [radius, y] rings around the vertical axis. mat 0 is striped glass, 1 is chrome.
  function lathe(rings, mat) {
    for (let i = 0; i < rings.length - 1; i++) {
      const [r0, y0] = rings[i], [r1, y1] = rings[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1;
      const nr = (y1 - y0) / len, ny = -(r1 - r0) / len;
      for (let j = 0; j < N; j++) {
        const v = (k, r, y) => { const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [r * c, y, r * s, nr * c, ny, nr * s, mat]; };
        [v(j, r0, y0), v(j, r1, y1), v(j + 1, r1, y1), v(j, r0, y0), v(j + 1, r1, y1), v(j + 1, r0, y0)].forEach(x => data.push(...x));
      }
    }
  }
  const ball = (cy, r) => Array.from({ length: 21 }, (_, i) => { const a = -Math.PI / 2 + i / 20 * Math.PI; return [r * Math.cos(a), cy + r * Math.sin(a)]; });
  lathe([[.43, -1.05], [.43, 1.05]], 0);
  [1, -1].forEach(side => {
    const cap = [[.43, 1.05], [.55, 1.05], [.57, 1.09], [.57, 1.14], [.52, 1.17], [.48, 1.22], [.5, 1.29], [.42, 1.35], [.27, 1.4], [.1, 1.43]].map(([r, y]) => [r, y * side]);
    lathe(side > 0 ? cap : cap.reverse(), 1);
    lathe(ball(1.57 * side, .17), 1);
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  [["p", 3, 0], ["n", 3, 12], ["m", 1, 24]].forEach(([name, size, off]) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 28, off); });
  const U = name => gl.getUniformLocation(prog, name), uT = U("t"), uX = U("rx"), uY = U("ry"), uA = U("asp");
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const limit = (v, most) => Math.max(-most, Math.min(most, v));
  let px = 0, py = 0, frame = 0, onScreen = true, before = 0;
  let grab = null; // the finger or mouse that is holding the pole
  let spun = 0, speed = 0; // how far it has been spun by hand, and how fast it is still turning
  const at = { x: 0, y: 0, tip: 0 }, push = { x: 0, y: 0, tip: 0 }; // pulled away from rest, and springing back
  function settle(secs) {
    spun += speed * secs; speed *= Math.exp(-1.6 * secs);
    for (const k in at) { push[k] += (-170 * at[k] - 13 * push[k]) * secs; at[k] += push[k] * secs; }
  }
  function draw(ms) {
    frame = 0;
    const secs = limit((ms - before) / 1000, 1 / 30); before = ms;
    if (!still && !grab) settle(secs);
    const bob = still ? 0 : -7 * (1 - Math.cos(ms / 1000 * Math.PI * 2 / 4.5)); // a slow float, up and down
    cv.style.translate = at.x.toFixed(1) + "px " + (at.y + bob).toFixed(1) + "px";
    cv.style.rotate = limit(at.x * .22 + px * 5, 15).toFixed(2) + "deg";
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w && h) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uT, still ? 0 : ms / 1000); gl.uniform1f(uX, .11 + py * .3 + at.tip); gl.uniform1f(uY, px * 1.2 + spun); gl.uniform1f(uA, w / h);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
    }
    if (!still && onScreen) frame = requestAnimationFrame(draw);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(draw); };
  // On computers it also leans and turns a little to follow the mouse anywhere on the page.
  const hasMouse = matchMedia("(hover: hover) and (pointer: fine)");
  if (!still) addEventListener("pointermove", e => { if (hasMouse.matches && e.pointerType === "mouse" && !grab) { px = e.clientX / innerWidth - .5; py = e.clientY / innerHeight - .5; } }, { passive: true });
  // Grab it to spin it, tip it and pull it around. On a phone, swiping up or down on it still scrolls the page.
  cv.addEventListener("pointerdown", e => {
    if (grab || e.button !== 0) return;
    if (e.pointerType === "mouse") e.preventDefault(); // no text highlighting while dragging
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastTime: e.timeStamp, from: { ...at } };
    speed = push.x = push.y = push.tip = 0;
    cv.setPointerCapture(e.pointerId);
    cv.classList.add("dragging");
    wake();
  });
  cv.addEventListener("pointermove", e => {
    if (!grab || e.pointerId !== grab.id) return;
    const step = (e.clientX - grab.lastX) * .02;
    spun += step;
    speed = limit(step / (Math.max(e.timeStamp - grab.lastTime, 8) / 1000), 22);
    grab.lastX = e.clientX; grab.lastTime = e.timeStamp;
    at.x = limit(grab.from.x + (e.clientX - grab.x) * .55, 60);
    at.y = limit(grab.from.y + (e.clientY - grab.y) * .35, 30);
    at.tip = limit(grab.from.tip + (e.clientY - grab.y) * .006, .5);
    wake();
  });
  function letGo(e) {
    if (!grab || e.pointerId !== grab.id) return;
    if (still || e.timeStamp - grab.lastTime > 100) speed = 0; // held still before letting go: no fling
    if (still) at.x = at.y = at.tip = 0;
    grab = null;
    cv.classList.remove("dragging");
    wake();
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => cv.addEventListener(type, letGo));
  addEventListener("resize", wake);
  // Stop spinning while the pole is scrolled out of view, to save the phone's battery.
  if ("IntersectionObserver" in window) new IntersectionObserver(list => { onScreen = list[list.length - 1].isIntersecting; if (onScreen) wake(); }).observe(cv);
  cv.addEventListener("webglcontextlost", () => { cancelAnimationFrame(frame); onScreen = false; cv.style.translate = cv.style.rotate = ""; flat(); });
  wake();
})();

// Keep MARIO and CUTS inside their space, whatever font the visitor's device ends up using.
(() => {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  const words = [...hero.querySelectorAll(".word")];
  function fit() {
    words.forEach(w => (w.style.fontSize = ""));
    const columns = getComputedStyle(hero).gridTemplateColumns, room = (columns === "none" ? hero.clientWidth : parseFloat(columns)) - 2;
    const sizes = words.map(w => (w.offsetWidth > room ? parseFloat(getComputedStyle(w).fontSize) * room / w.offsetWidth : 0));
    words.forEach((w, i) => { if (sizes[i]) w.style.fontSize = sizes[i] + "px"; });
  }
  fit();
  addEventListener("resize", fit);
  if (document.fonts) { document.fonts.ready.then(fit); document.fonts.addEventListener("loadingdone", fit); }
})();

// On phones, "Book now" floats in once the top of the page and the booking steps are out of view.
(() => {
  const button = document.querySelector(".floating");
  if (!button || !("IntersectionObserver" in window)) return;
  const inView = new Set();
  const watch = new IntersectionObserver(list => {
    list.forEach(e => (e.isIntersecting ? inView.add(e.target) : inView.delete(e.target)));
    button.classList.toggle("away", inView.size > 0);
  });
  [".welcome", "#book", ".follow"].forEach(s => watch.observe(document.querySelector(s)));
})();
