import type {
  AuditLogListResponse, AuditLogParams,
  CertificateDetail, HealthResponse, ListParams, ListResponse,
  Profile, RevokeResponse, SetupInitializeRequest, SetupInitializeResponse,
  SetupStatus, SignResponse, Stats,
} from '@/types';

// Empty default => same-origin paths (resolved by the frontend nginx proxy
// in Docker, by Vite's dev proxy in `npm run dev`).
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Unauthorized') {
    super(401, message);
    this.name = 'UnauthorizedError';
  }
}

interface CallOpts extends Omit<RequestInit, 'body'> {
  body?: BodyInit;
  /** When true, omit the X-API-Key header (used by /health). */
  noAuth?: boolean;
}

async function call<T>(path: string, opts: CallOpts = {}): Promise<T> {
  const headers = new Headers(opts.headers);

  if (!opts.noAuth) {
    const key = sessionStorage.getItem('apiKey');
    if (key) headers.set('X-API-Key', key);
  }

  // Don't override Content-Type for FormData — let the browser pick the boundary.
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });

  if (res.status === 401) {
    sessionStorage.removeItem('apiKey');
    throw new UnauthorizedError();
  }

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
      if (body?.details) msg += ` — ${body.details}`;
    } catch { /* not JSON */ }
    throw new ApiError(res.status, msg);
  }

  // 204 / empty body guard.
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) return res.json() as Promise<T>;
  return undefined as T;
}

export const api = {
  health: () => call<HealthResponse>('/health', { noAuth: true }),

  getSetupStatus: () => call<SetupStatus>('/api/v1/setup/status', { noAuth: true }),

  initializeCa: (payload: SetupInitializeRequest) =>
    call<SetupInitializeResponse>('/api/v1/setup/initialize', {
      method: 'POST',
      noAuth: true,
      body: JSON.stringify(payload),
    }),

  getStats: () => call<Stats>('/api/v1/stats'),

  listCertificates: (params: ListParams = {}) => {
    const sp = new URLSearchParams();
    if (params.status)  sp.set('status',  params.status);
    if (params.profile) sp.set('profile', params.profile);
    if (params.limit)   sp.set('limit',   String(params.limit));
    const qs = sp.toString();
    return call<ListResponse>(`/api/v1/certificates${qs ? `?${qs}` : ''}`);
  },

  getCertificate: (serial: string) =>
    call<CertificateDetail>(`/api/v1/certificate/${encodeURIComponent(serial)}`),

  signCertificate: (csrFile: File | Blob, profile: Profile) => {
    const fd = new FormData();
    fd.append('csr', csrFile, 'csr.pem');
    fd.append('profile', profile);
    return call<SignResponse>('/api/v1/sign', { method: 'POST', body: fd });
  },

  revokeCertificate: (serial: string) =>
    call<RevokeResponse>(`/api/v1/revoke/${encodeURIComponent(serial)}`, { method: 'POST' }),

  listAuditLog: (params: AuditLogParams = {}) => {
    const sp = new URLSearchParams();
    if (params.event_type) sp.set('event_type', params.event_type);
    if (params.serial)    sp.set('serial', params.serial);
    if (params.limit)       sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return call<AuditLogListResponse>(`/api/v1/audit-log${qs ? `?${qs}` : ''}`);
  },
};

export { API_BASE };
