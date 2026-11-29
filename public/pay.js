// "Pay ahead with Venmo", used after booking and on the account page. Paying ahead is always optional.
(() => {
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const money = n => "$" + (Number.isInteger(n) ? n : n.toFixed(2));
  // Fills "box" from the booking's payment details. "sent(tip)" tells the site the money was sent.
  window.drawPay = (box, info, sent) => {
    box.replaceChildren();
    const { pay, price, venmo, status } = info;
    if (pay.state === "sent") box.append(el("p", "You told us you sent " + money(pay.amount) + " on Venmo. Mario will check and confirm it.", "payNews"));
    if (pay.state === "got") {
      const short = Math.round((price - pay.amount) * 100) / 100;
      box.append(el("p", "Mario got your Venmo payment of " + money(pay.amount) + ". "
        + (status === "cancelled" ? "This booking is cancelled, so contact Mario about that money." : short > 0 ? "The other " + money(short) + " is due at the shop." : "Thank you!"), "payNews"));
    }
    if (!info.canPay) return;
    if (pay.state === "missing") box.append(el("p", "Mario didn't find your Venmo payment. Check Venmo first. If it didn't go through, send it again or pay at the shop.", "payNews"));
    box.append(el("h4", "Pay ahead with Venmo"), el("p", "This is optional. You can also pay at the shop with card or cash.", "fine"));

    const chips = el("div", null, "tips");
    chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Add a tip");
    const other = el("input"); other.type = "number"; other.min = "0"; other.max = "200"; other.step = "1"; other.inputMode = "decimal";
    other.placeholder = "Tip in dollars"; other.setAttribute("aria-label", "Tip in dollars"); other.hidden = true;
    const open = el("a", null, "btn3d"); open.target = "_blank"; open.rel = "noopener noreferrer";
    const socket = el("div", null, "socket"), how = el("p", null, "fine"), done = el("button", "I sent it"), problem = el("p", null, "payNews");
    done.type = "button"; problem.setAttribute("role", "alert"); problem.hidden = true;
    let tip = 0, armed = false;
    const note = "Mario Cuts " + pay.code;
    function paint() {
      const good = Number.isFinite(tip) && tip >= 0 && tip <= 200, total = Math.round((price + (good ? tip : 0)) * 100) / 100;
      problem.hidden = good; problem.textContent = good ? "" : "Enter a tip from $0 to $200.";
      armed = false; done.textContent = "I sent it"; done.disabled = !good;
      socket.hidden = !good; how.hidden = !good;
      open.textContent = "Open Venmo to pay " + money(total);
      open.href = "https://venmo.com/" + encodeURIComponent(venmo) + "?txn=pay&amount=" + total.toFixed(2) + "&note=" + encodeURIComponent(note);
      how.textContent = "Send " + money(total) + " to @" + venmo + " with the note “" + note + "”. Check that it's Mario before you send. "
        + "If Venmo doesn't fill this in, type it yourself. It works best on a phone with the Venmo app.";
    }
    [["No tip", 0], ["$5", 5], ["$10", 10], ["Other", null]].forEach(([label, amount], i) => {
      const b = el("button", label); b.type = "button"; b.setAttribute("aria-pressed", String(i === 0));
      b.onclick = () => {
        chips.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        other.hidden = amount !== null;
        tip = amount !== null ? amount : Number(other.value || 0);
        if (amount === null) other.focus();
        paint();
      };
      chips.append(b);
    });
    other.oninput = () => { tip = Number(other.value || 0); paint(); };
    // Two taps, so nobody says "sent" by accident.
    done.onclick = async () => {
      if (!armed) { armed = true; done.textContent = "Tap again if the money is sent"; return; }
      done.disabled = true;
      try { await sent(tip); }
      catch (x) { problem.textContent = x.message || "That didn't save. Please try again."; problem.hidden = false; done.disabled = false; armed = false; done.textContent = "I sent it"; }
    };
    socket.append(open);
    paint();
    const after = el("div", null, "afterPay"); after.append(el("p", "After you send it, tap this so Mario knows to look:", "fine"), done);
    box.append(el("p", "Add a tip", "tipLabel"), chips, other, socket, how, after, problem);
  };
})();
