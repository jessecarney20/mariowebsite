// The 3D barber chair at the top: oxblood-red leather and chrome, lit red from the left and blue from the right.
// Plain WebGL, built from simple shapes. Visitors can grab it with a finger or a mouse and spin it around.
(() => {
  const cv = document.getElementById("chair3d");
  if (!cv) return;
  const flat = () => cv.classList.add("flat"); // still picture when 3D isn't available
  const gl = cv.getContext("webgl", { antialias: true });
  if (!gl) return flat();

  const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 m;uniform float rx;uniform float ry;uniform float asp;
  varying vec3 N;varying vec3 W;varying vec3 P;varying vec2 M;
  void main(){float a=cos(ry),b=sin(ry),c=cos(rx),d=sin(rx);
  mat3 R=mat3(1.,0.,0.,0.,c,d,0.,-d,c)*mat3(a,0.,-b,0.,1.,0.,b,0.,a);
  vec3 v=R*p+vec3(0.,.1,0.);N=R*n;W=v;P=p;M=m;float z=8.-v.z;
  gl_Position=vec4(v.x*4.65/asp,v.y*4.65,(z-8.)*z*.25,z);}`;
  // Materials: 0 red leather, 1 chrome, 2 black enamel, 3 black rubber, 4 red piping, 5 the pool of light on the floor.
  // "studio" paints what the chrome reflects: a softbox overhead, two light strips, a red lamp and a blue lamp.
  const FS = `precision mediump float;varying vec3 N;varying vec3 W;varying vec3 P;varying vec2 M;
  float band(float x,float w){return 1.-smoothstep(0.,w,abs(x));}
  vec3 studio(vec3 r){
  vec3 c=mix(vec3(.025,.026,.035),vec3(.5,.54,.62),smoothstep(-.12,.75,r.y));
  c=mix(c,vec3(.2,.2,.24),band(r.y+.55,.35));
  c+=vec3(1.,.98,.95)*smoothstep(.72,.92,r.y)*.85;
  c+=vec3(.95)*band(r.y-.2,.075)*smoothstep(-.7,.3,r.z+.3);
  c+=vec3(.9,.93,1.)*band(r.x+.52,.07)*band(r.y-.3,.55);
  c+=vec3(.55,.57,.66)*band(r.x-.62,.05)*band(r.y-.1,.6);
  c+=vec3(1.,.05,.17)*pow(max(dot(r,normalize(vec3(-1.,.05,.1))),0.),4.)*1.35;
  c+=vec3(.1,.3,1.)*pow(max(dot(r,normalize(vec3(1.,.05,.05))),0.),4.)*1.5;
  return c;}
  void main(){
  if(M.x>4.5){float d=length(P.xz);
  float side=smoothstep(-.9,.9,W.x);
  vec3 glow=mix(vec3(.95,.03,.2),vec3(.07,.22,1.),side);
  float pool=(1.-smoothstep(.35,1.17,d))*.5+band(d-.98,.05)*.38+band(d-.98,.012)*.35;
  float shade=1.-smoothstep(.55,.97,d);
  float a=clamp(shade*.8+pool*.5,0.,1.);
  gl_FragColor=vec4(glow*pool*(1.-shade*.75),a);return;}
  vec3 n=normalize(N);vec3 V=normalize(vec3(0.,.07,8.)-W);
  if(dot(n,V)<-.25)n=-n;
  float nv=max(dot(n,V),0.);vec3 r=reflect(-V,n);
  vec3 K=normalize(vec3(-.35,.72,.6));vec3 H=normalize(K+V);
  float nh=max(dot(n,H),0.),nk=max(dot(n,K),0.);
  float edge=pow(1.-nv,2.2);
  vec3 rim=vec3(1.,.08,.24)*clamp(-n.x*.9+.12,0.,1.)+vec3(.12,.34,1.)*clamp(n.x*.95+.08,0.,1.);
  vec3 col;
  if(M.x<.5||M.x>3.5){
  vec3 base=M.x>3.5?vec3(.62,.035,.09):vec3(.43,.008,.052);
  col=base*(.24+.86*nk+.2*max(dot(n,normalize(vec3(.6,.15,.8))),0.));
  col+=vec3(1.,.88,.86)*(pow(nh,60.)*.55+pow(nh,10.)*.11);
  col+=rim*edge*.7;
  col+=studio(r)*(.035+.2*edge);
  col*=M.y;
  }else if(M.x<1.5){
  col=studio(r)*vec3(.97,.98,1.)+vec3(1.)*pow(nh,120.)*.9+rim*edge*.35;
  col*=M.y;
  }else if(M.x<2.5){
  col=vec3(.012,.013,.018)+studio(r)*(.07+.55*edge)+vec3(1.)*pow(nh,90.)*.5+rim*edge*.35;
  }else{col=vec3(.022,.022,.028)*(.5+nk)+rim*edge*.22+vec3(.1)*pow(nh,14.);}
  gl_FragColor=vec4(min(col,vec3(1.)),1.);}`;
  const prog = gl.createProgram();
  [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); });
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return flat();
  gl.useProgram(prog);

  // ---- Shape builders ----
  const LEATHER = 0, CHROME = 1, ENAMEL = 2, RUBBER = 3, PIPING = 4, FLOOR = 5;
  const data = [];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
  const vert = (p, n, mat, shade = 1) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, shade);
  // A grid of points with their normals, stitched into triangles.
  function stitch(grid, mat) {
    for (let i = 0; i < grid.length - 1; i++) for (let j = 0; j < grid[i].length - 1; j++)
      [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j], grid[i + 1][j + 1], grid[i][j + 1]].forEach(v => vert(v.p, v.n, mat, v.s));
  }
  // A smooth surface from a function (u, v) -> point; normals are worked out from its slope.
  function surface(fn, nu, nv, mat, outward, shade) {
    const grid = [], e = .002;
    for (let i = 0; i <= nu; i++) {
      const row = [];
      for (let j = 0; j <= nv; j++) {
        const u = i / nu, v = j / nv, p = fn(u, v);
        let n = unit(cross(sub(fn(u + e, v), fn(u - e, v)), sub(fn(u, v + e), fn(u, v - e))));
        if (outward && dot(n, outward(p)) < 0) n = mul(n, -1);
        row.push({ p, n, s: shade ? shade(u, v) : 1 });
      }
      grid.push(row);
    }
    stitch(grid, mat);
  }
  // A cushion: a box with rounded edges. "shape" can puff or stitch it; "place" puts it in the chair.
  function cushion(half, round, mat, place = p => p, shape = p => p, fine = 14, detail = null) {
    for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
      const a = (axis + 1) % 3, b = (axis + 2) % 3;
      const gather = t => t * .45 + (1 - Math.cos(Math.PI * t)) * .275; // more points near the edges
      const onBox = (u, v) => { const q = [0, 0, 0]; q[axis] = side * half[axis]; q[a] = (gather(u) * 2 - 1) * half[a]; q[b] = (gather(v) * 2 - 1) * half[b]; return q; };
      const fn = (u, v) => {
        const q = onBox(u, v), core = q.map((x, k) => clamp(x, -(half[k] - round), half[k] - round));
        const n = unit(sub(q, core));
        return place(shape(add(core, mul(n, round)), n));
      };
      const centre = place([0, 0, 0]);
      const [nu, nv] = (detail && detail(axis, side)) || [fine, fine];
      surface(fn, nu, nv, mat, p => sub(p, centre));
    }
  }
  // A round bar that follows a smooth path through the given points.
  function tube(points, radius, mat, closed = false, sides = 10) {
    const at = i => closed ? points[(i + points.length) % points.length] : points[clamp(i, 0, points.length - 1)];
    const path = [], spans = closed ? points.length : points.length - 1;
    for (let i = 0; i < spans; i++) for (let k = 0, steps = clamp(Math.ceil(Math.hypot(...sub(at(i + 1), at(i))) / .045), 2, 10); k < steps; k++) {
      const t = k / steps, [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      path.push([0, 1, 2].map(c => .5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t)));
    }
    path.push(closed ? path[0] : points[points.length - 1]);
    let side = null;
    const grid = path.map((p, i) => {
      const before = i ? path[i - 1] : closed ? path[path.length - 2] : p, after = i < path.length - 1 ? path[i + 1] : closed ? path[1] : p;
      const along = unit(sub(after, before));
      if (!side) side = unit(cross(along, Math.abs(along[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
      side = unit(sub(side, mul(along, dot(side, along)))); // carry the same side along, so the bar never twists
      const up = cross(along, side), r = typeof radius === "function" ? radius(i / (path.length - 1)) : radius;
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = k / sides * Math.PI * 2, n = add(mul(side, Math.cos(a)), mul(up, Math.sin(a)));
        return { p: add(p, mul(n, r)), n, s: 1 };
      });
    });
    stitch(grid, mat);
  }
  function ball(c, r, mat, squash = [1, 1, 1]) {
    const grid = [], rows = r < .035 ? 7 : 11, around = rows + 4;
    for (let i = 0; i <= rows; i++) {
      const lat = -Math.PI / 2 + i / rows * Math.PI;
      grid.push(Array.from({ length: around + 1 }, (_, j) => {
        const lon = j / around * Math.PI * 2, n = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
        return { p: add(c, [n[0] * r * squash[0], n[1] * r * squash[1], n[2] * r * squash[2]]), n: unit(n.map((x, k) => x / squash[k])), s: 1 };
      }));
    }
    stitch(grid, mat);
  }
  // Spin a side-view outline of [radius, height] points around the centre post. Sharp corners stay sharp.
  function lathe(outline, mat, around = 60) {
    for (let i = 0; i < outline.length - 1; i++) {
      const normalOf = k => { const [r0, y0] = outline[k], [r1, y1] = outline[k + 1]; return unit([y1 - y0, -(r1 - r0), 0]); };
      const here = normalOf(i);
      const blend = k => { if (k < 0 || k > outline.length - 2) return here; const other = normalOf(k); return dot(here, other) > .75 ? unit(add(here, other)) : here; };
      const rings = [[outline[i], blend(i - 1)], [outline[i + 1], blend(i + 1)]];
      stitch(rings.map(([[r, y], n]) => Array.from({ length: around + 1 }, (_, j) => {
        const a = j / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        return { p: [r * c, y, r * s], n: [n[0] * c, n[1], n[0] * s], s: 1 };
      })), mat);
    }
  }
  const tipBack = (angle, origin) => p => { const c = Math.cos(angle), s = Math.sin(angle); return [origin[0] + p[0], origin[1] + p[1] * c + p[2] * s, origin[2] - p[1] * s + p[2] * c]; };
  const shift = o => p => add(p, o);
  const both = fn => { fn(-1); fn(1); };
  // The outline of a rounded rectangle lying flat, for piping and trim.
  function loop(w, d, round, y, cz = 0) {
    const pts = [];
    [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([sx, sz, quarter]) => {
      for (let k = 0; k <= 4; k++) { const a = (quarter + k / 4) * Math.PI / 2; pts.push([sx * (w - round) + Math.cos(a) * round, y, cz + sz * (d - round) + Math.sin(a) * round]); }
    });
    return pts;
  }

  // ---- The floor pool, drawn first so it sits underneath ----
  surface((u, v) => [(u * 2 - 1) * 1.2, -1.46, (v * 2 - 1) * 1.2], 1, 1, FLOOR, () => [0, 1, 0]);
  const floorCount = data.length / 8;

  // ---- Base and pump ----
  lathe([[0, -1.455], [.8, -1.455], [.815, -1.43], [.8, -1.405]], RUBBER);
  lathe([[.8, -1.405], [.775, -1.39], [.76, -1.365], [.735, -1.35], [.7, -1.345], [.69, -1.325], [.66, -1.305], [.57, -1.275], [.46, -1.255], [.36, -1.235], [.29, -1.2], [.235, -1.15], [.215, -1.11], [.245, -1.1], [.245, -1.06], [.195, -1.05]], CHROME);
  lathe([[.19, -1.05], [.19, -.86]], ENAMEL);
  lathe([[.19, -.87], [.235, -.86], [.245, -.835], [.235, -.81], [.145, -.8], [.14, -.58], [.2, -.565], [.285, -.54], [.3, -.51], [.28, -.485], [0, -.48]], CHROME);
  tube([[.15, -.97, .08], [.43, -1.02, .2], [.69, -1.12, .33], [.83, -1.13, .4]], .033, CHROME);
  ball([.87, -1.13, .42], .075, ENAMEL, [1.25, .75, 1]);

  // ---- Seat ----
  cushion([.55, .07, .5], .05, ENAMEL, shift([0, -.43, .02]), undefined, 8);
  tube(loop(.575, .525, .12, -.43, .02), .026, CHROME, true);
  const puff = ([x, y, z], n) => {
    if (n[1] <= 0) return [x, y, z];
    const dome = .055 * Math.max(0, 1 - (x / .58) ** 2) * Math.max(0, 1 - (z / .54) ** 2);
    const seam = Math.exp(-(((Math.abs(x) - .19) / .018) ** 2)) * .034 * smooth(.5, .3, Math.abs(z));
    return [x, y + (dome - seam) * n[1], z];
  };
  cushion([.585, .135, .545], .11, LEATHER, shift([0, -.245, .045]), puff, 16, (axis, side) => axis === 1 && side > 0 && [18, 56]); // the top needs more, for its stitching
  tube(loop(.572, .532, .12, -.146, .045), .015, PIPING, true, 6);

  // ---- Backrest: tufted in diamonds, with an arched top ----
  const backAt = tipBack(.19, [0, -.14, -.47]);
  const TALL = 1.22, spot = { x: .25, y: .235, low: .28 };
  const wide = h => .47 + .05 * smooth(0, .75, h) - .05 * smooth(.8, 1, h); // half width at height h (0..1)
  const crown = a => 1 + .085 * (1 - a * a); // the top is arched
  const tufting = (x, y) => {
    const u1 = x / spot.x + (y - spot.low) / (2 * spot.y), u2 = x / spot.x - (y - spot.low) / (2 * spot.y);
    const near = u => Math.abs(u - Math.round(u));
    const area = smooth(.44, .34, Math.abs(x)) * smooth(.1, .22, y) * smooth(1.14, 1.02, y);
    const crease = Math.max(Math.exp(-((near(u1) / .07) ** 2)), Math.exp(-((near(u2) / .07) ** 2)));
    const pit = Math.exp(-((near(u1) ** 2 + near(u2) ** 2) / .028));
    const pillow = Math.abs(Math.sin(Math.PI * u1) * Math.sin(Math.PI * u2));
    return { depth: area * (.042 * Math.pow(pillow, .6) - .016 * crease - .05 * pit), shade: 1 - area * (.28 * crease + .38 * pit) };
  };
  const soft = (a, power) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), power)), 1 / power);
  // u runs across, w from the bottom to the top. Sine spacing packs points into the rounded edges.
  const across = u => Math.sin((clamp(u, 0, 1) - .5) * Math.PI);
  const panel = front => (u, w) => {
    const a = across(u), b = across(w), h = (b + 1) / 2;
    const x = a * wide(h), y = h * TALL * crown(a);
    const edge = Math.pow(soft(a, 3.4) * soft(b, 5), .55);
    const z = front ? edge * (.12 + (1 - a * a) * .015) + tufting(x, y).depth - a * a * -.035 : -edge * .095 + a * a * .035;
    return backAt([x, y, z]);
  };
  surface(panel(true), 72, 92, LEATHER, () => [0, .19, 1], (u, w) => tufting(across(u) * wide((across(w) + 1) / 2), (across(w) + 1) / 2 * TALL * crown(across(u))).shade);
  surface(panel(false), 20, 26, ENAMEL, () => [0, -.19, -1]);
  // Piping and a chrome band around its edge
  const rimPath = (z, grow) => {
    const pts = [];
    for (let k = 0; k <= 10; k++) { const h = k / 10 * .955; pts.push([wide(h) + grow, h * TALL, z]); }
    for (let k = 0; k <= 16; k++) { const a = Math.cos(k / 16 * Math.PI) * .955; pts.push([a * (wide(1) + grow + .012), TALL * crown(a) * (1 - .04 * Math.pow(Math.abs(a), 6)) + grow, z]); }
    for (let k = 10; k >= 0; k--) { const h = k / 10 * .955; pts.push([-wide(h) - grow, h * TALL, z]); }
    return pts.map(([x, y, zz]) => backAt([x, y, zz + (x / .52) ** 2 * .035]));
  };
  tube(rimPath(.044, .002), .017, PIPING, false, 6);
  tube(rimPath(-.002, .012), .027, CHROME);
  // A chrome medallion on the back, for when it is spun round
  const medal = Array.from({ length: 24 }, (_, k) => { const a = k / 24 * Math.PI * 2; return backAt([Math.cos(a) * .15, .72 + Math.sin(a) * .15, -.104]); });
  tube(medal, .018, CHROME, true, 10);
  ball(backAt([0, .72, -.1]), .052, CHROME, [1, 1, .6]);
  // Chrome tuft buttons
  for (let row = 0; row < 5; row++) {
    const y = spot.low + row * spot.y * 1;
    for (let k = -2; k <= 2; k++) {
      const x = (k + (row % 2) / 2) * spot.x;
      if (Math.abs(x) > .34 || y > 1.06) continue;
      const a = x / wide(y / TALL), h = y / (TALL * crown(a)), edge = Math.pow(soft(a, 3.4) * soft(h * 2 - 1, 5), .55);
      ball(backAt([x, y, edge * (.12 + (1 - a * a) * .015) + a * a * .035 + tufting(x, y).depth + .008]), .026, CHROME);
    }
  }

  // ---- Headrest on two chrome posts ----
  both(s => tube([backAt([s * .13, 1.14, -.04]), backAt([s * .13, 1.3, -.05]), backAt([s * .13, 1.43, -.025])], .026, CHROME));
  const head = tipBack(.12, backAt([0, 1.47, .01]));
  cushion([.29, .115, .105], .1, LEATHER, head, ([x, y, z], n) => [x, y, z + (n[2] > 0 ? .02 * Math.max(0, 1 - (x / .29) ** 2) : 0)], 14);
  tube([[-.27, 0, .055], [-.12, 0, .112], [0, 0, .122], [.12, 0, .112], [.27, 0, .055]].map(head), .012, PIPING, false, 6);
  both(s => ball(head([s * .3, 0, 0]), .045, CHROME, [.6, 1, 1]));

  // ---- Arms: padded rests on chrome frames that curl into a scroll at the front ----
  both(s => {
    const X = s * .715;
    cushion([.1, .062, .39], .058, LEATHER, shift([X, .21, .005]), ([x, y, z], n) => [x, y + (n[1] > 0 ? .02 * Math.max(0, 1 - (z / .39) ** 2) : 0), z], 11);
    tube(loop(.098, .388, .07, .21).map(([x, y, z]) => [x + X, y, z + .005]), .009, PIPING, true, 6);
    const frame = [[s * .54, -.43, -.36], [s * .68, -.36, -.4], [s * .72, -.1, -.41], [s * .715, .1, -.39], [X, .135, -.27], [X, .135, .1], [X, .135, .37]];
    const curl = [];
    for (let k = 1; k <= 22; k++) { const t = k / 22, a = Math.PI / 2 - t * Math.PI * 2.55, r = .14 * (1 - t * .68); curl.push([X, -.005 + Math.sin(a) * r, .38 + Math.cos(a) * r]); }
    tube(frame.concat(curl), t => .043 - .016 * smooth(.62, 1, t), CHROME);
    ball(curl[curl.length - 1].map((v, k) => (k === 0 ? v + s * .012 : v)), .043, CHROME);
    tube([[X, -.145, .37], [s * .7, -.3, .36], [s * .64, -.41, .33], [s * .54, -.43, .28]], .034, CHROME);
    // The ring set into each side
    const ring = Array.from({ length: 20 }, (_, k) => { const a = k / 20 * Math.PI * 2; return [X, -.115 + Math.sin(a) * .15, -.1 + Math.cos(a) * .15]; });
    tube(ring, .022, CHROME, true, 10);
    ball([X, -.115, -.1], .055, CHROME, [.7, 1, 1]);
    for (const [y0, z0] of [[.035, -.1], [-.265, -.1]]) tube([[X, y0, z0], [X, y0 > -.1 ? .12 : -.38, z0], [X + (y0 > -.1 ? 0 : -s * .14), y0 > -.1 ? .13 : -.43, z0]], .02, CHROME, false, 7);
  });

  // ---- Leg rest and footplate ----
  both(s => tube([[s * .3, -.47, .36], [s * .32, -.5, .66], [s * .32, -.72, .86], [s * .33, -1.0, 1.0], [s * .36, -1.08, 1.1]], .036, CHROME));
  cushion([.34, .15, .06], .056, LEATHER, tipBack(.42, [0, -.69, .9]), ([x, y, z], n) => [x, y, z + (n[2] > 0 ? .03 * Math.max(0, 1 - (x / .34) ** 2) : 0)], 12);
  const plate = tipBack(1.2, [0, -1.12, 1.15]); // nearly flat, tipped up toward the feet
  tube(loop(.43, .16, .1, 0).map(([x, , z]) => plate([x, z, 0])), .033, CHROME, true);
  for (const k of [-.085, -.028, .028, .085]) tube([plate([-.4, k, 0]), plate([0, k, 0]), plate([.4, k, 0])], .017, CHROME, false, 7);
  both(s => ball(plate([s * .43, 0, 0]), .05, CHROME));

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  [["p", 3, 0], ["n", 3, 12], ["m", 2, 24]].forEach(([name, size, off]) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 32, off); });
  const count = data.length / 8;
  data.length = 0;
  const U = name => gl.getUniformLocation(prog, name), uX = U("rx"), uY = U("ry"), uA = U("asp");
  gl.clearColor(0, 0, 0, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const limit = (v, most) => Math.max(-most, Math.min(most, v));
  const VIEW = .62, LEAN = .2; // a three-quarter view, looking slightly down
  let px = 0, py = 0, frame = 0, onScreen = true, before = 0, born = 0;
  let grab = null; // the finger or mouse that is holding the chair
  let spun = 0, speed = 0; // how far it has been spun by hand, and how fast it is still turning
  const at = { x: 0, y: 0, tip: 0 }, push = { x: 0, y: 0, tip: 0 }; // pulled away from rest, and springing back
  function settle(secs) {
    spun += speed * secs; speed *= Math.exp(-1.6 * secs);
    for (const k in at) { push[k] += (-170 * at[k] - 13 * push[k]) * secs; at[k] += push[k] * secs; }
  }
  function draw(ms) {
    frame = 0;
    const secs = limit((ms - before) / 1000, 1 / 30); before = ms;
    if (!born) born = ms;
    if (!still && !grab) settle(secs);
    // It swings round into place when the page opens, then turns slowly from side to side.
    const arrive = still ? 0 : -2.6 * Math.pow(1 - Math.min(1, (ms - born) / 1800), 3);
    const sway = still ? 0 : Math.sin((ms - born) / 1000 * Math.PI * 2 / 11) * .34;
    cv.style.translate = at.x.toFixed(1) + "px " + at.y.toFixed(1) + "px";
    cv.style.rotate = limit(at.x * .1 + px * 2, 7).toFixed(2) + "deg";
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w && h) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uX, LEAN + py * .16 + at.tip * .6); gl.uniform1f(uY, VIEW + sway + arrive + px * .7 + spun); gl.uniform1f(uA, Math.max(w / h, .84));
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, floorCount);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, floorCount, count - floorCount);
    }
    if (!still && onScreen) frame = requestAnimationFrame(draw);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(draw); };
  // On computers it also turns a little to follow the mouse anywhere on the page.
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
    const step = (e.clientX - grab.lastX) * .018;
    spun += step;
    speed = limit(step / (Math.max(e.timeStamp - grab.lastTime, 8) / 1000), 18);
    grab.lastX = e.clientX; grab.lastTime = e.timeStamp;
    at.x = limit(grab.from.x + (e.clientX - grab.x) * .4, 46);
    at.y = limit(grab.from.y + (e.clientY - grab.y) * .3, 24);
    at.tip = limit(grab.from.tip + (e.clientY - grab.y) * .005, .45);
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
  // Stop drawing while the chair is scrolled out of view, to save the phone's battery.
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
  document.querySelectorAll(".welcome, #book, .reach, .follow").forEach(part => watch.observe(part));
})();
