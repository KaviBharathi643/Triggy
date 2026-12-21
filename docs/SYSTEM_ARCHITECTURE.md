# System Architecture

## 1. Architectural Approach & Stack Rationale

Twiggy Genie uses a **modular TypeScript monorepo** (npm workspaces) rather than distributed microservices:

- `packages/shared`: Shared Zod schemas, TypeScript domain types, dietary/allergen guard functions, configurable ETA calculator, and cart-hash utility.
- `apps/server`: Unified Node.js + Express backend hosting:
  1. Unified JWT Auth & Profile REST API (`/api/auth/*`, `/api/profile`, `/api/addresses`)
  2. Commerce REST API (`/api/restaurants`, `/api/cart`, `/api/orders`)
  3. Automated Eval Token endpoint (`POST /api/eval/token`)
  4. Remote MCP Server over Streamable HTTP (`/mcp`) using `@modelcontextprotocol/sdk`
  5. Order Lifecycle Simulator (time-based state progression + deterministic advance helper)
  6. Drizzle ORM (`node-postgres`) connected to **Supabase PostgreSQL** (portable to standard PostgreSQL) with per-transaction RLS context (`set_config('app.current_user_id', ..., true)`)
- `apps/web`: Next.js (App Router) frontend & Genie AI Agent:
  1. React + Tailwind CSS UI (Chat, MCP Tool Trace, Live Cart, Human Confirmation Card, Order Tracker, Profile/Auth)
  2. `/api/chat` Route Handler powered by Vercel AI SDK (`ai` + `@ai-sdk/google` Gemini + `@ai-sdk/mcp` Streamable HTTP client) with **server-side human confirmation turn-gating**.

