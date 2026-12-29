import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  LayoutDashboard, Users, Store, BadgeCheck, Bike, UserCog, ShieldCheck, Tags,
  Package, CheckSquare, FileSpreadsheet, ShoppingBag, CreditCard, Percent, Wallet,
  Ticket, Image as ImageIcon, Star, MessageSquareWarning, BarChart3, Bell, Settings,
  History, LogOut, Menu, Moon, Sun, TrendingUp, Clock, CheckCircle2, XCircle,
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from 'recharts';
import { api, API_URL, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { BrandLogo, StatCard } from './components/UI';
import { SubAdminView, RolesView } from './pages/AccessControl';
import { CategoriesView, ProductsView, BulkImportView } from './pages/BulkImportAndCatalog';
import { CustomersView, VendorsView, OrdersView, FinanceView, GenericAdminView } from './pages/OpsAndFinance';
import { DeliveryPartnersView } from './pages/DeliveryManagement';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: null },
  { id: 'customers', label: 'Customers', icon: Users, perm: 'CUSTOMERS:VIEW' },
  { id: 'vendors', label: 'Vendors', icon: Store, perm: 'VENDORS:VIEW' },
  { id: 'vendor-approvals', label: 'Vendor Approvals', icon: BadgeCheck, perm: 'VENDOR_VERIFICATION:VIEW' },
  { id: 'delivery', label: 'Delivery Partners', icon: Bike, perm: 'DELIVERY_PARTNERS:VIEW' },
  { id: 'sub-admins', label: 'Sub-admin Management', icon: UserCog, perm: 'SUPER_ONLY' },
  { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck, perm: 'SUPER_ONLY' },
  { id: 'categories', label: 'Categories', icon: Tags, perm: 'CATEGORIES:VIEW' },
  { id: 'products', label: 'Products', icon: Package, perm: 'PRODUCTS:VIEW' },
  { id: 'product-approvals', label: 'Product Approvals', icon: CheckSquare, perm: 'PRODUCT_APPROVALS:VIEW' },
  { id: 'bulk-import', label: 'Bulk Import', icon: FileSpreadsheet, perm: 'PRODUCTS:ADD' },
  { id: 'orders', label: 'Orders', icon: ShoppingBag, perm: 'ORDERS:VIEW' },
  { id: 'payments', label: 'Payments', icon: CreditCard, perm: 'PAYMENTS:VIEW' },
  { id: 'commissions', label: 'Commissions', icon: Percent, perm: 'COMMISSIONS:VIEW' },
  { id: 'settlements', label: 'Settlements', icon: Wallet, perm: 'SETTLEMENTS:VIEW' },
  { id: 'coupons', label: 'Coupons', icon: Ticket, perm: 'COUPONS:VIEW' },
  { id: 'banners', label: 'Banners', icon: ImageIcon, perm: 'BANNERS:VIEW' },
  { id: 'reviews', label: 'Reviews', icon: Star, perm: 'REVIEWS:VIEW' },
  { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning, perm: 'COMPLAINTS:VIEW' },
  { id: 'reports', label: 'Reports', icon: BarChart3, perm: 'REPORTS:VIEW' },
  { id: 'notifications', label: 'Notifications', icon: Bell, perm: 'NOTIFICATIONS:VIEW' },
  { id: 'settings', label: 'Settings', icon: Settings, perm: 'SETTINGS:VIEW' },
  { id: 'audit', label: 'Audit Logs', icon: History, perm: 'AUDIT_LOGS:VIEW' },
];

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dark, setDark] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [loginForm, setLoginForm] = useState({ identifier: 'admin@rocketwheel.in', password: '' });
  const [loginErr, setLoginErr] = useState('');

  function notify(msg: string, type: 'ok' | 'err' = 'ok') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  async function bootstrap() {
    if (!getToken()) { setChecking(false); return; }
    try {
      const me = await api('/auth/me');
      if (me.role !== 'SUPER_ADMIN' && me.role !== 'SUB_ADMIN') {
        clearTokens();
        setUser(null);
      } else {
        setUser(me);
      }
    } catch {
      clearTokens();
    }
    setChecking(false);
  }
  useEffect(() => { bootstrap(); }, []);

  async function loadDashboard() {
    try { setStats(await api('/admin/dashboard')); } catch { /* ignore */ }
  }

  useEffect(() => {
    if (!user) return;
    loadDashboard();
    const socket = io(API_URL, { auth: { token: getToken() } });
    socket.on('admin:order_event', () => {
      loadDashboard();
      notify('Live order update received!');
    });
    socket.on('admin:escalation', (ev: any) => {
      notify(`Escalation Alert: ${ev.type} (${ev.subOrderNumber})`, 'err');
    });
    socket.on('admin:cash_deposit_submitted', (ev: any) => {
      notify(`New Cash Deposit Request: ${ev.partnerName} submitted ${formatINR(ev.amount)} (${ev.depositCode})`);
    });
    return () => { socket.disconnect(); };
  }, [user]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify(loginForm),
      });
      if (res.user.role !== 'SUPER_ADMIN' && res.user.role !== 'SUB_ADMIN') {
        setLoginErr('Only Super Admin or Sub-Admin accounts can access this console.');
        return;
      }
      setTokens(res.accessToken, res.refreshToken);
      const me = await api('/auth/me');
      setUser(me);
    } catch (err: any) {
      setLoginErr(err.message);
    }
  }

  function canAccess(perm: string | null) {
    if (!perm) return true;
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN' || user.permissions?.includes('*:*')) return true;
    if (perm === 'SUPER_ONLY') return false;
    const [mod] = perm.split(':');
    return user.permissions?.includes(perm) || user.permissions?.includes(`${mod}:MANAGE`);
  }

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F5F7FB]">
        <BrandLogo size="lg" />
        <p className="text-sm text-slate-500 animate-pulse">Loading RocketWheel Admin...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50 via-white to-pink-50 p-4">
        <form onSubmit={handleLogin} className="w-full max-w-md rw-card p-8 space-y-5 shadow-xl">
          <div className="text-center space-y-3">
            <BrandLogo size="lg" className="mx-auto" />
            <h1 className="text-2xl font-bold text-slate-900">Admin Control Center</h1>
            <p className="text-sm text-slate-500">Sign in as Super Admin or authorized Sub-Admin</p>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">{loginErr}</div>}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Email or Phone</label>
              <input className="rw-input mt-1" required value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-slate-500">Password</label>
              <input className="rw-input mt-1" type="password" required placeholder="••••••••" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="rw-btn-primary w-full py-3">Sign In to Dashboard</button>
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Seeded Accounts (for testing):</p>
            <p>Super Admin: <code>admin@rocketwheel.in</code> / <code>Admin@123</code></p>
            <p>Sub-Admin: <code>ops@rocketwheel.in</code> / <code>SubAdmin@123</code></p>
          </div>
        </form>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => canAccess(item.perm));

  return (
    <div className="min-h-screen flex bg-[#F5F7FB] dark:bg-slate-950">
      {/* Sidebar */}
      <aside className={`${sidebarOpen ? 'w-64' : 'w-20'} shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-all duration-200`}>
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center">
          <BrandLogo size={sidebarOpen ? 'md' : 'sm'} />
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActive(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-rwBlue text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-100 dark:border-slate-800">
          <button
            onClick={() => { clearTokens(); setUser(null); }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50"
          >
            <LogOut className="w-4 h-4" />
            {sidebarOpen && 'Sign Out'}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900 dark:text-white">RocketWheel Platform Console</h1>
              <p className="text-[11px] text-slate-500">{user.fullName} · <span className="text-rwPink font-semibold">{user.role}</span></p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a href={`${API_URL}/api/docs`} target="_blank" rel="noreferrer" className="rw-btn-ghost py-1.5 px-3 text-xs hidden sm:inline-flex">API Docs</a>
            <button onClick={() => setDark(!dark)} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
              {dark ? <Sun className="w-4 h-4 text-rwOrange" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto">
          {toast && (
            <div className={`fixed top-5 right-5 z-50 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg text-white ${toast.type === 'err' ? 'bg-rwPink' : 'bg-emerald-600'}`}>
              {toast.msg}
            </div>
          )}

          {active === 'dashboard' && stats && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Total Customers" value={stats.kpis.totalCustomers} icon={Users} accent="blue" />
                <StatCard label="Approved Vendors" value={`${stats.kpis.approvedVendors} / ${stats.kpis.totalVendors}`} sub={`${stats.kpis.pendingVendors} pending approval`} icon={Store} accent="pink" />
                <StatCard label="Active Riders" value={`${stats.kpis.activeDeliveryPartners} / ${stats.kpis.totalDeliveryPartners}`} icon={Bike} accent="orange" />
                <StatCard label="Platform Revenue" value={formatINR(stats.kpis.totalRevenue)} sub={`Commission: ${formatINR(stats.kpis.totalCommission)}`} icon={TrendingUp} accent="emerald" />
                <StatCard label="Total Orders" value={stats.kpis.totalOrders} sub={`Today: ${stats.kpis.todayOrders}`} icon={ShoppingBag} accent="blue" />
                <StatCard label="Completed Orders" value={stats.kpis.completedOrders} icon={CheckCircle2} accent="emerald" />
                <StatCard label="Cancelled Orders" value={stats.kpis.cancelledOrders} icon={XCircle} accent="pink" />
                <StatCard label="Pending Settlements" value={formatINR(stats.kpis.pendingSettlementsAmount)} sub={`${stats.kpis.pendingSettlementsCount} payouts`} icon={Clock} accent="orange" />
              </div>

              <div className="grid lg:grid-cols-2 gap-5">
                <div className="rw-card p-5">
                  <h3 className="font-bold text-sm mb-4">Daily Orders & Revenue (Last 7 Days)</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats.charts.dailyOrders}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" fontSize={12} />
                        <YAxis fontSize={12} />
                        <Tooltip />
                        <Area type="monotone" dataKey="revenue" stroke="#2525D9" fill="#2525D9" fillOpacity={0.12} name="Revenue (₹)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="rw-card p-5">
                  <h3 className="font-bold text-sm mb-4">Category Catalog Distribution</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.charts.categoryPerformance}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" fontSize={10} />
                        <YAxis fontSize={12} />
                        <Tooltip />
                        <Bar dataKey="products" fill="#F00062" radius={[6, 6, 0, 0]} name="Products" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {active === 'customers' && <CustomersView notify={notify} />}
          {active === 'vendors' && <VendorsView notify={notify} />}
          {active === 'vendor-approvals' && <VendorsView approvalsOnly notify={notify} />}
          {active === 'delivery' && <DeliveryPartnersView notify={notify} />}
          {active === 'sub-admins' && <SubAdminView notify={notify} />}
          {active === 'roles' && <RolesView notify={notify} />}
          {active === 'categories' && <CategoriesView notify={notify} />}
          {active === 'products' && <ProductsView notify={notify} />}
          {active === 'product-approvals' && <ProductsView approvalsOnly notify={notify} />}
          {active === 'bulk-import' && <BulkImportView notify={notify} />}
          {active === 'orders' && <OrdersView notify={notify} />}
          {active === 'payments' && <FinanceView tab="payments" notify={notify} />}
          {active === 'commissions' && <FinanceView tab="commissions" notify={notify} />}
          {active === 'settlements' && <FinanceView tab="settlements" notify={notify} />}
          {['coupons', 'banners', 'reviews', 'complaints', 'reports', 'notifications', 'settings', 'audit'].includes(active) && (
            <GenericAdminView section={active} notify={notify} />
          )}
        </main>
      </div>
    </div>
  );
}
