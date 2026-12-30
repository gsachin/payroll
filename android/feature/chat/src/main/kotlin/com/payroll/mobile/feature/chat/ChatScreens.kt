package com.payroll.mobile.feature.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.payroll.mobile.designsystem.*
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.designsystem.payrollTouchTarget
import com.payroll.mobile.network.generated.Me

private val ScrimColor = Color(0x80141332)

@Composable
fun ChatRoute(
    viewModel: ChatViewModel,
    user: Me,
    onSignOut: () -> Unit,
    executor: PendingActionExecutor? = null,
    onOpenAttendance: () -> Unit = {},
    onOpenOverview: () -> Unit = {},
    onOpenAttendanceReport: () -> Unit = {},
    onOpenCorrectDay: (Boolean) -> Unit = {},
    onOpenSetup: (String) -> Unit = {},
    onOpenPayroll: (String) -> Unit = {},
    onOpenBilling: (String) -> Unit = {},
    onOpenSelfService: (String) -> Unit = {},
    onOpenActivity: () -> Unit = {},
    onOpenNotifications: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    unreadNotifications: Int = 0,
) {
    val state by viewModel.uiState.collectAsState()
    LaunchedEffect(viewModel) {
        viewModel.openToolEvents.collect { toolId ->
            when (toolId) {
                "mark_attendance" -> onOpenAttendance()
                "overview" -> onOpenOverview()
                "attendance_report" -> onOpenAttendanceReport()
                "correct_day" -> onOpenCorrectDay(false)
                "correct_locked_day" -> onOpenCorrectDay(true)
                "find_person",
                "people_setup",
                "import_people",
                "add_person",
                "archive_user",
                -> onOpenSetup(toolId)
                "payroll_summary",
                "mark_salary_paid",
                "advances",
                "my_payslip",
                "my_advances",
                "give_advance",
                "settlement",
                "exit_person",
                "finalise_settlement",
                "pay_settlement",
                "lock_pay_run",
                "void_pay_run",
                "pay_line",
                "reverse_pay_line",
                "create_adjustment",
                "adjust_advance",
                -> onOpenPayroll(toolId)
                "invoices",
                "create_invoice",
                "record_payment",
                -> onOpenBilling(toolId)
                "apply_leave",
                "claim_expense",
                "pay_question",
                "ask_admin",
                "send_timesheet",
                "my_details",
                "my_attendance",
                "approve_requests",
                -> onOpenSelfService(toolId)
                "settings" -> onOpenSettings()
            }
        }
    }
    ChatShell(
        state = state,
        user = user,
        onSignOut = onSignOut,
        onToggleAmounts = viewModel::toggleAmounts,
        onOpenActivity = onOpenActivity,
        onOpenNotifications = onOpenNotifications,
        onOpenSettings = onOpenSettings,
        unreadNotifications = unreadNotifications,
        onRetryLoad = viewModel::loadCapabilities,
        onDismissDenied = viewModel::dismissDenied,
        onInputChange = viewModel::updateInput,
        onSend = viewModel::sendInput,
        onToolSheetOpen = { viewModel.setToolSheetOpen(true) },
        onToolSheetClose = { viewModel.setToolSheetOpen(false) },
        onToolSelected = viewModel::selectTool,
        onConfirm = { executor?.let { viewModel.confirmPending(it) } },
        onRetry = { executor?.let { viewModel.retryPending(it) } },
        onCancel = viewModel::cancelPending,
        onVerify = viewModel::beginStepUp,
        onPinChange = viewModel::updatePin,
        onSubmitPin = viewModel::submitPin,
        onCancelStepUp = viewModel::cancelStepUp,
        onBiometric = viewModel::submitBiometric,
    )
}

