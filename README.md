# Pierce

Pierce is an Android personal assistant that brings together voice, a daily briefing, Google Calendar, Google Tasks, Notion projects, weather for Córdoba Capital, and later WhatsApp Business.

## What exists now

- Android app with push-to-talk voice, animated orb, live transcription, TTS responses, and local settings (assistant name, server URL, pairing code, reduce motion).
- TypeScript backend with WebSocket voice session (`/api/voice`), pairing-by-code, Ollama agent bridge, action policy, and briefing endpoints.
- Conversation history per session with turn limit. Real cancellation of in-flight model responses.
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
npm run check        # TypeScript type check
npm run dev          # start orchestrator on http://0.0.0.0:8787
```

### Android

```bash
cd android
./gradlew.bat :app:assembleDebug   # build debug APK
```

The app starts with mock data. OAuth connections, real weather, voice sessions and the wake-word service are deliberately introduced one by one after the client and API can communicate reliably.

## Milestone status

See `docs/build-plan.md`. Milestone 0 (foundation) is complete; Milestone 1 (briefing) is next.
