FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    openssl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY ocsp_server.py .

RUN mkdir -p /var/log/ca

EXPOSE 2560

CMD ["python3", "ocsp_server.py"]
