package com.payroll.mobile.feature.attendance

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.designsystem.PayrollDates
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.YearMonth
import java.util.UUID

class OverviewViewModel(
    private val remote: ReportRemote,
    private val canView: Boolean = true,
) : ViewModel() {
    private val _uiState = MutableStateFlow(OverviewUiState())
    val uiState: StateFlow<OverviewUiState> = _uiState.asStateFlow()

    fun load() {
        if (!canView) {
            _uiState.value = _uiState.value.copy(
                loading = false,
                denied = true,
                errorMessage = null,
                requestId = null,
            )
            return
        }
        _uiState.value = _uiState.value.copy(
            loading = true,
            denied = false,
            errorMessage = null,
            requestId = null,
        )
        viewModelScope.launch {
            try {
                val data = remote.getOverview()
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    data = data,
                    errorMessage = null,
                    requestId = null,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    denied = error.code == "FORBIDDEN",
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = "Could not load the business overview. Try again.",
                )
            }
        }
    }

    fun toggleAmounts() {
        _uiState.value = _uiState.value.copy(
            amountsVisible = !_uiState.value.amountsVisible,
        )
    }
}

class OverviewViewModelFactory(
    private val remote: ReportRemote,
    private val canView: Boolean = true,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(OverviewViewModel::class.java)) {
            return OverviewViewModel(remote, canView) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}

class AttendanceReportViewModel(
    private val remote: ReportRemote,
    private val canView: Boolean = true,
    private val canExport: Boolean = true,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        AttendanceReportUiState(
            month = PayrollDates.formatMonth(YearMonth.now().toString()),
        ),
    )
    val uiState: StateFlow<AttendanceReportUiState> = _uiState.asStateFlow()

    fun updateMonth(value: String) {
        _uiState.value = _uiState.value.copy(
            month = value,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
    }

    fun updateProjectId(value: String) {
        _uiState.value = _uiState.value.copy(projectId = value)
    }

    fun load() {
        if (!canView) {
            _uiState.value = _uiState.value.copy(
                loading = false,
                denied = true,
                errorMessage = null,
                requestId = null,
            )
            return
        }
        val isoMonth = PayrollDates.toIsoMonth(_uiState.value.month)
        if (isoMonth == null) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Choose a month like Dec 2026.",
                requestId = null,
            )
            return
        }
        val projectId = _uiState.value.projectId.trim().ifEmpty { null }
        _uiState.value = _uiState.value.copy(
            loading = true,
            denied = false,
            errorMessage = null,
            requestId = null,
            exportedFileId = null,
        )
        viewModelScope.launch {
            try {
                val rows = remote.getAttendanceReport(isoMonth, projectId)
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    rows = rows,
                    errorMessage = null,
                    requestId = null,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    denied = error.code == "FORBIDDEN",
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = "Could not load the attendance report. Try again.",
                )
            }
        }
    }

    fun export() {
        val state = _uiState.value
        if (!canExport) {
            _uiState.value = state.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
            return
        }
        if (state.exporting) return
        val isoMonth = PayrollDates.toIsoMonth(state.month)
        if (isoMonth == null) {
            _uiState.value = state.copy(
                errorMessage = "Choose a month like Dec 2026.",
                requestId = null,
            )
            return
        }
        val projectId = state.projectId.trim().ifEmpty { null }
        _uiState.value = state.copy(
            exporting = true,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val fileId = remote.exportAttendance(
                    idempotencyKey = idGenerator(),
                    month = isoMonth,
                    projectId = projectId,
                )
                _uiState.value = _uiState.value.copy(
                    exporting = false,
                    exportedFileId = fileId,
                    savedMessage = "Report export requested.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    exporting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    denied = error.code == "FORBIDDEN",
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    exporting = false,
                    errorMessage = "Could not export the report. Try again.",
                )
            }
        }
    }
}

class AttendanceReportViewModelFactory(
    private val remote: ReportRemote,
    private val canView: Boolean = true,
    private val canExport: Boolean = true,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(AttendanceReportViewModel::class.java)) {
            return AttendanceReportViewModel(remote, canView, canExport) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}

