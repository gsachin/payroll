package com.payroll.mobile.feature.payroll

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.YearMonth
import com.payroll.mobile.designsystem.PayrollDates

class PayrollViewModel(
    private val repository: PayrollRepository,
    private val todayProvider: () -> String = { LocalDate.now().toString() },
    private val monthProvider: () -> String = { YearMonth.now().toString() },
) : ViewModel() {
    val access: PayrollAccess = repository.access

    private val _uiState = MutableStateFlow(
        PayrollUiState(
            access = access,
            month = PayrollDates.formatMonth(monthProvider()),
            advanceForm = AdvanceFormState(givenOn = todayProvider()),
            payForm = PayFormState(paidOn = todayProvider()),
            settlementPayForm = PayFormState(paidOn = todayProvider()),
            exitForm = ExitFormState(),
        ),
    )
    val uiState: StateFlow<PayrollUiState> = _uiState.asStateFlow()

    fun setAmountsVisible(visible: Boolean) {
        _uiState.value = _uiState.value.withAmountsVisible(visible)
    }

    fun toggleAmounts() {
        setAmountsVisible(!_uiState.value.amountsVisible)
    }

    fun signOut() {
        _uiState.value = _uiState.value.afterSignOut()
    }

    fun openSection(section: PayrollSection) {
        _uiState.value = _uiState.value.copy(
            section = section,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
            offline = false,
        )
        if (!sectionAllowed(section)) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
            return
        }
        loadSection(section)
    }

    private fun sectionAllowed(section: PayrollSection): Boolean = when (section) {
        PayrollSection.PAYROLL_SUMMARY -> access.canViewPayroll || access.canViewOwnPayslips
        PayrollSection.PAY_RUN -> access.canViewPayroll
        PayrollSection.GIVE_ADVANCE -> access.canGiveAdvance
        PayrollSection.MY_ADVANCES -> access.canViewOwnAdvances
        PayrollSection.MY_PAYSLIP -> access.canViewOwnPayslips
        PayrollSection.EXIT_SETTLEMENT -> access.canManageSettlement
    }

    fun refresh() {
        loadSection(_uiState.value.section)
    }

    private fun loadSection(section: PayrollSection) {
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
                    PayrollSection.PAYROLL_SUMMARY -> {
                        val month = PayrollDates.toIsoMonth(_uiState.value.month)
                        if (month == null) {
                            _uiState.value = _uiState.value.copy(
                                loading = false,
                                errorMessage = "Choose a month like Dec 2026.",
                            )
                            return@launch
                        }
                        val lines = repository.getPayrollSummary(month, _uiState.value.projectId)
                        _uiState.value = _uiState.value.copy(loading = false, summary = lines)
                    }
                    PayrollSection.PAY_RUN -> {
                        val runs = repository.listPayRuns()
                        val selected = runs.firstOrNull()?.let { repository.getPayRun(it.id) } ?: runs.firstOrNull()
                        val adjustments = repository.listAdjustments()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            payRuns = runs,
                            selectedRun = selected,
                            adjustments = adjustments,
                        )
                    }
                    PayrollSection.GIVE_ADVANCE -> {
                        val advances = repository.listAdvances()
                        _uiState.value = _uiState.value.copy(loading = false, advances = advances)
                    }
                    PayrollSection.MY_ADVANCES -> {
                        val mine = repository.listMyAdvances()
                        val all = if (access.canManageAdvances) repository.listAdvances() else emptyList()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            myAdvances = mine,
                            advances = all,
                        )
                    }
                    PayrollSection.MY_PAYSLIP -> {
                        val payslips = repository.listMyPayslips()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            myPayslips = payslips,
                            selectedPayslip = payslips.firstOrNull(),
                        )
                    }
                    PayrollSection.EXIT_SETTLEMENT -> {
                        _uiState.value = _uiState.value.copy(loading = false)
                    }
                }
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun updateMonth(value: String) {
        _uiState.value = _uiState.value.copy(month = value)
    }

    fun updateProjectId(value: String?) {
        _uiState.value = _uiState.value.copy(projectId = value)
    }

    fun loadSummary() {
        loadSection(PayrollSection.PAYROLL_SUMMARY)
    }

    fun selectPayRun(id: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
                conflictCurrent = null,
                savedMessage = null,
            )
            try {
                val run = repository.getPayRun(id)
                _uiState.value = _uiState.value.copy(loading = false, selectedRun = run)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun draftPayRun(periodStart: String, periodEnd: String) {
        val state = _uiState.value
        if (state.submitting) return
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val run = repository.draftPayRun(periodStart, periodEnd)
                val runs = _uiState.value.payRuns.filterNot { it.id == run.id } + run
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRun = run,
                    payRuns = runs,
                    savedMessage = "Pay run drafted on the server.",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun lockPayRun(acknowledgeUnmarked: Boolean, pin: String) {
        val run = _uiState.value.selectedRun ?: return
        if (_uiState.value.submitting) return
        _uiState.value = _uiState.value.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val locked = repository.lockPayRun(
                    id = run.id,
                    version = run.version,
                    acknowledgeUnmarked = acknowledgeUnmarked,
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRun = locked,
                    payRuns = _uiState.value.payRuns.map { if (it.id == locked.id) locked else it },
                    savedMessage = "Pay run locked (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun voidPayRun(reason: String, pin: String) {
        val run = _uiState.value.selectedRun ?: return
        if (_uiState.value.submitting) return
        if (reason.isBlank()) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Enter a reason before voiding the pay run.",
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val voided = repository.voidPayRun(
                    id = run.id,
                    reason = reason.trim(),
                    version = run.version,
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedRun = voided,
                    payRuns = _uiState.value.payRuns.map { if (it.id == voided.id) voided else it },
                    savedMessage = "Pay run voided (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun reviewPayLine(line: PayLineView) {
        if (!access.canMarkPaid || access.readOnly) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            reviewLine = line,
            payForm = _uiState.value.payForm.copy(
                fieldErrors = emptyMap(),
                formError = null,
                requestId = null,
            ),
            errorMessage = null,
            requestId = null,
            savedMessage = null,
            conflictCurrent = null,
        )
    }

    fun cancelPayReview() {
        _uiState.value = _uiState.value.copy(reviewLine = null)
    }

    fun updatePayField(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            payForm = _uiState.value.payForm.withValue(field, value).copy(
                formError = null,
                requestId = null,
            ),
            errorMessage = null,
            requestId = null,
        )
    }

    fun confirmPayLine(pin: String) {
        val state = _uiState.value
        val line = state.reviewLine ?: return
        if (state.paying) return
        val form = state.payForm
        val errors = linkedMapOf<String, String>()
        val paidOn = PayrollDates.toIso(form.paidOn)
        val reference = form.reference.trim()
        if (paidOn == null) errors["paidOn"] = "Choose a valid date like 25 Dec 2026."
        if (reference.isBlank()) errors["reference"] = "Reference is required."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                payForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
            )
            return
        }
        _uiState.value = state.copy(
            paying = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
            offline = false,
            payForm = form.copy(fieldErrors = emptyMap(), formError = null, requestId = null),
        )
        viewModelScope.launch {
            try {
                val paid = repository.payLine(
                    id = line.id,
                    paidOn = paidOn ?: "",
                    reference = reference,
                    version = line.version,
                    pin = pin,
                )
                val current = _uiState.value
                val updatedRun = current.selectedRun?.let { run ->
                    run.copy(lines = run.lines.map { if (it.id == paid.id) paid else it })
                }
                _uiState.value = current.copy(
                    paying = false,
                    reviewLine = null,
                    selectedRun = updatedRun,
                    summary = current.summary.map { if (it.id == paid.id) paid else it },
                    myPayslips = current.myPayslips.map { if (it.id == paid.id) paid else it },
                    payForm = PayFormState(paidOn = paidOn ?: ""),
                    savedMessage = "Payment recorded (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error, payFormKey = true)
            }
        }
    }

    fun reversePayLine(lineId: String, reason: String, version: Int, pin: String) {
        if (_uiState.value.submitting) return
        if (reason.isBlank()) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Enter a reason before reversing the payment.",
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val reversed = repository.reversePayLine(
                    id = lineId,
                    reason = reason.trim(),
                    version = version,
                    pin = pin,
                )
                val current = _uiState.value
                val updatedRun = current.selectedRun?.let { run ->
                    run.copy(lines = run.lines.map { if (it.id == reversed.id) reversed else it })
                }
                _uiState.value = current.copy(
                    submitting = false,
                    selectedRun = updatedRun,
                    summary = current.summary.map { if (it.id == reversed.id) reversed else it },
                    savedMessage = "Payment reversed (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun updateAdvanceField(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            advanceForm = _uiState.value.advanceForm.withValue(field, value).copy(
                formError = null,
                requestId = null,
            ),
            errorMessage = null,
            requestId = null,
        )
    }

    fun submitGiveAdvance(pin: String) {
        val state = _uiState.value
        if (state.submitting) return
        val form = state.advanceForm
        val errors = linkedMapOf<String, String>()
        val employeeId = form.employeeId.trim()
        val amount = PayrollMoney.parseInrToPaise(form.amount)
        val givenOn = PayrollDates.toIso(form.givenOn)
        if (employeeId.isBlank()) errors["employeeId"] = "Employee ID is required."
        if (amount == null || amount <= 0L) errors["amount"] = "Enter a positive rupee amount with up to 2 decimals."
        if (givenOn == null) errors["givenOn"] = "Choose a valid date like 25 Dec 2026."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                advanceForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
            advanceForm = form.copy(fieldErrors = emptyMap(), formError = null, requestId = null),
        )
        viewModelScope.launch {
            try {
                val created = repository.giveAdvance(
                    input = GiveAdvanceInput(
                        employeeIds = listOf(employeeId),
                        amountPaise = amount ?: 0L,
                        givenOn = givenOn ?: "",
                        clientId = null,
                        projectId = state.projectId,
                        note = form.note.trim().takeIf { it.isNotBlank() },
                    ),
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    advances = created,
                    resultingAdvances = created,
                    advanceForm = AdvanceFormState(givenOn = todayProvider()),
                    savedMessage = "Advance recorded (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error, advanceFormKey = true)
            }
        }
    }

    fun adjustAdvance(advanceId: String, deltaInput: String, note: String, pin: String) {
        val state = _uiState.value
        if (state.submitting) return
        val delta = PayrollMoney.parseInrToPaise(deltaInput)
        val errors = linkedMapOf<String, String>()
        if (delta == null || delta == 0L) errors["delta"] = "Enter a non-zero rupee amount."
        if (note.isBlank()) errors["note"] = "Note is required."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                advanceForm = state.advanceForm.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val adjusted = repository.adjustAdvance(
                    id = advanceId,
                    deltaPaise = delta ?: 0L,
                    note = note.trim(),
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    advances = _uiState.value.advances.map { if (it.id == adjusted.id) adjusted else it },
                    resultingAdvances = listOf(adjusted),
                    savedMessage = "Advance adjusted (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error, advanceFormKey = true)
            }
        }
    }

    fun openPayslip(id: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(loading = true, errorMessage = null, requestId = null)
            try {
                val payslip = repository.getMyPayslip(id)
                _uiState.value = _uiState.value.copy(loading = false, selectedPayslip = payslip)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun updateExitField(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            exitForm = _uiState.value.exitForm.withValue(field, value).copy(
                formError = null,
                requestId = null,
            ),
            errorMessage = null,
            requestId = null,
        )
    }

    fun submitExit(pin: String) {
        val state = _uiState.value
        if (state.submitting) return
        val form = state.exitForm
        val errors = linkedMapOf<String, String>()
        val employeeId = form.employeeId.trim()
        val lastWorkingDate = PayrollDates.toIso(form.lastWorkingDate)
        if (employeeId.isBlank()) errors["employeeId"] = "Employee ID is required."
        if (lastWorkingDate == null) {
            errors["lastWorkingDate"] = "Choose a valid date like 25 Dec 2026."
        }
        if (form.reason !in EXIT_REASONS) errors["reason"] = "Choose a valid reason."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                exitForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
            exitForm = form.copy(fieldErrors = emptyMap(), formError = null, requestId = null),
        )
        viewModelScope.launch {
            try {
                val settlement = repository.exitPerson(
                    id = employeeId,
                    input = ExitInput(
                        lastWorkingDate = lastWorkingDate ?: "",
                        reason = form.reason,
                        note = form.note.trim().takeIf { it.isNotBlank() },
                    ),
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedSettlement = settlement,
                    savedMessage = "Exit recorded. Settlement prepared by the server.",
                )
            } catch (error: ApiException) {
                handleActionError(error, exitFormKey = true)
            }
        }
    }

    fun openSettlement(id: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(loading = true, errorMessage = null, requestId = null)
            try {
                val settlement = repository.getSettlement(id)
                _uiState.value = _uiState.value.copy(loading = false, selectedSettlement = settlement)
            } catch (error: ApiException) {
                handleLoadError(error)
            }
        }
    }

    fun finaliseSettlement(reason: String, pin: String) {
        val state = _uiState.value
        val settlement = state.selectedSettlement ?: return
        if (state.submitting) return
        if (reason.isBlank()) {
            _uiState.value = state.copy(errorMessage = "Enter a reason before finalising the settlement.")
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        viewModelScope.launch {
            try {
                val finalised = repository.finaliseSettlement(
                    id = settlement.id,
                    reason = reason.trim(),
                    version = settlement.version,
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    selectedSettlement = finalised,
                    savedMessage = "Settlement finalised (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error)
            }
        }
    }

    fun updateSettlementPayField(field: String, value: String) {
        _uiState.value = _uiState.value.copy(
            settlementPayForm = _uiState.value.settlementPayForm.withValue(field, value).copy(
                formError = null,
                requestId = null,
            ),
            errorMessage = null,
            requestId = null,
        )
    }

    fun confirmPaySettlement(pin: String) {
        val state = _uiState.value
        val settlement = state.selectedSettlement ?: return
        if (state.paying) return
        val form = state.settlementPayForm
        val errors = linkedMapOf<String, String>()
        val paidOn = PayrollDates.toIso(form.paidOn)
        val reference = form.reference.trim()
        if (paidOn == null) errors["paidOn"] = "Choose a valid date like 25 Dec 2026."
        if (reference.isBlank()) errors["reference"] = "Reference is required."
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                settlementPayForm = form.copy(
                    fieldErrors = errors,
                    formError = "Check the highlighted fields.",
                ),
            )
            return
        }
        _uiState.value = state.copy(
            paying = true,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
            offline = false,
            settlementPayForm = form.copy(fieldErrors = emptyMap(), formError = null, requestId = null),
        )
        viewModelScope.launch {
            try {
                val paid = repository.paySettlement(
                    id = settlement.id,
                    paidOn = paidOn ?: "",
                    reference = reference,
                    version = settlement.version,
                    pin = pin,
                )
                _uiState.value = _uiState.value.copy(
                    paying = false,
                    selectedSettlement = paid,
                    settlementPayForm = PayFormState(paidOn = paidOn ?: ""),
                    savedMessage = "Settlement payment recorded (server-confirmed).",
                )
            } catch (error: ApiException) {
                handleActionError(error, settlementPayFormKey = true)
            }
        }
    }

    private fun handleLoadError(error: ApiException) {
        _uiState.value = _uiState.value.copy(
            loading = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = error.code == "NETWORK_ERROR",
        )
    }

    private fun handleActionError(
        error: ApiException,
        payFormKey: Boolean = false,
        advanceFormKey: Boolean = false,
        exitFormKey: Boolean = false,
        settlementPayFormKey: Boolean = false,
    ) {
        val current = _uiState.value
        val message = when (error.code) {
            "STEP_UP_REQUIRED" -> "Confirm your identity with your PIN to continue."
            "VERSION_CONFLICT" -> "This record changed on the server. Review the current values and try again."
            "NETWORK_ERROR" -> "Result unknown, checking. Retry with the same request."
            else -> error.message
        }
        val fieldErrors = error.fields.associate { it.path to it.message }
        val conflictCurrent = if (error.code == "VERSION_CONFLICT") {
            "Current version on the server differs from the one on screen."
        } else {
            null
        }
        _uiState.value = current.copy(
            paying = false,
            submitting = false,
            errorMessage = message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
            offline = error.code == "NETWORK_ERROR",
            conflictCurrent = conflictCurrent,
            payForm = if (payFormKey) {
                current.payForm.copy(
                    fieldErrors = fieldErrors,
                    formError = message,
                    requestId = error.requestId,
                )
            } else {
                current.payForm
            },
            advanceForm = if (advanceFormKey) {
                current.advanceForm.copy(
                    fieldErrors = fieldErrors,
                    formError = message,
                    requestId = error.requestId,
                )
            } else {
                current.advanceForm
            },
            exitForm = if (exitFormKey) {
                current.exitForm.copy(
                    fieldErrors = fieldErrors,
                    formError = message,
                    requestId = error.requestId,
                )
            } else {
                current.exitForm
            },
            settlementPayForm = if (settlementPayFormKey) {
                current.settlementPayForm.copy(
                    fieldErrors = fieldErrors,
                    formError = message,
                    requestId = error.requestId,
                )
            } else {
                current.settlementPayForm
            },
        )
    }

    companion object {
        private val DATE_PATTERN = Regex("^\\d{4}-\\d{2}-\\d{2}$")
        private val MONTH_PATTERN = Regex("^\\d{4}-(0[1-9]|1[0-2])$")
    }
}

class PayrollViewModelFactory(
    private val repository: PayrollRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T =
        PayrollViewModel(repository) as T
}
