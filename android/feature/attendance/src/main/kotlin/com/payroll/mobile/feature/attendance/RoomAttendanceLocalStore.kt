package com.payroll.mobile.feature.attendance

import androidx.room.withTransaction
import com.payroll.mobile.database.AttendanceBatchEntity
import com.payroll.mobile.database.AttendanceBatchRowEntity
import com.payroll.mobile.database.CachedRosterEntity
import com.payroll.mobile.database.CachedRosterRowEntity
import com.payroll.mobile.database.PayrollDatabase

class RoomAttendanceLocalStore(
    private val database: PayrollDatabase,
) : AttendanceLocalStore {
    private val dao = database.attendanceDao()

    override suspend fun saveRoster(ownerUserId: String, roster: AttendanceRoster) {
        database.withTransaction {
            dao.deleteRosterRows(ownerUserId, roster.projectId, roster.date)
            dao.deleteRoster(ownerUserId, roster.projectId, roster.date)
            dao.upsertRoster(
                CachedRosterEntity(
                    ownerUserId = ownerUserId,
                    projectId = roster.projectId,
                    date = roster.date,
                    locked = roster.locked,
                ),
            )
            val rows = roster.rows.map { row ->
                CachedRosterRowEntity(
                    ownerUserId = ownerUserId,
                    projectId = roster.projectId,
                    date = roster.date,
                    placementId = row.placementId,
                    employeeId = row.employeeId,
                    name = row.name,
                    dayId = row.dayId,
                    status = row.status,
                    isNightShift = row.isNightShift,
                    version = row.version,
                    expected = row.expected,
                )
            }
            if (rows.isNotEmpty()) {
                dao.insertRosterRows(rows)
            }
        }
    }

    override suspend fun loadRoster(
        ownerUserId: String,
        projectId: String,
        date: String,
    ): AttendanceRoster? = database.withTransaction {
        val roster = dao.findRoster(ownerUserId, projectId, date) ?: return@withTransaction null
        val rows = dao.findRosterRows(ownerUserId, projectId, date).map { row ->
            AttendanceRosterRow(
                placementId = row.placementId,
                employeeId = row.employeeId,
                name = row.name,
                dayId = row.dayId,
                status = row.status,
                isNightShift = row.isNightShift,
                version = row.version,
                expected = row.expected,
            )
        }
        AttendanceRoster(
            projectId = roster.projectId,
            date = roster.date,
            locked = roster.locked,
            rows = rows,
        )
    }

    override suspend fun saveBatch(batch: PendingAttendanceBatch) {
        database.withTransaction {
            dao.upsertBatch(batch.toEntity())
            dao.deleteBatchRows(batch.id)
            val rows = batch.rows.map { it.toEntity(batch.id) }
            if (rows.isNotEmpty()) {
                dao.upsertBatchRows(rows)
            }
        }
    }

    override suspend fun loadBatch(batchId: String): PendingAttendanceBatch? =
        database.withTransaction {
            val batch = dao.findBatch(batchId) ?: return@withTransaction null
            batch.toDomain(dao.findBatchRows(batch.id).map { it.toDomain() })
        }

    override suspend fun nextPendingBatch(ownerUserId: String): PendingAttendanceBatch? =
        database.withTransaction {
            val batch = dao.findNextPendingBatch(ownerUserId) ?: return@withTransaction null
            batch.toDomain(dao.findBatchRows(batch.id).map { it.toDomain() })
        }

    override suspend fun latestBatch(ownerUserId: String): PendingAttendanceBatch? =
        database.withTransaction {
            val batch = dao.findLatestBatch(ownerUserId) ?: return@withTransaction null
            batch.toDomain(dao.findBatchRows(batch.id).map { it.toDomain() })
        }

    override suspend fun unsentCount(ownerUserId: String): Int =
        dao.countUnsentBatches(ownerUserId)

    override suspend fun clear(ownerUserId: String) {
        database.withTransaction {
            dao.deleteAllBatchRows(ownerUserId)
            dao.deleteAllBatches(ownerUserId)
            dao.deleteAllRosterRows(ownerUserId)
            dao.deleteAllRosters(ownerUserId)
        }
    }

    private fun PendingAttendanceBatch.toEntity(): AttendanceBatchEntity =
        AttendanceBatchEntity(
            id = id,
            ownerUserId = ownerUserId,
            projectId = projectId,
            date = date,
            source = source,
            idempotencyKey = idempotencyKey,
            state = state.name,
            createdAt = createdAt,
            updatedAt = updatedAt,
            requestId = requestId,
            errorCode = errorCode,
            errorMessage = errorMessage,
        )

    private fun AttendanceBatchEntity.toDomain(
        rows: List<PendingAttendanceRow>,
    ): PendingAttendanceBatch =
        PendingAttendanceBatch(
            id = id,
            ownerUserId = ownerUserId,
            projectId = projectId,
            date = date,
            source = source,
            idempotencyKey = idempotencyKey,
            state = AttendanceBatchState.valueOf(state),
            rows = rows,
            requestId = requestId,
            errorCode = errorCode,
            errorMessage = errorMessage,
            createdAt = createdAt,
            updatedAt = updatedAt,
        )

    private fun PendingAttendanceRow.toEntity(batchId: String): AttendanceBatchRowEntity =
        AttendanceBatchRowEntity(
            batchId = batchId,
            placementId = placementId,
            employeeId = employeeId,
            name = name,
            status = status,
            isNightShift = isNightShift,
            baseVersion = baseVersion,
            result = result,
            serverDayId = serverDayId,
            serverVersion = serverVersion,
            rejectCode = rejectCode,
            rejectMessage = rejectMessage,
            currentStatus = currentStatus,
            currentVersion = currentVersion,
            currentIsNightShift = currentIsNightShift,
            currentName = currentName,
            currentDayId = currentDayId,
            currentExpected = currentExpected,
        )

    private fun AttendanceBatchRowEntity.toDomain(): PendingAttendanceRow =
        PendingAttendanceRow(
            placementId = placementId,
            employeeId = employeeId,
            name = name,
            status = status,
            isNightShift = isNightShift,
            baseVersion = baseVersion,
            result = result,
            serverDayId = serverDayId,
            serverVersion = serverVersion,
            rejectCode = rejectCode,
            rejectMessage = rejectMessage,
            currentStatus = currentStatus,
            currentVersion = currentVersion,
            currentIsNightShift = currentIsNightShift,
            currentName = currentName,
            currentDayId = currentDayId,
            currentExpected = currentExpected,
        )
}
