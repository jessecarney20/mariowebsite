// Mario Cuts booking server. No third-party packages. Run ONE instance only.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const cfg = require("./config");

const PASSWORD = process.env.OWNER_PASSWORD || "";
if (PASSWORD.length < 12) { console.error("Set OWNER_PASSWORD to at least 12 characters."); process.exit(1); }
const TZ = process.env.SHOP_TZ || "America/Chicago";
const PROD = process.env.NODE_ENV === "production";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "bookings.json");
fs.mkdirSync(DATA_DIR, { recursive: true });
// A damaged data file stops startup, so it is never silently overwritten.
let bookings = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : [];

function save(next) {
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(FILE + ".tmp", FILE);
  bookings = next;
}

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function shopNow() {
  const p = Object.fromEntries(fmt.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const pad = n => String(n).padStart(2, "0");
const isFuture = (d, t) => { const n = shopNow(); return d + t > n.date + n.time; };
function allTimes() {
  const out = [];
  for (let m = cfg.openHour * 60; m + cfg.slotMinutes <= cfg.closeHour * 60; m += cfg.slotMinutes) out.push(pad(Math.floor(m / 60)) + ":" + pad(m % 60));
  return out;
}
function validDate(d) {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + "T12:00:00Z")) || addDays(d, 0) !== d) return false;
  const today = shopNow().date;
  return d >= today && d <= addDays(today, cfg.daysAhead) && cfg.openDays.includes(new Date(d + "T12:00:00Z").getUTCDay());
}
const isTaken = (d, t) => bookings.some(b => b.status !== "cancelled" && b.date === d && b.time === t);

const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < ms);
  list.push(now); hits.set(key, list);
  return list.length > max;
}
setInterval(() => hits.clear(), 36e5).unref();

