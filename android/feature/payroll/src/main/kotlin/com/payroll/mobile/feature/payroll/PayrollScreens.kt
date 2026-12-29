package com.payroll.mobile.feature.payroll

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack

@Composable
fun PayrollRoute(
    viewModel: PayrollViewModel,
    toolId: String? = null,
    initialSection: PayrollSection? = null,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    LaunchedEffect(toolId, initialSection, viewModel) {
        val section = initialSection ?: when (toolId) {
            "payroll_summary" -> PayrollSection.PAYROLL_SUMMARY
            "mark_salary_paid" -> PayrollSection.PAY_RUN
            "give_advance" -> PayrollSection.GIVE_ADVANCE
            "advances" -> if (viewModel.access.canManageAdvances) {
                PayrollSection.GIVE_ADVANCE
            } else {
                PayrollSection.MY_ADVANCES
            }
            "settlement",
            "exit_person",
            "finalise_settlement",
            "pay_settlement",
            -> PayrollSection.EXIT_SETTLEMENT
            else -> PayrollSection.PAYROLL_SUMMARY
        }
        viewModel.openSection(section)
    }
    PayrollShell(state = state, viewModel = viewModel, onBack = onBack)
}

@Composable
private fun PayrollShell(
    state: PayrollUiState,
    viewModel: PayrollViewModel,
    onBack: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TextButton(
                    onClick = onBack,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.back, role = Role.Button),
                ) {
                    Text(strings.back)
                }
                Text(
                    text = titleFor(state, strings),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .weight(1f)
                        .payrollTalkBack(titleFor(state, strings), heading = true),
                )
                OutlinedButton(
                    onClick = viewModel::toggleAmounts,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(
                            if (state.amountsVisible) strings.hideAmounts else strings.showAmounts,
                            role = Role.Button,
                        ),
                ) {
                    Text(if (state.amountsVisible) strings.hideAmounts else strings.showAmounts)
                }
            }
            PayrollSectionTabs(state = state, onOpenSection = viewModel::openSection)
            PayrollStatusBanner(state = state)
            if (state.loading) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    CircularProgressIndicator()
                }
            } else if (state.denied && state.section == PayrollSection.PAYROLL_SUMMARY && state.summary.isEmpty()) {
                DeniedState()
            } else if (state.reviewLine != null) {
                MarkPaidReviewScreen(
                    state = state,
                    onPayFieldChange = viewModel::updatePayField,
                    onConfirm = viewModel::confirmPayLine,
                    onCancel = viewModel::cancelPayReview,
                )
            } else {
                when (state.section) {
                    PayrollSection.PAYROLL_SUMMARY -> PayrollSummaryScreen(
                        state = state,
                        onMonthChange = viewModel::updateMonth,
                        onLoad = viewModel::loadSummary,
                        onMarkPaid = viewModel::reviewPayLine,
                    )
                    PayrollSection.PAY_RUN -> PayrollRunScreen(
                        state = state,
                        onSelectRun = viewModel::selectPayRun,
                        onDraftRun = viewModel::draftPayRun,
                        onLockRun = viewModel::lockPayRun,
                        onVoidRun = viewModel::voidPayRun,
                        onMarkPaid = viewModel::reviewPayLine,
                    )
                    PayrollSection.GIVE_ADVANCE -> GiveAdvanceSheet(
                        state = state,
                        onFieldChange = viewModel::updateAdvanceField,
                        onSubmit = viewModel::submitGiveAdvance,
                    )
                    PayrollSection.MY_ADVANCES -> MyAdvancesScreen(
                        state = state,
                        onAdjust = viewModel::adjustAdvance,
                    )
                    PayrollSection.MY_PAYSLIP -> MyPayslipScreen(
                        state = state,
                        onSelectPayslip = viewModel::openPayslip,
                    )
                    PayrollSection.EXIT_SETTLEMENT -> ExitFlow(
                        state = state,
                        onExitFieldChange = viewModel::updateExitField,
                        onSubmitExit = viewModel::submitExit,
                        onOpenSettlement = viewModel::openSettlement,
                        onFinalise = viewModel::finaliseSettlement,
                        onSettlementPayFieldChange = viewModel::updateSettlementPayField,
                        onPaySettlement = viewModel::confirmPaySettlement,
                    )
                }
            }
        }
    }
}

