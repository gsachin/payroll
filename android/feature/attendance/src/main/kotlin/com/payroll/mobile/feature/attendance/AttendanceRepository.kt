package com.payroll.mobile.feature.attendance

import com.payroll.mobile.network.ApiException
import java.util.UUID

class AttendanceRepository(
    private val localStore: AttendanceLocalStore,
    private val remote: AttendanceRemote,
    private val ownerUserId: String,
    private val keyGenerator: () -> String = { UUID.randomUUID().toString() },
    private val clock: () -> Long = { System.currentTimeMillis() },
) {
    suspend fun listProjects(): List<AttendanceProject> = remote.listProjects()

    suspend fun refreshRoster(projectId: String, date: String): AttendanceRoster {
        val roster = remote.getRoster(projectId, date)
        localStore.saveRoster(ownerUserId, roster)
        return roster
    }

    suspend fun cachedRoster(projectId: String, date: String): AttendanceRoster? =
        localStore.loadRoster(ownerUserId, projectId, date)

    suspend fun queueAttendance(
        projectId: String,
        date: String,
        selections: List<AttendanceSelection>,
        online: Boolean,
    ): PendingAttendanceBatch {
        require(selections.isNotEmpty()) { "Select at least one attendance row." }
        val roster = localStore.loadRoster(ownerUserId, projectId, date)
            ?: throw IllegalStateException("Load the site roster before marking attendance.")
        val rosterByPlacement = roster.rows.associateBy { it.placementId }
        val now = clock()
        val idempotencyKey = keyGenerator()
        val rows = selections.map { selection ->
            val rosterRow = rosterByPlacement[selection.placementId]
                ?: throw IllegalArgumentException("Roster row was not found in the cached roster.")
            PendingAttendanceRow(
                placementId = rosterRow.placementId,
                employeeId = rosterRow.employeeId,
                name = rosterRow.name,
                status = selection.status,
                isNightShift = selection.isNightShift,
                baseVersion = rosterRow.version,
            )
        }
        val batch = PendingAttendanceBatch(
            id = idempotencyKey,
            ownerUserId = ownerUserId,
            projectId = projectId,
            date = date,
            source = if (online) SOURCE_ONLINE else SOURCE_OFFLINE,
            idempotencyKey = idempotencyKey,
            state = AttendanceBatchState.DRAFT,
            rows = rows,
            createdAt = now,
            updatedAt = now,
        )
        localStore.saveBatch(batch)
        return batch
    }

    suspend fun unsentCount(): Int = localStore.unsentCount(ownerUserId)

    suspend fun latestBatch(): PendingAttendanceBatch? = localStore.latestBatch(ownerUserId)

    suspend fun loadBatch(batchId: String): PendingAttendanceBatch? = localStore.loadBatch(batchId)

    suspend fun clearLocalData() {
        localStore.clear(ownerUserId)
    }

    suspend fun syncAll(): AttendanceSyncOutcome {
        var lastSynced: PendingAttendanceBatch? = null
        while (true) {
            val pending = localStore.nextPendingBatch(ownerUserId)
                ?: return lastSynced?.let { AttendanceSyncOutcome.Synced(it) }
                    ?: AttendanceSyncOutcome.NothingPending
            val sending = pending.copy(
                state = AttendanceBatchState.SENDING,
                updatedAt = clock(),
            )
            localStore.saveBatch(sending)
            val outcome = sendBatch(sending)
            if (outcome is AttendanceSyncOutcome.Retry) {
                return outcome
            }
            lastSynced = (outcome as AttendanceSyncOutcome.Synced).batch
        }
    }

    private suspend fun sendBatch(
        batch: PendingAttendanceBatch,
    ): AttendanceSyncOutcome {
        val request = AttendanceBatchRequest(
            projectId = batch.projectId,
            date = batch.date,
            source = batch.source,
            rows = batch.rows.map { row ->
                AttendanceBatchRowRequest(
                    placementId = row.placementId,
                    status = row.status,
                    isNightShift = row.isNightShift,
                    baseVersion = row.baseVersion,
                )
            },
        )
        return try {
            val response = remote.markAttendance(batch.idempotencyKey, request)
            val updated = applyResult(batch, response)
            localStore.saveBatch(updated)
            updateCachedRoster(updated)
            AttendanceSyncOutcome.Synced(updated)
        } catch (error: ApiException) {
            val retry = batch.copy(
                state = AttendanceBatchState.RETRY,
                errorCode = error.code,
                errorMessage = error.message,
                updatedAt = clock(),
            )
            localStore.saveBatch(retry)
            AttendanceSyncOutcome.Retry(retry, error.message)
        } catch (_: Exception) {
            val retry = batch.copy(
                state = AttendanceBatchState.RETRY,
                errorCode = "NETWORK_ERROR",
                errorMessage = "Network unavailable. Check your connection and try again.",
                updatedAt = clock(),
            )
            localStore.saveBatch(retry)
            AttendanceSyncOutcome.Retry(retry, retry.errorMessage ?: "Sync failed.")
        }
    }

    private fun applyResult(
        batch: PendingAttendanceBatch,
        response: AttendanceBatchResponse,
    ): PendingAttendanceBatch {
        val acceptedByPlacement = response.accepted.associateBy { it.placementId }
        val rejectedByPlacement = response.rejected.associateBy { it.placementId }
        val updatedRows = batch.rows.map { row ->
            val accepted = acceptedByPlacement[row.placementId]
            val rejected = rejectedByPlacement[row.placementId]
            when {
                accepted != null -> row.copy(
                    result = RESULT_ACCEPTED,
                    serverDayId = accepted.dayId,
                    serverVersion = accepted.version,
                    rejectCode = null,
                    rejectMessage = null,
                )
                rejected != null -> row.copy(
                    result = RESULT_REJECTED,
                    rejectCode = rejected.code,
                    rejectMessage = rejected.message,
                    currentStatus = rejected.current?.status,
                    currentVersion = rejected.current?.version,
                    currentIsNightShift = rejected.current?.isNightShift,
                    currentName = rejected.current?.name,
                    currentDayId = rejected.current?.dayId,
                    currentExpected = rejected.current?.expected,
                )
                else -> row
            }
        }
        val hasAccepted = updatedRows.any { it.result == RESULT_ACCEPTED }
        val hasRejected = updatedRows.any { it.result == RESULT_REJECTED }
        val state = when {
            hasRejected && hasAccepted -> AttendanceBatchState.PARTIAL
            hasRejected -> AttendanceBatchState.REJECTED
            else -> AttendanceBatchState.SAVED
        }
        return batch.copy(
            state = state,
            rows = updatedRows,
            errorCode = null,
            errorMessage = null,
            updatedAt = clock(),
        )
    }

    private suspend fun updateCachedRoster(batch: PendingAttendanceBatch) {
        val roster = localStore.loadRoster(ownerUserId, batch.projectId, batch.date) ?: return
        val rowsByPlacement = batch.rows.associateBy { it.placementId }
        val updatedRows = roster.rows.map { rosterRow ->
            val batchRow = rowsByPlacement[rosterRow.placementId]
            if (batchRow == null) {
                rosterRow
            } else {
                when (batchRow.result) {
                    RESULT_ACCEPTED -> rosterRow.copy(
                        dayId = batchRow.serverDayId ?: rosterRow.dayId,
                        status = batchRow.status,
                        isNightShift = batchRow.isNightShift,
                        version = batchRow.serverVersion ?: rosterRow.version,
                    )
                    RESULT_REJECTED -> {
                        val current = batchRow.currentSnapshot()
                        if (current != null) {
                            current
                        } else {
                            rosterRow
                        }
                    }
                    else -> rosterRow
                }
            }
        }
        localStore.saveRoster(ownerUserId, roster.copy(rows = updatedRows))
    }

    private fun PendingAttendanceRow.currentSnapshot(): AttendanceRosterRow? {
        val version = currentVersion ?: return null
        return AttendanceRosterRow(
            placementId = placementId,
            employeeId = employeeId,
            name = currentName ?: name,
            dayId = currentDayId,
            status = currentStatus,
            isNightShift = currentIsNightShift ?: isNightShift,
            version = version,
            expected = currentExpected ?: true,
        )
    }

    companion object {
        const val SOURCE_ONLINE = "ANDROID_ONLINE"
        const val SOURCE_OFFLINE = "ANDROID_OFFLINE"
        const val RESULT_ACCEPTED = "ACCEPTED"
        const val RESULT_REJECTED = "REJECTED"
    }
}

