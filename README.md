# Mario Cuts

Booking website for one barber. Owner page: `/owner`. No packages to install. Needs Node 22+.

## Run on your computer
macOS / Linux:  `OWNER_PASSWORD='choose-a-long-password' npm start`
Windows PowerShell:  `$env:OWNER_PASSWORD='choose-a-long-password'; npm start`
Then open http://localhost:3000

## Settings
Services, prices, lengths, hours, phone, email and address: `config.js`. Booking limits are there too (`maxActivePerPhone`, `maxActivePerIp`).
`minutes` on each service is how long it holds the chair. Start times run back to back from opening time and from the end of each booking, so appointments never overlap or run past closing.
`openHour` and `closeHour` are the usual hours; `dayHours` gives particular days different ones. Days not in `openDays` are closed.
`daysAhead` in the same file is how far ahead customers can book or reschedule (14 = two weeks). Appointments already booked further out stay on the list.

## Payments
- At the shop: card (Mario's own card reader) or cash. The website is not involved.
- Paying ahead with Venmo is optional. Turn it on by putting Mario's Venmo username (no @) in `venmo` in `config.js`. While it is empty, the choice is hidden.
- The website cannot see Venmo. "I sent it" is only the customer's word. **Check the Venmo app, then tap Got it** on the owner page. Each payment note carries a short code (like `Mario Cuts AB12CD`) that matches the booking.
- The website never sends refunds. Mario does that in Venmo.
- Venmo's rules say payments for services need a business profile (or the sender marking the payment as a purchase). A business profile is the safe choice; Venmo takes a fee from each payment.

## Owner page
- Revenue (today, this week from Sunday, this month, all time) counts appointments marked **Done**.
- **Clear all appointments** removes every appointment, upcoming ones included, after you type CLEAR. Customers are not told, and it cannot be undone. For finished cuts only the date, price and tip are kept, so revenue stays right, unless you tick "Also set revenue back to $0". Bookings with Venmo money still to sort out are not removed.

| Variable | Value when hosted |
|---|---|
| OWNER_PASSWORD | Long, unique password (12+ characters). Never put it in the code. |
| SHOP_TZ | Shop time zone, default America/Chicago |
| NODE_ENV | production (sign-in cookie then requires HTTPS) |
| DATA_DIR | Folder on a persistent disk, e.g. /var/data |
| TRUST_PROXY | 1 behind the host's proxy |

## Put it online (Render example)
1. Create a private GitHub repository and upload these files (not `data/`).
2. In Render, create a Web Service from that repository. Build command: `npm install`. Start command: `npm start`.
3. Choose a paid instance. Add a persistent disk mounted at `/var/data`.
4. Add the variables above, then deploy.
5. Test a booking, sign in at `/owner`, cancel it, restart the service and confirm records remain.
6. Optional: buy a domain, add it as a custom domain in Render and set the DNS records Render shows.

## Customer accounts
Customers sign up at `/account` to see, reschedule and cancel bookings. Guest booking still works; guest bookings are not added to accounts.
Emails are not verified and there is no email password reset. Mario can create a temporary password on `/owner`.

## Know the limits
- Run one instance only. Bookings are stored in one file.
- Back up `bookings.json` and `users.json`. They hold customer details, so keep it private. Delete old records you do not need.
- No text or email reminders. Phone numbers are not verified.
- Request limits are basic; someone determined could still send fake bookings.
- Restarting the server signs the owner out.
