---
name: architecture-first
description: Carga obrigatória de contexto arquitetural e gate de escopo antes de qualquer implementação neste repositório. Use ANTES de editar código, criar migração, mudar perfil de certificado, alterar docker-compose ou tocar em estado da CA. Classifica o pedido contra as decisões vigentes e para quando o pedido não estiver coberto.
---

# architecture-first

## 1. PROPÓSITO

Implementar somente o que a arquitetura deste projeto cobre.

Na dúvida, propor a decisão (minuta de ADR) e aguardar — nunca codificar por
iniciativa própria. O modo de falha que esta skill existe para impedir é
implementar algo defensável em abstrato mas fora da arquitetura deste
repositório, por falta de contexto.

## 2. CARGA OBRIGATÓRIA DE CONTEXTO

Nesta ordem, **antes de qualquer edição**:

| # | Arquivo | Estado hoje |
|---|---|---|
| a | `CLAUDE.md` | regras de trabalho do projeto |
| b | `ARCHITECTURE.md` | arquitetura declarada |
| c | `docs/adr/` | **não existe ainda** — ver dívida abaixo |
| d | `tasks/lessons.md` | gotchas acumulados de correções anteriores |
| e | `AGENTS.md` | ler por último, se presente |

**(b) ATENÇÃO CONHECIDA:** `ARCHITECTURE.md` contém trechos desatualizados
(ex.: cita Flask; o código é FastAPI — ver `api/src/main.py`). Em qualquer
contradição, **O CÓDIGO É A VERDADE** — e a divergência é para reportar, não
para silenciar.

**(e) ATENÇÃO:** `AGENTS.md` é duplicata estagnada de um `CLAUDE.md` antigo e
**não está versionada** (existe em disco, nunca foi commitada). Onde os dois
divergirem, vale o `CLAUDE.md`.

Também não versionado: `SECURITY_AUDIT.md` (revisão estática, calibrada para
perfil dev/Test CA, não produção). Útil como contexto, não como decisão.

### DÍVIDA DECLARADA: ADRs não formalizadas

`docs/adr/` ainda não existe. Até existir, **estas são as decisões vigentes** e
têm o mesmo peso de uma ADR aceita:

- **(i) Stack própria.** Evoluir esta stack. Não migrar para Dogtag, EJBCA ou
  OpenXPKI.
- **(ii) Hierarquia.** Sub-CA incremental sob a root atual, quando for o caso.
  **Sem recriar a CA.**
- **(iii) Serial.** Aleatório de 127 bits, escrito no arquivo `serial` dentro do
  lock — **não** `openssl ca -rand_serial`, que ignora o arquivo e quebra o
  nome de `newcerts/<SERIAL>.pem` e `csr/<SERIAL>.csr`.
- **(iv) Revogação.** Reason codes RFC 5280; `certificateHold` + unhold via
  `openssl ca -valid`.
- **(v) Validade.** Novos certs limitados por `CERT_VALIDITY_DAYS` (default
  1095). Os certificados de 20 anos já emitidos são **legado intocável**.

Ao formalizar as ADRs, migrar estes itens para `docs/adr/` e reduzir esta
seção a um ponteiro.

## 3. VERIFICAÇÃO DE ESTADO REAL

`git status` e `git log -3` **antes de editar**.

- Árvore suja ou divergência com `origin` → **reportar e aguardar decisão antes
  de branchear**. Não commitar WIP alheio junto com trabalho novo, não fazer
  stash por conta própria.
- Docs contra código: contradição é **achado a reportar**, nunca algo a
  "corrigir" silenciosamente para nenhum dos dois lados.

## 4. GATE DE ESCOPO

Classificar o pedido **antes** de implementar:

- **(a) Coberto** por decisão vigente (§2c) ou ADR → implementar, **citando qual**.
- **(b) Contradiz** decisão vigente → **PARAR**. Citar a decisão. Propor revisão.
  Aguardar.
- **(c) Não coberto** por nenhuma decisão → **PARAR**. Explicitar a decisão
  implícita que a implementação tomaria. Propor minuta de ADR. Aguardar.

**Proibido implementar em (b) ou (c) sem confirmação humana explícita.**

Reclassificar quando o trabalho revelar que o pedido era maior do que parecia.

## 5. INVARIANTES DESTE PROJETO

Violação = parar imediatamente.

- **Produção é o servidor GDF (10.70.4.46).** Gates, testes e `docker compose`
  de validação **nunca** apontam para ele. Deploy só via git, após aprovação
  humana.
- **Os certificados emitidos em produção (serials `01..0F`, 15 válidos) são
  INTOCÁVEIS.** Nenhuma migração, refactor ou "normalização" os altera sem
  plano aprovado.
- **Estado OpenSSL** (`index.txt`, `serial`, `private/`, `newcerts/`, `crl/`)
  vive no volume único `ca-shared`. Nunca splitar, nunca editar à mão.
- **Chave privada** nunca em log, nunca em commit, nunca fora de `private/`.
- **Anti-padrões de PKI:** sem MD5/SHA-1 em assinatura; RSA ≥ 2048; curvas
  ≥ P-256; comparação de API key sempre constant-time
  (`secrets.compare_digest`); API key nunca em `localStorage` nem em query
  string; validade infinita proibida; root não emite end-entity (alvo
  pós-sub-CA).
- **Perfis de certificado** (auth/sign/TSA/OCSP) seguem os templates X-Road
  NIIS. Mudança de extensões exige validação contra a referência oficial —
  **nunca de memória**.

### Armadilhas operacionais que já morderam este repo

- `sign.py` e `revoke.py` existem em **duas cópias byte-idênticas**
  (`ca/scripts/` e `api/scripts/`), assadas em imagens diferentes. O container
  `ca-api` executa a **dele**. Editar as duas, sempre — há teste de sha256
  guardando isso.
- `ca/CA/CA.cnf` é **template de seed**, não config viva. Editar só afeta
  volumes novos.
- Migração já aplicada em `api/migrations/` **nunca** é editada; escrever uma
  nova numerada.
- `pytest` **não executa** os `.sql` (o schema de teste vem dos modelos
  SQLModel em SQLite). Migração só é exercida de verdade no gate com Postgres.

## 6. SAÍDA PADRONIZADA

Emitir no **início de toda tarefa de código**, antes de qualquer edição:

```
Contexto: [docs lidos] | Estado: [limpo|sujo: detalhe] | Docs vs código: [ok|divergência: detalhe] | Pedido: classe [a|b|c] — [justificativa em 1 linha]
```

Em classe (b) ou (c), a saída é o **fim** do turno até haver resposta humana.

## 7. CHECKLIST PRÉ-COMMIT

- [ ] Invariantes do §5 respeitados
- [ ] Bateria verde: `pytest` (em `api/`) + `test-api.sh` + build dos
      containers afetados
- [ ] Duas cópias de `sign.py`/`revoke.py` em sincronia, se tocadas
- [ ] Conventional Commits
- [ ] **Sem push sem ordem explícita**
