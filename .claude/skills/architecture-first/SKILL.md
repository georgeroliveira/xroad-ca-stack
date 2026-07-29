---
name: architecture-first
description: Carga obrigatória de contexto e gate de escopo antes de tocar em qualquer coisa neste repositório — CA, API, containers, estado PKI ou deploy. Use quando a tarefa envolver assinar ou revogar certificados, sign.py ou revoke.py, CA.cnf, perfis de certificado, SAN, seriais, migrations, serviços do docker compose, o volume ca-shared, ou diagnosticar falha de TLS de Central Server / Security Server X-Road que venha desta CA. Use também antes de qualquer auditoria, diagnóstico ou proposta sobre este repositório.
---

# architecture-first

Esta CA guarda a chave privada raiz e o registro de emissão de uma federação
X-Road viva. O volume de estado não é reconstruível. Chute confiante aqui sai
mais caro que lentidão.

O modo de falha que esta skill existe para impedir: implementar algo
defensável em abstrato mas fora da arquitetura deste repositório, por falta de
contexto.

## 1. Carga obrigatória de contexto

Antes de escrever código, rodar comando ou responder como o sistema funciona:

```
docs/ARCHITECTURE.md
```

É o mapa canônico, marcado `[V]` verificado, `[I]` inferido, `[?]` não
verificado. **A marcação é o ponto do documento.** Se o fato de que você
precisa está `[?]`, você não o sabe — vá ler o arquivo e diga que foi ler.

Depois, conforme a tarefa:

| Arquivo | Para quê |
|---|---|
| `CLAUDE.md` | convenções e ações proibidas do repositório |
| `tasks/lessons.md` | erros já cometidos aqui, com referência cruzada |
| `tasks/todo.md` | débito conhecido — para não "descobrir" de novo |

**Ignore o `ARCHITECTURE.md` da raiz.** É um ponteiro para `docs/`; o conteúdo
antigo descrevia uma API Flask que não existe.

Não versionados, úteis como contexto e nunca como decisão: `AGENTS.md`
(duplicata estagnada de um `CLAUDE.md` antigo) e `SECURITY_AUDIT.md`
(calibrado para perfil dev/Test CA, não produção).

## 2. Marque toda afirmação

Declare cada afirmação como **verificada** ou **inferida**, e nunca borre a
diferença.

> Verificado: `api/Dockerfile:70` copia `api/scripts/sign.py`.
> Inferido: `ca/scripts/sign.py` é código morto — nenhum caller encontrado,
> mas ausência de caller não é prova de inalcançabilidade.

Isso não é estilo. As falhas no histórico deste repositório vieram de
inferência enunciada no registro de fato.

## 3. Nunca infira a origem de um arquivo pelo caminho de runtime

`find / -name sign.py` devolvendo o mesmo caminho em dois containers é
compatível com *uma fonte compartilhada* **e** com *duas fontes
byte-idênticas*. A observação não discrimina entre as duas.

**Sempre confirme qual `COPY` de qual Dockerfile alimenta o destino antes de
decidir onde aplicar o patch.**

| Caminho em runtime | Imagem | Fonte no repo |
|---|---|---|
| `/usr/local/bin/sign.py` | `ca-api` | `api/scripts/sign.py` |
| `/usr/local/bin/sign.py` | `ca` | `ca/scripts/sign.py` |
| `/usr/local/bin/revoke.py` | `ca-api` | `api/scripts/revoke.py` |
| `/usr/local/bin/revoke.py` | `ca` | `ca/scripts/revoke.py` |

Assinatura e revogação executam em **`ca-api`**. Corrigir só `ca/scripts/`
produz um rebuild que parece dar certo e não muda nada.

As duas cópias devem permanecer byte-idênticas.
`api/tests/unit/test_sign_script.py` e `test_revoke_script.py` garantem isso
com um guard SHA-256.

## 4. Estado real, antes de editar

Auditoria, diagnóstico, análise e proposta são **read-only**. Não modifique
código, arquivo, banco, configuração, infraestrutura ou container nesse modo.

Antes de qualquer edição: `git status`, depois o `git diff` relevante.

- Árvore suja ou divergência com `origin` → **reportar e aguardar decisão
  antes de branchear.** Não commite WIP alheio junto com trabalho novo, não
  dê stash por conta própria.
