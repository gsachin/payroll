package com.payroll.mobile.designsystem

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

const val MIN_TOUCH_TARGET_DP = 48
const val MAX_SUPPORTED_FONT_SCALE = 2.0f

enum class MainFlow {
    LOGIN,
    CHAT,
    SETTINGS,
    ACTIVITY,
    NOTIFICATIONS,
    SELF_SERVICE,
    ATTENDANCE,
    PAYROLL,
    BILLING,
    SETUP,
}

data class AccessibilitySpec(
    val flow: MainFlow,
    val interactiveLabels: List<String>,
    val liveStatusLabels: List<String>,
    val scrollable: Boolean = true,
    val supportsLargeFont: Boolean = true,
    val minTouchTargetDp: Int = MIN_TOUCH_TARGET_DP,
)

fun accessibilitySpec(
    flow: MainFlow,
    strings: PayrollStrings,
): AccessibilitySpec = when (flow) {
    MainFlow.LOGIN -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(
            strings.emailOrMobile,
            strings.password,
            strings.sharedDevice,
            strings.signIn,
            strings.serverUrlLabel,
            strings.saveServerUrl,
        ),
        liveStatusLabels = listOf(strings.couldNotConnect, strings.requestId),
    )
    MainFlow.CHAT -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(
            strings.activity,
            strings.notifications,
            strings.settings,
            strings.signOut,
            strings.usePlusForTools,
        ),
        liveStatusLabels = listOf(strings.couldNotLoadTools, strings.requestId),
    )
    MainFlow.SETTINGS -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(
            strings.languageLabel,
            strings.english,
            strings.hindi,
            strings.pushNotifications,
            strings.inAppNotifications,
            strings.emailNotifications,
            strings.savePreferences,
            strings.updatePassword,
            strings.setupPin,
            strings.signOut,
        ),
        liveStatusLabels = listOf(strings.preferencesSaved, strings.passwordUpdated, strings.pinSet),
    )
    MainFlow.ACTIVITY -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.all, strings.waiting, strings.done, strings.postComment, strings.back),
        liveStatusLabels = listOf(strings.activityEmpty, strings.requestId),
    )
    MainFlow.NOTIFICATIONS -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.markAllRead, strings.markRead, strings.open, strings.back),
        liveStatusLabels = listOf(strings.notificationsEmpty, strings.requestId),
    )
    MainFlow.SELF_SERVICE -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.back, strings.submit, strings.openRequest),
        liveStatusLabels = listOf(strings.requestId, strings.noPermission),
    )
    MainFlow.ATTENDANCE -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.back, strings.save, strings.submit),
        liveStatusLabels = listOf(strings.requestId, strings.offlineRequired),
    )
    MainFlow.PAYROLL -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.back, strings.save, strings.open),
        liveStatusLabels = listOf(strings.requestId, strings.noPermission),
    )
    MainFlow.BILLING -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.back, strings.save, strings.open),
        liveStatusLabels = listOf(strings.requestId, strings.noPermission),
    )
    MainFlow.SETUP -> AccessibilitySpec(
        flow = flow,
        interactiveLabels = listOf(strings.back, strings.save, strings.submit),
        liveStatusLabels = listOf(strings.requestId, strings.noPermission),
    )
}

object AccessibilityAudit {
    fun mainFlowSpecs(strings: PayrollStrings): List<AccessibilitySpec> =
        MainFlow.entries.map { accessibilitySpec(it, strings) }

    fun audit(
        specs: List<AccessibilitySpec>,
        fontScale: Float,
    ): List<String> = buildList {
        if (fontScale > MAX_SUPPORTED_FONT_SCALE) {
            add("font scale $fontScale exceeds supported ${MAX_SUPPORTED_FONT_SCALE}")
        }
        for (spec in specs) {
            if (!spec.scrollable) add("${spec.flow}: content is not scrollable")
            if (!spec.supportsLargeFont) add("${spec.flow}: large font is not supported")
            if (spec.minTouchTargetDp < MIN_TOUCH_TARGET_DP) {
                add("${spec.flow}: touch target ${spec.minTouchTargetDp}dp is below ${MIN_TOUCH_TARGET_DP}dp")
            }
            if (spec.interactiveLabels.isEmpty()) {
                add("${spec.flow}: no TalkBack labels for interactive controls")
            }
            spec.interactiveLabels.forEachIndexed { index, label ->
                if (label.isBlank()) add("${spec.flow}: interactive label $index is blank")
            }
            if (spec.liveStatusLabels.isEmpty()) {
                add("${spec.flow}: no live status labels")
            }
            spec.liveStatusLabels.forEachIndexed { index, label ->
                if (label.isBlank()) add("${spec.flow}: live status label $index is blank")
            }
        }
    }
}

fun Modifier.payrollTouchTarget(): Modifier = this
    .heightIn(min = MIN_TOUCH_TARGET_DP.dp)
    .widthIn(min = MIN_TOUCH_TARGET_DP.dp)

fun Modifier.payrollButtonTarget(): Modifier = heightIn(min = MIN_TOUCH_TARGET_DP.dp)

fun Modifier.payrollTalkBack(
    label: String,
    role: Role? = null,
    heading: Boolean = false,
    liveStatus: Boolean = false,
): Modifier = semantics(mergeDescendants = true) {
    if (label.isNotBlank()) {
        contentDescription = label
    }
    if (role != null) {
        this.role = role
    }
    if (heading) {
        this.heading()
    }
    if (liveStatus) {
        liveRegion = LiveRegionMode.Polite
    }
}
