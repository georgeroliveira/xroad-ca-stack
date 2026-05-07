FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    openssl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY tsa_server.py .
COPY tsa.cnf /app/

RUN mkdir -p /var/log/ca /app/tsa

EXPOSE 9999

CMD ["python3", "tsa_server.py"]
