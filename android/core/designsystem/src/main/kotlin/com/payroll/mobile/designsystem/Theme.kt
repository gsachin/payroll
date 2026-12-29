package com.payroll.mobile.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val PayrollColors = lightColorScheme(
    primary = Color(0xFF3D3BB0),
    onPrimary = Color(0xFFFFFFFF),
    background = Color(0xFFF7F7FB),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF1D1C2B),
    error = Color(0xFFA3231C),
)

@Composable
fun PayrollTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PayrollColors,
        content = content,
    )
}
