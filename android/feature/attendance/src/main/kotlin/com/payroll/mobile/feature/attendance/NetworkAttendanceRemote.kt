package com.payroll.mobile.feature.attendance

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Accepted
import com.payroll.mobile.network.generated.BatchReq
import com.payroll.mobile.network.generated.BatchResult
import com.payroll.mobile.network.generated.MarkRow
import com.payroll.mobile.network.generated.Project
import com.payroll.mobile.network.generated.Rejected
import com.payroll.mobile.network.generated.Roster
import com.payroll.mobile.network.generated.RosterRow

class NetworkAttendanceRemote(
    private val apiClient: ApiClient,
) : AttendanceRemote {
    override suspend fun listProjects(): List<AttendanceProject> {
        val projects = apiClient.execute { listProjects() }
        return projects.mapNotNull { project -> project.toDomain() }
    }

    override suspend fun getRoster(projectId: String, date: String): AttendanceRoster {
        val roster = apiClient.execute { getRoster(projectId, date) }
        return roster.toDomain()
    }

    override suspend fun markAttendance(
        idempotencyKey: String,
        request: AttendanceBatchRequest,
    ): AttendanceBatchResponse {
        val body = BatchReq(
            projectId = request.projectId,
            date = request.date,
            source = request.source,
            rows = request.rows.map { row ->
                MarkRow(
                    placementId = row.placementId,
                    status = row.status,
                    isNightShift = row.isNightShift,
                    baseVersion = row.baseVersion,
                )
            },
        )
        val result = apiClient.execute {
            markAttendance(idempotencyKey, body)
        }
        return result.toDomain()
    }

    private fun Project.toDomain(): AttendanceProject? {
        val projectId = id ?: return null
        return AttendanceProject(id = projectId, name = name)
    }

    private fun Roster.toDomain(): AttendanceRoster =
        AttendanceRoster(
            projectId = projectId,
            date = date,
            locked = locked,
            rows = rows.map { it.toDomain() },
        )

    private fun RosterRow.toDomain(): AttendanceRosterRow =
        AttendanceRosterRow(
            placementId = placementId,
            employeeId = employeeId,
            name = name,
            dayId = dayId,
            status = status,
            isNightShift = isNightShift,
            version = version,
            expected = expected,
        )

    private fun BatchResult.toDomain(): AttendanceBatchResponse =
        AttendanceBatchResponse(
            accepted = accepted.map { it.toDomain() },
            rejected = rejected.map { it.toDomain() },
        )

    private fun Accepted.toDomain(): AttendanceAccepted =
        AttendanceAccepted(
            placementId = placementId,
            dayId = dayId,
            version = version,
        )

    private fun Rejected.toDomain(): AttendanceRejected =
        AttendanceRejected(
            placementId = placementId,
            code = code,
            message = message,
            current = current?.toDomain(),
        )
}
