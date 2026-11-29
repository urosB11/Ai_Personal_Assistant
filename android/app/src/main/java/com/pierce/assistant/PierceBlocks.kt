package com.pierce.assistant

import org.json.JSONArray
import org.json.JSONObject

data class PierceTask(
    val title: String,
    val done: Boolean,
    val dueLabel: String?,
    val priority: String?
)

data class PlanStep(
    val title: String,
    val detail: String?,
    val dayLabel: String?,
    val done: Boolean
)

data class LearningModule(
    val title: String,
    val topics: List<String>,
    val exercises: List<String>,
    val progress: Float?
)

data class ProgressItem(
    val label: String,
    val value: Float,
    val detail: String?
)

data class ObjectiveItem(
    val text: String,
    val done: Boolean
)

data class MemoryProposal(
    val id: String,
    val category: String,
    val title: String,
    val content: String
)

/**
 * Native representations of the validated structured-response contract.
 * The backend never sends HTML or executable code: only these blocks.
 */
sealed class PierceBlock {
    data class TaskList(val title: String, val tasks: List<PierceTask>) : PierceBlock()
    data class Plan(val title: String, val subtitle: String?, val steps: List<PlanStep>) : PierceBlock()
    data class LearningRoute(val title: String, val modules: List<LearningModule>) : PierceBlock()
    data class Progress(val label: String, val items: List<ProgressItem>) : PierceBlock()
    data class Summary(val title: String, val bullets: List<String>) : PierceBlock()
    data class Objectives(val title: String, val items: List<ObjectiveItem>) : PierceBlock()
    data class MemoryProposals(val proposals: List<MemoryProposal>) : PierceBlock()
}

private fun <T> JSONArray?.mapObjects(transform: (JSONObject) -> T): List<T> {
    if (this == null) return emptyList()
    val out = ArrayList<T>(length())
    for (index in 0 until length()) {
        val obj = optJSONObject(index) ?: continue
        try {
            out.add(transform(obj))
        } catch (_: Exception) {
            // skip malformed item instead of dropping the whole panel
        }
    }
    return out
}

private fun JSONArray?.toStringList(): List<String> {
    if (this == null) return emptyList()
    val out = mutableListOf<String>()
    for (index in 0 until length()) {
        optString(index).takeIf { it.isNotBlank() }?.let { out.add(it) }
    }
    return out
}

private fun parseBlock(obj: JSONObject): PierceBlock? = when (obj.optString("type")) {
    "task_list" -> PierceBlock.TaskList(
        title = obj.optString("title", "Tareas"),
        tasks = obj.optJSONArray("tasks").mapObjects { task ->
            PierceTask(
                title = task.optString("title"),
                done = task.optBoolean("done", false),
                dueLabel = task.optString("dueLabel").takeIf { it.isNotBlank() },
                priority = task.optString("priority").takeIf { it.isNotBlank() }
            )
        }.filter { it.title.isNotBlank() }
    )

    "plan" -> PierceBlock.Plan(
        title = obj.optString("title", "Plan"),
        subtitle = obj.optString("subtitle").takeIf { it.isNotBlank() },
        steps = obj.optJSONArray("steps").mapObjects { step ->
            PlanStep(
                title = step.optString("title"),
                detail = step.optString("detail").takeIf { it.isNotBlank() },
                dayLabel = step.optString("dayLabel").takeIf { it.isNotBlank() },
                done = step.optBoolean("done", false)
            )
        }.filter { it.title.isNotBlank() }
    )

    "learning_route" -> PierceBlock.LearningRoute(
        title = obj.optString("title", "Ruta de aprendizaje"),
        modules = obj.optJSONArray("modules").mapObjects { module ->
            LearningModule(
                title = module.optString("title"),
                topics = module.optJSONArray("topics").toStringList(),
                exercises = module.optJSONArray("exercises").toStringList(),
                progress = if (module.has("progress")) {
                    module.optDouble("progress", Double.NaN).toFloat().coerceIn(0f, 1f)
                } else null
            )
        }.filter { it.title.isNotBlank() }
    )

    "progress" -> PierceBlock.Progress(
        label = obj.optString("label", "Progreso"),
        items = obj.optJSONArray("items").mapObjects { item ->
            ProgressItem(
                label = item.optString("label"),
                value = item.optDouble("value", 0.0).toFloat().coerceIn(0f, 1f),
                detail = item.optString("detail").takeIf { it.isNotBlank() }
            )
        }.filter { it.label.isNotBlank() }
    )

    "summary" -> PierceBlock.Summary(
        title = obj.optString("title", "Resumen"),
        bullets = obj.optJSONArray("bullets").toStringList()
    )

    "objectives" -> PierceBlock.Objectives(
        title = obj.optString("title", "Objetivos"),
        items = obj.optJSONArray("items").mapObjects { item ->
            ObjectiveItem(
                text = item.optString("text"),
                done = item.optBoolean("done", false)
            )
        }.filter { it.text.isNotBlank() }
    )

    "memory_proposals" -> PierceBlock.MemoryProposals(
        proposals = obj.optJSONArray("proposals").mapObjects { proposal ->
            MemoryProposal(
                id = proposal.optString("id"),
                category = proposal.optString("category"),
                title = proposal.optString("title"),
                content = proposal.optString("content")
            )
        }.filter { it.id.isNotBlank() }
    )

    else -> null
}

