const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const nice = d => new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
let data = null;
function show(signedIn) {
  $("login").hidden = signedIn; $("dash").hidden = !signedIn;
  if (!signedIn) { data = null; $("list").replaceChildren(); $("resetResult").textContent = ""; }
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
function render() {
  if (!data) return;
  const now = data.now.date + data.now.time, all = data.bookings;
  const live = all.filter(b => b.status === "booked" && b.date + b.time > now);
  $("sToday").textContent = all.filter(b => b.date === data.now.date && b.status !== "cancelled").length;
  $("sUp").textContent = live.length;
  $("sValue").textContent = "$" + live.reduce((a, b) => a + b.price, 0);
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
