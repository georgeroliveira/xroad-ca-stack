import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Search, Trash2, FileText, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Input,
  ProfileBadge, Select, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatDate, truncateMiddle } from '@/lib/utils';
import type { CertificateSummary, CertStatus, Profile } from '@/types';

const PAGE_SIZE = 20;
const HARD_LIMIT = 1000;

export default function Certificates() {
  const navigate = useNavigate();
  const [items, setItems] = useState<CertificateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | CertStatus>('all');
  const [profileFilter, setProfileFilter] = useState<'all' | Profile>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revokeTarget, setRevokeTarget] = useState<CertificateSummary | null>(null);
  const [revoking, setRevoking] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listCertificates({
        status:  statusFilter  === 'all' ? undefined : statusFilter,
        profile: profileFilter === 'all' ? undefined : profileFilter,
        limit:   HARD_LIMIT,
      });
      setItems(res.certificates);
      setPage(1);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load certificates');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, profileFilter]);

  useEffect(() => { refresh(); }, [refresh]);

  // Client-side serial search.
  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter((c) =>
      c.serial.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q),
    );
  }, [items, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const onRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api.revokeCertificate(revokeTarget.serial);
      toast.success(`Revoked ${truncateMiddle(revokeTarget.serial, 16)}`);
      setRevokeTarget(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Revocation failed');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Certificates</h1>
          <p className="mt-1 text-sm text-gray-500">
            All certificates issued by this CA. {items.length > 0 && (
              <span>{filtered.length.toLocaleString()} match{filtered.length === 1 ? '' : 'es'}.</span>
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-gray-600">Status</span>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | CertStatus)}
              >
                <option value="all">All</option>
                <option value="valid">Valid</option>
                <option value="revoked">Revoked</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-gray-600">Profile</span>
              <Select
                value={profileFilter}
                onChange={(e) => setProfileFilter(e.target.value as 'all' | Profile)}
              >
                <option value="all">All</option>
                <option value="auth">Auth</option>
                <option value="sign">Sign</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-gray-600">Search serial / subject</span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="e.g. 0x1A2B…"
                  className="pl-9"
                />
              </div>
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="px-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-6 py-4">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
            </div>
          ) : pageItems.length === 0 ? (
            <EmptyState onSign={() => navigate('/sign')} hasFilter={!!search || statusFilter !== 'all' || profileFilter !== 'all'} />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Serial</TH>
                  <TH>Subject</TH>
                  <TH>Profile</TH>
                  <TH>Status</TH>
                  <TH className="whitespace-nowrap">Issued</TH>
                  <TH className="whitespace-nowrap">Not After</TH>
                  <TH className="text-right">Actions</TH>
                </TR>
              </THead>
              <TBody>
                {pageItems.map((c) => (
                  <TR key={c.serial}>
                    <TD className="font-mono text-xs">{truncateMiddle(c.serial, 18)}</TD>
                    <TD className="max-w-xs truncate" title={c.subject}>{c.subject}</TD>
                    <TD><ProfileBadge profile={c.profile} /></TD>
                    <TD><StatusBadge status={c.status} /></TD>
                    <TD className="whitespace-nowrap">{formatDate(c.issued_at)}</TD>
                    <TD className="whitespace-nowrap">{formatDate(c.not_after)}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="icon" variant="ghost"
                          aria-label="View certificate"
                          onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {c.status === 'valid' && (
                          <Button
                            size="icon" variant="ghost"
                            aria-label="Revoke certificate"
                            onClick={() => setRevokeTarget(c)}
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 px-6 py-3 text-sm">
            <span className="text-gray-600">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}>
                Previous
              </Button>
              <Button size="sm" variant="outline"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog
        open={revokeTarget !== null}
        onClose={() => !revoking && setRevokeTarget(null)}
        title="Revoke certificate?"
        description="This action cannot be undone. The certificate will be added to the next CRL."
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)} disabled={revoking}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onRevoke} loading={revoking}>
              Revoke
            </Button>
          </>
        }
      >
        {revokeTarget && (
          <div className="space-y-2 text-sm">
            <div>
              <span className="text-gray-500">Serial:</span>{' '}
              <span className="font-mono">{revokeTarget.serial}</span>
            </div>
            <div>
              <span className="text-gray-500">Subject:</span>{' '}
              <span>{revokeTarget.subject}</span>
            </div>
            <div>
              <span className="text-gray-500">Profile:</span>{' '}
              <Badge tone={revokeTarget.profile === 'auth' ? 'blue' : 'gray'}>
                {revokeTarget.profile}
              </Badge>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function EmptyState({ onSign, hasFilter }: { onSign(): void; hasFilter: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
        <FileText className="h-6 w-6 text-gray-400" />
      </div>
      <p className="text-sm font-medium text-gray-700">
        {hasFilter ? 'No certificates match the current filters.' : 'No certificates yet.'}
      </p>
      <p className="mb-4 mt-1 text-xs text-gray-500">
        {hasFilter ? 'Try widening or clearing your filters.' : 'Sign your first certificate to get started.'}
      </p>
      {!hasFilter && <Button onClick={onSign}>Sign a certificate</Button>}
    </div>
  );
}
