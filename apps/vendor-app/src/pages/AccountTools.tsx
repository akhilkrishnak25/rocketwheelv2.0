import { useEffect, useState } from 'react';
import {
  Sparkles, Mic, Barcode, Store, Users, Star, LifeBuoy, Shield, MapPin, LogOut,
  Plus, Trash2, Printer, Send, ChevronRight,
} from 'lucide-react';
import { api, formatINR } from '../lib/api';
import { LeafletMap } from '../../../admin-web/src/components/LeafletMap';

export function AccountTab({ vendor, products, t, lang, setLang, dark, setDark, notify, onRefresh, onLogout }: any) {
  const [section, setSection] = useState<'menu' | 'ai' | 'pos' | 'shop' | 'branches' | 'staff' | 'reviews' | 'support' | 'security'>('menu');
  const [aiQuery, setAiQuery] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ q: string; a: string }>>([]);
  const [posCart, setPosCart] = useState<Array<{ product: any; quantity: number }>>([]);
  const [posBarcode, setPosBarcode] = useState('');
  const [posReceipt, setPosReceipt] = useState<any>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [branchForm, setBranchForm] = useState({ name: '', address: '', city: 'Kochi', state: 'Kerala', postalCode: '682016' });
  const [staff, setStaff] = useState<any[]>([]);
  const [staffForm, setStaffForm] = useState({ fullName: '', phone: '', role: 'ORDER_MANAGER', pin: '1234' });
  const [reviews, setReviews] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '', category: 'COMPLAINT' });
  const [activity, setActivity] = useState<any>({ logs: [], notifications: [] });
  const [kyc, setKyc] = useState({
    gstNumber: vendor?.gstNumber || '',
    panNumber: vendor?.panNumber || '',
    fssaiNumber: vendor?.fssaiNumber || '',
    bankName: vendor?.bankName || '',
    bankIfsc: vendor?.bankIfsc || '',
    upiId: vendor?.upiId || '',
    packingCharge: String(vendor?.packingCharge || 0),
  });

  useEffect(() => {
    if (section === 'branches') api('/vendor-hub/branches').then(setBranches);
    if (section === 'staff') api('/vendor-hub/staff').then(setStaff);
    if (section === 'reviews') api('/vendor-hub/reviews').then(setReviews);
    if (section === 'support') api('/admin/tickets').then(setTickets);
    if (section === 'security') api('/vendor-hub/activity').then(setActivity);
  }, [section]);

  async function askAi(override?: string) {
    const q = (override ?? aiQuery).trim();
    if (!q) return;
    setAiQuery('');
    try {
      const res = await api('/vendor-hub/assistant', { method: 'POST', body: JSON.stringify({ query: q, language: lang }) });
      setAiMessages((prev) => [{ q, a: res.answer }, ...prev]);
    } catch (e: any) { notify(e.message, true); }
  }

  function startVoice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return notify('Voice input not supported in this browser.', true);
    const rec = new SR();
    rec.lang = lang === 'te' ? 'te-IN' : 'en-IN';
    rec.onresult = (ev: any) => {
      const transcript = ev.results[0][0].transcript;
      setAiQuery(transcript);
      askAi(transcript);
    };
    rec.start();
    notify(lang === 'te' ? 'వింటున్నాను...' : 'Listening...');
  }

  async function posAddByBarcode() {
    try {
      const p = await api(`/vendor-hub/products/barcode/${encodeURIComponent(posBarcode)}`);
      setPosCart((prev) => {
        const idx = prev.findIndex((x) => x.product.id === p.id);
        if (idx >= 0) { const c = [...prev]; c[idx].quantity += 1; return c; }
        return [...prev, { product: p, quantity: 1 }];
      });
      setPosBarcode('');
    } catch (e: any) { notify(e.message, true); }
  }

  async function completePosSale() {
    if (posCart.length === 0) return;
    const clientSaleId = `POS-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      const res = await api('/vendor-hub/pos/sale', {
        method: 'POST',
        body: JSON.stringify({
          clientSaleId,
          paymentMethod: 'CASH',
          items: posCart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        }),
      });
      setPosReceipt(res.sale);
      setPosCart([]);
      notify(`POS Bill ${res.sale.invoiceNumber} created & inventory synced!`);
      onRefresh();
    } catch (e: any) { notify(e.message, true); }
  }

  if (section === 'menu') {
    const cards = [
      { id: 'ai', label: t.aiAssistant, sub: 'English & తెలుగు Voice', icon: Sparkles, color: 'text-[#FF6B00] bg-orange-50' },
      { id: 'pos', label: t.posBilling, sub: 'Barcode & Receipt Sync', icon: Barcode, color: 'text-indigo-600 bg-indigo-50' },
      { id: 'shop', label: 'Shop, KYC & GPS', sub: 'GST, PAN, FSSAI, Bank', icon: MapPin, color: 'text-emerald-600 bg-emerald-50' },
      { id: 'branches', label: t.branches, sub: 'Multi-outlet Setup', icon: Store, color: 'text-blue-600 bg-blue-50' },
      { id: 'staff', label: t.staff, sub: 'Kitchen, Cashier, Manager', icon: Users, color: 'text-purple-600 bg-purple-50' },
      { id: 'reviews', label: t.reviews, sub: 'Reply & Report', icon: Star, color: 'text-amber-600 bg-amber-50' },
      { id: 'support', label: t.support, sub: 'Tickets & Help Centre', icon: LifeBuoy, color: 'text-pink-600 bg-pink-50' },
      { id: 'security', label: t.security, sub: 'Logs & Preferences', icon: Shield, color: 'text-slate-700 bg-slate-100' },
    ];
    return (
      <div className="space-y-4">
        <div className="rw-card p-4 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-orange-50 dark:bg-orange-950/50 text-[#FF6B00] flex items-center justify-center font-display font-extrabold text-base shrink-0">
              {(vendor?.shopName || 'R')[0]}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display font-extrabold text-sm leading-snug break-words">{vendor?.shopName}</p>
              <p className="text-xs text-slate-500 mt-0.5 break-words">{vendor?.ownerName} • {vendor?.mobile}</p>
            </div>
          </div>
          <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button onClick={() => setLang(lang === 'en' ? 'te' : 'en')} className="rw-btn-ghost flex-1 py-1.5 px-2.5 text-xs font-bold">{lang === 'en' ? 'Switch to తెలుగు' : 'Switch to English'}</button>
            <button onClick={() => setDark(!dark)} className="rw-btn-ghost py-1.5 px-3 text-xs">{dark ? '☀ Light' : '🌙 Dark'}</button>
          </div>
        </div>
        <div className="rw-card divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.id} onClick={() => setSection(c.id as any)} className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${c.color}`}><Icon className="w-5 h-5" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-xs text-slate-900 dark:text-white">{c.label}</p>
                  <p className="text-[11px] text-slate-500 truncate">{c.sub}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
        <button onClick={onLogout} className="w-full py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 font-bold text-xs flex items-center justify-center gap-2 border border-rose-100 dark:border-rose-900/50"><LogOut className="w-4 h-4" /> {t.logout}</button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button onClick={() => setSection('menu')} className="text-xs font-bold text-[#FF6B00]">← Back to Account Menu</button>

      {section === 'ai' && (
        <div className="rw-card p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-[#FF6B00]" /> {t.aiAssistant} (Real Shop Data)</h3>
          <div className="flex gap-2">
            <input className="rw-input py-2 text-xs" placeholder={lang === 'te' ? 'ప్రశ్న అడగండి...' : 'Ask: How much did I earn today?'} value={aiQuery} onChange={(e) => setAiQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && askAi()} />
            <button onClick={startVoice} className="p-2 rounded-xl bg-orange-100 text-[#FF6B00]"><Mic className="w-4 h-4" /></button>
            <button onClick={() => askAi()} className="p-2 rounded-xl bg-[#FF6B00] text-white"><Send className="w-4 h-4" /></button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["How much did I earn today?", "Which product sold the most?", "Show my pending payments", "Which products are out of stock?"].map((q) => (
              <button key={q} onClick={() => askAi(q)} className="text-[10px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">{q}</button>
            ))}
          </div>
          <div className="space-y-2">
            {aiMessages.map((m, i) => (
              <div key={i} className="rounded-xl bg-orange-50/70 dark:bg-slate-800 p-3 text-xs space-y-1">
                <p className="font-bold text-slate-600 dark:text-slate-300">Q: {m.q}</p>
                <p className="font-semibold text-slate-900 dark:text-white">{m.a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'pos' && (
        <div className="space-y-3">
          <div className="rw-card p-4 space-y-2.5">
            <h3 className="font-bold text-sm flex items-center gap-1.5"><Barcode className="w-4 h-4 text-[#FF6B00]" /> {t.posBilling}</h3>
            <div className="flex gap-2">
              <input className="rw-input py-2 text-xs" placeholder="Scan barcode / SKU..." value={posBarcode} onChange={(e) => setPosBarcode(e.target.value)} />
              <button onClick={posAddByBarcode} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Scan</button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {products.slice(0, 8).map((p: any) => (
                <button key={p.id} onClick={() => setPosCart((prev) => {
                  const idx = prev.findIndex((x) => x.product.id === p.id);
                  if (idx >= 0) { const c = [...prev]; c[idx].quantity += 1; return c; }
                  return [...prev, { product: p, quantity: 1 }];
                })} className="shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold">
                  + {p.name} ({formatINR(p.sellingPrice)})
                </button>
              ))}
            </div>
            <div className="border-t pt-2 space-y-1 text-xs">
              {posCart.map((c) => (
                <div key={c.product.id} className="flex justify-between">
                  <span>{c.quantity}× {c.product.name}</span>
                  <b>{formatINR(c.product.sellingPrice * c.quantity)}</b>
                </div>
              ))}
              {posCart.length > 0 && (
                <button onClick={completePosSale} className="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 text-white font-bold">
                  Bill & Sync Stock ({formatINR(posCart.reduce((s, c) => s + c.product.sellingPrice * c.quantity, 0))})
                </button>
              )}
            </div>
          </div>
          {posReceipt && (
            <div className="rw-card p-4 text-xs font-mono space-y-1">
              <p className="font-bold">Invoice: {posReceipt.invoiceNumber} — Total {formatINR(posReceipt.totalAmount)}</p>
              <button onClick={() => window.print()} className="rw-btn-ghost py-1 px-2 text-xs font-sans"><Printer className="w-3.5 h-3.5" /> Print Receipt</button>
            </div>
          )}
        </div>
      )}

      {section === 'shop' && vendor && (
        <div className="rw-card p-4 space-y-3 text-xs">
          <h3 className="font-bold text-sm">KYC, Tax & GPS Verification</h3>
          <div className="grid grid-cols-2 gap-2">
            <input className="rw-input py-2 text-xs" placeholder="GST Number" value={kyc.gstNumber} onChange={(e) => setKyc({ ...kyc, gstNumber: e.target.value })} />
            <input className="rw-input py-2 text-xs" placeholder="PAN Number" value={kyc.panNumber} onChange={(e) => setKyc({ ...kyc, panNumber: e.target.value })} />
            <input className="rw-input py-2 text-xs" placeholder="FSSAI Licence" value={kyc.fssaiNumber} onChange={(e) => setKyc({ ...kyc, fssaiNumber: e.target.value })} />
            <input className="rw-input py-2 text-xs" placeholder="Packing Charge ₹" type="number" value={kyc.packingCharge} onChange={(e) => setKyc({ ...kyc, packingCharge: e.target.value })} />
            <input className="rw-input py-2 text-xs" placeholder="Bank Name" value={kyc.bankName} onChange={(e) => setKyc({ ...kyc, bankName: e.target.value })} />
            <input className="rw-input py-2 text-xs" placeholder="IFSC Code" value={kyc.bankIfsc} onChange={(e) => setKyc({ ...kyc, bankIfsc: e.target.value })} />
            <input className="rw-input py-2 text-xs col-span-2" placeholder="UPI ID" value={kyc.upiId} onChange={(e) => setKyc({ ...kyc, upiId: e.target.value })} />
          </div>
          <button onClick={async () => {
            await api('/vendor-hub/preferences', { method: 'PATCH', body: JSON.stringify({ ...kyc, packingCharge: Number(kyc.packingCharge) }) });
            notify('Shop KYC & Bank details saved!');
            onRefresh();
          }} className="w-full py-2 rounded-xl bg-[#FF6B00] text-white font-bold">Save Details</button>
          {vendor.location && (
            <LeafletMap latitude={vendor.location.latitude} longitude={vendor.location.longitude} height="180px" />
          )}
        </div>
      )}

      {section === 'branches' && (
        <div className="space-y-3">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/vendor-hub/branches', { method: 'POST', body: JSON.stringify(branchForm) }); setBranchForm({ name: '', address: '', city: 'Kochi', state: 'Kerala', postalCode: '682016' }); setBranches(await api('/vendor-hub/branches')); notify('Branch added!'); }} className="rw-card p-4 grid grid-cols-2 gap-2">
            <input className="rw-input py-2 text-xs col-span-2" required placeholder="Outlet Name" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} />
            <input className="rw-input py-2 text-xs col-span-2" required placeholder="Address" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} />
            <button type="submit" className="col-span-2 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold"><Plus className="w-3.5 h-3.5 inline" /> Add Branch</button>
          </form>
          {branches.map((b) => (
            <div key={b.id} className="rw-card p-3 flex justify-between text-xs">
              <div><p className="font-bold">{b.name} {b.isPrimary && <span className="text-[#FF6B00]">(Primary)</span>}</p><p className="text-slate-500">{b.address}, {b.city}</p></div>
              {!b.isPrimary && <button onClick={async () => { await api(`/vendor-hub/branches/${b.id}`, { method: 'DELETE' }); setBranches(await api('/vendor-hub/branches')); }} className="text-rose-500"><Trash2 className="w-4 h-4" /></button>}
            </div>
          ))}
        </div>
      )}

      {section === 'staff' && (
        <div className="space-y-3">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/vendor-hub/staff', { method: 'POST', body: JSON.stringify(staffForm) }); setStaffForm({ fullName: '', phone: '', role: 'ORDER_MANAGER', pin: '1234' }); setStaff(await api('/vendor-hub/staff')); notify('Staff added!'); }} className="rw-card p-4 grid grid-cols-2 gap-2">
            <input className="rw-input py-2 text-xs" required placeholder="Full Name" value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} />
            <input className="rw-input py-2 text-xs" required placeholder="Mobile" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} />
            <select className="rw-input py-2 text-xs" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}>
              <option value="ORDER_MANAGER">Order Manager</option><option value="KITCHEN_STAFF">Kitchen Staff</option><option value="CASHIER">Cashier</option><option value="STORE_MANAGER">Store Manager</option>
            </select>
            <input className="rw-input py-2 text-xs" placeholder="PIN (4-6 digits)" value={staffForm.pin} onChange={(e) => setStaffForm({ ...staffForm, pin: e.target.value })} />
            <button type="submit" className="col-span-2 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold">Add Staff Member</button>
          </form>
          {staff.map((s) => (
            <div key={s.id} className="rw-card p-3 flex justify-between text-xs">
              <div><p className="font-bold">{s.fullName}</p><p className="text-slate-500">{s.phone} • {s.role}</p></div>
              <button onClick={async () => { await api(`/vendor-hub/staff/${s.id}`, { method: 'DELETE' }); setStaff(await api('/vendor-hub/staff')); }} className="text-rose-500"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
      )}

      {section === 'reviews' && (
        <div className="space-y-2.5">
          {reviews.length === 0 ? <div className="rw-card p-6 text-center text-xs text-slate-400">No customer reviews yet.</div> : reviews.map((r) => (
            <div key={r.id} className="rw-card p-3 text-xs space-y-1.5">
              <p className="font-bold">{r.user?.fullName} — {'★'.repeat(r.rating)}</p>
              <p>{r.comment}</p>
              {r.vendorReply ? <p className="bg-orange-50 p-2 rounded-lg text-orange-900"><b>Reply:</b> {r.vendorReply}</p> : (
                <button onClick={async () => { const reply = prompt('Your reply to customer:'); if (reply) { await api(`/vendor-hub/reviews/${r.id}/reply`, { method: 'POST', body: JSON.stringify({ reply }) }); setReviews(await api('/vendor-hub/reviews')); } }} className="text-[#FF6B00] font-bold">Reply</button>
              )}
            </div>
          ))}
        </div>
      )}

      {section === 'support' && (
        <div className="space-y-3">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/admin/tickets', { method: 'POST', body: JSON.stringify(ticketForm) }); setTicketForm({ subject: '', description: '', category: 'COMPLAINT' }); setTickets(await api('/admin/tickets')); notify('Support ticket raised!'); }} className="rw-card p-4 space-y-2">
            <input className="rw-input py-2 text-xs" required placeholder="Subject" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} />
            <textarea className="rw-input py-2 text-xs" required placeholder="Describe your issue..." value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} />
            <button type="submit" className="w-full py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold">Raise Support Ticket</button>
          </form>
          {tickets.map((tk) => (
            <div key={tk.id} className="rw-card p-3 text-xs"><p className="font-bold">{tk.ticketNumber} — {tk.subject}</p><p className="text-slate-500">{tk.status}</p></div>
          ))}
        </div>
      )}

      {section === 'security' && (
        <div className="space-y-3 text-xs">
          <div className="rw-card p-4 space-y-2">
            <h3 className="font-bold text-sm">Recent Activity Logs</h3>
            {activity.logs.slice(0, 15).map((l: any) => (
              <div key={l.id} className="border-b pb-1 flex justify-between">
                <span>{l.action}</span><span className="text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
          <button onClick={async () => { const res = await api('/vendor-hub/account/delete-request', { method: 'POST' }); notify(res.message); }} className="w-full py-2.5 rounded-xl bg-rose-50 text-rose-600 font-bold">Request Account Deletion</button>
        </div>
      )}
    </div>
  );
}
