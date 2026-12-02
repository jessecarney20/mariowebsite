// Mario Cuts booking server. No third-party packages. Run ONE instance only.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto"), net = require("net");
const cfg = require("./config");

const PASSWORD = process.env.OWNER_PASSWORD || "";
if (cfg.services.some(s => !(Number.isInteger(s.minutes) && s.minutes >= 5))) { console.error("config.js: give every service its minutes."); process.exit(1); }
if (PASSWORD.length < 12) { console.error("Set OWNER_PASSWORD to at least 12 characters."); process.exit(1); }
const TZ = process.env.SHOP_TZ || "America/Chicago";
const PROD = process.env.NODE_ENV === "production";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "bookings.json");
fs.mkdirSync(DATA_DIR, { recursive: true });
// A damaged data file stops startup, so it is never silently overwritten.
let bookings = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : [];

const USERS_FILE = path.join(DATA_DIR, "users.json");
let users = fs.existsSync(USERS_FILE) ? JSON.parse(fs.readFileSync(USERS_FILE, "utf8")) : [];
function writeFile(file, value) {
  fs.writeFileSync(file + ".tmp", JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}
function save(next) { writeFile(FILE, next); bookings = next; }
function saveUsers(next) { writeFile(USERS_FILE, next); users = next; }

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function shopNow() {
  const p = Object.fromEntries(fmt.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const pad = n => String(n).padStart(2, "0");
const isFuture = (d, t) => { const n = shopNow(); return d + t > n.date + n.time; };
// ---- Appointment times. Each service takes its own number of minutes (config.js). ----
// A day's opening and closing time, in minutes. config.js can give some days different hours.
const hoursOn = d => ((cfg.dayHours || {})[new Date(d + "T12:00:00Z").getUTCDay()] || [cfg.openHour, cfg.closeHour]).map(h => Math.round(h * 60));
const toMinutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
// Bookings made before lengths were saved get their service's length.
const lengthOf = b => b.minutes || (cfg.services.find(s => s.name === b.service) || {}).minutes || 45;
// The parts of a day already booked, in order. "skip" leaves out a booking that is being moved.
const busy = (d, skip) => bookings.filter(b => b !== skip && b.time && b.status !== "cancelled" && b.date === d)
  .map(b => [toMinutes(b.time), toMinutes(b.time) + lengthOf(b)])
  // Time Mario has blocked off in config.js (the "blocks" list). Skipping a booking never frees these.
  .concat((cfg.blocks || []).filter(x => x.date === d).map(x => [toMinutes(x.from), toMinutes(x.to)]))
  .sort((a, b) => a[0] - b[0]);
// Start times for an appointment this long. They run back to back from opening time and from the end of each booking,
// so appointments never overlap, never run past closing, and leave no needless gaps.
function openTimes(d, minutes, skip) {
  const out = [], [open, close] = hoursOn(d);
  let free = open;
  for (const [start, end] of busy(d, skip).concat([[close, close]])) {
    for (let t = free; t + minutes <= Math.min(start, close); t += minutes) out.push(toTime(t));
    free = Math.max(free, end);
  }
  return out;
}
// A time that could be booked on an empty day. Whether it is still free is checked separately.
function inHours(d, t, minutes) {
  if (typeof t !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return false;
  const [open, close] = hoursOn(d);
  return toMinutes(t) >= open && toMinutes(t) + minutes <= close;
}
// What the time buttons show: every free start, plus the booked ones (crossed out).
function timeList(d, minutes, skip) {
  const free = new Set(openTimes(d, minutes, skip));
  const all = new Set([...free, ...busy(d, skip).map(([start]) => toTime(start))]);
  return [...all].sort().map(t => ({ time: t, open: free.has(t) && isFuture(d, t) }));
}
function validDate(d) {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + "T12:00:00Z")) || addDays(d, 0) !== d) return false;
  const today = shopNow().date;
  return d >= today && d <= addDays(today, cfg.daysAhead) && cfg.openDays.includes(new Date(d + "T12:00:00Z").getUTCDay());
}

// ---- Paying ahead with Venmo (optional) ----
// The site cannot see Venmo. A customer says they sent money; only the owner can mark it received.
// A booking's "pay" holds: sent (customer's word), got (owner checked Venmo), missing, settled.
let VENMO = String(cfg.shop.venmo || "").trim().replace(/^@/, "");
if (VENMO && !/^[A-Za-z0-9_-]{1,50}$/.test(VENMO)) { console.error("config.js: venmo should be only the username. Paying ahead is off."); VENMO = ""; }
const cents = dollars => Math.round(dollars * 100);
const payCode = b => b.id.replace(/-/g, "").slice(0, 6).toUpperCase(); // goes in the Venmo note, so no name or date is in it
function payView(b) {
  const p = b.pay || {}, entry = p.got || p.sent;
  return { state: p.got ? "got" : p.sent ? "sent" : p.missing ? "missing" : "none", amount: entry ? entry.cents / 100 : 0, code: payCode(b) };
}
const unpaid = b => !(b.pay && (b.pay.sent || b.pay.got));
const canPay = b => !!VENMO && upcoming(b) && unpaid(b);
const payInfo = b => ({ venmo: VENMO, service: b.service, price: b.price, status: b.status, canPay: canPay(b), pay: payView(b) });
const tipOf = b => b.status === "earned" ? b.tip || 0 : b.pay && b.pay.got ? Math.max(0, b.pay.got.cents - cents(b.price)) / 100 : 0;
// Money still to sort out: a payment to check, or one received for a cut that isn't finished.
const openMoney = b => !!b.pay && (b.pay.sent && !b.pay.got || !!b.pay.got && b.status !== "done" && !b.pay.settled);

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
// The visitor's address. On Render, Cloudflare sets CF-Connecting-IP itself. X-Forwarded-For can start with
// whatever the visitor typed, so it is only used when that header is missing.
function clientIp(req) {
  const proxy = process.env.TRUST_PROXY === "1";
  const found = [proxy && req.headers["cf-connecting-ip"], proxy && String(req.headers["x-forwarded-for"] || "").split(",")[0], req.socket.remoteAddress]
    .map(v => String(v || "").trim()).find(v => net.isIP(v)) || "unknown";
  return network(found);
}
// One IPv6 connection owns a whole block of addresses, so those count as one (the first four groups).
function network(ip) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  if (net.isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split("%")[0].split("::").map(part => part ? part.split(":") : []);
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(":") + "::/64";
}
// Bookings remember a scrambled form of the address, never the address itself.
const SECRET_FILE = path.join(DATA_DIR, "ip-secret");
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
const IP_SECRET = fs.readFileSync(SECRET_FILE, "utf8");
const ipKey = ip => crypto.createHmac("sha256", IP_SECRET).update(ip).digest("hex");
// A US number that could be real: area code and next three digits don't start with 0 or 1, and not one digit repeated.
function realPhone(v) {
  let d = typeof v === "string" ? v.replace(/\D/g, "") : "";
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) && !/^(\d)\1{9}$/.test(d) ? d : "";
}