private fun titleFor(state: PayrollUiState, strings: PayrollStrings): String = when (state.section) {
    PayrollSection.PAYROLL_SUMMARY -> strings.payrollSummary
    PayrollSection.PAY_RUN -> strings.payRun
    PayrollSection.GIVE_ADVANCE -> strings.giveAdvance
    PayrollSection.MY_ADVANCES -> strings.myAdvances
    PayrollSection.MY_PAYSLIP -> strings.myPayslip
    PayrollSection.EXIT_SETTLEMENT -> strings.exitSettlement
}

@Composable
private fun PayrollSectionTabs(
    state: PayrollUiState,
    onOpenSection: (PayrollSection) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val sections = buildList {
        if (state.access.canViewPayroll) add(PayrollSection.PAYROLL_SUMMARY to strings.summary)
        if (state.access.canViewPayroll) add(PayrollSection.PAY_RUN to strings.payRun)
        if (state.access.canGiveAdvance) add(PayrollSection.GIVE_ADVANCE to strings.giveAdvance)
        if (state.access.canViewOwnAdvances) add(PayrollSection.MY_ADVANCES to strings.myAdvances)
        if (state.access.canViewOwnPayslips) add(PayrollSection.MY_PAYSLIP to strings.myPayslip)
        if (state.access.canManageSettlement) add(PayrollSection.EXIT_SETTLEMENT to strings.exitLabel)
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        sections.forEach { (section, label) ->
            if (section == state.section) {
                Button(
                    onClick = { onOpenSection(section) },
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(label, role = Role.Tab),
                ) {
                    Text(label)
                }
            } else {
                OutlinedButton(
                    onClick = { onOpenSection(section) },
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(label, role = Role.Tab),
                ) {
                    Text(label)
                }
            }
        }
    }
}

@Composable
private fun PayrollStatusBanner(state: PayrollUiState) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        if (state.access.readOnly) {
            Text(
                text = strings.readOnlyChanges,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.payrollTalkBack(strings.readOnlyChanges, liveStatus = true),
            )
        }
        if (state.denied) {
            Text(
                text = strings.accessDeniedAction,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(strings.accessDeniedAction, liveStatus = true),
            )
        }
        if (state.offline) {
            Text(
                text = strings.offlineShort,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(strings.offlineShort, liveStatus = true),
            )
        }
        val error = state.errorMessage
        if (error != null) {
            Text(
                text = error,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(error, liveStatus = true),
            )
            if (!state.requestId.isNullOrBlank()) {
                Text(
                    text = "${strings.requestId}: ${state.requestId}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        if (state.conflictCurrent != null) {
            Text(
                text = state.conflictCurrent,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(state.conflictCurrent, liveStatus = true),
            )
        }
        if (state.savedMessage != null) {
            Text(
                text = state.savedMessage,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.payrollTalkBack(state.savedMessage, liveStatus = true),
            )
        }
    }
}

@Composable
private fun DeniedState() {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = strings.permissionScreen,
            color = MaterialTheme.colorScheme.error,
            modifier = Modifier.payrollTalkBack(strings.permissionScreen, liveStatus = true),
        )
    }
}

