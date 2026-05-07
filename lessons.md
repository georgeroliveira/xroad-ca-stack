# X-Road CA Docker Stack - Lessons Learned

> **Purpose:** Self-improvement loop per Boris Cherny's Claude Code methodology.  
> **Update rule:** After ANY user correction → add the pattern here.  
> **Read rule:** Review at start of every session.

---

## CRITICAL RULES — NEVER VIOLATE

### Architecture Rules

1. **NEVER recreate official X-Road templates from memory.** Always copy from `ansible-reference/templates/` or upstream `roles/xroad-ca/`. Bugs found 5x because of memory-recreated configs.

2. **NEVER assume Docker volume permissions match Dockerfile chown.** Volumes mount as root regardless. Always use entrypoint as root → fix perms → `su` to non-root user.

3. **NEVER use `rm -rf` on Docker volume mount points.** They are not regular directories. Clean their contents (`rm -rf path/*`) without removing the directory itself.

4. **NEVER share state files (index.txt, serial, CA.cnf) across containers via separate volumes.** OpenSSL `ca` command requires transactional consistency. Use single shared volume `ca-shared` for `/home/ca/CA/`.

5. **NEVER write SQL as raw strings.** Use SQLModel. We had bugs from string concatenation and column position mismatches.

### Security Rules

6. **NEVER use `==` for API key comparison.** Always `secrets.compare_digest()`. Timing attacks are real.

7. **NEVER expose stack traces in error responses.** They leak internal paths. Sanitize messages, log details internally with `request_id`.

8. **NEVER store API keys in URL params, query strings, localStorage, or VITE_* env vars.** Only sessionStorage or httpOnly cookies. Never bake secrets into bundles.

9. **NEVER skip body size limits.** Default Flask/FastAPI accepts unlimited uploads. Set max 50KB for CSRs.

10. **NEVER trust API responses.** Validate with Zod (frontend) or Pydantic (backend) — even your own API can return malformed data.

### Code Quality Rules

11. **NEVER use `Any` type in TypeScript or `any` annotations.** Use `unknown` and narrow. Type safety is the whole point.

12. **NEVER use `useEffect` for data fetching.** Use TanStack Query. Period.

13. **NEVER use `setInterval` for polling.** Use `refetchInterval` in TanStack Query.

14. **NEVER skip tests on critical paths.** Sign, revoke, validate, auth — these MUST have tests. Coverage % is meaningless without targeting.

15. **NEVER write functions > 40 lines.** Refactor.

---

## OPENSSL / PKI LESSONS

### `subjectKeyIdentifier` syntax

❌ `subjectKeyIdentifier = hash, issuer:always`  
✅ `subjectKeyIdentifier = hash`

The `, issuer:always` modifier is invalid for SKI — only valid for `authorityKeyIdentifier`. OpenSSL 3.5+ rejects this strictly with `hexstr2buf_sep:illegal hex digit`.

### `authorityKeyIdentifier` syntax

❌ `authorityKeyIdentifier = keyid:always, issuer:always`  
✅ `authorityKeyIdentifier = keyid,issuer:always`

The `keyid:always` form is invalid when followed by `, issuer:always`. OpenSSL parses `:always` as part of the keyid value.

### X-Road auth cert keyUsage

X-Road requires **4 bits** in keyUsage for auth certs:

```
keyUsage = critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
```

NOT just `digitalSignature`. Missing bits cause MTLS handshake failures with Security Servers.

### X-Road TSA cert keyUsage

❌ `keyUsage = critical, digitalSignature` (wrong)  
✅ `keyUsage = critical, nonRepudiation` (correct per X-Road TSP profile)

### `policy_anything` for X-Road sign certs

Must include `serialNumber = optional`. X-Road sign certs use `serialNumber=FI/cadev-ss1/GOV` field. Without it, OpenSSL refuses to issue.

### `copy_extensions = copy` is dangerous

CSR can inject arbitrary extensions into final cert. Remove it. Handle SAN explicitly in signing logic.

### OpenSSL behavior differs between `-extensions` and `-extfile`

You can't assume "if it works in extfile it works in CA.cnf section." OpenSSL parses them with different strictness. Validate both paths.

---

## PYTHON / CRYPTOGRAPHY LESSONS

