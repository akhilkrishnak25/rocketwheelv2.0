import { useEffect, useMemo, useState } from 'react';
import {
  Search, Users, MapPin, ShoppingBag, IndianRupee, Eye, Phone, Mail, Calendar,
  ArrowUpDown, ChevronLeft, ChevronRight, Store, Bike, CreditCard,
} from 'lucide-react';
import { api, formatINR, resolveAsset } from '../lib/api';
import { EmptyState, PageHeader, SideDrawer, SkeletonRows, StatusBadge, ConfirmDialog } from '../components/UI';

export function CustomersModule({
  notify,
  onOpenOrder,
  initialSearch = '',
}: {
  notify: (m: string, t?: 'ok' | 'err') => void;
  onOpenOrder?: (vendorOrderId: string) => void;
  initialSearch?: string;
}) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch);
  const [sortBy, setSortBy] = useState<'newest' | 'orders' | 'spend' | 'name'>('newest');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<any>(null);
  const PAGE_SIZE = 10;

  async function load(q = search) {
    setLoading(true);
    try {
      const url = q.trim() ? `/admin/customers?search=${encodeURIComponent(q.trim())}` : '/admin/customers';
      setCustomers(await api(url));
    } catch (e: any) {
      notify(e.message, 'err');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); load(search); }, 220);
    return () => clearTimeout(t);
  }, [search]);

  async function openCustomer(id: string) {
    setLoadingDetail(true);
    setSelected({ loading: true });
    try {
      setSelected(await api(`/admin/customers/${id}/detail`));
    } catch (e: any) {
      notify(e.message, 'err');
      setSelected(null);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function toggleActive() {
    if (!confirmToggle) return;
    try {
      await api(`/admin/users/${confirmToggle.user.id}/toggle-active`, { method: 'PATCH' });
      notify(`Customer ${confirmToggle.user.isActive ? 'deactivated' : 'activated'}.`);
      setConfirmToggle(null);
      load();
      if (selected?.id === confirmToggle.id) openCustomer(confirmToggle.id);
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  const filtered = useMemo(() => {
    return [...customers]
      .filter((c) => {
        if (statusFilter === 'ACTIVE') return c.user?.isActive;
        if (statusFilter === 'INACTIVE') return !c.user?.isActive;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'orders') return (b.totalOrders || 0) - (a.totalOrders || 0);
        if (sortBy === 'spend') return (b.totalSpending || 0) - (a.totalSpending || 0);
        if (sortBy === 'name') return (a.user?.fullName || '').localeCompare(b.user?.fullName || '');
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [customers, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer Management"
        subtitle="Search by name, mobile number, or saved delivery address. Inspect full order histories."
      />

      {/* Search & Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            className="rw-input !pl-10 py-2 text-xs"
            placeholder="Search name, mobile, email, or address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="rw-input !w-36 py-2 text-xs shrink-0" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as any); setPage(1); }}>
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Suspended</option>
        </select>
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs bg-white dark:bg-slate-900 shrink-0">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
          <select className="bg-transparent outline-none font-semibold" value={sortBy} onChange={(e) => setSortBy(e.target.value as any)}>
            <option value="newest">Newest</option>
            <option value="orders">Most Orders</option>
            <option value="spend">Highest Spend</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows count={5} />
        ) : paged.length === 0 ? (
          <EmptyState icon={Users} title="No matching customers" description="Try searching with another name, mobile number, or city/address." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Contact</th>
                  <th className="px-3 py-2.5">Address</th>
                  <th className="px-3 py-2.5">Orders</th>
                  <th className="px-3 py-2.5">Recent Order</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((c) => {
                  const addr = c.addresses?.[0];
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="px-3 py-2.5">
                        <button onClick={() => openCustomer(c.id)} className="text-left group">
                          <p className="font-display font-bold text-xs text-[#0F172A] dark:text-white group-hover:text-[#2525D9]">{c.user?.fullName}</p>
                          <p className="text-[10px] text-slate-400">Joined {new Date(c.createdAt).toLocaleDateString()}</p>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 space-y-0.5">
                        <p className="font-semibold">{c.user?.phone || '—'}</p>
                        <p className="text-[10px] text-slate-400 truncate max-w-[145px]">{c.user?.email || 'No email'}</p>
                      </td>
                      <td className="px-3 py-2.5 max-w-[170px]">
                        {addr ? (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            {addr.addressLine1}, {addr.city}
                          </p>
                        ) : <span className="text-slate-400">—</span>}
                        {c.addresses?.length > 1 && <span className="text-[10px] font-bold text-[#2525D9]">+{c.addresses.length - 1} more</span>}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                        <p className="font-bold text-[#0F172A] dark:text-white">{c.totalOrders} orders</p>
                        <p className="text-[10px] font-semibold text-emerald-600">{formatINR(c.totalSpending)}</p>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {c.recentOrder ? (
                          <div>
                            <p className="font-mono text-[11px] font-bold text-[#2525D9]">{c.recentOrder.orderNumber}</p>
                            <p className="text-[10px] text-slate-500">{formatINR(c.recentOrder.totalAmount)}</p>
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-2.5"><StatusBadge status={c.user?.isActive ? 'ACTIVE' : 'SUSPENDED'} /></td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                        <button onClick={() => openCustomer(c.id)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Eye className="w-3.5 h-3.5" /> View</button>
                        <button onClick={() => setConfirmToggle(c)} className="rw-btn-ghost py-1 px-2 text-[11px]">
                          {c.user?.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
            <div className="flex gap-1.5">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="rw-btn-ghost py-1 px-2.5 disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" /></button>
              <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="rw-btn-ghost py-1 px-2.5 disabled:opacity-40"><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        )}
      </div>

      {/* Customer Profile & Order History Side Drawer */}
      <SideDrawer
        open={Boolean(selected)}
        title={selected?.user?.fullName || 'Customer Profile'}
        subtitle={selected?.user ? `${selected.user.phone || ''} · ${selected.user.email || ''}` : 'Loading profile...'}
        onClose={() => setSelected(null)}
      >
        {loadingDetail || selected?.loading ? (
          <SkeletonRows count={4} />
        ) : selected && (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1"><ShoppingBag className="w-3 h-3" /> Orders</p>
                <p className="font-display text-xl font-extrabold mt-1">{selected.totalOrders}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3.5">
                <p className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1"><IndianRupee className="w-3 h-3" /> Total Spend</p>
                <p className="font-display text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">{formatINR(selected.totalSpending)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3.5">
                <p className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1"><Calendar className="w-3 h-3" /> Joined</p>
                <p className="font-display text-sm font-extrabold mt-1.5">{new Date(selected.createdAt).toLocaleDateString()}</p>
              </div>
            </div>

            {/* Contact & Saved Addresses */}
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Contact &amp; Delivery Addresses</h4>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap gap-4 text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold"><Phone className="w-3.5 h-3.5 text-[#2525D9]" /> {selected.user?.phone || '—'}</span>
                  <span className="inline-flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400" /> {selected.user?.email || '—'}</span>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  {(selected.addresses || []).length === 0 ? <p className="text-slate-400">No saved addresses.</p> : selected.addresses.map((a: any) => (
                    <p key={a.id} className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-[#F00062] shrink-0 mt-0.5" />
                      <span><b>{a.label}:</b> {a.addressLine1}{a.addressLine2 ? `, ${a.addressLine2}` : ''}, {a.city}, {a.state} {a.postalCode}</span>
                    </p>
                  ))}
                </div>
              </div>
            </div>

            {/* Complete Order History */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Order History ({selected.orders?.length || 0})</h4>
              {(selected.orders || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No orders placed yet.</p>
              ) : selected.orders.map((order: any) => (
                <div key={order.id} className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-slate-50 dark:bg-slate-800/70 px-4 py-2.5 flex flex-wrap justify-between items-center gap-2 text-xs">
                    <div>
                      <span className="font-mono font-extrabold text-[#2525D9]">{order.orderNumber}</span>
                      <span className="text-slate-400 ml-2">{new Date(order.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold"><CreditCard className="w-3 h-3" /> {order.paymentMethod}</span>
                      <StatusBadge status={order.paymentStatus} />
                      <span className="font-display font-extrabold text-sm">{formatINR(order.totalAmount)}</span>
                    </div>
                  </div>
                  <div className="p-4 space-y-3">
                    {(order.vendorOrders || []).map((vo: any) => {
                      const rider = vo.deliveryAssignments?.[0]?.deliveryPartner;
                      return (
                        <div key={vo.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 space-y-2 text-xs">
                          <div className="flex justify-between items-center gap-2">
                            <span className="font-bold flex items-center gap-1.5"><Store className="w-3.5 h-3.5 text-[#FF6B00]" /> {vo.vendor?.shopName}</span>
                            <div className="flex items-center gap-2">
                              <StatusBadge status={vo.status} />
                              {onOpenOrder && (
                                <button onClick={() => onOpenOrder(vo.id)} className="text-[11px] font-bold text-[#2525D9] hover:underline">
                                  Open Order
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="space-y-1 text-[11px]">
                            {(vo.items || []).map((it: any) => (
                              <div key={it.id} className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <img src={resolveAsset(it.imageUrl)} alt="" className="w-6 h-6 rounded object-cover bg-slate-100 shrink-0" />
                                  <span className="truncate">{it.quantity}× {it.productName} {it.variantName ? `(${it.variantName})` : ''}</span>
                                </div>
                                <span className="font-semibold tabular-nums">{formatINR(it.lineTotal)}</span>
                              </div>
                            ))}
                          </div>
                          {rider && (
                            <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <Bike className="w-3.5 h-3.5 text-emerald-600" /> Rider: <b>{rider.fullName}</b> ({rider.mobile})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.user?.isActive ? 'Suspend Customer Account?' : 'Activate Customer Account?'}
        message={`Are you sure you want to ${confirmToggle?.user?.isActive ? 'suspend' : 'reactivate'} ${confirmToggle?.user?.fullName}? Historical orders remain preserved.`}
        confirmLabel={confirmToggle?.user?.isActive ? 'Suspend' : 'Activate'}
        tone={confirmToggle?.user?.isActive ? 'danger' : 'primary'}
        onConfirm={toggleActive}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
