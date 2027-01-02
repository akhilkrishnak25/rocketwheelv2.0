import { useEffect, useState } from 'react';
import {
  Plus, Search, Edit3, Trash2, ArrowUp, ArrowDown, Save, Tags, FolderTree,
} from 'lucide-react';
import { api, resolveAsset } from '../lib/api';
import { ConfirmDialog, EmptyState, ImageUploader, PageHeader, SideDrawer, SkeletonRows, StatusBadge } from '../components/UI';

export function CategoriesModule({ notify }: { notify: (m: string, t?: 'ok' | 'err') => void }) {
  const [cats, setCats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [priorityDirty, setPriorityDirty] = useState(false);

  // Main Category Drawer
  const [catDrawer, setCatDrawer] = useState(false);
  const [editCat, setEditCat] = useState<any>(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', imageUrl: null as string | null, sortOrder: 0, isActive: true });

  // Subcategory Drawer
  const [subDrawer, setSubDrawer] = useState(false);
  const [editSub, setEditSub] = useState<any>(null);
  const [subForm, setSubForm] = useState({ categoryId: '', name: '', description: '', imageUrl: null as string | null, sortOrder: 0, isActive: true });

  const [expandedId, setExpandedId] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'cat' | 'sub'; item: any } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const list = await api('/categories?includeInactive=true');
      setCats(Array.isArray(list) ? list : []);
      setPriorityDirty(false);
    } catch (e: any) { notify(e.message, 'err'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function openAddCat() {
    setEditCat(null);
    setCatForm({ name: '', description: '', imageUrl: null, sortOrder: cats.length + 1, isActive: true });
    setCatDrawer(true);
  }

  function openEditCat(c: any) {
    setEditCat(c);
    setCatForm({ name: c.name, description: c.description || '', imageUrl: c.imageUrl || null, sortOrder: c.sortOrder || 0, isActive: Boolean(c.isActive) });
    setCatDrawer(true);
  }

  async function saveCat(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = { ...catForm, sortOrder: Number(catForm.sortOrder || 0) };
      if (editCat) {
        await api(`/categories/${editCat.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Category updated!');
      } else {
        await api('/categories', { method: 'POST', body: JSON.stringify(payload) });
        notify('Category created!');
      }
      setCatDrawer(false);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  function openAddSub(parentId?: string) {
    setEditSub(null);
    setSubForm({ categoryId: parentId || cats[0]?.id || '', name: '', description: '', imageUrl: null, sortOrder: 0, isActive: true });
    setSubDrawer(true);
  }

  function openEditSub(sub: any, parentId: string) {
    setEditSub(sub);
    setSubForm({ categoryId: parentId, name: sub.name, description: sub.description || '', imageUrl: sub.imageUrl || null, sortOrder: sub.sortOrder || 0, isActive: Boolean(sub.isActive) });
    setSubDrawer(true);
  }

  async function saveSub(e: React.FormEvent) {
    e.preventDefault();
    if (!subForm.categoryId) return notify('Select a parent category.', true);
    try {
      const payload = { name: subForm.name, description: subForm.description || null, imageUrl: subForm.imageUrl, sortOrder: Number(subForm.sortOrder || 0), isActive: subForm.isActive };
      if (editSub) {
        await api(`/categories/subcategories/${editSub.id}`, { method: 'PATCH', body: JSON.stringify({ ...payload, categoryId: subForm.categoryId }) });
        notify('Subcategory updated!');
      } else {
        await api(`/categories/${subForm.categoryId}/subcategories`, { method: 'POST', body: JSON.stringify(payload) });
        notify('Subcategory created!');
      }
      setSubDrawer(false);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  function moveCat(idx: number, dir: -1 | 1) {
    const next = [...cats];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setCats(next.map((c, i) => ({ ...c, sortOrder: i + 1 })));
    setPriorityDirty(true);
  }

  async function savePriorities() {
    try {
      await api('/categories/priority', {
        method: 'PUT',
        body: JSON.stringify({ items: cats.map((c, i) => ({ id: c.id, sortOrder: Number(c.sortOrder ?? i + 1) })) }),
      });
      notify('Category priorities saved! Customer app order updated.');
      setPriorityDirty(false);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function moveSub(catId: string, subIdx: number, dir: -1 | 1) {
    const cat = cats.find((c) => c.id === catId);
    if (!cat) return;
    const subs = [...(cat.subcategories || [])];
    const target = subIdx + dir;
    if (target < 0 || target >= subs.length) return;
    [subs[subIdx], subs[target]] = [subs[target], subs[subIdx]];
    const items = subs.map((s, i) => ({ id: s.id, sortOrder: i + 1 }));
    try {
      await api('/categories/subcategories/priority', { method: 'PUT', body: JSON.stringify({ items }) });
      notify('Subcategory order updated!');
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  async function toggleCatActive(c: any) {
    await api(`/categories/${c.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !c.isActive }) });
    notify(`${c.name} marked ${c.isActive ? 'inactive' : 'active'}.`);
    load();
  }

  async function toggleSubActive(sub: any) {
    await api(`/categories/subcategories/${sub.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !sub.isActive }) });
    notify(`${sub.name} marked ${sub.isActive ? 'inactive' : 'active'}.`);
    load();
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.type === 'cat') {
        await api(`/categories/${confirmDelete.item.id}`, { method: 'DELETE' });
        notify('Category removed.');
      } else {
        await api(`/categories/subcategories/${confirmDelete.item.id}`, { method: 'DELETE' });
        notify('Subcategory removed.');
      }
      setConfirmDelete(null);
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  const visible = cats.filter((c) => !search.trim() || c.name.toLowerCase().includes(search.toLowerCase()) || (c.subcategories || []).some((s: any) => s.name.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Categories & Subcategories"
        subtitle="Direct device image upload (JPG/PNG/WEBP), display priorities, and nested subcategory management."
        actions={
          <>
            {priorityDirty && (
              <button onClick={savePriorities} className="py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm">
                <Save className="w-4 h-4" /> Save Priorities
              </button>
            )}
            <button onClick={() => openAddSub()} className="rw-btn-ghost py-2.5 px-3.5 text-xs"><FolderTree className="w-4 h-4" /> Add Subcategory</button>
            <button onClick={openAddCat} className="rw-btn-primary py-2.5 px-4 text-xs"><Plus className="w-4 h-4" /> Add Category</button>
          </>
        }
      />

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="rw-input !pl-9 py-2 text-xs" placeholder="Search main categories or subcategories..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <span className="text-xs text-slate-500 ml-auto">{visible.length} main categories</span>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800"><SkeletonRows count={5} /></div>
      ) : visible.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <EmptyState icon={Tags} title="No categories found" description="Create your first category and upload its image directly from your device." />
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((c, idx) => {
            const subs = c.subcategories || [];
            const isOpen = expandedId === c.id;
            return (
              <div key={c.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <div className="p-4 flex flex-wrap items-center gap-3">
                  {/* Priority Reorder Controls */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button disabled={idx === 0 || Boolean(search)} onClick={() => moveCat(idx, -1)} className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30" title="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button disabled={idx === visible.length - 1 || Boolean(search)} onClick={() => moveCat(idx, 1)} className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30" title="Move down"><ArrowDown className="w-3.5 h-3.5" /></button>
                  </div>

                  <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                    #{c.sortOrder}
                  </span>

                  <img src={resolveAsset(c.imageUrl)} alt={c.name} className="w-12 h-12 rounded-xl object-cover bg-slate-100 border border-slate-200/60 shrink-0" />

                  <div className="flex-1 min-w-[180px]">
                    <div className="flex items-center gap-2">
                      <p className="font-display font-extrabold text-sm text-[#0F172A] dark:text-white">{c.name}</p>
                      <StatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {c._count?.products || 0} products · {c._count?.vendors || 0} shops · {subs.length} subcategories
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button onClick={() => setExpandedId(isOpen ? '' : c.id)} className="rw-btn-ghost py-1.5 px-2.5 text-[11px]">
                      <FolderTree className="w-3.5 h-3.5" /> {isOpen ? 'Hide' : 'Subcategories'} ({subs.length})
                    </button>
                    <button onClick={() => openAddSub(c.id)} className="rw-btn-ghost py-1.5 px-2.5 text-[11px] text-[#2525D9]">+ Sub</button>
                    <button onClick={() => openEditCat(c)} className="rw-btn-ghost py-1.5 px-2.5 text-[11px]"><Edit3 className="w-3.5 h-3.5" /></button>
                    <button onClick={() => toggleCatActive(c)} className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold ${c.isActive ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                      {c.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button onClick={() => setConfirmDelete({ type: 'cat', item: c })} className="p-1.5 rounded-lg bg-rose-50 text-[#F00062]"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>

                {/* Nested Subcategories */}
                {isOpen && (
                  <div className="bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 px-4 py-3 space-y-2">
                    {subs.length === 0 ? (
                      <p className="text-xs text-slate-400">No subcategories yet under {c.name}. Click "+ Sub" to add one.</p>
                    ) : subs.map((s: any, sIdx: number) => (
                      <div key={s.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/70 dark:border-slate-700 px-3 py-2 flex items-center gap-3 text-xs">
                        <div className="flex flex-col">
                          <button disabled={sIdx === 0} onClick={() => moveSub(c.id, sIdx, -1)} className="disabled:opacity-30"><ArrowUp className="w-3 h-3" /></button>
                          <button disabled={sIdx === subs.length - 1} onClick={() => moveSub(c.id, sIdx, 1)} className="disabled:opacity-30"><ArrowDown className="w-3 h-3" /></button>
                        </div>
                        <img src={resolveAsset(s.imageUrl)} alt={s.name} className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold truncate">{s.name}</p>
                          <p className="text-[10px] text-slate-500">Priority #{s.sortOrder} · {s._count?.products || 0} products</p>
                        </div>
                        <StatusBadge status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                        <button onClick={() => openEditSub(s, c.id)} className="rw-btn-ghost py-1 px-2 text-[11px]"><Edit3 className="w-3 h-3" /></button>
                        <button onClick={() => toggleSubActive(s)} className="text-[11px] font-bold text-[#2525D9] px-1.5">{s.isActive ? 'Pause' : 'Enable'}</button>
                        <button onClick={() => setConfirmDelete({ type: 'sub', item: s })} className="text-[#F00062] p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Main Category Drawer (NO IMAGE URL INPUT — Direct Upload Only!) */}
      <SideDrawer
        open={catDrawer}
        title={editCat ? `Edit Category: ${editCat.name}` : 'Add Main Category'}
        subtitle="Upload image directly from your computer or mobile device."
        width="max-w-md"
        onClose={() => setCatDrawer(false)}
      >
        <form onSubmit={saveCat} className="space-y-4 text-xs">
          <ImageUploader
            label="Upload Category Image"
            value={catForm.imageUrl}
            onChange={(url) => setCatForm({ ...catForm, imageUrl: url })}
          />
          <div>
            <label className="font-bold text-slate-500">Category Name *</label>
            <input className="rw-input mt-1 py-2" required placeholder="e.g. Fresh Fruits" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
          </div>
          <div>
            <label className="font-bold text-slate-500">Description</label>
            <textarea className="rw-input mt-1 py-2" rows={3} placeholder="Short category description..." value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-500">Display Priority</label>
              <input className="rw-input mt-1 py-2" type="number" min="0" value={catForm.sortOrder} onChange={(e) => setCatForm({ ...catForm, sortOrder: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 pt-6 font-bold">
              <input type="checkbox" checked={catForm.isActive} onChange={(e) => setCatForm({ ...catForm, isActive: e.target.checked })} />
              Active on app
            </label>
          </div>
          <button type="submit" className="rw-btn-primary w-full py-3 text-sm">{editCat ? 'Save Category' : 'Create Category'}</button>
        </form>
      </SideDrawer>

      {/* Subcategory Drawer (NO IMAGE URL INPUT — Direct Upload Only!) */}
      <SideDrawer
        open={subDrawer}
        title={editSub ? `Edit Subcategory: ${editSub.name}` : 'Add Subcategory'}
        subtitle="Upload subcategory image directly from your device."
        width="max-w-md"
        onClose={() => setSubDrawer(false)}
      >
        <form onSubmit={saveSub} className="space-y-4 text-xs">
          <ImageUploader
            label="Upload Subcategory Image"
            value={subForm.imageUrl}
            onChange={(url) => setSubForm({ ...subForm, imageUrl: url })}
          />
          <div>
            <label className="font-bold text-slate-500">Parent Main Category *</label>
            <select className="rw-input mt-1 py-2" required value={subForm.categoryId} onChange={(e) => setSubForm({ ...subForm, categoryId: e.target.value })}>
              <option value="">Select parent category…</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-500">Subcategory Name *</label>
            <input className="rw-input mt-1 py-2" required placeholder="e.g. Organic Apples" value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} />
          </div>
          <div>
            <label className="font-bold text-slate-500">Description</label>
            <textarea className="rw-input mt-1 py-2" rows={2} value={subForm.description} onChange={(e) => setSubForm({ ...subForm, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-500">Priority</label>
              <input className="rw-input mt-1 py-2" type="number" min="0" value={subForm.sortOrder} onChange={(e) => setSubForm({ ...subForm, sortOrder: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 pt-6 font-bold">
              <input type="checkbox" checked={subForm.isActive} onChange={(e) => setSubForm({ ...subForm, isActive: e.target.checked })} />
              Active on app
            </label>
          </div>
          <button type="submit" className="rw-btn-primary w-full py-3 text-sm">{editSub ? 'Save Subcategory' : 'Create Subcategory'}</button>
        </form>
      </SideDrawer>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.type === 'cat' ? 'Category' : 'Subcategory'}?`}
        message={`Soft-delete "${confirmDelete?.item?.name}"? Existing products and historical orders remain preserved.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