### `cryptography.x509.NameOID` attributes

❌ `NameOID.C`, `NameOID.O`, `NameOID.CN` (don't exist)  
✅ `NameOID.COUNTRY_NAME`, `NameOID.ORGANIZATION_NAME`, `NameOID.COMMON_NAME`

Use explicit mapping when iterating short names:

```python
DN_ATTRS = {
    'C': x509.NameOID.COUNTRY_NAME,
    'O': x509.NameOID.ORGANIZATION_NAME,
    'CN': x509.NameOID.COMMON_NAME,
}
```

### Subprocess paths in containers

Don't hardcode `/home/ca/CA/scripts/sign.py` if scripts are copied to `/usr/local/bin/`. Different containers have different layouts. Use a config setting.

### Running non-root in Docker

Doesn't work via `USER ca` in Dockerfile when volumes mount as root. Pattern:

```dockerfile
ENTRYPOINT ["/entrypoint.sh"]
# entrypoint.sh runs as root, fixes perms, then su ca -c "init.sh"
```

---

## DOCKER COMPOSE LESSONS

### Single shared volume for stateful PKI files

OpenSSL `ca` command treats these as transactional:
- `index.txt` (cert database)
- `serial`, `crlnumber`
- `private/` (CA keys)
- `newcerts/` (issued certs)
- `csr/` (CSRs)
- `crl/` (revocation lists)

Splitting into separate volumes causes race conditions. Use single named volume `ca-shared` mounted at `/home/ca/CA/` on every service that needs read or write access.

### `version:` attribute is obsolete

Modern Docker Compose ignores `version: '3.8'` and warns. Remove from `docker-compose.yml`.

### External network for monitoring

Monitoring stack lives separately. Use external network:

```yaml
networks:
  ca-network:
    driver: bridge
  monitoring:
    external: true
    name: monitoring
```

Service that exposes metrics joins both networks. Network must be created beforehand: `docker network create monitoring`.

### Health checks for ALL services

Not just `ca-api`. OCSP, TSA, ACME need them too. Without healthchecks, `depends_on: condition: service_healthy` doesn't work.

---

## FASTAPI / BACKEND LESSONS

### Flask is unsuitable for production X-Road CA

Single-threaded by default. 4 simultaneous Security Server requests = 3 timeouts. Use FastAPI + Gunicorn + UvicornWorker.

### SQLModel over raw SQLAlchemy + Alembic for small projects

Under ~10 tables and infrequent schema changes, SQLModel + numbered `.sql` migration files is simpler and just as effective. Alembic adds complexity for marginal benefit.

### `request_id` propagation

Every request gets a UUID4 at middleware level. Every log line in that request must include it. Use `structlog.contextvars.bind_contextvars(request_id=...)`.

Without `request_id`: 2-hour debug sessions.  
With `request_id`: 30-second debugs.

### Hide `/docs` and `/redoc` in production

Swagger UI exposes API surface. Useful in dev, dangerous in production. Keep `/openapi.json` (for tooling) but disable UI:

```python
docs_url = "/docs" if settings.environment != "production" else None
```

### Tests on critical paths only

Don't chase coverage %. Test the things that, when broken, break customers:
- CSR validation (security)
- Signing logic (PKI)
- Revocation logic (PKI)
- Auth middleware (security)

15 well-targeted tests > 80% coverage of trivial code.

---

## REACT / FRONTEND LESSONS

### TanStack Query for ALL data fetching

No `useEffect + fetch`. No `setInterval`. No manual loading/error state. TanStack Query handles cache, retry, refetch, optimistic updates — all of it.

### Zod schemas for ALL API responses

Even your own API can change shape. Validate everything inbound:

```typescript
const data = StatsSchema.parse(await response.json());
```

This catches breaking changes immediately.

### react-hook-form + zod for ALL forms

No manual validation. No `useState` for every field. No spaghetti error handling.

### sessionStorage, NOT localStorage

API keys in localStorage persist forever and survive XSS. sessionStorage clears on tab close. Smaller blast radius.

### Lazy-load every route

```typescript
const Dashboard = lazy(() => import('./pages/dashboard'));
```

Initial bundle stays small. Routes load on demand. Lighthouse Performance score depends on this.

### Error boundaries per route, not just at top

If Dashboard crashes, don't crash the whole app. Wrap each lazy-loaded route in its own ErrorBoundary.

---

## DOCKER SECURITY LESSONS

### Non-root user is mandatory

`USER 1000` in Dockerfile. Volumes need to match this UID via entrypoint chown. Yes, more work. No, you don't get to skip it.

### Multi-stage builds

Build stage has compilers, dev tools, source code. Production stage has only the runtime artifact. Smaller image, smaller attack surface.

### Resource limits

Without `deploy.resources.limits`, one container can OOM the host. Set CPU and memory limits on every service.

### `read_only: true` filesystem when possible

For services that don't need to write to their own filesystem (frontend nginx, for example). Use `tmpfs` for the few writable paths needed.

---

## PROCESS LESSONS (HOW WE WORK)

### When converting Ansible to Docker

Always copy upstream templates. Never recreate from documentation. We had **5 PKI bugs** because the original Docker stack recreated CA.cnf from memory instead of copying from `ansible/roles/xroad-ca/files/home/ca/CA/CA.cnf`.

### Bugs come in layers

When you fix one architectural issue, the next layer of problems becomes visible. We fixed:
1. Permissions → revealed
2. Volume layout → revealed
3. Script paths → revealed
4. NameOID API → revealed
5. Extfile generation → revealed
6. CA.cnf syntax

Each fix unlocked the next bug. Don't expect "one fix solves everything."

### Validate every step

Don't write 10 fixes and run docker-compose once at the end. Validate after each change. We caught bugs early because we tested incrementally.

### Document architectural decisions immediately

The `BUGFIX_REPORT.md` and `FIX_REPORT.md` files saved hours when later iterations needed context. Without them, you forget WHY a fix was made and risk regressing.

---

## ANTI-PATTERNS WE FELL INTO

### "Quick fix" without root cause analysis

When the first sign error appeared, the temptation was to patch sign.py. The real bug was in CA.cnf — and re-appeared in sign profile path. Fix root causes, not symptoms.

### Trusting that "the constraint forbids me from changing X"

Earlier validation said "don't touch CA.cnf." That was wrong. When evidence showed CA.cnf had bugs, we updated the constraint. Constraints are guidance, not gospel. Empirical evidence trumps prior assumptions.

### Over-engineering for current scale

Initial plan included Loki + Alertmanager + Tempo + OpenTelemetry distributed tracing for a 2-Security-Server POC. That's wrong. Start with stdout JSON logs. Add observability stack when there are systems to observe.

### Under-engineering for known future scale

But `==` for API key comparison would NEVER be appropriate, regardless of scale. Some patterns are non-negotiable. Know which is which.

---

## CHECKLIST FOR NEW SESSIONS

At the start of every Claude Code session, verify:

- [ ] Have I read `tasks/lessons.md` (this file)?
- [ ] Are there relevant lessons for the task I'm about to do?
- [ ] Will my approach violate any "NEVER" rule above?
- [ ] If this is a fix: am I addressing root cause or symptom?
- [ ] If this is new code: have I checked similar code in the project for patterns?

After every user correction:

- [ ] Add the pattern to this file
- [ ] Write a "NEVER" or "ALWAYS" rule that prevents the same mistake
- [ ] Cross-reference to the file/line where the bug was

---

## CHANGELOG

| Date | Lesson Added | Trigger |
|------|--------------|---------|
| 2026-05-06 | extensions_auth keyUsage 4 bits | X-Road MTLS spec |
| 2026-05-06 | tsa_cert nonRepudiation | X-Road TSP spec |
| 2026-05-06 | policy_loose serialNumber | OpenSSL refusal |
| 2026-05-06 | Remove copy_extensions=copy | Security review |
| 2026-05-06 | Volumes mount as root | Permission denied |
| 2026-05-06 | rm -rf on volumes fails | Device or resource busy |
| 2026-05-06 | NameOID full names | AttributeError 'C' |
| 2026-05-06 | Single shared volume ca-shared | OpenSSL transactional |
| 2026-05-06 | subjectKeyIdentifier = hash only | hexstr2buf_sep error |
| 2026-05-06 | OpenSSL strictness varies between flags | Sign profile bug after auth fix |

---

**Update this file. Treat it as living documentation. Future you will thank present you.**
