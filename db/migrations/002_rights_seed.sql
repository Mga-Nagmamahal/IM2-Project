-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 002: RIGHTS & AUTH SCHEMA + SEED DATA (PR #06)
-- Creates "user", "Module", user_module, rights, "UserModule_Rights",
-- seeds 4 modules, 9 rights, and 2 ACTIVE SUPERADMIN accounts with all rights.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. RIGHTS & AUTH TABLES (5)
CREATE TABLE IF NOT EXISTS "user" (
    "userId" UUID NOT NULL PRIMARY KEY REFERENCES auth.users(id),
    "firstName" VARCHAR(50),
    "lastName" VARCHAR(50),
    username VARCHAR(50) UNIQUE,
    email VARCHAR(100) UNIQUE,
    user_type VARCHAR(15) NOT NULL DEFAULT 'USER' CHECK (user_type IN ('USER', 'ADMIN', 'SUPERADMIN')),
    record_status VARCHAR(10) NOT NULL DEFAULT 'INACTIVE' CHECK (record_status IN ('ACTIVE', 'INACTIVE')),
    stamp VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS "Module" (
    "moduleCode" VARCHAR(15) NOT NULL PRIMARY KEY,
    "moduleName" VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS user_module (
    "userId" UUID NOT NULL REFERENCES "user"("userId"),
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode"),
    PRIMARY KEY ("userId", "moduleCode")
);

CREATE TABLE IF NOT EXISTS rights (
    "rightCode" VARCHAR(15) NOT NULL PRIMARY KEY,
    "rightName" VARCHAR(50) NOT NULL,
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode")
);

CREATE TABLE IF NOT EXISTS "UserModule_Rights" (
    "userId" UUID NOT NULL REFERENCES "user"("userId"),
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode"),
    "rightCode" VARCHAR(15) NOT NULL REFERENCES rights("rightCode"),
    "hasRight" INT NOT NULL DEFAULT 0 CHECK ("hasRight" IN (0, 1)),
    PRIMARY KEY ("userId", "moduleCode", "rightCode")
);

-- ============================================================================
-- 2. SEED MODULES (4) & RIGHTS (9)
-- ============================================================================

INSERT INTO "Module" ("moduleCode", "moduleName") VALUES
    ('Cust_Mod', 'Customer Module'),
    ('Sales_Mod', 'Sales Module'),
    ('Prod_Mod', 'Product Module'),
    ('Adm_Mod', 'Admin Module')
ON CONFLICT ("moduleCode") DO NOTHING;

INSERT INTO rights ("rightCode", "rightName", "moduleCode") VALUES
    ('CUST_VIEW', 'View Customers', 'Cust_Mod'),
    ('CUST_ADD', 'Add Customer', 'Cust_Mod'),
    ('CUST_EDIT', 'Edit Customer', 'Cust_Mod'),
    ('CUST_DEL', 'Soft Delete Customer', 'Cust_Mod'),
    ('SALES_VIEW', 'View Sales', 'Sales_Mod'),
    ('SD_VIEW', 'View Sales Detail', 'Sales_Mod'),
    ('PROD_VIEW', 'View Products', 'Prod_Mod'),
    ('PRICE_VIEW', 'View Price History', 'Prod_Mod'),
    ('ADM_USER', 'Manage Users & Rights', 'Adm_Mod')
ON CONFLICT ("rightCode") DO NOTHING;

-- ============================================================================
-- 3. SEED SUPERADMIN ACCOUNTS (2) + FULL MODULE & RIGHT ASSIGNMENTS
--    - Primary SUPERADMIN: jcesperanza@neu.edu.ph (random initial password hash;
--      signs in via Google OAuth or password reset)
--    - Test SUPERADMIN: superadmin.test@hopeinc.com (QA/dev only; rotate
--      password before production deployment)
-- ============================================================================

DO $$
DECLARE
    v_uid   UUID;
    v_pw    TEXT;
    v_stamp VARCHAR(60);
    r       RECORD;
BEGIN
    PERFORM set_config('search_path', 'public, extensions, auth', true);

    v_stamp := 'ADD system ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH12:MI AM');

    FOR r IN
        SELECT * FROM (VALUES
            ('Jeremias', 'Esperanza',  'jcesperanza',     'jcesperanza@neu.edu.ph',      NULL::TEXT),
            ('Test',     'Superadmin', 'superadmin_test', 'superadmin.test@hopeinc.com', 'HopeCMS#Super2026!')
        ) AS t(first_name, last_name, username, email, plain_password)
    LOOP
        SELECT id INTO v_uid
        FROM auth.users
        WHERE lower(email) = lower(r.email)
        LIMIT 1;

        IF v_uid IS NULL THEN
            v_uid := gen_random_uuid();
            v_pw := crypt(COALESCE(r.plain_password, gen_random_uuid()::text), gen_salt('bf'));

            INSERT INTO auth.users (
                instance_id,
                id,
                aud,
                role,
                email,
                encrypted_password,
                email_confirmed_at,
                confirmation_token,
                recovery_token,
                email_change_token_new,
                email_change,
                raw_app_meta_data,
                raw_user_meta_data,
                created_at,
                updated_at
            )
            VALUES (
                '00000000-0000-0000-0000-000000000000',
                v_uid,
                'authenticated',
                'authenticated',
                r.email,
                v_pw,
                now(),
                '',
                '',
                '',
                '',
                '{"provider":"email","providers":["email"]}'::jsonb,
                jsonb_build_object(
                    'firstName', r.first_name,
                    'lastName',  r.last_name,
                    'username',  r.username
                ),
                now(),
                now()
            );

            IF NOT EXISTS (
                SELECT 1
                FROM auth.identities
                WHERE user_id = v_uid
                  AND provider = 'email'
            ) THEN
                INSERT INTO auth.identities (
                    id,
                    provider_id,
                    user_id,
                    identity_data,
                    provider,
                    last_sign_in_at,
                    created_at,
                    updated_at
                )
                VALUES (
                    gen_random_uuid(),
                    v_uid::text,
                    v_uid,
                    jsonb_build_object(
                        'sub',            v_uid::text,
                        'email',          r.email,
                        'email_verified', true,
                        'phone_verified', false
                    ),
                    'email',
                    now(),
                    now(),
                    now()
                );
            END IF;
        END IF;

        INSERT INTO "user" (
            "userId", "firstName", "lastName", username, email, user_type, record_status, stamp
        )
        VALUES (
            v_uid, r.first_name, r.last_name, r.username, r.email, 'SUPERADMIN', 'ACTIVE', v_stamp
        )
        ON CONFLICT ("userId") DO UPDATE SET
            "firstName"   = COALESCE("user"."firstName", EXCLUDED."firstName"),
            "lastName"    = COALESCE("user"."lastName", EXCLUDED."lastName"),
            username      = COALESCE("user".username, EXCLUDED.username),
            user_type     = 'SUPERADMIN',
            record_status = 'ACTIVE',
            stamp         = EXCLUDED.stamp;

        INSERT INTO user_module ("userId", "moduleCode")
        SELECT v_uid, "moduleCode"
        FROM "Module"
        ON CONFLICT ("userId", "moduleCode") DO NOTHING;

        INSERT INTO "UserModule_Rights" ("userId", "moduleCode", "rightCode", "hasRight")
        SELECT v_uid, "moduleCode", "rightCode", 1
        FROM rights
        ON CONFLICT ("userId", "moduleCode", "rightCode") DO UPDATE SET
            "hasRight" = 1;
    END LOOP;
END
$$;
