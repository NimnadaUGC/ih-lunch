import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { Home, Settings2, History as HistoryIcon, Wallet, Shield, RotateCw, LogOut as LogOutIcon } from 'lucide-react';
import { HomePage } from './pages/Home';
import { ManagerPage } from './pages/Manager';
import { AdminPage } from './pages/Admin';
import { HistoryPage } from './pages/History';
import { LedgerPage } from './pages/Ledger';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import { useAuthRole } from './lib/auth';
import AppIcon from './components/ui/AppIcon';
import { Button } from './components/ui/Button';

const RequireRole: React.FC<{ allow: ('manager'|'admin')[], children: React.ReactNode }> = ({ allow, children }) => {
  const user = auth.currentUser; // simple access; for more reactive, could lift into context
  const { role } = useAuthRole(user as any);
  if (!user) return <div className="p-6 text-sm">Sign in first.</div>;
  if (!role) return <div className="p-6 text-sm">Access denied.</div>;
  if (role === 'admin') return <>{children}</>; // admin always allowed
  const elevated = role === 'manager' ? 'manager' : null;
  if (!elevated || allow.indexOf(elevated) === -1) return <div className="p-6 text-sm">Access denied.</div>;
  return <>{children}</>;
};

export const App: React.FC = () => {
  const [user, setUser] = useState(()=> auth.currentUser);
  const { role, refreshRole } = useAuthRole(user as any);
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(u => { setUser(u); });
    return () => unsub();
  }, []);
  const dateStr = React.useMemo(() => new Date().toLocaleDateString(undefined, { weekday:'long', day:'2-digit', month:'short', year:'numeric' }), []);
  const routerFuture = React.useMemo(() => ({ v7_startTransition: true, v7_relativeSplatPath: true }), []);
  return (
    <BrowserRouter future={routerFuture as any}>
      <div className="relative min-h-screen flex flex-col pb-28 isolate gradient-hero">
        <header className="sticky top-0 z-40 pt-[calc(env(safe-area-inset-top)+1.1rem)] pb-5">
          <div className="app-container">
            <div className="glass-toolbar flex items-center gap-4">
              <AppIcon size="sm" className="shrink-0 drop-shadow" />
              <div className="flex flex-col min-w-0">
                <h1 className="text-lg font-semibold tracking-tight truncate text-white">IdeaHub Lunch</h1>
                {user && <p className="text-[11px] text-slate-200/80">{dateStr}</p>}
              </div>
              <div className="ml-auto flex gap-2">
                {user && (
                  <Button
                    onClick={() => window.location.reload()}
                    size="sm"
                    variant="secondary"
                    iconLeft={<RotateCw className="h-3.5 w-3.5" />}
                  >
                    Refresh
                  </Button>
                )}
                {user && (
                  <Button
                    onClick={() => signOutUser()}
                    size="sm"
                    variant="danger"
                    iconLeft={<LogOutIcon className="h-3.5 w-3.5" />}
                  >
                    Logout
                  </Button>
                )}
              </div>
            </div>
          </div>
        </header>
        <main className="flex-1 w-full pt-3 pb-10">
          <div className="app-container">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/manager" element={<RequireRole allow={['manager','admin']}><ManagerPage /></RequireRole>} />
            <Route path="/admin" element={<RequireRole allow={['admin']}><AdminPage /></RequireRole>} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/ledger" element={<LedgerPage />} />
          </Routes>
          </div>
        </main>
        <nav className="fixed inset-x-0 bottom-4 z-50 pointer-events-none">
          <div className="app-container">
            <div
              className="floating-nav pointer-events-auto animate-floaty"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)' }}
            >
          {([
            { to:'/', label:'Home', icon:<Home className="h-4 w-4" />, show:true },
            { to:'/manager', label:'Mgr', icon:<Settings2 className="h-4 w-4" />, show: !!user && (role==='manager' || role==='admin') },
            { to:'/admin', label:'Admin', icon:<Shield className="h-4 w-4" />, show: !!user && role==='admin' },
            { to:'/history', label:'History', icon:<HistoryIcon className="h-4 w-4" />, show: !!user },
            { to:'/ledger', label:'Ledger', icon:<Wallet className="h-4 w-4" />, show: !!user }
          ] as const).filter(i => i.show).map(i => (
      <NavLink
                key={i.to}
                to={i.to}
                end
                className={({isActive})=>
                  `flex flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-2 text-[11px] font-medium transition duration-300 ease-liquid tap ${
                    isActive
                      ? 'bg-white/18 text-white shadow-glow border border-white/25'
                      : 'text-slate-200/70 border border-transparent hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white/90 shadow-inner">
                  {i.icon}
                </span>
                <span className="tracking-wide uppercase">{i.label}</span>
            </NavLink>
          ))}
            </div>
          </div>
        </nav>
      </div>
    </BrowserRouter>
  );
};
