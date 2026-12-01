const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const lasts = n => n === 60 ? "1 hour" : n + " min";
const nice = d => new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

async function api(url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

// Booking shows one step at a time: 1 cut, 2 date, 3 time, 4 your info, then 5 booked.
const SCREENS = ["step1", "step2", "step3", "step4", "done"];
const GONE = "That time is no longer open. Pick another one.";
let config = null, service = null, date = null, time = null, month = null;
let step = 1, request = 0, drawn = "", sending = false, todayFull = false, waiting = 0;

const screen = n => $(SCREENS[n - 1]);
const ready = n => n === 1 || (n === 2 && !!service) || (n === 3 && !!(service && date)) || (n === 4 && !!(service && date && time));
const mark = (box, chosen) => box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === chosen)));
const say = text => { $("msg").textContent = text; if (text) $("msg").scrollIntoView({ block: "nearest" }); };

function paintSteps() {
  $("stepbar").querySelectorAll("button").forEach(b => {
    const n = Number(b.dataset.step);
    b.disabled = n !== step && !ready(n);
    if (n === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  });
  $("stepbar").hidden = step === 5;
  $("back").hidden = step === 1 || step === 5;
  $("again").hidden = step !== 5;
  $("cancelPay").hidden = step === 5 || !$("cancelPay").childElementCount; // the "booked" screen has its own copy
}
function showBooking() {
  screen(step).querySelector("h3").focus({ preventScroll: true });
  $("book").scrollIntoView({ block: "start" });
}
function go(n, note = "", quiet = false) {
  clearTimeout(waiting);
  $("book").classList.toggle("back", n < step); // slide in from the side you're heading to
  step = n;
  SCREENS.forEach((id, i) => { $(id).hidden = i !== n - 1; });
  if (n === 2) { drawCalendar(); checkToday(); }
  if (n === 4) fillTicket("tk", { service, date, time });
  paintSteps();
  $("msg").textContent = note;
  if (!quiet) showBooking();
}
// Wait a moment after a tap, so the button is seen going in, then move on.
function later(n) {
  clearTimeout(waiting);
  waiting = setTimeout(() => { if (ready(n)) go(n); }, 320);
}
// Open times depend on how long the service takes, so a new choice starts the time over.
function newService(id) {
  service = id; time = null; drawn = ""; request++; todayFull = false;
  $("times").replaceChildren(); $("dayNote").textContent = "";
  if (date) loadTimes();
}
const timesUrl = d => "/api/times?date=" + encodeURIComponent(d) + (service ? "&service=" + encodeURIComponent(service) : "");
function restart(quiet) {
  service = date = time = month = null; drawn = ""; request++;
  mark($("services"), null); $("times").replaceChildren(); $("dayNote").textContent = "";
  go(1, "", quiet);
}
function fillTicket(prefix, pick) {
  const s = config && config.services.find(x => x.id === pick.service);
  $(prefix + "Name").textContent = s ? s.name : "";
  $(prefix + "Lbl").textContent = s ? "Your appointment, " + lasts(s.minutes) : "Your appointment";
  $(prefix + "Price").textContent = s ? "$" + s.price : "";
  $(prefix + "When").textContent = pick.date && pick.time ? nice(pick.date) + " at " + clock(pick.time) : "";
}

// ---- The calendar (dates are the shop's, so the maths is done in UTC) ----
const utc = d => new Date(d + "T12:00:00Z");
const iso = x => x.toISOString().slice(0, 10);
const addDays = (d, n) => iso(new Date(utc(d).getTime() + n * 864e5));
const dayText = (d, parts) => utc(d).toLocaleDateString("en-US", { ...parts, timeZone: "UTC" });
const bookable = d => d >= config.today && d <= config.lastDay && config.openDays.includes(utc(d).getUTCDay()) && !(d === config.today && todayFull);
function firstBookable() {
  for (let d = config.today; d <= config.lastDay; d = addDays(d, 1)) if (bookable(d)) return d;
  return config.today;
}
function dayButton(d, showMonth) {
  const b = el("button", null, d === config.today ? "day today" : "day");
  if (showMonth) b.append(el("span", dayText(d, { month: "short" }), "mo"));
  b.append(String(Number(d.slice(8))));
  b.type = "button"; b.dataset.date = d; b.disabled = !bookable(d);
  b.setAttribute("aria-label", dayText(d, { weekday: "long", month: "long", day: "numeric" }) + (b.disabled ? ", not available" : ""));
  b.setAttribute("aria-pressed", String(d === date));
  b.onclick = () => pickDate(b);
  return b;
}
// A short booking window (5 weeks or less) shows as one block of whole weeks.
function weekCells() {
  $("monthName").textContent = dayText(config.today, { month: "short", day: "numeric" }) + " – " + dayText(config.lastDay, { month: "short", day: "numeric" });
  const from = addDays(config.today, -utc(config.today).getUTCDay()), to = addDays(config.lastDay, 6 - utc(config.lastDay).getUTCDay());
  const cells = [];
  for (let d = from; d <= to; d = addDays(d, 1)) cells.push(dayButton(d, d === from || d.endsWith("-01")));
  return cells;
}
// A longer window shows one month at a time, with arrows.
function monthCells() {
  const shown = month || (date || firstBookable()).slice(0, 7);
  const [y, m] = shown.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1, 12)), length = new Date(Date.UTC(y, m, 0, 12)).getUTCDate();
  $("monthName").textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  $("prevMonth").disabled = shown <= config.today.slice(0, 7);
  $("nextMonth").disabled = shown >= config.lastDay.slice(0, 7);
  const turn = by => () => { month = iso(new Date(Date.UTC(y, m - 1 + by, 1, 12))).slice(0, 7); drawCalendar(); };
  $("prevMonth").onclick = turn(-1);
  $("nextMonth").onclick = turn(1);
  const cells = Array.from({ length: first.getUTCDay() }, () => el("span"));
  for (let n = 1; n <= length; n++) cells.push(dayButton(shown + "-" + String(n).padStart(2, "0"), false));
  return cells;
}
function drawCalendar() {
  if (!config) return;
  const ahead = Math.round((utc(config.lastDay) - utc(config.today)) / 864e5);
  const reach = ahead % 7 ? ahead + " days" : ahead === 7 ? "1 week" : ahead / 7 + " weeks";
  $("aheadNote").textContent = "You can book up to " + reach + " ahead.";
  $("prevMonth").hidden = $("nextMonth").hidden = ahead <= 35;
  $("days").replaceChildren(...(ahead <= 35 ? weekCells() : monthCells()));
}
// Today can only be tapped while it still has an open time.
async function checkToday() {
  if (!config) return;
  const asked = service;
  try {
    const { times } = await api(timesUrl(config.today));
    if (asked !== service) return;
    const full = !times.some(x => x.open);
    if (full !== todayFull) { todayFull = full; if (step === 2) drawCalendar(); }
  } catch { /* the time step reports loading problems */ }
}
function pickDate(button) {
  const d = button.dataset.date;
  if (d !== date) { date = d; time = null; drawn = ""; $("times").replaceChildren(); $("dayNote").textContent = "Loading times..."; }
  month = d.slice(0, 7);
  mark($("days"), button);
  paintSteps();
  $("msg").textContent = "";
  loadTimes();
  later(3);
}

