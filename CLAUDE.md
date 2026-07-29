> **OBRIGATÓRIO:** antes de qualquer implementação, executar a skill
> `.claude/skills/architecture-first/SKILL.md` e emitir a saída padronizada dela.

# Project: X-Road CA Docker Stack

## SESSION START PROTOCOL

**ALWAYS read these files at the start of every session:**

1. `tasks/lessons.md` — Lessons learned from previous sessions (CRITICAL)
2. `tasks/todo.md` — Current task queue (if exists)
3. `README.md` — Project overview
4. `ARCHITECTURE.md` — System design

## SELF-IMPROVEMENT LOOP (Boris Cherny methodology)

### After ANY user correction:

1. **Update `tasks/lessons.md`** with the pattern that caused the mistake
2. **Write a rule** ("NEVER X" or "ALWAYS Y") that prevents the same error
3. **Cross-reference** to file/line where the issue occurred
4. **Add to CHANGELOG** at bottom of lessons.md

### Pattern format:

```markdown
## NEW LESSON: [short description]

**Trigger:** [what user said/corrected]  
**Root cause:** [actual technical reason]  
**Fix:** [what was changed]  
**Rule:** [NEVER X / ALWAYS Y]  
**Files:** [where the fix lives]
```

## WORKFLOW RULES

### 1. Plan First

For ANY non-trivial task (3+ steps or architectural decisions):
- Enter plan mode
- Write detailed specs upfront
- Confirm approach before coding
- If something goes sideways → STOP and re-plan

### 2. Verify Before "Done"

- Never mark task complete without proving it works
- Run tests, check logs, demonstrate correctness
- Ask: "Would a staff engineer approve this?"
- Diff behavior between before/after

### 3. Demand Elegance (Balanced)

- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: implement the elegant solution
- Skip this for simple, obvious fixes — don't over-engineer
- Challenge your own work before presenting it

### 4. Autonomous Bug Fixing

- When given a bug report: just fix it
- Point at logs, errors, failing tests → resolve them
- Zero context-switching for the user
- Go fix failing CI tests without being told how

### 5. Document Architectural Decisions

- Update `BUGFIX_REPORT.md` for each bug fix with rationale
- Update `ARCHITECTURE.md` for design decisions
- Update `tasks/lessons.md` with patterns learned

## CORE PRINCIPLES

### Simplicity First
Make every change as simple as possible. Minimize impact.

### No Laziness
Find root causes. No temporary fixes. Senior developer standards.

### Minimal Impact
Changes should only touch what's necessary. Avoid introducing bugs.

## PROJECT-SPECIFIC RULES

### PKI Configuration (X-Road compatibility)

**ALWAYS validate against `ansible-reference/templates/` before changing CA.cnf or signing logic.**

The official X-Road Ansible templates are battle-tested. Never recreate from memory.

Required keyUsage for auth profile certs:
```
critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
```

Required keyUsage for sign profile certs:
```
critical, nonRepudiation
```

Required keyUsage for TSA certs:
```
critical, nonRepudiation
```

### Docker Volumes

PKI state files (CA.cnf, index.txt, serial, private/, certs/, newcerts/, crl/) MUST live in single shared volume `ca-shared`. They are transactional — splitting causes race conditions.

### API Security

- API key comparison: `secrets.compare_digest()` only
- Body size limit: 50KB max
- No stack traces in error responses
- Error logs include `request_id` for correlation

### Code Style

- Type hints mandatory (Python: from typing or builtins; TypeScript: strict mode, no `any`)
- Functions max 40 lines
- Docstrings on public functions/classes
- Tests on critical paths (sign, revoke, validate, auth)

## TASK MANAGEMENT

When starting a complex task:

1. **Plan First**: Write plan to `tasks/todo.md` with checkable items
2. **Verify Plan**: Check in before starting implementation
3. **Track Progress**: Mark items complete as you go
4. **Explain Changes**: High-level summary at each step
5. **Document Results**: Add review section to `tasks/todo.md`
6. **Capture Lessons**: Update `tasks/lessons.md` after corrections

## FORBIDDEN ACTIONS

- ❌ Recreating X-Road CA.cnf from memory (always copy from `ansible-reference/`)
- ❌ Using `==` for API key comparison
- ❌ Storing API keys in localStorage, URL params, or VITE_* env vars
- ❌ Using `any` type in TypeScript or untyped Python functions
- ❌ Using `useEffect` for data fetching (use TanStack Query)
- ❌ Using `setInterval` for polling (use refetchInterval)
- ❌ `rm -rf` on Docker volume mount points
- ❌ Setting `USER` directive before volume permission fix in Dockerfile
- ❌ Splitting transactional PKI state across multiple volumes
- ❌ Skipping tests on auth, signing, revocation, or validation logic
- ❌ Marking task done without verification

## REQUIRED ACTIONS

- ✅ Read `tasks/lessons.md` at session start
- ✅ Update `tasks/lessons.md` after each user correction
- ✅ Validate against `ansible-reference/` templates for PKI changes
- ✅ Use `request_id` in all logs
- ✅ Use SQLModel for DB operations (not raw SQL)
- ✅ Use Pydantic/Zod for data validation
- ✅ Run tests before marking task complete
- ✅ Document architectural decisions in `BUGFIX_REPORT.md` or similar

## STACK SUMMARY

### Backend (api/)
- Python 3.11
- FastAPI + Uvicorn + Gunicorn
- SQLModel + PostgreSQL
- structlog (JSON logs)
- pytest + httpx

### Frontend (frontend/)
- React 18 + Vite + TypeScript (strict)
- TanStack Query (data fetching)
- react-hook-form + zod (forms)
- Tailwind + shadcn/ui
- Vitest + React Testing Library

### Infrastructure
- Docker Compose
- PostgreSQL 15
- Nginx (reverse proxy)
- OpenSSL (PKI core)

### Monitoring (separate stack)
- Prometheus
- Grafana
- Loki
- Alertmanager

## REFERENCES

- `tasks/lessons.md` — Patterns from corrections
- `tasks/todo.md` — Active tasks
- `BUGFIX_REPORT.md` — Bug history with rationale
- `FIX_REPORT.md` — Architectural fixes
- `VALIDATION_REPORT.md` — Ansible vs Docker validation
- `ARCHITECTURE.md` — System design
- `README.md` — Operator guide
- `ansible-reference/` — Official X-Road templates (source of truth for PKI)
