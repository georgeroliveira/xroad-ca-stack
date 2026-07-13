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
