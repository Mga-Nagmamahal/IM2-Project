-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 009: AUDIT IDENTITY & CUSTOMER RPC WRAPPERS
-- Ensures stamp and audit_log.action_by always record the actual logged-in
-- user instead of 'authenticator' by:
--   1. Updating public.audit_user() to read app.username first and fall back
--      to public.get_my_username(), then session_user.
--   2. Making trg_audit_log() and trg_check_children() SECURITY DEFINER so
--      RLS on audit_log (SELECT-only) and child tables never breaks triggers.
--   3. Providing SECURITY INVOKER RPC wrappers (rpc_create_customer,
--      rpc_update_customer, rpc_soft_delete_customer, rpc_restore_customer)
--      that execute SET LOCAL app.username via set_config(..., true) before
--      performing the DML under the caller's RLS policies.
-- ============================================================================

-- 1. Resolve actual logged-in user in audit_user()
CREATE OR REPLACE FUNCTION public.audit_user() RETURNS TEXT
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        NULLIF(current_setting('app.username', true), ''),
        NULLIF(public.get_my_username(), ''),
        session_user::text
    );
$$;

-- 2. Make audit/referential trigger functions RLS-safe while preserving logic
ALTER FUNCTION public.trg_audit_log() SECURITY DEFINER SET search_path = public, pg_temp;
ALTER FUNCTION public.trg_check_children() SECURITY DEFINER SET search_path = public, pg_temp;

-- 3. Customer RPC wrappers (SECURITY INVOKER so RLS on public.customer applies)

CREATE OR REPLACE FUNCTION public.rpc_create_customer(
    p_custno   VARCHAR(5),
    p_custname VARCHAR(20),
    p_address  VARCHAR(50),
    p_payterm  VARCHAR(3),
    p_actor    VARCHAR(50) DEFAULT NULL
)
RETURNS SETOF public.customer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_actor TEXT;
BEGIN
    v_actor := COALESCE(
        NULLIF(btrim(public.get_my_username()), ''),
        NULLIF(btrim(p_actor), ''),
        'system'
    );
    PERFORM set_config('app.username', v_actor, true);

    RETURN QUERY
    INSERT INTO public.customer (custno, custname, address, payterm, is_deleted)
    VALUES (
        btrim(p_custno),
        btrim(p_custname),
        NULLIF(btrim(COALESCE(p_address, '')), ''),
        upper(btrim(p_payterm)),
        FALSE
    )
    RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_customer(
    p_custno  VARCHAR(5),
    p_updates JSONB,
    p_actor   VARCHAR(50) DEFAULT NULL
)
RETURNS SETOF public.customer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_actor    TEXT;
    v_custname VARCHAR(20);
    v_address  VARCHAR(50);
    v_payterm  VARCHAR(3);
    v_has_name BOOLEAN;
    v_has_addr BOOLEAN;
    v_has_term BOOLEAN;
BEGIN
    v_actor := COALESCE(
        NULLIF(btrim(public.get_my_username()), ''),
        NULLIF(btrim(p_actor), ''),
        'system'
    );
    PERFORM set_config('app.username', v_actor, true);

    v_has_name := COALESCE(p_updates, '{}'::jsonb) ? 'custname';
    v_has_addr := COALESCE(p_updates, '{}'::jsonb) ? 'address';
    v_has_term := COALESCE(p_updates, '{}'::jsonb) ? 'payterm';

    IF v_has_name THEN
        v_custname := btrim(COALESCE(p_updates->>'custname', ''));
    END IF;
    IF v_has_addr THEN
        v_address := NULLIF(btrim(COALESCE(p_updates->>'address', '')), '');
    END IF;
    IF v_has_term THEN
        v_payterm := upper(btrim(COALESCE(p_updates->>'payterm', '')));
    END IF;

    RETURN QUERY
    UPDATE public.customer
       SET custname = CASE WHEN v_has_name THEN v_custname ELSE custname END,
           address  = CASE WHEN v_has_addr THEN v_address  ELSE address  END,
           payterm  = CASE WHEN v_has_term THEN v_payterm  ELSE payterm  END
     WHERE custno = btrim(p_custno)
    RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_soft_delete_customer(
    p_custno VARCHAR(5),
    p_actor  VARCHAR(50) DEFAULT NULL
)
RETURNS SETOF public.customer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_actor TEXT;
BEGIN
    v_actor := COALESCE(
        NULLIF(btrim(public.get_my_username()), ''),
        NULLIF(btrim(p_actor), ''),
        'system'
    );
    PERFORM set_config('app.username', v_actor, true);

    RETURN QUERY
    UPDATE public.customer
       SET is_deleted = TRUE
     WHERE custno = btrim(p_custno)
    RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_restore_customer(
    p_custno VARCHAR(5),
    p_actor  VARCHAR(50) DEFAULT NULL
)
RETURNS SETOF public.customer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_actor TEXT;
BEGIN
    v_actor := COALESCE(
        NULLIF(btrim(public.get_my_username()), ''),
        NULLIF(btrim(p_actor), ''),
        'system'
    );
    PERFORM set_config('app.username', v_actor, true);

    RETURN QUERY
    UPDATE public.customer
       SET is_deleted = FALSE
     WHERE custno = btrim(p_custno)
    RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_create_customer(VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_create_customer(VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_update_customer(VARCHAR, JSONB, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_update_customer(VARCHAR, JSONB, VARCHAR) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_soft_delete_customer(VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_soft_delete_customer(VARCHAR, VARCHAR) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_restore_customer(VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_restore_customer(VARCHAR, VARCHAR) TO authenticated;
