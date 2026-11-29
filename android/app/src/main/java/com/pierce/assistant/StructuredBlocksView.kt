package com.pierce.assistant

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Native renderers for every structured block the backend can send.
 * Panels are plain Jetpack Compose components with validated data — no HTML,
 * no remote views, no code execution from the model.
 */

private val PanelBackground = Color(0xFF12122A)
private val Accent = Color(0xFF00D4FF)
private val Muted = Color(0xFFAAAAAA)
private val Amber = Color(0xFFFFD166)
private val Positive = Color(0xFF00FF9F)
private val TrackColor = Color(0xFF2A2A3E)

@Composable
fun StructuredBlockView(
    block: PierceBlock,
    memoryActions: MemoryActions?,
    modifier: Modifier = Modifier
) {
    when (block) {
        is PierceBlock.TaskList -> TaskListPanel(block, modifier)
        is PierceBlock.Plan -> PlanPanel(block, modifier)
        is PierceBlock.LearningRoute -> LearningRoutePanel(block, modifier)
        is PierceBlock.Progress -> ProgressPanel(block, modifier)
        is PierceBlock.Summary -> SummaryPanel(block, modifier)
        is PierceBlock.Objectives -> ObjectivesPanel(block, modifier)
        is PierceBlock.MemoryProposals -> MemoryProposalsPanel(block, memoryActions, modifier)
    }
}

@Composable
private fun PanelCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        color = PanelBackground,
        shape = RoundedCornerShape(14.dp),
        modifier = modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            content = content
        )
    }
}

@Composable
private fun PanelTitle(text: String) {
    Text(
        text = text,
        color = Accent,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.SemiBold
    )
    Spacer(Modifier.height(8.dp))
}

private fun priorityColor(priority: String?): Color = when (priority) {
    "high" -> Color(0xFFFF8A80)
    "medium" -> Amber
    else -> Accent
}

@Composable
private fun TaskListPanel(block: PierceBlock.TaskList, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.title)
        block.tasks.forEach { task ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 3.dp)
            ) {
                Checkbox(
                    checked = task.done,
                    onCheckedChange = null,
                    enabled = false,
                    colors = CheckboxDefaults.colors(
                        checkedColor = Accent,
                        uncheckedColor = Muted,
                        disabledCheckedColor = Accent,
                        disabledUncheckedColor = Muted
                    )
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        text = task.title,
                        color = if (task.done) Muted else Color.White,
                        style = MaterialTheme.typography.bodyMedium,
                        textDecoration = if (task.done) TextDecoration.LineThrough else null
                    )
                    if (task.dueLabel != null || task.priority != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            task.dueLabel?.let { Tag(it, Amber) }
                            task.priority?.let { Tag(it, priorityColor(it)) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PlanPanel(block: PierceBlock.Plan, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.title)
        block.subtitle?.let {
            Text(it, color = Muted, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(8.dp))
        }
        block.steps.forEachIndexed { index, step ->
            Row(
                verticalAlignment = Alignment.Top,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 5.dp)
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(24.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(Accent.copy(alpha = 0.18f))
                ) {
                    Text(
                        text = (index + 1).toString(),
                        color = Accent,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        step.dayLabel?.let { Tag(it, Positive) }
                        if (step.done) Tag("Hecho", Positive)
                    }
                    if (step.dayLabel != null || step.done) Spacer(Modifier.height(3.dp))
                    Text(
                        text = step.title,
                        color = if (step.done) Muted else Color.White,
                        style = MaterialTheme.typography.bodyMedium,
                        textDecoration = if (step.done) TextDecoration.LineThrough else null
                    )
                    step.detail?.let {
                        Text(
                            text = it,
                            color = Muted,
                            style = MaterialTheme.typography.bodySmall,
                            lineHeight = 17.sp
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LearningRoutePanel(block: PierceBlock.LearningRoute, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.title)
        block.modules.forEachIndexed { index, module ->
            if (index > 0) Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "${index + 1}. ${module.title}",
                    color = Color.White,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                module.progress?.let { progress ->
                    Tag("${(progress * 100).toInt()}%", Accent)
                }
            }
            module.topics.forEach { topic ->
                Text(
                    text = "• $topic",
                    color = Muted,
                    style = MaterialTheme.typography.bodySmall,
                    lineHeight = 17.sp
                )
            }
            if (module.exercises.isNotEmpty()) {
                Text(
                    text = "Ejercicios: ${module.exercises.joinToString(" · ")}",
                    color = Amber,
                    style = MaterialTheme.typography.bodySmall,
                    lineHeight = 17.sp
                )
            }
            module.progress?.let { progress ->
                Spacer(Modifier.height(6.dp))
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = Accent,
                    trackColor = TrackColor
                )
            }
        }
    }
}

@Composable
private fun ProgressPanel(block: PierceBlock.Progress, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.label)
        block.items.forEach { item ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = item.label,
                    color = Color.White,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = "${(item.value * 100).toInt()}%",
                    color = Accent,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold
                )
            }
            Spacer(Modifier.height(4.dp))
            LinearProgressIndicator(
                progress = { item.value },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp)),
                color = Accent,
                trackColor = TrackColor
            )
            item.detail?.let {
                Text(
                    text = it,
                    color = Muted,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun SummaryPanel(block: PierceBlock.Summary, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.title)
        block.bullets.forEach { bullet ->
            Text(
                text = "• $bullet",
                color = Color(0xFFE0E0E0),
                style = MaterialTheme.typography.bodyMedium,
                lineHeight = 19.sp,
                modifier = Modifier.padding(vertical = 2.dp)
            )
        }
    }
}

@Composable
private fun ObjectivesPanel(block: PierceBlock.Objectives, modifier: Modifier = Modifier) {
    PanelCard(modifier) {
        PanelTitle(block.title)
        block.items.forEach { item ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 3.dp)
            ) {
                Checkbox(
                    checked = item.done,
                    onCheckedChange = null,
                    enabled = false,
                    colors = CheckboxDefaults.colors(
                        checkedColor = Positive,
                        uncheckedColor = Muted,
                        disabledCheckedColor = Positive,
                        disabledUncheckedColor = Muted
                    )
                )
                Text(
                    text = item.text,
                    color = if (item.done) Muted else Color.White,
                    style = MaterialTheme.typography.bodyMedium,
                    textDecoration = if (item.done) TextDecoration.LineThrough else null
                )
            }
        }
    }
}

@Composable
private fun MemoryProposalsPanel(
    block: PierceBlock.MemoryProposals,
    memoryActions: MemoryActions?,
    modifier: Modifier = Modifier
) {
    PanelCard(modifier) {
        PanelTitle("Recuerdos pendientes de tu aprobación")
        if (block.proposals.isEmpty()) {
            Text("No hay propuestas pendientes.", color = Muted, style = MaterialTheme.typography.bodySmall)
        } else {
            block.proposals.forEach { proposal ->
                MemoryProposalCard(proposal = proposal, actions = memoryActions)
            }
        }
    }
}