// ---- Times ----
async function loadTimes() {
  if (!date || sending) return;
  const mine = ++request, d = date;
  let times;
  try { ({ times } = await api(timesUrl(d))); }
  catch { if (mine === request) $("dayNote").textContent = "Times could not be loaded. Please refresh."; return; }
  if (mine !== request) return;
  const open = times.filter(x => x.open).map(x => x.time);
  const picked = config && config.services.find(x => x.id === service);
  $("dayNote").textContent = !times.length ? "The shop is not taking bookings that day. Choose another date."
    : open.length ? nice(d) + (picked ? " · " + picked.name + " takes " + lasts(picked.minutes) : "") : nice(d) + " is fully booked. Choose another date.";
  // Rebuild the buttons only when something changed, so a refresh never interrupts a tap or moves the keyboard.
  const latest = d + JSON.stringify(times);
  $("times").classList.toggle("many", times.length > 12); // short services have more start times
  if (latest !== drawn) {
    drawn = latest;
    $("times").replaceChildren(...times.map(x => {
      const b = el("button", clock(x.time)); b.type = "button"; b.disabled = !x.open;
      b.setAttribute("aria-pressed", String(x.open && x.time === time));
      b.onclick = () => { time = x.time; mark($("times"), b); paintSteps(); $("msg").textContent = ""; later(4); };
      return b;
    }));
  }
  if (time && !open.includes(time)) {
    time = null;
    mark($("times"), null);
    const box = $("book").getBoundingClientRect(), looking = box.bottom > 0 && box.top < innerHeight;
    if (step === 4) go(3, GONE, !looking);
    else {
      if (step === 3) { clearTimeout(waiting); $("msg").textContent = GONE; }
      paintSteps();
    }
  }
}

