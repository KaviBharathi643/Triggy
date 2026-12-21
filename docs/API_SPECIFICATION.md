# Commerce & Auth REST API Specification

Base URL: `http://localhost:4000` (configurable via `NEXT_PUBLIC_API_URL` / `PORT`).
All authenticated routes require `Authorization: Bearer <token>` issued by `apps/server`'s unified JWT auth layer (the exact same token accepted by `/mcp`).

## 1. Health & Evaluation Contract

### `GET /api/health`
Returns `{ "status": "ok", "database": "connected", "restaurants": 120, "dishes": 3000 }`.

### `POST /api/eval/token` (Automated Evaluation Contract)
Creates a fresh isolated user account preserving the submitted profile and returns a unified Bearer JWT valid for both REST and `/mcp`.

**Request**
```json
{
  "diet": "veg | jain | eggetarian | nonveg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```
- `budget` is optional.
- Automatically provisions a default delivery address at the city's dataset centroid `(lat, lng)`.

**Response (`201 Created`)**
```json
{
  "token": "<jwt-bearer-token>"
}
```

## 2. Authentication & Profile

### `POST /api/auth/register`
Body: `{ email, password, name, city, diet, allergens?, budget? }` -> `201` `{ token, user }`.

### `POST /api/auth/login`
Body: `{ email, password }` -> `200` `{ token, user }`.

### `GET /api/profile` (Auth)
Returns user profile (`id`, `email`, `name`, `diet`, `allergens`, `city`, `default_budget`, `addresses`).

### `PATCH /api/profile` (Auth)
Updates `name`, `diet`, `allergens`, `city`, `default_budget`.

### `POST /api/addresses` (Auth)
Adds delivery address `{ label, line1, city, lat?, lng?, is_default? }`. If `lat`/`lng` omitted, defaults to city centroid + deterministic neighborhood offset.

### `PATCH /api/addresses/:id/default` (Auth)
Sets the active delivery address for ETA and ordering.

## 3. Discovery & Menus

### `GET /api/restaurants` (Auth optional; when authenticated, enforces user city/diet/allergen filtering when `respect_profile=true`)
Query params: `city`, `cuisine`, `query`, `min_rating`, `price_band`, `is_open`, `max_eta_minutes`, `max_price`, `min_spice`, `max_spice`.

### `GET /api/restaurants/:id/menu` (Auth)
Returns restaurant metadata (with `description` marked untrusted) and filtered dishes compatible with the authenticated user's `diet` (using `jain_friendly` for `jain`) and `allergens`, each annotated with computed `eta_minutes` using configurable `ETA_AVG_SPEED_KMH` and `ETA_HANDOFF_BUFFER_MINUTES`. Also returns `excluded_counts` metadata.

## 4. Cart & Order Lifecycle

### `GET /api/cart` (Auth)
Returns current user's cart (`restaurant`, `items`, `subtotal`, `delivery_fee`, `tax`, `total`, `eta_minutes`).

### `POST /api/cart/items` (Auth)
Body: `{ dish_id, quantity, replace_cart?: boolean, special_instructions?: string }`.
- Enforces: dish exists, restaurant `is_open === true`, user dietary rule, zero allergen intersection, single-restaurant rule.

### `PATCH /api/cart/items/:dishId` (Auth)
Body: `{ quantity }` (`0` removes the item).

### `DELETE /api/cart` (Auth)
Clears the user's cart.

### `POST /api/orders/preview` (Auth)
Body: `{ address_id?: string }`.
Computes `subtotal = sum(dish.price × quantity)`, configurable `delivery_fee` (default `₹0` via `DELIVERY_FEE_INR`), configurable `tax` (default `₹0` via `TAX_RATE_PERCENT`), and complete payable `total = subtotal + delivery_fee + tax` (against which `max_total` constraints are checked).
Generates a cryptographically random `confirmation_id` (storing only `SHA-256(confirmation_id)` in `order_previews` bound to user, cart snapshot hash, address, total, and 5-minute expiry).
Returns `{ confirmation_id, expires_at, delivery_address, restaurant, items, subtotal, delivery_fee, tax, total, eta_minutes, requires_high_value_confirm }`.

### `POST /api/orders` (Auth)
Body: `{ confirmation_id, user_confirmed: true, high_value_confirmed?: boolean }`.
- Verifies `SHA-256(confirmation_id)` ownership, expiry, single-use status (`used_at IS NULL`), `cart_snapshot_hash` match, `is_open`, and `total > 2000 => high_value_confirmed === true`.

### `GET /api/orders` (Auth) & `GET /api/orders/:id` (Auth)
Returns orders belonging strictly to `req.user.id` (enforced by query + PostgreSQL RLS), refreshing lifecycle status based on elapsed time.

### `POST /api/orders/:id/cancel` (Auth)
Cancels order if `status` is `PLACED` or `ACCEPTED`.

### `POST /api/orders/:id/advance` (Auth, simulation helper)
Advances an order one lifecycle step for deterministic testing (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).

## 5. Standard Error Contract

All 4xx/5xx responses return:
```json
{
  "error": {
    "code": "ALLERGEN_CONFLICT",
    "message": "Dish contains declared allergen: peanut",
    "details": { "dish_id": "D0123", "blocked_allergens": ["peanut"] }
  }
}
```
