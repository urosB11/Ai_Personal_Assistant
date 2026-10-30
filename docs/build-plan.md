# Build plan

## Milestone 0 — foundation

- [x] Define architecture, authority boundaries and initial data model.
- [x] Create Android and backend project shells.
- [x] Add briefing and action-policy domain code.
- [x] Install Android SDK / Android Studio and run the client (APK debug compiles).
- [x] Install backend dependencies and run API health check (`npm run check` passes).
- [x] Commit inicial del repositorio.
- [x] Cancelación real de sesión (abort de petición a Ollama al recibir `session.stop`).
- [x] Historial de conversación por sesión con límite de turnos.
- [x] TTS con selección de idioma y fallback `es-AR` → `es-ES`.
- [x] ASR con fallback de idioma `es-AR` → `es-ES`.
- [x] URL de servidor por defecto acorde a la red local (`192.168.100.191:8787`).
- [x] Código de emparejamiento persistente entre reinicios.
- [x] Tests de backend (política de acciones).
- [x] Documentación actualizada (`architecture.md`, `build-plan.md`, `README.md`).

## Milestone 1 — briefing

- [ ] Add Google sign-in and read-only Calendar/Tasks scopes.
- [ ] Create the Notion databases and a read-only integration.
- [ ] Add a weather provider and Córdoba Capital location.
- [ ] Fetch source data and persist one briefing per date.
- [ ] Schedule preparation at 05:55 and local alarm at 06:00.
- [ ] Test the spoken briefing when offline and when a source fails.

## Milestone 2 — voice and controlled writes

- [ ] Create a short voice persona prompt and backend agent instructions.
- [x] Add push-to-talk voice session (WebSocket + Ollama).
- [ ] Add tools to create and update tasks after intent validation.
- [ ] Build approval cards and an audit trail.

## Milestone 3 — wake word

- [ ] Train and bundle the selected wake word.
- [ ] Build foreground-service controls and a persistent notification.
- [ ] Test microphone contention, battery behavior and lock-screen activation on the target phone.
- [ ] Offer wake-word mode as an opt-in setting.

## Milestone 4 — WhatsApp

- [ ] Decide whether to migrate or add a WhatsApp Business number.
- [ ] Set up the official Business Platform webhook and verify inbound events.
- [ ] Build conversation inbox, draft generation and explicit send approval.
- [ ] Test delivery-status handling, duplicates and revoked authorization.
