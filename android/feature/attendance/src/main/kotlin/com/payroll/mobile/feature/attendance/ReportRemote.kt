package com.payroll.mobile.feature.attendance

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.CorrectReq
import com.payroll.mobile.network.generated.ExportReq
import com.payroll.mobile.network.generated.VerifyReq
import kotlinx.serialization.json.JsonObject

interface ReportRemote {
    suspend fun getOverview(): OverviewView

    suspend fun getAttendanceReport(
        month: String,
        projectId: String?,
    ): List<AttendanceReportRowView>

    suspend fun exportAttendance(
        idempotencyKey: String,
        month: String,
        projectId: String?,
    ): String

    suspend fun getDayHistory(dayId: String): List<DayChangeView>

    suspend fun correctDay(
        idempotencyKey: String,
        dayId: String,
        status: String,
        isNightShift: Boolean,
        reason: String,
        version: Int,
        grant: String?,
    ): CorrectDayResultView

    suspend fun verifyStepUpPin(
        action: String,
        resourceId: String?,
        pin: String,
    ): String
}

class NetworkReportRemote(
    private val apiClient: ApiClient,
) : ReportRemote {
    override suspend fun getOverview(): OverviewView {
        val data = apiClient.execute { getOverview() }
        return OverviewView(
            date = data.date,
            headcount = data.headcount,
            presentToday = data.presentToday,
            unmarkedToday = data.unmarkedToday,
            activeProjects = data.activeProjects,
            invoicedThisMonthPaise = data.invoicedThisMonthPaise,
            waitingRequests = data.waitingRequests,
        )
    }

    override suspend fun getAttendanceReport(
        month: String,
        projectId: String?,
    ): List<AttendanceReportRowView> =
        apiClient.execute {
            getAttendanceReport(month = month, projectId = projectId)
        }.map { row ->
            AttendanceReportRowView(
                employeeId = row.employeeId,
                name = row.name,
                present = row.present,
                halfDay = row.halfDay,
                wfh = row.wfh,
                leave = row.leave,
                absent = row.absent,
                holiday = row.holiday,
                weeklyOff = row.weeklyOff,
                unmarked = row.unmarked,
            )
        }

    override suspend fun exportAttendance(
        idempotencyKey: String,
        month: String,
        projectId: String?,
    ): String =
        apiClient.execute {
            exportAttendance(
                idempotencyKey,
                ExportReq(month = month, projectId = projectId),
            )
        }.fileId

    override suspend fun getDayHistory(dayId: String): List<DayChangeView> =
        apiClient.execute {
            getDayHistory(dayId)
        }.map { change ->
            DayChangeView(
                actorName = change.actorName,
                reason = change.reason,
                oldSummary = change.oldValues.toSummary(),
                newSummary = change.newValues.toSummary(),
                createdAt = change.createdAt,
            )
        }

    override suspend fun correctDay(
        idempotencyKey: String,
        dayId: String,
        status: String,
        isNightShift: Boolean,
        reason: String,
        version: Int,
        grant: String?,
    ): CorrectDayResultView {
        val result = apiClient.execute {
            correctDay(
                id = dayId,
                Idempotency_Key = idempotencyKey,
                body = CorrectReq(
                    status = status,
                    isNightShift = isNightShift,
                    reason = reason,
                    version = version,
                ),
                X_Step_Up_Grant = grant,
            )
        }
        return CorrectDayResultView(
            dayId = result.day.id,
            status = result.day.status,
            version = result.day.version,
            payEffect = result.payEffect,
            billEffect = result.billEffect,
        )
    }

    override suspend fun verifyStepUpPin(
        action: String,
        resourceId: String?,
        pin: String,
    ): String =
        apiClient.execute {
            stepUpVerify(
                VerifyReq(action = action, resourceId = resourceId, pin = pin),
            )
        }.grant

    private fun JsonObject.toSummary(): String =
        entries.joinToString(", ") { (key, value) ->
            "$key=${value.toString().trim('"')}"
        }.ifBlank { "—" }
}
