package com.payroll.mobile.designsystem

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Shared prototype design tokens (layout and colour only; never money rules). */
object PayrollPalette {
    val Primary = Color(0xFF3D3BB0)
    val PrimaryDark = Color(0xFF2A2880)
    val OnPrimary = Color(0xFFFFFFFF)
    val OnPrimaryMuted = Color(0xFFE4E3FA)
    val PrimaryPale = Color(0xFFDEDDF8)
    val UserBubble = Color(0xFFD5D3F6)
    val ChatBackground = Color(0xFFEEEDF6)
    val ScreenBackground = Color(0xFFF6F5FB)
    val Surface = Color(0xFFFFFFFF)
    val TextPrimary = Color(0xFF1B1A2E)
    val TextMuted = Color(0xFF55546B)
    val Outline = Color(0xFFD6D5E6)
    val Divider = Color(0xFFE6E5F0)
    val FieldBorder = Color(0xFF8A89A3)
    val WarningBackground = Color(0xFFFFF1D6)
    val WarningText = Color(0xFF6B4200)
    val Error = Color(0xFFA3231C)
    val Scrim = Color(0x80141332)
}

private val PayrollColors = lightColorScheme(
    primary = PayrollPalette.Primary,
    onPrimary = PayrollPalette.OnPrimary,
    primaryContainer = PayrollPalette.PrimaryPale,
    onPrimaryContainer = PayrollPalette.PrimaryDark,
    secondary = PayrollPalette.UserBubble,
    onSecondary = PayrollPalette.TextPrimary,
    secondaryContainer = PayrollPalette.PrimaryPale,
    onSecondaryContainer = PayrollPalette.PrimaryDark,
    tertiaryContainer = PayrollPalette.WarningBackground,
    onTertiaryContainer = PayrollPalette.WarningText,
    background = PayrollPalette.ScreenBackground,
    onBackground = PayrollPalette.TextPrimary,
    surface = PayrollPalette.Surface,
    onSurface = PayrollPalette.TextPrimary,
    surfaceVariant = PayrollPalette.ChatBackground,
    onSurfaceVariant = PayrollPalette.TextMuted,
    surfaceTint = PayrollPalette.Primary,
    surfaceBright = PayrollPalette.Surface,
    surfaceDim = PayrollPalette.ScreenBackground,
    surfaceContainer = PayrollPalette.Surface,
    surfaceContainerLowest = PayrollPalette.Surface,
    surfaceContainerLow = PayrollPalette.Surface,
    surfaceContainerHigh = PayrollPalette.Surface,
    surfaceContainerHighest = PayrollPalette.Surface,
    outline = PayrollPalette.FieldBorder,
    outlineVariant = PayrollPalette.Outline,
    error = PayrollPalette.Error,
    onError = PayrollPalette.OnPrimary,
    errorContainer = Color(0xFFFCE8E6),
    onErrorContainer = PayrollPalette.Error,
)

private val PayrollShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(22.dp),
)

private val PayrollTypography = Typography(
    headlineMedium = TextStyle(
        fontSize = 30.sp,
        lineHeight = 36.sp,
        fontWeight = FontWeight.Bold,
        color = PayrollPalette.Primary,
    ),
    headlineSmall = TextStyle(
        fontSize = 24.sp,
        lineHeight = 30.sp,
        fontWeight = FontWeight.Bold,
    ),
    titleLarge = TextStyle(
        fontSize = 20.sp,
        lineHeight = 26.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    titleMedium = TextStyle(
        fontSize = 17.sp,
        lineHeight = 23.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    titleSmall = TextStyle(
        fontSize = 15.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.SemiBold,
    ),
    bodyLarge = TextStyle(
        fontSize = 15.sp,
        lineHeight = 21.sp,
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontSize = 13.sp,
        lineHeight = 18.sp,
    ),
    labelLarge = TextStyle(
        fontSize = 14.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.SemiBold,
    ),
)

@Composable
fun PayrollTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PayrollColors,
        shapes = PayrollShapes,
        typography = PayrollTypography,
        content = content,
    )
}