// ---- Customer accounts ----
const scrypt = require("util").promisify(crypto.scrypt);
const MONTH = 30 * 86400;
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return { salt, hash: (await scrypt(password, salt, 64)).toString("hex") };
}
async function passwordMatches(password, record) {
  // Unknown accounts do the same work, so timing reveals less.
  const got = await scrypt(typeof password === "string" ? password.slice(0, 200) : "", record ? record.salt : "none", 64);
  return !!record && crypto.timingSafeEqual(got, Buffer.from(record.hash, "hex"));
}
const goodPassword = p => typeof p === "string" && p.length >= 10 && p.length <= 200;
const custToken = req => (/(?:^|;\s*)cust=([a-f0-9]{64})/.exec(req.headers.cookie || "") || [])[1];
function currentUser(req) {
  const t = custToken(req);
  if (!t) return null;
  const h = sha(t).toString("hex");
  return users.find(u => u.sessions.some(s => s.hash === h && s.expires > Date.now())) || null;
}
const custCookie = (v, age) => `cust=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${PROD ? "; Secure" : ""}`;
// Returns the new cookie and the user's updated session list (stored hashed, newest five).
function newSession(old) {
  const token = crypto.randomBytes(32).toString("hex");
  const sessions = [...old.filter(s => s.expires > Date.now()).slice(-4), { hash: sha(token).toString("hex"), expires: Date.now() + MONTH * 1000 }];
  return { sessions, headers: { "Set-Cookie": custCookie(token, MONTH) } };
}
const publicUser = u => ({ name: u.name, email: u.email, phone: u.phone });
const cleanName = v => { const s = typeof v === "string" ? v.trim() : ""; return s && s.length <= 60 ? s : ""; };
const cleanPhone = v => { const d = typeof v === "string" ? v.replace(/\D/g, "") : ""; return d.length >= 10 && d.length <= 15 ? d : ""; };
const upcoming = b => b.status === "booked" && isFuture(b.date, b.time);

