import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

/**
 * Responsive application shell combining Navbar, Sidebar, and main content area.
 */
export function AppShell({ children }) {
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleToggleMobileMenu = useCallback(() => {
    setIsMobileMenuOpen((prev) => !prev);
  }, []);

  const handleCloseMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Navbar
        isMobileMenuOpen={isMobileMenuOpen}
        onMenuToggle={handleToggleMobileMenu}
      />

      <div className="flex min-h-0 flex-1">
        <Sidebar isOpen={isMobileMenuOpen} onClose={handleCloseMobileMenu} />

        <main className="min-w-0 flex-1 p-4 sm:p-6">
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}

export default AppShell;
