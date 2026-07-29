# Reformulação frontend X-Road CA (Mosaic + Feng Shui)

Objetivo: interface administrativa única, responsiva, light/dark corretos,
inspirada estruturalmente no Cruip Mosaic local, com paleta semântica dos
cinco elementos. Stack preservada: React 18 + Vite + Tailwind 3 + React Router.

Escopo: **somente** `frontend/` (+ este arquivo e nota em `ARCHITECTURE.md`). Sem API/PKI/Docker.

## Plano

- [x] Inventário / git status preservado
- [x] Tokens Mosaic adaptados (gray/blue/sky/green/yellow/red) + classes semânticas
- [x] Primitivos: PageHeader, EmptyState, FormField, IconContainer, ui.tsx, CopyField
- [x] Shell: Layout, Sidebar, Header, ThemeToggle, HealthIndicator (drawer a11y)
- [x] TanStack Query + migrar fetches (refetchInterval, sem novos setInterval)
- [x] Dashboard (KPI + empty charts + Terra/teste)
- [x] X-Road Guide (timeline + CopyField)
- [x] Assinar CSR (fluxo 1–4 + empty result)
- [x] Certificados + detalhe (tabela/cards mobile)
- [x] Downloads (hierarquia CTA)
- [x] Registro de auditoria
- [x] Login + Setup
- [x] PT-BR microcopy
- [x] Build / typecheck / verificação visual
- [x] Revisão final neste arquivo

## Critérios

- NÃO migrar para Next/React 19/Tailwind 4.
- NÃO copiar branding Cruip.
- NÃO alterar contratos API.
- Violet Mosaic → azul/Água.
- brand alias = gray Mosaic para transição.

## Revisão final

### Itens concluídos

Todos os itens do plano acima.

### Arquivos alterados / criados (principais)

**Fundação**
- `frontend/tailwind.config.js`
- `frontend/src/index.css`
- `frontend/index.html` (`lang=pt-BR`)
- `frontend/package.json` / `package-lock.json` (`@tanstack/react-query`)
- `frontend/src/main.tsx` (`QueryClientProvider`)

**Primitivos**
- `frontend/src/components/PageHeader.tsx` (novo)
- `frontend/src/components/EmptyState.tsx` (novo)
- `frontend/src/components/FormField.tsx` (novo)
- `frontend/src/components/IconContainer.tsx` (novo)
- `frontend/src/components/ui.tsx`
- `frontend/src/components/CopyField.tsx`

**Shell**
- `Layout.tsx`, `Sidebar.tsx`, `Header.tsx`, `ThemeToggle.tsx`, `HealthIndicator.tsx`, `SetupGate.tsx`

**Páginas**
- Dashboard, XRoadGuide, SignCertificate, Certificates, CertificateDetail, Downloads, AuditLog, Login, Setup

**Charts**
- `chartjs-config.ts`, `CaProfileChart.tsx`, `CaStatusChart.tsx`, `DoughnutChart.tsx`

**Docs / tooling**
- `tasks/todo.md`, `ARCHITECTURE.md` (seção design system)
- `frontend/scripts/visual-check.mjs` (checagem visual local; saída em `scripts/visual-out/` ignorada)

### Decisões de design

- Tokens semânticos light/dark em CSS (`text-*`, `surface-*`, `status-*`) em vez de `dark:` ad hoc em centenas de nós.
- Mosaic gray/blue/sky/green/yellow/red adaptados ao Tailwind 3; violet Mosaic → azul (Água).
- Ações primárias em Metal (slate invertido no dark), não em azul saturado.
- Cor semântica ≈ 10–15% da UI; restante Metal/neutros.
- Ambiente de desenvolvimento = alerta Terra (âmbar), não badge decorativo.

### Como o Mosaic foi usado

Inspiração estrutural: sidebar wash, cards `rounded-xl` + `shadow-xs`, grid 12 colunas do dashboard, formulários/empty states densos, login centrado.

### O que foi adaptado (não copiado)

- Stack React 18 + Vite + RR (sem Next/Link/App Router).
- Sem Headless UI / Radix / assets / textos Cruip.
- Ícones Lucide (não pack Mosaic).
- Violet → blue para identidade X-Road/Água.

### Testes executados

| Comando | Resultado |
|---------|-----------|
| `npm run lint` (`tsc -b --noEmit`) | OK (aviso TS6310 pré-existente de referência `tsconfig.node.json`) |
| `npm run build` (`tsc -b && vite build`) | OK |
| Testes unitários frontend | Nenhum arquivo `*.test|*.spec` no frontend |
| `npm run preview` + Playwright `scripts/visual-check.mjs` | 112 screenshots; **0** overflow horizontal; **0** erros de console de app (com API mockada) |

### Larguras verificadas (Playwright)

320, 375, 480, 768, 1024, 1440, 1920 — light e dark.

### Rotas verificadas

