-- ============================================================================
-- HOPE, INC. CMS — EXACT DATABASE CONTRACT (10 TABLES + 3 VIEWS + TRIGGER)
-- ============================================================================

-- 1. DOMAIN TABLES (5)
CREATE TABLE IF NOT EXISTS customer (
    custno VARCHAR(5) NOT NULL PRIMARY KEY,
    custname VARCHAR(20),
    address VARCHAR(50),
    payterm VARCHAR(3) CONSTRAINT pay_ck CHECK (payterm IN ('COD', '30D', '45D')),
    record_status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (record_status IN ('ACTIVE', 'INACTIVE')),
    stamp VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS sales (
    "transNo" VARCHAR(8) NOT NULL PRIMARY KEY,
    "salesDate" DATE,
    "custNo" VARCHAR(5) REFERENCES customer(custno),
    "empNo" VARCHAR(5)
);

CREATE TABLE IF NOT EXISTS product (
    "prodCode" VARCHAR(6) NOT NULL PRIMARY KEY,
    description VARCHAR(30),
    unit VARCHAR(3) CONSTRAINT unit_ck CHECK (unit IN ('pc', 'ea', 'mtr', 'pkg', 'ltr'))
);

CREATE TABLE IF NOT EXISTS "salesDetail" (
    "transNo" VARCHAR(8) NOT NULL REFERENCES sales("transNo"),
    "prodCode" VARCHAR(6) NOT NULL REFERENCES product("prodCode"),
    quantity DECIMAL(10,2) CONSTRAINT quantity_ck CHECK (quantity >= 0.0),
    PRIMARY KEY ("transNo", "prodCode")
);

CREATE TABLE IF NOT EXISTS "priceHist" (
    "effDate" DATE NOT NULL,
    "prodCode" VARCHAR(6) NOT NULL REFERENCES product("prodCode"),
    "unitPrice" DECIMAL(10,2) CONSTRAINT unitP_ck CHECK ("unitPrice" > 0),
    PRIMARY KEY ("effDate", "prodCode")
);

-- 2. RIGHTS & AUTH TABLES (5)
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