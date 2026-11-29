package com.pierce.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class ChatRole { USER, ASSISTANT, SYSTEM }

data class ChatMessage(
    val role: ChatRole,
    val text: String,
    val timestamp: Long = System.currentTimeMillis(),
    val blocks: List<PierceBlock>? = null
)

@Composable
fun ChatBubble(
    message: ChatMessage,
    memoryActions: MemoryActions? = null,
    modifier: Modifier = Modifier
) {
    val isUser = message.role == ChatRole.USER
    val isSystem = message.role == ChatRole.SYSTEM

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp, horizontal = 16.dp),
            horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
            verticalAlignment = Alignment.Top
        ) {
            Box(
                modifier = Modifier
                    .widthIn(max = 300.dp)
                    .background(
                        brush = if (isUser)
                            Brush.horizontalGradient(listOf(Color(0xFF00D4FF), Color(0xFF0066CC)))
                        else if (isSystem)
                            Brush.horizontalGradient(listOf(Color(0xFFFF5252).copy(alpha = 0.25f), Color(0xFF9A0007).copy(alpha = 0.25f)))
                        else
                            Brush.horizontalGradient(listOf(Color(0xFF1A1A2E), Color(0xFF16213E))),
                        shape = RoundedCornerShape(
                            topStart = if (isUser) 18.dp else 6.dp,
                            topEnd = if (isUser) 6.dp else 18.dp,
                            bottomStart = 18.dp,
                            bottomEnd = 18.dp
                        )
                    )
                    .padding(12.dp, 8.dp)
            ) {
                Text(
                    text = message.text,
                    color = if (isSystem) Color(0xFFFF8A80) else if (isUser) Color.White else Color(0xFFE0E0E0),
                    style = MaterialTheme.typography.bodyMedium,
                    lineHeight = 20.sp,
                    fontWeight = if (isSystem) FontWeight.SemiBold else FontWeight.Normal
                )
            }
        }

        // Structured panels rendered natively below the assistant bubble.
        val blocks = message.blocks
        if (!blocks.isNullOrEmpty()) {
            Column(
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 4.dp)
            ) {
                blocks.forEachIndexed { index, block ->
                    if (index > 0) Spacer(Modifier.height(6.dp))
                    StructuredBlockView(block = block, memoryActions = memoryActions)
                }
            }
        }
    }
}

@Composable
fun ChatHistory(
    messages: List<ChatMessage>,
    modifier: Modifier = Modifier,
    streamingText: String = "",
    memoryActions: MemoryActions? = null
) {
    val listState = rememberLazyListState()

    LaunchedEffect(messages.size, streamingText.length) {
        val target = if (streamingText.isNotBlank()) messages.size else messages.size - 1
        if (target >= 0) listState.animateScrollToItem(target)
    }

    LazyColumn(
        state = listState,
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        itemsIndexed(messages, key = { index, message -> "${message.timestamp}_$index" }) { _, msg ->
            ChatBubble(message = msg, memoryActions = memoryActions)
        }
        if (streamingText.isNotBlank()) {
            item(key = "streaming") {
                ChatBubble(
                    message = ChatMessage(ChatRole.ASSISTANT, streamingText),
                    memoryActions = memoryActions
                )
            }
        }
    }
}
