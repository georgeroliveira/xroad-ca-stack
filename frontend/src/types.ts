export type Profile = 'auth' | 'sign';
export type CertStatus = 'valid' | 'revoked';

export interface Stats {
  total_certificates: number;
  valid_certificates: number;
  revoked_certificates: number;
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
  status: 'revoked';
  serial: string;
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
