# Speech service — notes for agents

Part `speech` (CONTRACT §1), `127.0.0.1:3110`, folder `services/speech/` in dental-office-suite. Owned by the Treatment Planner agent; the Smart Notes agent may ask for changes with a `speech: ...` issue. Read the repo's top-level CLAUDE.md and `plan/` first.

- **Audio and text are never stored or logged.** Logs: event, kB, seconds, model only. whisper-server's own output is discarded (it can hold the transcript).
- Listens on 127.0.0.1 only. No patient data, no Open Dental, no keys.
- API (`lib/service.js`): `GET /health`, `POST /model`, `POST /transcribe`, `POST /test`. Changing it is a contract change (CONTRACT §1): Planner and Smart Notes call it from their `lib/whisper.js` (`external: true`).
- `lib/engine.js` is the whisper.cpp engine (model download with SHA-256, child whisper-server on 127.0.0.1:3112). The Dockerfile builds whisper-server for AVX-only CPUs (2012 Xeon); keep it that way.
- Node.js 20+ built-ins only. Short branch `speech/<what>` → PR → merge when `Speech: tests` is green. Bump `package.json` to release (`speech-v<version>`, image `ghcr.io/mullet156/dental-office-suite/speech`).
