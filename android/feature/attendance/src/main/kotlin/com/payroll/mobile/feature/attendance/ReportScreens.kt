package com.payroll.mobile.feature.attendance

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.*
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollDates
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack

@Composable
private fun ReportHeader(
    title: String,
    backLabel: String,
    onBack: () -> Unit,
) {
    PayrollTopBar(
        title = title,
        onBack = onBack,
        backLabel = backLabel,
    )
}

@Composable
private fun LoadState() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator(modifier = Modifier.size(40.dp))
    }
}

@Composable
private fun ErrorBanner(
    message: String?,
    requestId: String?,
    strings: PayrollStrings,
    onRetry: (() -> Unit)? = null,
) {
    if (message == null) return
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .testTag("error-banner"),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = message,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(message, liveStatus = true),
            )
            requestId?.let { id ->
                Text(
                    text = "${strings.requestId}: $id",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (onRetry != null) {
                TextButton(
                    onClick = onRetry,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.retry, role = Role.Button),
                ) {
                    Text(strings.retry)
                }
            }
        }
    }
}

@Composable
fun OverviewRoute(
    viewModel: OverviewViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    LaunchedEffect(viewModel) { viewModel.load() }
    OverviewScreen(
        state = state,
        onBack = onBack,
        onRetry = viewModel::load,
        onToggleAmounts = viewModel::toggleAmounts,
    )
}

@Composable
fun OverviewScreen(
    state: OverviewUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onToggleAmounts: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = PayrollPalette.ChatBackground,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            PayrollTopBar(
                title = strings.overviewTitle,
                onBack = onBack,
                backLabel = strings.back,
            )
            if (state.loading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(40.dp))
                }
                return@Column
            }
            if (state.denied) {
                Text(
                    text = strings.noPermission,
                    modifier = Modifier
                        .padding(16.dp)
                        .payrollTalkBack(strings.noPermission, liveStatus = true),
                    style = MaterialTheme.typography.bodyLarge,
                )
                return@Column
            }
            ErrorBanner(
                message = state.errorMessage,
                requestId = state.requestId,
                strings = strings,
                onRetry = onRetry,
            )
            val data = state.data
            if (data == null) {
                if (state.errorMessage == null) {
                    Text(
                        text = strings.overviewEmpty,
                        modifier = Modifier.padding(16.dp),
                    )
                }
                return@Column
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = PayrollPalette.Surface,
                    border = BorderStroke(1.dp, PayrollPalette.Divider),
                    modifier = Modifier.widthIn(max = 330.dp),
                ) {
                    Text(
                        text = strings.chooseTask,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        style = MaterialTheme.typography.bodyLarge,
                        color = PayrollPalette.TextPrimary,
                    )
                }
                com.payroll.mobile.designsystem.PayrollCard {
                    Text(
                        text = "${strings.overviewTitle} · ${PayrollDates.format(data.date)}",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = PayrollPalette.TextPrimary,
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.headcountLabel,
                        value = data.headcount.toString(),
                        modifier = Modifier.testTag("overview-headcount"),
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.presentTodayLabel,
                        value = data.presentToday.toString(),
                        modifier = Modifier.testTag("overview-present"),
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.unmarkedTodayLabel,
                        value = data.unmarkedToday.toString(),
                        modifier = Modifier.testTag("overview-unmarked"),
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.activeProjectsLabel,
                        value = data.activeProjects.toString(),
                        modifier = Modifier.testTag("overview-projects"),
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.invoicedThisMonthLabel,
                        value = state.amountText(),
                        modifier = Modifier.testTag("overview-invoiced"),
                    )
                    com.payroll.mobile.designsystem.PayrollRow(
                        label = strings.waitingRequestsLabel,
                        value = data.waitingRequests.toString(),
                        modifier = Modifier.testTag("overview-requests"),
                    )
                    if (!state.amountsVisible) {
                        Text(
                            text = strings.amountHidden,
                            style = MaterialTheme.typography.bodySmall,
                            color = PayrollPalette.TextMuted,
                        )
                    }
                    com.payroll.mobile.designsystem.PayrollPillButton(
                        label = if (state.amountsVisible) strings.hideAmounts else strings.showAmounts,
                        onClick = onToggleAmounts,
                        outlined = true,
                    )
                }
            }
        }
    }
}

@Composable
fun AttendanceReportRoute(
    viewModel: AttendanceReportViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    AttendanceReportScreen(
        state = state,
        onBack = onBack,
        onMonthChange = viewModel::updateMonth,
        onProjectChange = viewModel::updateProjectId,
        onLoad = viewModel::load,
        onExport = viewModel::export,
    )
}

