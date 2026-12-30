package com.payroll.mobile.designsystem

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TextButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class PayrollTab(val labelKey: String) {
    CHATS("Chats"),
    ACTIVITY("Activity"),
    TOOLS("Tools"),
    ME("Me"),
}

fun payrollRoleLabel(role: String): String = when (role.trim().uppercase()) {
    "SUPER_ADMIN" -> "Super admin"
    "ADMIN" -> "Admin"
    "SUPERVISOR" -> "Supervisor"
    "EMPLOYEE" -> "Employee"
    "VIEWER" -> "View only"
    else -> role.lowercase()
        .replace('_', ' ')
        .replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
}

fun payrollStatusLabel(status: String): String = when (status.trim().uppercase()) {
    "PRESENT" -> "Present"
    "ABSENT" -> "Absent"
    "HALF_DAY" -> "Half day"
    "WFH" -> "Work from home"
    "LEAVE" -> "Leave"
    "HOLIDAY" -> "Holiday"
    "WEEKLY_OFF" -> "Weekly off"
    "PENDING" -> "Pending"
    "PAID" -> "Paid"
    "ACTIVE" -> "Active"
    "INACTIVE" -> "Inactive"
    "ARCHIVED" -> "Archived"
    "GENERATED" -> "Generated"
    "WAITING" -> "Waiting"
    "APPROVED" -> "Approved"
    "REJECTED" -> "Rejected"
    "CANCELLED" -> "Cancelled"
    "RESIGNATION" -> "Resignation"
    "TERMINATION" -> "Termination"
    "RETIREMENT" -> "Retirement"
    "CONTRACT_END" -> "Contract end"
    "OTHER" -> "Other"
    "BANK_TRANSFER" -> "Bank transfer"
    "CASH" -> "Cash"
    "CHEQUE" -> "Cheque"
    "UPI" -> "UPI"
    else -> status.trim().lowercase()
        .replace('_', ' ')
        .replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
}

@Composable
fun PayrollTopBar(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    backLabel: String = "Back",
    actions: @Composable RowScope.() -> Unit = {},
) {
    Surface(
        color = PayrollPalette.Primary,
        contentColor = PayrollPalette.OnPrimary,
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 60.dp)
                .padding(horizontal = if (onBack != null) 4.dp else 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (onBack != null) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clickable(onClick = onBack)
                        .payrollTalkBack(backLabel, role = Role.Button),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "‹",
                        color = PayrollPalette.OnPrimary,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = if (onBack != null) 4.dp else 0.dp),
            ) {
                Text(
                    text = title,
                    color = PayrollPalette.OnPrimary,
                    fontSize = 18.sp,
                    lineHeight = 22.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.payrollTalkBack(title, heading = true),
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        color = PayrollPalette.OnPrimaryMuted,
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                    )
                }
            }
            actions()
        }
    }
}

@Composable
fun PayrollBottomTabs(
    selected: PayrollTab,
    onSelect: (PayrollTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val strings = LocalPayrollStrings.current
    val labels = mapOf(
        PayrollTab.CHATS to strings.chatsTab,
        PayrollTab.ACTIVITY to strings.activityTab,
        PayrollTab.TOOLS to strings.toolsTab,
        PayrollTab.ME to strings.meTab,
    )
    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(PayrollPalette.Outline),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(PayrollPalette.Surface)
                .selectableGroup(),
        ) {
            PayrollTab.entries.forEach { tab ->
                val isSelected = tab == selected
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .height(58.dp)
                        .selectable(
                            selected = isSelected,
                            onClick = { onSelect(tab) },
                            role = Role.Tab,
                        )
                        .payrollTalkBack(labels.getValue(tab), role = Role.Tab),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        modifier = Modifier
                            .width(44.dp)
                            .height(3.dp)
                            .background(
                                if (isSelected) PayrollPalette.Primary else Color.Transparent,
                            ),
                    )
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = labels.getValue(tab),
                            color = if (isSelected) PayrollPalette.PrimaryDark else PayrollPalette.TextMuted,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                            fontSize = 14.sp,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PayrollCard(
    modifier: Modifier = Modifier,
    highlighted: Boolean = false,
    content: @Composable () -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = PayrollPalette.Surface,
        border = if (highlighted) {
            BorderStroke(2.dp, PayrollPalette.Primary)
        } else {
            BorderStroke(1.dp, PayrollPalette.Divider)
        },
        shadowElevation = 0.dp,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            content()
        }
    }
}

