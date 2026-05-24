import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  CheckCircle2, FileText, Layers, ShieldOff,
} from 'lucide-react';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
  ProfileBadge, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatDate, truncateMiddle } from '@/lib/utils';
import type { CertificateSummary, Stats } from '@/types';
import { toast } from 'sonner';

const REFRESH_MS = 30_000;

const STATUS_COLORS = ['#1C9B72', '#ef4444']; // accent green / red
const PROFILE_COLORS = ['#1B2340', '#2E4A73']; // brand-600 / brand-500

function StatCard({
  label, value, icon: Icon, accent, loading,
}: {
  label: string;
  value: string | number;
  icon: ComponentType<{ className?: string }>;
  accent: string;
  loading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500">{label}</p>
            <div className="mt-1.5 text-3xl font-semibold text-gray-900">
              {loading ? <Skeleton className="h-8 w-16" /> : value}
            </div>
          </div>
          <div className={`rounded-lg p-3 ${accent}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<CertificateSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const fetchAll = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([
        api.getStats(),
        api.listCertificates({ limit: 10 }),
      ]);
      setStats(s);
      setRecent(list.certificates);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load dashboard';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const id = window.setInterval(fetchAll, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [fetchAll]);

  const profileData = stats ? [
    { name: 'Auth', value: stats.auth_certificates },
    { name: 'Sign', value: stats.sign_certificates },
  ] : [];

  const statusData = stats ? [
    { name: 'Valid',   value: stats.valid_certificates },
    { name: 'Revoked', value: stats.revoked_certificates },
  ] : [];

  const totalProfile = profileData.reduce((acc, d) => acc + d.value, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">Overview of issued certificates and recent activity.</p>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total" value={stats?.total_certificates ?? 0}
          icon={FileText} accent="bg-gray-100 text-gray-700" loading={loading} />
        <StatCard label="Valid" value={stats?.valid_certificates ?? 0}
          icon={CheckCircle2} accent="bg-green-100 text-green-700" loading={loading} />
        <StatCard label="Revoked" value={stats?.revoked_certificates ?? 0}
          icon={ShieldOff} accent="bg-red-100 text-red-700" loading={loading} />
        <StatCard
          label="Auth / Sign"
          value={stats ? `${stats.auth_certificates} / ${stats.sign_certificates}` : '0 / 0'}
          icon={Layers} accent="bg-brand-100 text-brand-700" loading={loading}
        />
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Certificates by Profile</CardTitle>
            <CardDescription>Auth vs. Sign certificates issued by this CA.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : totalProfile === 0 ? (
                <EmptyChart label="No certificates issued yet." />
              ) : (
                <ResponsiveContainer>
                  <BarChart data={profileData} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {profileData.map((_, i) => (
                        <Cell key={i} fill={PROFILE_COLORS[i % PROFILE_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status Distribution</CardTitle>
            <CardDescription>Valid vs. revoked across all profiles.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              {loading ? (
                <Skeleton className="h-full w-full" />
              ) : (stats?.total_certificates ?? 0) === 0 ? (
                <EmptyChart label="No certificates to chart yet." />
              ) : (
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {statusData.map((_, i) => (
                        <Cell key={i} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
          <CardDescription>Last 10 certificates issued.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-6">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : recent && recent.length > 0 ? (
            <Table>
              <THead>
                <TR>
                  <TH>Serial</TH>
                  <TH>Subject</TH>
                  <TH>Profile</TH>
                  <TH>Status</TH>
                  <TH>Issued</TH>
                </TR>
              </THead>
              <TBody>
                {recent.map((c) => (
                  <TR
                    key={c.serial}
                    className="cursor-pointer"
                    onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                  >
                    <TD className="font-mono text-xs">{truncateMiddle(c.serial, 18)}</TD>
                    <TD className="max-w-xs truncate">{c.subject}</TD>
                    <TD><ProfileBadge profile={c.profile} /></TD>
                    <TD><StatusBadge status={c.status} /></TD>
                    <TD className="whitespace-nowrap">{formatDate(c.issued_at)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <p className="px-6 py-8 text-center text-sm text-gray-500">
              No certificates yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-gray-400">
      {label}
    </div>
  );
}
