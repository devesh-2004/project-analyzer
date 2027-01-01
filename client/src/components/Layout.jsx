import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  Terminal,
} from "lucide-react";
import { useAuthStore } from "../store/authStore.js";
import { WakingServerBanner } from "./WakingServerBanner.jsx";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/history", label: "History", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const location = useLocation();
  const isWideRoute = location.pathname.startsWith("/interview/");

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white flex flex-col md:flex-row">
      {/* Mobile Header */}
      <header className="no-print md:hidden h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-30">
        <Link to="/dashboard" className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-lg bg-teal-600 text-white flex items-center justify-center">
            <Terminal className="h-4 w-4" />
          </span>
          <span className="font-semibold text-slate-900 tracking-tight">GitViva</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`no-print ${
          mobileOpen ? "block" : "hidden"
        } md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200 z-20`}
      >
        <div className="h-16 px-5 border-b border-slate-200 hidden md:flex items-center gap-2.5">
          <span className="h-8 w-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-sm">
            <Terminal className="h-4 w-4" />
          </span>
          <div>
            <span className="font-semibold text-slate-900 tracking-tight block leading-none">
              GitViva
            </span>
            <span className="text-[11px] text-slate-500">AI Codebase Viva</span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-teal-50 text-teal-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 px-1">
            <div className="h-8 w-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold shrink-0">
              {user?.name?.charAt(0)?.toUpperCase() || "U"}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{user?.name}</p>
              <p className="text-xs text-slate-500 truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
          <p className="text-[11px] text-slate-400 text-center pt-1">
            Free &amp; Open • Powered by Gemini Free Tier
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 print:pl-0">
        <div
          className={`${
            isWideRoute ? "max-w-7xl" : "max-w-5xl"
          } mx-auto px-4 sm:px-6 lg:px-8 py-8 print:max-w-none print:px-0 print:py-0`}
        >
          <div className="no-print">
            <WakingServerBanner />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