@Composable
fun AttendanceReportScreen(
    state: AttendanceReportUiState,
    onBack: () -> Unit,
    onMonthChange: (String) -> Unit,
    onProjectChange: (String) -> Unit,
    onLoad: () -> Unit,
    onExport: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            ReportHeader(
                title = strings.attendanceReportTitle,
                backLabel = strings.back,
                onBack = onBack,
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = state.month,
                    onValueChange = onMonthChange,
                    label = { Text(strings.monthLabelText) },
                    placeholder = { Text(strings.monthExample) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("report-month")
                        .payrollTalkBack(strings.monthLabelText),
                )
                OutlinedTextField(
                    value = state.projectId,
                    onValueChange = onProjectChange,
                    label = { Text(strings.projectOptional) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(strings.projectOptional),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onLoad,
                        enabled = !state.loading,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .payrollButtonTarget()
                            .testTag("report-load")
                            .payrollTalkBack(strings.loadReport, role = Role.Button),
                    ) {
                        Text(strings.loadReport)
                    }
                    OutlinedButton(
                        onClick = onExport,
                        enabled = !state.exporting,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .payrollButtonTarget()
                            .testTag("report-export")
                            .payrollTalkBack(strings.exportReport, role = Role.Button),
                    ) {
                        Text(strings.exportReport)
                    }
                }
            }
            if (state.loading) {
                LoadState()
            } else if (state.denied) {
                Text(
                    text = strings.noPermission,
                    modifier = Modifier
                        .padding(16.dp)
                        .payrollTalkBack(strings.noPermission, liveStatus = true),
                )
            } else {
                ErrorBanner(
                    message = state.errorMessage,
                    requestId = state.requestId,
                    strings = strings,
                )
                state.savedMessage?.let { message ->
                    Text(
                        text = message + (state.exportedFileId?.let { " ($it)" } ?: ""),
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier
                            .padding(horizontal = 16.dp, vertical = 4.dp)
                            .payrollTalkBack(message, liveStatus = true),
                    )
                }
                if (state.rows.isEmpty()) {
                    Text(
                        text = strings.reportEmpty,
                        modifier = Modifier
                            .padding(16.dp)
                            .payrollTalkBack(strings.reportEmpty),
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(state.rows, key = { it.employeeId }) { row ->
                            ReportRowCard(row)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportRowCard(row: AttendanceReportRowView) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("report-row-${row.employeeId}"),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(row.name, fontWeight = FontWeight.SemiBold)
            Text(
                text = "Present ${row.present} · Half day ${row.halfDay} · WFH ${row.wfh} · " +
                    "Leave ${row.leave} · Absent ${row.absent}",
                style = MaterialTheme.typography.bodySmall,
            )
            Text(
                text = "Holiday ${row.holiday} · Weekly off ${row.weeklyOff} · " +
                    "Unmarked ${row.unmarked}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

@Composable
fun CorrectDayRoute(
    viewModel: CorrectDayViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    CorrectDayScreen(
        state = state,
        onBack = onBack,
        onDayIdChange = viewModel::updateDayId,
        onLoadHistory = viewModel::loadHistory,
        onStatusChange = viewModel::updateStatus,
        onToggleNightShift = viewModel::toggleNightShift,
        onReasonChange = viewModel::updateReason,
        onVersionChange = viewModel::updateVersion,
        onSubmit = viewModel::submit,
        onPinChange = viewModel::updatePin,
        onSubmitStepUp = viewModel::submitStepUp,
        onCancelStepUp = viewModel::cancelStepUp,
    )
}

@Composable
fun CorrectDayScreen(
    state: CorrectDayUiState,
    onBack: () -> Unit,
    onDayIdChange: (String) -> Unit,
    onLoadHistory: () -> Unit,
    onStatusChange: (String) -> Unit,
    onToggleNightShift: () -> Unit,
    onReasonChange: (String) -> Unit,
    onVersionChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onPinChange: (String) -> Unit,
    onSubmitStepUp: () -> Unit,
    onCancelStepUp: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            ReportHeader(
                title = strings.correctDayTitle,
                backLabel = strings.back,
                onBack = onBack,
            )
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = state.dayId,
                        onValueChange = onDayIdChange,
                        label = { Text(strings.dayIdLabel) },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("correct-day-id")
                            .payrollTalkBack(strings.dayIdLabel),
                    )
                    OutlinedButton(
                        onClick = onLoadHistory,
                        enabled = !state.loading,
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .payrollButtonTarget()
                            .testTag("correct-load-history")
                            .payrollTalkBack(strings.loadHistory, role = Role.Button),
                    ) {
                        Text(strings.loadHistory)
                    }
                }
                if (state.locked) {
                    Text(
                        text = strings.lockedDayNotice,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier
                            .testTag("correct-locked-notice")
                            .payrollTalkBack(strings.lockedDayNotice),
                    )
                }
                if (state.loading) {
                    CircularProgressIndicator(modifier = Modifier.size(28.dp))
                }
                Text(
                    text = strings.dayHistoryTitle,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                if (state.history.isEmpty()) {
                    Text(
                        text = strings.historyEmpty,
                        style = MaterialTheme.typography.bodySmall,
                    )
                } else {
                    state.history.forEach { change ->
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Text(
                                    text = "${strings.historyActorLabel} ${change.actorName} · " +
                                        PayrollDates.format(change.createdAt.take(10)),
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                Text(
                                    text = "${change.oldSummary} → ${change.newSummary}",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                Text(
                                    text = change.reason,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                    }
                }
                Text(
                    text = strings.statusLabel,
                    style = MaterialTheme.typography.labelLarge,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    STATUS_CHOICES.forEach { status ->
                        if (status == state.status) {
                            Button(
                                onClick = { onStatusChange(status) },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .payrollButtonTarget(),
                            ) { Text(status) }
                        } else {
                            OutlinedButton(
                                onClick = { onStatusChange(status) },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .payrollButtonTarget(),
                            ) { Text(status) }
                        }
                    }
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedButton(
                        onClick = onToggleNightShift,
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .payrollButtonTarget(),
                    ) {
                        Text(
                            "${strings.nightShiftLabel}: " +
                                if (state.isNightShift) "ON" else "OFF",
                        )
                    }
                }
                OutlinedTextField(
                    value = state.reason,
                    onValueChange = onReasonChange,
                    label = { Text(strings.reasonLabel) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("correct-reason")
                        .payrollTalkBack(strings.reasonLabel),
                )
                OutlinedTextField(
                    value = state.version,
                    onValueChange = onVersionChange,
                    label = { Text(strings.versionLabelText) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("correct-version")
                        .payrollTalkBack(strings.versionLabelText),
                )
                Button(
                    onClick = onSubmit,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollButtonTarget()
                        .testTag("correct-submit")
                        .payrollTalkBack(strings.saveCorrection, role = Role.Button),
                ) {
                    Text(strings.saveCorrection)
                }
                if (state.denied) {
                    Text(
                        text = strings.noPermission,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                ErrorBanner(
                    message = if (state.stepUpVisible) null else state.errorMessage,
                    requestId = if (state.stepUpVisible) null else state.requestId,
                    strings = strings,
                )
                state.savedMessage?.let { message ->
                    Text(
                        text = message,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.payrollTalkBack(message, liveStatus = true),
                    )
                    state.payEffect?.let { effect ->
                        Text("${strings.payEffectLabel}: $effect")
                    }
                    state.billEffect?.let { effect ->
                        Text("${strings.billEffectLabel}: $effect")
                    }
                }
            }
        }
    }
    if (state.stepUpVisible) {
        AlertDialog(
            onDismissRequest = onCancelStepUp,
            title = { Text(strings.identityConfirm) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(strings.lockedDayNotice)
                    OutlinedTextField(
                        value = state.pin,
                        onValueChange = onPinChange,
                        label = { Text(strings.pinLabelChat) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("correct-stepup-pin")
                            .payrollTalkBack(strings.pinLabelChat),
                    )
                    state.stepUpError?.let { error ->
                        Text(error, color = MaterialTheme.colorScheme.error)
                    }
                    state.stepUpRequestId?.let { id ->
                        Text(
                            "${strings.requestId}: $id",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = onSubmitStepUp,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.verifyIdentity, role = Role.Button),
                ) {
                    Text(strings.verifyIdentity)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = onCancelStepUp,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.cancel, role = Role.Button),
                ) {
                    Text(strings.cancel)
                }
            },
        )
    }
}

private val STATUS_CHOICES = listOf(
    "PRESENT",
    "ABSENT",
    "HALF_DAY",
    "WFH",
    "LEAVE",
    "HOLIDAY",
    "WEEKLY_OFF",
)
