export type Profile = 'auth' | 'sign';
/** `hold` is RFC 5280 certificateHold: revoked, but reversible via unhold. */
export type CertStatus = 'valid' | 'revoked' | 'hold';

/** RFC 5280 reason codes the API accepts on revoke. */
export type RevocationReason =
  | 'unspecified'
  | 'keyCompromise'
  | 'cACompromise'
  | 'affiliationChanged'
  | 'superseded'
  | 'cessationOfOperation'
  | 'certificateHold';

export interface Stats {
  total_certificates: number;
  valid_certificates: number;
  revoked_certificates: number;
  held_certificates: number;
  auth_certificates: number;
  sign_certificates: number;
}

export interface CertificateSummary {
  serial: string;
  profile: Profile;
  status: CertStatus;
  subject: string;
  issued_at: string | null;
  revoked_at: string | null;
  reason: RevocationReason | null;
  not_before: string | null;
  not_after: string | null;
}

export interface CertificateDetail extends CertificateSummary {
  certificate: string | null;
}

export interface SignResponse {
  serial: string;
  certificate: string;
  profile: Profile;
  subject: string;
  not_before: string;
  not_after: string;
}

export interface RevokeResponse {
  status: CertStatus;
  serial: string;
  reason: RevocationReason | null;
}

export interface ListResponse {
  certificates: CertificateSummary[];
  count: number;
}

export interface HealthResponse {
  status: string;
  timestamp: string;
}

export interface ListParams {
  status?: CertStatus;
  profile?: Profile;
  limit?: number;
}

export interface CaIdentity {
  organization: string;
  ca_common_name: string;
  ocsp_common_name: string;
  tsa_common_name: string;
  initialized_at?: string | null;
}

export interface SetupStatus {
  initialized: boolean;
  identity: CaIdentity | null;
}

export interface SetupInitializeRequest {
  organization: string;
  ca_common_name?: string;
  ocsp_common_name?: string;
  tsa_common_name?: string;
}

export interface SetupInitializeResponse {
  status: 'initialized';
  identity: CaIdentity;
}

export interface AuditLogEntry {
  id: number;
  timestamp: string;
  event_type: string;
  serial: string | null;
  actor: string | null;
  details: Record<string, unknown> | null;
}

export interface AuditLogListResponse {
  entries: AuditLogEntry[];
  count: number;
}

export interface AuditLogParams {
  event_type?: string;
  serial?: string;
  limit?: number;
}
