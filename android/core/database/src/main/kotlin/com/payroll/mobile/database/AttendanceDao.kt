package com.payroll.mobile.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query

@Dao
interface AttendanceDao {
    @Query(
        "SELECT * FROM cached_rosters " +
            "WHERE ownerUserId = :ownerUserId AND projectId = :projectId AND date = :date LIMIT 1",
    )
    suspend fun findRoster(
        ownerUserId: String,
        projectId: String,
        date: String,
    ): CachedRosterEntity?

    @Query(
        "SELECT * FROM cached_roster_rows " +
            "WHERE ownerUserId = :ownerUserId AND projectId = :projectId AND date = :date " +
            "ORDER BY name ASC, placementId ASC",
    )
    suspend fun findRosterRows(
        ownerUserId: String,
        projectId: String,
        date: String,
    ): List<CachedRosterRowEntity>

    @Query(
        "DELETE FROM cached_roster_rows " +
            "WHERE ownerUserId = :ownerUserId AND projectId = :projectId AND date = :date",
    )
    suspend fun deleteRosterRows(ownerUserId: String, projectId: String, date: String)

    @Query(
        "DELETE FROM cached_rosters " +
            "WHERE ownerUserId = :ownerUserId AND projectId = :projectId AND date = :date",
    )
    suspend fun deleteRoster(ownerUserId: String, projectId: String, date: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRoster(roster: CachedRosterEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRosterRows(rows: List<CachedRosterRowEntity>)

    @Query("SELECT * FROM attendance_batches WHERE id = :batchId LIMIT 1")
    suspend fun findBatch(batchId: String): AttendanceBatchEntity?

    @Query("SELECT * FROM attendance_batch_rows WHERE batchId = :batchId ORDER BY placementId ASC")
    suspend fun findBatchRows(batchId: String): List<AttendanceBatchRowEntity>

    @Query(
        "SELECT * FROM attendance_batches WHERE ownerUserId = :ownerUserId " +
            "AND state IN ('DRAFT', 'SENDING', 'RETRY') ORDER BY createdAt ASC LIMIT 1",
    )
    suspend fun findNextPendingBatch(ownerUserId: String): AttendanceBatchEntity?

    @Query(
        "SELECT * FROM attendance_batches WHERE ownerUserId = :ownerUserId " +
            "ORDER BY updatedAt DESC LIMIT 1",
    )
    suspend fun findLatestBatch(ownerUserId: String): AttendanceBatchEntity?

    @Query(
        "SELECT COUNT(*) FROM attendance_batches WHERE ownerUserId = :ownerUserId " +
            "AND state IN ('DRAFT', 'SENDING', 'RETRY')",
    )
    suspend fun countUnsentBatches(ownerUserId: String): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBatch(batch: AttendanceBatchEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBatchRows(rows: List<AttendanceBatchRowEntity>)

    @Query("DELETE FROM attendance_batch_rows WHERE batchId = :batchId")
    suspend fun deleteBatchRows(batchId: String)

    @Query(
        "DELETE FROM attendance_batch_rows WHERE batchId IN " +
            "(SELECT id FROM attendance_batches WHERE ownerUserId = :ownerUserId)",
    )
    suspend fun deleteAllBatchRows(ownerUserId: String)

    @Query("DELETE FROM attendance_batches WHERE ownerUserId = :ownerUserId")
    suspend fun deleteAllBatches(ownerUserId: String)

    @Query("DELETE FROM cached_roster_rows WHERE ownerUserId = :ownerUserId")
    suspend fun deleteAllRosterRows(ownerUserId: String)

    @Query("DELETE FROM cached_rosters WHERE ownerUserId = :ownerUserId")
    suspend fun deleteAllRosters(ownerUserId: String)
}
