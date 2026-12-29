package com.payroll.mobile.feature.selfservice

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.AttendanceDay
import com.payroll.mobile.network.generated.DecisionReq
import com.payroll.mobile.network.generated.FinalizeReq
import com.payroll.mobile.network.generated.LeaveType
import com.payroll.mobile.network.generated.Message
import com.payroll.mobile.network.generated.ReasonReq
import com.payroll.mobile.network.generated.RequestReq
import com.payroll.mobile.network.generated.Timesheet
import com.payroll.mobile.network.generated.TimesheetDay
import com.payroll.mobile.network.generated.UploadReq
import com.payroll.mobile.network.generated.VerifyReq
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

interface SelfServiceRemote {
    suspend fun listMyAttendance(
        month: String,
        cursor: String?,
        limit: Int?,
    ): List<AttendanceDayView>

    suspend fun listLeaveTypes(cursor: String?, limit: Int?): List<LeaveTypeView>
    suspend fun getLeaveBalances(cursor: String?, limit: Int?): List<LeaveBalanceView>

    suspend fun listRequests(
        status: String?,
        type: String?,
        cursor: String?,
        limit: Int?,
    ): List<RequestView>

    suspend fun createRequest(
        idempotencyKey: String,
        grant: String?,
        input: RequestCreateInput,
    ): RequestView

    suspend fun getRequest(id: String): RequestView

    suspend fun addMessage(
        idempotencyKey: String,
        id: String,
        body: String,
    ): RequestView

    suspend fun decideRequest(
        idempotencyKey: String,
        id: String,
        input: DecisionInput,
    ): RequestView

    suspend fun cancelRequest(
        idempotencyKey: String,
        id: String,
        reason: String,
        version: Int,
    ): RequestView

    suspend fun saveTimesheet(
        idempotencyKey: String,
        input: TimesheetInput,
    ): TimesheetView

    suspend fun getTimesheet(id: String): TimesheetView

    suspend fun createUpload(
        idempotencyKey: String,
        kind: String,
        fileName: String,
        contentType: String,
        sizeBytes: Long,
    ): UploadTicket

    suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray)
    suspend fun finalizeUpload(idempotencyKey: String, fileId: String, sha256: String): String
    suspend fun createDownload(fileId: String): DownloadTicket
    suspend fun verifyStepUp(action: String, resourceId: String?, pin: String): String
}

