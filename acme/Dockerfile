FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    openssl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY acme_server.py .
COPY acme_config.json .

RUN mkdir -p /var/log/ca /app/acme_data

EXPOSE 8887

CMD ["python3", "acme_server.py"]
