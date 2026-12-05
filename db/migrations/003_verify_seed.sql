-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 003: SEED VERIFICATION & FK INTEGRITY (PR #08)
-- Read-only verification script confirming exact seeded row counts across
-- all 10 tables, all 11 foreign-key integrity checks, and RBAC invariants.
-- ============================================================================

-- ============================================================================
-- 1. EXACT SEEDED ROW COUNTS (ALL 10 TABLES)
-- ============================================================================

SELECT
    'customer' AS table_name,
    count(*)::BIGINT AS actual_count,
    82::BIGINT AS expected_count,
    CASE WHEN count(*) = 82 THEN 'PASS' ELSE 'FAIL' END AS status
FROM customer

UNION ALL

SELECT
    'sales' AS table_name,
    count(*)::BIGINT AS actual_count,
    124::BIGINT AS expected_count,
    CASE WHEN count(*) = 124 THEN 'PASS' ELSE 'FAIL' END AS status
FROM sales

UNION ALL

SELECT
    'product' AS table_name,
    count(*)::BIGINT AS actual_count,
    57::BIGINT AS expected_count,
    CASE WHEN count(*) = 57 THEN 'PASS' ELSE 'FAIL' END AS status
FROM product

UNION ALL

SELECT
    'salesDetail' AS table_name,
    count(*)::BIGINT AS actual_count,
    313::BIGINT AS expected_count,
    CASE WHEN count(*) = 313 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "salesDetail"

UNION ALL

SELECT
    'priceHist' AS table_name,
    count(*)::BIGINT AS actual_count,
    79::BIGINT AS expected_count,
    CASE WHEN count(*) = 79 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "priceHist"

UNION ALL

SELECT
    'user' AS table_name,
    count(*)::BIGINT AS actual_count,
    2::BIGINT AS expected_count,
    CASE WHEN count(*) = 2 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "user"

UNION ALL

SELECT
    'Module' AS table_name,
    count(*)::BIGINT AS actual_count,
    4::BIGINT AS expected_count,
    CASE WHEN count(*) = 4 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "Module"

UNION ALL

SELECT
    'user_module' AS table_name,
    count(*)::BIGINT AS actual_count,
    8::BIGINT AS expected_count,
    CASE WHEN count(*) = 8 THEN 'PASS' ELSE 'FAIL' END AS status
FROM user_module

UNION ALL

SELECT
    'rights' AS table_name,
    count(*)::BIGINT AS actual_count,
    9::BIGINT AS expected_count,
    CASE WHEN count(*) = 9 THEN 'PASS' ELSE 'FAIL' END AS status
FROM rights

UNION ALL

SELECT
    'UserModule_Rights' AS table_name,
    count(*)::BIGINT AS actual_count,
    18::BIGINT AS expected_count,
    CASE WHEN count(*) = 18 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights";

-- ============================================================================
-- 2. FOREIGN-KEY & REFERENTIAL INTEGRITY CHECKS (ALL 11 FKs + RBAC CONSISTENCY)
-- ============================================================================

SELECT
    'fk_sales_custNo_to_customer' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM sales s
LEFT JOIN customer c ON s."custNo" = c.custno
WHERE s."custNo" IS NOT NULL
  AND c.custno IS NULL

UNION ALL

SELECT
    'fk_salesDetail_transNo_to_sales' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "salesDetail" sd
LEFT JOIN sales s ON sd."transNo" = s."transNo"
WHERE s."transNo" IS NULL

UNION ALL

SELECT
    'fk_salesDetail_prodCode_to_product' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "salesDetail" sd
LEFT JOIN product p ON sd."prodCode" = p."prodCode"
WHERE p."prodCode" IS NULL

UNION ALL

SELECT
    'fk_priceHist_prodCode_to_product' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "priceHist" ph
LEFT JOIN product p ON ph."prodCode" = p."prodCode"
WHERE p."prodCode" IS NULL

UNION ALL

SELECT
    'fk_user_userId_to_auth_users' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "user" u
LEFT JOIN auth.users au ON u."userId" = au.id
WHERE au.id IS NULL

UNION ALL

SELECT
    'fk_user_module_userId_to_user' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM user_module um
LEFT JOIN "user" u ON um."userId" = u."userId"
WHERE u."userId" IS NULL

UNION ALL

SELECT
    'fk_user_module_moduleCode_to_Module' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM user_module um
LEFT JOIN "Module" m ON um."moduleCode" = m."moduleCode"
WHERE m."moduleCode" IS NULL

UNION ALL

SELECT
    'fk_rights_moduleCode_to_Module' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM rights r
LEFT JOIN "Module" m ON r."moduleCode" = m."moduleCode"
WHERE m."moduleCode" IS NULL

UNION ALL

SELECT
    'fk_UserModule_Rights_userId_to_user' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
LEFT JOIN "user" u ON umr."userId" = u."userId"
WHERE u."userId" IS NULL

UNION ALL

SELECT
    'fk_UserModule_Rights_moduleCode_to_Module' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
LEFT JOIN "Module" m ON umr."moduleCode" = m."moduleCode"
WHERE m."moduleCode" IS NULL

UNION ALL

SELECT
    'fk_UserModule_Rights_rightCode_to_rights' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
LEFT JOIN rights r ON umr."rightCode" = r."rightCode"
WHERE r."rightCode" IS NULL

UNION ALL

SELECT
    'rbac_UserModule_Rights_matches_user_module' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
LEFT JOIN user_module um
       ON umr."userId" = um."userId"
      AND umr."moduleCode" = um."moduleCode"
WHERE um."userId" IS NULL

UNION ALL

SELECT
    'rbac_UserModule_Rights_moduleCode_matches_rights' AS check_name,
    count(*)::BIGINT AS violation_count,
    0::BIGINT AS expected_count,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
JOIN rights r ON umr."rightCode" = r."rightCode"
WHERE umr."moduleCode" <> r."moduleCode";

-- ============================================================================
-- 3. SEEDED DOMAIN & RBAC INVARIANT CHECKS
-- ============================================================================

SELECT
    'seeded_active_customers' AS check_name,
    count(*)::BIGINT AS actual_count,
    82::BIGINT AS expected_count,
    CASE WHEN count(*) = 82 THEN 'PASS' ELSE 'FAIL' END AS status
FROM customer
WHERE record_status = 'ACTIVE'

UNION ALL

SELECT
    'seeded_expected_modules' AS check_name,
    count(*)::BIGINT AS actual_count,
    4::BIGINT AS expected_count,
    CASE WHEN count(*) = 4 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "Module"
WHERE "moduleCode" IN ('Cust_Mod', 'Sales_Mod', 'Prod_Mod', 'Adm_Mod')

UNION ALL

SELECT
    'seeded_expected_rights' AS check_name,
    count(*)::BIGINT AS actual_count,
    9::BIGINT AS expected_count,
    CASE WHEN count(*) = 9 THEN 'PASS' ELSE 'FAIL' END AS status
FROM rights
WHERE "rightCode" IN (
    'CUST_VIEW', 'CUST_ADD', 'CUST_EDIT', 'CUST_DEL',
    'SALES_VIEW', 'SD_VIEW', 'PROD_VIEW', 'PRICE_VIEW', 'ADM_USER'
)

UNION ALL

SELECT
    'seeded_active_superadmins' AS check_name,
    count(*)::BIGINT AS actual_count,
    2::BIGINT AS expected_count,
    CASE WHEN count(*) = 2 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "user"
WHERE lower(email) IN ('jcesperanza@neu.edu.ph', 'superadmin.test@hopeinc.com')
  AND user_type = 'SUPERADMIN'
  AND record_status = 'ACTIVE'

UNION ALL

SELECT
    'seeded_superadmin_granted_rights' AS check_name,
    count(*)::BIGINT AS actual_count,
    18::BIGINT AS expected_count,
    CASE WHEN count(*) = 18 THEN 'PASS' ELSE 'FAIL' END AS status
FROM "UserModule_Rights" umr
JOIN "user" u ON umr."userId" = u."userId"
WHERE lower(u.email) IN ('jcesperanza@neu.edu.ph', 'superadmin.test@hopeinc.com')
  AND umr."hasRight" = 1;

-- ============================================================================
-- 4. FAIL-FAST ASSERTION BLOCK (RAISES EXCEPTION ON ANY MISMATCH OR ORPHAN)
-- ============================================================================

DO $$
DECLARE
    v_count    BIGINT;
    v_failures TEXT[] := ARRAY[]::TEXT[];
BEGIN
    PERFORM set_config('search_path', 'public, auth', true);

    -- 4.1 Exact seeded row counts across all 10 tables
    SELECT count(*) INTO v_count FROM customer;
    IF v_count <> 82 THEN
        v_failures := array_append(v_failures, format('customer count=%s (expected 82)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM sales;
    IF v_count <> 124 THEN
        v_failures := array_append(v_failures, format('sales count=%s (expected 124)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM product;
    IF v_count <> 57 THEN
        v_failures := array_append(v_failures, format('product count=%s (expected 57)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM "salesDetail";
    IF v_count <> 313 THEN
        v_failures := array_append(v_failures, format('"salesDetail" count=%s (expected 313)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM "priceHist";
    IF v_count <> 79 THEN
        v_failures := array_append(v_failures, format('"priceHist" count=%s (expected 79)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM "user";
    IF v_count <> 2 THEN
        v_failures := array_append(v_failures, format('"user" count=%s (expected 2)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM "Module";
    IF v_count <> 4 THEN
        v_failures := array_append(v_failures, format('"Module" count=%s (expected 4)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM user_module;
    IF v_count <> 8 THEN
        v_failures := array_append(v_failures, format('user_module count=%s (expected 8)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM rights;
    IF v_count <> 9 THEN
        v_failures := array_append(v_failures, format('rights count=%s (expected 9)', v_count));
    END IF;

    SELECT count(*) INTO v_count FROM "UserModule_Rights";
    IF v_count <> 18 THEN
        v_failures := array_append(v_failures, format('"UserModule_Rights" count=%s (expected 18)', v_count));
    END IF;

    -- 4.2 Foreign-key integrity checks (all 11 FKs + 2 RBAC consistency checks)
    SELECT count(*) INTO v_count
    FROM sales s
    LEFT JOIN customer c ON s."custNo" = c.custno
    WHERE s."custNo" IS NOT NULL
      AND c.custno IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_sales_custNo_to_customer violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "salesDetail" sd
    LEFT JOIN sales s ON sd."transNo" = s."transNo"
    WHERE s."transNo" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_salesDetail_transNo_to_sales violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "salesDetail" sd
    LEFT JOIN product p ON sd."prodCode" = p."prodCode"
    WHERE p."prodCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_salesDetail_prodCode_to_product violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "priceHist" ph
    LEFT JOIN product p ON ph."prodCode" = p."prodCode"
    WHERE p."prodCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_priceHist_prodCode_to_product violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "user" u
    LEFT JOIN auth.users au ON u."userId" = au.id
    WHERE au.id IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_user_userId_to_auth_users violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM user_module um
    LEFT JOIN "user" u ON um."userId" = u."userId"
    WHERE u."userId" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_user_module_userId_to_user violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM user_module um
    LEFT JOIN "Module" m ON um."moduleCode" = m."moduleCode"
    WHERE m."moduleCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_user_module_moduleCode_to_Module violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM rights r
    LEFT JOIN "Module" m ON r."moduleCode" = m."moduleCode"
    WHERE m."moduleCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_rights_moduleCode_to_Module violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    LEFT JOIN "user" u ON umr."userId" = u."userId"
    WHERE u."userId" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_UserModule_Rights_userId_to_user violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    LEFT JOIN "Module" m ON umr."moduleCode" = m."moduleCode"
    WHERE m."moduleCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_UserModule_Rights_moduleCode_to_Module violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    LEFT JOIN rights r ON umr."rightCode" = r."rightCode"
    WHERE r."rightCode" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('fk_UserModule_Rights_rightCode_to_rights violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    LEFT JOIN user_module um
           ON umr."userId" = um."userId"
          AND umr."moduleCode" = um."moduleCode"
    WHERE um."userId" IS NULL;
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('rbac_UserModule_Rights_matches_user_module violations=%s', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    JOIN rights r ON umr."rightCode" = r."rightCode"
    WHERE umr."moduleCode" <> r."moduleCode";
    IF v_count <> 0 THEN
        v_failures := array_append(v_failures, format('rbac_UserModule_Rights_moduleCode_matches_rights violations=%s', v_count));
    END IF;

    -- 4.3 Seeded domain & RBAC invariant checks
    SELECT count(*) INTO v_count
    FROM customer
    WHERE record_status = 'ACTIVE';
    IF v_count <> 82 THEN
        v_failures := array_append(v_failures, format('seeded_active_customers=%s (expected 82)', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "Module"
    WHERE "moduleCode" IN ('Cust_Mod', 'Sales_Mod', 'Prod_Mod', 'Adm_Mod');
    IF v_count <> 4 THEN
        v_failures := array_append(v_failures, format('seeded_expected_modules=%s (expected 4)', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM rights
    WHERE "rightCode" IN (
        'CUST_VIEW', 'CUST_ADD', 'CUST_EDIT', 'CUST_DEL',
        'SALES_VIEW', 'SD_VIEW', 'PROD_VIEW', 'PRICE_VIEW', 'ADM_USER'
    );
    IF v_count <> 9 THEN
        v_failures := array_append(v_failures, format('seeded_expected_rights=%s (expected 9)', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "user"
    WHERE lower(email) IN ('jcesperanza@neu.edu.ph', 'superadmin.test@hopeinc.com')
      AND user_type = 'SUPERADMIN'
      AND record_status = 'ACTIVE';
    IF v_count <> 2 THEN
        v_failures := array_append(v_failures, format('seeded_active_superadmins=%s (expected 2)', v_count));
    END IF;

    SELECT count(*) INTO v_count
    FROM "UserModule_Rights" umr
    JOIN "user" u ON umr."userId" = u."userId"
    WHERE lower(u.email) IN ('jcesperanza@neu.edu.ph', 'superadmin.test@hopeinc.com')
      AND umr."hasRight" = 1;
    IF v_count <> 18 THEN
        v_failures := array_append(v_failures, format('seeded_superadmin_granted_rights=%s (expected 18)', v_count));
    END IF;

    IF array_length(v_failures, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'Seed verification failed (% issue(s)): %',
            array_length(v_failures, 1),
            array_to_string(v_failures, '; ');
    END IF;

    RAISE NOTICE 'HOPE, INC. CMS seed verification passed: all 10 table counts, 11 FK checks, and RBAC invariants verified.';
END
$$;