- Públicas (CA não inicializada): `/setup`, `/login` (redireciona conforme `SetupGate`)
- Autenticadas (mock `initialized` + `sessionStorage` key): `/`, `/xroad`, `/sign`, `/certificates`, `/downloads`, `/audit`
- `/certificates/:serial` — não verificado com certificado real (ambiente visual sem API real)

### Limitações não verificadas

- Fluxo completo de assinatura/revogação/download contra API real neste ambiente (stack Docker local não estava em `localhost:3001`).
- `/setup` com CA já inicializada (redireciona para `/login` — comportamento preservado).
- Contrast audit automatizado WCAG com ferramenta dedicada (verificação visual + tokens semânticos).
- 1920 com dados densos de tabela longa.

### Riscos residuais

- Health/API indicador depende do proxy (`npm run dev` / nginx Docker); preview estático isolado exige mocks.
- Downloads ainda usa `useEffect` + HEAD para metadados (não polling; contrato inalterado).
- Charts Chart.js: tooltips/cores dark dependem de palette fixa; empty states usam `text-muted`.

### Escopo confirmado

`git diff --name-only` restrito a `frontend/**`, `tasks/todo.md`, `ARCHITECTURE.md` (+ alterações pré-existentes do usuário fora deste escopo, ex. `CLAUDE.md`, não tocadas intencionalmente nesta entrega).

---

# Dívidas técnicas registradas

## DÉBITO: consolidar as duas cópias de `sign.py` (e `revoke.py`) em fonte única

**Registrado em:** 2026-07-26, durante a correção do SAN de IP (ver `BUGFIX_REPORT.md`).
**Status:** aberto — NÃO implementar sem planejamento próprio.

### Problema

`sign.py` e `revoke.py` existem duas vezes no repositório, byte-idênticos,
alimentando imagens diferentes pelo mesmo caminho de destino:

| Fonte | Dockerfile | Imagem | Papel |
|---|---|---|---|
| `api/scripts/sign.py` | `api/Dockerfile:70` | `ca-api` | **assinador real** — `src/ca_operations.py` executa `python3 /usr/local/bin/sign.py <profile>` |
| `ca/scripts/sign.py` | `ca/Dockerfile:28` (`COPY scripts/`) | `ca`, `crl-updater` | cópia separada, mesmo destino |

Como os dois destinos são `/usr/local/bin/sign.py`, inspecionar o container
não distingue as origens. Toda correção precisa ser aplicada nas duas cópias
ou as imagens divergem silenciosamente. Já custou um diagnóstico errado nesta
tarefa (ver lição "Never infer a file's origin from its destination path").

Mitigação provisória em vigor: `api/tests/unit/test_sign_script.py::test_both_sign_script_copies_are_identical`
compara o SHA-256 das duas cópias e quebra a suíte se divergirem. Isso detecta
o drift, mas não elimina a duplicação. `SECURITY_AUDIT.md:340` já sinalizava a duplicação.

### Verificação: `ca/scripts/sign.py` é código morto?

**Evidência levantada (read-only, 2026-07-26) — indica que sim:**

- O único invocador de `sign.py` em todo o repositório é
  `api/src/ca_operations.py`, que roda **dentro do `ca-api`** e usa a cópia
  de `api/scripts/`.
- Do lado `ca`, nenhum caller: `ca/entrypoint.sh`, `ca/init.sh` e
  `ca/scripts/crl-updater.sh` não referenciam `sign.py` nem `revoke.py`.
  `entrypoint.sh` termina em `tail -f /dev/null`.
- O serviço `crl-updater` também constrói de `./ca`, mas seu entrypoint é
  `/usr/local/bin/crl-updater.sh` — ou seja, **o diretório `ca/scripts/`
  continua necessário por causa do `crl-updater.sh`**; apenas `sign.py` e
  `revoke.py` é que parecem mortos ali.

**Ressalva:** "sem caller no repositório" não é o mesmo que "inalcançável".
Um operador ainda pode rodar `docker compose exec ca python3 /usr/local/bin/sign.py`
manualmente — que é exatamente o caminho proibido que gerou o certificado
órfão de serial `0D` (assinado fora da API, ausente do PostgreSQL). Remover
as cópias do lado `ca` fecharia essa porta, o que é argumento a favor.

### Opções a avaliar (não decididas)

1. `api/Dockerfile` passa a `COPY ca/scripts/sign.py` e remove-se `api/scripts/`
   (fonte única em `ca/`). O build context do `ca-api` já é a raiz do repo
   (`context: .`), então isso funciona sem mudar o compose.
2. O inverso: fonte única em `api/scripts/`, e `ca/Dockerfile` deixa de copiar
   `sign.py`/`revoke.py` — coerente com "quem assina é o `ca-api`" e com o
   fechamento da porta de assinatura manual.
3. Extrair para um pacote Python compartilhado, instalado nas duas imagens.

Confirmar antes: se algum runbook, script de operação (`xroad-ca.sh`) ou
procedimento manual documentado depende de `sign.py` dentro do container `ca`.

---

# Auditoria de arquitetura — 2026-07-29

