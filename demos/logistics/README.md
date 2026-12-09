# Logistics demo ("The Night Run")

Static site, no build. Serve over http (ES modules). Live path: /demos/logistics/

## Swap in the real client
- `config.js`: brand word, full name, hub, address, WhatsApp, hours, indicative rates.
- `index.html`: <title>, meta description, og tags, JSON-LD name, the hero eyebrow, the loader label ("ROUTEX"), nav logo mark.
- Truck livery text comes from `BRAND.name` (scene.js reads it via createScene opts).
- `data/cities.json`: hub + routes (km are approximate road distances, confirm with client).
- `data/fleet.json`: vehicles the client actually runs.

## Placeholders to confirm with the client
- Brand Mandeepa Logistics Hub, hub Mumbai, Maharashtra (exact address still needed). Road km in data/cities.json are approximate from Mumbai.
- WhatsApp/phone (currently the agency's own number so the demo form works).
- Promises: GPS on every truck, POD photo on WhatsApp the same morning, e-way bill check, transit insurance, single booking manager, booking desk hours.
- Rates in config.js are typical market figures, not the client's.
- Tracking is a demo (any LR number shows a sample journey). Connect to the client's TMS/GPS later.
- Photos are Unsplash stand-ins (credits in footer); replace with the client's own trucks and godown.
