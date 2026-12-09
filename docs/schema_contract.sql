-- ============================================================================
-- HOPE, INC. CMS — EXACT DATABASE CONTRACT
-- 10 HopeDB Core Tables + audit_log + 10 <table>_active Views + 5 OAuth RBAC Tables
-- Matches HopeDB_audit.sql.txt 100% with lowercase PostgreSQL identifiers.
-- ============================================================================

-- 1. HOPEDB CORE DOMAIN TABLES (10)
--    Each table also carries:
--      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
--      stamp      VARCHAR(60)
--    Plus triggers: trg_check_children, trg_set_stamp, trg_block_hard_delete,
--    trg_audit_log, and corresponding <table>_active view (WHERE NOT is_deleted).

CREATE TABLE IF NOT EXISTS employee (
    empno     VARCHAR(5) NOT NULL PRIMARY KEY,
    lastname  VARCHAR(15),
    firstname VARCHAR(15),
    gender    CHAR(1) CONSTRAINT gender_ck CHECK (gender IN ('M', 'F')),
    birthdate DATE,
    hiredate  DATE,
    sepdate   DATE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS department (
    deptcode  VARCHAR(3) NOT NULL PRIMARY KEY,
    deptname  VARCHAR(20),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS job (
    jobcode   VARCHAR(4) NOT NULL PRIMARY KEY,
    jobdesc   VARCHAR(20),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS jobhistory (
    empno     VARCHAR(5) NOT NULL REFERENCES employee(empno),
    jobcode   VARCHAR(4) NOT NULL REFERENCES job(jobcode),
    effdate   DATE NOT NULL,
    salary    DECIMAL(10,2) CONSTRAINT salary_ck CHECK (salary >= 0.0),
    deptcode  VARCHAR(4) REFERENCES department(deptcode),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60),
    PRIMARY KEY (empno, jobcode, effdate)
);

CREATE TABLE IF NOT EXISTS customer (
    custno    VARCHAR(5) NOT NULL PRIMARY KEY,
    custname  VARCHAR(20),
    address   VARCHAR(50),
    payterm   VARCHAR(3) CONSTRAINT pay_ck CHECK (payterm IN ('COD', '30D', '45D')),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS sales (
    transno   VARCHAR(8) NOT NULL PRIMARY KEY,
    salesdate DATE,
    custno    VARCHAR(5) REFERENCES customer(custno),
    empno     VARCHAR(5) REFERENCES employee(empno),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS product (
    prodcode    VARCHAR(6) NOT NULL PRIMARY KEY,
    description VARCHAR(30),
    unit        VARCHAR(3) CONSTRAINT unit_ck CHECK (unit IN ('pc', 'ea', 'mtr', 'pkg', 'ltr')),
    is_deleted  BOOLEAN NOT NULL DEFAULT FALSE,
    stamp       VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS salesdetail (
    transno   VARCHAR(8) NOT NULL REFERENCES sales(transno),
    prodcode  VARCHAR(6) NOT NULL REFERENCES product(prodcode),
    quantity  DECIMAL(10,2) CONSTRAINT quantity_ck CHECK (quantity >= 0.0),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60),
    PRIMARY KEY (transno, prodcode)
);

CREATE TABLE IF NOT EXISTS payment (
    orno      VARCHAR(8) NOT NULL PRIMARY KEY,
    paydate   DATE,
    amount    DECIMAL(10,2),
    transno   VARCHAR(8) REFERENCES sales(transno),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS pricehist (
    effdate   DATE NOT NULL,
    prodcode  VARCHAR(6) NOT NULL REFERENCES product(prodcode),
    unitprice DECIMAL(10,2) CONSTRAINT unitP_ck CHECK (unitprice > 0),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    stamp     VARCHAR(60),
    PRIMARY KEY (effdate, prodcode)
);

-- 2. CENTRAL APPEND-ONLY AUDIT TABLE (1)
CREATE TABLE IF NOT EXISTS audit_log (
    audit_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_name VARCHAR(30) NOT NULL,
    action     VARCHAR(7)  NOT NULL CHECK (action IN ('ADD', 'EDIT', 'DELETE', 'RESTORE')),
    record_key VARCHAR(60),
    old_values JSONB,
    new_values JSONB,
    action_by  VARCHAR(50) NOT NULL,
    action_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. ACTIVE VIEWS (10) & REPORTING VIEWS (2+)
--    employee_active, department_active, job_active, jobhistory_active,
--    customer_active, sales_active, salesdetail_active, product_active,
--    payment_active, pricehist_active,
--    product_current_price, customer_sales_summary

-- 4. OAUTH RBAC USER-ROLE MAPPING TABLES (5)
CREATE TABLE IF NOT EXISTS "user" (
    "userId"      UUID NOT NULL PRIMARY KEY REFERENCES auth.users(id),
    "firstName"   VARCHAR(50),
    "lastName"    VARCHAR(50),
    username      VARCHAR(50) UNIQUE,
    email         VARCHAR(100) UNIQUE,
    user_type     VARCHAR(15) NOT NULL DEFAULT 'USER' CHECK (user_type IN ('USER', 'ADMIN', 'SUPERADMIN')),
    record_status VARCHAR(10) NOT NULL DEFAULT 'INACTIVE' CHECK (record_status IN ('ACTIVE', 'INACTIVE')),
    stamp         VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS "Module" (
    "moduleCode" VARCHAR(15) NOT NULL PRIMARY KEY,
    "moduleName" VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS user_module (
    "userId"     UUID NOT NULL REFERENCES "user"("userId"),
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode"),
    PRIMARY KEY ("userId", "moduleCode")
);

CREATE TABLE IF NOT EXISTS rights (
    "rightCode"  VARCHAR(15) NOT NULL PRIMARY KEY,
    "rightName"  VARCHAR(50) NOT NULL,
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode")
);

CREATE TABLE IF NOT EXISTS "UserModule_Rights" (
    "userId"     UUID NOT NULL REFERENCES "user"("userId"),
    "moduleCode" VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode"),
    "rightCode"  VARCHAR(15) NOT NULL REFERENCES rights("rightCode"),
    "hasRight"   INT NOT NULL DEFAULT 0 CHECK ("hasRight" IN (0, 1)),
    PRIMARY KEY ("userId", "moduleCode", "rightCode")
);
