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
  if (!signedIn) { closeAdd(); data = null; $("list").replaceChildren(); $("resetResult").textContent = ""; closeClear(); $("clearResult").textContent = ""; }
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
  const tips = list => list.reduce((sum, b) => sum + (b.tip || 0), 0), allTips = tips(paid);
  $("tipLine").hidden = !allTips;
  $("tipLine").textContent = "Venmo tips on done cuts (not in the totals above): " + money(tips(paid.filter(b => b.date.slice(0, 7) === today.slice(0, 7)))) + " this month, " + money(allTips) + " all time.";
  const open = data.bookings.filter(b => b.openMoney && (b.status === "cancelled" || !b.pay.got));
  $("toCheck").hidden = !open.length;
  $("toCheckText").textContent = count(open.length, "Venmo payment") + " to sort out.";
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
  const rows = all.filter(b => f === "money" ? b.openMoney && (b.status === "cancelled" || !b.pay.got) : f === "upcoming" ? live.includes(b) : f === "today" ? b.date === data.now.date && b.status !== "cancelled" : f === "open" ? b.status === "booked" && !live.includes(b) : b.status !== "booked")
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $("list").replaceChildren();
  if (!rows.length) $("list").append(el("p", "No bookings here.", "mute"));
  let day = "";
  rows.forEach(b => {
    if (b.date !== day) { day = b.date; $("list").append(el("h3", nice(day))); }
    const card = el("div", null, "box row"), info = el("div");
    const call = el("a", b.phone); call.href = "tel:" + b.phone.replace(/\D/g, ""); call.style.color = "inherit";
    info.append(el("strong", clock(b.time) + " · " + b.name), el("div", b.service + " · $" + b.price + (b.minutes ? " · " + b.minutes + " min" : "")), b.phone ? call : el("div", "No phone number", "mute"), el("div", "Status: " + b.status, "mute"));
    card.append(info);
    const venmo = venmoRow(b);
    if (venmo) card.append(venmo);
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
      if (isUpcoming(b) && b.phone) { const line = el("div", null, "remindRow"); line.append(reminderLink(b)); card.append(line); }
      card.append(acts);
    }
    $("list").append(card);
  });
}
// Opens Mario's own Messages app with the reminder written out. Nothing is sent until he taps send.
function reminderLink(b) {
  const digits = b.phone.replace(/\D/g, ""), shop = data.shop;
  const number = digits.length === 10 ? "+1" + digits : "+" + digits;
  const text = "Hi " + b.name.split(/\s+/)[0] + ", this is " + shop.name + ". Reminder: your appointment (" + b.service + ") is "
    + nice(b.date) + " at " + clock(b.time) + (shop.address ? " at " + shop.address : "") + ". Text me if you need to change it.";
  const a = el("a", "Text reminder", "navlink");
  a.href = "sms:" + number + "?&body=" + encodeURIComponent(text);
  return a;
}