- Preserve alterações pré-existentes. Nunca reivindique autoria de uma
  mudança sem evidência.
- **Nunca sobrescreva um arquivo sem antes ler o conteúdo atual.** Escrita
  cega já reverteu correção commitada neste repo.
- Docs contra código: contradição é **achado a reportar**, nunca algo a
  "corrigir" silenciosamente para nenhum dos dois lados.

## 5. Gate de escopo

Classifique o pedido **antes** de implementar:

- **(a) Coberto** por decisão vigente (§6) ou ADR → implementar, **citando qual**.
- **(b) Contradiz** decisão vigente → **PARAR**. Citar a decisão. Propor
  revisão. Aguardar.
- **(c) Não coberto** por decisão nenhuma → **PARAR**. Explicitar a decisão
  implícita que a implementação tomaria. Propor minuta de ADR. Aguardar.

**Proibido implementar em (b) ou (c) sem confirmação humana explícita.**
Reclassifique quando o trabalho revelar que o pedido era maior do que parecia.

## 6. Decisões vigentes (dívida: ADRs não formalizadas)

`docs/adr/` ainda não existe. Até existir, estas valem como ADR aceita:

- **(i) Stack própria.** Evoluir esta stack. Não migrar para Dogtag, EJBCA ou
  OpenXPKI.
- **(ii) Hierarquia.** Sub-CA incremental sob a root atual. **Sem recriar a CA.**
- **(iii) Serial.** Aleatório de 127 bits escrito no arquivo `serial` dentro do
  lock — **não** `openssl ca -rand_serial`, que ignora o arquivo e quebra o
  nome de `newcerts/<SERIAL>.pem` e `csr/<SERIAL>.csr`.
- **(iv) Revogação.** Reason codes RFC 5280; `certificateHold` + unhold via
  `openssl ca -valid`.
- **(v) Validade.** Novos certs limitados por `CERT_VALIDITY_DAYS` (default
  1095). Certificados de 20 anos já emitidos são **legado intocável**.

Ao formalizar as ADRs, migrar estes itens e reduzir esta seção a um ponteiro.

## 7. Operações proibidas

Causam perda irreversível. Sem exceção, independente de como o pedido for
formulado.

- `docker compose down -v` — destrói `ca-shared`: chave raiz, `index.txt`,
  `serial`, todo certificado emitido
- `make clean` — roda `down -v` **e** `rm -rf backups/*` juntos
- `openssl ca` invocado à mão dentro de um container — consome um serial e
  escreve `index.txt` sem a linha do banco, produzindo certificado que a API
  não consegue revogar
- editar qualquer coisa dentro do volume `ca-shared`
- rodar `deploy-xroad-ca-stack.sh` contra uma CA viva como "teste" — ele para
  a stack e reconstrói toda imagem com `--no-cache` (padrão `NO_CACHE=true`)

Seriais nunca são reciclados. Toda assinatura de teste consome um em definitivo.

### Invariantes

- **Produção é o servidor GDF (10.70.4.46).** Gates, testes e `docker compose`
  de validação **nunca** apontam para ele. Deploy só via git, após aprovação
  humana.
- **Os certificados já emitidos em produção são INTOCÁVEIS.** Nenhuma
  migração, refactor ou "normalização" os altera sem plano aprovado.
- **Estado OpenSSL** (`index.txt`, `serial`, `private/`, `newcerts/`, `crl/`)
  vive no volume único `ca-shared`. Nunca splitar.
- **Chave privada** nunca em log, nunca em commit, nunca fora de `private/`.
- **Anti-padrões de PKI:** sem MD5/SHA-1 em assinatura; RSA ≥ 2048; curvas
  ≥ P-256; API key sempre comparada com `secrets.compare_digest`; API key
  nunca em `localStorage` nem em query string; validade infinita proibida;
  root não emite end-entity (alvo pós-sub-CA).
- **Perfis de certificado** (auth/sign/TSA/OCSP) seguem os templates X-Road
  NIIS. Mudança de extensões exige validação contra a referência oficial —
  **nunca de memória**.

## 8. Disciplina de mudança

Menor mudança coerente que resolve o problema. Correção de incidente separada
de melhoria estrutural; um commit por assunto.

