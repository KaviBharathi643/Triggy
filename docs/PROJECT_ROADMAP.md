# Project Roadmap

## Phase 1 — Architecture & Specification (Current Gate)
- Inspect `dataset/twiggy_genie_v1` (120 restaurants, 3,000 dishes, 40 intents).
- Complete all 11 engineering documents in `README.md` and `docs/`.
- Review architecture and requirements before writing implementation code.

## Phase 2 — Monorepo, Database & Seed Pipeline
- Initialize npm workspaces (`packages/shared`, `apps/server`, `apps/web`).
- Configure Drizzle ORM + PostgreSQL schema (`users`, `addresses`, `restaurants`, `dishes`, `carts`, `cart_items`, `order_previews`, `orders`, `order_items`).
- Implement idempotent dataset seeder preserving exact IDs (`R001`–`R120`, `D0001`–`D3000`).

## Phase 3 — Twiggy Commerce API & Security Guardrails
- Implement Auth (`register`, `login`, `POST /api/eval/token`), Profile, and Addresses.
- Implement Restaurant Search, Menu Retrieval, Haversine ETA Calculator, Cart, Preview, Order Placement, Cancellation, and Order Lifecycle Simulator.
- Write Vitest + Supertest suite covering M1, M2, M5, and `/api/eval/token`.

## Phase 4 — Twiggy MCP Server (Streamable HTTP)
- Implement `/mcp` using `@modelcontextprotocol/sdk` with Bearer authentication and per-user isolation.
- Expose all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- Verify end-to-end using an external MCP client test harness (`@modelcontextprotocol/sdk` `StreamableHTTPClientTransport`).

## Phase 5 — Genie Web Application & AI Agent
- Implement Next.js App Router UI: Auth/Profile modal & settings, Streaming Chat, Visible MCP Tool-Call Trace, Live Cart Panel, Order Confirmation Card (> ₹2,000 secondary confirmation), and Live Order Tracker.
- Implement `/api/chat` with Vercel AI SDK + Google Gemini + `@ai-sdk/mcp`.

## Phase 6 — End-to-End Evaluation (M6) & Final Verification
- Run M6 evaluation script against all 40 intents in `dataset/twiggy_genie_v1/intents.json`.
- Investigate and fix any observed failures honestly, re-run evaluation, and document results.
- Verify UI flows in headless/live browser and finalize `README.md` setup/deployment instructions.
