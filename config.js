// Edit Mario's details here, then restart the server. Prices and hours are SAMPLES.
module.exports = {
  // venmo: Mario's Venmo username, like "Mario-Smith" (no @). While it is "", paying ahead is hidden.
  shop: { name: "Mario Cuts", phone: "", address: "", venmo: "" },
  services: [
    { id: "haircut", name: "Haircut", price: 40 },
    { id: "fade", name: "Senior", price: 30 },
    { id: "beard", name: "Beard trim", price: 18 },
    { id: "combo", name: "Haircut + beard", price: 45 },
    { id: "kids", name: "Kids cut", price: 30 }
  ],
  openDays: [2, 3, 4, 5, 6],   // 0 = Sunday
  openHour: 9, closeHour: 18,  // 24-hour clock
  slotMinutes: 45,
  daysAhead: 14,               // how far ahead people can book: 14 = two weeks
  maxActivePerPhone: 2
};
