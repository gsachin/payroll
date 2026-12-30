package com.payroll.mobile.feature.attendance

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.LocalDate
import com.payroll.mobile.designsystem.PayrollDates

data class AttendanceRowUi(
    val placementId: String,
    val employeeId: String,
    val name: String,
    val status: String?,
    val isNightShift: Boolean,
    val version: Int,
    val dayId: String?,
    val expected: Boolean,
)

data class AttendanceUiState(
    val loading: Boolean = false,
    val loadingRoster: Boolean = false,
    val projects: List<AttendanceProject> = emptyList(),
    val selectedProjectId: String? = null,
    val date: String = "",
    val dateError: String? = null,
    val rosterRows: List<AttendanceRowUi> = emptyList(),
    val rosterLocked: Boolean = false,
    val offlineNotice: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val pending: PendingAttendanceBatch? = null,
    val result: AttendanceResultUi? = null,
    val unsentCount: Int = 0,
    val reviewVisible: Boolean = false,
    val sending: Boolean = false,
    val syncMessage: String? = null,
)

class AttendanceViewModel(
    private val repository: AttendanceRepository,
    private val scheduler: AttendanceSyncScheduler,
    private val ownerUserId: String,
    private val isOnline: () -> Boolean,
    private val todayProvider: () -> String = { LocalDate.now().toString() },
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        AttendanceUiState(date = todayProvider()),
    )
    val uiState: StateFlow<AttendanceUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            refreshUnsentCount()
            loadProjects()
        }
    }

    fun retryLoad() {
        viewModelScope.launch {
            if (_uiState.value.projects.isEmpty()) {
                loadProjects()
            } else {
                loadRoster()
            }
        }
    }

    fun selectProject(projectId: String) {
        if (projectId == _uiState.value.selectedProjectId) return
        _uiState.value = _uiState.value.copy(
            selectedProjectId = projectId,
            rosterRows = emptyList(),
            result = null,
            errorMessage = null,
            requestId = null,
            offlineNotice = false,
        )
        viewModelScope.launch { loadRoster() }
    }

    fun updateDate(value: String) {
        _uiState.value = _uiState.value.copy(date = value, dateError = null)
    }

    fun applyDateAndLoad() {
        val parsed = PayrollDates.toIso(_uiState.value.date)
            ?: run {
                _uiState.value = _uiState.value.copy(
                    dateError = "Choose a valid date like 25 Dec 2026.",
                )
                return
            }
        _uiState.value = _uiState.value.copy(
            date = parsed,
            dateError = null,
            rosterRows = emptyList(),
            result = null,
            errorMessage = null,
            requestId = null,
        )
        viewModelScope.launch { loadRoster() }
    }

    fun cycleStatus(placementId: String) {
        val state = _uiState.value
        if (state.rosterLocked || state.sending) return
        val options = STATUS_OPTIONS
        val updated = state.rosterRows.map { row ->
            if (row.placementId != placementId) {
                row
            } else {
                val currentIndex = options.indexOf(row.status)
                val next = options[(currentIndex + 1).mod(options.size)]
                row.copy(status = next)
            }
        }
        _uiState.value = state.copy(rosterRows = updated)
    }

    fun toggleNightShift(placementId: String) {
        val state = _uiState.value
        if (state.rosterLocked || state.sending) return
        val updated = state.rosterRows.map { row ->
            if (row.placementId == placementId) row.copy(isNightShift = !row.isNightShift) else row
        }
        _uiState.value = state.copy(rosterRows = updated)
    }

    fun reviewAttendance() {
        val state = _uiState.value
        val selected = state.rosterRows.count { it.status != null }
        if (selected == 0) {
            _uiState.value = state.copy(
                syncMessage = "Mark at least one row before reviewing attendance.",
            )
            return
        }
        if (state.rosterLocked) {
            _uiState.value = state.copy(
                syncMessage = "This pay period is locked. Attendance cannot be submitted from Android.",
            )
            return
        }
        _uiState.value = state.copy(reviewVisible = true, syncMessage = null)
    }

    fun closeReview() {
        _uiState.value = _uiState.value.copy(reviewVisible = false)
    }

    fun confirmAttendance() {
        val state = _uiState.value
        val projectId = state.selectedProjectId ?: return
        if (state.sending) return
        val selections = state.rosterRows.mapNotNull { row ->
            row.status?.let { status ->
                AttendanceSelection(
                    placementId = row.placementId,
                    status = status,
                    isNightShift = row.isNightShift,
                )
            }
        }
        if (selections.isEmpty()) {
            _uiState.value = state.copy(
                reviewVisible = false,
                syncMessage = "Mark at least one row before sending attendance.",
            )
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                reviewVisible = false,
                sending = true,
                errorMessage = null,
                requestId = null,
                syncMessage = "Saving attendance...",
            )
            try {
                val online = isOnline()
                val batch = repository.queueAttendance(
                    projectId = projectId,
                    date = state.date,
                    selections = selections,
                    online = online,
                )
                scheduler.schedule(ownerUserId)
                _uiState.value = _uiState.value.copy(
                    pending = batch,
                    unsentCount = repository.unsentCount(),
                    result = null,
                    syncMessage = if (online) {
                        "Sending attendance..."
                    } else {
                        "Saved offline. It will sync when the connection returns."
                    },
                )
                if (online) {
                    performSync()
                } else {
                    _uiState.value = _uiState.value.copy(sending = false)
                }
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    sending = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            } catch (error: Exception) {
                _uiState.value = _uiState.value.copy(
                    sending = false,
                    errorMessage = error.message ?: "Could not save attendance.",
                )
            }
        }
    }

    fun syncNow() {
        if (_uiState.value.sending) return
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                syncMessage = "Checking queued attendance...",
            )
            performSync()
        }
    }

    private suspend fun loadProjects() {
        _uiState.value = _uiState.value.copy(loading = true, errorMessage = null, requestId = null)
        try {
            val projects = repository.listProjects()
            val selected = _uiState.value.selectedProjectId
                ?.takeIf { id -> projects.any { it.id == id } }
                ?: projects.firstOrNull()?.id
            _uiState.value = _uiState.value.copy(
                loading = false,
                projects = projects,
                selectedProjectId = selected,
            )
            if (selected == null) {
                _uiState.value = _uiState.value.copy(
                    errorMessage = "No sites are assigned to your account.",
                )
            } else {
                loadRoster()
            }
        } catch (error: ApiException) {
            _uiState.value = _uiState.value.copy(
                loading = false,
                errorMessage = error.message,
                requestId = error.requestId,
            )
        } catch (_: Exception) {
            _uiState.value = _uiState.value.copy(
                loading = false,
                errorMessage = "Could not load sites. Check your connection and try again.",
            )
        }
    }

    private suspend fun loadRoster() {
        val state = _uiState.value
        val projectId = state.selectedProjectId ?: return
        _uiState.value = state.copy(
            loadingRoster = true,
            errorMessage = null,
            requestId = null,
        )
        try {
            val roster = repository.refreshRoster(projectId, state.date)
            _uiState.value = _uiState.value.copy(
                loadingRoster = false,
                rosterRows = roster.toRows(),
                rosterLocked = roster.locked,
                offlineNotice = false,
            )
        } catch (error: ApiException) {
            val cached = repository.cachedRoster(projectId, state.date)
            if (cached != null) {
                _uiState.value = _uiState.value.copy(
                    loadingRoster = false,
                    rosterRows = cached.toRows(),
                    rosterLocked = cached.locked,
                    offlineNotice = true,
                    errorMessage = null,
                    requestId = null,
                )
            } else {
                _uiState.value = _uiState.value.copy(
                    loadingRoster = false,
                    rosterRows = emptyList(),
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            }
        } catch (_: Exception) {
            val cached = repository.cachedRoster(projectId, state.date)
            if (cached != null) {
                _uiState.value = _uiState.value.copy(
                    loadingRoster = false,
                    rosterRows = cached.toRows(),
                    rosterLocked = cached.locked,
                    offlineNotice = true,
                )
            } else {
                _uiState.value = _uiState.value.copy(
                    loadingRoster = false,
                    errorMessage = "Could not load the roster. Check your connection and try again.",
                )
            }
        }
        refreshQueueState()
    }

    private suspend fun performSync() {
        _uiState.value = _uiState.value.copy(sending = true)
        val outcome = repository.syncAll()
        when (outcome) {
            is AttendanceSyncOutcome.Synced -> {
                val batch = outcome.batch
                val message = when (batch.state) {
                    AttendanceBatchState.SAVED -> "Attendance saved."
                    AttendanceBatchState.PARTIAL -> "Some rows were rejected. Review the server values."
                    AttendanceBatchState.REJECTED -> "Attendance was rejected. Review the server values."
                    else -> "Attendance updated."
                }
                _uiState.value = _uiState.value.copy(
                    sending = false,
                    pending = null,
                    result = AttendanceResultUi.from(batch),
                    syncMessage = message,
                )
                val state = _uiState.value
                if (state.selectedProjectId == batch.projectId && state.date == batch.date) {
                    repository.cachedRoster(batch.projectId, batch.date)?.let { cached ->
                        _uiState.value = _uiState.value.copy(
                            rosterRows = cached.toRows(),
                            rosterLocked = cached.locked,
                        )
                    }
                }
            }
            is AttendanceSyncOutcome.Retry -> {
                scheduler.schedule(ownerUserId)
                _uiState.value = _uiState.value.copy(
                    sending = false,
                    pending = outcome.batch,
                    result = null,
                    syncMessage = "Result unknown, checking. ${outcome.message}",
                )
            }
            AttendanceSyncOutcome.NothingPending -> {
                _uiState.value = _uiState.value.copy(
                    sending = false,
                    pending = null,
                    syncMessage = "Nothing is waiting to sync.",
                )
            }
        }
        refreshUnsentCount()
        refreshQueueState()
    }

    private suspend fun refreshQueueState() {
        val latest = repository.latestBatch()
        val state = _uiState.value
        val pending = latest?.takeIf {
            it.state == AttendanceBatchState.DRAFT ||
                it.state == AttendanceBatchState.SENDING ||
                it.state == AttendanceBatchState.RETRY
        }
        val result = latest?.takeIf {
            it.state == AttendanceBatchState.SAVED ||
                it.state == AttendanceBatchState.PARTIAL ||
                it.state == AttendanceBatchState.REJECTED
        }?.let { AttendanceResultUi.from(it) }
        _uiState.value = state.copy(
            pending = pending ?: state.pending.takeIf { state.sending },
            result = result ?: state.result,
            unsentCount = repository.unsentCount(),
        )
    }

    private suspend fun refreshUnsentCount() {
        _uiState.value = _uiState.value.copy(unsentCount = repository.unsentCount())
    }

    private fun AttendanceRoster.toRows(): List<AttendanceRowUi> =
        rows.map { row ->
            AttendanceRowUi(
                placementId = row.placementId,
                employeeId = row.employeeId,
                name = row.name,
                status = row.status ?: if (row.expected) "PRESENT" else null,
                isNightShift = row.isNightShift,
                version = row.version,
                dayId = row.dayId,
                expected = row.expected,
            )
        }

    companion object {
        val STATUS_OPTIONS = listOf(
            "PRESENT",
            "ABSENT",
            "HALF_DAY",
            "LEAVE",
            "WFH",
            "HOLIDAY",
            "WEEKLY_OFF",
        )
    }
}

class AttendanceViewModelFactory(
    private val repository: AttendanceRepository,
    private val scheduler: AttendanceSyncScheduler,
    private val ownerUserId: String,
    private val isOnline: () -> Boolean,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(AttendanceViewModel::class.java)) {
            return AttendanceViewModel(
                repository = repository,
                scheduler = scheduler,
                ownerUserId = ownerUserId,
                isOnline = isOnline,
            ) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
