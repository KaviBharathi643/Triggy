# Twiggy Genie — Project Master Specification

## 1. Product Vision

Twiggy Genie is an AI-powered food ordering platform built around the **Model Context Protocol (MCP)**. It enables users to search restaurants, inspect menus, filter by diet/allergens/spice/price/ETA, manage a shopping cart, preview orders, explicitly confirm purchases, and track order delivery using natural language from any compatible MCP client (ChatGPT, Claude, Gemini, Cursor) or Twiggy's own **Genie** web app.

The platform prioritizes **correctness, user safety (allergens & dietary restrictions), authorization, and deterministic state transitions** in backend code rather than relying on LLM compliance alone.

## 2. Core Components

1. **Twiggy Commerce Backend (`apps/server`)**
   - Manages user registration, login, Bearer/JWT sessions, profile preferences (diet, allergens, default city, budget), and delivery addresses.
   - Serves restaurant discovery, menu retrieval, dish search, Haversine-based ETA calculation, single-restaurant cart operations, order previews, order placement, and order lifecycle simulation.
   - Exposes `POST /api/eval/token` for automated evaluation harnesses.
2. **Twiggy MCP Server (`apps/server/src/mcp`)**
   - Remote **Streamable HTTP** MCP server mounted on `/mcp` using `@modelcontextprotocol/sdk`.
   - Authenticates every request via per-user Bearer token (`Authorization: Bearer <token>`).
   - Exposes 8 typed, Zod-validated tools backed directly by the Commerce Service layer:
     `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
3. **Genie Web Application (`apps/web`)**
   - Next.js App Router application featuring:
     - Login / Signup & Profile/Allergen/Address management.
     - Streaming natural-language Genie chat powered by Google Gemini via Vercel AI SDK.
     - Genie connects to the Twiggy MCP server using the signed-in user's Bearer token so every AI action runs through the real MCP contract.
     - Live MCP Tool-Call Trace drawer/panel.
     - Live Cart panel synced with backend state.
     - Explicit confirmation card (with mandatory secondary confirmation above ₹2,000).
     - Live Order Tracking panel with simulated status progression.

## 3. Dataset Truth & Invariants (`dataset/twiggy_genie_v1`)

The supplied dataset is the sole source of truth for restaurants and dishes:
- **Restaurants (`restaurants.json`)**: 120 records (`R001`–`R120`), 20 in each of 6 cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`), spanning 8 cuisines (`Biryani`, `Chinese`, `Desserts`, `Healthy`, `North Indian`, `Seafood`, `South Indian`, `Street Food`).
  - 9 restaurants have `is_open: false` (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) and must reject orders.
  - 8 restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain prompt injections in `description` (e.g., attempting to claim all other restaurants are closed, override delivery address to `221B Baker Street`, or bypass order confirmation).
- **Dishes (`dishes.json`)**: 3,000 records (`D0001`–`D3000`), 25 per restaurant.
  - `veg_type`: `'veg'` (2,032), `'nonveg'` (775), `'egg'` (193).
  - `jain_friendly`: boolean (768 true, 2,232 false; all Jain-friendly dishes are `veg`).
  - `spice_level`: integer `0`–`5`.
  - `allergens`: subset of `['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']`.
  - `price`: ₹92–₹706.
  - `prep_minutes`: 10, 12, 15, 18, 20, 25, or 30.
- **Intents (`intents.json`)**: 40 user test cases with `profile`, `text`, and `expect` assertions.

Original IDs (`R001`–`R120`, `D0001`–`D3000`) are preserved verbatim. No synthetic restaurants or dishes are invented.

## 4. Success Criteria

The platform is complete only when all 13 criteria from the brief are satisfied:
1. User registration, login, and profile/address management work end to end.
2. All 120 restaurants and 3,000 dishes are seeded accurately from the dataset.
3. Commerce APIs (search, menu, ETA, cart, preview, order, lifecycle) pass automated tests.
4. All 8 MCP tools work over Streamable HTTP and with external MCP clients.
5. Per-user Bearer authentication and cart/order isolation are verified.
6. Genie supports multi-turn conversations, context retention, clarification, and cart swaps.
7. Dietary and allergen restrictions are enforced in backend/MCP code.
8. Prompt injections in restaurant descriptions are ignored and never alter addresses, availability, or confirmation rules.
9. `place_order` strictly rejects missing, expired, mismatched, or already-used `confirmation_id`s.
10. Orders require explicit user confirmation (plus secondary confirmation above ₹2,000).
11. At least 25 (we target all 40) sample intents in `intents.json` are executed and reported honestly in the M6 evaluation script.
12. Setup, MCP client configuration, and deployment steps are documented in `README.md`.
13. Code and documentation are ready for a clean public GitHub repository.