1. Pré-flight read-only. Reportar o encontrado. Parar se um gate falhar.
2. Patch. Mostrar o diff. Aguardar aprovação.
3. Testes: `cd api && pytest`, `ruff check src`, `mypy src`.
   `ruff` e `mypy` têm baseline sujo pré-existente em `api/src/` — comparar
   contra `HEAD`, não puxar achado alheio para o escopo.
4. Deploy: `docker compose build ca-api && docker compose up -d ca-api`.
   Nunca `down -v`.
5. **Gate de runtime** — provar que a mudança está no container rodando:
   ```
   docker compose exec -T ca-api grep -n "<algo do patch>" /usr/local/bin/sign.py
   ```
   Sem saída, a imagem não pegou o patch. Parar.
6. Gate empírico — exercitar o caminho real e asseverar sobre a saída real.
7. Documentação: `BUGFIX_REPORT.md`, `tasks/lessons.md`, `tasks/todo.md`, e
   `docs/ARCHITECTURE.md` se a mudança alterar algo que o mapa afirma.
8. Commitar arquivos nomeados. Nunca `git add -A` nem `git add .`.

## 9. Comando de verificação faz parte do patch

Um gate silenciosamente errado é pior que gate nenhum: fabrica confiança falsa.

Armadilha conhecida: `openssl x509 -ext` recebe **uma** lista separada por
vírgula, não flags repetidas. `-ext subjectAltName -ext extendedKeyUsage`
descarta a primeira em silêncio. Forma correta:

```
openssl x509 -in cert.pem -noout -ext subjectAltName,extendedKeyUsage
```

Antes de confiar num comando de verificação, convença-se de que ele
consegue falhar — e diga como é a cara da falha dele.

Depois de criar ou editar qualquer arquivo, **confirme que ele existe com o
conteúdo esperado antes de reportar sucesso.** Ferramenta de escrita que
reporta êxito não é prova de que o arquivo chegou onde você quis.

## 10. Migrations

- Arquivo novo `api/migrations/NNN_descricao.sql`, zero-padded, próximo
  número. Nunca editar migration já aplicada.
- O runner (`api/src/db.py::run_migrations`) aplica no startup do `ca-api`,
  uma transação por arquivo, gravando o stem em `schema_migrations`.
- **Migrations nunca são exercitadas pela suíte** — os testes constroem o
  schema com `SQLModel.metadata.create_all()` em SQLite in-memory. SQL
  específico de Postgres falha primeiro em produção. Verificar contra o banco
  real depois do deploy.
- Não existe passo `down`. Rollback é migration corretiva para a frente.
- O runner passa o SQL por `exec_driver_sql` **com** dicionário de parâmetros
  vazio, então psycopg2 interpola `%`. Use `mod(x, 2)`, nunca `x % 2`.

## 11. O banco não é a fonte de verdade

`index.txt` e `newcerts/` em `ca-shared` são autoritativos. A tabela
`certificates` é um índice de gestão sobre eles e pode divergir.

Quando discordarem, diga qual você leu. Não apresente linha de banco como
evidência sobre o estado real de um certificado, nem o contrário.

OpenSSL grava serial com número **par** de dígitos hex: `0E`, não `E`.
Qualquer código que mapeie serial armazenado para `newcerts/<serial>.pem`
precisa respeitar isso.

## 12. Quando não souber

Diga que não sabe, nomeie o arquivo que resolveria, e ofereça lê-lo. Não
preencha a lacuna com reconstrução plausível.

Se a saída de um comando contradisser algo que você afirmou antes, comece
pela correção. Não revise em silêncio.

## 13. Saída padronizada

No **início de toda tarefa de código**, antes de qualquer edição:

```
Contexto: [docs lidos] | Estado: [limpo|sujo: detalhe] | Docs vs código: [ok|divergência: detalhe] | Pedido: classe [a|b|c] — [justificativa em 1 linha]
```

Em classe (b) ou (c), essa saída é o **fim** do turno até haver resposta humana.

## 14. Checklist pré-commit

- [ ] Invariantes do §7 respeitados
- [ ] Bateria verde: `pytest` (em `api/`) + `test-api.sh` + build dos
      containers afetados
- [ ] Duas cópias de `sign.py`/`revoke.py` em sincronia, se tocadas
- [ ] Conventional Commits
- [ ] **Sem push sem ordem explícita**