$("stepbar").onclick = e => { const b = e.target.closest("button"); if (b && !b.disabled && Number(b.dataset.step) !== step) go(Number(b.dataset.step)); };
$("back").onclick = () => go(step - 1);
$("again").onclick = () => restart();
// "Book a cut" jumps to the steps without wiping a saved cancel link from the address bar.
document.querySelectorAll('a[href="#book"]').forEach(a => a.addEventListener("click", e => {
  e.preventDefault();
  if (step === 5) restart(); else showBooking();
}));

$("form").onsubmit = async e => {
  e.preventDefault();
  if (sending) return;
  const missing = !service ? 1 : !date ? 2 : !time ? 3 : 0;
  if (missing) return go(missing, ["Pick a service.", "Pick a date.", "Pick a time."][missing - 1]);
  const chosen = { service, date, time };
  sending = true; request++; // a refresh must not mistake this booking for someone else's
  $("submit").disabled = true; say("Saving...");
  try {
    const { cancelToken, saved } = await api("/api/bookings", { ...chosen, name: $("name").value, phone: $("phone").value });
    fillTicket("done", chosen);
    const booked = config.services.find(x => x.id === chosen.service);
    $("calLink").href = "/calendar.ics?" + new URLSearchParams({ service: booked.name, date: chosen.date, time: chosen.time });
    history.replaceState(null, "", "#cancel=" + cancelToken);
    showCancel();
    time = null; sending = false;
    go(5, "Booked: " + nice(chosen.date) + " at " + clock(chosen.time) + (saved ? ". You can change or cancel it under My account." : ". To cancel later, save the link now in your address bar."));
    loadTimes();
  } catch (x) {
    sending = false;
    const noReply = x instanceof TypeError || x instanceof SyntaxError;
    say(noReply || !x.message ? "Your booking may not have been saved. Please call the shop." : x.message);
    if (!noReply) loadTimes(); // if that time is gone, this goes back to the time step
  }
  $("submit").disabled = false;
};

// Venmo details for the booking behind this page's private link. Shown after booking and with the saved link.
let payFor = "", paid = false;
function drawBoth(token, info) {
  paid = info.pay.state === "sent" || info.pay.state === "got";
  [$("donePay"), $("cancelPay")].forEach(box => {
    drawPay(box, info, async tip => {
      const next = await api("/api/pay/sent", { token, tip });
      if (token === payFor) drawBoth(token, next);
    });
    box.hidden = !box.childElementCount;
  });
  paintSteps();
}
function clearPay(token) {
  payFor = token || ""; paid = false;
  [$("donePay"), $("cancelPay")].forEach(box => { box.replaceChildren(); box.hidden = true; });
}
async function loadPay(token) {
  try { const info = await api("/api/pay/info", { token }); if (token === payFor) drawBoth(token, info); }
  catch { /* paying ahead is optional: the booking page works without it */ }
}