class CorrectDayViewModel(
    private val remote: ReportRemote,
    private val canCorrect: Boolean = true,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {
    private val _uiState = MutableStateFlow(CorrectDayUiState())
    val uiState: StateFlow<CorrectDayUiState> = _uiState.asStateFlow()

    fun updateDayId(value: String) {
        _uiState.value = _uiState.value.copy(dayId = value, savedMessage = null)
    }

    fun updateStatus(value: String) {
        _uiState.value = _uiState.value.copy(status = value)
    }

    fun toggleNightShift() {
        _uiState.value = _uiState.value.copy(
            isNightShift = !_uiState.value.isNightShift,
        )
    }

    fun updateReason(value: String) {
        _uiState.value = _uiState.value.copy(reason = value, errorMessage = null)
    }

    fun updateVersion(value: String) {
        _uiState.value = _uiState.value.copy(
            version = value.filter(Char::isDigit),
        )
    }

    fun setLocked(locked: Boolean) {
        _uiState.value = _uiState.value.copy(locked = locked)
    }

    fun loadHistory() {
        val dayId = _uiState.value.dayId.trim()
        if (dayId.isEmpty()) {
            _uiState.value = _uiState.value.copy(
                errorMessage = "Enter the attendance day ID.",
                requestId = null,
            )
            return
        }
        if (!canCorrect) {
            _uiState.value = _uiState.value.copy(denied = true, loading = false)
            return
        }
        _uiState.value = _uiState.value.copy(
            loading = true,
            denied = false,
            errorMessage = null,
            requestId = null,
        )
        viewModelScope.launch {
            try {
                val history = remote.getDayHistory(dayId)
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    history = history,
                    errorMessage = null,
                    requestId = null,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    denied = error.code == "FORBIDDEN",
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = "Could not load the day history. Try again.",
                )
            }
        }
    }

    fun submit() {
        val state = _uiState.value
        if (state.submitting) return
        if (!canCorrect) {
            _uiState.value = state.copy(denied = true)
            return
        }
        val dayId = state.dayId.trim()
        val version = state.version.toIntOrNull()
        val reason = state.reason.trim()
        when {
            dayId.isEmpty() -> {
                _uiState.value = state.copy(errorMessage = "Enter the attendance day ID.")
                return
            }
            version == null || version <= 0 -> {
                _uiState.value = state.copy(
                    errorMessage = "Enter the current day version.",
                )
                return
            }
            reason.isEmpty() -> {
                _uiState.value = state.copy(errorMessage = "Reason is required.")
                return
            }
        }
        if (state.locked && state.grant == null) {
            _uiState.value = state.copy(
                stepUpVisible = true,
                stepUpError = null,
                stepUpRequestId = null,
                errorMessage = null,
            )
            return
        }
        send(state, dayId, version ?: 1, reason)
    }

    fun updatePin(value: String) {
        _uiState.value = _uiState.value.copy(
            pin = value.filter(Char::isDigit).take(4),
            stepUpError = null,
            stepUpRequestId = null,
        )
    }

    fun submitStepUp() {
        val state = _uiState.value
        if (state.pin.length != 4) {
            _uiState.value = state.copy(stepUpError = "Enter your 4-digit PIN.")
            return
        }
        _uiState.value = state.copy(
            stepUpError = null,
            stepUpRequestId = null,
            submitting = true,
        )
        viewModelScope.launch {
            try {
                val grant = remote.verifyStepUpPin(
                    action = "correctDay",
                    resourceId = state.dayId.trim(),
                    pin = state.pin,
                )
                val updated = _uiState.value.copy(
                    grant = grant,
                    stepUpVisible = false,
                    pin = "",
                    submitting = false,
                )
                _uiState.value = updated
                submit()
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    pin = "",
                    stepUpError = error.message,
                    stepUpRequestId = error.requestId,
                    stepUpVisible = true,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    pin = "",
                    stepUpError = "Could not verify. Check your connection and try again.",
                    stepUpVisible = true,
                )
            }
        }
    }

    fun cancelStepUp() {
        _uiState.value = _uiState.value.copy(
            stepUpVisible = false,
            pin = "",
            stepUpError = null,
            stepUpRequestId = null,
        )
    }

    private fun send(
        state: CorrectDayUiState,
        dayId: String,
        version: Int,
        reason: String,
    ) {
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val result = remote.correctDay(
                    idempotencyKey = idGenerator(),
                    dayId = dayId,
                    status = state.status,
                    isNightShift = state.isNightShift,
                    reason = reason,
                    version = version,
                    grant = state.grant,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    status = result.status,
                    savedMessage = "Correction saved by the server.",
                    payEffect = result.payEffect,
                    billEffect = result.billEffect,
                    errorMessage = null,
                    stepUpVisible = false,
                )
            } catch (error: ApiException) {
                val needsStepUp = error.code == "STEP_UP_REQUIRED" ||
                    error.code == "PERIOD_LOCKED"
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    denied = error.code == "FORBIDDEN",
                    locked = _uiState.value.locked || needsStepUp,
                    stepUpVisible = _uiState.value.locked || needsStepUp,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Could not save the correction. Try again.",
                )
            }
        }
    }
}

class CorrectDayViewModelFactory(
    private val remote: ReportRemote,
    private val canCorrect: Boolean = true,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(CorrectDayViewModel::class.java)) {
            return CorrectDayViewModel(remote, canCorrect) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
