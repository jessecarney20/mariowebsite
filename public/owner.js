const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const nice = d => new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const money = n => "$" + n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const total = list => list.reduce((sum, b) => sum + b.price, 0);
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const isUpcoming = b => b.status === "booked" && b.date + b.time > data.now.date + data.now.time;
let data = null;
function show(signedIn) {
  $("login").hidden = signedIn; $("dash").hidden = !signedIn;
  if (!signedIn) { data = null; $("list").replaceChildren(); $("resetResult").textContent = ""; closeClear(); $("clearResult").textContent = ""; }
}
async function api(url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json();
  if (r.status === 401) show(false);
  if (!r.ok) throw new Error(j.error);
  return j;
}
async function load() {
  try { data = await api("/api/owner/bookings"); show(true); render(); }
  catch (x) { if (data) $("msg").textContent = "Could not refresh. This list may be out of date."; else show(false); }
}
// Money counts finished cuts: ones marked Done, plus those remembered after the list was cleared.
function showRevenue() {
  const today = data.now.date, sunday = addDays(today, -new Date(today + "T12:00:00Z").getUTCDay());
  const paid = data.bookings.filter(b => b.status === "done").concat(data.earned);
  $("rToday").textContent = money(total(paid.filter(b => b.date === today)));
  $("rWeek").textContent = money(total(paid.filter(b => b.date >= sunday && b.date <= addDays(sunday, 6))));
  $("rMonth").textContent = money(total(paid.filter(b => b.date.slice(0, 7) === today.slice(0, 7))));
  $("rAll").textContent = money(total(paid));
  const waiting = data.bookings.filter(b => b.status === "booked" && !isUpcoming(b));
  $("unmarked").hidden = !waiting.length;
  const one = waiting.length === 1;
  $("unmarkedText").textContent = !waiting.length ? "" : count(waiting.length, "past appointment") + " (" + money(total(waiting)) + ") " + (one ? "isn't" : "aren't")
    + " marked yet. " + (one ? "If it happened, tap Done so it counts." : "Tap Done on the ones that happened so they count.");
}
function render() {
  if (!data) return;
  const all = data.bookings, live = all.filter(isUpcoming);
  showRevenue();
  $("sToday").textContent = all.filter(b => b.date === data.now.date && b.status !== "cancelled").length;
  $("sUp").textContent = live.length;
  $("sValue").textContent = money(total(live));
  $("clearStart").disabled = !all.length && !data.earned.length;
  if (!$("clearForm").hidden) describeClear();
  const f = $("filter").value;
  const rows = all.filter(b => f === "upcoming" ? live.includes(b) : f === "today" ? b.date === data.now.date && b.status !== "cancelled" : f === "open" ? b.status === "booked" && !live.includes(b) : b.status !== "booked")
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $("list").replaceChildren();
  if (!rows.length) $("list").append(el("p", "No bookings here.", "mute"));
  let day = "";
  rows.forEach(b => {
    if (b.date !== day) { day = b.date; $("list").append(el("h3", nice(day))); }
    const card = el("div", null, "box row"), info = el("div");
    const call = el("a", b.phone); call.href = "tel:" + b.phone.replace(/\D/g, ""); call.style.color = "inherit";
    info.append(el("strong", clock(b.time) + " · " + b.name), el("div", b.service + " · $" + b.price), call, el("div", "Status: " + b.status, "mute"));
    card.append(info);
    if (b.status === "booked") {
      const acts = el("div", null, "row");
      [["Done", "done"], ["Cancel", "cancelled"]].forEach(([label, status]) => {
        const btn = el("button", label);
        let armed = false;
        btn.onclick = async () => {
          if (!armed) { armed = true; btn.textContent = "Confirm " + label.toLowerCase(); return; }
          try { await api("/api/owner/status", { id: b.id, status }); $("msg").textContent = "Booking updated."; } catch (x) { $("msg").textContent = x.message; }
          load();
        };
        acts.append(btn);
      });
      card.append(acts);
    }
    $("list").append(card);
  });
}
$("filter").onchange = render;
$("showUnmarked").onclick = () => { $("filter").value = "open"; render(); $("filter").scrollIntoView({ block: "start" }); };

// ---- Clear all appointments: it asks first, and the word CLEAR has to be typed ----
const typedClear = () => $("clearWord").value.trim().toUpperCase() === "CLEAR";
function describeClear() {
  const n = data.bookings.length, up = data.bookings.filter(isUpcoming).length;
  $("clearWhat").textContent = !n ? "There are no appointments in the list. You can still set revenue back to $0."
    : "This removes " + (n === 1 ? "1 appointment" : "all " + n + " appointments") + (up ? ", including " + up + " upcoming" : "") + ". "
    + (up ? "Customers aren't told, and their names and numbers are removed too, so call anyone who's still coming first. " : "")
    + "This can't be undone.";
}
function closeClear() {
  $("clearForm").reset(); $("clearForm").hidden = true; $("clearStart").hidden = false; $("clearGo").disabled = true;
}
$("clearStart").onclick = () => {
  $("clearResult").textContent = ""; describeClear();
  $("clearForm").hidden = false; $("clearStart").hidden = true;
  $("clearWhat").focus({ preventScroll: true }); $("clearForm").scrollIntoView({ block: "nearest" });
};
$("clearKeep").onclick = () => { closeClear(); $("clearStart").focus(); };
$("clearWord").oninput = () => { $("clearGo").disabled = !typedClear(); };
$("clearForm").onsubmit = async e => {
  e.preventDefault();
  if (!typedClear()) return;
  const reset = $("clearMoney").checked;
  $("clearGo").disabled = true;
  try {
    const { removed } = await api("/api/owner/clear", { confirm: "CLEAR", resetRevenue: reset });
    closeClear();
    $("clearResult").textContent = "Removed " + count(removed, "appointment") + ". " + (reset ? "Revenue is back to $0." : "Your revenue totals are kept.");
    load();
  } catch (x) {
    if (!data) { $("msg").textContent = "Please sign in again. Nothing was cleared."; return; } // the sign-in had run out
    $("clearGo").disabled = !typedClear();
    const noReply = x instanceof TypeError || x instanceof SyntaxError;
    $("clearResult").textContent = noReply ? "No reply from the site. Refresh to check whether the list was cleared." : x.message;
  }
};

$("resetForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const r = await api("/api/owner/reset-customer", { email: $("resetEmail").value });
    $("resetResult").textContent = "Temporary password for " + r.name + " (phone on account: " + r.phone + "): " + r.temporary + ". Ask them to change it after signing in.";
    $("resetEmail").value = "";
  } catch (x) { $("resetResult").textContent = x.message; }
};
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  try { await api("/api/owner/login", { password: $("pw").value }); $("pw").value = ""; $("msg").textContent = ""; load(); }
  catch (x) { $("msg").textContent = x.message; }
};
$("logout").onclick = async () => { try { await api("/api/owner/logout", {}); show(false); } catch (x) { $("msg").textContent = x.message; } };
load();
// Refresh every 30 s, but not while a confirm button is waiting for its second tap.
setInterval(() => { if (data && !$("list").textContent.includes("Confirm ")) load(); }, 30000);