function showCancel() {
  const token = (/^#cancel=([a-f0-9]{48})$/.exec(location.hash) || [])[1];
  $("cancelBox").hidden = !token; $("cancelBtn").hidden = false;
  clearPay(token);
  if (!token) return;
  loadPay(token);
  let armed = false; $("cancelBtn").textContent = "Cancel this booking";
  $("cancelText").textContent = "Need to cancel? Save this page's link to come back to it.";
  $("cancelBtn").onclick = async () => {
    if (!armed) {
      armed = true; $("cancelBtn").textContent = "Tap again to cancel";
      if (paid) $("cancelText").textContent = "Cancelling doesn't send your Venmo money back. Contact Mario about it.";
      return;
    }
    try {
      await api("/api/cancel", { token });
      $("cancelText").textContent = "Your booking is cancelled." + (paid ? " Contact Mario about your Venmo money." : ""); $("cancelBtn").hidden = true;
      clearPay();
      history.replaceState(null, "", "/");
      if (step === 5) restart(true);
      loadTimes();
    } catch (x) { $("cancelText").textContent = x.message; }
  };
}

// [2,3,4,5,6] reads as "Tuesday to Saturday"; other mixes are listed out.
function dayRange(openDays) {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const days = [...new Set(openDays)].sort((a, b) => a - b), list = days.map(i => names[i]);
  if (days.length === 7) return "Every day";
  if (days.length > 2 && days[days.length - 1] - days[0] === days.length - 1) return list[0] + " to " + list[list.length - 1];
  return list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list.join("");
}
function hourText(hour) {
  const all = Math.round(hour * 60), h = Math.floor(all / 60), m = all % 60;
  return ((h % 12) || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (h % 24 < 12 ? " AM" : " PM");
}
// The Social tabs: one page shows at a time. Arrow keys move between them.
const TABS = [$("tabTikTok"), $("tabInstagram")];
function showTab(tab) {
  TABS.forEach(t => {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !on;
  });
}
TABS.forEach((t, i) => {
  t.onclick = () => showTab(t);
  t.onkeydown = e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = TABS[(i + 1) % TABS.length];
    showTab(next); next.focus();
  };
});
// On wide screens the whole section fits side by side; on phones, start at the tabs.
$("socialLink").onclick = e => { e.preventDefault(); $(matchMedia("(min-width: 700px)").matches ? "social" : "videos").scrollIntoView({ block: "start" }); };

// Open days that share the same hours, in week order: [{ days: "Tuesday to Thursday", hours: "10 AM to 6 PM" }, ...]
function weekHours(c) {
  const groups = [];
  [...new Set(c.openDays)].sort((a, b) => a - b).forEach(day => {
    const [open, close] = (c.dayHours || {})[day] || [c.openHour, c.closeHour];
    const hours = hourText(open) + " to " + hourText(close), last = groups[groups.length - 1];
    if (last && last.hours === hours) last.list.push(day); else groups.push({ hours, list: [day] });
  });
  return groups.map(g => ({ hours: g.hours, days: dayRange(g.list) }));
}
function describeShop(c) {
  const week = weekHours(c);
  // One set of hours reads as "Open Tuesday to Saturday / 9 AM to 6 PM". More than one gets a line each.
  $("heroHours").replaceChildren(...(week.length === 1
    ? [el("span", "Open " + (week[0].days === "Every day" ? "every day" : week[0].days)), el("span", week[0].hours)]
    : week.map(g => el("span", g.days + ", " + g.hours))));
  $("visitHours").replaceChildren(...week.flatMap(g => [el("p", g.days, "vdays"), el("p", g.hours, "vtime")]));
  const shut = [0, 1, 2, 3, 4, 5, 6].filter(day => !c.openDays.includes(day)).sort((a, b) => (a || 7) - (b || 7));
  $("closedDays").textContent = shut.length ? "Closed " + dayRange(shut).replace(/^(Sunday) and (Monday)$/, "$1 and $2") : "";
  const lines = [];
  if (c.shop.address) lines.push(el("span", c.shop.address));
  $("contact").replaceChildren(...lines);
  $("contact").hidden = !lines.length;
  const { phone, email } = c.shop;
  if (phone) {
    const number = phone.replace(/[^\d+]/g, "");
    $("phoneText").textContent = phone;
    $("callLink").href = "tel:" + number;
    $("textLink").href = "sms:" + number;
  }
  if (email) { $("emailText").textContent = email; $("emailLink").href = "mailto:" + email; }
  $("reachPhone").hidden = !phone;
  $("reachEmail").hidden = !email;
  $("reach").hidden = !phone && !email;
}

(async () => {
  showCancel();
  api("/api/me").then(({ user }) => {
    if (!user) return;
    $("accountLink").textContent = "My account";
    if (!$("name").value) $("name").value = user.name;
    if (!$("phone").value) $("phone").value = user.phone;
  }).catch(() => {});
  try {
    config = await api("/api/config");
    if (config.venmo) $("visitPay").textContent = "Pay by card or cash at the shop, or ahead with Venmo if you like.";
    $("services").replaceChildren(...config.services.map(s => {
      const b = el("button", null, "svc"); b.type = "button"; b.setAttribute("aria-pressed", "false");
      const what = el("span", s.name, "what"); what.append(el("small", lasts(s.minutes), "len"));
      b.append(what, el("span", "$" + s.price, "cost"));
      b.onclick = () => { if (service !== s.id) newService(s.id); mark($("services"), b); paintSteps(); $("msg").textContent = ""; later(2); };
      return b;
    }));
    describeShop(config);
    checkToday();
    setInterval(() => { loadTimes(); if (step === 2) checkToday(); }, 30000);
  } catch { $("msg").textContent = "The booking system cannot be reached. Please refresh."; }
})();
