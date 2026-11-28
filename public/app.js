const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const nice = d => new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
let service = null, time = null, request = 0;

async function api(url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
async function loadTimes() {
  const mine = ++request, d = $("date").value;
  try {
    const { times } = await api("/api/times?date=" + encodeURIComponent(d));
    if (mine !== request) return;
    $("times").replaceChildren();
    $("dayNote").textContent = times.length ? nice(d) : "The shop is not taking bookings that day. Choose another date.";
    if (!times.some(x => x.time === time && x.open)) time = null;
    times.forEach(x => {
      const b = el("button", clock(x.time)); b.type = "button"; b.disabled = !x.open; b.setAttribute("aria-pressed", x.time === time);
      b.onclick = () => { time = x.time; [...$("times").children].forEach(c => c.setAttribute("aria-pressed", c === b)); };
      $("times").append(b);
    });
  } catch { $("dayNote").textContent = "Times could not be loaded. Please refresh."; }
}
$("date").onchange = () => { time = null; loadTimes(); };
$("form").onsubmit = async e => {
  e.preventDefault();
  if (!service || !time) { $("msg").textContent = !service ? "Pick a service." : "Pick a time."; return; }
  $("submit").disabled = true; $("msg").textContent = "Saving...";
  const d = $("date").value, t = time;
  try {
    const { cancelToken, saved } = await api("/api/bookings", { service, date: d, time: t, name: $("name").value, phone: $("phone").value });
    history.replaceState(null, "", "#cancel=" + cancelToken);
    showCancel();
    $("msg").textContent = "Booked: " + nice(d) + " at " + clock(t) + (saved ? ". You can change or cancel it under My account." : ". To cancel later, save the link now in your address bar.");
    time = null;
  } catch (x) { $("msg").textContent = x.message || "Your booking may not have been saved. Please call the shop."; }
  $("submit").disabled = false; loadTimes();
};
function showCancel() {
  const token = (/^#cancel=([a-f0-9]{48})$/.exec(location.hash) || [])[1];
  $("cancelBox").hidden = !token; $("cancelBtn").hidden = false;
  if (!token) return;
  let armed = false; $("cancelBtn").textContent = "Cancel this booking";
  $("cancelBtn").onclick = async () => {
    if (!armed) { armed = true; $("cancelBtn").textContent = "Tap again to cancel"; return; }
    try { await api("/api/cancel", { token }); $("cancelText").textContent = "Your booking is cancelled."; $("cancelBtn").hidden = true; history.replaceState(null, "", "/"); loadTimes(); }
    catch (x) { $("cancelText").textContent = x.message; }
  };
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
    const c = await api("/api/config");
    c.services.forEach(s => {
      const b = el("button", null, "svc"); b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.append(el("span", s.name), el("small", "$" + s.price));
      b.onclick = () => { service = s.id; [...$("services").children].forEach(x => x.setAttribute("aria-pressed", x === b)); };
      $("services").append(b);
    });
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    $("hours").textContent = "Open " + c.openDays.map(i => days[i]).join(", ") + ", " + clock(c.openHour + ":00") + " to " + clock(c.closeHour + ":00");
    $("contact").textContent = [c.shop.address, c.shop.phone].filter(Boolean).join(" · ");
    $("date").min = c.today; $("date").max = c.lastDay; $("date").value = c.today;
    loadTimes();
    setInterval(loadTimes, 30000);
  } catch { $("msg").textContent = "The booking system cannot be reached. Please refresh."; }
})();
