package com.payroll.mobile.feature.billing

import android.content.Intent
import android.net.Uri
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack

@Composable
fun BillingRoute(
    viewModel: BillingViewModel,
    toolId: String? = null,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    LaunchedEffect(toolId, viewModel) {
        val section = when (toolId) {
            "create_invoice" -> BillingSection.PREVIEW
            "record_payment" -> BillingSection.RECORD_PAYMENT
            "invoices" -> BillingSection.LIST
            else -> BillingSection.LIST
        }
        viewModel.openSection(section)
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
    BillingShell(state = state, viewModel = viewModel, onBack = onBack)
}

@Composable
private fun BillingShell(
    state: BillingUiState,
    viewModel: BillingViewModel,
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
                    text = billingTitle(state, strings),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .weight(1f)
                        .payrollTalkBack(billingTitle(state, strings), heading = true),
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
            BillingTabs(state = state, onOpenSection = viewModel::openSection)
            BillingStatusBanner(state = state, onDismissError = viewModel::dismissError)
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
                    when {
                        state.section == BillingSection.DETAIL -> InvoiceDetailScreen(
                            state = state,
                            invoice = state.selectedInvoice,
                            payments = state.payments,
                            onDownload = viewModel::loadDownloadUrl,
                            onRecordPayment = viewModel::startRecordPayment,
                            onBackToList = { viewModel.openSection(BillingSection.LIST) },
                        )
                        state.section == BillingSection.PREVIEW &&
                            state.createdInvoice != null -> CreatedInvoiceResult(
                            state = state,
                            created = state.createdInvoice!!,
                            onDownload = viewModel::loadDownloadUrl,
                            onOpenInvoices = { viewModel.openSection(BillingSection.LIST) },
                        )
                        state.section == BillingSection.PREVIEW -> InvoicePreviewScreen(
                            state = state,
                            onFormChange = viewModel::updateInvoiceForm,
                            onPreview = viewModel::previewInvoice,
                            onGenerate = viewModel::createInvoice,
                            onOpenDuplicate = viewModel::openInvoiceById,
                        )
                        state.section == BillingSection.RECORD_PAYMENT &&
                            state.recordedPayment != null -> PaymentResult(
                            state = state,
                            payment = state.recordedPayment!!,
                            onDone = {
                                val invoiceId = state.paymentForm.invoiceId
                                if (invoiceId.isNotBlank()) {
                                    viewModel.openInvoiceById(invoiceId)
                                } else {
                                    viewModel.openSection(BillingSection.LIST)
                                }
                            },
                        )
                        state.section == BillingSection.RECORD_PAYMENT -> RecordPaymentSheet(
                            state = state,
                            onFieldChange = viewModel::updatePaymentForm,
                            onRecord = viewModel::recordPayment,
                            onLoadInvoices = viewModel::loadInvoices,
                        )
                        else -> InvoicesScreen(
                            state = state,
                            onStatusFilter = viewModel::setStatusFilter,
                            onClientFilter = viewModel::setClientFilter,
                            onProjectFilter = viewModel::setProjectFilter,
                            onRefresh = viewModel::refresh,
                            onOpenInvoice = viewModel::openInvoice,
                            onRecordPayment = { invoice ->
                                viewModel.startRecordPayment(invoice)
                            },
                        )
                    }
                }
            }
        }
    }
}

private fun billingTitle(state: BillingUiState, strings: PayrollStrings): String = when (state.section) {
    BillingSection.PREVIEW -> strings.createInvoice
    BillingSection.LIST -> strings.invoices
    BillingSection.DETAIL -> strings.invoiceDetail
    BillingSection.RECORD_PAYMENT -> strings.recordClientPayment
}

