# Common developer commands. Run `make help`.
.PHONY: help up down logs test e2e

PG_PASSWORD ?= orchestrator

help:
	@echo "make up      - build and start the full stack (docker compose)"
	@echo "make down    - stop the stack (keeps data volumes)"
	@echo "make logs    - follow backend logs"
	@echo "make test    - backend unit/API tests (needs the stack's Postgres running: make up)"
	@echo "make e2e     - end-to-end smoke test against the running stack"

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f backend

test:
	docker compose run --rm --no-deps \
	  -e TEST_DATABASE_URL=postgresql://orchestrator:$(PG_PASSWORD)@postgres:5432/atlasflow_test \
	  -v $(CURDIR)/backend:/src -w /src --entrypoint sh backend \
	  -c "pip install -q -r requirements-dev.txt && python -m pytest"

e2e:
	python3 scripts/e2e_smoke.py
