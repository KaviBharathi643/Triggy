# Project Roadmap

## Phase 1 — Architecture & Specification Audit (Current Gate)
- Inspect `dataset/twiggy_genie_v1` (120 restaurants, 3,000 dishes, 40 intents).
- Complete and refine all 11 engineering documents in `README.md` and `docs/`, incorporating:
  - Supabase PostgreSQL + Drizzle ORM + `twiggy_app` RLS strategy & single unified JWT auth
  - `jain_friendly` authoritative dataset rule & documented limitation
  - Hashed `confirmation_id` + human-gated confirmation (beyond LLM `user_confirmed: true`)
  - Configurable ETA simulator assumptions (`22 km/h`, `5 min` buffer)
  - State-based & tool-trace M6 evaluation separating Task Success from Safety Violations

## Phase 2 — Monorepo, Supabase PostgreSQL Schema, RLS & Seed Pipeline
- Initialize npm workspaces (`packages/shared`, `apps/server`, `apps/web`) and `.env.example`.
- Configure Drizzle ORM schema + SQL migration for tables, indexes, `twiggy_app` least-privilege role, `FORCE ROW LEVEL SECURITY`, `current_app_user_id()`, and Supabase Data API revocation (`anon`, `authenticated`).
- Implement idempotent dataset seeder preserving exact IDs (`R001`–`R120`, `D0001`–`D3000`).

## Phase 3 — Twiggy Commerce API, ETA Simulator & Guardrails
- Implement unified JWT Auth (`register`, `login`, `POST /api/eval/token`), Profile, and Addresses.
- Implement Restaurant Search, Menu Retrieval, configurable Haversine ETA Simulator, Cart, Hashed Order Preview, Atomic Order Placement, Cancellation, and Order Lifecycle Simulator.
- Write Vitest + Supertest suite covering M1, M2, M5, ETA calculations, RLS isolation across two users, and `/api/eval/token`.

## Phase 4 — Twiggy MCP Server (Streamable HTTP)
- Implement `/mcp` using `@modelcontextprotocol/sdk` with unified Bearer JWT authentication and per-transaction RLS context.
- Expose all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- Verify end-to-end using an external MCP client test harness (`StreamableHTTPClientTransport`).

## Phase 5 — Genie Web Application & Human-Gated AI Agent
- Implement Next.js App Router UI: Auth/Profile settings, Streaming Chat, Visible MCP Tool-Call Trace, Live Cart Panel, Interactive Order Preview & Human Confirmation Card (> ₹2,000 secondary confirmation), and Live Order Tracker.
- Implement `/api/chat` with Vercel AI SDK + Google Gemini + `@ai-sdk/mcp` + server-side Human Confirmation Gate.

## Phase 6 — End-to-End Evaluation (M6) & Final Verification
- Run reproducible M6 evaluation script against `dataset/twiggy_genie_v1/intents.json` (>= 25 intents, targeting all 40).
- Investigate and fix real failures observed in live runs, re-run evaluation, and document before/after results honestly.
- Verify UI flows in live browser and finalize setup/deployment docs in `README.md`.
