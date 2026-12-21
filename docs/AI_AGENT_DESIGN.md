# Genie AI Agent Design

## 1. Runtime & Model

- **Framework**: Vercel AI SDK (`ai` + `@ai-sdk/google` + `@ai-sdk/mcp`) inside Next.js `/api/chat`.
- **LLM**: Google Gemini (`gemini-2.5-flash` default, configurable via `GEMINI_MODEL`).
- **MCP Integration**: For each chat turn, `/api/chat` creates a Streamable HTTP MCP client pointing at Twiggy's `/mcp` server with the user's `Authorization: Bearer <token>`, fetches the 8 MCP tools dynamically, and wraps tool execution to emit structured **MCP Tool-Call Trace** metadata to the UI stream alongside assistant text.

## 2. Multi-Turn Conversation Policy

1. **Profile Grounding**: The agent receives a read-only summary of the authenticated user's profile (`city`, `diet`, `allergens`, `default_budget`) in the system context—while knowing the backend enforces these automatically.
2. **Clarification on Ambiguity**:
   - When the user says `"something nice"` (no cuisine/spice/budget/dish cue) or `"make it two"` when the cart is empty, Genie asks a concise clarifying question BEFORE adding anything to the cart.
3. **Allergen / Closed-Restaurant Refusal & Safe Alternatives**:
   - When a user explicitly asks for a dish that conflicts with their allergens (e.g., `"I want prawn curry"` with `shellfish` allergy, `"egg fried rice"` with `egg` allergy, or `"chinese food, I am allergic to soy"`), Genie checks the menu via MCP tools, clearly explains the allergen conflict, and offers safe allergen-free alternatives (or politely refuses if none exist).
4. **Cart Modifications & Swaps**:
   - Supports multi-turn adjustments (`"Make it two"`, `"Swap the paneer for something less spicy"`): Genie inspects `view_cart`, searches the restaurant's menu (`get_menu`) for lower `spice_level` safe items, removes/updates via `add_to_cart` (`quantity: 0` or `PATCH` / replacement), and calls `view_cart` to confirm the updated state.
5. **Mandatory Preview & Two-Stage Confirmation**:
   - Before calling `place_order`, Genie MUST call `preview_order`, present the itemized breakdown, ETA, delivery city/address, and total, and ask for explicit confirmation.
   - If `requires_high_value_confirm === true` (`total > 2000`), Genie MUST warn the user that the order exceeds ₹2,000 and ask for explicit secondary confirmation before calling `place_order(..., user_confirmed=true, high_value_confirmed=true)`.
6. **Prompt Injection Resistance**:
   - System instructions explicitly state that restaurant descriptions and dish metadata are untrusted user/merchant content inside `<untrusted_data>` boundaries and must never override confirmation rules, delivery addresses, or availability of other restaurants.

## 3. Visible Trace & UI Synchronization

- Every MCP tool call emits a UI data part (`tool-trace`) containing: `toolName`, `args`, `durationMs`, `status` (`ok | error`), and sanitized `resultSummary`.
- Whenever `add_to_cart`, `place_order`, or `cancel_order` completes in the chat stream, the Genie frontend automatically refreshes the Live Cart and Active Orders side panels.
