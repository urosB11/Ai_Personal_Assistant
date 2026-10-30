# Pierce architecture

## Product boundary

The Android app is the home of Pierce: voice conversation, daily briefing, projects and settings. External services remain sources of data; Pierce does not duplicate their authority.

```text
Android app
  ├── briefing, projects, messages and settings
  ├── local 06:00 alarm and notification
  ├── optional on-device wake-word listener
  └── WebSocket voice session (texto y eventos)
           │
           ▼
Orchestration service (PC local, red Wi-Fi de casa)
  ├── acción y política de aprobación
  ├── sesiones de agente con Ollama (modelo local)
  ├── historial de conversación por sesión
  ├── Google Calendar y Tasks (lectura, pendiente)
  ├── Notion proyectos (lectura, pendiente)
  ├── clima Open-Meteo Córdoba Capital (pendiente)
  └── WhatsApp Business (más adelante)
           │
           ▼
Google · Notion · Weather provider · WhatsApp Business Platform
```

## Voz

- La app Android usa reconocimiento de voz on-device (`SpeechRecognizer`) y TTS del teléfono.
- El audio **no sale del teléfono** antes de la activación. Los textos y eventos viajan por WebSocket a la PC local.
- La PC ejecuta Ollama con un modelo local para entender pedidos y responder.
- VibeVoice / VibeASR quedan como perfil opcional de calidad, solo tras benchmark en el dispositivo objetivo.

## Fuentes de verdad

| Información | Fuente | Permiso de Pierce en primera release |
| --- | --- | --- |
| Agenda | Google Calendar | Lectura |
| Tareas personales | Google Tasks | Lectura |
| Proyectos, fases y tareas de proyecto | Notion | Lectura |
| Alarma y notificación | Dispositivo Android | Crear/actualizar localmente |
| Clima | Proveedor de clima | Lectura |
| Mensajes WhatsApp | WhatsApp Business Platform | Diferido |

## Niveles de acción

| Nivel | Ejemplos | Comportamiento |
| --- | --- | --- |
| Lectura | Leer agenda, tareas, etapa de proyecto, clima | Se ejecuta inmediatamente |
| Escritura reversible | Crear una tarea de Pierce, borrador de respuesta | Muestra resultado y lo registra |
| Envío externo | Enviar WhatsApp, email, invitación de calendario | Requiere aprobación explícita con destinatario y texto final |
| Alto impacto | Borrar datos, pagos, cambios de cuenta/seguridad | No incluidos en la primera release |

El backend valida la acción en el límite de la herramienta. El modelo de lenguaje nunca recibe credenciales directas y nunca ejecuta una escritura externa por sí mismo.

## Informe matutino

A las 05:55, el servidor prepara un informe para `America/Argentina/Cordoba`. A las 06:00, la alarma local de Android despierta el dispositivo y lee el informe preparado. Si la red no está disponible, lee el último informe preparado con éxito e indica su fecha.

El endpoint programado es idempotente por fecha local y usuario. Un reintento no puede crear dos informes ni enviar dos notificaciones.

## “Hey Pierce”

El detector de palabra de activación solo corre localmente. Detecta una frase fija inicial, `Hey Pierce`, y abre una sesión de conversación visible. Debe mostrar una notificación persistente de Android, proporcionar un control de detener y solicitar acceso al micrófono de forma clara. La versión inicial usa pulsar-para-hablar; la escucha continua se activa solo tras validación del dispositivo.

## WhatsApp

El acceso programático directo a mensajes se construye solo a través de la plataforma oficial de WhatsApp Business. La cuenta personal de WhatsApp no se raspa ni se automatiza. Antes de que esa integración exista, Pierce puede redactar una respuesta y pasársela a WhatsApp para que el usuario la envíe.

## Privacidad

- Las credenciales de Google y Notion quedan en el servicio local de la PC, nunca embebidas en la app.
- El servicio no se publica en Internet y rechaza solicitudes no emparejadas.
- El código de emparejamiento se muestra en la PC y se escribe manualmente en la app.
- La red de transporte es solo Wi-Fi local.
