package com.pierce.assistant

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.gestures.detectTapGestures

enum class OrbState { IDLE, LISTENING, THINKING, SPEAKING }

@Composable
fun AnimatedOrb(
    state: OrbState,
    amplitude: Float = 0f,
    reduceMotion: Boolean = false,
    size: Dp = 200.dp,
    onClick: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val animatedAmplitude = remember { Animatable(0f) }
    LaunchedEffect(amplitude) {
        animatedAmplitude.animateTo(
            targetValue = amplitude.coerceIn(0f, 1f),
            animationSpec = tween(durationMillis = 60, easing = LinearEasing)
        )
    }

    val transition = updateTransition(targetState = state, label = "orbState")
    val scale by transition.animateFloat(
        transitionSpec = { spring(stiffness = Spring.StiffnessLow) },
        label = "scale"
    ) { s ->
        when (s) {
            OrbState.IDLE -> 1f
            OrbState.LISTENING -> 1f + (animatedAmplitude.value * 0.3f)
            OrbState.THINKING -> 1f
            OrbState.SPEAKING -> 1.05f
        }
    }

    val color = when (state) {
        OrbState.IDLE -> Color(0xFF00D4FF)
        OrbState.LISTENING -> Color(0xFF00FF9F)
        OrbState.THINKING -> Color(0xFFFFD166)
        OrbState.SPEAKING -> Color(0xFFB388FF)
    }

    val glowIntensity = when (state) {
        OrbState.IDLE -> 0.45f
        OrbState.LISTENING -> 0.75f + animatedAmplitude.value * 0.25f
        OrbState.THINKING -> 0.4f
        OrbState.SPEAKING -> 0.85f
    }

    val infinite = rememberInfiniteTransition(label = "orbPulse")
    val pulse by infinite.animateFloat(
        initialValue = 1f,
        targetValue = if (reduceMotion) 1f else 1.07f,
        animationSpec = infiniteRepeatable(
            animation = tween(2400, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    val effectiveScale = if (reduceMotion) scale else {
        scale * when (state) {
            OrbState.IDLE -> pulse
            OrbState.SPEAKING -> pulse
            else -> 1f
        }
    }

    Box(
        modifier = modifier,
        contentAlignment = Alignment.Center
    ) {
        Canvas(
            modifier = Modifier
                .size(size * 2f)
                .blur(48.dp)
        ) {
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(color.copy(alpha = glowIntensity * 0.65f), Color.Transparent),
                    center = center,
                    radius = size.toPx() * 2f * 0.45f
                ),
                radius = size.toPx() * 2f * 0.45f,
                center = center
            )
        }

        Canvas(
            modifier = Modifier.size(size)
        ) {
            val radius = (size.toPx() / 2f) * effectiveScale
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(color.copy(alpha = 0.98f), color, color.copy(alpha = 0.3f)),
                    center = center,
                    radius = radius
                ),
                radius = radius,
                center = center
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color.White.copy(alpha = 0.45f), Color.Transparent),
                    center = Offset(size.toPx() * 0.7f, size.toPx() * 0.7f),
                    radius = radius * 0.55f
                ),
                radius = radius * 0.55f,
                center = Offset(size.toPx() * 0.7f, size.toPx() * 0.7f)
            )

            if (state == OrbState.SPEAKING) {
                for (i in 0 until 3) {
                    val r = radius * (1f + 0.10f * (i + 1) * pulse)
                    drawCircle(
                        color = color.copy(alpha = 0.22f - (i * 0.06f)),
                        radius = r,
                        center = center,
                        style = Stroke(width = 1.5f)
                    )
                }
            }
        }

        Surface(
            shape = CircleShape,
            color = Color.Transparent,
            modifier = Modifier
                .size(size)
                .pointerInput(state) {
                    detectTapGestures(onTap = { onClick() })
                }
        ) {}
    }
}
