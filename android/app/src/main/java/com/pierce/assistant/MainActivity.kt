package com.pierce.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale

private val Night = Color(0xFF090B18)
private val Panel = Color(0xFF14172A)
private val Muted = Color(0xFFA6ADC4)
private val Cyan = Color(0xFF65E7F2)
private val Violet = Color(0xFF9585FF)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { PierceApp() }
    }
}

@Composable
private fun PierceApp() {
    val context = LocalContext.current
    val preferences = remember { context.getSharedPreferences("pierce_preferences", Context.MODE_PRIVATE) }
    var assistantName by remember { mutableStateOf(preferences.getString("assistant_name", "Pierce") ?: "Pierce") }
    var serverUrl by remember { mutableStateOf(preferences.getString("server_url", "http://192.168.100.191:8787") ?: "http://192.168.100.191:8787") }
    var pairingCode by remember { mutableStateOf(preferences.getString("pairing_code", "") ?: "") }
    var reduceMotion by remember { mutableStateOf(preferences.getBoolean("reduce_motion", false)) }
    var showSettings by remember { mutableStateOf(false) }
    var state by remember { mutableStateOf("idle") }
    var connected by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf("Conectá Pierce a la PC para empezar") }
    var userText by remember { mutableStateOf("") }
    var partialTranscript by remember { mutableStateOf("") }
    var assistantText by remember { mutableStateOf("Estoy listo para ayudarte con tu día.") }
    var pendingMessage by remember { mutableStateOf("") }
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }
    var ttsReady by remember { mutableStateOf(false) }
    var speechRecognizer by remember { mutableStateOf<SpeechRecognizer?>(null) }
    var asrLocale by remember { mutableStateOf("es-AR") }
    var asrFallbackTried by remember { mutableStateOf(false) }
    lateinit var connectionRef: VoiceConnection

    val connection = remember {
        val newConnection = VoiceConnection(object : VoiceConnection.Listener {
            override fun onConnected() {
                state = "connecting"
                statusMessage = "Conectando con tu PC…"
            }

            override fun onAuthenticated() {
                connected = true
                statusMessage = "Conectado a tu PC · sesión local"
                if (pendingMessage.isNotBlank()) {
                    val queued = pendingMessage
                    pendingMessage = ""
                    if (!connectionRef.sendText(queued)) {
                        statusMessage = "No pude enviar el mensaje. Volvé a intentarlo."
                        state = "idle"
                    }
                }
            }

            override fun onAssistantState(stateValue: String) {
                state = stateValue
                if (stateValue == "thinking") statusMessage = "Estoy pensando…"
                if (stateValue == "speaking") statusMessage = "Respondiendo"
                if (stateValue == "idle") statusMessage = "Conectado a tu PC · sesión local"
            }

            override fun onTextDelta(text: String) {
                assistantText += text
            }

            override fun onAssistantMessage(text: String) {
                assistantText = text
                state = "speaking"
                if (ttsReady) {
                    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pierce-reply")
                } else {
                    state = "idle"
                    statusMessage = "Respuesta recibida · voz del teléfono no disponible"
                }
            }

            override fun onError(message: String) {
                statusMessage = message
                state = "idle"
                if (message.contains("emparejamiento", ignoreCase = true)) connected = false
            }

            override fun onDisconnected() {
                connected = false
                if (state == "connecting") state = "idle"
            }
        })
        connectionRef = newConnection
        newConnection
    }

    DisposableEffect(context) {
        var engineRef: TextToSpeech? = null
        val engine = TextToSpeech(context) { result ->
            ttsReady = result == TextToSpeech.SUCCESS
            if (result == TextToSpeech.SUCCESS) {
                engineRef?.let { eng ->
                    var spanishReady = false
                    for (locale in listOf(Locale("es", "AR"), Locale("es", "ES"), Locale("es"))) {
                        val res = eng.setLanguage(locale)
                        if (res == TextToSpeech.LANG_AVAILABLE || res == TextToSpeech.LANG_COUNTRY_AVAILABLE) {
                            spanishReady = true
                            break
                        }
                    }
                    if (!spanishReady) {
                        statusMessage = "Voz de Pierce no disponible en español. Responderé por texto."
                        ttsReady = false
                    }
                }
                tts = engineRef
            }
        }
        engineRef = engine
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) { state = "speaking" }
            override fun onDone(utteranceId: String?) {
                state = "idle"
                statusMessage = if (connected) "Conectado a tu PC · sesión local" else "Listo para otra consulta"
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                state = "idle"
                statusMessage = "No pude reproducir la respuesta en voz alta."
            }
        })
        onDispose {
            speechRecognizer?.destroy()
            engine.stop()
            engine.shutdown()
            connection.close()
        }
    }

    fun sendToAssistant(rawText: String) {
        val message = rawText.trim()
        if (message.isEmpty()) return
        userText = message
        partialTranscript = ""
        assistantText = ""
        tts?.stop()
        state = "connecting"
        if (connected) {
            if (!connection.sendText(message)) {
                connected = false
                pendingMessage = message
                connection.connect(serverUrl, pairingCode)
            } else {
                state = "thinking"
                statusMessage = "Estoy pensando…"
            }
        } else {
            pendingMessage = message
            connection.connect(serverUrl, pairingCode)
        }
    }

    fun startOnDeviceDictation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            statusMessage = "Este teléfono no tiene reconocimiento de voz sin conexión disponible. Probá escribir tu consulta."
            return
        }
        try {
            speechRecognizer?.destroy()
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    state = "listening"
                    statusMessage = "Te escucho · el audio se procesa en este teléfono"
                }
                override fun onBeginningOfSpeech() { state = "listening" }
                override fun onRmsChanged(rmsdB: Float) { }
                override fun onBufferReceived(buffer: ByteArray?) { }
                override fun onEndOfSpeech() {
                    state = "thinking"
                    statusMessage = "Procesando tu consulta…"
                }
                override fun onError(error: Int) {
                    state = "idle"
                    if (!asrFallbackTried && asrLocale == "es-AR") {
                        asrLocale = "es-ES"
                        asrFallbackTried = true
                        statusMessage = "Reintentando reconocimiento en español…"
                        recognizer.startListening(
                            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE, asrLocale)
                                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                            }
                        )
                        return
                    }
                    asrFallbackTried = false
                    asrLocale = "es-AR"
                    statusMessage = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No llegué a entenderte. Probá de nuevo o escribí tu consulta."
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Falta permiso para usar el micrófono."
                        else -> "Falló el reconocimiento local. Probá escribir tu consulta."
                    }
                }
                override fun onResults(results: Bundle?) {
                    val recognized = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (recognized.isBlank()) {
                        state = "idle"
                        statusMessage = "No llegué a entenderte. Probá de nuevo."
                    } else {
                        sendToAssistant(recognized)
                    }
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    partialTranscript = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                }
                override fun onEvent(eventType: Int, params: Bundle?) { }
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, asrLocale)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            }
            state = "listening"
            recognizer.startListening(intent)
        } catch (_: Exception) {
            state = "idle"
            statusMessage = "No pude iniciar el micrófono. Revisá los permisos del teléfono."
        }
    }

    fun retryDictationWithFallback() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) return
        try {
            speechRecognizer?.destroy()
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    state = "listening"
                    statusMessage = "Te escucho · el audio se procesa en este teléfono"
                }
                override fun onBeginningOfSpeech() { state = "listening" }
                override fun onRmsChanged(rmsdB: Float) { }
                override fun onBufferReceived(buffer: ByteArray?) { }
                override fun onEndOfSpeech() {
                    state = "thinking"
                    statusMessage = "Procesando tu consulta…"
                }
                override fun onError(error: Int) {
                    state = "idle"
                    statusMessage = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No llegué a entenderte. Probá de nuevo o escribí tu consulta."
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Falta permiso para usar el micrófono."
                        else -> "Falló el reconocimiento local. Probá escribir tu consulta."
                    }
                }
                override fun onResults(results: Bundle?) {
                    val recognized = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (recognized.isBlank()) {
                        state = "idle"
                        statusMessage = "No llegué a entenderte. Probá de nuevo."
                    } else {
                        sendToAssistant(recognized)
                    }
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    partialTranscript = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                }
                override fun onEvent(eventType: Int, params: Bundle?) { }
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-ES")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            }
            state = "listening"
            recognizer.startListening(intent)
        } catch (_: Exception) {
            state = "idle"
            statusMessage = "No pude iniciar el micrófono. Revisá los permisos del teléfono."
        }
    }

    val microphonePermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startOnDeviceDictation() else statusMessage = "Sin permiso de micrófono, podés escribir tu consulta."
    }
    val keyboard = LocalSoftwareKeyboardController.current

    MaterialTheme {
        Scaffold(containerColor = Night) { padding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 22.dp, vertical = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(20.dp)
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("PIERCE", color = Cyan, style = MaterialTheme.typography.labelLarge, letterSpacing = 4.sp, fontWeight = FontWeight.Bold)
                        Text("Tu asistente personal", color = Color.White, style = MaterialTheme.typography.titleMedium)
                    }
                    TextButton(onClick = { showSettings = !showSettings }) {
                        Text(if (showSettings) "Cerrar" else "Ajustes", color = Cyan)
                    }
                }

                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(greeting(), color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                    Text("¿Qué hacemos hoy?", color = Muted, style = MaterialTheme.typography.bodyLarge)
                }

                VoiceOrb(state = state, reduceMotion = reduceMotion, modifier = Modifier.size(250.dp))
                Text(stateLabel(state, assistantName), color = Color.White, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
                Text(statusMessage, color = Muted, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)

                if (partialTranscript.isNotBlank()) {
                    TranscriptCard(label = "TE ESCUCHÉ", text = partialTranscript, accent = Cyan)
                } else if (userText.isNotBlank()) {
                    TranscriptCard(label = "VOS", text = userText, accent = Cyan)
                }
                if (assistantText.isNotBlank()) {
                    TranscriptCard(label = assistantName.uppercase(), text = assistantText, accent = Violet)
                }

                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = {
                            if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                startOnDeviceDictation()
                            } else {
                                microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                            }
                        },
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(containerColor = Cyan, contentColor = Night),
                        modifier = Modifier.size(76.dp).semantics { contentDescription = "Hablar con $assistantName" }
                    ) {
                        Text(if (state == "listening") "■" else "●", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = {
                            speechRecognizer?.cancel()
                            tts?.stop()
                            connection.stopSession()
                            state = "idle"
                            statusMessage = if (connected) "Sesión detenida" else "Listo para otra consulta"
                        },
                        shape = CircleShape,
                        modifier = Modifier.size(54.dp)
                    ) { Text("■", color = Color.White) }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(if (connected) Cyan else Color(0xFF777E93)))
                    Spacer(Modifier.width(8.dp))
                    Text(if (connected) "PC conectada" else "PC desconectada", color = Muted, style = MaterialTheme.typography.labelMedium)
                }

                OutlinedTextField(
                    value = userText,
                    onValueChange = { userText = it },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("O escribí tu consulta…", color = Muted) },
                    shape = RoundedCornerShape(22.dp),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text, imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { sendToAssistant(userText); keyboard?.hide() }),
                    trailingIcon = {
                        Text("Enviar", color = Cyan, modifier = Modifier.clickable { sendToAssistant(userText); keyboard?.hide() }.padding(12.dp))
                    }
                )

                WakeWordCard()

                if (showSettings) {
                    SettingsCard(
                        assistantName = assistantName,
                        serverUrl = serverUrl,
                        pairingCode = pairingCode,
                        reduceMotion = reduceMotion,
                        onAssistantName = {
                            assistantName = it
                            preferences.edit().putString("assistant_name", it).apply()
                        },
                        onServerUrl = {
                            serverUrl = it
                            preferences.edit().putString("server_url", it).apply()
                        },
                        onPairingCode = {
                            pairingCode = it
                            preferences.edit().putString("pairing_code", it).apply()
                        },
                        onReduceMotion = {
                            reduceMotion = it
                            preferences.edit().putBoolean("reduce_motion", it).apply()
                        },
                        onConnect = {
                            pendingMessage = ""
                            connected = false
                            connection.connect(serverUrl, pairingCode)
                        }
                    )
                }
                Spacer(Modifier.height(14.dp))
            }
        }
    }
}

