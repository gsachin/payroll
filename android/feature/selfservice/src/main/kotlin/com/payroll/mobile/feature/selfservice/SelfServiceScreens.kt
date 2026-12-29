package com.payroll.mobile.feature.selfservice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.network.generated.Me
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.Locale

private const val MAX_RECEIPT_BYTES = 10 * 1024 * 1024
private val RECEIPT_MIME_TYPES = listOf(
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
)
private val ALL_REQUEST_TYPES = listOf(
    "LEAVE",
    "EXPENSE",
    "TIMESHEET",
    "PAY_QUERY",
    "ASK_PAYROLL_ADMIN",
    "PROFILE_CHANGE",
)

@Composable
fun SelfServiceRoute(
    viewModel: SelfServiceViewModel,
    toolId: String? = null,
    user: Me? = null,
    openRequestId: String? = null,
    onBack: () -> Unit,
    onOpenPayslip: () -> Unit = {},
    onOpenAdvances: () -> Unit = {},
) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    LaunchedEffect(toolId, openRequestId, viewModel) {
        if (!openRequestId.isNullOrBlank()) {
            viewModel.openRequestById(openRequestId)
        } else {
            viewModel.openSection(sectionForTool(toolId))
        }
    }
    LaunchedEffect(state.downloadUrl) {
        val url = state.downloadUrl
        if (url != null) {
            runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }
            viewModel.clearDownloadUrl()
        }
    }
    SelfServiceShell(
        state = state,
        viewModel = viewModel,
        user = user,
        onBack = onBack,
        onOpenPayslip = onOpenPayslip,
        onOpenAdvances = onOpenAdvances,
    )
}

private fun sectionForTool(toolId: String?): SelfServiceSection = when (toolId) {
    "apply_leave" -> SelfServiceSection.APPLY_LEAVE
    "claim_expense" -> SelfServiceSection.CLAIM_EXPENSE
    "pay_question" -> SelfServiceSection.PAY_QUESTION
    "ask_admin" -> SelfServiceSection.ASK_ADMIN
    "send_timesheet" -> SelfServiceSection.SEND_TIMESHEET
    "my_details" -> SelfServiceSection.MY_DETAILS
    "approve_requests", "my_requests" -> SelfServiceSection.APPROVALS
    "my_attendance" -> SelfServiceSection.MY_ATTENDANCE
    else -> SelfServiceSection.MY_ATTENDANCE
}

@Composable
private fun SelfServiceShell(
    state: SelfServiceUiState,
    viewModel: SelfServiceViewModel,
    user: Me?,
    onBack: () -> Unit,
    onOpenPayslip: () -> Unit,
    onOpenAdvances: () -> Unit,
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
                    text = titleForSection(
                        state.section,
                        strings,
                        state.access.canApprove,
                    ),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .weight(1f)
                        .payrollTalkBack(
                            titleForSection(
                                state.section,
                                strings,
                                state.access.canApprove,
                            ),
                            heading = true,
                        ),
                )
                OutlinedButton(
                    onClick = viewModel::toggleAmounts,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(
                            if (state.amountsVisible) {
                                strings.hideAmounts
                            } else {
                                strings.showAmounts
                            },
                            role = Role.Button,
                        ),
                ) {
                    Text(
                        if (state.amountsVisible) {
                            strings.hideAmounts
                        } else {
                            strings.showAmounts
                        },
                    )
                }
            }
            if (state.access.canSelfService) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = onOpenPayslip,
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.myPayslip, role = Role.Button),
                    ) {
                        Text(strings.myPayslip)
                    }
                    OutlinedButton(
                        onClick = onOpenAdvances,
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.myAdvances, role = Role.Button),
                    ) {
                        Text(strings.myAdvances)
                    }
                }
            }
            SelfServiceTabs(
                state = state,
                onOpenSection = viewModel::openSection,
            )
            SelfServiceStatusBanner(
                state = state,
                onDismissError = viewModel::dismissError,
            )
            if (state.loading) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    CircularProgressIndicator()
                }
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                ) {
                    when (state.section) {
                        SelfServiceSection.MY_ATTENDANCE -> MyAttendanceScreen(
                            state = state,
                            onMonthChange = viewModel::updateMonth,
                            onLoad = viewModel::refresh,
                            onQuestionDay = { date ->
                                viewModel.updatePayQueryField("workDate", date)
                                viewModel.openSection(SelfServiceSection.PAY_QUESTION)
                            },
                        )
                        SelfServiceSection.APPLY_LEAVE -> ApplyLeaveScreen(
                            state = state,
                            onFieldChange = viewModel::updateLeaveField,
                            onSubmit = viewModel::submitLeave,
                            onRefresh = viewModel::refresh,
                        )
                        SelfServiceSection.CLAIM_EXPENSE -> ClaimExpenseScreen(
                            state = state,
                            viewModel = viewModel,
                        )
                        SelfServiceSection.PAY_QUESTION -> PayQuestionScreen(
                            state = state,
                            onFieldChange = viewModel::updatePayQueryField,
                            onSubmit = viewModel::submitPayQuery,
                        )
                        SelfServiceSection.ASK_ADMIN -> AskAdminScreen(
                            state = state,
                            onFieldChange = viewModel::updateAskAdminField,
                            onSubmit = viewModel::submitAskAdmin,
                        )
                        SelfServiceSection.SEND_TIMESHEET -> TimesheetScreen(
                            state = state,
                            viewModel = viewModel,
                        )
                        SelfServiceSection.MY_DETAILS -> MyDetailsScreen(
                            state = state,
                            viewModel = viewModel,
                            user = user,
                        )
                        SelfServiceSection.APPROVALS -> ApprovalsScreen(
                            state = state,
                            viewModel = viewModel,
                        )
                    }
                }
            }
        }
    }
}

