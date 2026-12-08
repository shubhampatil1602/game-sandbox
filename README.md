# Game Sandbox

Describe a game in chat and an AI agent builds it. Each game gets its own cloud sandbox where the agent writes code on a small three.js engine and serves a live preview you can play in the browser.

## How it works

- **Chat**: a durable Trigger.dev `chat.agent` (`trigger/chat.ts`) runs each turn with tools that read and write files in the game's sandbox (`lib/games/tools.ts`).
- **Sandbox**: every game gets a Daytona sandbox, seeded with the engine in `lib/games/runtime/`. The preview is a signed URL to the sandbox's game server (`app/api/games/[id]/preview`).
- **Models**: pick from Gemini, GPT and Claude models per game (`lib/model-catalog.ts`).
- **Accounts & billing**: Clerk handles auth, organizations and subscriptions. Usage is charged per agent step to a per-org credit ledger (`lib/billing/`).
- **Data**: Neon Postgres through Drizzle (`db/schema.ts`).

## Stack

Next.js 16 · React 19 · Tailwind 4 + shadcn/ui · AI SDK · Trigger.dev · Daytona · Clerk · Neon + Drizzle

## Setup

```bash
pnpm install
```

Create `.env.local`:

```bash
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

# Neon
DATABASE_URL=
DATABASE_URL_UNPOOLED=

# AI providers
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_GENERATIVE_AI_API_KEY=

# Trigger.dev and Daytona
TRIGGER_SECRET_KEY=
DAYTONA_API_KEY=
```

Push the schema, then run the app and the Trigger.dev worker side by side:

```bash
pnpm db:push
pnpm dev
pnpm trigger:dev
```

Open http://localhost:3000.

## Scripts

| Command               | What it does                           |
| --------------------- | -------------------------------------- |
| `pnpm dev`            | Start the Next.js dev server           |
| `pnpm trigger:dev`    | Run Trigger.dev tasks locally          |
| `pnpm trigger:deploy` | Deploy Trigger.dev tasks               |
| `pnpm db:push`        | Sync `db/schema.ts` to the database    |
| `pnpm db:studio`      | Open Drizzle Studio                    |
| `pnpm typecheck`      | Type-check the project                 |
| `pnpm lint`           | Lint with ESLint                       |
| `pnpm format`         | Format with Prettier                   |

## Notes

- No migration files: edit `db/schema.ts` and run `pnpm db:push`.
- Pages under `app/(app)` are signed-in only.
- Deployed Trigger.dev tasks need the same env vars set in the Trigger.dev dashboard.
