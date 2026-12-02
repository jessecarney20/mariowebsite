// Edit Mario's details here, then restart the server. Prices and hours are SAMPLES.
module.exports = {
  // venmo: Mario's Venmo username, like "Mario-Smith" (no @). While it is "", paying ahead is hidden.
  shop: { name: "Mario Cuts", phone: "(615) 243-4282", email: "mario499439@gmail.com", address: "1201 Cagle Rd", venmo: "Mario-Rodriguez-885" },
  services: [
    // minutes is how long the appointment holds Mario's chair.
    { id: "haircut", name: "Haircut", price: 30, minutes: 45 },
    { id: "fade", name: "Senior", price: 30, minutes: 30 },
    { id: "beard", name: "Beard trim", price: 20, minutes: 25 },
    { id: "combo", name: "Haircut + beard", price: 45, minutes: 60 },
    { id: "kids", name: "Kids cut", price: 25, minutes: 30 }
  ],
  openDays: [2, 3, 4, 5, 6],   // 0 = Sunday
  openHour: 9, closeHour: 18,  // usual hours, 24-hour clock (Friday and Saturday)
  // Days with different hours: day number: [open, close]. Tuesday to Thursday open at 10.
  dayHours: { 2: [10, 18], 3: [10, 18], 4: [10, 18] },
  daysAhead: 14,               // how far ahead people can book: 14 = two weeks
  // Time off: customers can't book inside these. Example: { date: "2026-12-02", from: "10:00", to: "15:00" }. Remove old ones any time.
  blocks: [{ date: "2026-12-02", from: "10:00", to: "15:00" }],
  maxActivePerPhone: 2,
  maxActivePerIp: 5
};
