DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'twiggy_definer') THEN
    CREATE ROLE twiggy_definer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'twiggy_app') THEN
    CREATE ROLE twiggy_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT twiggy_definer TO %I', current_user);
  EXECUTE format('GRANT twiggy_app TO %I', current_user);
END
$$;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS private;
--> statement-breakpoint
ALTER SCHEMA private OWNER TO twiggy_definer;
--> statement-breakpoint
REVOKE ALL ON SCHEMA private FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA private FROM anon;
    REVOKE ALL ON TABLE
      public.users,
      public.addresses,
      public.restaurants,
      public.dishes,
      public.carts,
      public.cart_items,
      public.order_previews,
      public.orders,
      public.order_items
    FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA private FROM authenticated;
    REVOKE ALL ON TABLE
      public.users,
      public.addresses,
      public.restaurants,
      public.dishes,
      public.carts,
      public.cart_items,
      public.order_previews,
      public.orders,
      public.order_items
    FROM authenticated;
  END IF;
END
$$;
--> statement-breakpoint
REVOKE ALL ON TABLE
  public.users,
  public.addresses,
  public.restaurants,
  public.dishes,
  public.carts,
  public.cart_items,
  public.order_previews,
  public.orders,
  public.order_items
FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA private TO twiggy_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO twiggy_app, twiggy_definer;
--> statement-breakpoint
GRANT SELECT ON public.restaurants, public.dishes TO twiggy_app;
--> statement-breakpoint
GRANT SELECT, UPDATE ON public.users TO twiggy_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.addresses,
  public.carts,
  public.cart_items,
  public.order_previews,
  public.orders,
  public.order_items
TO twiggy_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.users TO twiggy_definer;
--> statement-breakpoint
GRANT INSERT ON public.addresses TO twiggy_definer;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT NULLIF(pg_catalog.current_setting('app.current_user_id', true), '')::uuid;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.current_app_user_id() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.current_app_user_id() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.current_app_user_id() FROM authenticated;
  END IF;
END
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO twiggy_app;
--> statement-breakpoint
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.restaurants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.dishes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.addresses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.carts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.cart_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.order_previews ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.order_previews FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'restaurants' AND policyname = 'restaurants_read') THEN
    CREATE POLICY restaurants_read ON public.restaurants FOR SELECT TO twiggy_app USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'dishes' AND policyname = 'dishes_read') THEN
    CREATE POLICY dishes_read ON public.dishes FOR SELECT TO twiggy_app USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_self') THEN
    CREATE POLICY users_self ON public.users
      FOR ALL TO twiggy_app
      USING (id = (SELECT public.current_app_user_id()))
      WITH CHECK (id = (SELECT public.current_app_user_id()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_definer_select') THEN
    CREATE POLICY users_definer_select ON public.users FOR SELECT TO twiggy_definer USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'users_definer_insert') THEN
    CREATE POLICY users_definer_insert ON public.users FOR INSERT TO twiggy_definer WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'addresses' AND policyname = 'addresses_owner') THEN
    CREATE POLICY addresses_owner ON public.addresses
      FOR ALL TO twiggy_app
      USING (user_id = (SELECT public.current_app_user_id()))
      WITH CHECK (user_id = (SELECT public.current_app_user_id()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'addresses' AND policyname = 'addresses_definer_insert') THEN
    CREATE POLICY addresses_definer_insert ON public.addresses FOR INSERT TO twiggy_definer WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'carts' AND policyname = 'carts_owner') THEN
    CREATE POLICY carts_owner ON public.carts
      FOR ALL TO twiggy_app
      USING (user_id = (SELECT public.current_app_user_id()))
      WITH CHECK (user_id = (SELECT public.current_app_user_id()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cart_items' AND policyname = 'cart_items_owner') THEN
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
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_previews' AND policyname = 'order_previews_owner') THEN
    CREATE POLICY order_previews_owner ON public.order_previews
      FOR ALL TO twiggy_app
      USING (user_id = (SELECT public.current_app_user_id()))
      WITH CHECK (user_id = (SELECT public.current_app_user_id()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' AND policyname = 'orders_owner') THEN
    CREATE POLICY orders_owner ON public.orders
      FOR ALL TO twiggy_app
      USING (user_id = (SELECT public.current_app_user_id()))
      WITH CHECK (user_id = (SELECT public.current_app_user_id()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_items' AND policyname = 'order_items_owner') THEN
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
  END IF;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION private.register_user(
  p_email text,
  p_password_hash text,
  p_name text,
  p_diet text,
  p_allergens jsonb,
  p_city text,
  p_default_budget integer,
  p_is_eval boolean,
  p_address_label text,
  p_address_line1 text,
  p_lat double precision,
  p_lng double precision
)
RETURNS TABLE (
  id uuid,
  email text,
  name text,
  diet text,
  allergens jsonb,
  city text,
  default_budget integer,
  is_eval boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_clean_email text;
BEGIN
  v_clean_email := pg_catalog.lower(pg_catalog.btrim(p_email));

  INSERT INTO public.users (
    email,
    password_hash,
    name,
    diet,
    allergens,
    city,
    default_budget,
    is_eval
  )
  VALUES (
    v_clean_email,
    p_password_hash,
    pg_catalog.btrim(p_name),
    p_diet,
    COALESCE(p_allergens, '[]'::jsonb),
    pg_catalog.btrim(p_city),
    p_default_budget,
    COALESCE(p_is_eval, false)
  )
  RETURNING * INTO v_user;

  INSERT INTO public.addresses (
    user_id,
    label,
    line1,
    city,
    lat,
    lng,
    is_default
  )
  VALUES (
    v_user.id,
    pg_catalog.btrim(p_address_label),
    pg_catalog.btrim(p_address_line1),
    pg_catalog.btrim(p_city),
    p_lat,
    p_lng,
    true
  );

  RETURN QUERY
  SELECT
    v_user.id,
    v_user.email,
    v_user.name,
    v_user.diet,
    v_user.allergens,
    v_user.city,
    v_user.default_budget,
    v_user.is_eval;
END;
$$;
--> statement-breakpoint
ALTER FUNCTION private.register_user(
  text, text, text, text, jsonb, text, integer, boolean, text, text, double precision, double precision
) OWNER TO twiggy_definer;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.register_user(
  text, text, text, text, jsonb, text, integer, boolean, text, text, double precision, double precision
) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION private.register_user(
      text, text, text, text, jsonb, text, integer, boolean, text, text, double precision, double precision
    ) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION private.register_user(
      text, text, text, text, jsonb, text, integer, boolean, text, text, double precision, double precision
    ) FROM authenticated;
  END IF;
END
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.register_user(
  text, text, text, text, jsonb, text, integer, boolean, text, text, double precision, double precision
) TO twiggy_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION private.get_user_for_login(p_email text)
RETURNS TABLE (
  id uuid,
  email text,
  password_hash text,
  name text,
  diet text,
  allergens jsonb,
  city text,
  default_budget integer,
  is_eval boolean
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id,
    u.email,
    u.password_hash,
    u.name,
    u.diet,
    u.allergens,
    u.city,
    u.default_budget,
    u.is_eval
  FROM public.users u
  WHERE pg_catalog.lower(u.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
  LIMIT 1;
$$;
--> statement-breakpoint
ALTER FUNCTION private.get_user_for_login(text) OWNER TO twiggy_definer;
--> statement-breakpoint
REVOKE ALL ON FUNCTION private.get_user_for_login(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION private.get_user_for_login(text) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION private.get_user_for_login(text) FROM authenticated;
  END IF;
END
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.get_user_for_login(text) TO twiggy_app;