private fun titleForSection(
    section: SelfServiceSection,
    strings: PayrollStrings,
    canApprove: Boolean,
): String = when (section) {
    SelfServiceSection.MY_ATTENDANCE -> strings.myAttendance
    SelfServiceSection.APPLY_LEAVE -> strings.applyLeave
    SelfServiceSection.CLAIM_EXPENSE -> strings.claimExpense
    SelfServiceSection.PAY_QUESTION -> strings.payQuestion
    SelfServiceSection.ASK_ADMIN -> strings.askAdmin
    SelfServiceSection.SEND_TIMESHEET -> strings.sendTimesheet
    SelfServiceSection.MY_DETAILS -> strings.myDetails
    SelfServiceSection.APPROVALS -> if (canApprove) strings.approvals else strings.myRequests
}

private fun toolIdForSection(section: SelfServiceSection): String = when (section) {
    SelfServiceSection.MY_ATTENDANCE -> "my_attendance"
    SelfServiceSection.APPLY_LEAVE -> "apply_leave"
    SelfServiceSection.CLAIM_EXPENSE -> "claim_expense"
    SelfServiceSection.PAY_QUESTION -> "pay_question"
    SelfServiceSection.ASK_ADMIN -> "ask_admin"
    SelfServiceSection.SEND_TIMESHEET -> "send_timesheet"
    SelfServiceSection.MY_DETAILS -> "my_details"
    SelfServiceSection.APPROVALS -> "approve_requests"
}

