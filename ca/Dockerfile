FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    openssl \
    curl \
    postgresql-client \
    openssh-client \
    && rm -rf /var/lib/apt/lists/*

# Criar usuário ca
RUN useradd -m -s /bin/bash ca

# Instalar dependências Python
COPY requirements.txt /tmp/
RUN pip3 install -r /tmp/requirements.txt

# Copiar templates PKI (seed para volume vazio no primeiro boot)
COPY CA/ /usr/share/ca-seed/
COPY init.sh /usr/share/ca-seed/init.sh
RUN chmod +x /usr/share/ca-seed/init.sh

# Baseline em /home/ca/CA (sobrescrito pelo volume em runtime)
COPY CA/ /home/ca/CA/
COPY scripts/ /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh /usr/local/bin/*.py 2>/dev/null || true

# Copiar script de inicialização
COPY init.sh /home/ca/CA/
RUN chmod +x /home/ca/CA/init.sh

# Copiar entrypoint (executa como root para corrigir permissões de volumes)
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Criar diretórios necessários
RUN mkdir -p /home/ca/CA/private /home/ca/CA/certs /home/ca/CA/newcerts /home/ca/CA/crl /var/log/ca

# Ajustar permissões (baseline; entrypoint reaplica em runtime para volumes)
RUN chown -R ca:ca /home/ca/CA /var/log/ca
RUN chmod 700 /home/ca/CA/private

# NOTA: USER e WORKDIR removidos - entrypoint deve iniciar como root
# para corrigir ownership dos volumes nomeados, depois faz `su ca`.

ENTRYPOINT ["/entrypoint.sh"]