@Composable
private fun EmptyState(message: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
    ) {
        Text(text = message, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun PayrollSummaryScreen(
    state: PayrollUiState,
    onMonthChange: (String) -> Unit,
    onLoad: () -> Unit,
    onMarkPaid: (PayLineView) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = state.month,
                onValueChange = onMonthChange,
                label = { Text(strings.monthLabel) },
                singleLine = true,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp)
                    .payrollTalkBack(strings.monthLabel),
            )
            Button(
                onClick = onLoad,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.loadLabel, role = Role.Button),
            ) {
                Text(strings.loadLabel)
            }
        }
        if (state.summary.isEmpty()) {
            EmptyState(strings.noPayrollLines)
        } else {
            LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.summary, key = { it.id }) { line ->
                    PayLineCard(
                        state = state,
                        line = line,
                        onMarkPaid = if (state.access.canMarkPaid && line.status == "PENDING") {
                            { onMarkPaid(line) }
                        } else {
                            null
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun PayLineCard(
    state: PayrollUiState,
    line: PayLineView,
    onMarkPaid: (() -> Unit)?,
) {
    val strings = LocalPayrollStrings.current
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(text = line.name, fontWeight = FontWeight.SemiBold)
                Text(text = line.status, style = MaterialTheme.typography.bodySmall)
            }
            Text(text = "${strings.payableDaysPrefix}: ${line.payableDays}", style = MaterialTheme.typography.bodySmall)
            Text(text = "${strings.grossPrefix}: ${state.amountText(line.grossPaise)}")
            Text(text = "${strings.netPrefix}: ${state.amountText(line.netPaise)}")
            if (line.paidAt != null) {
                Text(text = "${strings.paidAtPrefix}: ${line.paidAt}", style = MaterialTheme.typography.bodySmall)
            }
            if (line.bankLast4 != null) {
                Text(text = "${strings.bankAccountEndingPrefix} ${line.bankLast4}", style = MaterialTheme.typography.bodySmall)
            }
            if (onMarkPaid != null) {
                Button(
                    onClick = onMarkPaid,
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.markPaid, role = Role.Button),
                ) {
                    Text(strings.markPaid)
                }
            }
        }
    }
}