fun parseBlocksArray(array: JSONArray?): List<PierceBlock> {
    if (array == null) return emptyList()
    val blocks = mutableListOf<PierceBlock>()
    for (index in 0 until array.length()) {
        val obj = array.optJSONObject(index) ?: continue
        val block = try {
            parseBlock(obj)
        } catch (_: Exception) {
            null
        }
        if (block != null) blocks.add(block)
    }
    return blocks
}

/** Parses the JSON array string of an `assistant.content` event. */
fun parseBlocks(json: String?): List<PierceBlock> {
    if (json.isNullOrBlank()) return emptyList()
    val array = try {
        JSONArray(json)
    } catch (_: Exception) {
        return emptyList()
    }
    return parseBlocksArray(array)
}

fun encodeBlocks(blocks: List<PierceBlock>): JSONArray {
    val array = JSONArray()
    blocks.forEach { block ->
        val obj = JSONObject()
        when (block) {
            is PierceBlock.TaskList -> {
                obj.put("type", "task_list")
                obj.put("title", block.title)
                obj.put("tasks", JSONArray().apply {
                    block.tasks.forEach { task ->
                        put(JSONObject()
                            .put("title", task.title)
                            .put("done", task.done)
                            .putOpt("dueLabel", task.dueLabel)
                            .putOpt("priority", task.priority))
                    }
                })
            }
            is PierceBlock.Plan -> {
                obj.put("type", "plan")
                obj.put("title", block.title)
                obj.putOpt("subtitle", block.subtitle)
                obj.put("steps", JSONArray().apply {
                    block.steps.forEach { step ->
                        put(JSONObject()
                            .put("title", step.title)
                            .putOpt("detail", step.detail)
                            .putOpt("dayLabel", step.dayLabel)
                            .put("done", step.done))
                    }
                })
            }
            is PierceBlock.LearningRoute -> {
                obj.put("type", "learning_route")
                obj.put("title", block.title)
                obj.put("modules", JSONArray().apply {
                    block.modules.forEach { module ->
                        put(JSONObject()
                            .put("title", module.title)
                            .put("topics", JSONArray(module.topics))
                            .put("exercises", JSONArray(module.exercises))
                            .putOpt("progress", module.progress?.toDouble()))
                    }
                })
            }
            is PierceBlock.Progress -> {
                obj.put("type", "progress")
                obj.put("label", block.label)
                obj.put("items", JSONArray().apply {
                    block.items.forEach { item ->
                        put(JSONObject()
                            .put("label", item.label)
                            .put("value", item.value.toDouble())
                            .putOpt("detail", item.detail))
                    }
                })
            }
            is PierceBlock.Summary -> {
                obj.put("type", "summary")
                obj.put("title", block.title)
                obj.put("bullets", JSONArray(block.bullets))
            }
            is PierceBlock.Objectives -> {
                obj.put("type", "objectives")
                obj.put("title", block.title)
                obj.put("items", JSONArray().apply {
                    block.items.forEach { item ->
                        put(JSONObject().put("text", item.text).put("done", item.done))
                    }
                })
            }
            is PierceBlock.MemoryProposals -> {
                obj.put("type", "memory_proposals")
                obj.put("proposals", JSONArray().apply {
                    block.proposals.forEach { proposal ->
                        put(JSONObject()
                            .put("id", proposal.id)
                            .put("category", proposal.category)
                            .put("title", proposal.title)
                            .put("content", proposal.content))
                    }
                })
            }
        }
        array.put(obj)
    }
    return array
}
