/**
 * Public service URLs for X-Road configuration on the VM.
 *
 * Uses the browser hostname so operators can copy/paste into Central Server
 * and Security Server without editing IP addresses by hand.
 */
export interface ServiceUrls {
  host: string;
  ui: string;
  api: string;
  ocsp: string;
  tsa: string;
  acme: string;
  caCert: string;
  caCertViaUi: string;
  crl: string;
  crlViaUi: string;
}

export function getServiceUrls(): ServiceUrls {
  const host = window.location.hostname || 'localhost';
  const proto = window.location.protocol === 'https:' ? 'https' : 'http';
  const uiPort = window.location.port || '3001';

  return {
    host,
    ui: `${proto}://${host}:${uiPort}`,
    api: `${proto}://${host}:8888`,
    ocsp: `${proto}://${host}:8888/ocsp`,
    tsa: `${proto}://${host}:8899`,
    acme: `${proto}://${host}:8887`,
    caCert: `${proto}://${host}:8888/certs/ca.cert.pem`,
    caCertViaUi: `${proto}://${host}:${uiPort}/certs/ca.cert.pem`,
    crl: `${proto}://${host}:8888/crl/ca.crl.pem`,
    crlViaUi: `${proto}://${host}:${uiPort}/crl/ca.crl.pem`,
  };
}
