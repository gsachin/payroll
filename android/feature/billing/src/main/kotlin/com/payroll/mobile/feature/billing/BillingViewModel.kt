package com.payroll.mobile.feature.billing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.time.LocalDate
import java.time.YearMonth
import com.payroll.mobile.designsystem.PayrollDates

private val MONTH_PATTERN = Regex("^\\d{4}-(0[1-9]|1[0-2])$")
private val DATE_PATTERN = Regex("^\\d{4}-\\d{2}-\\d{2}$")

class BillingViewModel(
    private val repository: BillingRepository,
    private val todayProvider: () -> String = { LocalDate.now().toString() },
    private val monthProvider: () -> String = { YearMonth.now().toString() },
) : ViewModel() {
    val access: BillingAccess = repository.access

    private val _uiState = MutableStateFlow(
        BillingUiState(
            access = access,
            invoiceForm = InvoiceFormState(month = PayrollDates.formatMonth(monthProvider())),
            paymentForm = PaymentFormState(receivedOn = todayProvider()),
        ),
    )
    val uiState: StateFlow<BillingUiState> = _uiState.asStateFlow()

    fun setAmountsVisible(visible: Boolean) {
        _uiState.value = _uiState.value.withAmountsVisible(visible)
    }

    fun toggleAmounts() {
        setAmountsVisible(!_uiState.value.amountsVisible)
    }

    fun signOut() {
        _uiState.value = _uiState.value.afterSignOut()
    }

    fun dismissError() {
        _uiState.value = _uiState.value.copy(
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
        )
    }

    fun clearDownloadUrl() {
        _uiState.value = _uiState.value.copy(downloadUrl = null)
    }

    fun openSection(section: BillingSection) {
        _uiState.value = _uiState.value.copy(
            section = section,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            duplicateInvoiceId = null,
            offline = false,
            recordedPayment = null,
        )
        when (section) {
            BillingSection.PREVIEW -> {
                if (!access.canCreateInvoice) {
                    deny()
                    return
                }
                loadPickers()
            }
            BillingSection.LIST -> {
                if (!access.canViewInvoices) {
                    deny()
                    return
                }
                loadInvoices()
            }
            BillingSection.DETAIL -> {
                if (!access.canViewInvoices) {
                    deny()
                    return
                }
                val invoice = _uiState.value.selectedInvoice
                if (invoice != null) openInvoice(invoice) else loadInvoices()
            }
            BillingSection.RECORD_PAYMENT -> {
                if (!access.canRecordPayment) {
                    deny()
                    return
                }
                if (_uiState.value.invoices.isEmpty()) loadInvoices()
            }
        }
    }

    fun refresh() {
        when (_uiState.value.section) {
            BillingSection.PREVIEW -> {
                if (access.canCreateInvoice) loadPickers() else deny()
            }
            BillingSection.LIST -> {
                if (access.canViewInvoices) loadInvoices() else deny()
            }
            BillingSection.DETAIL -> {
                val invoice = _uiState.value.selectedInvoice
                if (invoice != null) openInvoice(invoice) else openSection(BillingSection.LIST)
            }
            BillingSection.RECORD_PAYMENT -> {
                if (access.canRecordPayment && _uiState.value.invoices.isEmpty()) {
                    loadInvoices()
                } else if (!access.canRecordPayment) {
                    deny()
                }
            }
        }
    }

    private fun deny() {
        _uiState.value = _uiState.value.copy(
            loading = false,
            submitting = false,
            denied = true,
            errorMessage = "You do not have permission to perform this action.",
        )
    }

    private fun loadPickers() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
            )
            try {
                val projects = repository.listProjects()
                val clients = repository.listClients()
                val currentForm = _uiState.value.invoiceForm
                val projectId = currentForm.projectId.ifBlank {
                    projects.firstOrNull()?.id.orEmpty()
                }
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    projects = projects,
                    clients = clients,
                    invoiceForm = currentForm.copy(projectId = projectId),
                )
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun updateInvoiceForm(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            invoiceForm = _uiState.value.invoiceForm.withValue(field, value),
            preview = null,
            createdInvoice = null,
            duplicateInvoiceId = null,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun previewInvoice() {
        if (!access.canCreateInvoice) {
            deny()
            return
        }
        val current = _uiState.value
        val form = current.invoiceForm
        val errors = mutableMapOf<String, String>()
        if (form.projectId.isBlank()) errors["projectId"] = "Select a project."
        val isoMonth = PayrollDates.toIsoMonth(form.month)
        if (isoMonth == null) {
            errors["month"] = "Choose a month like Dec 2026."
        }
        if (form.kind !in INVOICE_KINDS) errors["kind"] = "Select an invoice kind."
        if (errors.isNotEmpty()) {
            _uiState.value = current.copy(
                invoiceForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                    requestId = null,
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
                savedMessage = null,
                duplicateInvoiceId = null,
                createdInvoice = null,
                preview = null,
            )
            try {
                val preview = repository.previewInvoice(
                    projectId = form.projectId.trim(),
                    month = PayrollDates.toIsoMonth(form.month) ?: form.month.trim(),
                    kind = form.kind,
                )
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    preview = preview,
                    invoiceForm = _uiState.value.invoiceForm.copy(
                        fieldErrors = emptyMap(),
                        formError = null,
                        requestId = null,
                    ),
                )
            } catch (error: ApiException) {
                handleInvoiceFormError(error)
            }
        }
    }

    fun createInvoice(pin: String) {
        if (!access.canCreateInvoice) {
            deny()
            return
        }
        val current = _uiState.value
        if (current.submitting) return
        val form = current.invoiceForm
        if (current.preview == null) {
            _uiState.value = current.copy(
                invoiceForm = form.copy(
                    formError = "Load preview before generating the invoice.",
                ),
                errorMessage = "Load preview before generating the invoice.",
            )
            return
        }
        _uiState.value = current.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
            duplicateInvoiceId = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createInvoice(
                    projectId = form.projectId.trim(),
                    month = PayrollDates.toIsoMonth(form.month) ?: form.month.trim(),
                    kind = form.kind,
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    createdInvoice = created,
                    savedMessage = "Invoice ${created.invoiceNumber.orEmpty()} generated.",
                    invoiceForm = _uiState.value.invoiceForm.copy(
                        fieldErrors = emptyMap(),
                        formError = null,
                        requestId = null,
                    ),
                )
            } catch (error: ApiException) {
                handleInvoiceFormError(error)
            }
        }
    }

    private fun handleInvoiceFormError(error: ApiException) {
        val fieldErrors = error.fields.associate {
            it.path.substringAfterLast('.') to it.message
        }
        val duplicateId = if (error.code == "DUPLICATE") {
            (error.details?.get("invoiceId") as? JsonPrimitive)?.contentOrNull
        } else {
            null
        }
        _uiState.value = _uiState.value.copy(
            loading = false,
            submitting = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = isOffline(error),
            duplicateInvoiceId = duplicateId,
            invoiceForm = _uiState.value.invoiceForm.copy(
                fieldErrors = fieldErrors,
                formError = error.message,
                requestId = error.requestId,
            ),
        )
    }

    fun setStatusFilter(status: String?) {
        _uiState.value = _uiState.value.copy(
            filters = _uiState.value.filters.copy(status = status),
        )
        loadInvoices()
    }

    fun setClientFilter(clientId: String?) {
        _uiState.value = _uiState.value.copy(
            filters = _uiState.value.filters.copy(clientId = clientId),
        )
        loadInvoices()
    }

    fun setProjectFilter(projectId: String?) {
        _uiState.value = _uiState.value.copy(
            filters = _uiState.value.filters.copy(projectId = projectId),
        )
        loadInvoices()
    }

    fun loadInvoices() {
        if (!access.canViewInvoices) {
            deny()
            return
        }
        val filters = _uiState.value.filters
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
            )
            try {
                val invoices = repository.listInvoices(
                    status = filters.status,
                    clientId = filters.clientId,
                    projectId = filters.projectId,
                )
                var projects = _uiState.value.projects
                var clients = _uiState.value.clients
                if (projects.isEmpty()) {
                    projects = runCatching { repository.listProjects() }.getOrDefault(projects)
                }
                if (clients.isEmpty()) {
                    clients = runCatching { repository.listClients() }.getOrDefault(clients)
                }
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    invoices = invoices,
                    projects = projects,
                    clients = clients,
                )
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun openInvoice(invoice: InvoiceView) {
        if (!access.canViewInvoices) {
            deny()
            return
        }
        val id = invoice.id
        if (id == null) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Invoice identifier is missing.",
                requestId = null,
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            section = BillingSection.DETAIL,
            selectedInvoice = invoice,
            loading = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
            recordedPayment = null,
        )
        loadInvoiceDetail(id)
    }

    fun openInvoiceById(id: String) {
        if (!access.canViewInvoices) {
            deny()
            return
        }
        _uiState.value = _uiState.value.copy(
            section = BillingSection.DETAIL,
            selectedInvoice = null,
            loading = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
            recordedPayment = null,
        )
        loadInvoiceDetail(id)
    }

    private fun loadInvoiceDetail(id: String) {
        viewModelScope.launch {
            try {
                val detail = repository.getInvoice(id)
                val payments = repository.listPayments(id)
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    selectedInvoice = detail,
                    payments = payments,
                )
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun startRecordPayment(invoice: InvoiceView? = null) {
        if (!access.canRecordPayment) {
            deny()
            return
        }
        val current = _uiState.value
        val selected = invoice ?: current.selectedInvoice
        _uiState.value = current.copy(
            section = BillingSection.RECORD_PAYMENT,
            selectedInvoice = selected,
            recordedPayment = null,
            savedMessage = null,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            duplicateInvoiceId = null,
            paymentForm = PaymentFormState(
                invoiceId = selected?.id.orEmpty(),
                receivedOn = todayProvider(),
                method = current.paymentForm.method.ifBlank { "BANK_TRANSFER" },
            ),
        )
        if (current.invoices.isEmpty()) loadInvoices()
    }

    fun updatePaymentForm(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            paymentForm = _uiState.value.paymentForm.withValue(field, value),
            recordedPayment = null,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun recordPayment(pin: String) {
        if (!access.canRecordPayment) {
            deny()
            return
        }
        val current = _uiState.value
        if (current.submitting) return
        val form = current.paymentForm
        val errors = mutableMapOf<String, String>()
        if (form.invoiceId.isBlank()) errors["invoiceId"] = "Select an invoice."
        val amountPaise = BillingMoney.parseInrToPaise(form.amount)
        if (amountPaise == null || amountPaise <= 0L) {
            errors["amount"] = "Enter a positive amount."
        }
        val receivedOn = PayrollDates.toIso(form.receivedOn)
        if (receivedOn == null) {
            errors["receivedOn"] = "Choose a valid date like 25 Dec 2026."
        }
        if (form.method !in PAYMENT_METHODS) {
            errors["method"] = "Select a payment method."
        }
        if (errors.isNotEmpty()) {
            _uiState.value = current.copy(
                paymentForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                    requestId = null,
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        val reference = form.reference.trim().ifEmpty { null }
        _uiState.value = current.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val payment = repository.recordPayment(
                    invoiceId = form.invoiceId.trim(),
                    amountPaise = amountPaise!!,
                    receivedOn = receivedOn ?: "",
                    method = form.method,
                    reference = reference,
                    pin = pin,
                )
                val refreshed = runCatching {
                    val detail = repository.getInvoice(form.invoiceId.trim())
                    val payments = repository.listPayments(form.invoiceId.trim())
                    detail to payments
                }.getOrNull()
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    recordedPayment = payment,
                    savedMessage =
                        "Payment recorded. Audit notice: payment entries cannot be edited or deleted.",
                    selectedInvoice = refreshed?.first ?: _uiState.value.selectedInvoice,
                    payments = refreshed?.second ?: _uiState.value.payments,
                    paymentForm = _uiState.value.paymentForm.copy(
                        fieldErrors = emptyMap(),
                        formError = null,
                        requestId = null,
                    ),
                )
            } catch (error: ApiException) {
                handlePaymentFormError(error)
            }
        }
    }

    private fun handlePaymentFormError(error: ApiException) {
        val fieldErrors = error.fields.associate {
            it.path.substringAfterLast('.') to it.message
        }
        _uiState.value = _uiState.value.copy(
            loading = false,
            submitting = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = isOffline(error),
            paymentForm = _uiState.value.paymentForm.copy(
                fieldErrors = fieldErrors,
                formError = error.message,
                requestId = error.requestId,
            ),
        )
    }

    fun loadDownloadUrl(fileId: String) {
        if (!access.canViewInvoices) {
            deny()
            return
        }
        viewModelScope.launch {
            try {
                val ticket = repository.createDownload(fileId)
                _uiState.value = _uiState.value.copy(downloadUrl = ticket.url)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    private fun handleLoadError(error: ApiException) {
        _uiState.value = _uiState.value.copy(
            loading = false,
            submitting = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = isOffline(error),
        )
    }

    private fun isOffline(error: ApiException): Boolean =
        error.code == "NETWORK_ERROR" || error.status == 0
}

class BillingViewModelFactory(
    private val repository: BillingRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T =
        BillingViewModel(repository) as T
}
