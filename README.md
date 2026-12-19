# Iron Valor CrossFit Trivia

Mobile-first multiplayer trivia host, player & scoreboard web app built for **Iron Valor CrossFit** (Delray Beach, FL), ready to deploy on **Vercel** with zero build steps.

## Categories (60 Starter Questions)
- **History** (15): Delray Beach local history, Palm Beach County WWII history, military valor & Hero WODs
- **Anatomy & Equipment** (15): Functional anatomy, lifting mechanics, barbell/plate specs, kettlebells & Concept2 gear
- **Music** (15): CrossFit box anthems, PR tracks & high-energy gym playlist artists
- **Food** (15): Macronutrients, micronutrients, hydration & athletic fueling

## Features
- **Live Multiplayer Rooms (Host + Players)**: Host creates a 5-character room code and shareable `?join=CODE` link; players join on their own phones, lock in A–D answers, and see live results & leaderboard updates.
- **Mobile-first UI**: Designed for phones with a persistent scoreboard strip, large tap targets, and bottom tab navigation (**Play**, **Teams**, **Logs**, **Admin**).
- **Random Trivia Pull**: Draw non-repeating random questions across all categories or filter by category and difficulty (`100 / 200 / 300`).
- **Browser Persistence (`localStorage`)**: Teams, scores, asked-question deck, settings, custom questions, and activity logs persist in the browser.
- **Team & Score Admin**: Create, rename, and delete teams; switch active turn or award steals; make quick (`±50`, `±100`) or custom score adjustments.
- **Session Logs**: Filterable audit trail by team and action type, plus one-tap **CSV export**.
- **Admin Tools**: Toggle difficulty vs. flat scoring, wrong-answer point deductions, auto-rotate turn, Host Flashcard mode (hide A–D choices until tapped), custom question builder, and JSON backup/restore.

## Local Preview & Tests
Run the unit and multiplayer API tests (Node 20+):
```bash
npm test
```

Run the local dev server (serves static files + `/api/*` multiplayer routes with in-memory room storage):
```bash
npm run dev
```
Then open `http://localhost:3000`.

## Deploying to Vercel
1. Connect this repository to **Vercel** (Framework Preset: **Other**, no build step required).
2. Attach a **Vercel KV** or **Upstash Redis** store to the project so `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) are configured for shared serverless room state across function invocations.
3. Deploy — `/api/rooms/*` serverless functions and `vercel.json` headers are pre-configured.
