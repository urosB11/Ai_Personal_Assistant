package com.pierce.assistant

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists the visible chat history (including structured blocks) in
 * SharedPreferences so conversations survive app restarts. Kept deliberately
 * simple: no database dependency, capped at the last [MAX_MESSAGES].
 */
object ChatStore {
    private const val PREFS_NAME = "pierce_chat"
    private const val KEY_HISTORY = "history_json"
    private const val MAX_MESSAGES = 200

    fun load(context: Context): List<ChatMessage> {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_HISTORY, null) ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            (0 until array.length())
                .mapNotNull { index -> decodeMessage(array.optJSONObject(index)) }
                .takeLast(MAX_MESSAGES)
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun save(context: Context, messages: List<ChatMessage>) {
        val array = JSONArray()
        messages.takeLast(MAX_MESSAGES).forEach { message -> array.put(encodeMessage(message)) }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_HISTORY, array.toString())
            .apply()
    }

    private fun encodeMessage(message: ChatMessage): JSONObject = JSONObject().apply {
        put("role", message.role.name)
        put("text", message.text)
        put("timestamp", message.timestamp)
        if (!message.blocks.isNullOrEmpty()) {
            put("blocks", encodeBlocks(message.blocks))
        }
    }

    private fun decodeMessage(obj: JSONObject?): ChatMessage? {
        if (obj == null) return null
        val role = try {
            ChatRole.valueOf(obj.optString("role", "ASSISTANT"))
        } catch (_: Exception) {
            return null
        }
        val text = obj.optString("text")
        if (text.isBlank()) return null
        val blocks = parseBlocksArray(obj.optJSONArray("blocks"))
        return ChatMessage(
            role = role,
            text = text,
            timestamp = obj.optLong("timestamp", System.currentTimeMillis()),
            blocks = blocks.ifEmpty { null }
        )
    }
}
