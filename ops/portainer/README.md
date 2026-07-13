# Portainer (opcional)

Painel Docker separado do stack da CA. **Não** entra no `docker-compose.yml`
principal — mesmo padrão do monitoramento externo.

## Subir

Na VM (Linux):

```bash
cd /opt/.script-xroad/xroad-ca-stack/ops/portainer
docker compose up -d
```

Primeiro acesso: abra `https://127.0.0.1:9443` (ou use túnel SSH) e crie o
usuário admin. Aceite o certificado autoassinado do Portainer.

### Túnel SSH (recomendado)

A porta fica só em localhost por padrão:

```bash
ssh -L 9443:127.0.0.1:9443 user@IP-DA-VM
```

No browser local: `https://localhost:9443`

### Expor na rede (não recomendado sem firewall)

Em `docker-compose.yml`, troque:

```yaml
- "127.0.0.1:9443:9443"
```

por:

```yaml
- "9443:9443"
```

e restrinja a origem no firewall da VM.

## Parar

```bash
cd /opt/.script-xroad/xroad-ca-stack/ops/portainer
docker compose down
```

Os dados do Portainer ficam no volume `portainer_data` (não apaga com
`down` sem `-v`).

## O que ver

Containers da CA (`xroad-ca-frontend`, `xroad-ca-api`, etc.), logs, restart,
status — tudo via Docker socket do host.
