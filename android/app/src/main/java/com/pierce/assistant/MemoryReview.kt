package com.pierce.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Callbacks used by every UI that shows pending memory proposals. */
data class MemoryActions(
    val onApprove: (String) -> Unit,
    val onReject: (String) -> Unit,
    val onEdit: (String, String, String) -> Unit
)

val MEMORY_CATEGORY_LABELS = mapOf(
    "personal" to "Personal",
    "project" to "Proyecto",
    "operational" to "Operativo",
    "knowledge" to "Conocimiento",
    "conversational" to "Conversación"
)

private val Accent = Color(0xFF00D4FF)
private val Muted = Color(0xFFAAAAAA)
private val Positive = Color(0xFF00FF9F)

@Composable
fun Tag(text: String, color: Color) {
    Surface(
        color = color.copy(alpha = 0.16f),
        shape = RoundedCornerShape(8.dp)
    ) {
        Text(
            text = text,
            color = color,
            fontSize = 11.sp,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
        )
    }
}

@Composable
private fun ProposalActionsRow(
    decision: String?,
    onApprove: () -> Unit,
    onReject: () -> Unit,
    onEdit: () -> Unit
) {
    when (decision) {
        "approved" -> Text(
            text = "✓ Aprobado · guardado en tu memoria",
            color = Positive,
            fontSize = 12.sp,
            modifier = Modifier.padding(top = 8.dp)
        )
        "rejected" -> Text(
            text = "Rechazado · no se guardará",
            color = Muted,
            fontSize = 12.sp,
            modifier = Modifier.padding(top = 8.dp)
        )
        else -> Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.padding(top = 8.dp)
        ) {
            Button(
                onClick = onApprove,
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2E7D32)),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)
            ) { Text("Aprobar", fontSize = 12.sp, color = Color.White) }
            OutlinedButton(
                onClick = onReject,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)
            ) { Text("Rechazar", fontSize = 12.sp, color = Muted) }
            TextButton(
                onClick = onEdit,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
            ) { Text("Editar", fontSize = 12.sp, color = Accent) }
        }
    }
}

/** One proposal card with approve / reject / edit controls. */
@Composable
fun MemoryProposalCard(
    proposal: MemoryProposal,
    actions: MemoryActions?,
    modifier: Modifier = Modifier
) {
    var decision by remember(proposal.id) { mutableStateOf<String?>(null) }
    var editing by remember(proposal.id) { mutableStateOf(false) }

    Surface(
        color = Color(0xFF1A1A2E),
        shape = RoundedCornerShape(12.dp),
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
    ) {
        Column(Modifier.padding(12.dp)) {
            Tag(
                text = MEMORY_CATEGORY_LABELS[proposal.category] ?: proposal.category,
                color = Accent
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = proposal.title,
                color = Color.White,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = proposal.content,
                color = Muted,
                style = MaterialTheme.typography.bodySmall,
                lineHeight = 17.sp
            )
            if (actions != null) {
                ProposalActionsRow(
                    decision = decision,
                    onApprove = {
                        decision = "approved"
                        actions.onApprove(proposal.id)
                    },
                    onReject = {
                        decision = "rejected"
                        actions.onReject(proposal.id)
                    },
                    onEdit = { editing = true }
                )
            }
        }
    }

    if (editing && actions != null) {
        EditProposalDialog(
            proposal = proposal,
            onDismiss = { editing = false },
            onSave = { title, content ->
                editing = false
                actions.onEdit(proposal.id, title, content)
            }
        )
    }
}

@Composable
private fun EditProposalDialog(
    proposal: MemoryProposal,
    onDismiss: () -> Unit,
    onSave: (String, String) -> Unit
) {
    var title by remember { mutableStateOf(proposal.title) }
    var content by remember { mutableStateOf(proposal.content) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF1A1A2E),
        title = { Text("Editar recuerdo", color = Color.White) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Título", color = Muted) },
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = Color.White),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Accent,
                        unfocusedBorderColor = Color(0xFF444444),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        cursorColor = Accent
                    )
                )
                OutlinedTextField(
                    value = content,
                    onValueChange = { content = it },
                    label = { Text("Contenido", color = Muted) },
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = Color.White),
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Accent,
                        unfocusedBorderColor = Color(0xFF444444),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        cursorColor = Accent
                    )
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val trimmedTitle = title.trim()
                    val trimmedContent = content.trim()
                    if (trimmedTitle.isNotBlank() && trimmedContent.isNotBlank()) {
                        onSave(trimmedTitle, trimmedContent)
                    }
                }
            ) { Text("Guardar", color = Accent) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancelar", color = Muted) }
        }
    )
}

/** Banner shown when there are pending proposals to review. */
@Composable
fun PendingMemoryBanner(count: Int, onClick: () -> Unit, modifier: Modifier = Modifier) {
    if (count <= 0) return
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0xFF12251A))
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(RoundedCornerShape(4.dp))
                .background(Positive)
        )
        Spacer(Modifier.width(10.dp))
        Text(
            text = if (count == 1) "1 recuerdo pendiente de tu aprobación"
            else "$count recuerdos pendientes de tu aprobación",
            color = Positive,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = "Revisar",
            color = Accent,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold
        )
    }
}

/** Full-screen review of pending proposals (daily digest view). */
@Composable
fun MemoryReviewDialog(
    proposals: List<MemoryProposal>,
    actions: MemoryActions,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF1A1A2E),
        title = { Text("Propuestas de recuerdo", color = Color.White) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    text = "Pierce detectó estos datos en tus conversaciones. Nada se guarda hasta que lo apruebes.",
                    color = Muted,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(bottom = 8.dp)
                )
                if (proposals.isEmpty()) {
                    Text("No hay propuestas pendientes.", color = Muted)
                } else {
                    proposals.forEach { proposal ->
                        MemoryProposalCard(proposal = proposal, actions = actions)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Cerrar", color = Accent) }
        }
    )
}
