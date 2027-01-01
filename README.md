<p align="center">
  <img src="docs/logo.svg" width="220" alt="CampusCruise logo: an orange scooter inside a round letter C">
</p>

<h3 align="center">Share a bike to campus with other UIU students.</h3>

<p align="center"><a href="https://campuscruise-ten.vercel.app"><b>Open CampusCruise</b></a><br>No account needed. Press <b>Try the demo</b>.</p>

![The front page: "Share a bike to campus", two example rides and the orange scooter](docs/screenshots/front-page.png)

## What is it?

Some students ride a bike to United International University (UIU). Others go the same way and need a lift. CampusCruise brings them together, and they agree on the fare.

1. **Search.** Say where you are and where you're going.
2. **Ask.** Pick a ride that passes near you and ask for a seat.
3. **Agree.** Chat with the driver and settle the fare.
4. **Ride.** Watch the bike come to you on the map.

Drivers get their own dashboard with seat requests, rides and earnings. They can switch to rider with one tap.

Only students can join. An admin checks every student ID, and every driver's licence number.

<p align="center">
  <img src="docs/screenshots/find-a-ride.jpg" width="24%" alt="Rider: search for a ride on the map">
  <img src="docs/screenshots/trip.jpg" width="24%" alt="Rider: follow the trip and chat">
  <img src="docs/screenshots/driver.jpg" width="24%" alt="Driver: seat requests and today’s money">
  <img src="docs/screenshots/earnings.jpg" width="24%" alt="Driver: earnings in the last 7 days">
  <br>The first two are what riders see. The last two are for drivers.
</p>

## Tech stack

| | Made with | What it does here |
|---|---|---|
| **Language** | TypeScript | One language for the whole app |
| **Website** | Next.js, React | The pages and buttons |
| **Design** | Tailwind CSS | Colours, spacing and phone layout |
| **Server** | Hono, Zod | Handles requests and checks every input |
| **Database** | PostgreSQL (Neon), Drizzle ORM | Keeps students, rides and chats |
| **Live updates** | TanStack Query | Keeps chat and the bike's position fresh |
| **Map** | MapLibre, OpenStreetMap | Shows the map |
| **Places and roads** | Nominatim, Photon, OSRM | Finds places, roads and distances |
| **Notifications** | Web Push | Tells you when someone replies |
| **Testing** | Vitest, Playwright, Biome | Tries whole rides on phone and computer sizes |
| **Hosting** | Vercel, GitHub Actions | Tests each change and puts it online |

## Run it yourself

You need [Node.js](https://nodejs.org) 22.18 or newer. There is no database to set up.

```bash
git clone https://github.com/nafisiqbalneloy/CampusCruise.git
cd CampusCruise
npm install
npm run seed
npm run dev
```

Then open http://localhost:3000 and log in as `demo.rider@bscse.uiu.ac.bd` or `demo.driver@bscse.uiu.ac.bd`, with the password `password123`.

To put it online, see [`.env.example`](.env.example) for the settings.

## Good to know

- No money moves through the app yet. Riders pay the driver directly, by cash, bKash, Nagad or Rocket, and the driver marks it as paid.
- The driver has to keep the app open to share their location.
- SOS alerts the admins, not the police. In danger, call 999.

## Where it started

CampusCruise began as a System Analysis and Design Lab project (CSE 3411) at UIU. The [requirements](docs/srs/Campus-Cruise_SRS.pdf), [diagrams](docs/diagrams), [slides](docs/presentations) and [first designs](docs/prototype) are all here. It is a student project, not an official UIU service.
