# Twiggy Genie — AI-Powered Food Ordering Through MCP

Twiggy Genie is an AI-powered food ordering platform that enables users to discover restaurants, explore menus, customize orders, manage carts, and place orders through any MCP-compatible AI assistant (ChatGPT, Claude, Gemini, Cursor) or Twiggy's own **Genie** web application.

## Key Capabilities

- **Twiggy Commerce Backend**: REST API for authentication, user profiles, dietary/allergen enforcement, Haversine-based delivery ETA calculation, cart management, preview/confirmation workflow, and order lifecycle simulation (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).
- **Twiggy MCP Server**: Remote **Streamable HTTP** MCP server (`@modelcontextprotocol/sdk`) with per-user Bearer authentication, strict Zod validation, and all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Genie Web Application**: Next.js App Router chat & commerce interface with streaming responses via Google Gemini + Vercel AI SDK, live MCP tool-call trace, live cart sidebar, explicit order confirmation cards (including > ₹2,000 high-value confirmation), and real-time order tracking.
- **Defense-in-Depth Security**: Allergen, dietary, restaurant-open, and confirmation-ID checks enforced in backend/database code—never solely in AI prompts—plus prompt-injection isolation for untrusted restaurant/menu fields.
- **Automated Evaluation Contract**: `POST /api/eval/token` + reproducible M6 end-to-end evaluation harness over `dataset/twiggy_genie_v1/intents.json`.

## Technology Stack

| Layer | Choice |
| --- | --- |
| Monorepo | npm workspaces (`packages/shared`, `apps/server`, `apps/web`) in TypeScript |
| Commerce API & MCP Server | Node.js + Express + `@modelcontextprotocol/sdk` (Streamable HTTP) |
| Database & ORM | PostgreSQL (external/cloud `DATABASE_URL` or Docker Compose) + Drizzle ORM |
| Frontend & Genie UI | Next.js (App Router) + React + Tailwind CSS |
| AI Agent & LLM | Vercel AI SDK (`ai`, `@ai-sdk/google`) + Google Gemini + `@ai-sdk/mcp` |
| Validation & Testing | Zod + Vitest + Supertest + Playwright/API integration checks |

## Documentation Index

| Document | Description |
| --- | --- |
| [PROJECT_MASTER_SPEC.md](docs/PROJECT_MASTER_SPEC.md) | Product vision, scope, dataset grounding, and success criteria |
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | Functional (M1–M6) and non-functional requirements |
| [SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | Monorepo layout, component diagram, ETA formula, and request flows |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | PostgreSQL entities, Drizzle schema, relationships, and indexes |
| [API_SPECIFICATION.md](docs/API_SPECIFICATION.md) | REST endpoints, auth, `/api/eval/token`, and error contracts |
| [MCP_TOOL_SPECIFICATION.md](docs/MCP_TOOL_SPECIFICATION.md) | Streamable HTTP transport and schemas for all 8 MCP tools |
| [SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) | Guardrails, prompt-injection defense, and confirmation ID security |
| [AI_AGENT_DESIGN.md](docs/AI_AGENT_DESIGN.md) | Genie multi-turn flow, Gemini tool-calling, and clarification policy |
| [EVALUATION_STRATEGY.md](docs/EVALUATION_STRATEGY.md) | M6 evaluation methodology, metrics, and failure-analysis template |
| [PROJECT_ROADMAP.md](docs/PROJECT_ROADMAP.md) | Phased delivery milestones and verification gates |

## Dataset Grounding

All restaurant and dish records are seeded strictly from `dataset/twiggy_genie_v1/`:
- `120` restaurants (`R001`–`R120`) across 6 cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`)
- `3,000` dishes (`D0001`–`D3000`), 25 per restaurant
- `40` evaluation user intents (`intents.json`)

*(Setup, deployment, and live evaluation instructions will be completed alongside implementation in `apps/server` and `apps/web`.)*
