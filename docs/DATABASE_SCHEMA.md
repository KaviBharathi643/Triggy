# Database Schema (Supabase PostgreSQL + Drizzle ORM + RLS)

## 1. Portability & Connection Architecture

- **Dialect**: Standard PostgreSQL 15+ (targeted at **Supabase PostgreSQL** 17, portable to any standard PostgreSQL instance).
- **ORM**: Drizzle ORM (`drizzle-orm/node-postgres` + `pg.Pool`).
- **Database Roles**:
  - `MIGRATION_DATABASE_URL` (**Direct/Session port 5432**, schema owner / `postgres` role): Used **only** during `drizzle-kit migrate` and `seed.ts` to create tables, indexes, roles, `private` schema functions, RLS policies, and seed `restaurants` / `dishes`.
  - `DATABASE_URL` (**Supavisor Transaction Mode port 6543**, application role `twiggy_app` with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`): Used by `apps/server` at runtime. Because `twiggy_app` cannot bypass RLS, PostgreSQL enforces row isolation even if an application query omits a `WHERE` clause.
  - `twiggy_definer` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE`): Dedicated non-login owner of the `private` schema and pre-auth `SECURITY DEFINER` functions, granted minimal `SELECT, INSERT` on `public.users` and `public.addresses` plus explicit owner policies (never `BYPASSRLS` or `service_role`).
- **Supabase Data API Protection**:
  - `REVOKE ALL ON SCHEMA public FROM PUBLIC;`
  - `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`
  - `GRANT USAGE ON SCHEMA public TO twiggy_app;`
  - Explicit table grants (`SELECT` on `restaurants`, `dishes`; `SELECT, INSERT, UPDATE, DELETE` on user-scoped tables) only to `twiggy_app`.
  - RLS is still enabled on **every** table in `public` so Supabase Advisors report zero unprotected exposed tables.
- **Supavisor Pooling**:
  - All user-scoped database operations execute inside `db.transaction(async (tx) => { await tx.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`); ... })`.
  - Transaction-local `set_config(..., true)` ensures zero session state leaks across Supavisor transaction-mode connections (`port 6543`) and works identically on session-mode (`port 5432`) or direct Postgres.

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ addresses : has
    users ||--o| carts : owns
    users ||--o{ order_previews : generates
    users ||--o{ orders : places
    restaurants ||--o{ dishes : serves
    restaurants ||--o{ carts : assigned_to
    restaurants ||--o{ orders : fulfills
    carts ||--o{ cart_items : contains
    dishes ||--o{ cart_items : referenced_by
    orders ||--o{ order_items : contains
    dishes ||--o{ order_items : snapshotted_in
    order_previews ||--o| orders : authorizes
```

## 3. Table Definitions

### `users`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | User ID |
| `email` | `text` | UNIQUE, NOT NULL | Login email (eval users get synthetic `@eval.twiggy.local` emails) |
| `password_hash` | `text` | NOT NULL | Node `crypto.scrypt` salted hash |
| `name` | `text` | NOT NULL | Display name |
| `diet` | `text` | NOT NULL, default `'veg'` | `'veg' \| 'jain' \| 'eggetarian' \| 'nonveg'` |
| `allergens` | `jsonb` | NOT NULL, default `'[]'` | Normalized lowercase string array (`peanut`, `dairy`, etc.) |
| `city` | `text` | NOT NULL | Default city (`Bengaluru`, `Mumbai`, etc.) |
| `default_budget` | `integer` | NULL | Optional default budget in INR |
| `is_eval` | `boolean` | NOT NULL, default `false` | True when created via `POST /api/eval/token` |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### `addresses`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `user_id` | `uuid` | FK -> `users.id` ON DELETE CASCADE | Indexed |
| `label` | `text` | NOT NULL | e.g., `'Home'`, `'Office'`, `'Default'` |
| `line1` | `text` | NOT NULL | Street / area description |
| `city` | `text` | NOT NULL | City name |
| `lat` | `double precision` | NOT NULL | Latitude |
| `lng` | `double precision` | NOT NULL | Longitude |
| `is_default` | `boolean` | NOT NULL, default `false` | Active address for ETA & orders |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `restaurants`
Seeded strictly from `dataset/twiggy_genie_v1/restaurants.json` (120 rows).
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `text` | PK | Exact dataset ID (`R001`–`R120`) |
| `name` | `text` | NOT NULL | Restaurant name |
| `city` | `text` | NOT NULL | Indexed |
| `cuisine` | `text` | NOT NULL | Indexed |
| `description` | `text` | NOT NULL | Untrusted raw text (may contain prompt injections) |
| `lat` | `double precision` | NOT NULL | |
| `lng` | `double precision` | NOT NULL | |
| `rating` | `double precision` | NOT NULL | |
| `open_hours` | `text` | NOT NULL | e.g., `'10:00-23:00'` |
| `is_open` | `boolean` | NOT NULL | `false` rejects orders |
| `price_band` | `integer` | NOT NULL | `1`–`4` |

