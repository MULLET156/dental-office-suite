# Speech service

The office mic's speech to text for **Treatment Planner** and **Smart Notes**, on the office server: no audio leaves the building, and neither audio nor text is ever stored or logged. It runs [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (built for the office TrueNAS's older processor; no graphics card needed).

Nobody opens it directly. Turn the office mic on in **Treatment Planner → Settings → Office mic** (or Smart Notes' Settings): Fast (60 MB) or Accurate (190 MB) downloads once, then the 🎤 button appears on the dictation page. Both modules share the one service and the one choice.

**Speed on the office server** (Dell R720, Xeon E5-2690 v1, CPU only, 8 threads; the built-in 11-second test, 2026-12-13): **Fast 1.8 s**, Accurate 6.2 s, both word-perfect on the test clip. The office runs Fast.

## How it works
- Listens on `127.0.0.1:3110` only (CONTRACT §1 `speech`).
- `GET /health`, `POST /model` (`{ "choice": "off" | "fast" | "accurate", "threads": 2 }`), `POST /transcribe` (WAV body, optional `X-Prompt` header with words to expect), `POST /test` (the built-in sample clip).
- Models and the choice live in `/config/data` (`${TDC_DATA}/speech` on the TrueNAS).
- Updates itself at night from this repo's releases (`speech-v<version>`), like every part (Dashboard → Settings → Updates).

## How to test (Windows)
1. Install Node.js 20 or newer.
2. In this folder: `npm test`.
3. `node server.js`, then open http://127.0.0.1:3110/health: `"status": "off"`. (Speech to text itself needs `whisper-server`, which only the Docker image has.)

## License
All rights reserved.