class AttendanceSignOutGuard(
    private val ownerUserId: String,
    private val localStore: AttendanceLocalStore,
    private val sync: suspend () -> AttendanceSyncOutcome,
    private val cancelWork: () -> Unit,
) {
    suspend fun attemptSignOut(): SignOutDecision {
        val unsent = localStore.unsentCount(ownerUserId)
        if (unsent > 0) {
            return SignOutDecision.Blocked(unsent)
        }
        localStore.clear(ownerUserId)
        cancelWork()
        return SignOutDecision.Allowed
    }

    suspend fun discard(): SignOutDecision {
        localStore.clear(ownerUserId)
        cancelWork()
        return SignOutDecision.Allowed
    }

    suspend fun sendNow(): SignOutDecision =
        when (val outcome = sync()) {
            is AttendanceSyncOutcome.Synced -> {
                localStore.clear(ownerUserId)
                cancelWork()
                SignOutDecision.Allowed
            }
            is AttendanceSyncOutcome.Retry -> {
                val unsent = localStore.unsentCount(ownerUserId)
                if (unsent > 0) SignOutDecision.Blocked(unsent) else SignOutDecision.Allowed
            }
            AttendanceSyncOutcome.NothingPending -> {
                val unsent = localStore.unsentCount(ownerUserId)
                if (unsent > 0) {
                    SignOutDecision.Blocked(unsent)
                } else {
                    localStore.clear(ownerUserId)
                    cancelWork()
                    SignOutDecision.Allowed
                }
            }
        }
}
