import React, { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Database, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { ACTION_LABELS_UZ, formatBytes, formatDateTime, formatNumber } from '../lib/format.ts';
import { KpiCard, StatusIndicator, Surface, TableSkeleton } from '../components/UI.tsx';

type LogTab = 'events' | 'errors' | 'security' | 'activity' | 'notifications';

export const MonitoringPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<LogTab>('events');
  const [error, setError] = useState<string | null>(null);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/monitoring');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonitoring();
  }, [loadMonitoring]);

  const markNotificationRead = async (id: number) => {
    await apiFetch(`/api/admin/monitoring/notifications/${id}/read`, { method: 'POST' });
    await loadMonitoring();
  };

  const markAllRead = async () => {
    await apiFetch('/api/admin/monitoring/notifications/read-all', { method: 'POST' });
    await loadMonitoring();
  };

  if (loading && !data) return <TableSkeleton rows={8} />;

  const stats = data?.systemStats || {};
  const db = data?.database || {};
  const tableCounts = db.tableCounts || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tizim Monitoringi va Jurnallar
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Foydalanuvchilar soni, ma‘lumotlar bazasi diagnostikasi, xatoliklar, xavfsizlik va tizim bildirishnomalari
          </p>
        </div>
        <button
          type="button"
          onClick={loadMonitoring}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Tekshirish
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Tizimdagi jami foydalanuvchilar"
          value={formatNumber(stats.totalSystemUsers)}
          hint={`${formatNumber(stats.tenantUsersCount)} biznes xodimi · ${formatNumber(stats.adminUsersCount)} admin`}
        />
        <KpiCard
          label="Jami bizneslar"
          value={formatNumber(stats.totalBusinesses)}
          hint={`${formatNumber(stats.activeAdminSessions)} faol admin sessiya`}
        />
        <KpiCard
          label="Ma‘lumotlar bazasi holati"
          value={db.status === 'connected' ? 'Ulangan' : 'Uzilgan'}
          tone="emerald"
          hint={`${db.engine || 'SQLite'} · ${db.latencyMs ?? 0} ms`}
        />
        <KpiCard
          label="O‘qilmagan bildirishnomalar"
          value={formatNumber(stats.unreadNotifications)}
          tone={stats.unreadNotifications > 0 ? 'amber' : 'default'}
          hint={`Xatoliklar: ${data?.errorLogs?.length || 0} · Xavfsizlik: ${data?.securityLogs?.length || 0}`}
        />
      </div>

      {/* Database Status Details */}
      <Surface
        title="Ma‘lumotlar bazasi diagnostikasi"
        subtitle="Jonli SQLite WAL ulanishi va jadvallar hajmi"
        right={
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Database className="h-3.5 w-3.5 text-emerald-600" />
            <span className="font-mono-num">{formatBytes(db.fileSizeBytes || 0)}</span>
          </div>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Bizneslar', count: tableCounts.businesses },
            { label: 'Obunalar', count: tableCounts.business_subscriptions },
            { label: 'To‘lovlar', count: tableCounts.subscription_payments },
            { label: 'Adminlar', count: tableCounts.admin_users },
            { label: 'Tizim loglari', count: tableCounts.system_logs },
            { label: 'Audit yozuvlari', count: tableCounts.admin_audit_logs },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">{item.label}</p>
              <p className="mt-1 font-mono-num text-base font-semibold text-slate-900 dark:text-white">
                {formatNumber(item.count)}
              </p>
            </div>
          ))}
        </div>
      </Surface>

      {/* Logs & Notifications */}
      <Surface>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { key: 'events', label: `So‘nggi hodisalar (${data?.recentEvents?.length || 0})` },
                { key: 'errors', label: `Xatoliklar (${data?.errorLogs?.length || 0})` },
                { key: 'security', label: `Xavfsizlik (${data?.securityLogs?.length || 0})` },
                { key: 'activity', label: `Faoliyat tarixi (${data?.activityHistory?.length || 0})` },
                { key: 'notifications', label: `Bildirishnomalar (${data?.notifications?.length || 0})` },
              ] as Array<{ key: LogTab; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === t.key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-[#0F172A] dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'notifications' && stats.unreadNotifications > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Barchasini o‘qilgan deb belgilash
            </button>
          )}
        </div>

        {(tab === 'events' || tab === 'errors' || tab === 'security') && (
          <div className="overflow-x-auto">
            {(() => {
              const rows =
                tab === 'events' ? data?.recentEvents : tab === 'errors' ? data?.errorLogs : data?.securityLogs;
              if (!rows || rows.length === 0) {
                return <p className="py-8 text-center text-xs text-slate-500">Ushbu bo‘limda yozuvlar topilmadi</p>;
              }
              return (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="pb-2.5 font-medium">Daraja</th>
                      <th className="pb-2.5 font-medium">Hodisa va tavsif</th>
                      <th className="pb-2.5 font-medium">Manba / IP</th>
                      <th className="pb-2.5 text-right font-medium">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {rows.map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2.5 pr-4">
                          <StatusIndicator status={l.severity} />
                        </td>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{l.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{l.message}</p>
                        </td>
                        <td className="py-2.5 pr-4 font-mono-num text-[11px] text-slate-500">
                          {l.business_name || l.actor_email || 'Tizim'} {l.ip_address ? `· ${l.ip_address}` : ''}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-[11px] text-slate-400">
                          {formatDateTime(l.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })()}
          </div>
        )}

        {tab === 'activity' && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {(data?.activityHistory || []).map((act: any) => (
              <div key={act.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {ACTION_LABELS_UZ[act.action] || act.action}
                  </span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {act.admin_email || 'Tizim'}
                    {act.business_name ? ` · ${act.business_name}` : ''}
                  </span>
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">{formatDateTime(act.created_at)}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'notifications' && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {(data?.notifications || []).map((n: any) => (
              <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <StatusIndicator status={n.severity} />
                    <span className="font-semibold text-slate-900 dark:text-white">{n.title}</span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{n.message}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-num text-[11px] text-slate-400">{formatDateTime(n.created_at)}</span>
                  {n.is_read === 0 && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      O‘qildi
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
};
