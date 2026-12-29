package com.payroll.mobile.feature.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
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
                "find_person",
                "people_setup",
                "import_people",
                "add_person",
                "archive_user",
                -> onOpenSetup(toolId)
                "payroll_summary",
                "mark_salary_paid",
                "advances",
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
    )
}

@Composable
fun ChatShell(
    state: ChatUiState,
    user: Me,
    onSignOut: () -> Unit,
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
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Column(modifier = Modifier.fillMaxSize()) {
                ChatHeader(
                    user = user,
                    onSignOut = onSignOut,
                    onOpenActivity = onOpenActivity,
                    onOpenNotifications = onOpenNotifications,
                    onOpenSettings = onOpenSettings,
                    unreadNotifications = unreadNotifications,
                )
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
                )
            }
        }
    }
}

@Composable
private fun ChatHeader(
    user: Me,
    onSignOut: () -> Unit,
    onOpenActivity: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenSettings: () -> Unit,
    unreadNotifications: Int,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        color = MaterialTheme.colorScheme.primary,
        contentColor = MaterialTheme.colorScheme.onPrimary,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = strings.payrollChat,
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.payrollTalkBack(strings.payrollChat, heading = true),
                    )
                    Text(
                        text = "${user.fullName} · ${user.role} · ${user.orgName}",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.payrollTalkBack(
                            "${user.fullName}, ${user.role}, ${user.orgName}",
                        ),
                    )
                }
                TextButton(
                    onClick = onSignOut,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.signOut, role = Role.Button),
                ) {
                    Text(
                        text = strings.signOut,
                        color = MaterialTheme.colorScheme.onPrimary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HeaderAction(
                    label = strings.activity,
                    onClick = onOpenActivity,
                )
                HeaderAction(
                    label = if (unreadNotifications > 0) {
                        "${strings.notifications} ($unreadNotifications)"
                    } else {
                        strings.notifications
                    },
                    onClick = onOpenNotifications,
                )
                HeaderAction(
                    label = strings.settings,
                    onClick = onOpenSettings,
                )
            }
        }
    }
}

@Composable
private fun HeaderAction(
    label: String,
    onClick: () -> Unit,
) {
    TextButton(
        onClick = onClick,
        modifier = Modifier
            .payrollButtonTarget()
            .payrollTalkBack(label, role = Role.Button),
    ) {
        Text(
            text = label,
            color = MaterialTheme.colorScheme.onPrimary,
            fontWeight = FontWeight.SemiBold,
        )
    }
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
) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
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
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item { Spacer(modifier = Modifier.height(4.dp)) }
            items(state.messages, key = { it.id }) { message ->
                ChatBubble(message = message)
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
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.chips.forEach { tool ->
                    OutlinedButton(
                        onClick = { onToolSelected(tool) },
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(tool.title, role = Role.Button),
                    ) {
                        Text(tool.title)
                    }
                }
            }
        }
        Surface(
            tonalElevation = 2.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = onToolSheetOpen,
                    modifier = Modifier
                        .payrollTouchTarget()
                        .payrollTalkBack(strings.tools, role = Role.Button),
                ) {
                    Text("+", style = MaterialTheme.typography.titleLarge)
                }
                Spacer(modifier = Modifier.width(8.dp))
                OutlinedTextField(
                    value = state.input,
                    onValueChange = onInputChange,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp),
                    singleLine = true,
                    placeholder = { Text(strings.typeTask) },
                )
                Spacer(modifier = Modifier.width(8.dp))
                Button(
                    onClick = onSend,
                    enabled = state.input.isNotBlank(),
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.send, role = Role.Button),
                ) {
                    Text(strings.send)
                }
            }
        }
    }
}

@Composable
private fun ChatBubble(message: ChatMessage) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (message.fromUser) Arrangement.End else Arrangement.Start,
    ) {
        Column(modifier = Modifier.fillMaxWidth(0.92f)) {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = if (message.fromUser) {
                    MaterialTheme.colorScheme.primaryContainer
                } else {
                    MaterialTheme.colorScheme.surfaceVariant
                },
                modifier = Modifier.align(
                    if (message.fromUser) Alignment.End else Alignment.Start,
                ),
            ) {
                Text(
                    message.text,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    style = MaterialTheme.typography.bodyMedium,
                )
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
                state.sharedDeviceNotice?.let { notice ->
                    Text(
                        notice,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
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
            }
        }
    }
}
