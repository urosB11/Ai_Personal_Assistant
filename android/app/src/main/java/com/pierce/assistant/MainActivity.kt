package com.pierce.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.core.content.ContextCompat
import androidx.compose.foundation.layout.fillMaxSize
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import java.util.Locale
import androidx.compose.runtime.collectAsState

class MainActivity : ComponentActivity() {

    private var voiceConnection: VoiceConnection? = null
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady by mutableStateOf(false)

    private val stateFlow = MutableStateFlow("idle")
    private val chatHistoryFlow = MutableStateFlow<List<ChatMessage>>(emptyList())
    private val partialTranscriptFlow = MutableStateFlow("")
    private val streamingTextFlow = MutableStateFlow("")
    private val orbAmplitudeFlow = MutableStateFlow(0f)
    private val statusFlow = MutableStateFlow("Conectá Pierce a la PC")
    private val connectedFlow = MutableStateFlow(false)
    private val reduceMotionFlow = MutableStateFlow(false)
    private val serverUrlFlow = MutableStateFlow("")
    private val pairingCodeFlow = MutableStateFlow("")
    private val settingsVisibleFlow = MutableStateFlow(false)
    private val pendingProposalsFlow = MutableStateFlow<List<MemoryProposal>>(emptyList())
    private val memoryReviewVisibleFlow = MutableStateFlow(false)

    private val pierceApi by lazy {
        PierceApi(baseUrl = { serverUrlFlow.value }, pairingCode = { pairingCodeFlow.value })
    }

    private val memoryActions by lazy {
        MemoryActions(
            onApprove = { id ->
                lifecycleScope.launch {
                    runCatching { pierceApi.approveProposal(id) }
                        .onFailure { statusFlow.value = "No pude aprobar el recuerdo." }
                    refreshPendingProposals()
                }
            },
            onReject = { id ->
                lifecycleScope.launch {
                    runCatching { pierceApi.rejectProposal(id) }
                        .onFailure { statusFlow.value = "No pude rechazar el recuerdo." }
                    refreshPendingProposals()
                }
            },
            onEdit = { id, title, content ->
                lifecycleScope.launch {
                    runCatching { pierceApi.updateProposal(id, title, content) }
                        .onFailure { statusFlow.value = "No pude editar el recuerdo." }
                    refreshPendingProposals()
                }
            }
        )
    }

    private lateinit var micPermissionLauncher: androidx.activity.result.ActivityResultLauncher<String>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences("pierce_preferences", Context.MODE_PRIVATE)
        serverUrlFlow.value = prefs.getString("server_url", "http://192.168.100.191:8787") ?: "http://192.168.100.191:8787"
        pairingCodeFlow.value = prefs.getString("pairing_code", "") ?: ""
        reduceMotionFlow.value = prefs.getBoolean("reduce_motion", false)
        chatHistoryFlow.value = ChatStore.load(this)