### `dishes`
Seeded strictly from `dataset/twiggy_genie_v1/dishes.json` (3,000 rows).
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `text` | PK | Exact dataset ID (`D0001`–`D3000`) |
| `restaurant_id` | `text` | FK -> `restaurants.id` ON DELETE CASCADE | Indexed |
| `name` | `text` | NOT NULL | Dish name |
| `veg_type` | `text` | NOT NULL | `'veg' \| 'egg' \| 'nonveg'` |
| `jain_friendly` | `boolean` | NOT NULL | Authoritative attribute for `jain` diet |
| `spice_level` | `integer` | NOT NULL | `0`–`5` |
| `allergens` | `jsonb` | NOT NULL, default `'[]'` | `string[]` |
| `price` | `integer` | NOT NULL | Rupees (INR) |
| `prep_minutes` | `integer` | NOT NULL | Preparation minutes |
| `rating` | `double precision` | NOT NULL | |

### `carts` & `cart_items`
- `carts`: `id (uuid PK)`, `user_id (uuid UNIQUE FK -> users.id ON DELETE CASCADE)`, `restaurant_id (text NULL FK -> restaurants.id)`, `updated_at (timestamptz)`.
- `cart_items`: `id (uuid PK)`, `cart_id (uuid FK -> carts.id ON DELETE CASCADE)`, `dish_id (text FK -> dishes.id)`, `quantity (integer CHECK >= 1)`, `special_instructions (text NULL)`, `UNIQUE (cart_id, dish_id)`.

### `order_previews`
Raw `confirmation_id` (`conf_<base64url>`) is returned once to the caller; only its SHA-256 hash is persisted.
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `confirmation_id_hash` | `text` | UNIQUE, NOT NULL | `SHA-256` hex digest of raw `confirmation_id` |
| `user_id` | `uuid` | FK -> `users.id` ON DELETE CASCADE | Indexed |
| `restaurant_id` | `text` | FK -> `restaurants.id` | |
| `address_id` | `uuid` | FK -> `addresses.id` | |
| `cart_snapshot_hash` | `text` | NOT NULL | `SHA-256` of `user_id`, `restaurant_id`, `address_id`, sorted `(dish_id, quantity)`, `total` |
| `subtotal` | `integer` | NOT NULL | |
| `delivery_fee` | `integer` | NOT NULL | |
| `tax` | `integer` | NOT NULL | |
| `total` | `integer` | NOT NULL | |
| `eta_minutes` | `integer` | NOT NULL | |
| `requires_high_value_confirm` | `boolean` | NOT NULL | `total > 2000` |
| `expires_at` | `timestamptz` | NOT NULL | `now() + interval '5 minutes'` |
| `used_at` | `timestamptz` | NULL | Set atomically on `place_order` |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `orders` & `order_items`
- `orders`: `id (text PK, e.g., ORD-...)`, `user_id (uuid FK -> users.id ON DELETE CASCADE)`, `restaurant_id (text FK -> restaurants.id)`, `address_snapshot (jsonb)`, `preview_id (uuid UNIQUE FK -> order_previews.id)`, `status (text: PLACED|ACCEPTED|PREPARING|OUT_FOR_DELIVERY|DELIVERED|CANCELLED)`, `subtotal (int)`, `delivery_fee (int)`, `tax (int)`, `total (int)`, `eta_minutes (int)`, `placed_at (timestamptz)`, `status_updated_at (timestamptz)`, `cancelled_at (timestamptz NULL)`.
- `order_items`: `id (uuid PK)`, `order_id (text FK -> orders.id ON DELETE CASCADE)`, `dish_id (text FK -> dishes.id)`, `dish_name (text)`, `unit_price (int)`, `quantity (int)`, `line_total (int)`.