@Composable
private fun BillingTabs(
    state: BillingUiState,
    onOpenSection: (BillingSection) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val sections = buildList {
        if (state.access.canViewInvoices) add(BillingSection.LIST to strings.invoices)
        if (state.access.canCreateInvoice) add(BillingSection.PREVIEW to strings.createInvoice)
        if (state.access.canRecordPayment) add(BillingSection.RECORD_PAYMENT to strings.recordPayment)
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
private fun BillingStatusBanner(
    state: BillingUiState,
    onDismissError: () -> Unit,
) {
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
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(text, role = Role.RadioButton),
                    ) {
                        Text(text)
                    }
                } else {
                    OutlinedButton(
                        onClick = { onSelect(value) },
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(text, role = Role.RadioButton),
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
private fun InvoicePreviewScreen(
    state: BillingUiState,
    onFormChange: (String, String) -> Unit,
    onPreview: () -> Unit,
    onGenerate: (String) -> Unit,
    onOpenDuplicate: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val form = state.invoiceForm
    var pin by remember { mutableStateOf("") }
    val projectOptions = state.projects.map { it.id to it.name }
    val kindOptions = INVOICE_KINDS.map { it to kindLabel(it, strings) }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (state.projects.isEmpty()) {
            item { Text(strings.noProjects, style = MaterialTheme.typography.bodyMedium) }
        } else {
            item {
                ChoiceRow(
                    label = strings.projectLabel,
                    options = projectOptions,
                    selected = form.projectId,
                    onSelect = { onFormChange("projectId", it) },
                )
                FieldError(form.errorFor("projectId"))
            }
        }
        item {
            OutlinedTextField(
                value = form.month,
                onValueChange = { onFormChange("month", it) },
                label = { Text(strings.monthLabel) },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
            FieldError(form.errorFor("month"))
        }
        item {
            ChoiceRow(
                label = strings.invoiceKind,
                options = kindOptions,
                selected = form.kind,
                onSelect = { onFormChange("kind", it) },
            )
            FieldError(form.errorFor("kind"))
        }
        item {
            Button(
                onClick = onPreview,
                enabled = !state.loading,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(if (state.loading) strings.loadingPreview else strings.previewInvoice)
            }
        }
        val preview = state.preview
        if (preview != null) {
            item {
                InvoiceBreakdownCard(
                    state = state,
                    invoice = preview,
                    title = strings.serverPreview,
                )
            }
            if (preview.warnings.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        preview.warnings.forEach { warning ->
                            Text(
                                text = warning,
                                color = MaterialTheme.colorScheme.error,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
            item {
                Text(
                    text = strings.reviewAndGenerate,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = strings.totalsEditableNote,
                    style = MaterialTheme.typography.bodySmall,
                )
                BillingPinField(
                    value = pin,
                    onValueChange = { pin = it.filter(Char::isDigit).take(4) },
                    enabled = !state.submitting,
                )
                Button(
                    onClick = {
                        val entered = pin
                        pin = ""
                        onGenerate(entered)
                    },
                    enabled = !state.submitting && pin.length == 4,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(if (state.submitting) strings.generating else strings.generateInvoice)
                }
            }
        }
        val duplicateId = state.duplicateInvoiceId
        if (duplicateId != null) {
            item {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = strings.duplicateInvoiceWarning,
                            color = MaterialTheme.colorScheme.error,
                        )
                        Button(
                            onClick = { onOpenDuplicate(duplicateId) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp),
                        ) {
                            Text(strings.openExistingInvoice)
                        }
                    }
                }
            }
        }
        val formError = form.formError
        if (!formError.isNullOrBlank()) {
            item {
                Text(
                    text = formError,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun InvoiceBreakdownCard(
    state: BillingUiState,
    invoice: InvoiceView,
    title: String,
) {
    val strings = LocalPayrollStrings.current
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = title,
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.titleSmall,
            )
            if (!invoice.invoiceNumber.isNullOrBlank()) {
                Text("${strings.invoiceWord}: ${invoice.invoiceNumber}")
            }
            if (!invoice.status.isNullOrBlank()) {
                Text("${strings.statusLabel}: ${statusLabel(invoice.status, strings)}")
            }
            if (invoice.isOverdue) {
                Text(strings.overdueLabel, color = MaterialTheme.colorScheme.error)
            }
            if (!invoice.dueDate.isNullOrBlank()) {
                Text("${strings.dueDatePrefix}: ${invoice.dueDate}")
            }
            Text(
                text = strings.linesLabel,
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.bodySmall,
            )
            if (invoice.lines.isEmpty()) {
                Text(strings.noBillableLines, style = MaterialTheme.typography.bodySmall)
            } else {
                invoice.lines.forEach { line ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 2.dp),
                    ) {
                        Text("${line.workDate} · ${line.name} · ${line.kind}")
                        Text(
                            text = "${strings.dayFractionPrefix}: ${line.dayFraction} · ${strings.ratePrefix}: " +
                                "${state.amountText(line.billRatePaise)} · ${strings.allowanceLabel}: " +
                                "${state.amountText(line.allowancePaise)} · ${strings.lineTotalLabel}: " +
                                state.amountText(line.lineTotalPaise),
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
            BreakdownRow(strings.subtotal, state.amountText(invoice.subtotalPaise))
            BreakdownRow(strings.cgst, state.amountText(invoice.cgstPaise))
            BreakdownRow(strings.sgst, state.amountText(invoice.sgstPaise))
            BreakdownRow(strings.igst, state.amountText(invoice.igstPaise))
            BreakdownRow(strings.total, state.amountText(invoice.totalPaise))
            invoice.outstandingPaise?.let { outstanding ->
                BreakdownRow(strings.outstandingLabel, state.amountText(outstanding))
            }
        }
    }
}

@Composable
private fun BreakdownRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(text = label)
        Text(text = value, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun CreatedInvoiceResult(
    state: BillingUiState,
    created: InvoiceView,
    onDownload: (String) -> Unit,
    onOpenInvoices: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Text(
                text = strings.invoiceGenerated,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                text = "${strings.confirmedByServerPrefix}: ${created.invoiceNumber.orEmpty()}",
            )
        }
        item {
            InvoiceBreakdownCard(
                state = state,
                invoice = created,
                title = strings.createdInvoice,
            )
        }
        val fileId = created.fileId
        if (!fileId.isNullOrBlank()) {
            item {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = strings.invoicePdf,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = "${created.invoiceNumber.orEmpty()}.pdf",
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Button(
                            onClick = { onDownload(fileId) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp),
                        ) {
                            Text(strings.openSharePdf)
                        }
                    }
                }
            }
        }
        item {
            OutlinedButton(
                onClick = onOpenInvoices,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.viewInvoices)
            }
        }
    }
}

@Composable
private fun InvoicesScreen(
    state: BillingUiState,
    onStatusFilter: (String?) -> Unit,
    onClientFilter: (String?) -> Unit,
    onProjectFilter: (String?) -> Unit,
    onRefresh: () -> Unit,
    onOpenInvoice: (InvoiceView) -> Unit,
    onRecordPayment: (InvoiceView) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            ChoiceRow(
                label = strings.statusLabel,
                options = listOf("" to strings.all) + INVOICE_STATUSES.map { it to statusLabel(it, strings) },
                selected = state.filters.status.orEmpty(),
                onSelect = { onStatusFilter(it.ifBlank { null }) },
            )
        }
        if (state.clients.isNotEmpty()) {
            item {
                ChoiceRow(
                    label = strings.clientLabel,
                    options = listOf("" to strings.all) + state.clients.map { it.id to it.name },
                    selected = state.filters.clientId.orEmpty(),
                    onSelect = { onClientFilter(it.ifBlank { null }) },
                )
            }
        }
        if (state.projects.isNotEmpty()) {
            item {
                ChoiceRow(
                    label = strings.projectLabel,
                    options = listOf("" to strings.all) + state.projects.map { it.id to it.name },
                    selected = state.filters.projectId.orEmpty(),
                    onSelect = { onProjectFilter(it.ifBlank { null }) },
                )
            }
        }
        item {
            OutlinedButton(
                onClick = onRefresh,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.refreshInvoices)
            }
        }
        if (state.invoices.isEmpty()) {
            item {
                Text(
                    text = strings.noInvoicesFound,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(vertical = 16.dp),
                )
            }
        } else {
            items(state.invoices) { invoice ->
                InvoiceCard(
                    state = state,
                    invoice = invoice,
                    onOpen = { onOpenInvoice(invoice) },
                    onRecordPayment = if (
                        state.access.canRecordPayment &&
                        invoice.status != "VOID" &&
                        invoice.status != "PAID"
                    ) {
                        { onRecordPayment(invoice) }
                    } else {
                        null
                    },
                )
            }
        }
    }
}