Mapa canônico: `docs/ARCHITECTURE.md` (marcado `[V]`/`[I]`/`[?]`).
O `ARCHITECTURE.md` da raiz virou ponteiro.

## Concluído

- [x] **Serial sem padding** — `serial_to_hex()` alinhado ao formato do OpenSSL;
      migração `002_normalize_serial_padding.sql`; `resolve_cert()` aceita as
      duas formas. Ver `BUGFIX_REPORT.md` (2026-07-29).
- [x] **`%` em migração** — trocado por `mod()`; psycopg2 interpreta `%` como
      placeholder porque `exec_driver_sql` chega em `do_execute` com dict vazio.
- [x] **Serial sequencial** — substituído por aleatório de ~127 bits escrito no
      arquivo `serial` dentro do lock (Fase A).
- [x] **Validade de 7300 dias hardcoded** — agora `CERT_VALIDITY_DAYS`,
      default 1095 (Fase A). Certificados antigos preservados.
- [x] **Revogação sem motivo** — reason codes RFC 5280 + `certificateHold`
      com unhold via `openssl ca -valid` (Fase A).
- [x] **`Content-Type` duplicado** em `/crl/` e `/certs/` — `add_header`
      acrescentava um segundo header; trocado por `default_type`.
- [x] **Skills concorrentes** — `xroad-ca-stack` consolidada em
      `architecture-first`; a segunda foi removida.

## Aberto

Numeração conforme a tabela de defeitos em `docs/ARCHITECTURE.md` §12.

- [ ] **(1) Certificado `0D` órfão** — em `index.txt`, ausente do banco, não
      revogável pela API. `[?]` não verificado nesta auditoria; exige ler
      `index.txt` em 10.70.4.46. Confirmar antes de agir:
      `docker compose exec -T ca grep -n ' 0D' /home/ca/CA/index.txt`
- [ ] **(2) `make backup` quebrado** — tara `/data/private`, `/data/certs`,
      `/data/db`; o serviço `backup` monta `/data/ca` e `/data/env`.
- [ ] **(3) `Makefile` em Compose v1** (`docker-compose`) num ambiente que roda
      v2. Verificar no servidor antes de trocar.
- [ ] **(4) Duplicação de `sign.py`/`revoke.py`** — ver débito acima, já detalhado.
- [ ] **(5) SAN que quebre linha seria truncado** — `extract_subject_alt_name`
      devolve só `lines[idx+1]`. `[?]` não testado.
- [ ] **(6) `Registered ID:` → `RID:`** não normalizado no override de SAN.
- [ ] **(7) Lock sem detecção de órfão** — processo morto entre `mkdir` e
      `rmdir` trava assinatura e revogação até `rmdir` manual.
- [ ] **(8) Migrations fora da suíte** — `verify_002.sh` cobre só a 002.
      Generalizar para as demais.
- [ ] **(9) `[ server_cert ]` do `CA.cnf` inalcançável** — decidir entre
      remover a seção ou expor o perfil.
- [ ] **(10) `autoindex on`** em `/crl/` e `/certs/` lista o diretório para
      qualquer um.
- [ ] **(11) `backup` grava `.env` em texto claro** ao lado do tarball da PKI.
      Tratar `./backups` como diretório de segredos.
- [ ] **(12) Healthcheck do `frontend`** sonda o próprio nginx (`wget --spider
      http://localhost:80/`) — passa com a API fora do ar.
- [ ] **(13) `.env` com espaços sem aspas** — `[?]` não reverificado.
- [ ] **(14) SUBJECT vazio na tela de detalhe** — o backend devolve
      `subject_dn` preenchido; é renderização. Rastrear no frontend.

## Pendente de servidor

- [ ] Aplicar migrações **002** e **003** no banco de 10.70.4.46. A suíte nunca
      executa `.sql`; o primeiro `ca-api` restart depois do deploy é o único
      exercício real. Observar `migration_applied` no log de startup.
- [ ] **Gate da Fase A** — bateria completa com Docker de pé (emitir → revogar
      com `keyCompromise` → CRL mostra reason → OCSP `revoked` → hold → unhold
      → OCSP `good`), e `api/migrations/verify_002.sh` contra o banco real.

## Próximos passos de auditoria

Prioridade em `docs/ARCHITECTURE.md` §15. Resumo: `ocsp/`, `tsa/` e `acme/`
têm cobertura zero de testes e montam `ca-shared`; `api/src/auth.py` é a única
coisa entre a rede e o `POST /sign`; `api/src/middleware.py`, `ca_init.py` e
`routes/setup.py` não foram lidos.

## Nota sobre o documento antigo

As seções de escalabilidade, alta disponibilidade, alertas futuros, compliance
(HSM, CP/CPS) e sizing do `ARCHITECTURE.md` original **não** foram trazidas
para o mapa novo: descreviam um sistema planejado, não o construído, e misturar
roadmap com mapa foi o que tornou o documento antigo perigoso. O texto integral
segue no histórico do git (`git show <commit-anterior>:ARCHITECTURE.md`). Se
virar roadmap de verdade, entra aqui como item com dono e critério.
