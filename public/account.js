const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM"); };
const nice = d => new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const say = t => { $("msg").textContent = t; $("msg").scrollIntoView({ block: "nearest" }); };
let settings = null, venmoName = "";

function show(user) {
  $("signedOut").hidden = !!user; $("signedIn").hidden = !user;
  if (!user) { $("upcoming").replaceChildren(); $("history").replaceChildren(); $("who").textContent = ""; return; }
  $("hello").textContent = "Hi, " + user.name;
  $("who").textContent = user.email + " · " + user.phone;
}
async function api(url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await r.json();
  if (r.status === 401 && url !== "/api/login") show(null);
  if (!r.ok) throw new Error(data.error);
  return data;
}
// Run a request, show any error, and block double clicks.
async function act(button, fn) {
  button.disabled = true;
  try { await fn(); } catch (x) { say(x.message || "Something went wrong. Refresh to check whether your change was saved."); }
  button.disabled = false;
}
async function load() {
  const { user } = await api("/api/me");
  show(user);
  if (!user) return;
  const { bookings, venmo } = await api("/api/my/bookings");
  venmoName = venmo;
  bookings.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  fill($("upcoming"), bookings.filter(b => b.upcoming));
  fill($("history"), bookings.filter(b => !b.upcoming).reverse());
}
function fill(box, rows) {
  box.replaceChildren();
  if (!rows.length) box.append(el("p", "Nothing here yet.", "mute"));
  rows.forEach(b => {
    const card = el("div", null, "box");
    card.append(el("strong", b.service + " · $" + b.price), el("div", nice(b.date) + " at " + clock(b.time) + " · " + b.minutes + " min"));
    if (!b.upcoming) card.append(el("div", b.status === "booked" ? "Past appointment" : "Status: " + b.status, "mute"));
    else {
      const actions = el("p", null, "row"), panel = el("div");
      const move = el("button", "Reschedule"), cancel = el("button", "Cancel booking");
      move.onclick = () => act(move, () => reschedule(panel, b));
      let armed = false;
      cancel.onclick = () => {
        if (!armed) {
          armed = true; cancel.textContent = "Tap again to cancel";
          if (cancel.dataset.paid) say("Cancelling doesn't send your Venmo money back. Contact Mario about it.");
          return;
        }
        act(cancel, async () => { await api("/api/my/cancel", { id: b.id }); say("Booking cancelled." + (cancel.dataset.paid ? " Contact Mario about your Venmo money." : "")); await load(); });
      };
      const cal = el("a", "Add to calendar", "navlink");
      cal.href = "/calendar.ics?" + new URLSearchParams({ service: b.service, date: b.date, time: b.time, minutes: b.minutes });
      actions.append(move, cancel, cal); card.append(actions, panel);
      if (b.pay.state !== "none" || b.canPay) card.append(payPart(b));
      if (b.pay.state === "sent" || b.pay.state === "got") cancel.dataset.paid = "yes";
    }
    box.append(card);
  });
}
// Venmo for one booking. Until money is sent, the choices stay folded behind one button.
function payPart(b) {
  const box = el("div", null, "payBox"), info = { venmo: venmoName, price: b.price, status: b.status, canPay: b.canPay, pay: b.pay };
  const draw = () => drawPay(box, info, async tip => { await api("/api/pay/sent", { id: b.id, tip }); say("Thanks. Mario will check his Venmo."); await load(); });
  if (b.pay.state !== "none") draw();
  else {
    const start = el("button", "Pay ahead with Venmo");
    start.onclick = draw;
    box.append(start);
  }
  return box;
}
async function reschedule(panel, booking) {
  settings = await api("/api/config");
  const date = el("input"), times = el("select"), saveBtn = el("button", "Save new time", "primary");
  date.type = "date"; date.min = settings.today; date.max = settings.lastDay; date.value = booking.date;
  date.setAttribute("aria-label", "New date"); times.setAttribute("aria-label", "New time");
  let request = 0;
  const refresh = async () => {
    const mine = ++request;
    saveBtn.disabled = true;
    try {
      const r = await api("/api/times?date=" + encodeURIComponent(date.value) + "&move=" + encodeURIComponent(booking.id));
      if (mine !== request) return;
      const open = r.times.filter(x => x.open);
      times.replaceChildren(...open.map(x => { const o = el("option", clock(x.time)); o.value = x.time; return o; }));
      if (!open.length) times.append(el("option", "No open times that day"));
      saveBtn.disabled = !open.length;
    } catch (x) { say("Times could not be loaded."); }
  };
  date.onchange = refresh;
  saveBtn.onclick = () => act(saveBtn, async () => {
    try { await api("/api/my/reschedule", { id: booking.id, date: date.value, time: times.value }); }
    catch (x) { await refresh(); throw x; }
    say("Booking moved to " + nice(date.value) + " at " + clock(times.value) + "."); await load();
  });
  panel.replaceChildren(date, times, saveBtn);
  await refresh();
}
function onSubmit(form, fn) {
  $(form).onsubmit = e => { e.preventDefault(); act($(form).querySelector("button"), fn); };
}
onSubmit("loginForm", async () => {
  await api("/api/login", { email: $("liEmail").value, password: $("liPassword").value });
  $("loginForm").reset(); say("You're signed in."); await load();
});
onSubmit("signupForm", async () => {
  await api("/api/signup", { name: $("suName").value, email: $("suEmail").value, phone: $("suPhone").value, password: $("suPassword").value });
  $("signupForm").reset(); say("Your account is ready."); await load();
});
onSubmit("passwordForm", async () => {
  await api("/api/my/password", { password: $("oldPassword").value, newPassword: $("newPassword").value });
  $("passwordForm").reset(); say("Password changed.");
});
let sure = false;
onSubmit("deleteForm", async () => {
  if (!sure) { sure = true; $("deleteBtn").textContent = "Tap again to permanently delete"; return; }
  await api("/api/my/delete", { password: $("deletePassword").value });
  sure = false; $("deleteBtn").textContent = "Delete my account"; $("deleteForm").reset(); show(null); say("Your account was deleted.");
});
$("logout").onclick = () => act($("logout"), async () => { await api("/api/logout", {}); show(null); say("You're signed out."); });
load().catch(() => say("The account page could not load. Please refresh."));