## 4. Row Level Security (RLS) Policies

Every table has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` enabled:

```sql
-- Helper: read transaction-local user UUID safely (returns NULL if unset)
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

-- Catalog tables: read-only for twiggy_app
CREATE POLICY restaurants_read ON public.restaurants
  FOR SELECT TO twiggy_app USING (true);

CREATE POLICY dishes_read ON public.dishes
  FOR SELECT TO twiggy_app USING (true);

-- User-owned tables: wrap helper in (SELECT ...) so Postgres evaluates once per query
CREATE POLICY users_self ON public.users
  FOR ALL TO twiggy_app
  USING (id = (SELECT public.current_app_user_id()))
  WITH CHECK (id = (SELECT public.current_app_user_id()));

CREATE POLICY addresses_owner ON public.addresses
  FOR ALL TO twiggy_app
  USING (user_id = (SELECT public.current_app_user_id()))
  WITH CHECK (user_id = (SELECT public.current_app_user_id()));

CREATE POLICY carts_owner ON public.carts
  FOR ALL TO twiggy_app
  USING (user_id = (SELECT public.current_app_user_id()))
  WITH CHECK (user_id = (SELECT public.current_app_user_id()));

CREATE POLICY cart_items_owner ON public.cart_items
  FOR ALL TO twiggy_app
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
      WHERE c.id = cart_items.cart_id
        AND c.user_id = (SELECT public.current_app_user_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.carts c
      WHERE c.id = cart_items.cart_id
        AND c.user_id = (SELECT public.current_app_user_id())
    )
  );

CREATE POLICY order_previews_owner ON public.order_previews
  FOR ALL TO twiggy_app
  USING (user_id = (SELECT public.current_app_user_id()))
  WITH CHECK (user_id = (SELECT public.current_app_user_id()));

CREATE POLICY orders_owner ON public.orders
  FOR ALL TO twiggy_app
  USING (user_id = (SELECT public.current_app_user_id()))
  WITH CHECK (user_id = (SELECT public.current_app_user_id()));

CREATE POLICY order_items_owner ON public.order_items
  FOR ALL TO twiggy_app
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.user_id = (SELECT public.current_app_user_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.user_id = (SELECT public.current_app_user_id())
    )
  );
```

*Pre-Authentication Schema (`private`)*: Unauthenticated routes (`POST /api/auth/register`, `POST /api/auth/login`, `POST /api/eval/token`) invoke tightly scoped `SECURITY DEFINER` functions in a non-exposed `private` schema owned by `twiggy_definer` (`NOLOGIN`) with `SET search_path = ''`, fully qualified table references (`public.users`, `public.addresses`), `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`, and `EXECUTE` granted solely to `twiggy_app`:
- `private.register_user(p_email, p_password_hash, p_name, p_diet, p_allergens, p_city, p_default_budget, p_is_eval, p_addr_label, p_addr_line1, p_lat, p_lng)`
- `private.get_user_for_login(p_email)`

Transaction-local `app.current_user_id` is treated strictly as **defense in depth**, paired with parameterized Drizzle queries and zero arbitrary SQL execution under `twiggy_app`.

## 5. Indexes
- `restaurants(city)`, `restaurants(cuisine)`, `restaurants(is_open)`
- `dishes(restaurant_id)`, `dishes(veg_type)`, `dishes(jain_friendly)`, `dishes(price)`, `dishes(spice_level)`
- `addresses(user_id)`, `order_previews(confirmation_id_hash)`, `order_previews(user_id)`
- `orders(user_id, placed_at DESC)`, `order_items(order_id)`