@Composable
private fun SelfServiceTabs(
    state: SelfServiceUiState,
    onOpenSection: (SelfServiceSection) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val sections = buildList {
        SelfServiceSection.entries.forEach { section ->
            if (state.access.canOpenTool(toolIdForSection(section))) {
                add(section to tabLabel(section, strings))
            }
        }
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 8.dp, vertical = 4.dp),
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

private fun tabLabel(
    section: SelfServiceSection,
    strings: PayrollStrings,
): String = when (section) {
    SelfServiceSection.MY_ATTENDANCE -> strings.attendanceTitle
    SelfServiceSection.APPLY_LEAVE -> strings.applyLeave
    SelfServiceSection.CLAIM_EXPENSE -> strings.claimExpense
    SelfServiceSection.PAY_QUESTION -> strings.payQuestion
    SelfServiceSection.ASK_ADMIN -> strings.askAdmin
    SelfServiceSection.SEND_TIMESHEET -> strings.sendTimesheet
    SelfServiceSection.MY_DETAILS -> strings.myDetails
    SelfServiceSection.APPROVALS -> strings.approvals
}

@Composable
private fun SelfServiceStatusBanner(
    state: SelfServiceUiState,
    onDismissError: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        if (state.access.readOnly) {
            Text(
                text = strings.readOnlyView,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.payrollTalkBack(strings.readOnlyView, liveStatus = true),
            )
        }
        if (state.denied) {
            Text(
                text = strings.accessDeniedAction,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(
                    strings.accessDeniedAction,
                    liveStatus = true,
                ),
            )
        }
        if (state.offline) {
            Text(
                text = strings.offlineMessage,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.payrollTalkBack(
                    strings.offlineMessage,
                    liveStatus = true,
                ),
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
            TextButton(
                onClick = onDismissError,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.dismiss, role = Role.Button),
            ) {
                Text(strings.dismiss)
            }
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
private fun ChoiceRow(
    label: String,
    options: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(text = label, style = MaterialTheme.typography.bodySmall)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.forEach { (value, text) ->
                if (value == selected) {
                    Button(
                        onClick = { onSelect(value) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(text)
                    }
                } else {
                    OutlinedButton(
                        onClick = { onSelect(value) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(text)
                    }
                }
            }
        }
    }
}

@Composable
private fun FieldError(message: String?) {
    if (!message.isNullOrBlank()) {
        Text(
            text = message,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodySmall,
        )
    }
}

@Composable
private fun RequestConfirmationCard(request: RequestView?) {
    if (request == null) return
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(text = LocalPayrollStrings.current.serverConfirmation, fontWeight = FontWeight.SemiBold)
            Text(text = request.summary)
            Text(
                text = "${requestTypeLabel(request.type, LocalPayrollStrings.current)} · " +
                    requestStatusLabel(request.status, LocalPayrollStrings.current),
            )
            if (request.messages.isNotEmpty()) {
                Text(
                    text = request.messages.last().body,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun MyAttendanceScreen(
    state: SelfServiceUiState,
    onMonthChange: (String) -> Unit,
    onLoad: () -> Unit,
    onQuestionDay: (String) -> Unit,
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = state.month,
                    onValueChange = onMonthChange,
                    label = { Text(LocalPayrollStrings.current.monthLabel) },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp),
                )
                Button(
                    onClick = onLoad,
                    enabled = !state.loading,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(LocalPayrollStrings.current.loadLabel, role = Role.Button),
                ) {
                    Text(LocalPayrollStrings.current.loadLabel)
                }
            }
        }
        if (state.attendanceDays.isEmpty()) {
            item {
                Text(
                    text = LocalPayrollStrings.current.noAttendanceDays,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(vertical = 16.dp),
                )
            }
        } else {
            items(state.attendanceDays, key = { it.id }) { day ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(text = day.workDate, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = "${LocalPayrollStrings.current.statusLabel}: " +
                                attendanceStatusLabel(day.status, LocalPayrollStrings.current),
                        )
                        val flags = buildList {
                            if (day.isNightShift) add(LocalPayrollStrings.current.nightShiftTag)
                            add(if (day.paid) LocalPayrollStrings.current.paidDayTag else LocalPayrollStrings.current.notPaidDayTag)
                            add(if (day.billed) LocalPayrollStrings.current.billableTag else LocalPayrollStrings.current.notBillableTag)
                        }
                        Text(
                            text = flags.joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        OutlinedButton(
                            onClick = { onQuestionDay(day.workDate) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp),
                        ) {
                            Text(LocalPayrollStrings.current.questionThisDay)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ApplyLeaveScreen(
    state: SelfServiceUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
    onRefresh: () -> Unit,
) {
    val form = state.leaveForm
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RequestConfirmationCard(state.selectedRequest)
        if (state.leaveBalances.isNotEmpty()) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(text = LocalPayrollStrings.current.leaveBalances, fontWeight = FontWeight.SemiBold)
                    state.leaveBalances.forEach { balance ->
                        Text(text = "${balance.name}: ${balance.balanceDays} ${LocalPayrollStrings.current.daysLabel}")
                    }
                }
            }
        }
        if (state.leaveTypes.isEmpty()) {
            Text(
                text = LocalPayrollStrings.current.noLeaveTypesLoaded,
                style = MaterialTheme.typography.bodyMedium,
            )
            OutlinedButton(
                onClick = onRefresh,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(LocalPayrollStrings.current.reloadLeaveTypes)
            }
        } else {
            ChoiceRow(
                label = LocalPayrollStrings.current.leaveType,
                options = state.leaveTypes
                    .filter { it.active }
                    .map { it.id to it.name },
                selected = form.leaveTypeId,
                onSelect = { onFieldChange("leaveTypeId", it) },
            )
            FieldError(form.errorFor("leaveTypeId"))
        }
        OutlinedTextField(
            value = form.fromDate,
            onValueChange = { onFieldChange("fromDate", it) },
            label = { Text(LocalPayrollStrings.current.fromDate) },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("fromDate"))
        OutlinedTextField(
            value = form.toDate,
            onValueChange = { onFieldChange("toDate", it) },
            label = { Text(LocalPayrollStrings.current.toDate) },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("toDate"))
        OutlinedTextField(
            value = form.reason,
            onValueChange = { onFieldChange("reason", it) },
            label = { Text(LocalPayrollStrings.current.reasonOptional) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("reason"))
        FieldError(form.formError)
        Button(
            onClick = onSubmit,
            enabled = !state.submitting,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(
                if (state.submitting) LocalPayrollStrings.current.submitting
                else LocalPayrollStrings.current.submitLeaveRequest,
            )
        }
    }
}

@Composable
private fun ClaimExpenseScreen(
    state: SelfServiceUiState,
    viewModel: SelfServiceViewModel,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val form = state.expenseForm
    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicturePreview(),
    ) { bitmap: Bitmap? ->
        if (bitmap != null) {
            scope.launch {
                val file = runCatching {
                    withContext(Dispatchers.IO) {
                        val output = ByteArrayOutputStream()
                        val compressed = bitmap.compress(Bitmap.CompressFormat.JPEG, 90, output)
                        if (!compressed) error("Could not encode captured photo.")
                        ReceiptFile(
                            fileName = "receipt-${System.currentTimeMillis()}.jpg",
                            contentType = "image/jpeg",
                            bytes = output.toByteArray(),
                        )
                    }
                }.getOrNull()
                if (file == null) {
                    viewModel.onReceiptReadError("Could not process the captured photo. Pick a file instead.")
                } else {
                    viewModel.onReceiptPicked(file)
                }
            }
        }
    }
    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            cameraLauncher.launch(null)
        } else {
            viewModel.onCameraPermissionDenied()
        }
    }
    val fileLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                val file = runCatching {
                    withContext(Dispatchers.IO) { readReceiptFile(context, uri) }
                }.getOrNull()
                if (file == null) {
                    viewModel.onReceiptReadError(
                        "Could not read the selected receipt. Choose a JPEG, PNG, WebP or PDF up to 10 MB.",
                    )
                } else {
                    viewModel.onReceiptPicked(file)
                }
            }
        }
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RequestConfirmationCard(state.selectedRequest)
        OutlinedTextField(
            value = form.amount,
            onValueChange = { viewModel.updateExpenseField("amount", it) },
            label = { Text(LocalPayrollStrings.current.amountRupees) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("amount"))
        OutlinedTextField(
            value = form.expenseDate,
            onValueChange = { viewModel.updateExpenseField("expenseDate", it) },
            label = { Text(LocalPayrollStrings.current.expenseDate) },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("expenseDate"))
        ChoiceRow(
            label = LocalPayrollStrings.current.categoryLabel,
            options = EXPENSE_CATEGORIES.map { it to categoryLabel(it, LocalPayrollStrings.current) },
            selected = form.category,
            onSelect = { viewModel.updateExpenseField("category", it) },
        )
        FieldError(form.errorFor("category"))
        OutlinedTextField(
            value = form.description,
            onValueChange = { viewModel.updateExpenseField("description", it) },
            label = { Text(LocalPayrollStrings.current.descriptionOptional) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(text = LocalPayrollStrings.current.receiptLabel, fontWeight = FontWeight.SemiBold)
                val capture = state.receiptCapture
                val selected = capture.selectedFile
                if (selected != null) {
                    Text(text = selected.fileName, fontWeight = FontWeight.SemiBold)
                    Text(
                        text = "${selected.contentType} · ${selected.bytes.size} bytes",
                        style = MaterialTheme.typography.bodySmall,
                    )
                } else {
                    Text(
                        text = LocalPayrollStrings.current.attachReceiptHint,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                capture.permissionMessage?.let { message ->
                    Text(
                        text = message,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Button(
                        onClick = {
                            val granted = ContextCompat.checkSelfPermission(
                                context,
                                Manifest.permission.CAMERA,
                            ) == PackageManager.PERMISSION_GRANTED
                            if (granted) {
                                cameraLauncher.launch(null)
                            } else {
                                cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                            }
                        },
                        enabled = !state.submitting,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp),
                    ) {
                        Text(LocalPayrollStrings.current.takePhoto)
                    }
                    OutlinedButton(
                        onClick = {
                            fileLauncher.launch(RECEIPT_MIME_TYPES.toTypedArray())
                        },
                        enabled = capture.pickFromFilesAvailable && !state.submitting,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp),
                    ) {
                        Text(LocalPayrollStrings.current.pickFile)
                    }
                }
                if (selected != null) {
                    OutlinedButton(
                        onClick = viewModel::clearReceipt,
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Text(LocalPayrollStrings.current.removeReceipt)
                    }
                }
            }
        }
        FieldError(form.errorFor("receipt"))
        FieldError(form.formError)
        Button(
            onClick = viewModel::submitExpense,
            enabled = !state.submitting,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(
                if (state.submitting) LocalPayrollStrings.current.uploadingSubmitting
                else LocalPayrollStrings.current.submitExpenseClaim,
            )
        }
    }
}

