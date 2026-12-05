-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 004: PROVISION NEW USER TRIGGER (PR #12)
-- Creates public.provision_new_user() (SECURITY DEFINER, SET search_path = '')
-- and trigger on_auth_user_created AFTER INSERT ON auth.users to provision
-- public."user" (USER, INACTIVE), all 4 public.user_module rows, and all 9
-- public."UserModule_Rights" rows (5 view rights = 1, 4 write/admin = 0).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.provision_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_meta          JSONB;
    v_full_name     TEXT;
    v_first_name    VARCHAR(50);
    v_last_name     VARCHAR(50);
    v_uid_compact   TEXT;
    v_uid_short     TEXT;
    v_base_username TEXT;
    v_username      VARCHAR(50);
    v_email         VARCHAR(100);
    v_stamp         VARCHAR(60);
BEGIN
    v_meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);

    v_full_name := NULLIF(
        btrim(
            regexp_replace(
                COALESCE(v_meta->>'full_name', v_meta->>'name', ''),
                '\s+',
                ' ',
                'g'
            )
        ),
        ''
    );

    v_first_name := left(
        COALESCE(
            NULLIF(btrim(v_meta->>'firstName'), ''),
            NULLIF(btrim(v_meta->>'given_name'), ''),
            CASE
                WHEN v_full_name IS NOT NULL THEN split_part(v_full_name, ' ', 1)
                ELSE NULL
            END
        ),
        50
    );

    v_last_name := left(
        COALESCE(
            NULLIF(btrim(v_meta->>'lastName'), ''),
            NULLIF(btrim(v_meta->>'family_name'), ''),
            CASE
                WHEN v_full_name IS NOT NULL AND position(' ' IN v_full_name) > 0
                    THEN btrim(substr(v_full_name, position(' ' IN v_full_name) + 1))
                ELSE NULL
            END
        ),
        50
    );

    v_uid_compact := replace(NEW.id::text, '-', '');
    v_uid_short   := left(v_uid_compact, 8);

    v_base_username := COALESCE(
        NULLIF(btrim(v_meta->>'username'), ''),
        NULLIF(btrim(split_part(COALESCE(NEW.email, ''), '@', 1)), ''),
        NULLIF(
            btrim(
                regexp_replace(lower(COALESCE(v_full_name, '')), '[^a-z0-9_]+', '_', 'g'),
                '_'
            ),
            ''
        ),
        'user_' || v_uid_short
    );

    v_username := left(v_base_username, 50);

    IF EXISTS (
        SELECT 1
        FROM public."user" AS u
        WHERE u.username = v_username
          AND u."userId" <> NEW.id
    ) THEN
        v_username := left(v_base_username, 41) || '_' || v_uid_short;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public."user" AS u
        WHERE u.username = v_username
          AND u."userId" <> NEW.id
    ) THEN
        v_username := 'user_' || v_uid_compact;
    END IF;

    v_email := left(COALESCE(NEW.email, ''), 100);
    v_stamp := 'ADD system ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH12:MI AM');

    INSERT INTO public."user" (
        "userId",
        "firstName",
        "lastName",
        username,
        email,
        user_type,
        record_status,
        stamp
    )
    VALUES (
        NEW.id,
        v_first_name,
        v_last_name,
        v_username,
        v_email,
        'USER',
        'INACTIVE',
        v_stamp
    )
    ON CONFLICT ("userId") DO NOTHING;

    INSERT INTO public.user_module ("userId", "moduleCode")
    SELECT NEW.id, m."moduleCode"
    FROM public."Module" AS m
    WHERE m."moduleCode" IN ('Cust_Mod', 'Sales_Mod', 'Prod_Mod', 'Adm_Mod')
    ON CONFLICT ("userId", "moduleCode") DO NOTHING;

    INSERT INTO public."UserModule_Rights" ("userId", "moduleCode", "rightCode", "hasRight")
    SELECT
        NEW.id,
        r."moduleCode",
        r."rightCode",
        CASE
            WHEN r."rightCode" IN ('CUST_VIEW', 'SALES_VIEW', 'SD_VIEW', 'PROD_VIEW', 'PRICE_VIEW') THEN 1
            ELSE 0
        END
    FROM public.rights AS r
    WHERE r."rightCode" IN (
        'CUST_VIEW',
        'CUST_ADD',
        'CUST_EDIT',
        'CUST_DEL',
        'SALES_VIEW',
        'SD_VIEW',
        'PROD_VIEW',
        'PRICE_VIEW',
        'ADM_USER'
    )
    ON CONFLICT ("userId", "moduleCode", "rightCode") DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.provision_new_user();
