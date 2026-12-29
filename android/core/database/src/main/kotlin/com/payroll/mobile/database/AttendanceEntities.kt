package com.payroll.mobile.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "cached_rosters",
    primaryKeys = ["ownerUserId", "projectId", "date"],
)
data class CachedRosterEntity(
    val ownerUserId: String,
    val projectId: String,
    val date: String,
    val locked: Boolean,
)

@Entity(
    tableName = "cached_roster_rows",
    primaryKeys = ["ownerUserId", "projectId", "date", "placementId"],
    indices = [Index("ownerUserId")],
)
data class CachedRosterRowEntity(
    val ownerUserId: String,
    val projectId: String,
    val date: String,
    val placementId: String,
    val employeeId: String,
    val name: String,
    val dayId: String?,
    val status: String?,
    val isNightShift: Boolean,
    val version: Int,
    val expected: Boolean,
)

@Entity(
    tableName = "attendance_batches",
    indices = [
        Index("ownerUserId"),
        Index(value = ["idempotencyKey"], unique = true),
    ],
)
data class AttendanceBatchEntity(
    @PrimaryKey val id: String,
    val ownerUserId: String,
    val projectId: String,
    val date: String,
    val source: String,
    val idempotencyKey: String,
    val state: String,
    val createdAt: Long,
    val updatedAt: Long,
    val requestId: String?,
    val errorCode: String?,
    val errorMessage: String?,
)

@Entity(
    tableName = "attendance_batch_rows",
    primaryKeys = ["batchId", "placementId"],
    indices = [Index("batchId")],
)
data class AttendanceBatchRowEntity(
    val batchId: String,
    val placementId: String,
    val employeeId: String,
    val name: String,
    val status: String,
    val isNightShift: Boolean,
    val baseVersion: Int,
    val result: String?,
    val serverDayId: String?,
    val serverVersion: Int?,
    val rejectCode: String?,
    val rejectMessage: String?,
    val currentStatus: String?,
    val currentVersion: Int?,
    val currentIsNightShift: Boolean?,
    val currentName: String?,
    val currentDayId: String?,
    val currentExpected: Boolean?,
)
