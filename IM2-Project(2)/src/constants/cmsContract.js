export const TABLES = {
  CUSTOMER: 'customer',
  SALES: 'sales',
  SALES_DETAIL: 'salesDetail',
  PRODUCT: 'product',
  PRICE_HIST: 'priceHist',
  USER: 'user',
  MODULE: 'Module',
  USER_MODULE: 'user_module',
  RIGHTS: 'rights',
  USER_MODULE_RIGHTS: 'UserModule_Rights',
};

export const VIEWS = {
  PRODUCT_CURRENT_PRICE: 'product_current_price',
  CUSTOMER_SALES_SUMMARY: 'customer_sales_summary',
  PRODUCT_REVENUE: 'product_revenue',
};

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
  REPORTS_CUSTOMER_SALES: '/reports/customer-sales',
  REPORTS_TOP_CUSTOMERS: '/reports/top-customers',
  REPORTS_PRODUCT_REVENUE: '/reports/product-revenue',
};