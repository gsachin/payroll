package com.payroll.mobile.feature.selfservice

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeSelfServiceRemote : SelfServiceRemote {
    var nextError: ApiException? = null
    var failNextDecision = false
    var failNextCreateRequest = false
    var createRequestCalls = 0
    var createRequestKeys = mutableListOf<String>()
    var lastRequestInput: RequestCreateInput? = null
    var uploadCalls = 0
    var uploadUrlCalls = 0
    var finalizeCalls = 0
    var finalizeKeys = mutableListOf<String>()
    var verifyCalls = 0
    var lastVerifyAction: String? = null
    var lastVerifyResource: String? = null
    var decisionCalls = 0
    var decisionKeys = mutableListOf<String>()
    var lastDecision: DecisionInput? = null
    var timesheetCalls = 0
    var timesheetKeys = mutableListOf<String>()
    var messageCalls = 0
    var cancelCalls = 0
    var attendanceCalls = 0
    var lastAttendanceMonth: String? = null
    var listRequestCalls = 0

    private fun maybeFail() {
        nextError?.let { error ->
            nextError = null
            throw error
        }
    }

    override suspend fun listMyAttendance(
        month: String,
        cursor: String?,
        limit: Int?,
    ): List<AttendanceDayView> {
        attendanceCalls += 1
        lastAttendanceMonth = month
        maybeFail()
        return listOf(
            AttendanceDayView(
                id = "day-1",
                workDate = "2026-12-01",
                status = "PRESENT",
                isNightShift = false,
                paid = true,
                billed = true,
            ),
        )
    }

    override suspend fun listLeaveTypes(cursor: String?, limit: Int?): List<LeaveTypeView> =
        listOf(
            LeaveTypeView(
                id = "leave-1",
                code = "CASUAL",
                name = "Casual leave",
                paid = true,
                billable = false,
                annualDays = 12.0,
                active = true,
            ),
        )

    override suspend fun getLeaveBalances(cursor: String?, limit: Int?): List<LeaveBalanceView> =
        listOf(
            LeaveBalanceView(
                leaveTypeId = "leave-1",
                name = "Casual leave",
                balanceDays = 8.5,
            ),
        )

    override suspend fun listRequests(
        status: String?,
        type: String?,
        cursor: String?,
        limit: Int?,
    ): List<RequestView> {
        listRequestCalls += 1
        maybeFail()
        return listOf(sampleRequest())
    }

    override suspend fun createRequest(
        idempotencyKey: String,
        grant: String?,
        input: RequestCreateInput,
    ): RequestView {
        createRequestCalls += 1
        createRequestKeys += idempotencyKey
        lastRequestInput = input.copy(grant = grant)
        if (failNextCreateRequest) {
            failNextCreateRequest = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
        maybeFail()
        return sampleRequest(type = input.type, details = input.asDetails())
    }

    override suspend fun getRequest(id: String): RequestView = sampleRequest().copy(id = id)

    override suspend fun addMessage(
        idempotencyKey: String,
        id: String,
        body: String,
    ): RequestView {
        messageCalls += 1
        maybeFail()
        return sampleRequest().copy(
            messages = listOf(
                RequestMessageView(
                    id = "message-1",
                    authorName = "Asha Demo",
                    body = body,
                    createdAt = "2026-12-29T10:00:00Z",
                ),
            ),
        )
    }

    override suspend fun decideRequest(
        idempotencyKey: String,
        id: String,
        input: DecisionInput,
    ): RequestView {
        decisionCalls += 1
        decisionKeys += idempotencyKey
        lastDecision = input
        if (failNextDecision) {
            failNextDecision = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
        maybeFail()
        return sampleRequest(status = "APPROVED").copy(id = id)
    }

    override suspend fun cancelRequest(
        idempotencyKey: String,
        id: String,
        reason: String,
        version: Int,
    ): RequestView {
        cancelCalls += 1
        maybeFail()
        return sampleRequest(status = "CANCELLED").copy(id = id)
    }

    override suspend fun saveTimesheet(
        idempotencyKey: String,
        input: TimesheetInput,
    ): TimesheetView {
        timesheetCalls += 1
        timesheetKeys += idempotencyKey
        maybeFail()
        return TimesheetView(
            id = "week-1",
            weekStart = input.weekStart,
            days = input.days,
            submit = input.submit,
            status = if (input.submit) "SUBMITTED" else "DRAFT",
            version = 1,
        )
    }

    override suspend fun getTimesheet(id: String): TimesheetView =
        TimesheetView(
            id = id,
            weekStart = "2026-12-28",
            days = listOf(TimesheetDayEdit("2026-12-28", "PRESENT", "")),
            submit = true,
            status = "SUBMITTED",
            version = 2,
        )

    override suspend fun createUpload(
        idempotencyKey: String,
        kind: String,
        fileName: String,
        contentType: String,
        sizeBytes: Long,
    ): UploadTicket {
        uploadCalls += 1
        maybeFail()
        return UploadTicket(
            fileId = "file-1",
            uploadUrl = "https://upload.example.test/file-1",
            expiresAt = "2026-12-29T12:00:00Z",
        )
    }

    override suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray) {
        uploadUrlCalls += 1
        maybeFail()
    }

    override suspend fun finalizeUpload(
        idempotencyKey: String,
        fileId: String,
        sha256: String,
    ): String {
        finalizeCalls += 1
        finalizeKeys += idempotencyKey
        maybeFail()
        return fileId
    }

    override suspend fun createDownload(fileId: String): DownloadTicket =
        DownloadTicket(
            url = "https://files.example.test/$fileId",
            expiresAt = "2026-12-29T12:00:00Z",
        )

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String {
        verifyCalls += 1
        lastVerifyAction = action
        lastVerifyResource = resourceId
        if (pin != "1234") {
            throw ApiException("STEP_UP_INVALID", "PIN is incorrect.", null, 400)
        }
        return "grant-$action"
    }

    private fun sampleRequest(
        type: String = "LEAVE",
        status: String = "WAITING",
        details: Map<String, String> = mapOf("leaveTypeId" to "leave-1"),
    ) = RequestView(
        id = "request-1",
        type = type,
        status = status,
        summary = "Sample request",
        details = details,
        messages = emptyList(),
        version = 3,
    )
}

class SelfServiceScreensTest {
    private val employeeAccess = SelfServiceAccess.forRole(
        role = "EMPLOYEE",
        capabilities = setOf(
            "auth.self",
            "requests.self_service",
            "files.view_download",
            "payroll.view",
            "advances.manage",
        ),
    )

    private val supervisorAccess = SelfServiceAccess.forRole(
        role = "SUPERVISOR",
        capabilities = setOf(
            "auth.self",
            "requests.self_service",
            "requests.approve",
            "files.view_download",
        ),
    )

    private val viewerAccess = SelfServiceAccess.forRole(
        role = "VIEWER",
        capabilities = setOf(
            "auth.self",
            "requests.self_service",
            "files.view_download",
        ),
    )

    @Test
    fun `A07-01 camera permission denied still allows file pick`() = runBlocking {
        val denied = ReceiptCaptureState().onCameraPermissionDenied()
        assertTrue("Camera denial must be reported", denied.cameraPermissionDenied)
        assertNotNull("Camera denial must explain the fallback", denied.permissionMessage)
        assertTrue("File picker must remain available", denied.pickFromFilesAvailable)

        val receipt = ReceiptFile(
            fileName = "receipt.jpg",
            contentType = "image/jpeg",
            bytes = byteArrayOf(1, 2, 3, 4),
        )
        val picked = denied.onFilePicked(receipt)
        assertNotNull("Picked file must be accepted after camera denial", picked.selectedFile)
        assertEquals("receipt.jpg", picked.selectedFile?.fileName)

        val remote = FakeSelfServiceRemote()
        val repository = SelfServiceRepository(
            remote = remote,
            access = employeeAccess,
            idGenerator = { "key-1" },
        )
        val created = repository.createExpenseRequest(
            input = ExpenseRequestInput(
                amountPaise = 125000,
                expenseDate = "2026-12-28",
                category = "TRAVEL",
                description = "Taxi to site",
            ),
            selectedFile = picked.selectedFile,
        )

        assertEquals("EXPENSE", created.type)
        assertEquals(1, remote.uploadCalls)
        assertEquals(1, remote.uploadUrlCalls)
        assertEquals(1, remote.finalizeCalls)
        assertEquals(1, remote.createRequestCalls)
        assertEquals("file-1", remote.lastRequestInput?.receiptFileId)
        assertEquals(125000L, remote.lastRequestInput?.amountPaise)
        assertEquals("TRAVEL", remote.lastRequestInput?.category)
        assertEquals("2026-12-28", remote.lastRequestInput?.expenseDate)
    }

    @Test
    fun `A07-02 role and capability denial`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        val viewerRepository = SelfServiceRepository(remote = remote, access = viewerAccess)
        assertFalse(viewerAccess.canSelfService)
        assertFalse(viewerAccess.canApprove)

        val viewerResult = runCatching {
            viewerRepository.createLeaveRequest(
                LeaveRequestInput(
                    leaveTypeId = "leave-1",
                    fromDate = "2026-12-29",
                    toDate = "2026-12-30",
                    reason = "Family",
                ),
            )
        }.exceptionOrNull()
        assertTrue(viewerResult is ApiException)
        assertEquals("FORBIDDEN", (viewerResult as ApiException).code)
        assertEquals(0, remote.createRequestCalls)

        val employeeRepository = SelfServiceRepository(remote = remote, access = employeeAccess)
        val decisionResult = runCatching {
            employeeRepository.decideRequest(
                id = "request-1",
                input = DecisionInput(decision = "APPROVE", comment = "ok", version = 3),
            )
        }.exceptionOrNull()
        assertTrue(decisionResult is ApiException)
        assertEquals("FORBIDDEN", (decisionResult as ApiException).code)
        assertEquals(0, remote.decisionCalls)

        val supervisorRepository = SelfServiceRepository(remote = remote, access = supervisorAccess)
        assertTrue(supervisorAccess.canApprove)
        val approved = supervisorRepository.decideRequest(
            id = "request-1",
            input = DecisionInput(decision = "APPROVE", comment = "ok", version = 3),
        )
        assertEquals("APPROVED", approved.status)
        assertEquals(1, remote.decisionCalls)
    }

    @Test
    fun `A07-03 expense requires receipt and uploads`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        val repository = SelfServiceRepository(remote = remote, access = employeeAccess)
        val input = ExpenseRequestInput(
            amountPaise = 50000,
            expenseDate = "2026-12-28",
            category = "FOOD",
            description = "Site lunch",
        )

        val missing = runCatching {
            repository.createExpenseRequest(input = input, selectedFile = null)
        }.exceptionOrNull()
        assertTrue(missing is ApiException)
        assertEquals("VALIDATION_FAILED", (missing as ApiException).code)
        assertEquals(0, remote.createRequestCalls)
        assertEquals(0, remote.uploadCalls)

        val empty = runCatching {
            repository.createExpenseRequest(
                input = input,
                selectedFile = ReceiptFile("empty.jpg", "image/jpeg", ByteArray(0)),
            )
        }.exceptionOrNull()
        assertTrue(empty is ApiException)
        assertEquals("VALIDATION_FAILED", (empty as ApiException).code)
        assertEquals(0, remote.createRequestCalls)

        val created = repository.createExpenseRequest(
            input = input,
            selectedFile = ReceiptFile("lunch.png", "image/png", byteArrayOf(9, 8, 7)),
        )
        assertEquals("EXPENSE", created.type)
        assertEquals(1, remote.uploadCalls)
        assertEquals(1, remote.uploadUrlCalls)
        assertEquals(1, remote.finalizeCalls)
        assertEquals("file-1", remote.lastRequestInput?.receiptFileId)
    }

    @Test
    fun `A07-04 leave query profile and timesheet requests`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        var generated = 0
        val repository = SelfServiceRepository(
            remote = remote,
            access = employeeAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )

        val types = repository.loadLeaveTypes()
        val balances = repository.loadLeaveBalances()
        assertEquals(1, types.size)
        assertEquals("CASUAL", types.single().code)
        assertEquals(8.5, balances.single().balanceDays, 0.0)

        val leave = repository.createLeaveRequest(
            LeaveRequestInput(
                leaveTypeId = "leave-1",
                fromDate = "2026-12-29",
                toDate = "2026-12-30",
                reason = "Family",
            ),
        )
        assertEquals("LEAVE", leave.type)
        assertEquals("LEAVE", remote.lastRequestInput?.type)
        assertEquals("leave-1", remote.lastRequestInput?.leaveTypeId)
        assertEquals("2026-12-29", remote.lastRequestInput?.fromDate)
        assertEquals("2026-12-30", remote.lastRequestInput?.toDate)
        assertEquals("Family", remote.lastRequestInput?.message)

        val query = repository.createPayQuery(
            PayQueryRequestInput(
                category = "PAY",
                workDate = "2026-12-01",
                message = "My day is marked absent.",
            ),
        )
        assertEquals("PAY_QUERY", query.type)
        assertEquals("PAY_QUERY", remote.lastRequestInput?.type)
        assertEquals("2026-12-01", remote.lastRequestInput?.workDate)

        val ask = repository.createAskAdmin(
            AskAdminRequestInput(category = "ADVANCE", message = "Advance status?"),
        )
        assertEquals("ASK_PAYROLL_ADMIN", ask.type)
        assertEquals("ADVANCE", remote.lastRequestInput?.category)

        val profile = repository.createProfileChange(
            input = ProfileChangeInput(
                changes = mapOf(
                    "fullName" to "Asha Demo",
                    "mobile" to "+919876543210",
                ),
            ),
            pin = "1234",
            actorId = "user-1",
        )
        assertEquals("PROFILE_CHANGE", profile.type)
        assertEquals(1, remote.verifyCalls)
        assertEquals("createRequest", remote.lastVerifyAction)
        assertEquals("user-1", remote.lastVerifyResource)
        assertEquals("grant-createRequest", remote.lastRequestInput?.grant)
        assertEquals("+919876543210", remote.lastRequestInput?.changes?.get("mobile"))

        val timesheet = repository.saveTimesheet(
            TimesheetInput(
                weekStart = "2026-12-28",
                days = listOf(
                    TimesheetDayEdit("2026-12-28", "PRESENT", ""),
                    TimesheetDayEdit("2026-12-31", "HALF_DAY", "Left at noon"),
                ),
                submit = true,
                version = 0,
            ),
        )
        assertEquals("SUBMITTED", timesheet.status)
        assertEquals(2, timesheet.days.size)
        assertEquals("HALF_DAY", timesheet.days[1].status)
        assertEquals("SUBMITTED", repository.getTimesheet("week-1").status)

        val attendance = repository.loadMyAttendance("2026-12")
        assertEquals("2026-12", remote.lastAttendanceMonth)
        assertEquals("PRESENT", attendance.single().status)
    }

    @Test
    fun `A07-05 approvals decision uses version and idempotency`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        var generated = 0
        val repository = SelfServiceRepository(
            remote = remote,
            access = supervisorAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )
        remote.failNextDecision = true
        val input = DecisionInput(
            decision = "RETURN",
            comment = "Please attach the bill.",
            version = 4,
        )
        val first = runCatching {
            repository.decideRequest(id = "request-1", input = input)
        }.exceptionOrNull()
        assertTrue(first is ApiException)
        assertEquals(1, remote.decisionCalls)

        val retried = repository.decideRequest(id = "request-1", input = input)
        assertEquals("APPROVED", retried.status)
        assertEquals(2, remote.decisionCalls)
        assertEquals("key-1", remote.decisionKeys[0])
        assertEquals("key-1", remote.decisionKeys[1])
        assertEquals(4, remote.lastDecision?.version)
        assertEquals("RETURN", remote.lastDecision?.decision)
        assertEquals("Please attach the bill.", remote.lastDecision?.comment)

        val list = repository.listRequests(status = "WAITING", type = "LEAVE")
        assertEquals(1, list.size)
        val message = repository.addMessage("request-1", "Any update?")
        assertEquals("Any update?", message.messages.single().body)
        val cancelled = repository.cancelRequest(
            id = "request-1",
            reason = "No longer needed",
            version = 4,
        )
        assertEquals("CANCELLED", cancelled.status)
        assertEquals(1, remote.messageCalls)
        assertEquals(1, remote.cancelCalls)
    }

    @Test
    fun `A07-06 my attendance loads by month`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        val repository = SelfServiceRepository(remote = remote, access = employeeAccess)
        val days = repository.loadMyAttendance("2026-12")
        assertEquals(1, remote.attendanceCalls)
        assertEquals("2026-12", remote.lastAttendanceMonth)
        assertEquals("2026-12-01", days.single().workDate)
        assertTrue(days.single().paid)

        val state = SelfServiceUiState(access = employeeAccess)
        assertTrue(state.loading == false)
        assertTrue(state.errorMessage == null)
        assertFalse(state.denied)
        assertFalse(state.offline)
    }

    @Test
    fun `A07-07 self-service forms default safely and sign out clears private state`() {
        val initial = SelfServiceUiState(access = employeeAccess)
        assertFalse("Amounts must be hidden by default", initial.amountsVisible)
        assertTrue(initial.leaveForm.fieldErrors.isEmpty())
        assertTrue(initial.expenseForm.fieldErrors.isEmpty())
        assertTrue(initial.timesheetForm.days.isEmpty())
        assertFalse(initial.profileRequiresStepUp)

        assertEquals(125050L, SelfServiceMoney.parseInrToPaise("1,250.50"))
        assertNull(SelfServiceMoney.parseInrToPaise("12.345"))
        assertNull(SelfServiceMoney.parseInrToPaise("-1"))
        assertEquals(SelfServiceMoney.MASK, SelfServiceMoney.format(125050L, false))
        assertEquals("₹1250.50", SelfServiceMoney.format(125050L, true))

        val receipt = ReceiptCaptureState().onCameraPermissionDenied().onFilePicked(
            ReceiptFile("receipt.jpg", "image/jpeg", byteArrayOf(1, 2, 3)),
        )
        val populated = initial.copy(
            loading = true,
            submitting = true,
            amountsVisible = true,
            attendanceDays = listOf(
                AttendanceDayView("day-1", "2026-12-01", "PRESENT", false, true, true),
            ),
            leaveTypes = listOf(
                LeaveTypeView("leave-1", "CASUAL", "Casual", true, false, 12.0, true),
            ),
            selectedRequest = RequestView(
                "request-1",
                "LEAVE",
                "WAITING",
                "Leave",
                emptyMap(),
                emptyList(),
                1,
            ),
            receiptCapture = receipt,
            savedMessage = "Saved",
            downloadUrl = "https://files.example.test/receipt",
            errorMessage = "Error",
            requestId = "req-1",
            denied = true,
            offline = true,
        )

        val signedOut = populated.afterSignOut()
        assertFalse(signedOut.loading)
        assertFalse(signedOut.submitting)
        assertFalse(signedOut.amountsVisible)
        assertFalse(signedOut.denied)
        assertFalse(signedOut.offline)
        assertTrue(signedOut.attendanceDays.isEmpty())
        assertTrue(signedOut.leaveTypes.isEmpty())
        assertNull(signedOut.selectedRequest)
        assertNull(signedOut.receiptCapture.selectedFile)
        assertNull(signedOut.savedMessage)
        assertNull(signedOut.downloadUrl)
        assertNull(signedOut.errorMessage)
        assertNull(signedOut.requestId)

        assertTrue(employeeAccess.canOpenTool("my_attendance"))
        assertTrue(employeeAccess.canOpenTool("apply_leave"))
        assertFalse(employeeAccess.canOpenTool("approve_requests"))
        assertTrue(supervisorAccess.canOpenTool("approve_requests"))
        assertFalse(viewerAccess.canOpenTool("claim_expense"))
    }

    @Test
    fun `A07-08 expense retry after lost response reuses finalized receipt and key`() = runBlocking {
        val remote = FakeSelfServiceRemote()
        var generated = 0
        val repository = SelfServiceRepository(
            remote = remote,
            access = employeeAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )
        val input = ExpenseRequestInput(
            amountPaise = 50000,
            expenseDate = "2026-12-28",
            category = "FOOD",
            description = "Site lunch",
        )
        val receipt = ReceiptFile("lunch.png", "image/png", byteArrayOf(9, 8, 7, 6))

        remote.failNextCreateRequest = true
        val first = runCatching {
            repository.createExpenseRequest(input = input, selectedFile = receipt)
        }.exceptionOrNull()
        assertTrue(first is ApiException)
        assertEquals(1, remote.uploadCalls)
        assertEquals(1, remote.finalizeCalls)
        assertEquals(1, remote.createRequestCalls)

        val retried = repository.createExpenseRequest(input = input, selectedFile = receipt)
        assertEquals("EXPENSE", retried.type)
        assertEquals(1, remote.uploadCalls)
        assertEquals(1, remote.finalizeCalls)
        assertEquals(2, remote.createRequestCalls)
        assertEquals(remote.createRequestKeys[0], remote.createRequestKeys[1])
        assertEquals("file-1", remote.lastRequestInput?.receiptFileId)
    }
}