@Composable
private fun VoiceOrb(state: String, reduceMotion: Boolean, modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "orb-breathing")
    val pulse by transition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.06f,
        animationSpec = infiniteRepeatable(tween(1500, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "pulse"
    )
    val scale = if (reduceMotion || state == "idle") 1f else pulse
    val glow = when (state) {
        "listening" -> Color(0xFF5AE9F4)
        "thinking", "connecting" -> Color(0xFF9B82FF)
        "speaking" -> Color(0xFF66E2FF)
        else -> Color(0xFF7F83FF)
    }
    Canvas(modifier.semantics { contentDescription = "Estado de voz: ${stateLabel(state, "Pierce")}" }) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val baseRadius = size.minDimension * 0.31f * scale
        drawCircle(color = glow.copy(alpha = 0.07f), radius = baseRadius * 1.48f, center = center)
        drawCircle(color = glow.copy(alpha = 0.12f), radius = baseRadius * 1.24f, center = center)
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFFE9FFFF), glow, Color(0xFF4A3CE0).copy(alpha = 0.92f), Color(0xFF1A214B)),
                center = center - Offset(baseRadius * 0.24f, baseRadius * 0.28f),
                radius = baseRadius * 1.35f
            ),
            radius = baseRadius,
            center = center
        )
        drawCircle(color = glow.copy(alpha = 0.6f), radius = baseRadius * 1.13f, center = center, style = Stroke(width = 2.dp.toPx()))
        if (state == "listening" || state == "speaking") {
            drawCircle(color = glow.copy(alpha = 0.45f), radius = baseRadius * 1.35f, center = center, style = Stroke(width = 1.dp.toPx(), cap = StrokeCap.Round))
        }
    }
}

