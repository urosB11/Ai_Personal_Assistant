package com.pierce.assistant

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material.icons.filled.Send
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@Composable
fun VoiceModeScreen(
    state: String,
    chatHistory: List<ChatMessage>,
    partialTranscript: String,
    orbAmplitude: Float,
    reduceMotion: Boolean,
    connected: Boolean,
    statusMessage: String,
    serverUrlState: String,
    pairingCodeState: String,
    settingsVisible: Boolean,
    streamingText: String = "",
    pendingMemoryCount: Int = 0,
    pendingMemories: List<MemoryProposal> = emptyList(),
    memoryReviewVisible: Boolean = false,
    memoryActions: MemoryActions? = null,
    onOrbTap: () -> Unit,
    onSendText: (String) -> Unit,
    onServerUrlChange: (String) -> Unit,
    onPairingCodeChange: (String) -> Unit,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onToggleSettings: () -> Unit,
    onToggleReduceMotion: () -> Unit,
    onToggleMemoryReview: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val bg = Color(0xFF0A0A0A)

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(bg, Color(0xFF05050E))))
    ) {
        // Top bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp)
                .padding(horizontal = 24.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "Pierce",
                color = Color.White.copy(alpha = 0.7f),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold
            )
            IconButton(onClick = onToggleSettings) {
                Icon(
                    imageVector = Icons.Default.Settings,
                    contentDescription = "Ajustes",
                    tint = Color.White.copy(alpha = 0.6f)
                )
            }
        }

        if (memoryReviewVisible && memoryActions != null) {
            MemoryReviewDialog(
                proposals = pendingMemories,
                actions = memoryActions,
                onDismiss = onToggleMemoryReview
            )
        }

        if (settingsVisible) {
            AlertDialog(
                onDismissRequest = onToggleSettings,
                containerColor = Color(0xFF1A1A2E),
                title = { Text("Ajustes", color = Color.White) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = serverUrlState,
                            onValueChange = onServerUrlChange,
                            label = { Text("Dirección de la PC", color = Color(0xFFAAAAAA)) },
                            textStyle = androidx.compose.material3.MaterialTheme.typography.bodyMedium.copy(color = Color.White),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = Color(0xFF00D4FF),
                                unfocusedBorderColor = Color(0xFF444444),
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                cursorColor = Color(0xFF00D4FF)
                            ),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = pairingCodeState,
                            onValueChange = onPairingCodeChange,
                            label = { Text("Código de emparejamiento", color = Color(0xFFAAAAAA)) },
                            textStyle = androidx.compose.material3.MaterialTheme.typography.bodyMedium.copy(color = Color.White, fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = Color(0xFF00D4FF),
                                unfocusedBorderColor = Color(0xFF444444),
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                cursorColor = Color(0xFF00D4FF)
                            ),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        if (connected) {
                            Button(
                                onClick = onDisconnect,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E88E5)),
                                modifier = Modifier.fillMaxWidth()
                            ) { Text("Desemparejar", color = Color.White) }
                        } else {
                            Button(
                                onClick = onConnect,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E88E5)),
                                modifier = Modifier.fillMaxWidth()
                            ) { Text("Conectar con la PC", color = Color.White) }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Reducción de movimiento", color = Color(0xFFAAAAAA))
                            Switch(
                                checked = reduceMotion,
                                onCheckedChange = { onToggleReduceMotion() },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color(0xFF00D4FF),
                                    checkedTrackColor = Color(0xFF00D4FF).copy(alpha = 0.3f)
                                )
                            )
                        }
                        Text(
                            text = statusMessage,
                            color = Color(0xFFAAAAAA),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                },
                confirmButton = {
                    TextButton(onClick = onToggleSettings) { Text("Cerrar", color = Color(0xFF00D4FF)) }
                }
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = 56.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Pending memory proposals (daily digest) — tappable banner.
            if (!settingsVisible && !memoryReviewVisible && pendingMemoryCount > 0) {
                PendingMemoryBanner(count = pendingMemoryCount, onClick = onToggleMemoryReview)
            }

            // Orb + status
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(2.2f),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    AnimatedOrb(
                        state = when (state) {
                            "listening" -> OrbState.LISTENING
                            "thinking" -> OrbState.THINKING
                            "speaking" -> OrbState.SPEAKING
                            else -> OrbState.IDLE
                        },
                        amplitude = orbAmplitude,
                        reduceMotion = reduceMotion,
                        size = 200.dp,
                        onClick = onOrbTap
                    )

                    Spacer(Modifier.height(24.dp))

                    Text(
                        text = when (state) {
                            "listening" -> "Te escucho..."
                            "thinking" -> "Pensando..."
                            "speaking" -> "Pierce responde"
                            else -> if (!connected) "Conectá la PC" else "Tocá el orbe para hablar"
                        },
                        color = Color.White.copy(alpha = 0.7f),
                        style = MaterialTheme.typography.bodyMedium
                    )

                    if (partialTranscript.isNotBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = partialTranscript,
                            color = Color(0xFF00D4FF).copy(alpha = 0.9f),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }

            // Chat history (text + native structured panels + streaming reply)
            ChatHistory(
                messages = chatHistory,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(2.0f),
                streamingText = streamingText,
                memoryActions = memoryActions
            )

            // Status message
            if (statusMessage.isNotBlank()) {
                Text(
                    text = statusMessage,
                    color = Color(0xFFAAAAAA),
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }

            // Text input
            ChatInputRow(
                connected = connected,
                onSend = onSendText,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            )
        }
    }
}

@Composable
fun ChatInputRow(
    connected: Boolean,
    onSend: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var text by remember { mutableStateOf("") }

    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        OutlinedTextField(
            value = text,
            onValueChange = { text = it },
            placeholder = { Text("Escribí un mensaje...", color = Color(0xFFAAAAAA)) },
            textStyle = androidx.compose.material3.MaterialTheme.typography.bodyMedium.copy(color = Color.White),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Color(0xFF00D4FF),
                unfocusedBorderColor = Color(0xFF444444),
                focusedTextColor = Color.White,
                unfocusedTextColor = Color.White,
                cursorColor = Color(0xFF00D4FF)
            ),
            shape = RoundedCornerShape(24.dp),
            modifier = Modifier.weight(1f),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send, keyboardType = KeyboardType.Text),
            keyboardActions = KeyboardActions(onSend = {
                val msg = text.trim()
                if (msg.isNotBlank()) {
                    onSend(msg)
                    text = ""
                }
            }),
            singleLine = true
        )
        FilledIconButton(
            onClick = {
                val msg = text.trim()
                if (msg.isNotBlank()) {
                    onSend(msg)
                    text = ""
                }
            },
            colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color(0xFF00D4FF)),
            modifier = Modifier.size(48.dp)
        ) {
            Icon(
                imageVector = androidx.compose.material.icons.Icons.Filled.Send,

                contentDescription = "Enviar",
                tint = Color.Black
            )
        }
    }
}