class NetworkSelfServiceRemote(
    private val apiClient: ApiClient,
) : SelfServiceRemote {
    override suspend fun listMyAttendance(
        month: String,
        cursor: String?,
        limit: Int?,
    ): List<AttendanceDayView> = apiClient.execute {
        getMyAttendance(month = month, cursor = cursor, limit = limit)
    }.map { it.toModel() }

    override suspend fun listLeaveTypes(cursor: String?, limit: Int?): List<LeaveTypeView> =
        apiClient.execute { listLeaveTypes(cursor = cursor, limit = limit) }
            .map { it.toModel() }

    override suspend fun getLeaveBalances(cursor: String?, limit: Int?): List<LeaveBalanceView> =
        apiClient.execute { getLeaveBalances(cursor = cursor, limit = limit) }
            .map {
                LeaveBalanceView(
                    leaveTypeId = it.leaveTypeId,
                    name = it.name,
                    balanceDays = it.balanceDays,
                )
            }

    override suspend fun listRequests(
        status: String?,
        type: String?,
        cursor: String?,
        limit: Int?,
    ): List<RequestView> = apiClient.execute {
        listRequests(status = status, type = type, cursor = cursor, limit = limit)
    }.map { it.toModel() }

    override suspend fun createRequest(
        idempotencyKey: String,
        grant: String?,
        input: RequestCreateInput,
    ): RequestView = apiClient.execute {
        createRequest(
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = RequestReq(
                type = input.type,
                leaveTypeId = input.leaveTypeId,
                fromDate = input.fromDate,
                toDate = input.toDate,
                amountPaise = input.amountPaise,
                expenseDate = input.expenseDate,
                category = input.category,
                receiptFileId = input.receiptFileId,
                workDate = input.workDate,
                message = input.message,
                changes = if (input.changes.isEmpty()) {
                    null
                } else {
                    JsonObject(input.changes.mapValues { JsonPrimitive(it.value) })
                },
            ),
        )
    }.toModel()

    override suspend fun getRequest(id: String): RequestView =
        apiClient.execute { getRequest(id) }.toModel()

    override suspend fun addMessage(
        idempotencyKey: String,
        id: String,
        body: String,
    ): RequestView = apiClient.execute {
        addMessage(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = Message(body = body),
        )
    }.toModel()

    override suspend fun decideRequest(
        idempotencyKey: String,
        id: String,
        input: DecisionInput,
    ): RequestView = apiClient.execute {
        decideRequest(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = DecisionReq(
                decision = input.decision,
                comment = input.comment,
                approvedAmountPaise = input.approvedAmountPaise,
                version = input.version,
            ),
        )
    }.toModel()

    override suspend fun cancelRequest(
        idempotencyKey: String,
        id: String,
        reason: String,
        version: Int,
    ): RequestView = apiClient.execute {
        cancelRequest(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = ReasonReq(reason = reason, version = version),
        )
    }.toModel()

    override suspend fun saveTimesheet(
        idempotencyKey: String,
        input: TimesheetInput,
    ): TimesheetView = apiClient.execute {
        saveTimesheet(
            Idempotency_Key = idempotencyKey,
            body = Timesheet(
                weekStart = input.weekStart,
                days = input.days.map {
                    TimesheetDay(
                        workDate = it.workDate,
                        status = it.status,
                        note = it.note.takeIf { note -> note.isNotBlank() },
                    )
                },
                submit = input.submit,
                version = input.version,
            ),
        )
    }.toModel()

    override suspend fun getTimesheet(id: String): TimesheetView =
        apiClient.execute { getTimesheet(id) }.toModel()

    override suspend fun createUpload(
        idempotencyKey: String,
        kind: String,
        fileName: String,
        contentType: String,
        sizeBytes: Long,
    ): UploadTicket = apiClient.execute {
        createUpload(
            Idempotency_Key = idempotencyKey,
            body = UploadReq(
                kind = kind,
                fileName = fileName,
                contentType = contentType,
                sizeBytes = sizeBytes.toInt(),
            ),
        )
    }.let {
        UploadTicket(
            fileId = it.fileId,
            uploadUrl = it.uploadUrl,
            expiresAt = it.expiresAt,
        )
    }

    override suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray) {
        apiClient.uploadSignedUrl(url, contentType, bytes)
    }

    override suspend fun finalizeUpload(
        idempotencyKey: String,
        fileId: String,
        sha256: String,
    ): String = apiClient.execute {
        finalizeUpload(
            id = fileId,
            Idempotency_Key = idempotencyKey,
            body = FinalizeReq(sha256 = sha256),
        )
    }.fileId

    override suspend fun createDownload(fileId: String): DownloadTicket =
        apiClient.execute { createDownload(id = fileId) }.let {
            DownloadTicket(url = it.url, expiresAt = it.expiresAt)
        }

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String = apiClient.execute {
        stepUpVerify(
            VerifyReq(action = action, resourceId = resourceId, pin = pin),
        )
    }.grant
}

private fun AttendanceDay.toModel() = AttendanceDayView(
    id = id,
    workDate = workDate,
    status = status,
    isNightShift = isNightShift,
    paid = paid,
    billed = billed,
)

private fun LeaveType.toModel() = LeaveTypeView(
    id = id.orEmpty(),
    code = code,
    name = name,
    paid = paid,
    billable = billable,
    annualDays = annualDays,
    active = active ?: true,
)

private fun com.payroll.mobile.network.generated.Request.toModel() = RequestView(
    id = id,
    type = type,
    status = status,
    summary = summary,
    details = details.mapValues { (_, value) ->
        (value as? JsonPrimitive)?.content ?: value.toString()
    },
    messages = messages.orEmpty().map {
        RequestMessageView(
            id = it.id.orEmpty(),
            authorName = it.authorName.orEmpty(),
            body = it.body,
            createdAt = it.createdAt.orEmpty(),
        )
    },
    version = version,
)

private fun Timesheet.toModel() = TimesheetView(
    id = id.orEmpty(),
    weekStart = weekStart,
    days = days.map {
        TimesheetDayEdit(
            workDate = it.workDate,
            status = it.status,
            note = it.note.orEmpty(),
        )
    },
    submit = submit,
    status = status ?: if (submit) "SUBMITTED" else "DRAFT",
    version = version,
)
