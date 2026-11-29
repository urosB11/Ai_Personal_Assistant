package com.pierce.assistant

import android.os.Handler
import android.os.Looper
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class VoiceConnection(
    private val listener: Listener,
) {
    interface Listener {
        fun onConnected()
        fun onAuthenticated()
        fun onAssistantState(state: String)
        fun onTextDelta(text: String)
        fun onAssistantMessage(text: String)
        fun onAssistantContent(blocksJson: String)
        fun onError(message: String)
        fun onDisconnected()
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()
    private var socket: WebSocket? = null
    private var pairingCode: String = ""
    private var authenticated = false

    fun connect(serverUrl: String, code: String) {
        close()
        pairingCode = code.trim()
        authenticated = false
        val normalized = serverUrl.trim().trimEnd('/')
        val wsUrl = when {
            normalized.startsWith("https://") -> "wss://${normalized.removePrefix("https://")}/api/voice"
            normalized.startsWith("http://") -> "ws://${normalized.removePrefix("http://")}/api/voice"
            else -> ""
        }
        if (wsUrl.isBlank() || pairingCode.isBlank()) {
            post { onError("Configurá la dirección de la PC y el código de emparejamiento.") }
            return
        }

        val request = Request.Builder().url(wsUrl).build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                post { onConnected() }
                webSocket.send(JSONObject().put("type", "authenticate").put("pairingCode", pairingCode).toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val event = try { JSONObject(text) } catch (_: Exception) { return }
                when (event.optString("type")) {
                    "authenticated" -> {
                        authenticated = true
                        post { onAuthenticated() }
                    }
                    "assistant.state" -> post { onAssistantState(event.optString("state", "idle")) }
                    "assistant.text.delta" -> post { onTextDelta(event.optString("text")) }
                    "assistant.message" -> post { onAssistantMessage(event.optString("text")) }
                    "assistant.content" -> post {
                        onAssistantContent(event.optJSONArray("blocks")?.toString() ?: "[]")
                    }
                    "error" -> post { onError(event.optString("message", "Falló la conexión con Pierce.")) }
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                // The session is dead: drop the authenticated flag so sendText
                // cannot report success against a broken socket.
                authenticated = false
                post { onError("No pude conectar con la PC. Revisá que esté encendida, en la misma red y que Pierce esté iniciado.") }
                post { onDisconnected() }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                authenticated = false
                post { onDisconnected() }
            }
        })
    }

    fun sendText(text: String): Boolean {
        if (!authenticated) return false
        return socket?.send(JSONObject().put("type", "user.message").put("text", text).toString()) ?: false
    }

    fun stopSession() {
        socket?.send(JSONObject().put("type", "session.stop").toString())
    }

    fun close() {
        authenticated = false
        socket?.close(1000, "User closed session")
        socket = null
    }

    private fun post(block: Listener.() -> Unit) {
        mainHandler.post { listener.block() }
    }
}
