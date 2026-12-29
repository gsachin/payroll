package com.payroll.mobile.network

import com.payroll.mobile.network.generated.ApiEnvelope
import com.payroll.mobile.network.generated.ApiErrorEnvelope
import com.payroll.mobile.network.generated.BatchResult
import com.payroll.mobile.network.generated.Capabilities
import com.payroll.mobile.network.generated.GeneratedContract
import com.payroll.mobile.network.generated.Grant
import com.payroll.mobile.network.generated.MobileApi
import com.payroll.mobile.network.generated.Roster
import com.payroll.mobile.network.generated.Tokens
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.http.Header
import retrofit2.http.Query

class GeneratedClientTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun `generated token envelope decodes server response`() {
        val raw = """
            {
              "data": {
                "accessToken": "access-1",
                "refreshToken": "refresh-1",
                "expiresIn": 900
              },
              "requestId": "req-1"
            }
        """.trimIndent()

        val decoded = json.decodeFromString(
            ApiEnvelope.serializer(Tokens.serializer()),
            raw,
        )

        assertEquals("access-1", decoded.data.accessToken)
        assertEquals("refresh-1", decoded.data.refreshToken)
        assertEquals(900, decoded.data.expiresIn)
        assertEquals("req-1", decoded.requestId)
    }

    @Test
    fun `generated error envelope decodes validation fields`() {
        val raw = """
            {
              "error": {
                "code": "VALIDATION_FAILED",
                "message": "Request validation failed.",
                "fields": [
                  {"path": "password", "code": "TOO_SMALL", "message": "Password is required."}
                ]
              },
              "requestId": "req-2"
            }
        """.trimIndent()

        val decoded = json.decodeFromString(ApiErrorEnvelope.serializer(), raw)

        assertEquals("VALIDATION_FAILED", decoded.error.code)
        assertEquals("req-2", decoded.requestId)
        assertEquals("password", decoded.error.fields?.single()?.path)
    }

    @Test
    fun `A02-01 generated contract includes capability and step-up operations`() {
        assertEquals("GET /me/capabilities", GeneratedContract.operations["getCapabilities"])
        assertEquals("POST /me/device-keys", GeneratedContract.operations["registerDeviceKey"])
        assertEquals("POST /me/step-up/pin", GeneratedContract.operations["setPin"])
        assertEquals("POST /me/step-up/challenge", GeneratedContract.operations["stepUpChallenge"])
        assertEquals("POST /me/step-up/verify", GeneratedContract.operations["stepUpVerify"])
        assertEquals(
            setOf("capabilities", "gatedActions", "policyVersion"),
            GeneratedContract.requiredFields["Capabilities"],
        )
        assertEquals(setOf("grant", "expiresAt"), GeneratedContract.requiredFields["Grant"])
    }

    @Test
    fun `A02-01 generated models decode capabilities and grant`() {
        val capabilitiesJson = """
            {
              "capabilities": ["auth.self", "attendance.mark"],
              "gatedActions": ["giveAdvance"],
              "policyVersion": "v1"
            }
        """.trimIndent()
        val capabilities = json.decodeFromString(Capabilities.serializer(), capabilitiesJson)
        assertEquals(listOf("auth.self", "attendance.mark"), capabilities.capabilities)
        assertEquals(listOf("giveAdvance"), capabilities.gatedActions)
        assertEquals("v1", capabilities.policyVersion)

        val grant = json.decodeFromString(
            Grant.serializer(),
            """{"grant":"single-use","expiresAt":"2026-12-29T12:00:00Z"}""",
        )
        assertEquals("single-use", grant.grant)
        assertEquals("2026-12-29T12:00:00Z", grant.expiresAt)
    }

    @Test
    fun `A03 generated contract includes attendance operations and models`() {
        assertEquals("GET /projects", GeneratedContract.operations["listProjects"])
        assertEquals("GET /attendance/roster", GeneratedContract.operations["getRoster"])
        assertEquals("POST /attendance/batches", GeneratedContract.operations["markAttendance"])
        assertEquals(
            setOf("projectId", "date", "locked", "rows"),
            GeneratedContract.requiredFields["Roster"],
        )
        assertEquals(
            setOf("projectId", "date", "source", "rows"),
            GeneratedContract.requiredFields["BatchReq"],
        )
        assertEquals(
            setOf("accepted", "rejected"),
            GeneratedContract.requiredFields["BatchResult"],
        )

        val roster = json.decodeFromString(
            Roster.serializer(),
            """
                {
                  "projectId": "project-1",
                  "date": "2026-12-25",
                  "locked": false,
                  "rows": [
                    {
                      "placementId": "placement-1",
                      "employeeId": "employee-1",
                      "name": "Asha Demo",
                      "isNightShift": false,
                      "version": 0,
                      "expected": true
                    }
                  ]
                }
            """.trimIndent(),
        )
        assertEquals(1, roster.rows.size)
        assertEquals("placement-1", roster.rows.single().placementId)

        val batchResult = json.decodeFromString(
            BatchResult.serializer(),
            """
                {
                  "accepted": [
                    {"placementId": "placement-1", "dayId": "day-1", "version": 1}
                  ],
                  "rejected": [
                    {
                      "placementId": "placement-2",
                      "code": "VERSION_CONFLICT",
                      "message": "Attendance was modified by another request.",
                      "current": {
                        "placementId": "placement-2",
                        "employeeId": "employee-2",
                        "name": "Ravi Sample",
                        "dayId": "day-2",
                        "status": "HALF_DAY",
                        "isNightShift": false,
                        "version": 3,
                        "expected": true
                      }
                    }
                  ]
                }
            """.trimIndent(),
        )
        assertEquals("day-1", batchResult.accepted.single().dayId)
        assertEquals("HALF_DAY", batchResult.rejected.single().current?.status)
        assertEquals(3, batchResult.rejected.single().current?.version)

        val markAttendance = MobileApi::class.java.declaredMethods
            .first { it.name == "markAttendance" }
        val headers = markAttendance.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(headers.contains("Idempotency-Key"))

        val getRoster = MobileApi::class.java.declaredMethods
            .first { it.name == "getRoster" }
        val queries = getRoster.parameterAnnotations
            .flatMap { it.filterIsInstance<Query>() }
            .map { it.value }
        assertTrue(queries.containsAll(listOf("projectId", "date")))
    }

    @Test
    fun `A04 generated contract includes people and setup operations`() {
        assertEquals("GET /people", GeneratedContract.operations["listPeople"])
        assertEquals("POST /people", GeneratedContract.operations["createPerson"])
        assertEquals("PATCH /people/{id}", GeneratedContract.operations["updatePerson"])
        assertEquals("DELETE /people/{id}", GeneratedContract.operations["deleteTestPerson"])
        assertEquals("POST /people/{id}/archive", GeneratedContract.operations["archivePerson"])
        assertEquals("POST /files/upload-url", GeneratedContract.operations["createUpload"])
        assertEquals("POST /files/{id}/finalize", GeneratedContract.operations["finalizeUpload"])
        assertEquals("POST /people/import/preview", GeneratedContract.operations["previewImport"])
        assertEquals(
            "POST /people/import/{batchId}/commit",
            GeneratedContract.operations["commitImport"],
        )
        assertEquals("GET /clients", GeneratedContract.operations["listClients"])
        assertEquals("PATCH /clients/{id}", GeneratedContract.operations["updateClient"])
        assertEquals("PATCH /projects/{id}", GeneratedContract.operations["updateProject"])
        assertEquals("PATCH /roles/{id}", GeneratedContract.operations["updateJobRole"])
        assertEquals("PATCH /placements/{id}", GeneratedContract.operations["updatePlacement"])

        val updatePerson = MobileApi::class.java.declaredMethods
            .first { it.name == "updatePerson" }
        val headers = updatePerson.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(headers.containsAll(listOf("Idempotency-Key", "X-Step-Up-Grant")))
    }

    @Test
    fun `A05 generated contract includes payroll advances and settlement operations`() {
        assertEquals("GET /payroll/summary", GeneratedContract.operations["getPayrollSummary"])
        assertEquals("POST /payroll/runs", GeneratedContract.operations["draftPayRun"])
        assertEquals("POST /payroll/runs/{id}/lock", GeneratedContract.operations["lockPayRun"])
        assertEquals("POST /payroll/lines/{id}/pay", GeneratedContract.operations["payLine"])
        assertEquals("GET /payroll/adjustments", GeneratedContract.operations["listAdjustments"])
        assertEquals("GET /me/payslips", GeneratedContract.operations["listMyPayslips"])
        assertEquals("GET /advances", GeneratedContract.operations["listAdvances"])
        assertEquals("POST /advances", GeneratedContract.operations["giveAdvance"])
        assertEquals("GET /me/advances", GeneratedContract.operations["listMyAdvances"])
        assertEquals("POST /people/{id}/exit", GeneratedContract.operations["exitPerson"])
        assertEquals("GET /settlements/{id}", GeneratedContract.operations["getSettlement"])
        assertEquals("POST /settlements/{id}/finalise", GeneratedContract.operations["finaliseSettlement"])
        assertEquals("POST /settlements/{id}/pay", GeneratedContract.operations["paySettlement"])

        val payLine = MobileApi::class.java.declaredMethods
            .first { it.name == "payLine" }
        val payHeaders = payLine.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(payHeaders.containsAll(listOf("Idempotency-Key", "X-Step-Up-Grant")))

        val payLineModel = json.decodeFromString(
            com.payroll.mobile.network.generated.PayLine.serializer(),
            """
                {
                  "id": "line-1",
                  "employeeId": "employee-1",
                  "name": "Asha Demo",
                  "payableDays": 10,
                  "grossPaise": 800000,
                  "netPaise": 760000,
                  "status": "PENDING",
                  "items": [{"kind": "BASE", "description": "Present days", "amountPaise": 800000}],
                  "version": 1
                }
            """.trimIndent(),
        )
        assertEquals(760000L, payLineModel.netPaise)
        assertEquals(1, payLineModel.items.size)
    }

    @Test
    fun `A06 generated contract includes billing operations and models`() {
        assertEquals("GET /invoices/preview", GeneratedContract.operations["previewInvoice"])
        assertEquals("POST /invoices", GeneratedContract.operations["createInvoice"])
        assertEquals("GET /invoices", GeneratedContract.operations["listInvoices"])
        assertEquals("GET /invoices/{id}", GeneratedContract.operations["getInvoice"])
        assertEquals("GET /invoices/{id}/payments", GeneratedContract.operations["listPayments"])
        assertEquals("POST /invoices/{id}/payments", GeneratedContract.operations["recordPayment"])
        assertEquals("POST /files/{id}/download-url", GeneratedContract.operations["createDownload"])

        val createInvoice = MobileApi::class.java.declaredMethods
            .first { it.name == "createInvoice" }
        val invoiceHeaders = createInvoice.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(invoiceHeaders.containsAll(listOf("Idempotency-Key", "X-Step-Up-Grant")))

        val recordPayment = MobileApi::class.java.declaredMethods
            .first { it.name == "recordPayment" }
        val paymentHeaders = recordPayment.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(paymentHeaders.containsAll(listOf("Idempotency-Key", "X-Step-Up-Grant")))

        val invoice = json.decodeFromString(
            com.payroll.mobile.network.generated.Invoice.serializer(),
            """
                {
                  "id": "invoice-1",
                  "invoiceNumber": "INV-2026-00013",
                  "status": "GENERATED",
                  "isOverdue": false,
                  "lines": [
                    {
                      "workDate": "2026-12-01",
                      "name": "Asha Demo",
                      "kind": "ATTENDANCE",
                      "dayFraction": 1,
                      "billRatePaise": 100000,
                      "allowancePaise": 2000,
                      "lineTotalPaise": 102000
                    }
                  ],
                  "subtotalPaise": 102000,
                  "cgstPaise": 9180,
                  "sgstPaise": 9180,
                  "igstPaise": 0,
                  "totalPaise": 120360,
                  "outstandingPaise": 120360,
                  "dueDate": "2027-01-15",
                  "warnings": [],
                  "version": 1
                }
            """.trimIndent(),
        )
        assertEquals("GENERATED", invoice.status)
        assertEquals(120360L, invoice.totalPaise)
        assertEquals(102000L, invoice.lines.single().lineTotalPaise)
        assertTrue(
            GeneratedContract.requiredFields["InvoiceReq"]
                ?.containsAll(listOf("projectId", "month", "kind")) == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["PaymentReq"]
                ?.containsAll(listOf("amountPaise", "receivedOn", "method")) == true,
        )
    }

    @Test
    fun `A07 generated contract includes self-service and approval operations`() {
        assertEquals("GET /me/attendance", GeneratedContract.operations["getMyAttendance"])
        assertEquals("GET /me/leave/balances", GeneratedContract.operations["getLeaveBalances"])
        assertEquals("GET /leave-types", GeneratedContract.operations["listLeaveTypes"])
        assertEquals("POST /timesheets", GeneratedContract.operations["saveTimesheet"])
        assertEquals("GET /timesheets/{id}", GeneratedContract.operations["getTimesheet"])
        assertEquals("GET /requests", GeneratedContract.operations["listRequests"])
        assertEquals("POST /requests", GeneratedContract.operations["createRequest"])
        assertEquals("GET /requests/{id}", GeneratedContract.operations["getRequest"])
        assertEquals("POST /requests/{id}/messages", GeneratedContract.operations["addMessage"])
        assertEquals("POST /requests/{id}/decision", GeneratedContract.operations["decideRequest"])
        assertEquals("POST /requests/{id}/cancel", GeneratedContract.operations["cancelRequest"])
        assertEquals("POST /files/upload-url", GeneratedContract.operations["createUpload"])
        assertEquals("POST /files/{id}/finalize", GeneratedContract.operations["finalizeUpload"])
        assertEquals("POST /files/{id}/download-url", GeneratedContract.operations["createDownload"])

        val createRequest = MobileApi::class.java.declaredMethods
            .first { it.name == "createRequest" }
        val createHeaders = createRequest.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(createHeaders.containsAll(listOf("Idempotency-Key", "X-Step-Up-Grant")))

        val decideRequest = MobileApi::class.java.declaredMethods
            .first { it.name == "decideRequest" }
        val decisionHeaders = decideRequest.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(decisionHeaders.contains("Idempotency-Key"))

        val saveTimesheet = MobileApi::class.java.declaredMethods
            .first { it.name == "saveTimesheet" }
        val timesheetHeaders = saveTimesheet.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(timesheetHeaders.contains("Idempotency-Key"))

        val request = json.decodeFromString(
            com.payroll.mobile.network.generated.Request.serializer(),
            """
                {
                  "id": "request-1",
                  "type": "LEAVE",
                  "status": "WAITING",
                  "summary": "Leave Casual: 2026-12-29 to 2026-12-30",
                  "details": {"leaveTypeId": "leave-1", "fromDate": "2026-12-29"},
                  "messages": [
                    {
                      "id": "message-1",
                      "authorName": "Asha Demo",
                      "body": "Family",
                      "createdAt": "2026-12-29T10:00:00Z"
                    }
                  ],
                  "version": 1
                }
            """.trimIndent(),
        )
        assertEquals("WAITING", request.status)
        assertEquals("message-1", request.messages?.single()?.id)

        val balance = json.decodeFromString(
            com.payroll.mobile.network.generated.LeaveBalance.serializer(),
            """{"leaveTypeId":"leave-1","name":"Casual","balanceDays":8.5}""",
        )
        assertEquals(8.5, balance.balanceDays, 0.0)

        assertTrue(
            GeneratedContract.requiredFields["RequestReq"]?.contains("type") == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["Timesheet"]
                ?.containsAll(listOf("weekStart", "days", "submit", "version")) == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["DecisionReq"]
                ?.containsAll(listOf("decision", "version")) == true,
        )
    }

    @Test
    fun `A08 generated contract includes activity notification push and settings operations`() {
        assertEquals("GET /activity", GeneratedContract.operations["listActivity"])
        assertEquals(
            "POST /activity/{id}/comments",
            GeneratedContract.operations["commentActivity"],
        )
        assertEquals("GET /notifications", GeneratedContract.operations["listNotifications"])
        assertEquals(
            "POST /notifications/{id}/read",
            GeneratedContract.operations["readNotification"],
        )
        assertEquals(
            "POST /notifications/read-all",
            GeneratedContract.operations["readAllNotifications"],
        )
        assertEquals("POST /devices/push-token", GeneratedContract.operations["putPushToken"])
        assertEquals("DELETE /devices/push-token", GeneratedContract.operations["deletePushToken"])
        assertEquals("PATCH /me/preferences", GeneratedContract.operations["updatePreferences"])
        assertEquals("POST /me/password", GeneratedContract.operations["changePassword"])
        assertEquals("GET /organization", GeneratedContract.operations["getOrganization"])

        val commentActivity = MobileApi::class.java.declaredMethods
            .first { it.name == "commentActivity" }
        val commentHeaders = commentActivity.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(commentHeaders.contains("Idempotency-Key"))

        val updatePreferences = MobileApi::class.java.declaredMethods
            .first { it.name == "updatePreferences" }
        val preferenceHeaders = updatePreferences.parameterAnnotations
            .flatMap { it.filterIsInstance<Header>() }
            .map { it.value }
        assertTrue(preferenceHeaders.contains("Idempotency-Key"))

        val activity = json.decodeFromString(
            com.payroll.mobile.network.generated.Activity.serializer(),
            """
                {
                  "id": "activity-1",
                  "summary": "Leave request waiting",
                  "entityType": "REQUEST",
                  "entityId": "request-1",
                  "createdAt": "2026-12-29T10:00:00Z"
                }
            """.trimIndent(),
        )
        assertEquals("REQUEST", activity.entityType)

        val notification = json.decodeFromString(
            com.payroll.mobile.network.generated.Notification.serializer(),
            """
                {
                  "id": "notification-1",
                  "type": "REQUEST_DECIDED",
                  "deepLink": "/requests/request-1",
                  "readAt": "2026-12-29T10:01:00Z"
                }
            """.trimIndent(),
        )
        assertEquals("/requests/request-1", notification.deepLink)
        assertEquals("2026-12-29T10:01:00Z", notification.readAt)

        val prefs = json.decodeFromString(
            com.payroll.mobile.network.generated.Prefs.serializer(),
            """{"locale":"hi","notificationPrefs":{"push":true,"email":false}}""",
        )
        assertEquals("hi", prefs.locale)
        assertEquals(true, prefs.notificationPrefs?.get("push")?.toString()?.contains("true"))

        assertTrue(GeneratedContract.requiredFields["PushReq"]?.contains("token") == true)
        assertTrue(
            GeneratedContract.requiredFields["Notification"]
                ?.containsAll(listOf("id", "type", "deepLink")) == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["Activity"]
                ?.containsAll(
                    listOf("id", "summary", "entityType", "entityId", "createdAt"),
                ) == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["Org"]
                ?.containsAll(listOf("name", "version")) == true,
        )
        assertTrue(
            GeneratedContract.requiredFields["PasswordReq"]
                ?.containsAll(listOf("currentPassword", "newPassword")) == true,
        )
    }
}
