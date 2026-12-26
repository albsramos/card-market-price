# Card Market Price

A web app that finds Pokémon cards in the phone camera's view, identifies them on the device and shows what they
sell for.

## Stack

- React + TypeScript, Vite, CSS Modules, TanStack Query, installable as a PWA. No backend.
- Recognition: ONNX Runtime Web in two Web Workers. Models in `frontend/public/models/`, card index in
  `frontend/public/index/`.
- Prices: TCGdex (`api.tcgdex.net`), which carries TCGplayer (USD) and Cardmarket (EUR). No key.

## Layout

```
frontend/src/app/                providers
frontend/src/features/scanner/
  domain/       plain rules: tracking, queue, session memory, identity, prices. No React, no browser APIs.
  api/          TCGdex requests, mapped to domain types
  engine/       camera loop and workers. Runs outside React and publishes state.
  hooks/        connect the engine to React
  components/   UI
frontend/src/shared/             http, styles/tokens.css
tools/build_index.py             rebuilds the card index
tools/train_number_reader.py     trains the model that tells a holo from its plain version
.github/workflows/pages.yml      puts every push on GitHub Pages
```

## Always

1. Dependencies point inward: `components → hooks → engine, api → domain`. oxlint enforces most of this.
2. No `useEffect`. The engine is an external store read with `useSyncExternalStore`.
3. Build every React component with the `react-component` skill.
4. Boolean props and fields start with `is` or `are`.
5. Colors, spacing and sizes come from `tokens.css`.
6. Camera frames never leave the device.
7. Never present the lowest or highest listing as a price for a condition. The source doesn't say which condition.

## Read before you…

- touch `engine/`, `domain/tracker.ts`, `domain/identity.ts`, the models or the index → `docs/recognition.md`

## Before committing

```bash
make check   # tsc, oxlint, vitest
make build
```
