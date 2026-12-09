// Everything client-specific lives here. Swap these when the real client details arrive.
export const BRAND = {
  name: 'MANDEEPA',             // brand word (truck livery, logo, footer)
  full: 'Mandeepa Logistics Hub', // display name
  tagline: 'LOGISTICS HUB',
  hubCity: 'Prayagraj',
  hubArea: 'Naini Industrial Area',
  address: 'Naini Industrial Area, Prayagraj, Uttar Pradesh', // PLACEHOLDER
  whatsapp: '919935270943',     // PLACEHOLDER: replace with the client's WhatsApp number
  phoneDisplay: '+91 99352 70943',
  hours: 'Booking desk 8 am to 10 pm, every day', // PLACEHOLDER
};

// Indicative full-truck rates in rupees per km (one way), by vehicle id from data/fleet.json.
// Typical Indian market ranges in late 2026; the client must confirm their own.
export const RATE_PER_KM = {
  pickup: 22,
  lcv14: 34,
  mcv19: 44,
  mcv22: 52,
  sxl32: 62,
  mxl32: 76,
  trailer40: 104,
};
// Part load (PTL): rupees per kg by distance band, minimum charge.
export const PTL = { bands: [[300, 5.5], [800, 8], [1500, 11], [99999, 14]], minimum: 1500 };