@Composable
fun ChatShell(
    state: ChatUiState,
    user: Me,
    onSignOut: () -> Unit,
    onToggleAmounts: () -> Unit = {},
    onOpenActivity: () -> Unit = {},
    onOpenNotifications: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    unreadNotifications: Int = 0,
    onRetryLoad: () -> Unit,
    onDismissDenied: () -> Unit,
    onInputChange: (String) -> Unit,
    onSend: () -> Unit,
    onToolSheetOpen: () -> Unit,
    onToolSheetClose: () -> Unit,
    onToolSelected: (ToolDefinition) -> Unit,
    onConfirm: () -> Unit,
    onRetry: () -> Unit,
    onCancel: () -> Unit,
    onVerify: () -> Unit,
    onPinChange: (String) -> Unit,
    onSubmitPin: () -> Unit,
    onCancelStepUp: () -> Unit,
    onBiometric: () -> Unit = {},
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Column(modifier = Modifier.fillMaxSize()) {
                ChatHeader(user = user)
                when {
                    state.loading && state.manifest == null -> LoadingState()
                    state.errorMessage != null && state.manifest == null -> ErrorState(
                        message = state.errorMessage,
                        requestId = state.requestId,
                        onRetry = onRetryLoad,
                    )
                    else -> ChatContent(
                        state = state,
                        onDismissDenied = onDismissDenied,
                        onInputChange = onInputChange,
                        onSend = onSend,
                        onToolSheetOpen = onToolSheetOpen,
                        onToolSelected = onToolSelected,
                        onConfirm = onConfirm,
                        onRetry = onRetry,
                        onCancel = onCancel,
                        onVerify = onVerify,
                        onToggleAmounts = onToggleAmounts,
                    )
                }
            }
            if (state.toolSheetOpen) {
                ToolSheet(
                    groups = state.toolGroups,
                    onToolSelected = onToolSelected,
                    onClose = onToolSheetClose,
                )
            }
            if (state.stepUp.visible) {
                StepUpSheet(
                    state = state.stepUp,
                    onPinChange = onPinChange,
                    onSubmit = onSubmitPin,
                    onCancel = onCancelStepUp,
                    onBiometric = onBiometric,
                )
            }
        }
    }
}

@Composable
private fun ChatHeader(user: Me) {
    val strings = LocalPayrollStrings.current
    PayrollTopBar(
        title = strings.payrollChat,
        subtitle = "${user.fullName} · ${payrollRoleLabel(user.role)}",
    )
}

@Composable
private fun LoadingState() {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CircularProgressIndicator(modifier = Modifier.size(40.dp))
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = strings.loadingTools,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.payrollTalkBack(strings.loadingTools, liveStatus = true),
        )
    }
}

@Composable
private fun ErrorState(
    message: String,
    requestId: String?,
    onRetry: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.couldNotLoadTools,
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.payrollTalkBack(strings.couldNotLoadTools, heading = true),
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.payrollTalkBack(message, liveStatus = true),
        )
        if (!requestId.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "${strings.requestId}: $requestId",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(modifier = Modifier.height(20.dp))
        Button(
            onClick = onRetry,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(strings.tryAgain, role = Role.Button),
        ) {
            Text(strings.tryAgain)
        }
    }
}

