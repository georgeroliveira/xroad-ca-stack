# Portainer (opcional)

Painel Docker separado do stack da CA. **Não** entra no `docker-compose.yml`
principal — mesmo padrão do monitoramento externo.

## Subir

Na VM (Linux):

```bash
cd /opt/.script-xroad/xroad-ca-stack/ops/portainer
docker compose up -d
```

Se o compose já estava rodando com bind só em localhost, recrie:

```bash
docker compose up -d --force-recreate
```

## Acesso pelo navegador

```
https://<IP-DA-VM>:9443
```

Aceite o certificado autoassinado do Portainer. No primeiro acesso, crie o
usuário admin.

Confirme que a porta **9443/tcp** está liberada no firewall / security group
da VM (e, se possível, só para o seu IP).

## Túnel SSH (alternativa mais restrita)

Se preferir não expor a porta publicamente, volte o bind para
`127.0.0.1:9443:9443` e use:

```bash
ssh -L 9443:127.0.0.1:9443 user@IP-DA-VM
```

No browser local: `https://localhost:9443`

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
