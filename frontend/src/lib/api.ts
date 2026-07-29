import type {
  AuditLogListResponse, AuditLogParams,
  CertificateDetail, HealthResponse, ListParams, ListResponse,
  Profile, RevocationReason, RevokeResponse, SetupInitializeRequest,
  SetupInitializeResponse, SetupStatus, SignResponse, Stats,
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

/**
 * Map API failures to operator-facing PT-BR copy.
 * FastAPI unmatched routes often return the raw English "Not Found".
 */
export function humanizeApiError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  if (err.status === 401) return 'Sessão expirada. Faça login novamente.';
  if (err.status === 403) return 'Acesso negado para esta operação.';
  if (err.status === 404 || /^not found$/i.test(err.message.trim())) {
    return 'Recurso não encontrado nesta versão da API. Se o problema persistir, reconstrua o serviço ca-api.';
  }
  if (err.status === 502 || err.status === 503 || err.status === 504) {
    return 'API temporariamente indisponível. Tente novamente em instantes.';
  }
  if (/^HTTP \d+$/.test(err.message) || /^[A-Za-z][A-Za-z0-9 _-]*$/.test(err.message)) {
    // Prefer known PT fallbacks when the server message is terse English.
    if (/^(unauthorized|forbidden|bad request|internal server error)$/i.test(err.message)) {
      return fallback;
    }
  }
  return err.message || fallback;
}

/**
 * Specialized copy when GET /api/v1/audit-log is missing (stale ca-api image).
 */
export function auditApiErrorMessage(err: unknown): string {
  if (err instanceof ApiError && (err.status === 404 || /^not found$/i.test(err.message.trim()))) {
    return (
      'O endpoint /api/v1/audit-log não está disponível no ca-api em execução. '
      + 'Reconstrua e reinicie o serviço ca-api (não basta atualizar só o frontend).'
    );
  }
  return humanizeApiError(err, 'Falha ao carregar o registro de auditoria');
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

  /** Omit `reason` for RFC 5280 unspecified; `certificateHold` suspends. */
  revokeCertificate: (serial: string, reason?: RevocationReason) =>
    call<RevokeResponse>(`/api/v1/revoke/${encodeURIComponent(serial)}`, {
      method: 'POST',
      ...(reason ? { body: JSON.stringify({ reason }) } : {}),
    }),

  /** Lift a certificateHold, returning the certificate to valid. */
  unholdCertificate: (serial: string) =>
    call<RevokeResponse>(`/api/v1/unhold/${encodeURIComponent(serial)}`, { method: 'POST' }),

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
