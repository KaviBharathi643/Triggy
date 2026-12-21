# System Architecture

## 1. Architectural Approach & Stack Rationale

Twiggy Genie uses a **modular TypeScript monorepo** (npm workspaces) rather than distributed microservices:

- `packages/shared`: Shared Zod schemas, TypeScript domain types, dietary/allergen guard functions, ETA calculator, and cart-hash utility.
- `apps/server`: Unified Node.js + Express backend hosting:
  1. Commerce & Auth REST API (`/api/*`)
  2. Automated Eval Token endpoint (`/api/eval/token`)
  3. Remote MCP Server over Streamable HTTP (`/mcp`) using `@modelcontextprotocol/sdk`
  4. Order Lifecycle Simulator (time-based state progression + periodic tick)
  5. Drizzle ORM + PostgreSQL (`pg`) data access & dataset seeder
- `apps/web`: Next.js (App Router) frontend & Genie AI Agent:
  1. React + Tailwind CSS UI (Chat, MCP Tool Trace, Live Cart, Order Tracker, Profile/Auth)
  2. `/api/chat` Route Handler powered by Vercel AI SDK (`ai` + `@ai-sdk/google` Gemini + `@ai-sdk/mcp` Streamable HTTP client)

### Why This Stack?
- **Single-language end-to-end type safety**: Zod schemas in `packages/shared` drive REST validation, MCP tool input/output typing, and frontend state without schema drift.
- **True MCP dogfooding**: Genie's `/api/chat` route invokes the exact same `/mcp` Streamable HTTP endpoint used by Claude Desktop, Cursor, ChatGPT, and Gemini CLI, authenticating with the user's Bearer token.
- **No unnecessary microservices**: A single Commerce Service module enforces all rules consistently for both REST and MCP callers.

## 2. High-Level Component Diagram

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        WebUI["Genie Web UI (Next.js)"]
        ExtMCP["External MCP Clients (Claude / Cursor / ChatGPT / Gemini)"]
        EvalHarness["M6 Eval Runner"]
    end

    subgraph WebBackend["Genie Agent Runtime (apps/web)"]
        ChatAPI["/api/chat (Vercel AI SDK + Gemini)"]
        MCPClient["StreamableHTTP MCP Client (@ai-sdk/mcp)"]
    end

    subgraph Server["Twiggy Server (apps/server)"]
        REST["Commerce & Auth REST (/api/*)"]
        EvalEP["Eval Endpoint (POST /api/eval/token)"]
        MCP["Twiggy MCP Server (/mcp Streamable HTTP)"]
        AuthMW["Bearer Token & Ownership Guard"]
        Guardrails["Dietary / Allergen / High-Value / Snapshot Guardrails"]
        Service["Commerce Domain Service"]
        Lifecycle["Order Lifecycle Simulator"]
    end

    DB[("PostgreSQL (Neon / Supabase / Docker)")]

    WebUI -->|"Chat stream (SSE)"| ChatAPI
    WebUI -->|"Auth / Profile / Cart / Orders REST"| REST
    ChatAPI --> MCPClient
    MCPClient -->|"POST /mcp (Bearer Token)"| MCP
    ExtMCP -->|"POST/GET /mcp (Bearer Token)"| MCP
    EvalHarness -->|"POST /api/eval/token"| EvalEP
    EvalHarness -->|"Chat + MCP verification"| ChatAPI
    EvalHarness -->|"Direct MCP checks"| MCP

    REST --> AuthMW
    MCP --> AuthMW
    AuthMW --> Guardrails --> Service
    Service --> DB
    Lifecycle --> DB
```

## 3. Delivery ETA Formula

As specified in `dataset/twiggy_genie_v1/README.md`:
> Delivery ETA = `prep_minutes` + travel time from the restaurant's `lat`/`lng` to the user's address.

1. **Haversine Distance ($d_{\text{km}}$)** between restaurant `(rLat, rLng)` and user active delivery address `(uLat, uLng)`:
   - Earth radius $R = 6371\text{ km}$.
   - If the user has no custom coordinates yet, the user's city centroid (derived from the dataset's restaurant coordinates in that city) is seeded as their default address.
2. **Travel Time ($t_{\text{travel}}$)**:
   - Average urban courier speed: `22 km/h` + `5 min` fixed pickup/handoff buffer.
   - `travel_minutes = Math.max(5, Math.round((distanceKm / 22) * 60) + 5)`.
3. **Item / Cart ETA**:
   - Single dish ETA: `dish.prep_minutes + travel_minutes`.
   - Multi-item cart ETA (all items from same restaurant): `max(item.prep_minutes for item in cart) + travel_minutes`.

## 4. Order Preview & Confirmation Flow

```mermaid
sequenceDiagram
    participant U as User / Genie UI
    participant A as Genie Agent (Gemini)
    participant M as Twiggy MCP Server (/mcp)
    participant D as PostgreSQL

    U->>A: "Order spicy veg under 300, no peanuts"
    A->>M: search_restaurants / get_menu (Bearer token)
    M-->>A: Eligible dishes (veg, peanut-free, <=300, open)
    A->>M: add_to_cart(dish_id, qty)
    M-->>A: Updated cart + ETA
    A->>M: preview_order()
    M->>D: Validate cart, compute snapshot hash, insert order_preview (TTL 5m)
    M-->>A: confirmation_id, itemized summary, total, requires_high_value_confirm
    A-->>U: Shows cart preview & asks explicit confirmation
    U->>A: "Yes, place the order"
    A->>M: place_order(confirmation_id, user_confirmed=true)
    M->>D: Atomic TX: verify unused, unexpired, matching cart hash -> create order (PLACED), clear cart
    M-->>A: order_id, status=PLACED, eta_minutes
    A-->>U: Order confirmed!
```

## 5. Order Lifecycle Simulation

Orders progress automatically through:
`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`

- **Time-based transitions** (computed lazily on read AND synchronized via a lightweight background interval):
  - `0s – 15s`: `PLACED`
  - `15s – 45s`: `ACCEPTED`
  - `45s – 90s`: `PREPARING`
  - `90s – 150s`: `OUT_FOR_DELIVERY`
  - `> 150s`: `DELIVERED`
- A deterministic `POST /api/orders/:id/advance` (or test-only simulation timestamp offset) is also supported for fast automated testing without sleeps, while `cancel_order` is permitted only while `status IN ('PLACED', 'ACCEPTED')`.
