import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, Check, Lock } from 'lucide-react';
import { api } from '../lib/api';
import { StatusBadge } from '../components/UI';

export function SubAdminView({ notify }: { notify: (msg: string, type?: 'ok' | 'err') => void }) {
  const [subAdmins, setSubAdmins] = useState<any[]>([]);
  const [permsData, setPermsData] = useState<{ modules: string[]; actions: string[]; permissions: any[] }>({ modules: [], actions: [], permissions: [] });
  const [vendors, setVendors] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    permissionKeys: [] as string[],
    restrictedVendorIds: [] as string[],
    restrictedCities: '',
    restrictedStates: '',
  });

  async function load() {
    try {
      const [sa, pd, v] = await Promise.all([
        api('/admin/sub-admins'),
        api('/admin/permissions'),
        api('/vendors'),
      ]);
      setSubAdmins(sa);
      setPermsData(pd);
      setVendors(v);
    } catch (e: any) {
      notify(e.message, 'err');
    }
  }

  useEffect(() => { load(); }, []);

  function toggleKey(key: string) {
    setForm((f) => ({
      ...f,
      permissionKeys: f.permissionKeys.includes(key)
        ? f.permissionKeys.filter((k) => k !== key)
        : [...f.permissionKeys, key],
    }));
  }

  async function saveSubAdmin(e: React.FormEvent) {
    e.preventDefault();
    try {
      const cities = form.restrictedCities.split(',').map((s) => s.trim()).filter(Boolean);
      const states = form.restrictedStates.split(',').map((s) => s.trim()).filter(Boolean);
      if (editing) {
        await api(`/admin/sub-admins/${editing.id}/permissions`, {
          method: 'PUT',
          body: JSON.stringify({
            permissionKeys: form.permissionKeys,
            restrictedVendorIds: form.restrictedVendorIds,
            restrictedCities: cities,
            restrictedStates: states,
          }),
        });
        notify('Sub-admin permissions updated!');
      } else {
        await api('/admin/sub-admins', {
          method: 'POST',
          body: JSON.stringify({
            fullName: form.fullName,
            email: form.email,
            phone: form.phone || null,
            password: form.password,
            permissionKeys: form.permissionKeys,
            restrictedVendorIds: form.restrictedVendorIds,
            restrictedCities: cities,
            restrictedStates: states,
          }),
        });
        notify('Sub-admin account created!');
      }
      setShowForm(false);
      setEditing(null);
      load();
    } catch (err: any) {
      notify(err.message, 'err');
    }
  }

  function startEdit(sa: any) {
    setEditing(sa);
    setForm({
      fullName: sa.fullName,
      email: sa.email,
      phone: sa.phone || '',
      password: '',
      permissionKeys: sa.userPermissions?.filter((u: any) => u.isGranted && u.isActive).map((u: any) => u.permission.key) || [],
      restrictedVendorIds: Array.isArray(sa.restrictedVendorIds) ? sa.restrictedVendorIds : [],
      restrictedCities: Array.isArray(sa.restrictedCities) ? sa.restrictedCities.join(', ') : '',
      restrictedStates: Array.isArray(sa.restrictedStates) ? sa.restrictedStates.join(', ') : '',
    });
    setShowForm(true);
  }

  async function toggleActive(sa: any) {
    await api(`/admin/users/${sa.id}/toggle-active`, { method: 'PATCH' });
    notify(`Sub-admin ${sa.isActive ? 'deactivated' : 'activated'}`);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Sub-Admin Management</h2>
          <p className="text-sm text-slate-500">Create custom sub-admins with module, action, vendor & location restrictions.</p>
        </div>
        <button
          className="rw-btn-primary"
          onClick={() => {
            setEditing(null);
            setForm({ fullName: '', email: '', phone: '', password: '', permissionKeys: [], restrictedVendorIds: [], restrictedCities: '', restrictedStates: '' });
            setShowForm(true);
          }}
        >
          <UserPlus className="w-4 h-4" /> Create Sub-Admin
        </button>
      </div>

      {showForm && (
        <form onSubmit={saveSubAdmin} className="rw-card p-6 space-y-5 border-rwBlue/30">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-rwBlue" />
              {editing ? `Edit Permissions: ${editing.fullName}` : 'New Sub-Admin Account'}
            </h3>
            <button type="button" className="text-sm text-slate-500 hover:text-slate-800" onClick={() => setShowForm(false)}>Cancel</button>
          </div>

          {!editing && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input className="rw-input" placeholder="Full name *" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              <input className="rw-input" type="email" placeholder="Email *" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input className="rw-input" placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <input className="rw-input" type="password" placeholder="Password (min 6) *" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase">Restricted Cities (comma-separated, blank = all)</label>
              <input className="rw-input mt-1" placeholder="e.g. Kochi, Ernakulam" value={form.restrictedCities} onChange={(e) => setForm({ ...form, restrictedCities: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase">Restricted States (comma-separated, blank = all)</label>
              <input className="rw-input mt-1" placeholder="e.g. Kerala" value={form.restrictedStates} onChange={(e) => setForm({ ...form, restrictedStates: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase block mb-2">Restrict to Specific Vendors (optional)</label>
            <div className="flex flex-wrap gap-2">
              {vendors.map((v) => {
                const active = form.restrictedVendorIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        restrictedVendorIds: active ? f.restrictedVendorIds.filter((x) => x !== v.id) : [...f.restrictedVendorIds, v.id],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${active ? 'bg-rwBlue text-white border-rwBlue' : 'bg-white border-slate-200 text-slate-700'}`}
                  >
                    {v.shopName}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase block mb-2">Permission Matrix (Module × Action)</label>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold">Module</th>
                    {permsData.actions.map((a) => (
                      <th key={a} className="px-2 py-2.5 font-semibold text-center">{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {permsData.modules.map((m) => (
                    <tr key={m} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">{m.replace(/_/g, ' ')}</td>
                      {permsData.actions.map((a) => {
                        const key = `${m}:${a}`;
                        const checked = form.permissionKeys.includes(key);
                        return (
                          <td key={a} className="text-center px-2 py-2">
                            <button
                              type="button"
                              onClick={() => toggleKey(key)}
                              className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition ${checked ? 'bg-rwBlue border-rwBlue text-white' : 'border-slate-300 bg-white'}`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="rw-btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="rw-btn-primary">{editing ? 'Save Permissions' : 'Create Sub-Admin'}</button>
          </div>
        </form>
      )}

      <div className="rw-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Sub-Admin</th>
              <th className="px-4 py-3">Permissions</th>
              <th className="px-4 py-3">Scope Restrictions</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {subAdmins.map((sa) => (
              <tr key={sa.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold">{sa.fullName}</p>
                  <p className="text-xs text-slate-500">{sa.email}</p>
                </td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-rwBlue px-2.5 py-0.5 text-xs font-semibold">
                    <Lock className="w-3 h-3" /> {sa.userPermissions?.length || 0} granted
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {Array.isArray(sa.restrictedCities) && sa.restrictedCities.length > 0 ? `Cities: ${sa.restrictedCities.join(', ')}` : 'All Cities'}
                </td>
                <td className="px-4 py-3"><StatusBadge status={sa.isActive ? 'APPROVED' : 'SUSPENDED'} /></td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button className="rw-btn-ghost py-1.5 px-3 text-xs" onClick={() => startEdit(sa)}>Edit Permissions</button>
                  <button className="rw-btn-ghost py-1.5 px-3 text-xs" onClick={() => toggleActive(sa)}>
                    {sa.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RolesView({ notify }: { notify: (msg: string, type?: 'ok' | 'err') => void }) {
  const [roles, setRoles] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  async function load() {
    try { setRoles(await api('/admin/roles')); } catch (e: any) { notify(e.message, 'err'); }
  }
  useEffect(() => { load(); }, []);

  async function createRole(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/admin/roles', { method: 'POST', body: JSON.stringify({ name, description: desc, permissionIds: [] }) });
      setName(''); setDesc('');
      notify('Role created!');
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold">Roles & Permissions</h2>
        <p className="text-sm text-slate-500">Define reusable role templates enforced strictly on every backend API endpoint.</p>
      </div>
      <form onSubmit={createRole} className="rw-card p-5 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[200px]">
          <label className="text-xs font-semibold text-slate-500 uppercase">Role Name</label>
          <input className="rw-input mt-1" required placeholder="e.g. City Operations Manager" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="text-xs font-semibold text-slate-500 uppercase">Description</label>
          <input className="rw-input mt-1" placeholder="Scope description" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        <button className="rw-btn-primary" type="submit">Add Role</button>
      </form>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {roles.map((r) => (
          <div key={r.id} className="rw-card p-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">{r.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{r.description || 'Custom role'}</p>
              </div>
              {r.isSystem && <StatusBadge status="APPROVED" />}
            </div>
            <p className="mt-4 text-xs text-slate-600">
              {r.isSystem ? 'Unrestricted (*:*)' : `${r.rolePermissions?.length || 0} permission rules`} · {r._count?.users || 0} user(s)
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