private fun readReceiptFile(context: Context, uri: Uri): ReceiptFile {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri) ?: throw IllegalArgumentException("Unknown receipt type.")
    if (mime !in RECEIPT_MIME_TYPES) throw IllegalArgumentException("Unsupported receipt type.")
    var name = "receipt"
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0) {
                val value = cursor.getString(index)
                if (!value.isNullOrBlank()) name = value
            }
        }
    }
    val safeName = name
        .replace('/', '_')
        .replace('\\', '_')
        .filter { it.code >= 0x20 }
        .take(255)
        .ifBlank { "receipt" }
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("Receipt could not be opened.")
    if (bytes.isEmpty() || bytes.size > MAX_RECEIPT_BYTES) {
        throw IllegalArgumentException("Receipt size is outside the allowed limit.")
    }
    return ReceiptFile(fileName = safeName, contentType = mime, bytes = bytes)
}

@Composable
private fun PayQuestionScreen(
    state: SelfServiceUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val form = state.payQueryForm
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RequestConfirmationCard(state.selectedRequest)
        ChoiceRow(
            label = LocalPayrollStrings.current.categoryLabel,
            options = PAY_QUERY_CATEGORIES.map { it to categoryLabel(it, LocalPayrollStrings.current) },
            selected = form.category,
            onSelect = { onFieldChange("category", it) },
        )
        FieldError(form.errorFor("category"))
        OutlinedTextField(
            value = form.workDate,
            onValueChange = { onFieldChange("workDate", it) },
            label = { Text(LocalPayrollStrings.current.dayInQuestion) },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("workDate"))
        OutlinedTextField(
            value = form.message,
            onValueChange = { onFieldChange("message", it) },
            label = { Text(LocalPayrollStrings.current.messageLabel) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("message"))
        FieldError(form.formError)
        Button(
            onClick = onSubmit,
            enabled = !state.submitting,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(
                if (state.submitting) LocalPayrollStrings.current.submitting
                else LocalPayrollStrings.current.submitPayQuestion,
            )
        }
    }
}

