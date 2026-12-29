package com.payroll.mobile.feature.attendance

enum class AttendanceBatchState {
    DRAFT,
    SENDING,
    SAVED,
    PARTIAL,
    REJECTED,
    RETRY,
}

data class AttendanceProject(
    val id: String,
    val name: String,
)

data class AttendanceRosterRow(
    val placementId: String,
    val employeeId: String,
    val name: String,
    val dayId: String?,
    val status: String?,
    val isNightShift: Boolean,
    val version: Int,
    val expected: Boolean,
)

data class AttendanceRoster(
    val projectId: String,
    val date: String,
    val locked: Boolean,
    val rows: List<AttendanceRosterRow>,
)

data class AttendanceSelection(
    val placementId: String,
    val status: String,
    val isNightShift: Boolean,
)

data class AttendanceBatchRowRequest(
    val placementId: String,
    val status: String,
    val isNightShift: Boolean,
    val baseVersion: Int,
)

data class AttendanceBatchRequest(
    val projectId: String,
    val date: String,
    val source: String,
    val rows: List<AttendanceBatchRowRequest>,
)

data class AttendanceAccepted(
    val placementId: String,
    val dayId: String,
    val version: Int,
)

data class AttendanceRejected(
    val placementId: String,
    val code: String,
    val message: String,
    val current: AttendanceRosterRow?,
)

data class AttendanceBatchResponse(
    val accepted: List<AttendanceAccepted>,
    val rejected: List<AttendanceRejected>,
)

data class PendingAttendanceRow(
    val placementId: String,
    val employeeId: String,
    val name: String,
    val status: String,
    val isNightShift: Boolean,
    val baseVersion: Int,
    val result: String? = null,
    val serverDayId: String? = null,
    val serverVersion: Int? = null,
    val rejectCode: String? = null,
    val rejectMessage: String? = null,
    val currentStatus: String? = null,
    val currentVersion: Int? = null,
    val currentIsNightShift: Boolean? = null,
    val currentName: String? = null,
    val currentDayId: String? = null,
    val currentExpected: Boolean? = null,
)

data class PendingAttendanceBatch(
    val id: String,
    val ownerUserId: String,
    val projectId: String,
    val date: String,
    val source: String,
    val idempotencyKey: String,
    val state: AttendanceBatchState,
    val rows: List<PendingAttendanceRow>,
    val requestId: String? = null,
    val errorCode: String? = null,
    val errorMessage: String? = null,
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L,
)

sealed interface AttendanceSyncOutcome {
    data class Synced(val batch: PendingAttendanceBatch) : AttendanceSyncOutcome
    data class Retry(val batch: PendingAttendanceBatch, val message: String) : AttendanceSyncOutcome
    data object NothingPending : AttendanceSyncOutcome
}

sealed interface SignOutDecision {
    data object Allowed : SignOutDecision
    data class Blocked(val unsentCount: Int) : SignOutDecision
}

data class RejectedRowUi(
    val placementId: String,
    val name: String,
    val code: String,
    val message: String,
    val serverStatus: String,
    val serverVersion: Int,
)

data class AttendanceResultUi(
    val state: AttendanceBatchState,
    val acceptedCount: Int,
    val rejected: List<RejectedRowUi>,
) {
    companion object {
        fun from(batch: PendingAttendanceBatch): AttendanceResultUi =
            AttendanceResultUi(
                state = batch.state,
                acceptedCount = batch.rows.count { it.result == "ACCEPTED" },
                rejected = batch.rows
                    .filter { it.result == "REJECTED" }
                    .map { row ->
                        RejectedRowUi(
                            placementId = row.placementId,
                            name = row.currentName ?: row.name,
                            code = row.rejectCode ?: "REJECTED",
                            message = row.rejectMessage ?: "The server rejected this row.",
                            serverStatus = row.currentStatus ?: "Not marked",
                            serverVersion = row.currentVersion ?: 0,
                        )
                    },
            )
    }
}