// ---- Venmo. The site can't see the account, so only a look in the Venmo app confirms money. ----
async function payment(id, action, amount) {
  try { await api("/api/owner/payment", { id, action, amount }); $("msg").textContent = "Payment updated."; } catch (x) { $("msg").textContent = x.message; }
  await load();
}
// Used for buttons that change money records: the first tap only asks.
function twice(label, again, fn) {
  const btn = el("button", label); btn.type = "button";
  let armed = false;
  btn.onclick = () => { if (!armed) { armed = true; btn.textContent = again; return; } btn.disabled = true; fn(); };
  return btn;
}
function amountForm(b, start) {
  const form = el("form", null, "gotForm"), input = el("input"), save = el("button", "Got it"), label = el("label", "Amount that arrived ($)");
  input.type = "number"; input.step = "0.01"; input.min = "0.01"; input.max = "1000"; input.inputMode = "decimal"; input.value = start; input.required = true;
  input.oninput = () => { input.dataset.dirty = "yes"; };
  label.append(input);
  form.append(label, save);
  form.onsubmit = e => { e.preventDefault(); save.disabled = true; input.blur(); delete input.dataset.dirty; payment(b.id, "got", Number(input.value)); };
  return form;
}
function venmoRow(b) {
  const p = b.pay || {}, box = el("div", null, "venmo");
  if (p.got) {
    const got = p.got.cents / 100, short = Math.round((b.price - got) * 100) / 100;
    box.append(el("strong", "Venmo received: " + money(got) + (b.tip ? " (" + money(b.tip) + " tip)" : "")));
    if (b.status === "cancelled") {
      box.append(el("div", p.settled ? "Cancelled. You marked this sorted out." : "Cancelled after paying. Decide about a refund (send it from Venmo), then tap Sorted out.", p.settled ? "mute" : "owe"));
      if (!p.settled) box.append(twice("Sorted out", "Tap again: sorted out", () => payment(b.id, "settle")));
    } else if (short > 0) box.append(el("div", "Collect the other " + money(short) + " at the shop.", "owe"));
    else if (b.status === "booked") box.append(el("div", "Cut is paid. Don't charge for it again.", "mute"));
    box.append(twice("Undo", "Tap again to undo", () => payment(b.id, "undo")));
  } else if (p.sent) {
    box.append(el("div", "Says they sent " + money(p.sent.cents / 100) + " on Venmo, note “Mario Cuts " + b.code + "”. Check your Venmo app before you tap Got it.", "owe"),
      amountForm(b, p.sent.cents / 100), twice("Not there", "Tap again: not there", () => payment(b.id, "missing")));
  } else if (data.venmo && b.status === "booked") {
    const start = el("button", "Paid by Venmo?"); start.type = "button";
    start.onclick = () => { box.classList.add("editing"); box.replaceChildren(el("div", "Check your Venmo app, then enter what arrived (note “Mario Cuts " + b.code + "”).", "mute"), amountForm(b, b.price)); };
    box.append(start);
  } else return null;
  return box;
}
// ---- Add an appointment by hand (walk-ins, texts, calls) ----
let addAsk = 0;
// Free times for the chosen cut and day, plus "Another time" for anything else he wants.
async function addTimes() {
  const mine = ++addAsk, date = $("addDate").value, before = $("addTime").value;
  $("addGo").disabled = true;
  let free = [];
  try { if (date) free = (await api("/api/times?date=" + encodeURIComponent(date) + "&service=" + encodeURIComponent($("addService").value))).times.filter(x => x.open); }
  catch { $("addResult").textContent = "Open times could not be loaded. You can still pick another time."; }
  if (mine !== addAsk) return;
  const option = (value, text) => { const o = el("option", text); o.value = value; return o; };
  $("addTime").replaceChildren(...free.map(x => option(x.time, clock(x.time))), option("other", "Another time"));
  if (free.some(x => x.time === before)) $("addTime").value = before;
  showOther();
  $("addGo").disabled = false;
}
function showOther() {
  const other = $("addTime").value === "other";
  $("addOtherBox").hidden = !other; $("addOther").required = other;
}
function closeAdd() {
  addAsk++; $("addForm").reset(); $("addForm").hidden = true; $("addStart").hidden = false; $("addResult").textContent = "";
}
$("addStart").onclick = () => {
  if (!data) return;
  $("addService").replaceChildren(...data.services.map(s => { const o = el("option", s.name + " · $" + s.price + " · " + s.minutes + " min"); o.value = s.id; return o; }));
  $("addDate").min = data.now.date; $("addDate").max = data.lastDay; $("addDate").value = data.now.date;
  $("addForm").hidden = false; $("addStart").hidden = true;
  addTimes();
};
$("addClose").onclick = () => { closeAdd(); $("addStart").focus(); };
$("addService").onchange = $("addDate").onchange = () => { $("addResult").textContent = ""; addTimes(); };
$("addTime").onchange = showOther;
$("addForm").onsubmit = async e => {
  e.preventDefault();
  const time = $("addTime").value === "other" ? $("addOther").value : $("addTime").value;
  const entry = { service: $("addService").value, date: $("addDate").value, time, name: $("addName").value, phone: $("addPhone").value };
  $("addGo").disabled = true; $("addResult").textContent = "Saving...";
  try {
    await api("/api/owner/add", entry);
    // The form stays open on the same day, ready for the next person.
    $("addResult").textContent = "Added " + entry.name.trim() + ", " + nice(entry.date) + " at " + clock(entry.time) + ".";
    $("addName").value = ""; $("addPhone").value = ""; $("addOther").value = "";
    $("filter").value = "upcoming";
    await load();
  } catch (x) {
    const noReply = x instanceof TypeError || x instanceof SyntaxError;
    $("addResult").textContent = noReply ? "No reply from the site. Check the list before you try again." : x.message;
  }
  if (data) await addTimes();
};

$("showMoney").onclick = () => { $("filter").value = "money"; render(); $("filter").scrollIntoView({ block: "start" }); };
$("filter").onchange = render;
$("showUnmarked").onclick = () => { $("filter").value = "open"; render(); $("filter").scrollIntoView({ block: "start" }); };

// ---- Clear all appointments: it asks first, and the word CLEAR has to be typed ----
const typedClear = () => $("clearWord").value.trim().toUpperCase() === "CLEAR";
function describeClear() {
  const n = data.bookings.length;
  const stay = data.bookings.filter(b => b.openMoney), gone = n - stay.length;
  const goingUp = data.bookings.filter(b => isUpcoming(b) && !b.openMoney).length;
  $("clearWhat").textContent = !n ? "There are no appointments in the list. You can still set revenue back to $0."
    : (!gone ? "No appointments will be removed. " : "This removes " + (stay.length ? count(gone, "appointment") : gone === 1 ? "1 appointment" : "all " + gone + " appointments") + (goingUp ? ", including " + goingUp + " upcoming" : "") + ". ")
    + (goingUp ? "Customers aren't told, and their names and numbers are removed too, so call anyone who's still coming first. " : "")
    + (stay.length ? count(stay.length, "booking") + " with Venmo money still to sort out will stay. " : "")
    + (gone ? "This can't be undone." : "");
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
    const { removed, kept } = await api("/api/owner/clear", { confirm: "CLEAR", resetRevenue: reset });
    closeClear();
    $("clearResult").textContent = "Removed " + count(removed, "appointment") + ". " + (!reset ? "Your revenue totals are kept." : kept ? "Earlier revenue is cleared." : "Revenue is back to $0.")
      + (kept ? " Kept " + count(kept, "booking") + " with Venmo money to sort out." : "");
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
const busy = () => $("list").textContent.includes("Confirm ") || $("list").textContent.includes("Tap again") || !!$("list").querySelector(".editing, input[data-dirty]") || $("list").contains(document.activeElement) && document.activeElement.tagName === "INPUT";
setInterval(() => { if (data && !busy()) load(); }, 30000);
