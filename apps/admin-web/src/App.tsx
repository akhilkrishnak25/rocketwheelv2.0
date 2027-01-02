import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  LayoutDashboard, Users, Store, BadgeCheck, Bike, UserCog, ShieldCheck, Tags,
  Package, CheckSquare, FileSpreadsheet, ShoppingBag, CreditCard, Percent, Wallet,
  Ticket, Image as ImageIcon, Star, MessageSquareWarning, BarChart3, Bell, Settings,
  History, LogOut, Menu, Moon, Sun, TrendingUp, Clock, CheckCircle2, XCircle,
  Search, X, Truck, PackageCheck, ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from 'recharts';
import { api, API_URL, clearTokens, formatINR, getToken, setTokens } from './lib/api';
import { BrandLogo, StatCard, StatusBadge } from './components/UI';
import { SubAdminView, RolesView } from './pages/AccessControl';
import { BulkImportView } from './pages/BulkImportAndCatalog';
import { FinanceView, GenericAdminView } from './pages/OpsAndFinance';
import { CustomersModule } from './pages/CustomersModule';
import { OrdersModule } from './pages/OrdersModule';
import { VendorsModule, DeliveryPartnersModule } from './pages/VendorsAndDeliveryModules';
import { CategoriesModule } from './pages/CategoriesModule';
import { ProductsModule } from './pages/ProductsModule';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: null },
      { id: 'reports', label: 'Reports', icon: BarChart3, perm: 'REPORTS:VIEW' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'orders', label: 'Orders', icon: ShoppingBag, perm: 'ORDERS:VIEW' },
      { id: 'customers', label: 'Customers', icon: Users, perm: 'CUSTOMERS:VIEW' },
      { id: 'vendors', label: 'Vendors', icon: Store, perm: 'VENDORS:VIEW' },
      { id: 'vendor-approvals', label: 'Vendor Approvals', icon: BadgeCheck, perm: 'VENDOR_VERIFICATION:VIEW' },
      { id: 'delivery', label: 'Delivery Partners', icon: Bike, perm: 'DELIVERY_PARTNERS:VIEW' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { id: 'categories', label: 'Categories', icon: Tags, perm: 'CATEGORIES:VIEW' },
      { id: 'products', label: 'Products', icon: Package, perm: 'PRODUCTS:VIEW' },
      { id: 'product-approvals', label: 'Product Approvals', icon: CheckSquare, perm: 'PRODUCT_APPROVALS:VIEW' },
      { id: 'bulk-import', label: 'Bulk Import', icon: FileSpreadsheet, perm: 'PRODUCTS:ADD' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { id: 'payments', label: 'Payments', icon: CreditCard, perm: 'PAYMENTS:VIEW' },
      { id: 'commissions', label: 'Commissions', icon: Percent, perm: 'COMMISSIONS:VIEW' },
      { id: 'settlements', label: 'Settlements', icon: Wallet, perm: 'SETTLEMENTS:VIEW' },
    ],
  },
  {
    label: 'Growth & Support',
    items: [
      { id: 'coupons', label: 'Coupons', icon: Ticket, perm: 'COUPONS:VIEW' },
      { id: 'banners', label: 'Banners', icon: ImageIcon, perm: 'BANNERS:VIEW' },
      { id: 'reviews', label: 'Reviews', icon: Star, perm: 'REVIEWS:VIEW' },
      { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning, perm: 'COMPLAINTS:VIEW' },
      { id: 'notifications', label: 'Notifications', icon: Bell, perm: 'NOTIFICATIONS:VIEW' },
    ],
  },
  {
    label: 'System & Access',
    items: [
      { id: 'sub-admins', label: 'Sub-admin Management', icon: UserCog, perm: 'SUPER_ONLY' },
      { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck, perm: 'SUPER_ONLY' },
      { id: 'settings', label: 'Settings', icon: Settings, perm: 'SETTINGS:VIEW' },
      { id: 'audit', label: 'Audit Logs', icon: History, perm: 'AUDIT_LOGS:VIEW' },
    ],
  },
];

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [navQuery, setNavQuery] = useState('');
  const [dashCustomerQ, setDashCustomerQ] = useState('');
  const [customerInitialQ, setCustomerInitialQ] = useState('');
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [orderRefreshKey, setOrderRefreshKey] = useState(0);
  const [dark, setDark] = useState(() => localStorage.getItem('rw_admin_theme') === 'dark');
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
    localStorage.setItem('rw_admin_theme', dark ? 'dark' : 'light');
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
      setOrderRefreshKey((k) => k + 1);
      notify('Live order event received!');
    });
    socket.on('admin:escalation', (ev: any) => { notify(`Escalation Alert: ${ev.type} (${ev.subOrderNumber})`, 'err'); });
    return () => { socket.disconnect(); };
  }, [user]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.user.role !== 'SUPER_ADMIN' && res.user.role !== 'SUB_ADMIN') {
        setLoginErr('Only Super Admin or Sub-Admin accounts can access this console.');
        return;
      }
      setTokens(res.accessToken, res.refreshToken);
      setUser(await api('/auth/me'));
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

  function openOrderDrawer(vendorOrderId: string) {
    setFocusOrderId(vendorOrderId);
    setActive('orders');
  }

  function runDashCustomerSearch(e: React.FormEvent) {
    e.preventDefault();
    setCustomerInitialQ(dashCustomerQ.trim());
    setActive('customers');
  }

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F7F8FC] dark:bg-[#0F172A] text-slate-800 dark:text-white">
        <BrandLogo size="lg" variant="blue" />
        <p className="text-sm text-slate-500 dark:text-slate-300 animate-pulse font-display font-semibold">Initializing RocketWheel Control Center...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] dark:bg-[#0F172A] p-4">
        <form onSubmit={handleLogin} className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 space-y-5 shadow-sm rw-fade-up">
          <div className="text-center space-y-3">
            <div className="flex justify-center"><BrandLogo size="lg" variant="blue" /></div>
            <div>
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#2525D9] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-900 px-2.5 py-0.5 rounded-full">Enterprise Control Center</span>
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-2">ROCKET WHEEL ADMIN</h1>
              <p className="text-xs text-slate-500 mt-0.5">Super Admin &amp; Scoped Sub-Admin Operations</p>
            </div>
          </div>
          {loginErr && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">{loginErr}</div>}
          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Email or Phone</label>
              <input className="rw-input mt-1" required value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Password</label>
              <input className="rw-input mt-1" type="password" required placeholder="••••••••" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="rw-btn-primary w-full py-3.5">Sign In to Console</button>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
            <p className="font-bold text-slate-800 dark:text-white">Seeded Accounts:</p>
            <p>Super Admin: <code>admin@rocketwheel.in</code> / <code>Admin@123</code></p>
            <p>Sub-Admin: <code>ops@rocketwheel.in</code> / <code>SubAdmin@123</code></p>
          </div>
        </form>
      </div>
    );
  }

  const renderSidebar = (isMobile = false) => (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200">
      <div className="h-16 px-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size="sm" variant="blue" />
          {(sidebarOpen || isMobile) && (
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold text-[#0F172A] dark:text-white truncate">RocketWheel</p>
              <p className="text-[10px] font-bold text-[#2525D9] dark:text-[#FFA52B] uppercase tracking-wider">Admin Console</p>
            </div>
          )}
        </div>
        {isMobile && <button onClick={() => setMobileMenu(false)} className="p-1.5 text-slate-400"><X className="w-5 h-5" /></button>}
      </div>

      {(sidebarOpen || isMobile) && (
        <div className="px-3 pt-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-[#2525D9]"
              placeholder="Find module..."
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
            />
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_GROUPS.map((group) => {
          const allowed = group.items.filter(
            (i) => canAccess(i.perm) && (!navQuery || i.label.toLowerCase().includes(navQuery.toLowerCase()))
          );
          if (allowed.length === 0) return null;
          return (
            <div key={group.label} className="space-y-0.5">
              {(sidebarOpen || isMobile) && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">{group.label}</p>
              )}
              {allowed.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => { setActive(item.id); setMobileMenu(false); }}
                    title={item.label}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-indigo-50 text-[#2525D9] dark:bg-[#2525D9]/25 dark:text-indigo-200 font-bold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#2525D9] dark:text-indigo-300' : 'text-slate-400'}`} />
                    {(sidebarOpen || isMobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800">
        <button
          onClick={() => { clearTokens(); setUser(null); }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition"
        >
          <LogOut className="w-4 h-4" />
          {(sidebarOpen || isMobile) && 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FC] dark:bg-[#0F172A]">
      <aside className={`${sidebarOpen ? 'w-64' : 'w-[72px]'} hidden md:block shrink-0 transition-all duration-200 border-r border-slate-200/80 dark:border-slate-800`}>
        {renderSidebar(false)}
      </aside>

      {mobileMenu && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 h-full shadow-2xl">{renderSidebar(true)}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => (window.innerWidth < 768 ? setMobileMenu(true) : setSidebarOpen(!sidebarOpen))} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm font-extrabold truncate">RocketWheel Control Center</h1>
              <p className="text-[11px] text-slate-500 truncate">{user.fullName} · <span className="text-[#F00062] font-bold">{user.role}</span></p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> LIVE
            </span>
            <button onClick={() => setDark(!dark)} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
              {dark ? <Sun className="w-4 h-4 text-[#FFA52B]" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {toast && (
            <div className={`fixed top-5 right-5 z-[70] rounded-2xl px-4 py-3 text-xs font-bold shadow-xl text-white ${toast.type === 'err' ? 'bg-[#F00062]' : 'bg-emerald-600'}`}>
              {toast.msg}
            </div>
          )}

          {active === 'dashboard' && stats && (
            <div className="space-y-6">
              {/* Executive Header + Direct Customer Search */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#2525D9] dark:text-indigo-400">Super Admin Overview</p>
                  <h2 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">Welcome back, {user.fullName.split(' ')[0]}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Search customers, monitor live order status, and manage vendors, riders &amp; catalog.</p>
                </div>
                {canAccess('CUSTOMERS:VIEW') && (
                  <form onSubmit={runDashCustomerSearch} className="flex gap-2 w-full lg:w-[480px]">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        className="rw-input !pl-10 py-2.5 text-xs"
                        placeholder="Search name, mobile or address..."
                        value={dashCustomerQ}
                        onChange={(e) => setDashCustomerQ(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="rw-btn-primary py-2.5 px-4 text-xs shrink-0">Search</button>
                  </form>
                )}
              </div>

              {/* Order Status Live Overview Strip */}
              {stats.orderStatusCounts && canAccess('ORDERS:VIEW') && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-extrabold text-[#0F172A] dark:text-white">Order Status Overview</h3>
                    <button onClick={() => setActive('orders')} className="text-xs font-bold text-[#2525D9] inline-flex items-center gap-1 hover:underline">Manage all orders <ArrowRight className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {[
                      { label: 'New Orders', val: stats.orderStatusCounts.new, icon: Clock, cls: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50' },
                      { label: 'Accepted', val: stats.orderStatusCounts.accepted, icon: CheckCircle2, cls: 'text-[#2525D9] bg-indigo-50 dark:bg-indigo-950/50' },
                      { label: 'Ready to Pick Up', val: stats.orderStatusCounts.ready, icon: PackageCheck, cls: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50' },
                      { label: 'Picked Up', val: stats.orderStatusCounts.pickedUp, icon: Truck, cls: 'text-[#FF6B00] bg-orange-50 dark:bg-orange-950/50' },
                      { label: 'Delivered', val: stats.orderStatusCounts.delivered, icon: CheckCircle2, cls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50' },
                      { label: 'Cancelled', val: stats.orderStatusCounts.cancelled, icon: XCircle, cls: 'text-[#F00062] bg-rose-50 dark:bg-rose-950/50' },
                    ].map(({ label, val, icon: Icon, cls }) => (
                      <button key={label} onClick={() => setActive('orders')} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 text-left hover:border-[#2525D9]/40 transition">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cls}`}><Icon className="w-4 h-4" /></div>
                        <p className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mt-2 tabular-nums">{val}</p>
                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5 leading-tight">{label}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Platform KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <StatCard label="Total Customers" value={stats.kpis.totalCustomers} icon={Users} accent="blue" onClick={() => setActive('customers')} />
                <StatCard label="Approved Vendors" value={`${stats.kpis.approvedVendors} / ${stats.kpis.totalVendors}`} sub={`${stats.kpis.pendingVendors} pending approval`} icon={Store} accent="pink" onClick={() => setActive('vendors')} />
                <StatCard label="Active Riders" value={`${stats.kpis.activeDeliveryPartners} / ${stats.kpis.totalDeliveryPartners}`} icon={Bike} accent="orange" onClick={() => setActive('delivery')} />
                <StatCard label="Platform Revenue" value={formatINR(stats.kpis.totalRevenue)} sub={`Commission: ${formatINR(stats.kpis.totalCommission)}`} icon={TrendingUp} accent="emerald" />
              </div>

              {/* Charts */}
              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
                  <h3 className="font-display font-bold text-sm mb-4">Daily Orders &amp; Revenue (Last 7 Days)</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats.charts.dailyOrders}>
                        <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#334155' : '#e2e8f0'} />
                        <XAxis dataKey="date" interval={0} fontSize={11} stroke={dark ? '#94a3b8' : '#64748b'} />
                        <YAxis fontSize={12} stroke={dark ? '#94a3b8' : '#64748b'} />
                        <Tooltip contentStyle={{ backgroundColor: dark ? '#0F172A' : '#FFFFFF', borderRadius: 12, border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.12)' }} />
                        <Area type="monotone" dataKey="revenue" stroke="#2525D9" strokeWidth={2.5} fill="#2525D9" fillOpacity={0.14} name="Revenue (₹)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
                  <h3 className="font-display font-bold text-sm mb-4">Category Catalog Distribution</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.charts.categoryPerformance} margin={{ bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#334155' : '#e2e8f0'} />
                        <XAxis dataKey="name" interval={0} angle={-22} textAnchor="end" height={52} fontSize={10} stroke={dark ? '#94a3b8' : '#64748b'} />
                        <YAxis fontSize={12} stroke={dark ? '#94a3b8' : '#64748b'} />
                        <Tooltip contentStyle={{ backgroundColor: dark ? '#0F172A' : '#FFFFFF', borderRadius: 12, border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.12)' }} />
                        <Bar dataKey="products" fill="#F00062" radius={[8, 8, 0, 0]} name="Products" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Recent Orders & Recent Activities */}
              <div className="grid lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm">Recent Orders</h3>
                    <button onClick={() => setActive('orders')} className="text-xs font-bold text-[#2525D9]">View all</button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(stats.recentOrders || []).length === 0 ? <p className="p-6 text-xs text-slate-400">No recent orders.</p> : stats.recentOrders.map((o: any) => (
                      <button key={o.id} onClick={() => openOrderDrawer(o.id)} className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                        <div className="min-w-0">
                          <p className="font-mono font-extrabold text-[#2525D9]">{o.subOrderNumber}</p>
                          <p className="text-slate-500 truncate">{o.order?.customer?.user?.fullName} · {o.vendor?.shopName}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-display font-extrabold tabular-nums">{formatINR(o.totalAmount)}</span>
                          <StatusBadge status={o.status} />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                    <h3 className="font-display font-bold text-sm">Recent Activities</h3>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                    {(stats.recentActivities || []).length === 0 ? <p className="p-6 text-xs text-slate-400">No recent activity.</p> : stats.recentActivities.map((a: any) => (
                      <div key={a.id} className="px-5 py-3 text-xs">
                        <p className="font-bold text-[#0F172A] dark:text-white">{a.action.replace(/_/g, ' ')}</p>
                        <p className="text-[11px] text-slate-500">{a.user?.fullName || 'System'} · {a.module} · {new Date(a.createdAt).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {active === 'customers' && <CustomersModule notify={notify} onOpenOrder={openOrderDrawer} initialSearch={customerInitialQ} />}
          {active === 'orders' && <OrdersModule notify={notify} focusVendorOrderId={focusOrderId} onClearFocus={() => setFocusOrderId(null)} refreshKey={orderRefreshKey} />}
          {active === 'vendors' && <VendorsModule notify={notify} onOpenOrder={openOrderDrawer} />}
          {active === 'vendor-approvals' && <VendorsModule approvalsOnly notify={notify} onOpenOrder={openOrderDrawer} />}
          {active === 'delivery' && <DeliveryPartnersModule notify={notify} />}
          {active === 'sub-admins' && <SubAdminView notify={notify} />}
          {active === 'roles' && <RolesView notify={notify} />}
          {active === 'categories' && <CategoriesModule notify={notify} />}
          {active === 'products' && <ProductsModule notify={notify} />}
          {active === 'product-approvals' && <ProductsModule approvalsOnly notify={notify} />}
          {active === 'bulk-import' && <BulkImportView notify={notify} />}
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