@Composable
private fun AskAdminScreen(
    state: SelfServiceUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val form = state.askAdminForm
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RequestConfirmationCard(state.selectedRequest)
        ChoiceRow(
            label = LocalPayrollStrings.current.topicLabel,
            options = ASK_ADMIN_CATEGORIES.map { it to categoryLabel(it, LocalPayrollStrings.current) },
            selected = form.category,
            onSelect = { onFieldChange("category", it) },
        )
        FieldError(form.errorFor("category"))
        OutlinedTextField(
            value = form.message,
            onValueChange = { onFieldChange("message", it) },
            label = { Text(LocalPayrollStrings.current.messageLabel) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("message"))
        FieldError(form.formError)
        Button(
            onClick = onSubmit,
            enabled = !state.submitting,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(
                if (state.submitting) LocalPayrollStrings.current.submitting
                else LocalPayrollStrings.current.messagePayrollAdmin,
            )
        }
    }
}

@Composable
private fun TimesheetScreen(
    state: SelfServiceUiState,
    viewModel: SelfServiceViewModel,
) {
    val form = state.timesheetForm
    val matching = state.timesheet?.takeIf { it.weekStart == form.weekStart.trim() }
    val locked = matching?.status == "SUBMITTED" || matching?.status == "APPROVED"
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (matching != null) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = "${LocalPayrollStrings.current.weekOfPrefix} ${matching.weekStart}",
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = "${LocalPayrollStrings.current.statusLabel}: " +
                            timesheetStatusLabel(matching.status, LocalPayrollStrings.current),
                    )
                    Text(
                        text = "${LocalPayrollStrings.current.versionPrefix}: ${matching.version}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (locked) {
                        Text(
                            text = LocalPayrollStrings.current.timesheetLocked,
                            color = MaterialTheme.colorScheme.primary,
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
        OutlinedTextField(
            value = form.weekStart,
            onValueChange = viewModel::updateTimesheetWeekStart,
            label = { Text(LocalPayrollStrings.current.weekStarting) },
            singleLine = true,
            enabled = !locked,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(form.errorFor("weekStart"))
        if (form.days.isEmpty()) {
            Text(
                text = LocalPayrollStrings.current.mondayHint,
                style = MaterialTheme.typography.bodyMedium,
            )
        } else {
            form.days.forEach { day ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(text = day.workDate, fontWeight = FontWeight.SemiBold)
                        ChoiceRow(
                            label = LocalPayrollStrings.current.statusLabel,
                            options = TIMESHEET_DAY_STATUSES.map {
                                it to timesheetStatusLabel(it, LocalPayrollStrings.current)
                            },
                            selected = day.status,
                            onSelect = {
                                viewModel.updateTimesheetDayStatus(day.workDate, it)
                            },
                        )
                        OutlinedTextField(
                            value = day.note,
                            onValueChange = {
                                viewModel.updateTimesheetDayNote(day.workDate, it)
                            },
                            label = { Text(LocalPayrollStrings.current.noteOptional) },
                            enabled = !locked,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp),
                        )
                    }
                }
            }
        }
        FieldError(form.formError)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedButton(
                onClick = { viewModel.saveTimesheet(submit = false) },
                enabled = !state.submitting && !locked,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp),
            ) {
                Text(LocalPayrollStrings.current.saveDraft)
            }
            Button(
                onClick = { viewModel.saveTimesheet(submit = true) },
                enabled = !state.submitting && !locked,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp),
            ) {
                Text(
                    if (state.submitting) LocalPayrollStrings.current.sending
                    else LocalPayrollStrings.current.submit,
                )
            }
        }
        RequestConfirmationCard(state.selectedRequest)
    }
}

