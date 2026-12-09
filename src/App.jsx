import { Navigate, Route, Routes } from 'react-router-dom';
import { RIGHTS, ROUTES, USER_TYPES } from './constants/cmsContract';
import ErrorBoundary from './components/ErrorBoundary';
import ProtectedRoute from './components/ProtectedRoute';
import RightGate from './components/RightGate';
import AppShell from './components/AppShell';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import LandingPage from './pages/LandingPage';
import CustomerListPage from './pages/CustomerListPage';
import CustomerDetailPage from './pages/CustomerDetailPage';
import SalesPage from './pages/SalesPage';
import ProductCataloguePage from './pages/ProductCataloguePage';
import DeletedCustomersPage from './pages/DeletedCustomersPage';
import AdminPage from './pages/AdminPage';
import AuditLogPage from './pages/AuditLogPage';
import CustomerSalesReportPage from './pages/CustomerSalesReportPage';
import TopCustomersReportPage from './pages/TopCustomersReportPage';
import ProductRevenueReportPage from './pages/ProductRevenueReportPage';

const DELETED_CUSTOMERS_ALLOWED_ROLES = [
  USER_TYPES.ADMIN,
  USER_TYPES.SUPERADMIN,
];

export default function App({ isAuthenticated } = {}) {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={ROUTES.REGISTER} element={<RegisterPage />} />
        <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />

        <Route element={<ProtectedRoute isAuthenticated={isAuthenticated} />}>
          <Route element={<AppShell />}>
            <Route
              path={ROUTES.CUSTOMERS}
              element={
                <RightGate rightCode={RIGHTS.CUST_VIEW}>
                  <CustomerListPage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.CUSTOMER_DETAIL}
              element={
                <RightGate rightCode={RIGHTS.CUST_VIEW}>
                  <CustomerDetailPage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.SALES}
              element={
                <RightGate rightCode={RIGHTS.SALES_VIEW}>
                  <SalesPage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.PRODUCTS}
              element={
                <RightGate rightCode={RIGHTS.PROD_VIEW}>
                  <ProductCataloguePage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.DELETED_CUSTOMERS}
              element={
                <ProtectedRoute
                  isAuthenticated={isAuthenticated}
                  allowedRoles={DELETED_CUSTOMERS_ALLOWED_ROLES}
                  redirectTo={ROUTES.CUSTOMERS}
                  roleRedirectTo={ROUTES.CUSTOMERS}
                >
                  <DeletedCustomersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path={ROUTES.ADMIN}
              element={
                <ProtectedRoute
                  isAuthenticated={isAuthenticated}
                  requiredRight={RIGHTS.ADM_USER}
                  redirectTo={ROUTES.LOGIN}
                  rightRedirectTo={ROUTES.CUSTOMERS}
                >
                  <RightGate
                    rightCode={RIGHTS.ADM_USER}
                    redirectTo={ROUTES.CUSTOMERS}
                  >
                    <AdminPage />
                  </RightGate>
                </ProtectedRoute>
              }
            />
            <Route
              path={ROUTES.AUDIT_LOG}
              element={
                <ProtectedRoute
                  isAuthenticated={isAuthenticated}
                  requiredRight={RIGHTS.ADM_USER}
                  redirectTo={ROUTES.LOGIN}
                  rightRedirectTo={ROUTES.CUSTOMERS}
                >
                  <RightGate
                    rightCode={RIGHTS.ADM_USER}
                    redirectTo={ROUTES.CUSTOMERS}
                  >
                    <AuditLogPage />
                  </RightGate>
                </ProtectedRoute>
              }
            />
            <Route
              path={ROUTES.REPORTS_CUSTOMER_SALES}
              element={
                <RightGate rightCode={RIGHTS.SALES_VIEW}>
                  <CustomerSalesReportPage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.REPORTS_TOP_CUSTOMERS}
              element={
                <RightGate rightCode={RIGHTS.SALES_VIEW}>
                  <TopCustomersReportPage />
                </RightGate>
              }
            />
            <Route
              path={ROUTES.REPORTS_PRODUCT_REVENUE}
              element={
                <RightGate rightCode={RIGHTS.SALES_VIEW}>
                  <ProductRevenueReportPage />
                </RightGate>
              }
            />
          </Route>
        </Route>

        <Route path="/" element={<LandingPage />} />
        <Route path="*" element={<Navigate to={ROUTES.CUSTOMERS} replace />} />
      </Routes>
    </ErrorBoundary>
  );
}
