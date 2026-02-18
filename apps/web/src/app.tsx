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
      <div className="min-h-screen flex flex-col pb-16 bottom-safe gradient-hero">
        <header className="px-4 py-3 flex items-center gap-3 sticky top-0 z-30 header-blur border-b border-slate-200/60">
          <AppIcon size="sm" className="shrink-0" />
          <div className="flex flex-col min-w-0">
            <h1 className="text-lg font-semibold tracking-tight truncate flex items-baseline gap-1.5">
              <span className="truncate">IdeaHub Lunch</span>
              <sup className="shrink-0 rounded border border-slate-300 bg-slate-100 px-1 py-0 text-[9px] font-bold leading-none text-slate-700 align-top">v 2.0</sup>
            </h1>
            {user && <p className="text-[11px] text-slate-500">{dateStr}</p>}
          </div>
          <div className="ml-auto flex gap-2">
            {user && (
              <button
                onClick={() => window.location.reload()}
                className="px-2 py-1 rounded bg-indigo-600 text-white text-[11px] tap inline-flex items-center gap-0.5 sm:gap-1.5"
                aria-label="Refresh"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
            {user && (
              <button onClick={() => signOutUser()} className="px-2 py-1 rounded bg-slate-700 text-white text-[11px] tap inline-flex items-center gap-1.5">
                <LogOutIcon className="h-3.5 w-3.5" /> Logout
              </button>
            )}
          </div>
        </header>
        <main className="flex-1 app-container w-full pb-4">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/manager" element={<RequireRole allow={['manager','admin']}><ManagerPage /></RequireRole>} />
            <Route path="/admin" element={<RequireRole allow={['admin']}><AdminPage /></RequireRole>} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/ledger" element={<LedgerPage />} />
          </Routes>
        </main>
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/90 backdrop-blur border-t border-slate-200 flex justify-around text-[10px] font-medium">
          {([
            { to:'/', label:'Home', icon:<Home className="h-4 w-4" />, show:true },
            { to:'/manager', label:'Mgr', icon:<Settings2 className="h-4 w-4" />, show: !!user && (role==='manager' || role==='admin') },
            { to:'/admin', label:'Admin', icon:<Shield className="h-4 w-4" />, show: !!user && role==='admin' },
            { to:'/history', label:'History', icon:<HistoryIcon className="h-4 w-4" />, show: !!user },
            { to:'/ledger', label:'Ledger', icon:<Wallet className="h-4 w-4" />, show: !!user }
          ] as const).filter(i => i.show).map(i => (
      <NavLink key={i.to} to={i.to} end className={({isActive})=>`flex flex-col items-center justify-center gap-0.5 py-2.5 w-full tap ${isActive? 'text-emerald-600':'text-slate-500'}`}>
              {i.icon}
              <span>{i.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </BrowserRouter>
  );
};
