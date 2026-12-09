export const TABLES = {
  EMPLOYEE: 'employee',
  DEPARTMENT: 'department',
  JOB: 'job',
  JOB_HISTORY: 'jobhistory',
  CUSTOMER: 'customer',
  SALES: 'sales',
  SALES_DETAIL: 'salesdetail',
  PRODUCT: 'product',
  PAYMENT: 'payment',
  PRICE_HIST: 'pricehist',
  AUDIT_LOG: 'audit_log',
  USER: 'user',
  MODULE: 'Module',
  USER_MODULE: 'user_module',
  RIGHTS: 'rights',
  USER_MODULE_RIGHTS: 'UserModule_Rights',
};

export const VIEWS = {
  EMPLOYEE_ACTIVE: 'employee_active',
  DEPARTMENT_ACTIVE: 'department_active',
  JOB_ACTIVE: 'job_active',
  JOB_HISTORY_ACTIVE: 'jobhistory_active',
  CUSTOMER_ACTIVE: 'customer_active',
  SALES_ACTIVE: 'sales_active',
  SALES_DETAIL_ACTIVE: 'salesdetail_active',
  PRODUCT_ACTIVE: 'product_active',
  PAYMENT_ACTIVE: 'payment_active',
  PRICE_HIST_ACTIVE: 'pricehist_active',
  PRODUCT_CURRENT_PRICE: 'product_current_price',
  CUSTOMER_SALES_SUMMARY: 'customer_sales_summary',
  PRODUCT_REVENUE: 'product_revenue',
};

export const RPCS = {
  CREATE_CUSTOMER: 'rpc_create_customer',
  UPDATE_CUSTOMER: 'rpc_update_customer',
  SOFT_DELETE_CUSTOMER: 'rpc_soft_delete_customer',
  RESTORE_CUSTOMER: 'rpc_restore_customer',
};

export const AUDIT_ACTIONS = {
  ADD: 'ADD',
  EDIT: 'EDIT',
  DELETE: 'DELETE',
  RESTORE: 'RESTORE',
};

export const HOPE_TABLES = [
  TABLES.EMPLOYEE,
  TABLES.DEPARTMENT,
  TABLES.JOB,
  TABLES.JOB_HISTORY,
  TABLES.CUSTOMER,
  TABLES.SALES,
  TABLES.SALES_DETAIL,
  TABLES.PRODUCT,
  TABLES.PAYMENT,
  TABLES.PRICE_HIST,
];

export const MODULES = {
  CUST: 'Cust_Mod',
  SALES: 'Sales_Mod',
  PROD: 'Prod_Mod',
  ADM: 'Adm_Mod',
};

export const RIGHTS = {
  CUST_VIEW: 'CUST_VIEW',
  CUST_ADD: 'CUST_ADD',
  CUST_EDIT: 'CUST_EDIT',
  CUST_DEL: 'CUST_DEL',
  SALES_VIEW: 'SALES_VIEW',
  SD_VIEW: 'SD_VIEW',
  PROD_VIEW: 'PROD_VIEW',
  PRICE_VIEW: 'PRICE_VIEW',
  ADM_USER: 'ADM_USER',
};

export const USER_TYPES = {
  USER: 'USER',
  ADMIN: 'ADMIN',
  SUPERADMIN: 'SUPERADMIN',
};

// Used exclusively by the OAuth RBAC "user" account-activation table.
export const RECORD_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
};

export const PAY_TERMS = ['COD', '30D', '45D'];

export const ROUTES = {
  LOGIN: '/login',
  REGISTER: '/register',
  AUTH_CALLBACK: '/auth/callback',
  CUSTOMERS: '/customers',
  CUSTOMER_DETAIL: '/customers/:custno',
  SALES: '/sales',
  PRODUCTS: '/products',
  DELETED_CUSTOMERS: '/deleted-customers',
  ADMIN: '/admin',
  AUDIT_LOG: '/audit-log',
  REPORTS_CUSTOMER_SALES: '/reports/customer-sales',
  REPORTS_TOP_CUSTOMERS: '/reports/top-customers',
  REPORTS_PRODUCT_REVENUE: '/reports/product-revenue',
};