@Composable
private fun TranscriptCard(label: String, text: String, accent: Color) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(18.dp)
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(label, color = accent, style = MaterialTheme.typography.labelSmall, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
            Text(text, color = Color.White, style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
private fun WakeWordCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(18.dp)
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Activación “Hey Pierce”", color = Color.White, fontWeight = FontWeight.SemiBold)
                Text("Detector local pendiente de integrar y validar", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
            Switch(checked = false, onCheckedChange = null, enabled = false)
        }
    }
}

@Composable
private fun SettingsCard(
    assistantName: String,
    serverUrl: String,
    pairingCode: String,
    reduceMotion: Boolean,
    onAssistantName: (String) -> Unit,
    onServerUrl: (String) -> Unit,
    onPairingCode: (String) -> Unit,
    onReduceMotion: (Boolean) -> Unit,
    onConnect: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(20.dp)
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Conexión y apariencia", color = Color.White, style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(value = assistantName, onValueChange = onAssistantName, label = { Text("Nombre visible") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = serverUrl, onValueChange = onServerUrl, label = { Text("Dirección de la PC") }, placeholder = { Text("http://192.168.1.10:8787") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = pairingCode, onValueChange = onPairingCode, label = { Text("Código mostrado por Pierce en la PC") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Reducir animaciones", color = Color.White, modifier = Modifier.weight(1f))
                Switch(checked = reduceMotion, onCheckedChange = onReduceMotion)
            }
            Button(onClick = onConnect, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Violet)) {
                Text("Conectar con la PC", color = Color.White)
            }
            Text("Usalo en una red Wi-Fi de confianza. No publiques el puerto de Pierce en Internet.", color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

private fun stateLabel(state: String, assistantName: String): String = when (state) {
    "listening" -> "Te escucho"
    "thinking", "connecting" -> "$assistantName está pensando"
    "speaking" -> "$assistantName está hablando"
    else -> "Decime qué necesitás"
}

private fun greeting(): String {
    val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    return when (hour) {
        in 5..11 -> "Buen día, Uriel"
        in 12..19 -> "Buenas tardes, Uriel"
        else -> "Buenas noches, Uriel"
    }
}



