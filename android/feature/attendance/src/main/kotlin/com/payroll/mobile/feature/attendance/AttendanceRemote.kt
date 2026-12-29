package com.payroll.mobile.feature.attendance

interface AttendanceRemote {
    suspend fun listProjects(): List<AttendanceProject>

    suspend fun getRoster(projectId: String, date: String): AttendanceRoster

    suspend fun markAttendance(
        idempotencyKey: String,
        request: AttendanceBatchRequest,
    ): AttendanceBatchResponse
}