@Composable
private fun ChatContent(
    state: ChatUiState,
    onDismissDenied: () -> Unit,
    onInputChange: (String) -> Unit,
    onSend: () -> Unit,
    onToolSheetOpen: () -> Unit,
    onToolSelected: (ToolDefinition) -> Unit,
    onConfirm: () -> Unit,
    onRetry: () -> Unit,
    onCancel: () -> Unit,
    onVerify: () -> Unit,
    onToggleAmounts: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PayrollPalette.ChatBackground),
    ) {
        if (state.deniedMessage != null) {
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                contentColor = MaterialTheme.colorScheme.onErrorContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        state.deniedMessage,
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    TextButton(
                        onClick = onDismissDenied,
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.dismiss, role = Role.Button),
                    ) {
                        Text(strings.dismiss)
                    }
                }
            }
        }
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom),
            contentPadding = PaddingValues(vertical = 12.dp),
        ) {
            items(state.messages, key = { it.id }) { message ->
                ChatBubble(
                    message = message,
                    amountsVisible = state.amountsVisible,
                    onToggleAmounts = onToggleAmounts,
                )
            }
            state.pending?.let { pending ->
                item(key = "pending-${pending.idempotencyKey}") {
                    ReviewCard(
                        pending = pending,
                        onConfirm = onConfirm,
                        onRetry = onRetry,
                        onCancel = onCancel,
                        onVerify = onVerify,
                    )
                }
            }
            item { Spacer(modifier = Modifier.height(4.dp)) }
        }
        if (state.chips.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PayrollPalette.ChatBackground)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.chips.forEach { tool ->
                    OutlinedButton(
                        onClick = { onToolSelected(tool) },
                        shape = RoundedCornerShape(22.dp),
                        border = BorderStroke(1.dp, PayrollPalette.Primary),
                        modifier = Modifier
                            .heightIn(min = 44.dp)
                            .payrollButtonTarget()
                            .payrollTalkBack(tool.title, role = Role.Button),
                    ) {
                        Text(tool.title, color = PayrollPalette.Primary.harmonize())
                    }
                }
            }
        }
        Surface(
            color = PayrollPalette.Surface,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(1.dp)
                        .background(PayrollPalette.Divider),
                )
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .background(PayrollPalette.PrimaryPale, RoundedCornerShape(22.dp))
                            .clickable(onClick = onToolSheetOpen)
                            .payrollTouchTarget()
                            .payrollTalkBack(strings.tools, role = Role.Button),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "+",
                            color = PayrollPalette.PrimaryDark,
                            style = MaterialTheme.typography.titleLarge,
                        )
                    }
                    OutlinedTextField(
                        value = state.input,
                        onValueChange = onInputChange,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp),
                        singleLine = true,
                        placeholder = { Text(strings.typeTask) },
                        shape = RoundedCornerShape(22.dp),
                    )
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .background(PayrollPalette.Primary, RoundedCornerShape(22.dp))
                            .clickable(enabled = state.input.isNotBlank(), onClick = onSend)
                            .payrollTouchTarget()
                            .payrollTalkBack(strings.send, role = Role.Button),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "➤",
                            color = PayrollPalette.OnPrimary,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                }
            }
        }
    }
}

private fun Color.harmonize(): Color = this

@Composable
private fun ChatBubble(
    message: ChatMessage,
    amountsVisible: Boolean = false,
    onToggleAmounts: () -> Unit = {},
) {
    val strings = LocalPayrollStrings.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (message.fromUser) Arrangement.End else Arrangement.Start,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(0.92f),
            horizontalAlignment = if (message.fromUser) Alignment.End else Alignment.Start,
        ) {
            if (message.text.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = if (message.fromUser) PayrollPalette.UserBubble else PayrollPalette.Surface,
                    border = if (message.fromUser) null else BorderStroke(1.dp, PayrollPalette.Divider),
                    modifier = Modifier.widthIn(max = 320.dp),
                ) {
                    Text(
                        message.text,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        style = MaterialTheme.typography.bodyLarge,
                        color = PayrollPalette.TextPrimary,
                    )
                }
            }
            message.file?.let { file ->
                Spacer(modifier = Modifier.height(6.dp))
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = PayrollPalette.Surface,
                    border = BorderStroke(1.dp, PayrollPalette.Divider),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = PayrollPalette.PrimaryPale,
                            contentColor = PayrollPalette.PrimaryDark,
                        ) {
                            Text(
                                text = "PDF",
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(file.name, fontWeight = FontWeight.SemiBold, color = PayrollPalette.TextPrimary)
                            Text(file.meta, style = MaterialTheme.typography.bodySmall, color = PayrollPalette.TextMuted)
                        }
                    }
                }
            }
            message.card?.let { card ->
                Spacer(modifier = Modifier.height(6.dp))
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = PayrollPalette.Surface,
                    border = BorderStroke(1.dp, PayrollPalette.Divider),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            card.title,
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.titleSmall,
                            color = PayrollPalette.TextPrimary,
                        )
                        card.rows.forEach { row ->
                            val value = if (row.masked && !amountsVisible) "••••••" else row.value
                            PayrollRow(label = row.label, value = value)
                        }
                        card.note?.let { note ->
                            Text(note, style = MaterialTheme.typography.bodySmall, color = PayrollPalette.TextMuted)
                        }
                        if (card.rows.any { it.masked }) {
                            PayrollPillButton(
                                label = if (amountsVisible) strings.hideAmounts else strings.showAmounts,
                                onClick = onToggleAmounts,
                                outlined = true,
                            )
                        }
                    }
                }
            }
            message.actionLabel?.let { label ->
                Spacer(modifier = Modifier.height(6.dp))
                OutlinedButton(
                    onClick = {},
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, PayrollPalette.Primary),
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(label, role = Role.Button),
                ) {
                    Text(label, color = PayrollPalette.Primary)
                }
            }
            message.statusNote?.let { note ->
                Spacer(modifier = Modifier.height(4.dp))
                Text(note, style = MaterialTheme.typography.bodySmall, color = PayrollPalette.TextMuted)
            }
            message.result?.let { result ->
                Spacer(modifier = Modifier.height(6.dp))
                ServerResultCard(result)
            }
        }
    }
}