async function account(route, req, res, ip) {
  if (route === "GET /api/me") {
    const u = currentUser(req);
    return send(res, 200, { user: u ? publicUser(u) : null });
  }
  if (route === "POST /api/signup") {
    const b = await readJson(req);
    if (limited("signup:" + ip, 5, 36e5) || limited("signup:all", 60, 36e5)) return send(res, 429, { error: "Too many sign-ups. Please try again later." });
    const name = cleanName(b.name), phone = cleanPhone(b.phone);
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    if (!name) return send(res, 400, { error: "Enter your name." });
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Enter a valid email address." });
    if (!phone) return send(res, 400, { error: "Enter a phone number with area code." });
    if (!goodPassword(b.password)) return send(res, 400, { error: "Use a password of at least 10 characters." });
    const password = await hashPassword(b.password);
    // Checked after the await, so one email cannot be registered twice.
    if (users.some(u => u.email === email)) return send(res, 409, { error: "An account with that email already exists. Try signing in." });
    const s = newSession([]);
    const user = { id: crypto.randomUUID(), name, email, phone, ...password, sessions: s.sessions };
    saveUsers([...users, user]);
    return send(res, 201, { user: publicUser(user) }, s.headers);
  }
  if (route === "POST /api/login") {
    const b = await readJson(req);
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase().slice(0, 120) : "";
    if (limited("clogin:" + ip, 10, 9e5) || limited("clogin:" + ip + ":" + email, 5, 9e5) || limited("clogin:mail:" + email, 20, 9e5))
      return send(res, 429, { error: "Too many attempts. Wait 15 minutes." });
    const found = users.find(u => u.email === email);
    const ok = await passwordMatches(b.password, found);
    const user = ok && users.find(u => u.id === found.id && u.hash === found.hash);
    if (!user) return send(res, 401, { error: "Wrong email or password." });
    const s = newSession(user.sessions);
    saveUsers(users.map(u => u === user ? { ...u, sessions: s.sessions } : u));
    return send(res, 200, { user: publicUser(user) }, s.headers);
  }

  const b = req.method === "POST" ? await readJson(req) : {};
  const user = currentUser(req); // read after the body, so it is up to date
  if (!user) return send(res, 401, { error: "Please sign in." });
  const mine = id => bookings.find(x => x.id === id && x.userId === user.id && upcoming(x));

  if (route === "POST /api/logout") {
    const h = sha(custToken(req)).toString("hex");
    saveUsers(users.map(u => u === user ? { ...u, sessions: u.sessions.filter(s => s.hash !== h) } : u));
    return send(res, 200, { ok: true }, { "Set-Cookie": custCookie("", 0) });
  }
  if (route === "GET /api/my/bookings") {
    return send(res, 200, { bookings: bookings.filter(x => x.userId === user.id)
      .map(x => ({ id: x.id, service: x.service, minutes: lengthOf(x), price: x.price, date: x.date, time: x.time, status: x.status, upcoming: upcoming(x), canPay: canPay(x), pay: payView(x) })), venmo: VENMO });
  }
  if (route === "POST /api/my/cancel") {
    const found = mine(b.id);
    if (!found) return send(res, 404, { error: "That booking cannot be cancelled." });
    save(bookings.map(x => x === found ? { ...x, status: "cancelled" } : x));
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/my/reschedule") {
    if (limited("move:" + user.id, 10, 36e5)) return send(res, 429, { error: "Too many changes. Please try again later." });
    const found = mine(b.id);
    if (!found) return send(res, 404, { error: "That booking cannot be changed." });
    const minutes = lengthOf(found);
    if (!validDate(b.date) || !inHours(b.date, b.time, minutes) || !isFuture(b.date, b.time)) return send(res, 400, { error: "Pick an available date and time." });
    if (!openTimes(b.date, minutes, found).includes(b.time)) return send(res, 409, { error: "Sorry, that time is taken." });
    // One write moves the booking: the old time is only freed if the new one is saved.
    save(bookings.map(x => x === found ? { ...x, date: b.date, time: b.time, minutes } : x));
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/my/password" || route === "POST /api/my/delete") {
    if (limited("confirm:" + user.id, 5, 9e5)) return send(res, 429, { error: "Too many attempts. Wait 15 minutes." });
    if (!(await passwordMatches(b.password, user))) return send(res, 400, { error: "Your current password is wrong." });
    if (route === "POST /api/my/password") {
      if (!goodPassword(b.newPassword)) return send(res, 400, { error: "Use a new password of at least 10 characters." });
      const password = await hashPassword(b.newPassword);
      if (!users.includes(user)) return send(res, 409, { error: "Your account changed. Please try again." });
      const s = newSession([]); // signs out every other device
      saveUsers(users.map(u => u === user ? { ...u, ...password, sessions: s.sessions } : u));
      return send(res, 200, { ok: true }, s.headers);
    }
    if (!users.some(u => u.id === user.id)) return send(res, 404, { error: "Account not found." });
    // Cancel upcoming visits and strip personal details from this account's records.
    save(bookings.map(x => x.userId !== user.id ? x : { ...x, status: upcoming(x) ? "cancelled" : x.status, name: "Deleted account", phone: "", userId: undefined, cancelHash: undefined, ipKey: undefined }));
    saveUsers(users.filter(u => u.id !== user.id));
    return send(res, 200, { ok: true }, { "Set-Cookie": custCookie("", 0) });
  }
  send(res, 404, { error: "Not found." });
}

