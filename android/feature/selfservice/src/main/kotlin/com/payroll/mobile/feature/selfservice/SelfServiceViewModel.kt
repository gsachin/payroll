package com.payroll.mobile.feature.selfservice

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import com.payroll.mobile.designsystem.PayrollDates

private val MONTH_PATTERN = Regex("^\\d{4}-(0[1-9]|1[0-2])$")
private val DATE_PATTERN = Regex("^\\d{4}-\\d{2}-\\d{2}$")

class SelfServiceViewModel(
    private val repository: SelfServiceRepository,
    private val actorId: String,
    private val todayProvider: () -> String = { LocalDate.now().toString() },
    private val monthProvider: () -> String = { YearMonth.now().toString() },
) : ViewModel() {
    val access: SelfServiceAccess = repository.access

    private val initialWeekStart = mondayFor(todayProvider()) ?: mondayOf(todayProvider())
    private val _uiState = MutableStateFlow(
        SelfServiceUiState(
            access = access,
            month = PayrollDates.formatMonth(monthProvider()),
            leaveForm = LeaveFormState(
                fromDate = todayProvider(),
                toDate = todayProvider(),
            ),
            expenseForm = ExpenseFormState(expenseDate = todayProvider()),
            payQueryForm = PayQueryFormState(category = "PAY", workDate = todayProvider()),
            askAdminForm = AskAdminFormState(category = "PAYROLL"),
            timesheetForm = TimesheetFormState(
                weekStart = initialWeekStart,
                days = weekDays(initialWeekStart),
            ),
        ),
    )
    val uiState: StateFlow<SelfServiceUiState> = _uiState.asStateFlow()

    fun signOut() {
        _uiState.value = _uiState.value.afterSignOut()
    }

    fun setAmountsVisible(visible: Boolean) {
        _uiState.value = _uiState.value.withAmountsVisible(visible)
    }

    fun toggleAmounts() {
        setAmountsVisible(!_uiState.value.amountsVisible)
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

    fun openSection(section: SelfServiceSection) {
        val current = _uiState.value
        if (!sectionAllowed(section)) {
            deny()
            return
        }
        val startsApprovals = section == SelfServiceSection.APPROVALS &&
            current.section != SelfServiceSection.APPROVALS
        _uiState.value = current.copy(
            section = section,
            statusFilter = if (startsApprovals) "WAITING" else current.statusFilter,
            typeFilter = if (startsApprovals) null else current.typeFilter,
            selectedRequest = null,
            decisionForm = DecisionFormState(),
            messageDraft = "",
            cancelReason = "",
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        loadSection(section)
    }

    fun refresh() {
        loadSection(_uiState.value.section)
    }

    private fun sectionAllowed(section: SelfServiceSection): Boolean = when (section) {
        SelfServiceSection.MY_ATTENDANCE -> access.canViewOwnAttendance
        SelfServiceSection.APPLY_LEAVE,
        SelfServiceSection.CLAIM_EXPENSE,
        SelfServiceSection.PAY_QUESTION,
        SelfServiceSection.ASK_ADMIN,
        SelfServiceSection.SEND_TIMESHEET,
        SelfServiceSection.MY_DETAILS,
        -> access.canSelfService
        SelfServiceSection.APPROVALS -> access.canViewRequests
    }

    private fun deny() {
        _uiState.value = _uiState.value.copy(
            loading = false,
            submitting = false,
            denied = true,
            errorMessage = "You do not have permission to perform this action.",
        )
    }

    private fun loadSection(section: SelfServiceSection) {
        if (!sectionAllowed(section)) {
            deny()
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
            )
            try {
                when (section) {
                    SelfServiceSection.MY_ATTENDANCE -> {
                        val month = PayrollDates.toIsoMonth(_uiState.value.month)
                        if (month == null) {
                            _uiState.value = _uiState.value.copy(
                                loading = false,
                                errorMessage = "Choose a month like Dec 2026.",
                            )
                            return@launch
                        }
                        val days = repository.loadMyAttendance(month)
                        _uiState.value = _uiState.value.copy(loading = false, attendanceDays = days)
                    }
                    SelfServiceSection.APPLY_LEAVE -> {
                        val types = repository.loadLeaveTypes()
                        val balances = repository.loadLeaveBalances()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            leaveTypes = types,
                            leaveBalances = balances,
                        )
                    }
                    SelfServiceSection.APPROVALS -> {
                        val requests = repository.listRequests(
                            status = _uiState.value.statusFilter,
                            type = _uiState.value.typeFilter,
                        )
                        _uiState.value = _uiState.value.copy(loading = false, requests = requests)
                    }
                    SelfServiceSection.CLAIM_EXPENSE,
                    SelfServiceSection.PAY_QUESTION,
                    SelfServiceSection.ASK_ADMIN,
                    SelfServiceSection.SEND_TIMESHEET,
                    SelfServiceSection.MY_DETAILS,
                    -> _uiState.value = _uiState.value.copy(loading = false)
                }
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun updateMonth(value: String) {
        _uiState.value = _uiState.value.copy(
            month = value,
            errorMessage = null,
            requestId = null,
        )
    }

    fun updateLeaveField(field: String, value: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            leaveForm = state.leaveForm.withValue(field, value).copy(
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateExpenseField(field: String, value: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            expenseForm = state.expenseForm.withValue(field, value).copy(
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updatePayQueryField(field: String, value: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            payQueryForm = state.payQueryForm.withValue(field, value).copy(
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateAskAdminField(field: String, value: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            askAdminForm = state.askAdminForm.withValue(field, value).copy(
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateProfileField(field: String, value: String) {
        val state = _uiState.value
        val updated = state.profileForm.withValue(field, value).copy(formError = null)
        _uiState.value = state.copy(
            profileForm = updated,
            profileRequiresStepUp = SENSITIVE_PROFILE_FIELDS.any {
                updated.valueFor(it).isNotBlank()
            },
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateTimesheetWeekStart(value: String) {
        val state = _uiState.value
        val monday = mondayFor(value)
        val days = when {
            monday == null -> emptyList()
            state.timesheet?.weekStart == monday -> state.timesheet.days
            else -> weekDays(monday)
        }
        _uiState.value = state.copy(
            timesheetForm = state.timesheetForm.copy(
                weekStart = value,
                days = days,
                fieldErrors = state.timesheetForm.fieldErrors - "weekStart",
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateTimesheetDayStatus(workDate: String, status: String) {
        if (status !in TIMESHEET_DAY_STATUSES) return
        val state = _uiState.value
        _uiState.value = state.copy(
            timesheetForm = state.timesheetForm.copy(
                days = state.timesheetForm.days.map { day ->
                    if (day.workDate == workDate) day.copy(status = status) else day
                },
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateTimesheetDayNote(workDate: String, note: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            timesheetForm = state.timesheetForm.copy(
                days = state.timesheetForm.days.map { day ->
                    if (day.workDate == workDate) day.copy(note = note.take(1000)) else day
                },
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateDecisionField(field: String, value: String) {
        val state = _uiState.value
        _uiState.value = state.copy(
            decisionForm = state.decisionForm.withValue(field, value).copy(
                formError = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateMessageDraft(value: String) {
        _uiState.value = _uiState.value.copy(
            messageDraft = value.take(4000),
            errorMessage = null,
            requestId = null,
        )
    }

    fun updateCancelReason(value: String) {
        _uiState.value = _uiState.value.copy(
            cancelReason = value.take(1000),
            errorMessage = null,
            requestId = null,
        )
    }

    fun onCameraPermissionDenied() {
        _uiState.value = _uiState.value.copy(
            receiptCapture = _uiState.value.receiptCapture.onCameraPermissionDenied(),
            errorMessage = null,
            requestId = null,
        )
    }

    fun onReceiptPicked(file: ReceiptFile) {
        _uiState.value = _uiState.value.copy(
            receiptCapture = _uiState.value.receiptCapture.onFilePicked(file),
            errorMessage = null,
            requestId = null,
        )
    }

    fun clearReceipt() {
        _uiState.value = _uiState.value.copy(
            receiptCapture = ReceiptCaptureState(),
            errorMessage = null,
            requestId = null,
        )
    }

    fun onReceiptReadError(message: String) {
        _uiState.value = _uiState.value.copy(
            errorMessage = message,
            requestId = null,
        )
    }

    fun submitLeave() {
        if (!access.canSelfService) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.leaveForm
        val errors = linkedMapOf<String, String>()
        val fromDate = PayrollDates.toIso(form.fromDate)
        val toDate = PayrollDates.toIso(form.toDate)
        if (form.leaveTypeId.isBlank()) errors["leaveTypeId"] = "Select a leave type."
        if (fromDate == null) {
            errors["fromDate"] = "Choose a valid date like 25 Dec 2026."
        }
        if (toDate == null) {
            errors["toDate"] = "Choose a valid date like 25 Dec 2026."
        }
        if (
            errors.isEmpty() &&
            toDate != null && fromDate != null && toDate < fromDate
        ) {
            errors["toDate"] = "To date must be on or after the from date."
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                leaveForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createLeaveRequest(
                    LeaveRequestInput(
                        leaveTypeId = form.leaveTypeId.trim(),
                        fromDate = fromDate ?: "",
                        toDate = toDate ?: "",
                        reason = form.reason.trim().ifEmpty { null },
                    ),
                )
                val today = todayProvider()
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    leaveForm = LeaveFormState(fromDate = today, toDate = today),
                    requests = listOf(created) +
                        _uiState.value.requests.filterNot { it.id == created.id },
                    selectedRequest = created,
                    savedMessage = "Leave request submitted (${created.status}).",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        leaveForm = current.leaveForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun submitExpense() {
        if (!access.canSelfService) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.expenseForm
        val file = state.receiptCapture.selectedFile
        val amountPaise = SelfServiceMoney.parseInrToPaise(form.amount)
        val errors = linkedMapOf<String, String>()
        if (amountPaise == null || amountPaise <= 0L) {
            errors["amount"] = "Enter a positive amount with up to 2 decimals."
        }
        val expenseDate = PayrollDates.toIso(form.expenseDate)
        if (expenseDate == null) {
            errors["expenseDate"] = "Choose a valid date like 25 Dec 2026."
        }
        if (form.category.isBlank()) errors["category"] = "Select a category."
        if (file == null) errors["receipt"] = "Attach a receipt to claim an expense."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                expenseForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createExpenseRequest(
                    input = ExpenseRequestInput(
                        amountPaise = amountPaise ?: 0L,
                        expenseDate = expenseDate ?: "",
                        category = form.category.trim(),
                        description = form.description.trim().ifEmpty { null },
                    ),
                    selectedFile = file,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    expenseForm = ExpenseFormState(expenseDate = todayProvider()),
                    receiptCapture = ReceiptCaptureState(),
                    requests = listOf(created) +
                        _uiState.value.requests.filterNot { it.id == created.id },
                    selectedRequest = created,
                    savedMessage = "Expense claim submitted (${created.status}).",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        expenseForm = current.expenseForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun submitPayQuery() {
        if (!access.canSelfService) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.payQueryForm
        val errors = linkedMapOf<String, String>()
        if (form.category.isBlank()) errors["category"] = "Select a category."
        val workDate = if (form.workDate.isBlank()) null else PayrollDates.toIso(form.workDate)
        if (form.workDate.isNotBlank() && workDate == null) {
            errors["workDate"] = "Choose a valid date like 25 Dec 2026."
        }
        if (form.message.isBlank()) errors["message"] = "Enter a message."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                payQueryForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createPayQuery(
                    PayQueryRequestInput(
                        category = form.category.trim(),
                        workDate = workDate,
                        message = form.message.trim(),
                    ),
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    payQueryForm = PayQueryFormState(
                        category = "PAY",
                        workDate = todayProvider(),
                    ),
                    requests = listOf(created) +
                        _uiState.value.requests.filterNot { it.id == created.id },
                    selectedRequest = created,
                    savedMessage = "Pay question submitted (${created.status}).",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        payQueryForm = current.payQueryForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun submitAskAdmin() {
        if (!access.canSelfService) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.askAdminForm
        val errors = linkedMapOf<String, String>()
        if (form.category.isBlank()) errors["category"] = "Select a category."
        if (form.message.isBlank()) errors["message"] = "Enter a message."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                askAdminForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createAskAdmin(
                    AskAdminRequestInput(
                        category = form.category.trim(),
                        message = form.message.trim(),
                    ),
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    askAdminForm = AskAdminFormState(category = "PAYROLL"),
                    requests = listOf(created) +
                        _uiState.value.requests.filterNot { it.id == created.id },
                    selectedRequest = created,
                    savedMessage = "Message to payroll admin submitted (${created.status}).",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        askAdminForm = current.askAdminForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun submitProfile(pin: String) {
        if (!access.canSelfService) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.profileForm
        val changes = form.completeChanges()
        if (changes.isEmpty()) {
            _uiState.value = state.copy(
                profileForm = form.copy(
                    fieldErrors = mapOf("fullName" to "Select at least one field to change."),
                    formError = "Select at least one profile field to change.",
                ),
                errorMessage = "Select at least one profile field to change.",
                requestId = null,
            )
            return
        }
        if (state.profileRequiresStepUp && pin.length != 4) {
            _uiState.value = state.copy(
                errorMessage = "Enter your 4-digit step-up PIN for sensitive changes.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val created = repository.createProfileChange(
                    input = ProfileChangeInput(changes = changes),
                    pin = pin.takeIf { it.isNotBlank() },
                    actorId = actorId,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    profileForm = ProfileFormState(),
                    profileRequiresStepUp = false,
                    requests = listOf(created) +
                        _uiState.value.requests.filterNot { it.id == created.id },
                    selectedRequest = created,
                    savedMessage = "Profile change submitted for approval. Nothing changed locally.",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        profileForm = current.profileForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                        profileRequiresStepUp = current.profileRequiresStepUp ||
                            error.code.startsWith("STEP_UP"),
                    )
                }
            }
        }
    }

    fun saveTimesheet(submit: Boolean) {
        if (!access.canEditTimesheet) {
            deny()
            return
        }
        val state = _uiState.value
        if (state.submitting) return
        val form = state.timesheetForm
        val weekStart = PayrollDates.toIso(form.weekStart) ?: form.weekStart.trim()
        val monday = mondayFor(weekStart)
        val errors = linkedMapOf<String, String>()
        if (monday == null) {
            errors["weekStart"] = "Choose a Monday, for example 28 Dec 2026."
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                timesheetForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        val days = form.days.ifEmpty { weekDays(monday.orEmpty()) }
        val existing = state.timesheet?.takeIf { it.weekStart == weekStart }
        val version = existing?.version ?: 0
        _uiState.value = state.copy(
            submitting = true,
            timesheetForm = form.copy(days = days),
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val saved = repository.saveTimesheet(
                    TimesheetInput(
                        weekStart = weekStart,
                        days = days,
                        submit = submit,
                        version = version,
                    ),
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    timesheet = saved,
                    timesheetForm = TimesheetFormState(
                        weekStart = saved.weekStart,
                        days = saved.days,
                    ),
                    savedMessage = if (submit) {
                        "Timesheet submitted (${saved.status})."
                    } else {
                        "Timesheet draft saved (${saved.status})."
                    },
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        timesheetForm = current.timesheetForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun setStatusFilter(status: String?) {
        if (!access.canViewRequests) {
            deny()
            return
        }
        _uiState.value = _uiState.value.copy(statusFilter = status)
        loadRequests()
    }

    fun setTypeFilter(type: String?) {
        if (!access.canViewRequests) {
            deny()
            return
        }
        _uiState.value = _uiState.value.copy(typeFilter = type)
        loadRequests()
    }

    fun loadRequests() {
        if (!access.canViewRequests) {
            deny()
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
            )
            try {
                val requests = repository.listRequests(
                    status = _uiState.value.statusFilter,
                    type = _uiState.value.typeFilter,
                )
                _uiState.value = _uiState.value.copy(loading = false, requests = requests)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun openRequestById(id: String) {
        if (!access.canViewRequests) {
            deny()
            return
        }
        val requestId = id.trim()
        if (requestId.isEmpty()) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Invalid request link.",
                requestId = null,
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            section = SelfServiceSection.APPROVALS,
            selectedRequest = null,
            decisionForm = DecisionFormState(),
            messageDraft = "",
            cancelReason = "",
            loading = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val detail = repository.getRequest(requestId)
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    selectedRequest = detail,
                    requests = _uiState.value.requests.map {
                        if (it.id == detail.id) detail else it
                    },
                )
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun openRequest(request: RequestView) {
        if (!access.canViewRequests) {
            deny()
            return
        }
        _uiState.value = _uiState.value.copy(
            selectedRequest = request,
            decisionForm = DecisionFormState(),
            messageDraft = "",
            cancelReason = "",
            loading = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val detail = repository.getRequest(request.id)
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    selectedRequest = detail,
                    requests = _uiState.value.requests.map {
                        if (it.id == detail.id) detail else it
                    },
                )
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun closeRequest() {
        _uiState.value = _uiState.value.copy(
            selectedRequest = null,
            decisionForm = DecisionFormState(),
            messageDraft = "",
            cancelReason = "",
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun sendMessage() {
        if (!access.canViewRequests) {
            deny()
            return
        }
        val state = _uiState.value
        val request = state.selectedRequest ?: return
        if (state.submitting) return
        val body = state.messageDraft.trim()
        if (body.isEmpty()) {
            _uiState.value = state.copy(
                errorMessage = "Enter a message.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val updated = repository.addMessage(request.id, body)
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRequest = updated,
                    requests = updateRequestList(updated),
                    messageDraft = "",
                    savedMessage = "Message sent.",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun cancelSelectedRequest() {
        if (!access.canViewRequests) {
            deny()
            return
        }
        val state = _uiState.value
        val request = state.selectedRequest ?: return
        if (state.submitting) return
        val reason = state.cancelReason.trim()
        if (reason.isEmpty()) {
            _uiState.value = state.copy(
                errorMessage = "Enter a reason to cancel this request.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val updated = repository.cancelRequest(
                    id = request.id,
                    reason = reason,
                    version = request.version,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRequest = updated,
                    requests = updateRequestList(updated),
                    cancelReason = "",
                    decisionForm = DecisionFormState(),
                    savedMessage = "Request cancelled.",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun submitDecision() {
        if (!access.canApprove) {
            deny()
            return
        }
        val state = _uiState.value
        val request = state.selectedRequest ?: return
        if (state.submitting) return
        val form = state.decisionForm
        val errors = linkedMapOf<String, String>()
        if (form.decision !in DECISION_OPTIONS) {
            errors["decision"] = "Select a valid decision."
        }
        if (
            form.decision in setOf("RETURN", "REJECT") &&
            form.comment.isBlank()
        ) {
            errors["comment"] = "A comment is required when returning or rejecting."
        }
        val approvedPaise = if (form.approvedAmount.isBlank()) {
            null
        } else {
            SelfServiceMoney.parseInrToPaise(form.approvedAmount)
        }
        if (form.approvedAmount.isNotBlank() && approvedPaise == null) {
            errors["approvedAmount"] = "Enter an amount with up to 2 decimals."
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                decisionForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
                errorMessage = "Check the highlighted fields.",
                requestId = null,
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            offline = false,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val updated = repository.decideRequest(
                    id = request.id,
                    input = DecisionInput(
                        decision = form.decision,
                        comment = form.comment.trim().ifEmpty { null },
                        approvedAmountPaise = approvedPaise,
                        version = request.version,
                    ),
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRequest = updated,
                    requests = updateRequestList(updated),
                    decisionForm = DecisionFormState(),
                    savedMessage = "Request ${updated.status.lowercase()}.",
                )
            } catch (error: ApiException) {
                handleActionError(error) { current ->
                    current.copy(
                        decisionForm = current.decisionForm.copy(
                            fieldErrors = fieldErrorsOf(error),
                            formError = error.message,
                        ),
                    )
                }
            }
        }
    }

    fun loadDownloadUrl(fileId: String) {
        if (!access.canViewFiles) {
            deny()
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                errorMessage = null,
                requestId = null,
                denied = false,
                offline = false,
            )
            try {
                val ticket = repository.createDownload(fileId)
                _uiState.value = _uiState.value.copy(downloadUrl = ticket.url)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    private fun updateRequestList(updated: RequestView): List<RequestView> {
        val current = _uiState.value.requests
        return if (current.any { it.id == updated.id }) {
            current.map { if (it.id == updated.id) updated else it }
        } else {
            listOf(updated) + current
        }
    }

    private fun fieldErrorsOf(error: ApiException): Map<String, String> =
        error.fields.associate { it.path.substringAfterLast('.') to it.message }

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

    private fun handleActionError(
        error: ApiException,
        update: (SelfServiceUiState) -> SelfServiceUiState = { it },
    ) {
        _uiState.value = update(_uiState.value).copy(
            loading = false,
            submitting = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = isOffline(error),
            savedMessage = null,
        )
    }

    private fun isOffline(error: ApiException): Boolean =
        error.code == "NETWORK_ERROR" || error.status == 0

    private fun mondayFor(value: String): String? {
        val text = PayrollDates.toIso(value) ?: value.trim()
        if (!DATE_PATTERN.matches(text)) return null
        return runCatching {
            val date = LocalDate.parse(text)
            if (date.dayOfWeek == DayOfWeek.MONDAY) text else null
        }.getOrNull()
    }

    private fun mondayOf(value: String): String {
        val text = PayrollDates.toIso(value) ?: value.trim()
        if (!DATE_PATTERN.matches(text)) return ""
        return runCatching {
            val date = LocalDate.parse(text)
            date.minusDays((date.dayOfWeek.value - 1).toLong()).toString()
        }.getOrDefault("")
    }

    private fun weekDays(weekStart: String): List<TimesheetDayEdit> {
        if (!DATE_PATTERN.matches(weekStart)) return emptyList()
        return runCatching {
            val monday = LocalDate.parse(weekStart)
            (0L..6L).map { offset ->
                TimesheetDayEdit(
                    workDate = monday.plusDays(offset).toString(),
                    status = "PRESENT",
                    note = "",
                )
            }
        }.getOrDefault(emptyList())
    }
}

class SelfServiceViewModelFactory(
    private val repository: SelfServiceRepository,
    private val actorId: String,
    private val todayProvider: () -> String = { LocalDate.now().toString() },
    private val monthProvider: () -> String = { YearMonth.now().toString() },
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T =
        SelfServiceViewModel(repository, actorId, todayProvider, monthProvider) as T
}
