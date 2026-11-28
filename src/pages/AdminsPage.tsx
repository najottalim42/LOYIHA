import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ACTION_LABELS_UZ, formatDateTime, ROLE_LABELS_UZ } from '../lib/format.ts';
import { useAdmin } from '../context/AdminContext.tsx';
import { Modal, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';

export const AdminsPage: React.FC = () => {
  const { admin: currentAdmin } = useAdmin();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newAdmin, setNewAdmin] = useState({
    fullName: '',
    email: '',
    phone: '+998 ',
    password: '',
    adminRole: 'operations_admin' as 'platform_owner' | 'billing_admin' | 'operations_admin' | 'support_admin',
    permissions: [] as string[],
  });

  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [editRole, setEditRole] = useState<'platform_owner' | 'billing_admin' | 'operations_admin' | 'support_admin'>('operations_admin');
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<'active' | 'disabled'>('active');

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/admins');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdmins();
  }, [loadAdmins]);

  const openCreate = () => {
    const defaults = data?.roleDefaults?.operations_admin || [];
    setNewAdmin({
      fullName: '',
      email: '',
      phone: '+998 ',
      password: '',
      adminRole: 'operations_admin',
      permissions: defaults,
    });
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify(newAdmin),
      });
      setNotice(`"${newAdmin.fullName}" administrator sifatida qo‘shildi.`);
      setCreateOpen(false);
      await loadAdmins();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEdit = (adm: any) => {
    setEditTarget(adm);
    setEditRole(adm.admin_role);
    setEditPerms(adm.permissions || []);
    setEditStatus(adm.status);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/admins/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          adminRole: editRole,
          permissions: editPerms,
          status: editStatus,
        }),
      });
      setNotice(`"${editTarget.full_name}" ruxsatlari yangilandi.`);
      setEditTarget(null);
      await loadAdmins();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (adm: any) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/admins/${adm.id}`, { method: 'DELETE' });
      setNotice(`"${adm.full_name}" administratorlar ro‘yxatidan o‘chirildi.`);
      await loadAdmins();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const togglePerm = (list: string[], setList: (next: string[]) => void, code: string) => {
    if (list.includes(code)) setList(list.filter((c) => c !== code));
    else setList([...list, code]);
  };

  if (loading && !data) return <TableSkeleton rows={7} />;

  const catalog: Array<{ code: string; label: string }> = data?.permissionCatalog || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Administratorlar Boshqaruvi
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Vakolatli Super Admin hisoblari, rollarga asoslangan ruxsatlar (RBAC), kirish tarixi va harakatlar nazorati
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          Yangi admin qo‘shish
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <Surface title="Vakolatli administratorlar">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="pb-3 font-medium">Administrator</th>
                <th className="pb-3 font-medium">Rol</th>
                <th className="pb-3 font-medium">Ruxsatlar soni</th>
                <th className="pb-3 font-medium">Holat</th>
                <th className="pb-3 font-medium">Oxirgi kirish</th>
                <th className="pb-3 text-right font-medium">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(data?.admins || []).map((a: any) => (
                <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {a.full_name} {a.id === currentAdmin?.adminId ? '(Siz)' : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {a.email} {a.phone ? `· ${a.phone}` : ''}
                    </p>
                  </td>
                  <td className="py-3 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    {ROLE_LABELS_UZ[a.admin_role] || a.admin_role}
                  </td>
                  <td className="py-3 pr-4 font-mono-num text-slate-600 dark:text-slate-300">
                    {a.permissions?.length || 0} ta ruxsat
                  </td>
                  <td className="py-3 pr-4">
                    <StatusIndicator status={a.status} />
                  </td>
                  <td className="py-3 pr-4 font-mono-num text-[11px] text-slate-500">
                    {formatDateTime(a.last_login_at)}
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(a)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Ruxsatlar
                      </button>
                      {a.id !== currentAdmin?.adminId && (
                        <button
                          type="button"
                          onClick={() => handleDelete(a)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                          title="Adminni o‘chirish"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      <div className="grid gap-6 lg:grid-cols-2">
        <Surface title="Adminlar kirish tarixi">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Email / IP</th>
                  <th className="pb-2.5 font-medium">Holat</th>
                  <th className="pb-2.5 text-right font-medium">Vaqt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.loginHistory || []).map((lh: any) => (
                  <tr key={lh.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{lh.email}</p>
                      <p className="font-mono-num text-[11px] text-slate-400">
                        {lh.ip_address || '—'} {lh.failure_reason ? `· ${lh.failure_reason}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusIndicator status={lh.status} />
                    </td>
                    <td className="py-2.5 text-right font-mono-num text-[11px] text-slate-500">
                      {formatDateTime(lh.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>

        <Surface title="Admin harakatlari jurnali">
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {(data?.adminActions || []).map((act: any) => (
              <div key={act.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {ACTION_LABELS_UZ[act.action] || act.action}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {act.admin_email || 'Tizim'} {act.business_name ? `· ${act.business_name}` : ''}
                  </p>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {formatDateTime(act.created_at)}
                </span>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Add Admin Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi administrator qo‘shish"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                To‘liq ism
              </label>
              <input
                required
                value={newAdmin.fullName}
                onChange={(e) => setNewAdmin({ ...newAdmin, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
              <input
                type="email"
                required
                value={newAdmin.email}
                onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Telefon</label>
              <input
                value={newAdmin.phone}
                onChange={(e) => setNewAdmin({ ...newAdmin, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Parol (kamida 8 belgi)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newAdmin.password}
                onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Admin roli</label>
            <select
              value={newAdmin.adminRole}
              onChange={(e) => {
                const role = e.target.value as typeof newAdmin.adminRole;
                setNewAdmin({
                  ...newAdmin,
                  adminRole: role,
                  permissions: data?.roleDefaults?.[role] || [],
                });
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="operations_admin">Operatsion Admin</option>
              <option value="billing_admin">Moliya & Obuna Admini</option>
              <option value="support_admin">Texnik Kuzatuvchi</option>
              <option value="platform_owner">Platforma Egasi (To‘liq ruxsat)</option>
            </select>
          </div>

          {newAdmin.adminRole !== 'platform_owner' && (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">Aniq ruxsatlar</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalog.map((p) => (
                  <label key={p.code} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newAdmin.permissions.includes(p.code)}
                      onChange={() =>
                        togglePerm(newAdmin.permissions, (next) => setNewAdmin({ ...newAdmin, permissions: next }), p.code)
                      }
                      className="mt-0.5"
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
            >
              Adminni yaratish
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Permissions Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Admin ruxsatlari: ${editTarget?.full_name || ''}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Rol</label>
              <select
                value={editRole}
                onChange={(e) => {
                  const r = e.target.value as typeof editRole;
                  setEditRole(r);
                  setEditPerms(data?.roleDefaults?.[r] || []);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="platform_owner">Platforma Egasi (To‘liq)</option>
                <option value="billing_admin">Moliya & Obuna Admini</option>
                <option value="operations_admin">Operatsion Admin</option>
                <option value="support_admin">Texnik Kuzatuvchi</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Holat</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as 'active' | 'disabled')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="active">Faol</option>
                <option value="disabled">Faolsizlantirilgan</option>
              </select>
            </div>
          </div>

          {editRole !== 'platform_owner' && (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">Ruxsatlar</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalog.map((p) => (
                  <label key={p.code} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={editPerms.includes(p.code)}
                      onChange={() => togglePerm(editPerms, setEditPerms, p.code)}
                      className="mt-0.5"
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
            >
              Saqlash
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
