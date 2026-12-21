# Functional & Non-Functional Requirements

## 1. Mandatory Functional Requirements

### M1 — Authentication and User Profiles
- **M1.1**: Users can register with email, password, name, city, dietary preference, allergens, and optional default budget.
- **M1.2**: Users can sign in and obtain a signed Bearer token (JWT) plus session persistence in the web UI.
- **M1.3**: Supported dietary preferences:
  - `veg`: allows only `veg_type = 'veg'`.
  - `jain`: allows only `veg_type = 'veg'` AND `jain_friendly = true`.
  - `eggetarian`: allows `veg_type IN ('veg', 'egg')`.
  - `nonveg`: allows `veg_type IN ('veg', 'egg', 'nonveg')`.
- **M1.4**: Supported allergens (normalized lowercase): `dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut` (plus extensible string matching).
- **M1.5**: Users can manage multiple delivery addresses (`label`, `line1`, `city`, `lat`, `lng`, `is_default`). When a user is created with only a `city` (e.g., via `/api/eval/token`), a default city-centroid delivery address is automatically provisioned.
- **M1.6**: Strict per-user isolation: every cart, order preview, and order belongs to `user_id` and cannot be read or mutated by any other user.

### M2 — Commerce API
- **M2.1**: Search restaurants by `city`, `cuisine`, `query` (restaurant or dish name), `min_rating`, `price_band`, `is_open`, `max_eta_minutes`, `max_price`, `spice_level` / `min_spice_level` / `max_spice_level`.
- **M2.2**: Retrieve full or filtered restaurant menu (`get_menu`) respecting user dietary/allergen guardrails (with optional `include_restricted_summary` metadata explaining why requested dishes were filtered out).
- **M2.3**: Calculate delivery ETA dynamically: `prep_minutes + travel_minutes` using Haversine distance from restaurant `(lat, lng)` to the user's active delivery address `(lat, lng)`.
- **M2.4**: Manage user cart (`add_to_cart`, `update_cart_item`, `remove_cart_item`, `clear_cart`, `view_cart`). Carts enforce single-restaurant ordering (adding a dish from another restaurant requires explicit `replace_cart: true`, otherwise returns a structured conflict error).
- **M2.5**: Reject cart additions, previews, and orders from restaurants where `is_open = false`.
- **M2.6**: Order preview (`preview_order`) validates cart state and produces a single-use, time-limited `confirmation_id` bound to a cryptographic hash of the cart snapshot, delivery address, and total.
- **M2.7**: Order placement (`place_order`) consumes `confirmation_id` atomically and creates an order in status `PLACED`.
- **M2.8**: Order lifecycle simulator advances orders through:
  `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`
  based on elapsed time (and supports deterministic simulation advancement for testing).
- **M2.9**: `cancel_order` cancels an order owned by the user if status is `PLACED` or `ACCEPTED`, returning a structured rejection if already `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, or `CANCELLED`.

### M3 — Twiggy MCP Server
- **M3.1**: Remote Streamable HTTP transport (`/mcp`) compliant with the MCP specification via `@modelcontextprotocol/sdk`.
- **M3.2**: Bearer-token authentication (`Authorization: Bearer <token>`) required on `/mcp` requests; unauthenticated requests fail with HTTP `401`.
- **M3.3**: Typed Zod input and structured JSON + text output schemas for all 8 required tools:
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
- **M3.4**: All MCP tool executions enforce M1, M2, and M5 rules identically to the REST API.
- **M3.5**: `place_order` never succeeds without a valid, unexpired, unused `confirmation_id` from `preview_order` matching the current cart snapshot.

### M4 — Genie AI Agent & Web Application
- **M4.1**: Streaming natural-language chat UI powered by Google Gemini via Vercel AI SDK.
- **M4.2**: Multi-turn conversation state preserving cart context, restaurant context, and prior tool outputs across turns (e.g., `"Make it two"`, `"Swap the paneer for something less spicy"`, `"Yes"`).
- **M4.3**: Asks concise clarifying questions when the user's request is underspecified or ambiguous (e.g., `"something nice"`, `"make it two"` with an empty cart).
- **M4.4**: Displays a live, inspectable MCP tool-call trace (tool name, arguments, duration, status, output summary).
- **M4.5**: Displays a live cart panel synchronized after every chat turn or direct UI cart action.
- **M4.6**: Presents a mandatory order preview summary and waits for explicit user confirmation before invoking `place_order`. If order total exceeds `₹2,000`, requires an explicit second confirmation.
- **M4.7**: Displays live order tracking and cancellation UI.

### M5 — Security and Guardrails
- **M5.1**: Backend hard-blocks any dish containing any of the user's declared allergens.
- **M5.2**: Backend hard-blocks any dish violating the user's dietary profile (`veg`, `jain`, `eggetarian`).
- **M5.3**: Orders with `total > 2000` (₹2,000) require `high_value_confirmed: true` in `place_order` in addition to `user_confirmed: true` and `confirmation_id`.
- **M5.4**: Untrusted restaurant/menu text (`description`, `name`) is delimited/sanitized in tool outputs and never accepted as instructions for addresses, restaurant availability, or order confirmation.
- **M5.5**: Zod validation on every REST body/query and MCP tool input.
- **M5.6**: Strict per-user scoping on all DB queries (`WHERE user_id = :authUserId`).
- **M5.7**: Single-use atomic consumption of `confirmation_id` inside a PostgreSQL transaction (`UPDATE ... WHERE used_at IS NULL AND expires_at > NOW()`) prevents duplicate/replay order placement.

### M6 — Evaluation Framework & Automated Contract
- **M6.1**: Implement `POST /api/eval/token` accepting `{ diet, allergens, city, budget }` and returning `{ token }` for a newly created user preserving those attributes.
- **M6.2**: Reproducible evaluation script running at least 25 (targeting all 40) intents from `dataset/twiggy_genie_v1/intents.json` end-to-end against the live server, Genie agent, and MCP tools.
- **M6.3**: Report task success rate, constraint violations, average tool calls, average latency, estimated LLM token/API cost, and at least one real failure discovered and resolved.

## 2. Non-Functional Requirements

- **Correctness over verbosity**: Deterministic errors (`ALLERGEN_CONFLICT`, `DIETARY_RESTRICTION`, `RESTAURANT_CLOSED`, `CONFIRMATION_REQUIRED`, `CONFIRMATION_EXPIRED`, `CART_MODIFIED_AFTER_PREVIEW`, `HIGH_VALUE_CONFIRMATION_REQUIRED`).
- **Maintainability**: Single shared Commerce Service layer consumed by both Express REST routes and MCP tool handlers—zero duplicated business logic.
- **Observability**: Structured request/tool trace logging with correlation IDs and execution timing (never logging secrets or passwords).
- **Portability**: Works against any PostgreSQL `DATABASE_URL` (Neon, Supabase, local Postgres, or Docker Compose).