### Why One Unified Identity Architecture?
Rather than running two competing auth systems (e.g., Supabase GoTrue `auth.users` alongside custom `/api/auth/*` and `/api/eval/token` JWTs), `apps/server` is the **single identity & JWT authority**:
- `/api/auth/register`, `/api/auth/login`, and `/api/eval/token` all issue the same signed `HS256` JWT (`sub = userId`, `email`, `isEval`, `iat`, `exp`).
- Both Express REST endpoints and the `/mcp` Streamable HTTP endpoint verify that exact Bearer JWT via one shared middleware (`authenticateBearerToken`).
- Database isolation is enforced in PostgreSQL via standard `current_setting('app.current_user_id', true)` RLS policies rather than Supabase GoTrue's `auth.uid()`, keeping the auth and database layers completely cohesive and portable to any PostgreSQL host.
- Frontend (`apps/web`) never holds Supabase keys or connects directly to PostgreSQL or PostgREST; all data flows through `apps/server` (or Next.js server-side `/api/chat` forwarding the user's Bearer token to `/mcp`).

## 2. High-Level Component Diagram

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        WebUI["Genie Web UI (Next.js Browser)"]
        ExtMCP["External MCP Clients (Claude / Cursor / ChatGPT / Gemini)"]
        EvalHarness["M6 Eval Runner"]
    end

    subgraph WebBackend["Genie Agent Runtime (apps/web Server)"]
        ChatAPI["/api/chat (Vercel AI SDK + Gemini + Confirmation Gate)"]
        MCPClient["StreamableHTTP MCP Client (@ai-sdk/mcp)"]
    end

    subgraph Server["Twiggy Server (apps/server)"]
        REST["Commerce & Auth REST (/api/*)"]
        EvalEP["Eval Endpoint (POST /api/eval/token)"]
        MCP["Twiggy MCP Server (/mcp Streamable HTTP)"]
        AuthMW["Unified Bearer JWT Guard"]
        Guardrails["Dietary / Allergen / High-Value / Snapshot Guardrails"]
        Service["Commerce Domain Service (Drizzle TX + SET LOCAL RLS)"]
        Lifecycle["Order Lifecycle Simulator"]
    end

    DB[("Supabase PostgreSQL (or Standard Postgres) [FORCE RLS]")]

    WebUI -->|"Chat stream (SSE) + Human Confirm Action"| ChatAPI
    WebUI -->|"Auth / Profile / Cart / Orders REST (Bearer JWT)"| REST
    ChatAPI --> MCPClient
    MCPClient -->|"POST /mcp (Bearer JWT)"| MCP
    ExtMCP -->|"POST/GET /mcp (Bearer JWT)"| MCP
    EvalHarness -->|"POST /api/eval/token"| EvalEP
    EvalHarness -->|"Chat + MCP + DB state verification"| ChatAPI
    EvalHarness -->|"Direct REST & MCP assertions"| REST

    REST --> AuthMW
    MCP --> AuthMW
    AuthMW --> Guardrails --> Service
    Service -->|"Role: twiggy_app (NOBYPASSRLS) via Supavisor/PG"| DB
    Lifecycle --> DB
```

## 3. Supabase PostgreSQL + Drizzle ORM Integration

- **Role & Connection Separation**:
  - **Runtime (`DATABASE_URL`)**: Connects via **Supavisor Transaction Mode (port 6543)** as a dedicated non-superuser role `twiggy_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`). Because `twiggy_app` does not bypass RLS and all user-scoped tables have `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`, every query must run inside a transaction where `set_config('app.current_user_id', userId, true)` is executed first.
  - **Migrations & Seeding (`MIGRATION_DATABASE_URL`)**: Connects via **Direct / Session Mode (port 5432)** using the privileged schema-owner role solely during `drizzle-kit` migrations and `seed.ts`. Never referenced by `apps/server` runtime or `apps/web`.
  - **Pre-Authentication Operations**: Unauthenticated auth flows (`register`, `login`, `eval/token`) invoke tightly scoped `SECURITY DEFINER` functions in a non-exposed `private` schema owned by a dedicated `NOLOGIN` role (`twiggy_definer`), with `SET search_path = ''`, fully qualified object names, `EXECUTE` revoked from `PUBLIC`/`anon`/`authenticated`, and `EXECUTE` granted strictly to `twiggy_app`.
  - **Defense-in-Depth Boundary**: Transaction-local `app.current_user_id` is treated strictly as **defense in depth**, not as protection against arbitrary SQL execution under `twiggy_app`. Application code uses parameterized Drizzle queries exclusively, prohibits arbitrary SQL execution in any tool/endpoint, and keeps all DB credentials backend-only.
  - **Supabase Data API Lockdown**: All tables in `public` have privileges revoked from `anon` and `authenticated` (`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`), and RLS is enabled on every `public` table so PostgREST exposes nothing even if enabled.
- **Supavisor Transaction Pooling Behavior (`port 6543`)**:
  - Because `set_config('app.current_user_id', userId, true)` is transaction-local (`is_local = true`), user context resets automatically on `COMMIT`/`ROLLBACK` and never leaks between pooled requests (verified by dedicated multi-user pooling isolation tests).
  - Prepared statement naming conflicts in transaction mode are avoided by using `node-postgres` unnamed parameterized queries (Drizzle's default with `pg.Pool`, avoiding named `PREPARE` statements).

## 4. Pricing & Delivery ETA Simulator Assumptions

### 4.1 Configurable Pricing Defaults
- `DELIVERY_FEE_INR` (default: `0`)
- `TAX_RATE_PERCENT` (default: `0`)
- By default, `delivery_fee = ₹0`, `tax = ₹0`, and payable `total = sum(dish.price × quantity)`. Fee and tax remain configurable for future pricing rules, and `max_total` evaluation constraints apply to the complete payable `total`.

### 4.2 Delivery ETA Simulator Formula

As specified in `dataset/twiggy_genie_v1/README.md`:
> Delivery ETA = `prep_minutes` + travel time from the restaurant's `lat`/`lng` to the user's address.

Because the dataset provides static coordinates and `prep_minutes` without live road/traffic feeds, travel time uses a deterministic, configurable **ETA Simulator**:
1. **Haversine Distance ($d_{\text{km}}$)** between restaurant `(rLat, rLng)` and user active delivery address `(uLat, uLng)` ($R = 6371\text{ km}$). If the user only specified a `city` (such as `/api/eval/token` profiles), the city's centroid derived from dataset restaurant coordinates is provisioned as their default address.
2. **Configurable Simulator Assumptions**:
   - `ETA_AVG_SPEED_KMH` (default: `22` km/h urban two-wheeler courier average)
   - `ETA_HANDOFF_BUFFER_MINUTES` (default: `5` min pickup/parking/handoff buffer)
   - `travel_minutes = Math.max(ETA_HANDOFF_BUFFER_MINUTES, Math.round((distanceKm / ETA_AVG_SPEED_KMH) * 60) + ETA_HANDOFF_BUFFER_MINUTES)`
3. **Dish / Cart ETA**:
   - Single dish: `dish.prep_minutes + travel_minutes`.
   - Multi-item cart (single restaurant): `max(item.prep_minutes for item in cart) + travel_minutes`.
4. **Testing**: Dedicated unit and integration tests verify Haversine accuracy, `max(prep_minutes)` aggregation, city-centroid fallback, and runtime `ETA_AVG_SPEED_KMH` / `ETA_HANDOFF_BUFFER_MINUTES` overrides.

## 5. Human-Gated Order Preview & Confirmation Flow

```mermaid
sequenceDiagram
    participant U as Human User (Browser / MCP Client)
    participant UI as Genie UI + /api/chat Gate
    participant M as Twiggy MCP Server (/mcp)
    participant D as Supabase PostgreSQL (RLS)

    U->>UI: "Order spicy veg under 300, no peanuts"
    UI->>M: search_restaurants / get_menu (Bearer JWT)
    M-->>UI: Eligible dishes (veg, peanut-free, <=300, open)
    UI->>M: add_to_cart(dish_id, qty)
    M-->>UI: Updated cart + ETA
    UI->>M: preview_order()
    M->>D: TX (SET LOCAL app.current_user_id): compute snapshot hash, store SHA-256(confirmation_id), TTL 5m
    M-->>UI: Raw confirmation_id (one-time), itemized summary, total, requires_high_value_confirm
    Note over UI: /api/chat blocks place_order in the same turn or without human confirmation!
    UI-->>U: Renders Order Preview & Confirmation Card (warns if total > ₹2,000)
    U->>UI: Explicit human click "Confirm & Place Order" (or follow-up "Yes" turn; + 2nd confirm if > ₹2,000)
    UI->>M: place_order(confirmation_id, user_confirmed=true, high_value_confirmed?)
    M->>D: TX: atomic UPDATE order_previews SET used_at=NOW() WHERE hash=sha256(id) AND user_id=uid AND used_at IS NULL AND expires_at>NOW()
    M-->>UI: order_id, status=PLACED, eta_minutes
    UI-->>U: Order confirmed!
```

## 6. Order Lifecycle Simulation

Orders progress automatically through:
`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`

- **Time-based transitions** (reconciled on read and via background timer):
  - `0s – 15s`: `PLACED`
  - `15s – 45s`: `ACCEPTED`
  - `45s – 90s`: `PREPARING`
  - `90s – 150s`: `OUT_FOR_DELIVERY`
  - `> 150s`: `DELIVERED`
- `POST /api/orders/:id/advance` advances one lifecycle step deterministically for automated tests without `sleep`. `cancel_order` is allowed only while `status IN ('PLACED', 'ACCEPTED')`.
