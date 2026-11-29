# Pierce

Pierce is an Android personal assistant that brings together voice, a daily briefing, Google Calendar, Google Tasks, Notion projects, weather for Córdoba Capital, and later WhatsApp Business.

## What exists now

- Android app with push-to-talk voice, animated orb, live transcription, streaming responses, TTS, local chat persistence, and local settings (assistant name, server URL, pairing code, reduce motion).
- TypeScript backend with WebSocket voice session (`/api/voice`), pairing-by-code, action policy, and briefing endpoints.
- Gemini as the model provider (`GEMINI_API_KEY` in `backend/.env`) with SSE streaming and multi-model fallback.
- **Memory Manager**: automatic extraction of memories as *pending proposals* the user approves, edits or rejects from the app (`/api/memory/*`, storage in `backend/data/memory.json`). Nothing reaches permanent memory without explicit approval.
- **Context Manager**: per-query context selection (personal, active projects, operational always included; knowledge only when relevant; other sessions' conversations for continuity).
- **Structured interfaces**: the model can end answers with a validated JSON fence (`task_list`, `plan`, `learning_route`, `progress`, `summary`, `objectives`, `memory_proposals`) rendered as native Compose components on Android — never arbitrary HTML.
- Conversation history per session with turn limit and persistence across backend restarts. Real cancellation of in-flight model responses.
- Architecture, data model and build plan in `docs/`.

## Hardware reference (este desarrollo)

- PC: notebook i5-10210U, 8 GB RAM, Intel UHD integrada. Sin GPU dedicada. Ollama no está instalado todavía.
- Teléfono de prueba: Samsung Galaxy A36 5G (SM-A366E), Android 16 (API 36), arm64-v8a, 7,5 GB RAM.
- Red local: PC `192.168.100.191`, teléfono `192.168.100.194`, misma subred `192.168.100.0/24`.

## Project layout

- `android/` — native Android client, Kotlin and Jetpack Compose.
- `backend/` — orchestration service, TypeScript and Express.
- `docs/` — architecture, data model and build plan.

## First local run

1. Open `android/` in Android Studio and let it install the Android SDK and Gradle dependencies.
2. Copy `backend/.env.example` to `backend/.env` and set `PORT` if required. Do not add credentials yet.
3. In `backend/`, run `npm install` and `npm run dev`. The pairing code is printed on startup.
4. In the Android app, set the PC address (default `http://192.168.100.191:8787`) and the pairing code, then tap "Conectar con la PC".

### Backend checks

```bash
cd backend
npm install
npm run check        # TypeScript type check (src + tests)
npm test             # memory, structured blocks, context, action policy
npm run dev          # start orchestrator on http://0.0.0.0:8787
```

On startup the backend prints the pairing code. Memory endpoints require the `x-pierce-code` header with that code. Set `MEMORY_EXTRACT=0` to disable automatic memory extraction during development.

### Android

```bash
cd android
./gradlew.bat :app:assembleDebug   # build debug APK
```

The app starts with mock data. OAuth connections, real weather, voice sessions and the wake-word service are deliberately introduced one by one after the client and API can communicate reliably.

## Milestone status

See `docs/build-plan.md`. Milestone 0 (foundation) is complete, plus Pierce Core stabilisation (streaming fixes, memory manager, context manager, structured interfaces). Milestone 1 (briefing) is next.

## Known gaps / next steps

- Tool Registry and Agent Runtime (typed tools behind policy) not yet built; task/calendar writes still go through the simple actions router.
- Persistent scheduled tasks (briefing at 05:55) are designed but not implemented.
- Android has no ViewModel layer yet; state lives in `ChatStore`/composition. Notifications and wake word are pending.
- No external integrations (Calendar, Tasks, Notion, WhatsApp) wired yet; weather endpoint exists as read-only example.
