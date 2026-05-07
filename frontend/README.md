# X-Road CA Frontend

React 18 + Vite + TypeScript + Tailwind admin console for the X-Road
Test CA. Talks to the existing REST API; no backend changes required.

## Local development

```bash
cd frontend
npm install
npm run dev
```

The dev server listens on `http://localhost:5173`. It proxies the
following paths to `localhost:8888` (the published nginx port of the
running stack), so you can run `docker-compose up -d` for the backend
and `npm run dev` for the frontend at the same time:

- `/api/*`
- `/health`, `/metrics`
- `/certs/*`, `/crl/*`

If the backend is on a different host/port, edit the `proxy` block in
[`vite.config.ts`](./vite.config.ts).

## Build

```bash
npm run build      # type-check + bundle into ./dist
npm run preview    # serve ./dist locally on :4173
```

## Run via Docker (recommended)

The frontend ships as a service in the project's root
`docker-compose.yml`:

```bash
cd ..
docker-compose up -d frontend
```

It is exposed on **http://localhost:3001**. The container's nginx
reverse-proxies `/api/*`, `/health`, `/metrics`, `/certs/*`, `/crl/*`
to the corresponding backend services on the docker network — that's
how we avoid CORS without modifying the API.

## Environment variables

| Var | Where | Default | Effect |
|---|---|---|---|
| `VITE_API_URL` | build time only | `''` (same-origin) | Prepended to every API path. Leave empty when running behind the bundled nginx (which already proxies). Set to `http://localhost:8888` for browser-direct calls during dev (this assumes CORS is open). |

`VITE_*` vars are inlined at `npm run build` and **cannot** be changed
at container start. To target a different backend, rebuild the image
with `--build-arg` plumbing or edit `nginx.conf`.

## Authentication

API key only. Login = `GET /api/v1/stats` with `X-API-Key`. On 200, the
key is persisted to `sessionStorage` (lifetime = current tab). On 401
anywhere in the app, the key is cleared and the user is bounced to
`/login`.

## File structure

```
frontend/
├─ Dockerfile          multi-stage: node20-alpine builder + nginx-alpine runtime
├─ nginx.conf          SPA routing + reverse-proxy to ca-api & nginx
├─ vite.config.ts      build config + dev proxy
├─ tailwind.config.js  Tailwind 3.4 with brand palette
├─ index.html          single SPA entry
└─ src/
   ├─ main.tsx         React entry, mounts BrowserRouter + AuthProvider + Toaster
   ├─ App.tsx          route table
   ├─ types.ts         API response types
   ├─ index.css        Tailwind directives
   ├─ lib/             api client (fetch wrapper), helpers, cn()
   ├─ contexts/        AuthContext
   ├─ components/      Layout, Sidebar, Header, HealthIndicator, ProtectedRoute, ui.tsx
   └─ pages/           Login, Dashboard, Certificates, SignCertificate, CertificateDetail, AuditLog, Downloads
```

## Pages

| Path | Component | Notes |
|---|---|---|
| `/login`               | `Login`             | API-key form, verifies via `GET /api/v1/stats` |
| `/`                    | `Dashboard`         | 4 stat cards, bar + pie charts, recent activity (auto-refresh 30s) |
| `/certificates`        | `Certificates`      | Filter by status/profile, search, paginate, revoke |
| `/certificates/:serial`| `CertificateDetail` | Full details, PEM/DER download, revoke |
| `/sign`                | `SignCertificate`   | Profile selector, file upload **or** PEM paste, result panel |
| `/audit`               | `AuditLog`          | Stub with mock data; real endpoint not yet exposed |
| `/downloads`           | `Downloads`         | CA, OCSP, TSA, CRL + client-side bundle generator |

## Bundle layout

`vite.config.ts` splits vendor code into:

- `react-vendor` — react, react-dom, react-router-dom
- `charts` — recharts
- `index` — application code

This keeps the initial JS payload modest (target < 500 KB gzipped).