@Composable
private fun InvoiceCard(
    state: BillingUiState,
    invoice: InvoiceView,
    onOpen: () -> Unit,
    onRecordPayment: (() -> Unit)?,
) {
    val strings = LocalPayrollStrings.current
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = invoice.invoiceNumber ?: strings.invoiceWord,
                fontWeight = FontWeight.SemiBold,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("${strings.statusLabel}: ${statusLabel(invoice.status, strings)}")
                if (invoice.isOverdue) {
                    Text(strings.overdueLabel, color = MaterialTheme.colorScheme.error)
                }
            }
            if (!invoice.dueDate.isNullOrBlank()) {
                Text("${strings.duePrefix}: ${invoice.dueDate}", style = MaterialTheme.typography.bodySmall)
            }
            BreakdownRow(strings.total, state.amountText(invoice.totalPaise))
            invoice.outstandingPaise?.let { outstanding ->
                BreakdownRow(strings.outstandingLabel, state.amountText(outstanding))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = onOpen,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.viewDetails)
                }
                if (onRecordPayment != null) {
                    Button(
                        onClick = onRecordPayment,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp),
                    ) {
                        Text(strings.recordPayment)
                    }
                }
            }
        }
    }
}

@Composable
private fun InvoiceDetailScreen(
    state: BillingUiState,
    invoice: InvoiceView?,
    payments: List<PaymentView>,
    onDownload: (String) -> Unit,
    onRecordPayment: (InvoiceView) -> Unit,
    onBackToList: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    if (invoice == null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = state.errorMessage ?: strings.invoiceNotAvailable,
                color = MaterialTheme.colorScheme.error,
            )
            OutlinedButton(
                onClick = onBackToList,
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(strings.backToInvoices)
            }
        }
        return
    }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            InvoiceBreakdownCard(
                state = state,
                invoice = invoice,
                title = "${strings.invoiceWord} ${invoice.invoiceNumber.orEmpty()}",
            )
        }
        val fileId = invoice.fileId
        if (!fileId.isNullOrBlank()) {
            item {
                Button(
                    onClick = { onDownload(fileId) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.openSharePdf)
                }
            }
        }
        if (
            state.access.canRecordPayment &&
            invoice.status != "VOID" &&
            invoice.status != "PAID"
        ) {
            item {
                Button(
                    onClick = { onRecordPayment(invoice) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.recordClientPayment)
                }
            }
        }
        item {
            Text(
                text = strings.paymentHistory,
                fontWeight = FontWeight.SemiBold,
            )
        }
        if (payments.isEmpty()) {
            item {
                Text(strings.noPayments, style = MaterialTheme.typography.bodyMedium)
            }
        } else {
            items(payments) { payment ->
                PaymentCard(state = state, payment = payment)
            }
        }
        item {
            OutlinedButton(
                onClick = onBackToList,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.backToInvoices)
            }
        }
    }
}

