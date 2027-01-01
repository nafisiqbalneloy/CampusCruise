<p align="center">
  <img src="docs/logo.svg" width="230" alt="CampusCruise: an orange scooter seen from the front, inside a round letter C">
</p>

<h3 align="center">Share a bike to campus with verified UIU students.</h3>

<p align="center">
  <a href="https://campuscruise-ten.vercel.app"><b>Open the app</b></a>. No account needed: press "Try as rider" or "Try as driver".
</p>

![Finding a ride: bus-ticket ride cards next to a map of Dhaka with each ride's road and fare](docs/screenshots/desktop.jpg)

Getting to United International University costs a lot, takes long, and a ride app puts you behind a stranger. CampusCruise matches students who own a bike with students going the same way. Everyone is checked by student ID before they can ride or drive.

<p align="center">
  <img src="docs/screenshots/find-a-ride.jpg" width="31%" alt="Find a ride on a phone">
  <img src="docs/screenshots/ride.jpg" width="31%" alt="One ride, with its road on the map">
  <img src="docs/screenshots/trip.jpg" width="31%" alt="A trip: progress, pickup pin and chat">
</p>

## What it does

**For riders**
- Search any place in Dhaka, use your location, or drop a pin
- Find bikes that *pass* near you, not only ones that start where you are
- See the distance, the time and a fair fare before you ask
- Choose your pickup, chat, and bargain over the fare
- Watch the bike come closer on the map, with the minutes left

**For drivers**
- Post a ride in under a minute; the road and a fare are worked out for you
- Say yes or no to each rider, and get directions to their pickup
- Location sharing starts and stops with the ride

**For admins**
- Check student IDs and driving licences
- Answer reports and SOS alerts, and ban people who misuse the app

Both sides get notifications, rate each other, and can call once a seat is confirmed.

## The design

The logo is a scooter seen from the front, inside a ring that is the letter C. In the app the same scooter appears from the side: its two wheels are two Cs, for Campus Cruise, and its seat is long enough for two. Every ride is a bus ticket: the journey on the left, the fare and free seats on the tear-off stub. Red stubs go to campus, navy stubs leave it. On a trip, the scooter rolls along the road from Requested to Arrived.

## How it is built

TypeScript from the database to the button, in one [Next.js](https://nextjs.org) project.

| Part | What it uses |
|---|---|
| Pages | Next.js 16, React 19, Tailwind CSS 4. Installs to the Home Screen |
| Live data | TanStack Query: chat, requests and the bike's position stay fresh by themselves |
| API | [Hono](https://hono.dev) with Zod checking every input. The pages get its types, so a wrong field is a build error |
| Database | PostgreSQL through Drizzle ORM: [Neon](https://neon.tech) online, [PGlite](https://pglite.dev) on your computer |
| Map | [MapLibre](https://maplibre.org) with vector maps from OpenFreeMap; Nominatim and Photon for search, OSRM for bike roads |
| Notifications | Web Push |
| Checks | Vitest for the API, Playwright for whole rides in two browsers, Biome for lint |
| Hosting | Vercel. Every push to `main` goes live |

```
src/app         pages and the API's front door
src/components  map, ticket, place picker, buttons and fields
src/server      API routes, database, maps, notifications
src/lib         distances, times and input rules, shared by both sides
drizzle         database changes, applied before each build
```

Parts worth reading:
- **Rides on your way** ([`src/lib/geo.ts`](src/lib/geo.ts), [`src/server/routes/rides.ts`](src/server/routes/rides.ts)): measures how far your start and end are from each ride's road, and checks they come in the right order.
- **The last seat** ([`src/server/routes/bookings.ts`](src/server/routes/bookings.ts)): two requests accepted at the same moment can't both get it, because the ride is locked while seats are counted.
- **The moving bike** ([`src/components/map.tsx`](src/components/map.tsx)): glides between positions and faces the way it is going.
- **Map answers are kept** ([`src/server/geo.ts`](src/server/geo.ts)): each place and road is asked for once, then read from the database. If a map service is down, the next one is tried.
- **Safety**: hashed passwords (scrypt), signed cookies, a content security policy with a new code on every page load, login limits, and phone numbers hidden until a seat is confirmed.

## Run it

```bash
npm install          # needs Node 22.18 or newer
npm run seed         # optional: demo students, two drivers and a few rides
ADMIN_PASSWORD=choose-one DEMO=1 npm run dev
# open http://localhost:3000
```

There is no database to install: on your own computer the app runs PGlite, a full Postgres inside Node, and keeps it in `./data`.

After `npm run seed` you can log in as `demo.rider@bscse.uiu.ac.bd` or `demo.driver@bscse.uiu.ac.bd` with the password `password123`. The admin is `admin@uiu.ac.bd` with the password you chose.

```bash
npm test             # the API, 13 tests
npm run test:e2e     # a whole ride in two browsers, on phone and computer sizes (after npm run build)
npm run lint && npm run typecheck
```

## Put it online

Import the repo in Vercel, connect a Postgres database (Neon has a free plan in the Storage tab), and set `SESSION_SECRET` and `ADMIN_PASSWORD`. The build creates the tables. [`.env.example`](.env.example) lists every setting, including the keys for notifications.

## What is not finished

| | |
|---|---|
| bKash and Nagad | A demo. No real money moves; that needs a merchant account |
| Live location | Works while the driver keeps the app open on screen. A website can't do it in the background |
| Email check | No code is sent at sign-up. An admin checks the student ID instead |
| SOS | Alerts the admins. It does not call the police or send an SMS |
| Map services | Free and shared. Fine for one campus; heavy use needs a paid one |

## The course project

CampusCruise began as our **System Analysis and Design Lab (CSE 3411)** project at UIU: a survey, a requirements document, system models and a Figma prototype. The working app came after.

| Document | Location |
|---|---|
| Software Requirements Specification | [`docs/srs/Campus-Cruise_SRS.pdf`](docs/srs/Campus-Cruise_SRS.pdf) |
| Proposal presentation | [`docs/presentations/Presentation_01_Proposal.pptx`](docs/presentations/Presentation_01_Proposal.pptx) |
| Feasibility and analysis presentation | [`docs/presentations/Presentation_02_F_Analysis.pptx`](docs/presentations/Presentation_02_F_Analysis.pptx) |

The SRS covers requirements elicitation (survey of UIU students, Uber/Pathao benchmarking, MoSCoW prioritisation), 16 functional requirement groups, non-functional requirements, feasibility and SWOT analysis, system diagrams and the prototype design.

<details>
<summary><b>System diagrams</b></summary>

| Data Flow Diagram | Use Case Diagram |
|---|---|
| ![DFD](docs/diagrams/dfd.png) | ![Use case](docs/diagrams/use-case.png) |

| Class Diagram | Ride Booking Sequence |
|---|---|
| ![Class](docs/diagrams/class.png) | ![Sequence](docs/diagrams/sequence.png) |

</details>

<details>
<summary><b>Figma prototype: phone</b></summary>

<p>
  <img src="docs/prototype/mobile/01-login.png" width="150" alt="Login" title="Login">
  <img src="docs/prototype/mobile/02-splash.png" width="150" alt="Splash" title="Splash">
  <img src="docs/prototype/mobile/03-choose-role.png" width="150" alt="Choose role" title="Choose role">
  <img src="docs/prototype/mobile/04-find-a-ride.png" width="150" alt="Find a ride" title="Find a ride">
  <img src="docs/prototype/mobile/05-ride-details.png" width="150" alt="Ride details" title="Ride details">
  <img src="docs/prototype/mobile/06-chat-fare-bargain.png" width="150" alt="Chat fare bargain" title="Chat fare bargain">
  <img src="docs/prototype/mobile/07-trip-summary-payment.png" width="150" alt="Trip summary payment" title="Trip summary payment">
  <img src="docs/prototype/mobile/08-ride-confirmed.png" width="150" alt="Ride confirmed" title="Ride confirmed">
  <img src="docs/prototype/mobile/09-live-tracking.png" width="150" alt="Live tracking" title="Live tracking">
  <img src="docs/prototype/mobile/10-rate-trip.png" width="150" alt="Rate trip" title="Rate trip">
  <img src="docs/prototype/mobile/11-driver-home.png" width="150" alt="Driver home" title="Driver home">
  <img src="docs/prototype/mobile/12-driver-post-ride.png" width="150" alt="Driver post ride" title="Driver post ride">
</p>

</details>

<details>
<summary><b>Figma prototype: web</b></summary>

**Login**

![Login](docs/prototype/web/01-login.png)

**Select role**

![Select role](docs/prototype/web/02-select-role.png)

**Rider dashboard**

![Rider dashboard](docs/prototype/web/03-rider-dashboard.png)

**Splash**

![Splash](docs/prototype/web/04-splash.png)

**Rider ride details and booking**

![Rider ride details and booking](docs/prototype/web/05-rider-ride-details-and-booking.png)

**Rider payment**

![Rider payment](docs/prototype/web/06-rider-payment.png)

**Rider rating and settings**

![Rider rating and settings](docs/prototype/web/07-rider-rating-and-settings.png)

**Driver dashboard and rides**

![Driver dashboard and rides](docs/prototype/web/08-driver-dashboard-and-rides.png)

**Driver messages and settings**

![Driver messages and settings](docs/prototype/web/09-driver-messages-and-settings.png)

**Admin dashboard and users**

![Admin dashboard and users](docs/prototype/web/10-admin-dashboard-and-users.png)

**Admin verification and reports**

![Admin verification and reports](docs/prototype/web/11-admin-verification-and-reports.png)

</details>

## Team

- Nafis Iqbal Neloy
- Abdullah Al Muhaimin
- Jannatul Ferdous
- Nazifa Akter
- Israt Jahan Sukonna

Submitted to **Sidratul Muntaha**, Lecturer, Dept. of CSE, UIU, on 11 June 2026.

Fonts: [Jost](https://github.com/indestructible-type/Jost) in the app and Righteous in the logo, both under the SIL Open Font License. Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