        tts = TextToSpeech(this) { result ->
            ttsReady = result == TextToSpeech.SUCCESS
            if (result == TextToSpeech.SUCCESS) {
                var ready = false
                for (locale in listOf(Locale("es", "AR"), Locale("es", "ES"), Locale("es"))) {
                    val r = tts?.setLanguage(locale) ?: TextToSpeech.LANG_MISSING_DATA
                    if (r == TextToSpeech.LANG_AVAILABLE || r == TextToSpeech.LANG_COUNTRY_AVAILABLE) {
                        ready = true
                        break
                    }
                }
                if (!ready) {
                    ttsReady = false
                    statusFlow.value = "Voz no disponible en español. Responderé por texto."
                }
            }
        }.apply {
            setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) { stateFlow.value = "speaking" }
                override fun onDone(utteranceId: String?) {
                    stateFlow.value = "idle"
                    statusFlow.value = if (connectedFlow.value) "Conectado · sesión activa" else "Listo"
                }
                override fun onError(utteranceId: String?) {
                    stateFlow.value = "idle"
                    statusFlow.value = "No pude reproducir la respuesta."
                }
            })
        }

        voiceConnection = VoiceConnection(object : VoiceConnection.Listener {
            override fun onConnected() { stateFlow.value = "idle"; statusFlow.value = "Conectado · autenticando..." }
            override fun onAuthenticated() {
                connectedFlow.value = true
                statusFlow.value = "Conectado · sesión activa"
                refreshPendingProposals()
            }
            override fun onAssistantState(s: String) {
                if (s == "speaking" && !ttsReady) return // nothing will be spoken
                if (s == "idle") streamingTextFlow.value = ""
                stateFlow.value = s
            }
            override fun onTextDelta(text: String) {
                streamingTextFlow.value += text
            }
            override fun onAssistantMessage(text: String) {
                streamingTextFlow.value = ""
                partialTranscriptFlow.value = ""
                setHistory(chatHistoryFlow.value + ChatMessage(ChatRole.ASSISTANT, text))
                if (ttsReady) speak(text) else stateFlow.value = "idle"
            }
            override fun onAssistantContent(blocksJson: String) {
                val blocks = parseBlocks(blocksJson)
                if (blocks.isEmpty()) return
                val current = chatHistoryFlow.value
                val index = current.indexOfLast { it.role == ChatRole.ASSISTANT }
                if (index >= 0) {
                    val updated = current.toMutableList()
                    val message = updated[index]
                    updated[index] = message.copy(
                        blocks = (message.blocks ?: emptyList()) + blocks
                    )
                    setHistory(updated)
                }
                if (blocks.any { it is PierceBlock.MemoryProposals }) {
                    refreshPendingProposals()
                }
            }
            override fun onError(message: String) {
                streamingTextFlow.value = ""
                statusFlow.value = message
                stateFlow.value = "idle"
                partialTranscriptFlow.value = ""
                setHistory(chatHistoryFlow.value + ChatMessage(ChatRole.SYSTEM, "No pude responder: $message"))
            }
            override fun onDisconnected() {
                connectedFlow.value = false
                stateFlow.value = "idle"
                streamingTextFlow.value = ""
                statusFlow.value = "Desconectado"
            }
        })

        micPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) startListening() else statusFlow.value = "Sin permiso de micrófono. Podés escribir."
        }

        setContent {
            MaterialTheme {
                val state by stateFlow.collectAsState()
                val history by chatHistoryFlow.collectAsState()
                val partial by partialTranscriptFlow.collectAsState()
                val streaming by streamingTextFlow.collectAsState()
                val amp by orbAmplitudeFlow.collectAsState()
                val reduce by reduceMotionFlow.collectAsState()
                val connected by connectedFlow.collectAsState()
                val status by statusFlow.collectAsState()
                val url by serverUrlFlow.collectAsState()
                val code by pairingCodeFlow.collectAsState()
                val settings by settingsVisibleFlow.collectAsState()
                val pendingMemories by pendingProposalsFlow.collectAsState()
                val memoryReview by memoryReviewVisibleFlow.collectAsState()

                Surface(color = Color(0xFF0A0A0A), modifier = Modifier.fillMaxSize()) {
                    VoiceModeScreen(
                        state = state,
                        chatHistory = history,
                        partialTranscript = partial,
                        orbAmplitude = amp,
                        reduceMotion = reduce,
                        connected = connected,
                        statusMessage = status,
                        serverUrlState = url,
                        pairingCodeState = code,
                        settingsVisible = settings,
                        streamingText = streaming,
                        pendingMemoryCount = pendingMemories.size,
                        pendingMemories = pendingMemories,
                        memoryReviewVisible = memoryReview,
                        memoryActions = memoryActions,
                        onOrbTap = {
                            if (connected) {
                                if (state == "listening") stopListening() else {
                                    if (permsGranted()) startListening() else micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                }
                            } else {
                                settingsVisibleFlow.value = true
                            }
                        },
                        onSendText = { msg ->
                            if (!connected) return@VoiceModeScreen
                            submitUserMessage(msg, voice = false)
                        },
                        onServerUrlChange = {
                            serverUrlFlow.value = it
                            prefs.edit().putString("server_url", it).apply()
                        },
                        onPairingCodeChange = {
                            pairingCodeFlow.value = it
                            prefs.edit().putString("pairing_code", it).apply()
                        },
                        onConnect = {
                            voiceConnection?.connect(serverUrlFlow.value, pairingCodeFlow.value)
                        },
                        onDisconnect = { voiceConnection?.close() },
                        onToggleSettings = { settingsVisibleFlow.value = !settingsVisibleFlow.value },
                        onToggleReduceMotion = {
                            reduceMotionFlow.value = !reduceMotionFlow.value
                            prefs.edit().putBoolean("reduce_motion", reduceMotionFlow.value).apply()
                        },
                        onToggleMemoryReview = {
                            memoryReviewVisibleFlow.value = !memoryReviewVisibleFlow.value
                        }
                    )
                }
            }
        }
    }

    /** Updates the visible history and persists it so it survives restarts. */
    private fun setHistory(messages: List<ChatMessage>) {
        chatHistoryFlow.value = messages
        ChatStore.save(this, messages)
    }

    /** Reloads pending memory proposals; keeps the last list when offline. */
    private fun refreshPendingProposals() {
        lifecycleScope.launch {
            try {
                pendingProposalsFlow.value = pierceApi.pendingProposals()
            } catch (_: Exception) {
                // Offline, wrong pairing code or server down: keep current state.
            }
        }
    }

    private fun startListening() {
        if (stateFlow.value == "listening") return
        stateFlow.value = "listening"
        partialTranscriptFlow.value = ""
        orbAmplitudeFlow.value = 0f

        val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
        speechRecognizer = recognizer
        recognizer.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { statusFlow.value = "Te escucho..." }
            override fun onBeginningOfSpeech() { }
            override fun onRmsChanged(rmsdB: Float) {
                orbAmplitudeFlow.value = ((rmsdB + 12f) / 22f).coerceIn(0f, 1f)
            }
            override fun onBufferReceived(buffer: ByteArray?) { }
            override fun onEndOfSpeech() {
                orbAmplitudeFlow.value = 0f
                stateFlow.value = "thinking"
            }
            override fun onError(error: Int) {
                orbAmplitudeFlow.value = 0f
                stateFlow.value = "idle"
                statusFlow.value = when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                        "No te entendí. Tocá el orbe y probá de nuevo o escribí."
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                        "Falta permiso de micrófono."
                    else -> "Falló el reconocimiento. Probá de nuevo o escribí."
                }
            }
            override fun onResults(results: Bundle?) {
                orbAmplitudeFlow.value = 0f
                val recognized = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (recognized.isBlank()) {
                    stateFlow.value = "idle"
                    statusFlow.value = "No te entendí. Probá de nuevo."
                } else {
                    submitUserMessage(recognized, voice = true)
                }
            }
            override fun onPartialResults(partial: Bundle?) {
                partialTranscriptFlow.value = partial?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
            }
            override fun onEvent(eventType: Int, params: Bundle?) { }
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-AR")
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "es-AR,es-ES,es")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        try {
            recognizer.startListening(intent)
        } catch (e: Exception) {
            stateFlow.value = "idle"
            statusFlow.value = "No pude iniciar el micrófono."
        }
    }

    private fun stopListening() {
        speechRecognizer?.stopListening()
        speechRecognizer?.destroy()
        speechRecognizer = null
        orbAmplitudeFlow.value = 0f
    }

    private fun submitUserMessage(text: String, voice: Boolean) {
        setHistory(chatHistoryFlow.value + ChatMessage(ChatRole.USER, text))
        stateFlow.value = "thinking"
        partialTranscriptFlow.value = ""
        val sent = voiceConnection?.sendText(text) ?: false
        if (!sent) {
            stateFlow.value = "idle"
            setHistory(chatHistoryFlow.value + ChatMessage(ChatRole.SYSTEM, "No estoy conectado a la PC. Abrí los ajustes y probá Conectar."))
        }
    }

    private fun speak(text: String) {
        if (!ttsReady) return
        val utteranceId = "pierce-${System.currentTimeMillis()}"
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
    }

    private fun permsGranted(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    }

    override fun onDestroy() {
        super.onDestroy()
        tts?.shutdown()
        speechRecognizer?.destroy()
        voiceConnection?.close()
    }
}