@Composable
fun PayrollRow(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    emphasizeValue: Boolean = true,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = label,
            color = PayrollPalette.TextMuted,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            color = PayrollPalette.TextPrimary,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (emphasizeValue) FontWeight.SemiBold else FontWeight.Normal,
            modifier = Modifier.weight(1.2f),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
    }
}

@Composable
fun PayrollWarning(message: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = PayrollPalette.WarningBackground,
        contentColor = PayrollPalette.WarningText,
        shape = RoundedCornerShape(8.dp),
    ) {
        Text(
            text = message,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            fontSize = 13.sp,
            lineHeight = 18.sp,
        )
    }
}

@Composable
fun PayrollTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    isError: Boolean = false,
    supportingText: String? = null,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    trailingIcon: @Composable (() -> Unit)? = null,
) {
    Column(modifier = modifier) {
        Text(
            text = label,
            color = PayrollPalette.TextMuted,
            fontSize = 13.sp,
            lineHeight = 18.sp,
        )
        Spacer(modifier = Modifier.height(6.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
            enabled = enabled,
            placeholder = placeholder?.let { { Text(it) } },
            singleLine = singleLine,
            isError = isError,
            supportingText = supportingText?.let { message -> { Text(message) } },
            visualTransformation = visualTransformation,
            keyboardOptions = keyboardOptions,
            trailingIcon = trailingIcon,
            shape = RoundedCornerShape(12.dp),
        )
    }
}

@Composable
fun PayrollPillButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    outlined: Boolean = false,
) {
    if (outlined) {
        Surface(
            onClick = onClick,
            enabled = enabled,
            modifier = modifier
                .heightIn(min = 48.dp)
                .payrollTalkBack(label, role = Role.Button),
            shape = RoundedCornerShape(24.dp),
            color = PayrollPalette.Surface,
            border = BorderStroke(1.dp, PayrollPalette.Primary),
            contentColor = PayrollPalette.Primary,
        ) {
            Box(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, fontWeight = FontWeight.SemiBold)
            }
        }
    } else {
        Surface(
            onClick = onClick,
            enabled = enabled,
            modifier = modifier
                .heightIn(min = 48.dp)
                .payrollTalkBack(label, role = Role.Button),
            shape = RoundedCornerShape(24.dp),
            color = PayrollPalette.Primary,
            contentColor = PayrollPalette.OnPrimary,
        ) {
            Box(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
fun PayrollTopAction(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .heightIn(min = 44.dp)
            .payrollButtonTarget()
            .payrollTalkBack(label, role = Role.Button),
    ) {
        Text(label, color = PayrollPalette.OnPrimary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
    }
}

@Composable
fun PayrollProgress(color: Color = PayrollPalette.Primary, size: Int = 28) {
    CircularProgressIndicator(
        modifier = Modifier.size(size.dp),
        strokeWidth = 2.dp,
        color = color,
    )
}

@Composable
fun PayrollChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        onClick = onClick,
        modifier = modifier
            .heightIn(min = 44.dp)
            .payrollButtonTarget()
            .payrollTalkBack(label, role = Role.Button),
        shape = RoundedCornerShape(22.dp),
        color = if (selected) PayrollPalette.PrimaryPale else PayrollPalette.Surface,
        border = BorderStroke(
            width = if (selected) 2.dp else 1.dp,
            color = if (selected) PayrollPalette.Primary else PayrollPalette.Outline,
        ),
    ) {
        Box(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                color = if (selected) PayrollPalette.PrimaryDark else PayrollPalette.TextMuted,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                fontSize = 13.sp,
            )
        }
    }
}