@Composable
fun ReviewCard(
    pending: PendingAction,
    onConfirm: () -> Unit,
    onRetry: () -> Unit,
    onCancel: () -> Unit,
    onVerify: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(2.dp, MaterialTheme.colorScheme.primary),
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                pending.reviewTitle.ifBlank { pending.action },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.payrollTalkBack(pending.reviewTitle.ifBlank { pending.action }, heading = true),
            )
            pending.reviewRows.forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        row.key,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        if (row.masked) "•••• ${row.value.takeLast(4)}" else row.value,
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            pending.reviewWarning?.let { warning ->
                Surface(
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        warning,
                        modifier = Modifier.padding(8.dp),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            when (pending.status) {
                PendingStatus.SENDING -> {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(strings.sending, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                PendingStatus.AWAITING_STEP_UP -> {
                    Text(
                        pending.errorMessage ?: strings.confirmIdentityToContinue,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    if (pending.grant == null) {
                        Button(
                            onClick = onVerify,
                            modifier = Modifier
                                .fillMaxWidth()
                                .payrollButtonTarget()
                                .payrollTalkBack(strings.verifyIdentity, role = Role.Button),
                        ) {
                            Text(strings.verifyIdentity)
                        }
                    } else {
                        Button(
                            onClick = onConfirm,
                            modifier = Modifier
                                .fillMaxWidth()
                                .payrollButtonTarget()
                                .payrollTalkBack(strings.confirm, role = Role.Button),
                        ) {
                            Text(strings.confirm)
                        }
                    }
                }
                PendingStatus.RETRY -> {
                    Text(
                        pending.errorMessage ?: strings.resultUnknownChecking,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                PendingStatus.REJECTED,
                PendingStatus.PARTIAL,
                -> {
                    Text(
                        pending.errorMessage ?: strings.serverRejected,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                PendingStatus.DRAFT,
                PendingStatus.SAVED,
                -> Unit
            }
            pending.requestId?.let { requestId ->
                Text(
                    "${strings.requestId}: $requestId",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            when (pending.status) {
                PendingStatus.DRAFT -> {
                    Button(
                        onClick = onConfirm,
                        modifier = Modifier
                            .fillMaxWidth()
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.confirm, role = Role.Button),
                    ) {
                        Text(strings.confirm)
                    }
                }
                PendingStatus.RETRY,
                PendingStatus.PARTIAL,
                PendingStatus.REJECTED,
                -> {
                    Button(
                        onClick = onRetry,
                        modifier = Modifier
                            .fillMaxWidth()
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.retry, role = Role.Button),
                    ) {
                        Text(strings.retry)
                    }
                }
                else -> Unit
            }
            if (pending.status != PendingStatus.SENDING && pending.status != PendingStatus.SAVED) {
                TextButton(
                    onClick = onCancel,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.cancel, role = Role.Button),
                ) {
                    Text(strings.cancel)
                }
            }
        }
    }
}

@Composable
fun ServerResultCard(result: PendingAction) {
    val strings = LocalPayrollStrings.current
    val label = when (result.status) {
        PendingStatus.SAVED -> strings.savedLabel
        PendingStatus.PARTIAL -> strings.partialLabel
        PendingStatus.REJECTED -> strings.rejectedLabel
        PendingStatus.RETRY -> strings.resultUnknownChecking
        PendingStatus.SENDING -> strings.sending
        PendingStatus.AWAITING_STEP_UP -> strings.waitingIdentity
        PendingStatus.DRAFT -> strings.draftLabel
    }
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, fontWeight = FontWeight.Bold)
            result.resultMessage?.let { message ->
                Text(message, style = MaterialTheme.typography.bodyMedium)
            }
            result.requestId?.let { requestId ->
                Text(
                    "${strings.requestId}: $requestId",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun ToolSheet(
    groups: List<ToolGroup>,
    onToolSelected: (ToolDefinition) -> Unit,
    onClose: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ScrimColor),
    ) {
        Surface(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .fillMaxHeight(0.85f),
            shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 18.dp, end = 8.dp, top = 12.dp, bottom = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = strings.tools,
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier
                            .weight(1f)
                            .payrollTalkBack(strings.tools, heading = true),
                    )
                    TextButton(
                        onClick = onClose,
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.close, role = Role.Button),
                    ) {
                        Text(strings.close)
                    }
                }
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(groups, key = { it.name }) { group ->
                        Text(
                            group.name,
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                        group.tools.forEach { tool ->
                            OutlinedButton(
                                onClick = { onToolSelected(tool) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .payrollButtonTarget()
                                    .payrollTalkBack(
                                        if (tool.requiresStepUp) {
                                            "${tool.title}, ${strings.needsIdentity}"
                                        } else {
                                            tool.title
                                        },
                                        role = Role.Button,
                                    ),
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalAlignment = Alignment.Start,
                                ) {
                                    Text(tool.title, fontWeight = FontWeight.SemiBold)
                                    if (tool.requiresStepUp) {
                                        Text(
                                            text = strings.needsIdentity,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    item { Spacer(modifier = Modifier.height(16.dp)) }
                }
            }
        }
    }
}

@Composable
fun StepUpSheet(
    state: StepUpUiState,
    onPinChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onCancel: () -> Unit,
    onBiometric: (() -> Unit)? = null,
) {
    val strings = LocalPayrollStrings.current
    val sharedDevice = state.sharedDevice
    val canOfferBiometric = state.biometricAvailable && !sharedDevice && onBiometric != null
    var pinEntry by rememberSaveable(state.visible, state.action, sharedDevice) {
        mutableStateOf(!canOfferBiometric)
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ScrimColor),
    ) {
        Surface(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth(),
            shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = strings.identityConfirm,
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier
                            .weight(1f)
                            .payrollTalkBack(strings.identityConfirm, heading = true),
                    )
                    TextButton(
                        onClick = onCancel,
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.close, role = Role.Button),
                    ) {
                        Text(strings.close)
                    }
                }
                state.action?.let { action ->
                    Text(
                        text = String.format(strings.stepUpRequiredFor, action),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                if (sharedDevice) {
                    Text(
                        text = strings.sharedDeviceBiometricOff,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.payrollTalkBack(strings.sharedDeviceBiometricOff),
                    )
                } else if (!state.biometricAvailable) {
                    Text(
                        text = strings.biometricUnavailable,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (!pinEntry && canOfferBiometric) {
                    Button(
                        onClick = { onBiometric?.invoke() },
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.useBiometric, role = Role.Button),
                    ) {
                        Text(strings.useBiometric)
                    }
                    TextButton(
                        onClick = { pinEntry = true },
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.usePinInstead, role = Role.Button),
                    ) {
                        Text(strings.usePinInstead)
                    }
                } else {
                    Text(
                        text = strings.pinHelp,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = state.pin,
                        onValueChange = onPinChange,
                        label = { Text(strings.pinLabelChat) },
                        singleLine = true,
                        enabled = !state.submitting,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        isError = state.errorMessage != null,
                        supportingText = state.errorMessage?.let { message -> { Text(message) } },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    state.requestId?.let { requestId ->
                        Text(
                            "${strings.requestId}: $requestId",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (state.locked) {
                        Text(
                            text = strings.pinLocked,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                    Button(
                        onClick = onSubmit,
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.verifyIdentity, role = Role.Button),
                    ) {
                        if (state.submitting) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text(strings.verifyIdentity)
                        }
                    }
                    if (canOfferBiometric) {
                        TextButton(
                            onClick = { pinEntry = false },
                            enabled = !state.submitting,
                            modifier = Modifier
                                .fillMaxWidth()
                                .payrollButtonTarget()
                                .payrollTalkBack(strings.useBiometric, role = Role.Button),
                        ) {
                            Text(strings.useBiometric)
                        }
                    }
                }
                if (state.errorMessage != null && (!pinEntry || !canOfferBiometric)) {
                    Text(
                        text = state.errorMessage,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.payrollTalkBack(state.errorMessage, liveStatus = true),
                    )
                }
            }
        }
    }
}
