.PHONY: help up down build logs clean test backup restore

help:
	@echo "X-Road CA Docker - Available Commands:"
	@echo ""
	@echo "  make up          - Start all services"
	@echo "  make down        - Stop all services"
	@echo "  make build       - Rebuild all containers"
	@echo "  make logs        - Show logs (all services)"
	@echo "  make logs-api    - Show API logs"
	@echo "  make logs-ocsp   - Show OCSP logs"
	@echo "  make logs-tsa    - Show TSA logs"
	@echo "  make logs-ca     - Show CA logs"
	@echo "  make clean       - Remove all containers and volumes (DESTRUCTIVE)"
	@echo "  make test        - Run API test suite"
	@echo "  make backup      - Create manual backup"
	@echo "  make stats       - Show CA statistics"
	@echo "  make health      - Check service health"
	@echo ""

up:
	docker-compose up -d

down:
	docker-compose down

build:
	docker-compose build

logs:
	docker-compose logs -f

logs-api:
	docker-compose logs -f ca-api

logs-ocsp:
	docker-compose logs -f ocsp

logs-tsa:
	docker-compose logs -f tsa

logs-ca:
	docker-compose logs -f ca

clean:
	@echo "WARNING: This will delete all data including certificates and private keys!"
	@read -p "Are you sure? [y/N] " -n 1 -r; \
	echo; \
	if [[ $$REPLY =~ ^[Yy]$$ ]]; then \
		docker-compose down -v; \
		rm -rf backups/*; \
	fi

test:
	./test-api.sh

backup:
	@echo "Creating manual backup..."
	docker-compose exec backup sh -c "tar czf /backups/manual-$$(date +%Y%m%d_%H%M%S).tar.gz /data/private /data/certs /data/db"
	@echo "Backup created in ./backups/"

stats:
	@curl -s -H "X-API-Key: $${API_KEY:-ChangeThisSecureApiKey456!}" \
		http://localhost:8888/api/v1/stats | jq .

health:
	@echo "Checking service health..."
	@curl -sf http://localhost:8888/health && echo "✓ API: healthy" || echo "✗ API: unhealthy"
	@curl -sf http://localhost:8888/ocsp && echo "✓ OCSP: healthy" || echo "✗ OCSP: unhealthy"
	@curl -sf http://localhost:8899/health && echo "✓ TSA: healthy" || echo "✗ TSA: unhealthy"
	@curl -sf http://localhost:8887/directory && echo "✓ ACME: healthy" || echo "✗ ACME: unhealthy"
	@curl -sf http://localhost:9090/-/healthy && echo "✓ Prometheus: healthy" || echo "✗ Prometheus: unhealthy"