@Composable
private fun MyDetailsScreen(
    state: SelfServiceUiState,
    viewModel: SelfServiceViewModel,
    user: Me?,
) {
    val form = state.profileForm
    var pin by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(text = LocalPayrollStrings.current.currentProfile, fontWeight = FontWeight.SemiBold)
                Text(text = user?.fullName ?: LocalPayrollStrings.current.notAvailable)
                Text(
                    text = user?.let { "${it.role} · ${it.orgName}" }
                        ?: LocalPayrollStrings.current.roleOrgUnavailable,
                    style = MaterialTheme.typography.bodySmall,
                )
                Text(text = "${LocalPayrollStrings.current.mobileLabel}: ${maskTail(user?.mobile)}")
                Text(text = "${LocalPayrollStrings.current.bankAccountPrefix}: ${maskTail(user?.bankLast4)}")
                Text(text = "${LocalPayrollStrings.current.idNumberPrefix}: ${maskTail(user?.idLast4)}")
            }
        }
        RequestConfirmationCard(state.selectedRequest)
        Text(
            text = LocalPayrollStrings.current.profileApprovalNote,
            style = MaterialTheme.typography.bodySmall,
        )
        ProfileField(
            label = LocalPayrollStrings.current.fullName,
            value = form.fullName,
            field = "fullName",
            error = form.errorFor("fullName"),
            onFieldChange = viewModel::updateProfileField,
        )
        ProfileField(
            label = LocalPayrollStrings.current.mobileLabel,
            value = form.mobile,
            field = "mobile",
            error = form.errorFor("mobile"),
            onFieldChange = viewModel::updateProfileField,
        )
        ProfileField(
            label = LocalPayrollStrings.current.bankAccountName,
            value = form.bankAccountName,
            field = "bankAccountName",
            error = form.errorFor("bankAccountName"),
            onFieldChange = viewModel::updateProfileField,
        )
        ProfileField(
            label = LocalPayrollStrings.current.bankAccountNumber,
            value = form.bankAccountNumber,
            field = "bankAccountNumber",
            error = form.errorFor("bankAccountNumber"),
            onFieldChange = viewModel::updateProfileField,
        )
        ProfileField(
            label = LocalPayrollStrings.current.bankIfsc,
            value = form.bankIfsc,
            field = "bankIfsc",
            error = form.errorFor("bankIfsc"),
            onFieldChange = viewModel::updateProfileField,
        )
        ProfileField(
            label = LocalPayrollStrings.current.idNumberPrefix,
            value = form.idNumber,
            field = "idNumber",
            error = form.errorFor("idNumber"),
            onFieldChange = viewModel::updateProfileField,
        )
        if (state.profileRequiresStepUp) {
            Text(
                text = LocalPayrollStrings.current.stepUpProfileNote,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
            )
            OutlinedTextField(
                value = pin,
                onValueChange = { pin = it.filter(Char::isDigit).take(4) },
                label = { Text(LocalPayrollStrings.current.stepUpPin) },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                enabled = !state.submitting,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
        }
        FieldError(form.formError)
        Button(
            onClick = {
                val entered = pin
                pin = ""
                viewModel.submitProfile(entered)
            },
            enabled = !state.submitting &&
                (!state.profileRequiresStepUp || pin.length == 4),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(
                if (state.submitting) LocalPayrollStrings.current.submitting
                else LocalPayrollStrings.current.submitProfileChange,
            )
        }
    }
}

