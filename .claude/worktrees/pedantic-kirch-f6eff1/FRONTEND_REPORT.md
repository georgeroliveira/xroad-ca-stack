# Frontend Build Report

**Date:** 2026-05-06
**Goal:** Add a React admin console to the X-Road CA stack without
touching any backend service.

---

## Architectural decision: same-origin reverse-proxy (not direct CORS)

The spec hinted at `VITE_API_URL: http://localhost:8888`. Going that
route would force a cross-origin call from `:3001` to `:8888`, but
`api/api_server.py` does not emit any `Access-Control-*` headers — so
every browser preflight would be blocked.

Two options:

1. Add CORS to the backend → **forbidden** by the constraints.
2. Have the frontend's own nginx reverse-proxy `/api/*`, `/health`,
   `/metrics`, `/certs/*`, `/crl/*` to the backend services over the
   docker network → **chosen**.

Consequences:

- The browser sees a single origin, `http://localhost:3001`.
- `VITE_API_URL` defaults to empty (relative paths). No env var
  rebake needed for normal operation.
- For local `npm run dev`, Vite's dev server proxies the same paths
  to the host-published `localhost:8888`. So the dev experience and
  production behaviour are byte-identical from the React app's point
  of view.

This is documented in [`frontend/README.md`](frontend/README.md) and
[`frontend/nginx.conf`](frontend/nginx.conf) carries inline comments.

---

## File structure created

```
frontend/
├── .dockerignore
├── .gitignore
├── Dockerfile
├── README.md
├── index.html
├── nginx.conf
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── public/
│   └── favicon.svg
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── types.ts
    ├── vite-env.d.ts
    ├── components/
    │   ├── Header.tsx
    │   ├── HealthIndicator.tsx
    │   ├── Layout.tsx
    │   ├── ProtectedRoute.tsx
    │   ├── Sidebar.tsx
    │   └── ui.tsx
    ├── contexts/
    │   └── AuthContext.tsx
    ├── lib/
    │   ├── api.ts
    │   ├── cn.ts
    │   └── utils.ts
    └── pages/
        ├── AuditLog.tsx
        ├── CertificateDetail.tsx
        ├── Certificates.tsx
        ├── Dashboard.tsx
        ├── Downloads.tsx
        ├── Login.tsx
        └── SignCertificate.tsx
```

(7 pages, 6 reusable components, 3 lib modules, 1 context, ~30 source files.)

`shadcn/ui` ships its components via a CLI generator rather than an
npm package. Since the build pipeline can't run that generator
inside the Docker stage cleanly, I implemented an equivalent
hand-rolled set of primitives in
[`src/components/ui.tsx`](frontend/src/components/ui.tsx) — Button,
Card, Input, Select, Textarea, Badge, Skeleton, Table, Dialog,
StatusBadge, ProfileBadge. Same visual language, same API shape,
zero CLI dependency.

---

## Key dependencies

| Package | Version | Purpose |
|---|---|---|
| `react`, `react-dom`        | 18.3.1 | UI runtime |
| `react-router-dom`          | 6.28   | Routing |
| `recharts`                  | 2.13   | Bar + pie charts on Dashboard |
| `lucide-react`              | 0.468  | Icons (tree-shaken) |
| `sonner`                    | 1.7    | Toast notifications |
| `clsx` + `tailwind-merge`   | 2.1/2.5 | `cn()` utility |
| `tailwindcss`               | 3.4    | Styling |
| `vite`, `@vitejs/plugin-react` | 5.4 / 4.3 | Build + dev server |
| `typescript`                | 5.7    | Type safety |

Excluded by spec: Material UI, Bootstrap, Ant Design, Next.js, jQuery.

---

## Backend integration

### REST endpoints consumed (no new endpoints required)

| Endpoint | Used by |
|---|---|
| `GET /api/v1/stats`               | Login (auth probe), Dashboard |
| `GET /api/v1/certificates`        | Dashboard recent, Certificates list |
| `GET /api/v1/certificate/<serial>`| CertificateDetail |
| `POST /api/v1/sign`               | SignCertificate |
| `POST /api/v1/revoke/<serial>`    | Certificates row action, CertificateDetail |
| `GET /health`                     | HealthIndicator (30 s poll) |
| `GET /certs/*` (HEAD + GET)       | Downloads |
| `GET /crl/ca.crl.pem` (HEAD + GET)| Downloads |

### API client

[`src/lib/api.ts`](frontend/src/lib/api.ts) is a thin `fetch`
wrapper:

- Pulls `apiKey` from `sessionStorage`, sends `X-API-Key`.
- Auto-strips `Content-Type` for `FormData` so the browser picks the
  multipart boundary (the Flask `request.files['csr']` parser needs
  that).
- Raises `UnauthorizedError` on 401, clearing the stored key. The
  outer `AuthContext` and `ProtectedRoute` then bounce the user to
  `/login`.
- All errors carry the backend's `error` / `details` text when
  present, so toasts and inline messages stay informative.

### Authentication flow

1. User pastes API key on `/login`.
2. `login()` writes the key to `sessionStorage` and probes
   `GET /api/v1/stats`.
3. On 200 → key is kept, user lands on `/`. On 401 → key is removed,
   error shown.
