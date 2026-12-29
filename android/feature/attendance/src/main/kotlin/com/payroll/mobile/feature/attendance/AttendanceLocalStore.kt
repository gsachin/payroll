package com.payroll.mobile.feature.attendance

interface AttendanceLocalStore {
    suspend fun saveRoster(ownerUserId: String, roster: AttendanceRoster)

    suspend fun loadRoster(
        ownerUserId: String,
        projectId: String,
        date: String,
    ): AttendanceRoster?

    suspend fun saveBatch(batch: PendingAttendanceBatch)

    suspend fun loadBatch(batchId: String): PendingAttendanceBatch?

    suspend fun nextPendingBatch(ownerUserId: String): PendingAttendanceBatch?

    suspend fun latestBatch(ownerUserId: String): PendingAttendanceBatch?

    suspend fun unsentCount(ownerUserId: String): Int

    suspend fun clear(ownerUserId: String)
}
