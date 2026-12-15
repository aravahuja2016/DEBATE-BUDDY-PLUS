# Debating Rovers+ (Debate Buddy)

A black-and-gold debate game. Pick a topic, choose the country you represent, and debate up to three country-inspired bots. **Rob the Robot** hosts: he welcomes you, introduces every country, nudges and recaps along the way, and wraps up when you end the debate.

**Features:** topic picker + custom topic · you pick your country and side (for/against) · 1–3 country bots (12 countries) · bots answer what you actually wrote and can be addressed by name ("Brazil, what about…?") · End debate / Start another debate · full-screen debate room (with an in-room exit button and the cursor-following golden light) · optional Supabase history · works with or without an OpenAI key.

## How replies work

| Setup | What happens |
| --- | --- |
| `OPENAI_API_KEY` set | Each country voice is written by the OpenAI Responses API, reading the whole conversation and your latest message. |
| No key (or the API fails) | **Demo mode**: built-in logic reads your message (keywords, questions, reasons, tone, names) and replies. It's decent, but the AI mode is far more natural. The room shows a "Demo replies" / "AI replies" pill. |

If an AI call fails, only that reply falls back to demo mode; the debate never shows an error as a bot message.

## Run locally

Requires [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
cp .env.example .env     # then edit .env on your own computer
npm run dev              # open the URL Vite prints (http://localhost:5173)
```

`npm run dev` also serves the `/api/*` functions locally and reads `.env`, so no Vercel CLI is needed. With `.env` left blank everything still works in demo mode. Restart `npm run dev` after editing `.env`.

## Supabase (optional: saves debates and powers "Recent debates")

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. This creates `debates` and `messages` with Row Level Security **on and no public policies**, so the browser can't read or write them.
3. Copy two values:
   - **Project URL** (Connect dialog, or Project Settings) → `SUPABASE_URL`
   - **Secret key** (Project Settings → **API Keys**; either the new `sb_secret_…` key or the legacy `service_role` key) → `SUPABASE_SERVICE_ROLE_KEY`
4. Put them in your local `.env`, and in Vercel (below).

Only the server functions use these. The browser identifies itself with a random anonymous id kept in `localStorage` (not a login). Don't type personal details into debates; set your own retention (see the optional pruning snippet at the bottom of `schema.sql`). Without Supabase, "Recent debates" is kept in the browser instead.

## Deploy: GitHub → Vercel

1. **Push to GitHub.** `.env` is git-ignored; only `.env.example` is committed.
   ```bash
   git init && git add . && git commit -m "Debating Rovers+"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
   Check `git status` / the repo on GitHub: there must be no `.env` file.
2. In [Vercel](https://vercel.com): **Add New… → Project → Import** that GitHub repository. Vercel detects Vite (build `npm run build`, output `dist`). You can click **Deploy** now, then add the variables and redeploy, or add them first:
3. Open your project → **Settings → Environment Variables** and add these (tick Production, and Preview if you use previews):

   | Name | Value | Needed for |
   | --- | --- | --- |
   | `OPENAI_API_KEY` | your **OpenAI** API key (from platform.openai.com/api-keys; *not* a Vercel token) | AI replies |
   | `SUPABASE_URL` | your Supabase Project URL | saving debates |
   | `SUPABASE_SERVICE_ROLE_KEY` | your Supabase secret / service_role key | saving debates |
   | `OPENAI_MODEL` | *(optional)* a model name; defaults to `gpt-6-luna` | choosing the model |

   Do **not** add `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY`; the app doesn't need them, and any `VITE_` variable is exposed to browsers. Use Vercel's **Sensitive** option for the two keys if offered.
4. **Redeploy** (Deployments → ⋯ → Redeploy). Vercel only applies variable changes to *new* deployments.
5. Verify: open `https://<your-app>.vercel.app/api/status`. It shows `{"ai":true,"db":true}` when both are connected (booleans only, never the keys). In the app, the room pill should say **AI replies**.

## Security notes

- Keys live only in server code (`server/`, `api/`) and environment variables; the browser bundle contains none.
- The API validates and caps all input, only accepts known countries, and treats the topic, name and transcript as data in the AI prompt.
- Rate limiting is in-memory per serverless instance (best effort). Set a **usage limit in your OpenAI account** as the real spending cap.
- If a key ever leaks, rotate it in OpenAI/Supabase and update Vercel.

## Project map

```
api/debate.js     POST: Rob intro / bot replies / closing (OpenAI + Supabase)
api/debates.js    GET: your saved debates
api/status.js     GET: which services are connected (booleans)
server/           OpenAI, Supabase, validation, rate-limit helpers (server only)
shared/           Countries/topics + the reply engine (browser and server)
src/              React app (App.jsx), API client, styles (black & gold)
supabase/schema.sql
play-before-fullscreen.html   the original static preview (sample replies only, not updated)
```