const SECURITY = {
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
  // Other websites cannot load this site's files or pictures straight from here, or reach into its windows.
  "Cross-Origin-Resource-Policy": "same-origin", "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  // On the live site, browsers must always use the encrypted https address.
  ...(PROD ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
  "Content-Security-Policy": "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-src https://www.tiktok.com https://www.instagram.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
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
  "/owner.js": ["owner.js", "text/javascript"],
  "/account": ["account.html", "text/html"], "/account.js": ["account.js", "text/javascript"], "/scene.js": ["scene.js", "text/javascript"],
  "/press.js": ["press.js", "text/javascript"], "/favicon.svg": ["favicon.svg", "image/svg+xml"],
  "/favicon.ico": ["favicon.ico", "image/x-icon"], "/icon-180.png": ["icon-180.png", "image/png"],
  "/chair.png": ["chair.png", "image/png"], "/pay.js": ["pay.js", "text/javascript"],
  "/leather.jpg": ["leather.jpg", "image/jpeg"], "/tilt.js": ["tilt.js", "text/javascript"]
};

// ---- "Add to calendar": a file the customer's phone can open. It holds no names or numbers. ----
// Times have no zone, so the calendar shows the same clock time as the shop.
function calendarFile(query) {
  const service = cfg.services.find(s => s.name === query.get("service"));
  const d = query.get("date") || "", t = query.get("time") || "";
  if (!service || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + "T12:00:00Z")) || addDays(d, 0) !== d || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return null;
  const minutes = Number(query.get("minutes"));
  const length = Number.isInteger(minutes) && minutes >= 5 && minutes <= 240 ? minutes : service.minutes;
  const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15);
  const start = Date.parse(d + "T" + t + ":00Z");
  const text = v => String(v).replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
  const alarm = before => ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + text(cfg.shop.name + " appointment"), "TRIGGER:" + before, "END:VALARM"];
  const contact = cfg.shop.phone ? " To change it, contact Mario at " + cfg.shop.phone + "." : "";
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mario Cuts//Booking//EN", "BEGIN:VEVENT",
    "UID:" + sha(service.id + d + t).toString("hex").slice(0, 32) + "@mario-cuts",
    "DTSTAMP:" + stamp(Date.now()) + "Z", "DTSTART:" + stamp(start), "DTEND:" + stamp(start + length * 6e4),
    "SUMMARY:" + text(cfg.shop.name + ": " + service.name),
    ...(cfg.shop.address ? ["LOCATION:" + text(cfg.shop.address)] : []),
    "DESCRIPTION:" + text(service.name + " at " + cfg.shop.name + "." + contact),
    ...alarm("-P1D"), ...alarm("-PT2H"), "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