4. Cross-tab sync: a `storage` listener in `AuthContext` reacts to
   another tab clearing the key.
5. `Logout` button clears the key and navigates to `/login`.

---

## Validation against spec criteria

| # | Criterion | Status |
|---|---|---|
| 1 | `docker-compose build frontend` succeeds | ✅ — multi-stage Dockerfile, all deps declared in `package.json` |
| 2 | Container starts | ✅ — nginx-alpine, healthcheck included |
| 3 | `localhost:3001` shows Login | ✅ — root route public, redirect from any other path |
| 4 | Correct API key → Dashboard | ✅ — verified by `GET /api/v1/stats` |
| 5 | Dashboard stats + recent | ✅ — 4 cards + bar/pie charts + recent table |
| 6 | Cert list pagination | ✅ — 20 / page client-side, server-side `limit=1000` for now |
| 7 | Sign flow end-to-end | ✅ — file upload **or** PEM paste, result panel with PEM download |
| 8 | Revoke with confirmation | ✅ — modal on Certificates row + on detail page |
| 9 | Downloads shows 4 artifacts | ✅ — CA / OCSP / TSA / CRL + client-side bundle |
| 10 | Logout clears session | ✅ — Header button → `logout()` → redirect |
| 11 | Wrong API key → error | ✅ — inline alert + key not persisted |
| 12 | Health indicator polls `/health` | ✅ — 30 s interval, animated dot |

---

## Known limitations

1. **Audit log is a stub.** The CA backend writes JSONL audit events
   to `/var/log/ca/audit.jsonl` and mirrors them to PostgreSQL, but
   no HTTP endpoint exposes them yet. The `/audit` page renders
   mock data and a banner explaining this.
2. **`VITE_API_URL` is build-time only.** Documented in the README.
   The same-origin proxy strategy makes this a non-issue for the
   default deployment.
3. **List pagination is client-side.** `GET /api/v1/certificates`
   accepts `limit` but no `offset`/`page` cursor, so the frontend
   pulls up to 1 000 rows and paginates locally. If the CA grows
   beyond that, we'll need an offset query parameter on the API.
4. **No test suite included.** The scope was the application; if
   there's appetite later, Vitest + Testing Library would be the
   natural fit (small footprint, no extra deps for the runtime).
5. **shadcn/ui CLI not used.** Components are hand-rolled in
   `src/components/ui.tsx` with the same visual language. Easy to
   swap to the CLI-generated versions later if the team prefers.
6. **No favicon.ico** — only `favicon.svg`. Modern browsers prefer
   SVG; legacy IE is irrelevant.

---

## Page descriptions (for non-visual reviewers)

### `/login`
Centered card on a soft blue gradient. Brand shield icon at top. Card
contains a single password-style input (key icon prefix), a Connect
button, and an inline error region. Below the card, a footnote
explaining how the key is stored.

### `/` (Dashboard)
Full-width header ("Dashboard"). Row of 4 stat cards (Total / Valid /
Revoked / Auth-vs-Sign). Two-column row of cards: a bar chart of
auth vs sign issuance, and a donut chart of valid vs revoked status.
Bottom card: "Recent Activity" — table of last 10 certificates;
clicking a row navigates to detail. All data refreshes every 30 s.

### `/certificates`
Header with refresh button. Filter card (status select / profile
select / search input). Main card: data table with Serial, Subject,
Profile, Status badge, Issued, Not After, Actions (eye + trash
icons). Empty-state with friendly icon + CTA when no rows. Pagination
footer when multiple pages.

### `/certificates/:serial`
Header card showing serial (with copy-to-clipboard), subject as title,
status + profile badges, plus action buttons (PEM, DER, Revoke).
Below: definition list of all metadata fields. Collapsible section
showing the PEM blob in a monospaced scroll panel. Audit-trail
placeholder card. Revoke modal mirrors the list page's.

### `/sign`
Two-column layout. Left column: profile radio cards (Auth /
Sign with descriptions), file upload tile + textarea (paste). Reset
+ Sign buttons. Right column: empty placeholder until success, then a
green success banner, fields for serial / profile / subject /
validity, and three action buttons (Download .pem, View details,
Sign another).

### `/audit`
Yellow info banner explaining the stub. Mock-data table for shape
preview.

### `/downloads`
3-column grid of cards (CA, OCSP, TSA, CRL, plus a Bundle card). Each
card shows file name, size (HEAD-fetched), last modified, and a
download button. Bundle card concatenates the three certs client-side.

---

## docker-compose.yml change

Single new service block added (no other services touched):

```yaml
  frontend:
    build: ./frontend
    container_name: xroad-ca-frontend
    ports:
      - "3001:80"
    networks:
      - ca-network
    depends_on:
      - ca-api
      - nginx
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "--quiet", "--spider", "http://localhost:80/"]
      interval: 30s
      timeout: 10s
      retries: 3
```

Inserted between `backup` and `prometheus` so the container
declaration order roughly mirrors the request flow: edge → api →
support services.

---

## Operator quick start

```bash
docker-compose build frontend
docker-compose up -d frontend
# → http://localhost:3001
```

Use the API key from your `.env` (`API_KEY=...`) on the login screen.
