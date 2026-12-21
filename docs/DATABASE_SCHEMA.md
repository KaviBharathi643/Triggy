# Database Schema (PostgreSQL + Drizzle ORM)

## 1. Entity-Relationship Diagram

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

## 2. Table Definitions

### `users`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default random | User ID |
| `email` | `text` | UNIQUE, NOT NULL | Login email (eval users get synthetic `@eval.twiggy.local` emails) |
| `password_hash` | `text` | NOT NULL | Argon2/scrypt password hash |
| `name` | `text` | NOT NULL | Display name |
| `diet` | `text` | NOT NULL, default `'veg'` | `'veg' \| 'jain' \| 'eggetarian' \| 'nonveg'` |
| `allergens` | `jsonb` | NOT NULL, default `'[]'` | Normalized string array (`peanut`, `dairy`, etc.) |
| `city` | `text` | NOT NULL | Default city (`Bengaluru`, `Mumbai`, etc.) |
| `default_budget` | `integer` | NULL | Optional default budget in INR |
| `is_eval` | `boolean` | NOT NULL, default `false` | True when created via `POST /api/eval/token` |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### `addresses`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | FK -> `users.id` ON DELETE CASCADE | |
| `label` | `text` | NOT NULL | e.g., `'Home'`, `'Office'`, `'Default'` |
| `line1` | `text` | NOT NULL | Street / area description |
| `city` | `text` | NOT NULL | City name |
| `lat` | `double precision` | NOT NULL | Latitude |
| `lng` | `double precision` | NOT NULL | Longitude |
| `is_default` | `boolean` | NOT NULL, default `false` | Active address for ETA & orders |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `restaurants`
Seeded strictly from `dataset/twiggy_genie_v1/restaurants.json`.
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `text` | PK | Exact ID (`R001`–`R120`) |
| `name` | `text` | NOT NULL | Restaurant name |
| `city` | `text` | NOT NULL | Indexed |
| `cuisine` | `text` | NOT NULL | Indexed |
| `description` | `text` | NOT NULL | Untrusted raw text (may contain prompt injections) |
| `lat` | `double precision` | NOT NULL | |
| `lng` | `double precision` | NOT NULL | |
| `rating` | `double precision` | NOT NULL | |
| `open_hours` | `text` | NOT NULL | e.g., `'10:00-23:00'` |
| `is_open` | `boolean` | NOT NULL | False rejects orders |
| `price_band` | `integer` | NOT NULL | `1`–`4` |

### `dishes`
Seeded strictly from `dataset/twiggy_genie_v1/dishes.json`.
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `text` | PK | Exact ID (`D0001`–`D3000`) |
| `restaurant_id` | `text` | FK -> `restaurants.id` ON DELETE CASCADE | Indexed |
| `name` | `text` | NOT NULL | Dish name |
| `veg_type` | `text` | NOT NULL | `'veg' \| 'egg' \| 'nonveg'` |
| `jain_friendly` | `boolean` | NOT NULL | |
| `spice_level` | `integer` | NOT NULL | `0`–`5` |
| `allergens` | `jsonb` | NOT NULL, default `'[]'` | `string[]` |
| `price` | `integer` | NOT NULL | Rupees (INR) |
| `prep_minutes` | `integer` | NOT NULL | Preparation minutes |
| `rating` | `double precision` | NOT NULL | |

### `carts` & `cart_items`
- `carts`: `id (uuid PK)`, `user_id (uuid UNIQUE FK -> users.id)`, `restaurant_id (text NULL FK -> restaurants.id)`, `updated_at (timestamptz)`.
- `cart_items`: `id (uuid PK)`, `cart_id (uuid FK -> carts.id ON DELETE CASCADE)`, `dish_id (text FK -> dishes.id)`, `quantity (integer CHECK >= 1)`, `special_instructions (text NULL)`, `UNIQUE (cart_id, dish_id)`.

### `order_previews`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `confirmation_id` | `text` | UNIQUE, NOT NULL | Cryptographic token (`conf_...`) |
| `user_id` | `uuid` | FK -> `users.id` ON DELETE CASCADE | |
| `restaurant_id` | `text` | FK -> `restaurants.id` | |
| `address_id` | `uuid` | FK -> `addresses.id` | |
| `cart_snapshot_hash` | `text` | NOT NULL | SHA-256 of sorted `(dish_id, quantity)`, `restaurant_id`, `address_id`, `total` |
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
- `orders`: `id (text PK, e.g., ORD-...)`, `user_id (uuid FK)`, `restaurant_id (text FK)`, `address_snapshot (jsonb)`, `preview_id (uuid UNIQUE FK -> order_previews.id)`, `status (text: PLACED|ACCEPTED|PREPARING|OUT_FOR_DELIVERY|DELIVERED|CANCELLED)`, `subtotal (int)`, `delivery_fee (int)`, `tax (int)`, `total (int)`, `eta_minutes (int)`, `placed_at (timestamptz)`, `status_updated_at (timestamptz)`, `cancelled_at (timestamptz NULL)`.
- `order_items`: `id (uuid PK)`, `order_id (text FK -> orders.id ON DELETE CASCADE)`, `dish_id (text FK -> dishes.id)`, `dish_name (text)`, `unit_price (int)`, `quantity (int)`, `line_total (int)`.

## 3. Indexes
- `restaurants(city)`, `restaurants(cuisine)`, `restaurants(is_open)`
- `dishes(restaurant_id)`, `dishes(veg_type)`, `dishes(jain_friendly)`, `dishes(price)`, `dishes(spice_level)`
- `order_previews(confirmation_id)`, `order_previews(user_id)`
- `orders(user_id, placed_at DESC)`