@Composable
private fun PayrollRunScreen(
    state: PayrollUiState,
    onSelectRun: (String) -> Unit,
    onDraftRun: (String, String) -> Unit,
    onLockRun: (Boolean, String) -> Unit,
    onVoidRun: (String, String) -> Unit,
    onMarkPaid: (PayLineView) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val selected = state.selectedRun
    var periodStart by remember { mutableStateOf("") }
    var periodEnd by remember { mutableStateOf("") }
    var acknowledgeUnmarked by remember { mutableStateOf(false) }
    var pin by remember { mutableStateOf("") }
    var voidReason by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (state.access.canManagePayroll) {
            Text(text = strings.draftPayRun, fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = periodStart,
                    onValueChange = { periodStart = it },
                    label = { Text(strings.periodStart) },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp),
                )
                OutlinedTextField(
                    value = periodEnd,
                    onValueChange = { periodEnd = it },
                    label = { Text(strings.periodEnd) },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp),
                )
            }
            Button(
                onClick = { onDraftRun(periodStart.trim(), periodEnd.trim()) },
                enabled = !state.submitting && periodStart.isNotBlank() && periodEnd.isNotBlank(),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(if (state.submitting) strings.savingLabel else strings.draftPayRun)
            }
        }
        if (state.payRuns.isEmpty()) {
            Text(text = strings.noPayRuns, style = MaterialTheme.typography.bodyMedium)
        } else {
            Text(text = strings.payRuns, fontWeight = FontWeight.SemiBold)
            state.payRuns.forEach { run ->
                OutlinedButton(
                    onClick = { onSelectRun(run.id) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(
                        text = "${run.periodStart} to ${run.periodEnd} · ${run.status}",
                    )
                }
            }
        }
        if (selected != null) {
            Text(
                text = "${strings.summary}: ${selected.periodStart} – ${selected.periodEnd}",
                fontWeight = FontWeight.SemiBold,
            )
            Text(text = "${strings.statusLabel}: ${selected.status} · ${strings.versionLabel}: ${selected.version}")
            Text(text = "${strings.policyVersion}: ${selected.policyVersion}")
            if (selected.unmarkedDays > 0) {
                Text(
                    text = "${selected.unmarkedDays} ${strings.unmarkedDaysSuffix}",
                    color = MaterialTheme.colorScheme.error,
                )
            }
            if (state.access.canManagePayroll && selected.status == "DRAFT") {
                PinField(value = pin, onValueChange = { pin = it.filter(Char::isDigit).take(4) })
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TextButton(
                        onClick = { acknowledgeUnmarked = !acknowledgeUnmarked },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(if (acknowledgeUnmarked) strings.unmarkedAcknowledged else strings.acknowledgeUnmarked)
                    }
                }
                Button(
                    onClick = { onLockRun(acknowledgeUnmarked, pin) },
                    enabled = !state.submitting && pin.length == 4,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.lockPayRun)
                }
                OutlinedTextField(
                    value = voidReason,
                    onValueChange = { voidReason = it },
                    label = { Text(strings.voidReason) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                )
                OutlinedButton(
                    onClick = { onVoidRun(voidReason.trim(), pin) },
                    enabled = !state.submitting && pin.length == 4 && voidReason.isNotBlank(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.voidPayRun)
                }
            }
            Text(text = strings.linesLabel, fontWeight = FontWeight.SemiBold)
            selected.lines.forEach { line ->
                PayLineCard(
                    state = state,
                    line = line,
                    onMarkPaid = if (
                        state.access.canMarkPaid &&
                        selected.status == "LOCKED" &&
                        line.status == "PENDING"
                    ) {
                        { onMarkPaid(line) }
                    } else {
                        null
                    },
                )
            }
            if (state.adjustments.isNotEmpty()) {
                Text(text = strings.adjustmentsLabel, fontWeight = FontWeight.SemiBold)
                state.adjustments.forEach { adjustment ->
                    Text(
                        text = "${adjustment.employeeId} · ${adjustment.reason} · " +
                            state.amountText(adjustment.amountPaise) +
                            " · ${adjustment.status}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

@Composable
private fun MarkPaidReviewScreen(
    state: PayrollUiState,
    onPayFieldChange: (String, String) -> Unit,
    onConfirm: (String) -> Unit,
    onCancel: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val line = state.reviewLine ?: return
    val form = state.payForm
    var pin by remember(line.id) { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(text = strings.reviewPayment, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Text(text = line.name, fontWeight = FontWeight.SemiBold)
        Text(text = "${strings.payableDaysPrefix}: ${line.payableDays}")
        Text(text = "${strings.grossPrefix}: ${state.amountText(line.grossPaise)}")
        Text(text = "${strings.netPrefix}: ${state.amountText(line.netPaise)}")
        line.items.forEach { item ->
            Text(
                text = "${item.description} · ${state.amountText(item.amountPaise)}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        if (form.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
            if (!form.requestId.isNullOrBlank()) {
                Text(text = "${strings.requestId}: ${form.requestId}", style = MaterialTheme.typography.bodySmall)
            }
        }
        OutlinedTextField(
            value = form.paidOn,
            onValueChange = { onPayFieldChange("paidOn", it) },
            label = { Text(strings.paidOn) },
            isError = form.errorFor("paidOn") != null,
            supportingText = form.errorFor("paidOn")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        OutlinedTextField(
            value = form.reference,
            onValueChange = { onPayFieldChange("reference", it) },
            label = { Text(strings.paymentReference) },
            isError = form.errorFor("reference") != null,
            supportingText = form.errorFor("reference")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        PinField(value = pin, onValueChange = { pin = it })
        Text(text = strings.paymentServerNote)
        Button(
            onClick = { onConfirm(pin) },
            enabled = !state.paying && pin.length == 4,
            modifier = Modifier
                .fillMaxWidth()
                .payrollButtonTarget()
                .payrollTalkBack(
                    if (state.paying) strings.sending else strings.confirmPayment,
                    role = Role.Button,
                ),
        ) {
            Text(if (state.paying) strings.sending else strings.confirmPayment)
        }
        OutlinedButton(
            onClick = onCancel,
            enabled = !state.paying,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(strings.cancel)
        }
    }
}

@Composable
private fun GiveAdvanceSheet(
    state: PayrollUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val form = state.advanceForm
    val editable = state.access.canGiveAdvance && !state.access.readOnly && !state.submitting
    var pin by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (form.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
            if (!form.requestId.isNullOrBlank()) {
                Text(text = "${strings.requestId}: ${form.requestId}", style = MaterialTheme.typography.bodySmall)
            }
        }
        OutlinedTextField(
            value = form.employeeId,
            onValueChange = { onFieldChange("employeeId", it) },
            label = { Text(strings.employeeIdLabel) },
            enabled = editable,
            isError = form.errorFor("employeeId") != null,
            supportingText = form.errorFor("employeeId")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        OutlinedTextField(
            value = form.amount,
            onValueChange = { onFieldChange("amount", it) },
            label = { Text(strings.amountRupees) },
            enabled = editable,
            isError = form.errorFor("amount") != null,
            supportingText = form.errorFor("amount")?.let { error -> { Text(error) } },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        OutlinedTextField(
            value = form.givenOn,
            onValueChange = { onFieldChange("givenOn", it) },
            label = { Text(strings.givenOn) },
            enabled = editable,
            isError = form.errorFor("givenOn") != null,
            supportingText = form.errorFor("givenOn")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        OutlinedTextField(
            value = form.note,
            onValueChange = { onFieldChange("note", it) },
            label = { Text(strings.noteLabel) },
            enabled = editable,
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        PinField(value = pin, onValueChange = { pin = it }, enabled = editable)
        Button(
            onClick = { onSubmit(pin) },
            enabled = editable && pin.length == 4,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.sending else strings.giveAdvance)
        }
        if (state.resultingAdvances.isNotEmpty()) {
            Text(text = strings.resultFromServer, fontWeight = FontWeight.SemiBold)
        }
        AdvanceList(state = state, advances = state.advances)
    }
}

@Composable
private fun MyAdvancesScreen(
    state: PayrollUiState,
    onAdjust: (String, String, String, String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    var adjustingId by remember { mutableStateOf<String?>(null) }
    var delta by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(text = strings.myAdvances, fontWeight = FontWeight.SemiBold)
        if (state.myAdvances.isEmpty()) {
            Text(text = strings.noAdvances, style = MaterialTheme.typography.bodyMedium)
        } else {
            AdvanceList(state = state, advances = state.myAdvances)
        }
        if (state.access.canManageAdvances && state.advances.isNotEmpty()) {
            Text(text = strings.employeeAdvances, fontWeight = FontWeight.SemiBold)
            state.advances.forEach { advance ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(text = advance.employeeId, fontWeight = FontWeight.SemiBold)
                        Text(text = "${strings.givenOnPrefix}: ${state.amountText(advance.givenPaise)}")
                        Text(text = "${strings.repaidLabel}: ${state.amountText(advance.repaidPaise)}")
                        Text(text = "${strings.outstandingLabel}: ${state.amountText(advance.outstandingPaise)}")
                        if (adjustingId == advance.id) {
                            OutlinedTextField(
                                value = delta,
                                onValueChange = { delta = it },
                                label = { Text(strings.adjustmentLabel) },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                            )
                            OutlinedTextField(
                                value = note,
                                onValueChange = { note = it },
                                label = { Text(strings.noteLabel) },
                                singleLine = true,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                            )
                            PinField(
                                value = pin,
                                onValueChange = { pin = it.filter(Char::isDigit).take(4) },
                                enabled = !state.submitting,
                            )
                            Button(
                                onClick = {
                                    onAdjust(advance.id, delta, note, pin)
                                    adjustingId = null
                                    delta = ""
                                    note = ""
                                    pin = ""
                                },
                                enabled = !state.submitting && pin.length == 4,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                            ) {
                                Text(strings.confirmAdjustment)
                            }
                        } else {
                            OutlinedButton(
                                onClick = { adjustingId = advance.id },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                            ) {
                                Text(strings.adjustAdvance)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdvanceList(state: PayrollUiState, advances: List<AdvanceView>) {
    val strings = LocalPayrollStrings.current
    advances.forEach { advance ->
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp),
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(text = "${strings.givenOnPrefix} ${advance.givenOn}", fontWeight = FontWeight.SemiBold)
                Text(text = "${strings.givenOnPrefix}: ${state.amountText(advance.givenPaise)}")
                Text(text = "${strings.repaidLabel}: ${state.amountText(advance.repaidPaise)}")
                Text(text = "${strings.outstandingLabel}: ${state.amountText(advance.outstandingPaise)}")
            }
        }
    }
}

@Composable
private fun MyPayslipScreen(
    state: PayrollUiState,
    onSelectPayslip: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (state.myPayslips.isEmpty()) {
            Text(text = strings.noPayslips, style = MaterialTheme.typography.bodyMedium)
        }
        state.myPayslips.forEach { payslip ->
            OutlinedButton(
                onClick = { onSelectPayslip(payslip.id) },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(text = "${payslip.name} · ${payslip.status} · ${state.amountText(payslip.netPaise)}")
            }
        }
        val selected = state.selectedPayslip
        if (selected != null) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(text = selected.name, fontWeight = FontWeight.SemiBold)
                    Text(text = "${strings.statusLabel}: ${selected.status}")
                    Text(text = "${strings.payableDaysPrefix}: ${selected.payableDays}")
                    Text(text = "${strings.grossPrefix}: ${state.amountText(selected.grossPaise)}")
                    Text(text = "${strings.netPrefix}: ${state.amountText(selected.netPaise)}")
                    if (selected.paidAt != null) {
                        Text(text = "${strings.paidAtPrefix}: ${selected.paidAt}", style = MaterialTheme.typography.bodySmall)
                    }
                    if (selected.bankLast4 != null) {
                        Text(text = "${strings.bankAccountEndingPrefix} ${selected.bankLast4}", style = MaterialTheme.typography.bodySmall)
                    }
                    selected.items.forEach { item ->
                        Text(
                            text = "${item.description} · ${state.amountText(item.amountPaise)}",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ExitFlow(
    state: PayrollUiState,
    onExitFieldChange: (String, String) -> Unit,
    onSubmitExit: (String) -> Unit,
    onOpenSettlement: (String) -> Unit,
    onFinalise: (String, String) -> Unit,
    onSettlementPayFieldChange: (String, String) -> Unit,
    onPaySettlement: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val exitForm = state.exitForm
    var exitPin by remember { mutableStateOf("") }
    var settlementId by remember { mutableStateOf("") }
    var finaliseReason by remember { mutableStateOf("") }
    var finalisePin by remember { mutableStateOf("") }
    var payPin by remember { mutableStateOf("") }
    val editable = state.access.canManageSettlement && !state.submitting
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(text = strings.recordExit, fontWeight = FontWeight.SemiBold)
        if (exitForm.formError != null) {
            Text(text = exitForm.formError, color = MaterialTheme.colorScheme.error)
            if (!exitForm.requestId.isNullOrBlank()) {
                Text(text = "${strings.requestId}: ${exitForm.requestId}", style = MaterialTheme.typography.bodySmall)
            }
        }
        OutlinedTextField(
            value = exitForm.employeeId,
            onValueChange = { onExitFieldChange("employeeId", it) },
            label = { Text(strings.employeeIdLabel) },
            enabled = editable,
            isError = exitForm.errorFor("employeeId") != null,
            supportingText = exitForm.errorFor("employeeId")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        OutlinedTextField(
            value = exitForm.lastWorkingDate,
            onValueChange = { onExitFieldChange("lastWorkingDate", it) },
            label = { Text(strings.lastWorkingDate) },
            enabled = editable,
            isError = exitForm.errorFor("lastWorkingDate") != null,
            supportingText = exitForm.errorFor("lastWorkingDate")?.let { error -> { Text(error) } },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        Text(text = "${strings.detailReason}: ${exitForm.reason}", style = MaterialTheme.typography.bodySmall)
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            EXIT_REASONS.forEach { reason ->
                if (reason == exitForm.reason) {
                    Button(
                        onClick = { onExitFieldChange("reason", reason) },
                        enabled = editable,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(reason)
                    }
                } else {
                    OutlinedButton(
                        onClick = { onExitFieldChange("reason", reason) },
                        enabled = editable,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(reason)
                    }
                }
            }
        }
        OutlinedTextField(
            value = exitForm.note,
            onValueChange = { onExitFieldChange("note", it) },
            label = { Text(strings.noteLabel) },
            enabled = editable,
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        PinField(
            value = exitPin,
            onValueChange = { exitPin = it.filter(Char::isDigit).take(4) },
            enabled = editable,
        )
        Button(
            onClick = { onSubmitExit(exitPin) },
            enabled = editable && exitPin.length == 4,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.sending else strings.recordExit)
        }
        Text(text = strings.settlementLabel, fontWeight = FontWeight.SemiBold)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = settlementId,
                onValueChange = { settlementId = it },
                label = { Text(strings.settlementId) },
                singleLine = true,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp),
            )
            OutlinedButton(
                onClick = { onOpenSettlement(settlementId.trim()) },
                enabled = settlementId.isNotBlank(),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(strings.open)
            }
        }
        val settlement = state.selectedSettlement
        if (settlement != null) {
            SettlementScreen(
                state = state,
                settlement = settlement,
                finaliseReason = finaliseReason,
                onFinaliseReasonChange = { finaliseReason = it },
                finalisePin = finalisePin,
                onFinalisePinChange = { finalisePin = it.filter(Char::isDigit).take(4) },
                onFinalise = onFinalise,
                payPin = payPin,
                onPayPinChange = { payPin = it.filter(Char::isDigit).take(4) },
                onSettlementPayFieldChange = onSettlementPayFieldChange,
                onPaySettlement = onPaySettlement,
            )
        }
    }
}

@Composable
fun SettlementScreen(
    state: PayrollUiState,
    settlement: SettlementView,
    finaliseReason: String,
    onFinaliseReasonChange: (String) -> Unit,
    finalisePin: String,
    onFinalisePinChange: (String) -> Unit,
    onFinalise: (String, String) -> Unit,
    payPin: String,
    onPayPinChange: (String) -> Unit,
    onSettlementPayFieldChange: (String, String) -> Unit,
    onPaySettlement: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.access.canManageSettlement && !state.submitting && !state.paying
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        shape = RoundedCornerShape(12.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(text = "${strings.settlementLabel} ${settlement.id}", fontWeight = FontWeight.SemiBold)
            Text(text = "${strings.statusLabel}: ${settlement.status}")
            Text(text = "${strings.lastWorkingDatePrefix}: ${settlement.lastWorkingDate}")
            Text(text = "${strings.netPrefix}: ${state.amountText(settlement.netPaise)}")
            settlement.items.forEach { item ->
                Text(
                    text = "${item.description} · ${state.amountText(item.amountPaise)}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            if (settlement.status == "PENDING") {
                OutlinedTextField(
                    value = finaliseReason,
                    onValueChange = onFinaliseReasonChange,
                    label = { Text(strings.finaliseReason) },
                    enabled = editable,
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                )
                PinField(
                    value = finalisePin,
                    onValueChange = onFinalisePinChange,
                    enabled = editable,
                )
                Button(
                    onClick = { onFinalise(finaliseReason, finalisePin) },
                    enabled = editable && finalisePin.length == 4 && finaliseReason.isNotBlank(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(if (state.submitting) strings.sending else strings.finaliseSettlement)
                }
            }
            if (settlement.status == "FINALISED") {
                val form = state.settlementPayForm
                if (form.formError != null) {
                    Text(text = form.formError, color = MaterialTheme.colorScheme.error)
                    if (!form.requestId.isNullOrBlank()) {
                        Text(text = "${strings.requestId}: ${form.requestId}", style = MaterialTheme.typography.bodySmall)
                    }
                }
                OutlinedTextField(
                    value = form.paidOn,
                    onValueChange = { onSettlementPayFieldChange("paidOn", it) },
                    label = { Text(strings.paidOn) },
                    enabled = editable,
                    isError = form.errorFor("paidOn") != null,
                    supportingText = form.errorFor("paidOn")?.let { error -> { Text(error) } },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                )
                OutlinedTextField(
                    value = form.reference,
                    onValueChange = { onSettlementPayFieldChange("reference", it) },
                    label = { Text(strings.paymentReference) },
                    enabled = editable,
                    isError = form.errorFor("reference") != null,
                    supportingText = form.errorFor("reference")?.let { error -> { Text(error) } },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                )
                PinField(
                    value = payPin,
                    onValueChange = onPayPinChange,
                    enabled = editable,
                )
                Button(
                    onClick = { onPaySettlement(payPin) },
                    enabled = editable && payPin.length == 4,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(if (state.paying) strings.sending else strings.paySettlement)
                }
            }
            if (settlement.status == "PAID") {
                Text(text = strings.settlementPaid, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun PinField(
    value: String,
    onValueChange: (String) -> Unit,
    enabled: Boolean = true,
) {
    val strings = LocalPayrollStrings.current
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(strings.stepUpPin) },
        enabled = enabled,
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
    )
}
