# Twiggy Genie — AI-Powered Food Ordering Through MCP

Twiggy Genie is an AI-powered food ordering platform that enables users to discover restaurants, explore menus, customize orders, manage carts, and place orders through any MCP-compatible AI assistant (ChatGPT, Claude, Gemini, Cursor) or Twiggy's own **Genie** web application.

## Key Capabilities

- **Twiggy Commerce Backend**: REST API for unified JWT authentication, user profiles, dietary/allergen enforcement, configurable Haversine-based delivery ETA simulation, cart management, cryptographically hashed preview/confirmation workflow, and order lifecycle simulation (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).
- **Twiggy MCP Server**: Remote **Streamable HTTP** MCP server (`@modelcontextprotocol/sdk`) with per-user Bearer authentication, strict Zod validation, and all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Genie Web Application**: Next.js App Router chat & commerce interface with streaming responses via Google Gemini + Vercel AI SDK, live MCP tool-call trace, live cart sidebar, server-gated explicit human order confirmation (including > ₹2,000 secondary confirmation), and real-time order tracking.
- **Defense-in-Depth Security & PostgreSQL RLS**: Allergen, dietary, restaurant-open, and confirmation-ID checks enforced in backend code AND PostgreSQL Row Level Security (`FORCE ROW LEVEL SECURITY` via transaction-local `app.current_user_id`), plus prompt-injection isolation for untrusted restaurant/menu fields.
- **Automated Evaluation Contract**: `POST /api/eval/token` + reproducible M6 end-to-end evaluation harness over `dataset/twiggy_genie_v1/intents.json` asserting actual database state and MCP tool execution logs.

## Technology Stack

| Layer | Choice |
| --- | --- |
| Monorepo | npm workspaces (`packages/shared`, `apps/server`, `apps/web`) in TypeScript |
| Commerce API & MCP Server | Node.js + Express + `@modelcontextprotocol/sdk` (Streamable HTTP) |
| Database & ORM | Supabase PostgreSQL (portable to standard PostgreSQL) + Drizzle ORM + RLS |
| Auth & Identity | Single unified JWT Bearer auth (`apps/server`) shared by REST, MCP, and Genie |
| Frontend & Genie UI | Next.js (App Router) + React + Tailwind CSS |
| AI Agent & LLM | Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/mcp`) + Google Gemini |
| Validation & Testing | Zod + Vitest + Supertest |

## Documentation Index

| Document | Description |
| --- | --- |
| [PROJECT_MASTER_SPEC.md](docs/PROJECT_MASTER_SPEC.md) | Product vision, scope, dataset grounding, and success criteria |
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | Functional (`M1`–`M6`) and non-functional requirements |
| [SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | Monorepo layout, Supabase + Drizzle + RLS architecture, ETA simulator, and confirmation flow |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | PostgreSQL schema, Drizzle tables, RLS policies, Supavisor pooling, and indexes |
| [API_SPECIFICATION.md](docs/API_SPECIFICATION.md) | REST endpoints, unified Bearer auth, `/api/eval/token`, and error contracts |
| [MCP_TOOL_SPECIFICATION.md](docs/MCP_TOOL_SPECIFICATION.md) | Streamable HTTP transport and schemas for all 8 MCP tools |
| [SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) | RLS strategy, hashed confirmation IDs, human-gated confirmation, and prompt-injection defense |
| [AI_AGENT_DESIGN.md](docs/AI_AGENT_DESIGN.md) | Genie multi-turn flow, Gemini tool-calling, clarification, and confirmation gating |
| [EVALUATION_STRATEGY.md](docs/EVALUATION_STRATEGY.md) | M6 state-based evaluation, separated safety vs task metrics, and failure analysis |
| [PROJECT_ROADMAP.md](docs/PROJECT_ROADMAP.md) | Phased delivery milestones and verification gates |

## Local Environment Setup (Overview)

No database or LLM credentials are committed to the repository. Local and deployed environments use `.env` files (documented in [.env.example](.env.example)) with:
- `DATABASE_URL` — Least-privilege application role (`twiggy_app`, `NOBYPASSRLS`) connection string via Supabase Supavisor **Transaction Mode (port 6543)** or standard Postgres
- `MIGRATION_DATABASE_URL` — Privileged direct/session connection string (**port 5432**) used solely by Drizzle migrations and dataset seeding (server/CLI only, never exposed to runtime app or frontend)
- `JWT_SECRET` — Symmetric signing key for unified REST + MCP Bearer JWTs
- `GEMINI_API_KEY` — Google Gemini API key (server-side only in `apps/web` and eval runner)
- `GEMINI_MODEL` — Configurable Gemini model identifier (default `gemini-3.8-flash`)
- `DELIVERY_FEE_INR` / `TAX_RATE_PERCENT` — Configurable pricing defaults (`0` and `0` so total = sum of `price × quantity`)
- `ETA_AVG_SPEED_KMH` / `ETA_HANDOFF_BUFFER_MINUTES` — Configurable ETA simulator parameters (defaults `22` km/h and `5` min)

## Dataset Grounding

All restaurant and dish records are seeded strictly from `dataset/twiggy_genie_v1/`:
- `120` restaurants (`R001`–`R120`) across 6 cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`)
- `3,000` dishes (`D0001`–`D3000`), 25 per restaurant
- `40` evaluation user intents (`intents.json`)
