# Shree Laxmi Security & Facility Services · demo website

Static site, no build. Open `index.html` through any web server. Live path: `demos/shree-laxmi-security/`.

- `config.js`: name, WhatsApp, phone, email, address. Every WhatsApp / call / email / map button reads from here.
- `scene.js`: three.js "One night on duty" story at a housing society (car checked in at the gate, boom barrier, patrol round past 6 QR checkpoints, windows going dark, torch round, sunrise handover to the day guard). Procedural, no model files.
- `app.js`: scroll story + live HUD (shift clock, checkpoints, windows lit), duty kit, guard planner (sends the plan on WhatsApp), areas radar, mobile call/WhatsApp dock.
- Test hooks: `?snap` (no easing/intro) and `?p=0.5` (jump the story).

Facts given by the client (via user, 11 Dec 2026): name "Shree Laxmi Security & Faculty" (read as Facility, matches the email), WhatsApp 9004997929, email slservicesandfacility@gmail.com, address Ground Floor, Room No. 1/6, Ganesh Chawl, Station Road, Kalyan, Maharashtra. Business: security guards for buildings.

Placeholders / to confirm with the client:
- Exact business name spelling (Facility vs Faculty) and logo (shield mark is a demo mark).
- Services list: lady guards, supervisors, housekeeping, event security, short-notice cover.
- Areas: user said (11 Dec) they work ONLY in Mumbai. Area list (Kalyan, Dombivli, Thane, Mulund, Navi Mumbai, Ghatkopar, Andheri, Borivali, Dadar, South Mumbai) is a sample; radar positions approximate.
- Bouncers: user confirmed (11 Dec) they provide bouncers. Bouncer suggestion rule (2 on the door + 1 per 100 guests, 1 per 75 for club nights and pandals) is a rule of thumb, not the client's.
- Process promises: site visit, written rate, checkpoint rounds, supervisor visits, relief guard. Duty kit items.
- Planner rule of thumb: 1 relief guard per 6 shift duties (weekly offs). No prices are shown anywhere.
- Society name "SAI KRUPA CHS" on the 3D building is a generic sample, not a client.
- Photos are stand-in stock photos from the earlier demo (assets/img), replace with real guard photos.
- No licence numbers, client names, guard counts or testimonials are claimed.