async function handle(req, res) {
  const url = new URL(req.url, "http://x"), route = req.method + " " + url.pathname, ip = clientIp(req);
  if (req.method === "GET" && Object.hasOwn(FILES, url.pathname)) {
    const [name, type] = FILES[url.pathname];
    res.writeHead(200, { ...SECURITY, "Content-Type": /^text\/|svg/.test(type) ? type + "; charset=utf-8" : type });
    return res.end(fs.readFileSync(path.join(__dirname, "public", name)));
  }
  if (route === "GET /calendar.ics") {
    const file = calendarFile(url.searchParams);
    if (!file) return send(res, 400, { error: "That calendar link is not valid." });
    res.writeHead(200, { ...SECURITY, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="mario-cuts.ics"', "Cache-Control": "no-store" });
    return res.end(file);
  }
  if (/^\/api\/(me|signup|login|logout|my\/[a-z]+)$/.test(url.pathname)) return account(route, req, res, ip);
  if (route === "GET /api/config") {
    const today = shopNow().date;
    return send(res, 200, { shop: cfg.shop, venmo: VENMO, services: cfg.services, openDays: cfg.openDays, openHour: cfg.openHour, closeHour: cfg.closeHour, dayHours: cfg.dayHours || {}, today, lastDay: addDays(today, cfg.daysAhead) });
  }
  if (route === "GET /api/times") {
    const d = url.searchParams.get("date");
    // ?service=ID gives times for that service. ?move=ID gives times for moving your own booking.
    const chosen = cfg.services.find(s => s.id === url.searchParams.get("service"));
    const user = url.searchParams.has("move") ? currentUser(req) : null;
    const moving = user ? bookings.find(x => x.id === url.searchParams.get("move") && x.userId === user.id && upcoming(x)) : null;
    const minutes = moving ? lengthOf(moving) : chosen ? chosen.minutes : Math.min(...cfg.services.map(s => s.minutes));
    return send(res, 200, { times: validDate(d) ? timeList(d, minutes, moving) : [] });
  }
  if (route === "POST /api/bookings") {
    const b = await readJson(req);
    if (limited("book:" + ip, 8, 36e5) || limited("book:all", 100, 36e5)) return send(res, 429, { error: "Too many requests. Please try again later or call the shop." });
    const service = cfg.services.find(s => s.id === b.service);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    const digits = realPhone(b.phone);
    if (!service) return send(res, 400, { error: "Pick a service." });
    if (!validDate(b.date) || !inHours(b.date, b.time, service.minutes) || !isFuture(b.date, b.time)) return send(res, 400, { error: "Pick an available date and time." });
    if (!name || name.length > 60) return send(res, 400, { error: "Enter your name." });
    if (!digits) return send(res, 400, { error: "Enter a real phone number with area code." });
    const user = currentUser(req); // guests can still book without an account
    if (user && bookings.filter(x => x.userId === user.id && upcoming(x)).length >= cfg.maxActivePerPhone)
      return send(res, 409, { error: "Your account has the maximum number of upcoming bookings." });
    // No await between this check and save(), so two requests cannot take one slot.
    // Upcoming bookings from one internet connection. It is saved with each booking, so a restart doesn't reset it.
    const from = ipKey(ip);
    if (bookings.filter(x => x.ipKey === from && upcoming(x)).length >= cfg.maxActivePerIp)
      return send(res, 409, { error: "This internet connection has the maximum of " + cfg.maxActivePerIp + " upcoming bookings. Contact the shop to book more." });
    if (!openTimes(b.date, service.minutes).includes(b.time)) return send(res, 409, { error: "Sorry, that time was just taken." });
    if (bookings.filter(x => x.phone === digits && x.status === "booked" && isFuture(x.date, x.time)).length >= cfg.maxActivePerPhone)
      return send(res, 409, { error: "This phone number has the maximum number of upcoming bookings." });
    const token = crypto.randomBytes(24).toString("hex");
    save([...bookings, { id: crypto.randomUUID(), name, phone: digits, service: service.name, price: service.price, minutes: service.minutes, date: b.date, time: b.time, status: "booked", cancelHash: sha(token).toString("hex"), userId: user ? user.id : undefined, ipKey: from }]);
    return send(res, 201, { cancelToken: token, saved: !!user });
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
  if (route === "POST /api/pay/info") {
    const { token } = await readJson(req);
    if (limited("payinfo:" + ip, 120, 36e5)) return send(res, 429, { error: "Too many requests." });
    const hash = sha(token).toString("hex");
    const found = bookings.find(x => x.cancelHash === hash);
    if (!found) return send(res, 404, { error: "Booking not found." });
    return send(res, 200, payInfo(found));
  }
  if (route === "POST /api/pay/sent") {
    // Either the booking's private link (guests) or the signed-in account that owns it.
    const { token, id, tip } = await readJson(req);
    if (limited("paysent:" + ip, 20, 36e5) || limited("paysent:all", 200, 36e5)) return send(res, 429, { error: "Too many requests." });
    const user = currentUser(req), hash = token ? sha(token).toString("hex") : "";
    const found = bookings.find(x => hash ? x.cancelHash === hash : !!user && x.userId === user.id && x.id === id);
    if (!VENMO || !found || found.status !== "booked") return send(res, 404, { error: "That booking cannot be paid here." });
    if (!unpaid(found)) return send(res, 409, { error: "A payment is already noted for this booking." });
    if (typeof tip !== "number" || !(tip >= 0 && tip <= 200)) return send(res, 400, { error: "Enter a tip from $0 to $200." });
    const next = { ...found, pay: { sent: { cents: cents(found.price) + cents(tip), at: Date.now() } } };
    save(bookings.map(x => x === found ? next : x));
    return send(res, 200, payInfo(next));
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
    // "earned" records are all that is left of finished cuts after the list is cleared: a date and a price, for revenue.
    // Mario writes people in himself. Any time of day is his call, but two appointments can never overlap.
    // The phone number is optional, and the customer limit doesn't apply.
    if (route === "POST /api/owner/add") {
      const b = await readJson(req);
      const service = cfg.services.find(s => s.id === b.service);
      const name = typeof b.name === "string" ? b.name.trim() : "";
      const typed = typeof b.phone === "string" ? b.phone.trim() : "";
      const digits = typed.replace(/\D/g, "");
      const today = shopNow().date, d = b.date;
      if (!service) return send(res, 400, { error: "Pick a service." });
      if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + "T12:00:00Z")) || addDays(d, 0) !== d || d < today || d > addDays(today, cfg.daysAhead))
        return send(res, 400, { error: "Pick a date from today to " + cfg.daysAhead + " days ahead." });
      if (typeof b.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) || toMinutes(b.time) + service.minutes > 24 * 60) return send(res, 400, { error: "Pick a time." });
      if (!name || name.length > 60) return send(res, 400, { error: "Enter their name." });
      if (typed && (digits.length < 10 || digits.length > 15)) return send(res, 400, { error: "Enter the phone number with area code, or leave it empty." });
      const start = toMinutes(b.time);
      if (busy(d).some(([from, to]) => start < to && start + service.minutes > from)) return send(res, 409, { error: "That time overlaps another appointment." });
      save([...bookings, { id: crypto.randomUUID(), name, phone: digits, service: service.name, price: service.price, minutes: service.minutes, date: d, time: b.time, status: "booked" }]);
      return send(res, 201, { ok: true });
    }
    if (route === "GET /api/owner/bookings") return send(res, 200, {
      now: shopNow(),
      services: cfg.services,
      lastDay: addDays(shopNow().date, cfg.daysAhead),
      venmo: VENMO,
      shop: cfg.shop,
      bookings: bookings.filter(b => b.status !== "earned").map(({ cancelHash, userId, ipKey, ...b }) => ({ ...b, minutes: lengthOf(b), code: payCode(b), tip: tipOf(b), openMoney: openMoney(b) })),
      earned: bookings.filter(b => b.status === "earned").map(({ date, price, tip }) => ({ date, price, tip: tip || 0 }))
    });
    if (route === "POST /api/owner/payment") {
      const { id, action, amount } = await readJson(req);
      const found = bookings.find(b => b.status !== "earned" && b.id === id);
      const p = (found && found.pay) || {};
      let pay = null;
      if (action === "got" && found) {
        if (typeof amount !== "number" || !(amount >= .01 && amount <= 1000)) return send(res, 400, { error: "Enter the amount you got, like 48." });
        pay = { ...p, missing: undefined, settled: undefined, got: { cents: cents(amount), at: Date.now() } };
      } else if (action === "missing" && p.sent && !p.got) pay = { missing: true };
      else if (action === "undo" && p.got) pay = { ...p, got: undefined, settled: undefined };
      else if (action === "settle" && p.got && found.status === "cancelled") pay = { ...p, settled: true };
      if (!pay) return send(res, 400, { error: "That payment cannot be changed." });
      save(bookings.map(b => b === found ? { ...b, pay } : b));
      return send(res, 200, { ok: true });
    }
    if (route === "POST /api/owner/clear") {
      const { confirm, resetRevenue } = await readJson(req);
      if (confirm !== "CLEAR") return send(res, 400, { error: "Type CLEAR to confirm." });
      // Bookings with Venmo money still to sort out stay, so that record is never lost.
      const kept = bookings.filter(b => b.status !== "earned" && openMoney(b));
      const removed = bookings.filter(b => b.status !== "earned").length - kept.length;
      const finished = bookings.filter(b => (b.status === "done" || b.status === "earned") && !kept.includes(b));
      save(kept.concat(resetRevenue === true ? [] : finished.map(b => ({ status: "earned", date: b.date, price: b.price, tip: tipOf(b) || undefined }))));
      return send(res, 200, { removed, kept: kept.length });
    }
    if (route === "POST /api/owner/status") {
      const { id, status } = await readJson(req);
      if (!["done", "cancelled"].includes(status) || !bookings.some(b => b.id === id && b.status === "booked")) return send(res, 400, { error: "That booking cannot be changed." });
      save(bookings.map(b => b.id === id ? { ...b, status } : b));
      return send(res, 200, { ok: true });
    }
    if (route === "POST /api/owner/reset-customer") {
      const { email } = await readJson(req);
      const found = users.find(u => u.email === String(email).trim().toLowerCase());
      if (!found) return send(res, 404, { error: "No account uses that email." });
      const temporary = crypto.randomBytes(9).toString("base64url");
      const password = await hashPassword(temporary);
      if (!users.includes(found)) return send(res, 409, { error: "That account changed. Please try again." });
      saveUsers(users.map(u => u === found ? { ...u, ...password, sessions: [] } : u));
      return send(res, 200, { temporary, name: found.name, phone: found.phone });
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
})).listen(process.env.PORT || 3000, process.env.BIND_HOST || "0.0.0.0", () => console.log("Mario Cuts is running"));