@Composable
private fun PaymentCard(
    state: BillingUiState,
    payment: PaymentView,
) {
    val strings = LocalPayrollStrings.current
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = "${payment.entryType} · ${payment.receivedOn}",
                fontWeight = FontWeight.SemiBold,
            )
            BreakdownRow(strings.amountLabel, state.amountText(payment.amountPaise))
            Text("${strings.methodField}: ${methodLabel(payment.method, strings)}")
            if (!payment.reference.isNullOrBlank()) {
                Text("${strings.referenceLabel}: ${payment.reference}")
            }
        }
    }
}

@Composable
private fun RecordPaymentSheet(
    state: BillingUiState,
    onFieldChange: (String, String) -> Unit,
    onRecord: (String) -> Unit,
    onLoadInvoices: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val form = state.paymentForm
    var pin by remember { mutableStateOf("") }
    val invoiceOptions = state.invoices.map { invoice ->
        invoice.id.orEmpty() to "${invoice.invoiceNumber ?: strings.invoiceWord} · ${statusLabel(invoice.status, strings)}"
    }
    val parsedPaise = BillingMoney.parseInrToPaise(form.amount)
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Text(
                text = strings.fillPaymentDetails,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        if (invoiceOptions.isEmpty()) {
            item {
                Text(strings.noInvoices, style = MaterialTheme.typography.bodyMedium)
                OutlinedButton(
                    onClick = onLoadInvoices,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    Text(strings.loadInvoices)
                }
            }
        } else {
            item {
                ChoiceRow(
                    label = strings.invoiceWord,
                    options = invoiceOptions,
                    selected = form.invoiceId,
                    onSelect = { onFieldChange("invoiceId", it) },
                )
                FieldError(form.errorFor("invoiceId"))
            }
        }
        item {
            OutlinedTextField(
                value = form.amount,
                onValueChange = { onFieldChange("amount", it) },
                label = { Text(strings.amountRupees) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
            FieldError(form.errorFor("amount"))
        }
        item {
            OutlinedTextField(
                value = form.receivedOn,
                onValueChange = { onFieldChange("receivedOn", it) },
                label = { Text(strings.dateReceived) },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
            FieldError(form.errorFor("receivedOn"))
        }
        item {
            ChoiceRow(
                label = strings.methodField,
                options = PAYMENT_METHODS.map { it to methodLabel(it, strings) },
                selected = form.method,
                onSelect = { onFieldChange("method", it) },
            )
            FieldError(form.errorFor("method"))
        }
        item {
            OutlinedTextField(
                value = form.reference,
                onValueChange = { onFieldChange("reference", it) },
                label = { Text(strings.bankReference) },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
            FieldError(form.errorFor("reference"))
        }
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = strings.reviewPayment,
                        fontWeight = FontWeight.SemiBold,
                    )
                    val selectedInvoice = state.invoices.firstOrNull { it.id == form.invoiceId }
                    Text("${strings.invoiceWord}: ${selectedInvoice?.invoiceNumber ?: form.invoiceId.ifBlank { "—" }}")
                    Text(
                        text = "${strings.amountPrefix}: " +
                            if (parsedPaise != null) state.amountText(parsedPaise) else form.amount.ifBlank { "—" },
                    )
                    Text("${strings.datePrefix}: ${form.receivedOn.ifBlank { "—" }}")
                    Text("${strings.methodField}: ${methodLabel(form.method, strings)}")
                    if (form.reference.isNotBlank()) {
                        Text("${strings.referenceLabel}: ${form.reference.trim()}")
                    }
                    Text(
                        text = strings.paymentAuditNote,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        val formError = form.formError
        if (!formError.isNullOrBlank()) {
            item {
                Text(
                    text = formError,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        item {
            BillingPinField(
                value = pin,
                onValueChange = { pin = it.filter(Char::isDigit).take(4) },
                enabled = !state.submitting,
            )
            Button(
                onClick = {
                    val entered = pin
                    pin = ""
                    onRecord(entered)
                },
                enabled = !state.submitting &&
                    pin.length == 4 &&
                    form.invoiceId.isNotBlank() &&
                    form.amount.isNotBlank() &&
                    form.receivedOn.isNotBlank(),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(if (state.submitting) strings.recording else strings.confirmRecordPayment)
            }
        }
    }
}

@Composable
private fun PaymentResult(
    state: BillingUiState,
    payment: PaymentView,
    onDone: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Text(
                text = strings.paymentRecorded,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(strings.confirmedByServer)
        }
        item {
            PaymentCard(state = state, payment = payment)
        }
        item {
            Text(
                text = strings.paymentAuditNote,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        item {
            Spacer(modifier = Modifier.height(8.dp))
            Button(
                onClick = onDone,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.doneLabel)
            }
        }
    }
}

@Composable
private fun BillingPinField(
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
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
    )
}

private fun statusLabel(status: String?, strings: PayrollStrings): String = when (status) {
    "GENERATED" -> strings.statusGenerated
    "PARTIALLY_PAID" -> strings.statusPartiallyPaid
    "PAID" -> strings.statusPaid
    "VOID" -> strings.statusVoid
    else -> status ?: "—"
}

private fun kindLabel(kind: String, strings: PayrollStrings): String = when (kind) {
    "REGULAR" -> strings.kindRegular
    "SUPPLEMENTARY" -> strings.kindSupplementary
    else -> kind
}

private fun methodLabel(method: String, strings: PayrollStrings): String = when (method) {
    "BANK_TRANSFER" -> strings.methodBankTransfer
    "UPI" -> strings.methodUpi
    "CHEQUE" -> strings.methodCheque
    "CASH" -> strings.methodCash
    "OTHER" -> strings.methodOther
    else -> method
}
