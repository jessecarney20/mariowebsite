// A spinning 3D barber pole in plain WebGL, plus tilt on service cards.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.getElementById("pole3d"), gl = cv && cv.getContext("webgl", { antialias: true });
  if (cv && !gl) cv.hidden = true;
  if (gl) {
    const VS = `attribute vec3 p,n;attribute vec2 m;uniform float rx,ry,asp;varying vec3 N,L;varying vec2 M;
    void main(){float a=cos(ry),b=sin(ry),c=cos(rx),d=sin(rx);mat3 R=mat3(1,0,0,0,c,d,0,-d,c)*mat3(a,0,-b,0,1,0,b,0,a);
    vec3 v=R*p;N=R*n;L=p;M=m;float z=6.0-v.z;gl_Position=vec4(v.x*3.3/asp,v.y*3.3,(z-6.0)*z*.25,z);}`;
    const FS = `precision mediump float;varying vec3 N,L;varying vec2 M;uniform float t;
    void main(){vec3 n=normalize(N);float dif=max(dot(n,normalize(vec3(-.5,.6,.8))),0.);
    float spec=pow(max(dot(n,normalize(vec3(-.3,.35,1.))),0.),40.);vec3 col;
    if(M.x<.5){float s=fract(atan(L.z,L.x)/6.28318*2.+L.y*1.15-t*.35);
      col=s<.25?vec3(.78,.08,.07):s<.5?vec3(.96,.93,.86):s<.75?vec3(.09,.24,.55):vec3(.96,.93,.86);
      col=col*(.35+.75*dif)+spec*.7;}
    else{float band=.5+.5*sin(n.y*7.+n.x*3.);col=mix(vec3(.2,.19,.18),vec3(.95,.82,.55),band)*(.45+.6*dif)+spec;}
    gl_FragColor=vec4(col,1);}`;
    const prog = gl.createProgram();
    [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); });
    gl.linkProgram(prog); gl.useProgram(prog);
    const data = [], N = 64;
    // Revolve a profile of [radius, y] rings around the vertical axis.
    function lathe(rings, mat) {
      for (let i = 0; i < rings.length - 1; i++) {
        const [r0, y0] = rings[i], [r1, y1] = rings[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1;
        const nr = (y1 - y0) / len, ny = -(r1 - r0) / len;
        for (let j = 0; j < N; j++) {
          const v = (k, r, y) => { const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [r * c, y, r * s, nr * c, ny, nr * s, mat, 0]; };
          [v(j, r0, y0), v(j, r1, y1), v(j + 1, r1, y1), v(j, r0, y0), v(j + 1, r1, y1), v(j + 1, r0, y0)].forEach(x => data.push(...x));
        }
      }
    }
    const ball = (cy, r) => Array.from({ length: 17 }, (_, i) => { const a = -Math.PI / 2 + i / 16 * Math.PI; return [r * Math.cos(a), cy + r * Math.sin(a)]; });
    lathe([[.43, -1.05], [.43, 1.05]], 0);
    [1, -1].forEach(s => {
      const cap = [[.43, 1.05], [.56, 1.05], [.56, 1.17], [.48, 1.22], [.5, 1.3], [.3, 1.4], [.1, 1.43]].map(([r, y]) => [r, y * s]);
      lathe(s > 0 ? cap : cap.reverse(), 1);
      lathe(ball(1.57 * s, .17), 1);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    [["p", 3, 0], ["n", 3, 12], ["m", 2, 24]].forEach(([name, size, off]) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 32, off); });
    const U = n => gl.getUniformLocation(prog, n), uT = U("t"), uX = U("rx"), uY = U("ry"), uA = U("asp");
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    let px = 0, py = 0;
    addEventListener("pointermove", e => { px = e.clientX / innerWidth - .5; py = e.clientY / innerHeight - .5; });
    function draw(ms) {
      const w = Math.round(cv.clientWidth * Math.min(devicePixelRatio, 2)), h = Math.round(cv.clientHeight * Math.min(devicePixelRatio, 2));
      if (w && h) {
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(uT, still ? 0 : ms / 1000); gl.uniform1f(uX, .12 + (still ? 0 : py * .35)); gl.uniform1f(uY, still ? 0 : px * 1.1); gl.uniform1f(uA, w / h);
        gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
      }
      if (!still) requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
    if (still) addEventListener("resize", () => requestAnimationFrame(draw));
  }
  if (!still && matchMedia("(hover:hover)").matches) {
    let last;
    const reset = () => { if (last) last.style.transform = ""; };
    addEventListener("pointermove", e => {
      const card = e.target.closest && e.target.closest(".svc");
      if (card !== last) reset();
      last = card;
      if (!card) return;
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      card.style.transform = `perspective(600px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateZ(8px)`;
    });
  }
})();

// Sections flip into view as you scroll; the floating button hides near the booking form.
(() => {
  if (!("IntersectionObserver" in window)) return;
  const watch = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); watch.unobserve(e.target); } }), { rootMargin: "0px 0px -40px" });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    document.querySelectorAll("main section").forEach(s => { s.classList.add("reveal"); watch.observe(s); });
  const button = document.querySelector(".floating"), book = document.getElementById("book");
  if (button && book) new IntersectionObserver(([e]) => button.classList.toggle("away", e.isIntersecting)).observe(book);
})();