const sessions = new Map(); // token -> expiry; a restart signs the owner out
const sha = s => crypto.createHash("sha256").update(String(s)).digest();
const cookie = req => (/(?:^|;\s*)owner=([a-f0-9]{64})/.exec(req.headers.cookie || "") || [])[1];
const isOwner = req => (sessions.get(cookie(req)) || 0) > Date.now();
const setCookie = (v, age) => `owner=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${PROD ? "; Secure" : ""}`;
const clientIp = req => (process.env.TRUST_PROXY === "1" && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress;

const SECURITY = {
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
function send(res, code, body, headers = {}) {
  res.writeHead(code, { ...SECURITY, "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}
function readJson(req) {
  return new Promise((ok, bad) => {
    if (!String(req.headers["content-type"]).startsWith("application/json")) return bad(new Error("type"));
    let s = "";
    req.on("data", c => { s += c; if (s.length > 4000) req.destroy(); });
    req.on("end", () => { try { const v = JSON.parse(s); v && typeof v === "object" ? ok(v) : bad(new Error("json")); } catch (e) { bad(e); } });
    req.on("error", bad);
  });
}

const FILES = {
  "/": ["index.html", "text/html"], "/owner": ["owner.html", "text/html"],
  "/style.css": ["style.css", "text/css"], "/app.js": ["app.js", "text/javascript"],
  "/owner.js": ["owner.js", "text/javascript"], "/scene.js": ["scene.js", "text/javascript"]
};

async function handle(req, res) {
  const url = new URL(req.url, "http://x"), route = req.method + " " + url.pathname, ip = clientIp(req);
  if (req.method === "GET" && Object.hasOwn(FILES, url.pathname)) {
    const [name, type] = FILES[url.pathname];
    res.writeHead(200, { ...SECURITY, "Content-Type": type + "; charset=utf-8" });
    return res.end(fs.readFileSync(path.join(__dirname, "public", name)));
  }
  if (route === "GET /api/config") {
    const today = shopNow().date;
    return send(res, 200, { shop: cfg.shop, services: cfg.services, openDays: cfg.openDays, openHour: cfg.openHour, closeHour: cfg.closeHour, today, lastDay: addDays(today, cfg.daysAhead) });
  }
  if (route === "GET /api/times") {
    const d = url.searchParams.get("date");
    return send(res, 200, { times: validDate(d) ? allTimes().map(t => ({ time: t, open: isFuture(d, t) && !isTaken(d, t) })) : [] });
  }
  if (route === "POST /api/bookings") {
    const b = await readJson(req);
    if (limited("book:" + ip, 8, 36e5) || limited("book:all", 100, 36e5)) return send(res, 429, { error: "Too many requests. Please try again later or call the shop." });
    const service = cfg.services.find(s => s.id === b.service);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    const digits = typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
    if (!service) return send(res, 400, { error: "Pick a service." });
    if (!validDate(b.date) || !allTimes().includes(b.time) || !isFuture(b.date, b.time)) return send(res, 400, { error: "Pick an available date and time." });
    if (!name || name.length > 60) return send(res, 400, { error: "Enter your name." });
    if (digits.length < 10 || digits.length > 15) return send(res, 400, { error: "Enter a phone number with area code." });
    // No await between this check and save(), so two requests cannot take one slot.
    if (isTaken(b.date, b.time)) return send(res, 409, { error: "Sorry, that time was just taken." });
    if (bookings.filter(x => x.phone === digits && x.status === "booked" && isFuture(x.date, x.time)).length >= cfg.maxActivePerPhone)
      return send(res, 409, { error: "This phone number has the maximum number of upcoming bookings." });
    const token = crypto.randomBytes(24).toString("hex");
    save([...bookings, { id: crypto.randomUUID(), name, phone: digits, service: service.name, price: service.price, date: b.date, time: b.time, status: "booked", cancelHash: sha(token).toString("hex") }]);
    return send(res, 201, { cancelToken: token });
  }
  if (route === "POST /api/cancel") {
    const { token } = await readJson(req);
    if (limited("cancel:" + ip, 20, 36e5)) return send(res, 429, { error: "Too many requests." });
    const hash = sha(token).toString("hex");
    const found = bookings.find(x => x.cancelHash === hash && x.status === "booked" && isFuture(x.date, x.time));
    if (!found) return send(res, 404, { error: "No upcoming booking matches this link." });
    save(bookings.map(x => x === found ? { ...x, status: "cancelled" } : x));
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/owner/login") {
    const { password } = await readJson(req);
    if (limited("login:" + ip, 5, 9e5) || limited("login:all", 50, 9e5)) return send(res, 429, { error: "Too many attempts. Wait 15 minutes." });
    if (!crypto.timingSafeEqual(sha(password), sha(PASSWORD))) return send(res, 401, { error: "Wrong password." });
    const t = crypto.randomBytes(32).toString("hex");
    sessions.set(t, Date.now() + 12 * 36e5);
    return send(res, 200, { ok: true }, { "Set-Cookie": setCookie(t, 43200) });
  }
  if (url.pathname.startsWith("/api/owner/")) {
    if (!isOwner(req)) return send(res, 401, { error: "Please sign in." });
    if (route === "GET /api/owner/bookings") return send(res, 200, { now: shopNow(), bookings: bookings.map(({ cancelHash, ...b }) => b) });
    if (route === "POST /api/owner/status") {
      const { id, status } = await readJson(req);
      if (!["done", "cancelled"].includes(status) || !bookings.some(b => b.id === id && b.status === "booked")) return send(res, 400, { error: "That booking cannot be changed." });
      save(bookings.map(b => b.id === id ? { ...b, status } : b));
      return send(res, 200, { ok: true });
    }
    if (route === "POST /api/owner/logout") {
      await readJson(req); sessions.delete(cookie(req));
      return send(res, 200, { ok: true }, { "Set-Cookie": setCookie("", 0) });
    }
  }
  send(res, 404, { error: "Not found." });
}

http.createServer((req, res) => handle(req, res).catch(e => {
  const bad = ["type", "json"].includes(e.message) || e instanceof SyntaxError;
  if (!bad) console.error(e);
  if (!res.headersSent) send(res, bad ? 400 : 500, { error: bad ? "Bad request." : "Server error. Your change was not saved." });
})).listen(process.env.PORT || 3000, "0.0.0.0", () => console.log("Mario Cuts is running"));
