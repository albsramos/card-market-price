# One entry point for humans, CI and agents. Run `make help` for the list.
.PHONY: help setup dev check build preview index artifact

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-10s %s\n", $$1, $$2}'

setup: ## Install dependencies
	cd frontend && npm ci

dev: ## Run the dev server
	cd frontend && npm run dev

check: ## Typecheck, lint and test
	cd frontend && npm run typecheck && npm run lint && npm test

build: ## Production build
	cd frontend && npm run build

preview: ## Serve the production build
	cd frontend && npm run preview

index: ## Rebuild the card index after new sets come out (needs tools/requirements.txt)
	python3 tools/build_index.py

artifact: ## Build a copy with bundled prices for a claude.ai artifact, in frontend/dist-artifact
	python3 tools/build_snapshot.py
	cd frontend && npx vite build --mode artifact --outDir dist-artifact && cp -r snapshot/* dist-artifact/
