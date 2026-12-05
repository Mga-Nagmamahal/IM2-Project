import { Navigate, Route, Routes } from 'react-router-dom';
import { ROUTES } from './constants/cmsContract';
import ProtectedRoute from './components/ProtectedRoute';
import BaseLayout from './components/BaseLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import CustomerListPage from './pages/CustomerListPage';
import CustomerDetailPage from './pages/CustomerDetailPage';
import SalesPage from './pages/SalesPage';
import ProductCataloguePage from './pages/ProductCataloguePage';
import DeletedCustomersPage from './pages/DeletedCustomersPage';
import AdminPage from './pages/AdminPage';
import CustomerSalesReportPage from './pages/CustomerSalesReportPage';
import TopCustomersReportPage from './pages/TopCustomersReportPage';
import ProductRevenuePage from './pages/ProductRevenuePage';

export default function App({ isAuthenticated = true }) {
  return (
    <Routes>
      <Route path={ROUTES.LOGIN} element={<LoginPage />} />
      <Route path={ROUTES.REGISTER} element={<RegisterPage />} />
      <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />

      <Route element={<ProtectedRoute isAuthenticated={isAuthenticated} />}>
        <Route element={<BaseLayout />}>
          <Route path={ROUTES.CUSTOMERS} element={<CustomerListPage />} />
          <Route path={ROUTES.CUSTOMER_DETAIL} element={<CustomerDetailPage />} />
          <Route path={ROUTES.SALES} element={<SalesPage />} />
          <Route path={ROUTES.PRODUCTS} element={<ProductCataloguePage />} />
          <Route
            path={ROUTES.DELETED_CUSTOMERS}
            element={<DeletedCustomersPage />}
          />
          <Route path={ROUTES.ADMIN} element={<AdminPage />} />
          <Route
            path={ROUTES.REPORTS_CUSTOMER_SALES}
            element={<CustomerSalesReportPage />}
          />
          <Route
            path={ROUTES.REPORTS_TOP_CUSTOMERS}
            element={<TopCustomersReportPage />}
          />
          <Route
            path={ROUTES.REPORTS_PRODUCT_REVENUE}
            element={<ProductRevenuePage />}
          />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to={ROUTES.CUSTOMERS} replace />} />
      <Route path="*" element={<Navigate to={ROUTES.CUSTOMERS} replace />} />
    </Routes>
  );
}
