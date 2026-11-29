package com.pierce.assistant

import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/**
 * HTTP client for the pairing-protected memory API.
 * Every call sends `x-pierce-code`; failures throw IOException with a
 * human-readable message taken from the backend error body.
 */
class PierceApi(
    private val baseUrl: () -> String,
    private val pairingCode: () -> String
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    suspend fun pendingProposals(): List<MemoryProposal> = withContext(Dispatchers.IO) {
        val request = requestBuilder("/api/memory/proposals?status=pending").get().build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException(errorMessage(body, response.code))
            val array = try {
                JSONObject(body).optJSONArray("proposals")
            } catch (_: Exception) {
                null
            }
            array.toProposals()
        }
    }

    suspend fun approveProposal(id: String) = withContext(Dispatchers.IO) {
        val request = requestBuilder("/api/memory/proposals/$id/approve")
            .post(jsonBody("{}"))
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException(errorMessage(response.body?.string().orEmpty(), response.code))
            }
        }
    }

    suspend fun rejectProposal(id: String) = withContext(Dispatchers.IO) {
        val request = requestBuilder("/api/memory/proposals/$id/reject")
            .post(jsonBody("{}"))
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException(errorMessage(response.body?.string().orEmpty(), response.code))
            }
        }
    }

    suspend fun updateProposal(id: String, title: String, content: String) = withContext(Dispatchers.IO) {
        val payload = JSONObject().put("title", title).put("content", content).toString()
        val request = requestBuilder("/api/memory/proposals/$id")
            .patch(jsonBody(payload))
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException(errorMessage(response.body?.string().orEmpty(), response.code))
            }
        }
    }

    private fun requestBuilder(path: String): Request.Builder {
        val base = baseUrl().trim().trimEnd('/')
        require(base.startsWith("http")) { "Dirección de la PC inválida" }
        return Request.Builder()
            .url(base + path)
            .header("x-pierce-code", pairingCode().trim())
    }

    private fun errorMessage(body: String, code: Int): String {
        return try {
            val json = JSONObject(body)
            json.optString("message").ifBlank { json.optString("error") }.ifBlank { "HTTP $code" }
        } catch (_: Exception) {
            "HTTP $code"
        }
    }

    private fun JSONArray?.toProposals(): List<MemoryProposal> {
        if (this == null) return emptyList()
        val out = mutableListOf<MemoryProposal>()
        for (index in 0 until length()) {
            val obj = optJSONObject(index) ?: continue
            val id = obj.optString("id")
            if (id.isBlank()) continue
            out.add(
                MemoryProposal(
                    id = id,
                    category = obj.optString("category"),
                    title = obj.optString("title"),
                    content = obj.optString("content")
                )
            )
        }
        return out
    }
}

private fun jsonBody(value: String): RequestBody =
    value.toRequestBody("application/json; charset=utf-8".toMediaType())