@Composable
private fun ProfileField(
    label: String,
    value: String,
    field: String,
    error: String?,
    onFieldChange: (String, String) -> Unit,
) {
    Column {
        OutlinedTextField(
            value = value,
            onValueChange = { onFieldChange(field, it) },
            label = { Text("$label (${LocalPayrollStrings.current.leaveBlankSuffix})") },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        FieldError(error)
    }
}

@Composable
private fun maskTail(value: String?): String {
    if (value.isNullOrBlank()) return LocalPayrollStrings.current.notSet
    return "••••${value.takeLast(4)}"
}

@Composable
private fun ApprovalsScreen(
    state: SelfServiceUiState,
    viewModel: SelfServiceViewModel,
) {
    val strings = LocalPayrollStrings.current
    val selected = state.selectedRequest
    if (selected != null) {
        RequestDetailScreen(
            state = state,
            request = selected,
            viewModel = viewModel,
        )
        return
    }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            ChoiceRow(
                label = LocalPayrollStrings.current.statusLabel,
                options = listOf("" to strings.all) +
                    REQUEST_STATUSES.map { it to requestStatusLabel(it, LocalPayrollStrings.current) },
                selected = state.statusFilter.orEmpty(),
                onSelect = { viewModel.setStatusFilter(it.ifBlank { null }) },
            )
        }
        item {
            ChoiceRow(
                label = LocalPayrollStrings.current.typeLabel,
                options = listOf("" to strings.all) +
                    ALL_REQUEST_TYPES.map { it to requestTypeLabel(it, LocalPayrollStrings.current) },
                selected = state.typeFilter.orEmpty(),
                onSelect = { viewModel.setTypeFilter(it.ifBlank { null }) },
            )
        }
        item {
            OutlinedButton(
                onClick = viewModel::loadRequests,
                enabled = !state.loading,
                modifier = Modifier
                    .fillMaxWidth()
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.refreshRequests, role = Role.Button),
            ) {
                Text(strings.refreshRequests)
            }
        }
        if (state.requests.isEmpty()) {
            item {
                Text(
                    text = strings.noRequests,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier
                        .padding(vertical = 16.dp)
                        .payrollTalkBack(strings.noRequests, liveStatus = true),
                )
            }
        } else {
            items(state.requests, key = { it.id }) { request ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(text = request.summary, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = "${requestTypeLabel(request.type, LocalPayrollStrings.current)} · " +
                                requestStatusLabel(request.status, LocalPayrollStrings.current),
                        )
                        Text(
                            text = "${LocalPayrollStrings.current.versionPrefix} ${request.version}",
                            style = MaterialTheme.typography.bodySmall,
                        )
                        OutlinedButton(
                            onClick = { viewModel.openRequest(request) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .payrollButtonTarget()
                                .payrollTalkBack(strings.openRequest, role = Role.Button),
                        ) {
                            Text(strings.openRequest)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RequestDetailScreen(
    state: SelfServiceUiState,
    request: RequestView,
    viewModel: SelfServiceViewModel,
) {
    val strings = LocalPayrollStrings.current
    val decisionForm = state.decisionForm
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TextButton(
            onClick = viewModel::closeRequest,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(strings.back, role = Role.Button),
        ) {
            Text(strings.back)
        }
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(text = request.summary, fontWeight = FontWeight.SemiBold)
                Text(
                    text = "${requestTypeLabel(request.type, LocalPayrollStrings.current)} · " +
                        requestStatusLabel(request.status, LocalPayrollStrings.current),
                )
                Text(
                    text = "${LocalPayrollStrings.current.versionPrefix} ${request.version}",
                    style = MaterialTheme.typography.bodySmall,
                )
                request.details.forEach { (key, value) ->
                    val display = if (key.endsWith("Paise")) {
                        value.toLongOrNull()?.let { state.amountText(it) } ?: value
                    } else {
                        value
                    }
                    Text(
                        text = "${detailLabel(key, LocalPayrollStrings.current)}: $display",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                val receiptFileId = request.details["receiptFileId"]
                if (
                    !receiptFileId.isNullOrBlank() &&
                    receiptFileId != "null" &&
                    state.access.canViewFiles
                ) {
                    OutlinedButton(
                        onClick = { viewModel.loadDownloadUrl(receiptFileId) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Text(LocalPayrollStrings.current.openReceiptFile)
                    }
                }
            }
        }
        Text(text = LocalPayrollStrings.current.messagesLabel, fontWeight = FontWeight.SemiBold)
        if (request.messages.isEmpty()) {
            Text(
                text = LocalPayrollStrings.current.noMessagesYet,
                style = MaterialTheme.typography.bodyMedium,
            )
        } else {
            request.messages.forEach { message ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = message.authorName.ifBlank { LocalPayrollStrings.current.userFallback },
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Text(text = message.body)
                        if (message.createdAt.isNotBlank()) {
                            Text(
                                text = message.createdAt,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
        }
        OutlinedTextField(
            value = state.messageDraft,
            onValueChange = viewModel::updateMessageDraft,
            label = { Text(LocalPayrollStrings.current.addMessage) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        Button(
            onClick = viewModel::sendMessage,
            enabled = !state.submitting,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(LocalPayrollStrings.current.sendMessage)
        }
        if (request.status == "WAITING") {
            OutlinedTextField(
                value = state.cancelReason,
                onValueChange = viewModel::updateCancelReason,
                label = { Text(LocalPayrollStrings.current.cancellationReason) },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
            OutlinedButton(
                onClick = viewModel::cancelSelectedRequest,
                enabled = !state.submitting,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(LocalPayrollStrings.current.cancelRequest)
            }
        }
        if (state.access.canApprove && request.status == "WAITING") {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(text = LocalPayrollStrings.current.decisionHeading, fontWeight = FontWeight.SemiBold)
                    ChoiceRow(
                        label = LocalPayrollStrings.current.outcome,
                        options = DECISION_OPTIONS.map { it to decisionLabel(it, LocalPayrollStrings.current) },
                        selected = decisionForm.decision,
                        onSelect = { viewModel.updateDecisionField("decision", it) },
                    )
                    FieldError(decisionForm.errorFor("decision"))
                    OutlinedTextField(
                        value = decisionForm.comment,
                        onValueChange = {
                            viewModel.updateDecisionField("comment", it)
                        },
                        label = { Text(LocalPayrollStrings.current.commentLabel) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    )
                    FieldError(decisionForm.errorFor("comment"))
                    if (request.type == "EXPENSE") {
                        OutlinedTextField(
                            value = decisionForm.approvedAmount,
                            onValueChange = {
                                viewModel.updateDecisionField("approvedAmount", it)
                            },
                            label = { Text(LocalPayrollStrings.current.amountOptional) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Decimal,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp),
                        )
                        FieldError(decisionForm.errorFor("approvedAmount"))
                    }
                    FieldError(decisionForm.formError)
                    Button(
                        onClick = viewModel::submitDecision,
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Text(
                            if (state.submitting) LocalPayrollStrings.current.submitting
                            else LocalPayrollStrings.current.submitDecision,
                        )
                    }
                }
            }
        }
    }
}

private fun detailLabel(key: String, strings: PayrollStrings): String = when (key) {
    "leaveTypeId" -> strings.leaveType
    "leaveTypeName" -> strings.detailLeaveTypeName
    "fromDate" -> strings.detailFromDate
    "toDate" -> strings.detailToDate
    "requestedDays" -> strings.detailRequestedDays
    "reason" -> strings.detailReason
    "amountPaise" -> strings.detailClaimedAmount
    "approvedAmountPaise" -> strings.detailApprovedAmount
    "expenseDate" -> strings.detailExpenseDate
    "category" -> strings.categoryLabel
    "description" -> strings.detailDescription
    "receiptFileId" -> strings.detailReceiptFile
    "payoutChannel" -> strings.detailPayoutChannel
    "workDate" -> strings.detailWorkDate
    "message" -> strings.messageLabel
    "changedFields" -> strings.detailChangedFields
    "sensitive" -> strings.detailSensitiveChange
    "redacted" -> strings.detailRedacted
    "applied" -> strings.detailApplied
    "weekStart" -> strings.detailWeekStart
    "days" -> strings.detailDays
    else -> key
}

private fun attendanceStatusLabel(status: String, strings: PayrollStrings): String = when (status) {
    "PRESENT" -> strings.statusPresent
    "HALF_DAY" -> strings.statusHalfDay
    "WFH" -> strings.statusWfh
    "LEAVE" -> strings.statusLeave
    "ABSENT" -> strings.statusAbsent
    "HOLIDAY" -> strings.statusHoliday
    "WEEKLY_OFF" -> strings.statusWeeklyOff
    else -> status
}

private fun timesheetStatusLabel(status: String, strings: PayrollStrings): String = when (status) {
    "DRAFT" -> strings.statusDraft
    "SUBMITTED" -> strings.statusSubmitted
    "APPROVED" -> strings.statusApproved
    "RETURNED" -> strings.statusReturned
    "PRESENT" -> strings.statusPresent
    "HALF_DAY" -> strings.statusHalfDay
    "WFH" -> strings.statusWfh
    "LEAVE" -> strings.statusLeave
    "ABSENT" -> strings.statusAbsent
    "HOLIDAY" -> strings.statusHoliday
    "WEEKLY_OFF" -> strings.statusWeeklyOff
    else -> status
}

private fun requestStatusLabel(status: String, strings: PayrollStrings): String = when (status) {
    "WAITING" -> strings.statusWaiting
    "APPROVED" -> strings.statusApproved
    "RETURNED" -> strings.statusReturned
    "REJECTED" -> strings.statusRejected
    "ANSWERED" -> strings.statusAnswered
    "CANCELLED" -> strings.statusCancelled
    else -> status
}

private fun requestTypeLabel(type: String, strings: PayrollStrings): String = when (type) {
    "LEAVE" -> strings.typeLeave
    "EXPENSE" -> strings.typeExpense
    "TIMESHEET" -> strings.typeTimesheet
    "PAY_QUERY" -> strings.typePayQuery
    "ASK_PAYROLL_ADMIN" -> strings.typeAskAdmin
    "PROFILE_CHANGE" -> strings.typeProfileChange
    else -> type
}

private fun decisionLabel(decision: String, strings: PayrollStrings): String = when (decision) {
    "APPROVE" -> strings.decisionApprove
    "RETURN" -> strings.decisionReturn
    "REJECT" -> strings.decisionReject
    else -> decision
}

private fun categoryLabel(category: String, strings: PayrollStrings): String {
    val humanized = category.lowercase(Locale.ENGLISH)
        .split('_')
        .joinToString(" ") { part ->
            part.replaceFirstChar { char ->
                if (char.isLowerCase()) char.titlecase(Locale.ENGLISH) else char.toString()
            }
        }
    return if (strings.language.code == "hi") "${strings.categoryLabel}: $humanized" else humanized
}
