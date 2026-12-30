package com.payroll.mobile.network.generated

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class ApiEnvelope<T>(
    val data: T,
    val requestId: String? = null,
    val meta: Meta? = null,
)

@Serializable
data class ApiErrorEnvelope(
    val error: Error,
    val requestId: String? = null,
)

@Serializable
data class Accepted(
    @SerialName("placementId")
    val placementId: String,
    @SerialName("dayId")
    val dayId: String,
    @SerialName("version")
    val version: Int
)
@Serializable
data class Activity(
    @SerialName("id")
    val id: String,
    @SerialName("summary")
    val summary: String,
    @SerialName("entityType")
    val entityType: String,
    @SerialName("entityId")
    val entityId: String,
    @SerialName("createdAt")
    val createdAt: String
)
@Serializable
data class Adjustment(
    @SerialName("id")
    val id: String? = null,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("amountPaise")
    val amountPaise: Long,
    @SerialName("reason")
    val reason: String,
    @SerialName("sourceChangeId")
    val sourceChangeId: String? = null,
    @SerialName("status")
    val status: String? = null
)
@Serializable
data class Advance(
    @SerialName("id")
    val id: String,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("givenPaise")
    val givenPaise: Long,
    @SerialName("repaidPaise")
    val repaidPaise: Long,
    @SerialName("outstandingPaise")
    val outstandingPaise: Long,
    @SerialName("givenOn")
    val givenOn: String
)
@Serializable
data class AdvanceAdjustReq(
    @SerialName("deltaPaise")
    val deltaPaise: Long,
    @SerialName("note")
    val note: String
)
@Serializable
data class AdvanceReq(
    @SerialName("employeeIds")
    val employeeIds: List<String>,
    @SerialName("amountPaise")
    val amountPaise: Long,
    @SerialName("givenOn")
    val givenOn: String,
    @SerialName("clientId")
    val clientId: String? = null,
    @SerialName("projectId")
    val projectId: String? = null,
    @SerialName("note")
    val note: String? = null
)
@Serializable
data class AppConfig(
    @SerialName("minVersionCode")
    val minVersionCode: Int,
    @SerialName("latestVersionCode")
    val latestVersionCode: Int
)
@Serializable
data class AttendanceDay(
    @SerialName("id")
    val id: String,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("placementId")
    val placementId: String,
    @SerialName("workDate")
    val workDate: String,
    @SerialName("status")
    val status: String,
    @SerialName("isNightShift")
    val isNightShift: Boolean,
    @SerialName("version")
    val version: Int,
    @SerialName("paid")
    val paid: Boolean,
    @SerialName("billed")
    val billed: Boolean
)
@Serializable
data class BatchReq(
    @SerialName("projectId")
    val projectId: String,
    @SerialName("date")
    val date: String,
    @SerialName("source")
    val source: String,
    @SerialName("rows")
    val rows: List<MarkRow>
)
@Serializable
data class BatchResult(
    @SerialName("accepted")
    val accepted: List<Accepted>,
    @SerialName("rejected")
    val rejected: List<Rejected>
)
@Serializable
data class Capabilities(
    @SerialName("capabilities")
    val capabilities: List<String>,
    @SerialName("gatedActions")
    val gatedActions: List<String>,
    @SerialName("policyVersion")
    val policyVersion: String
)
@Serializable
data class Challenge(
    @SerialName("challengeId")
    val challengeId: String,
    @SerialName("nonce")
    val nonce: String,
    @SerialName("expiresAt")
    val expiresAt: String
)
@Serializable
data class ChallengeReq(
    @SerialName("action")
    val action: String,
    @SerialName("resourceId")
    val resourceId: String? = null
)
@Serializable
data class Change(
    @SerialName("actorName")
    val actorName: String,
    @SerialName("reason")
    val reason: String,
    @SerialName("oldValues")
    val oldValues: JsonObject,
    @SerialName("newValues")
    val newValues: JsonObject,
    @SerialName("createdAt")
    val createdAt: String
)
@Serializable
data class Client(
    @SerialName("id")
    val id: String? = null,
    @SerialName("name")
    val name: String,
    @SerialName("addressLine")
    val addressLine: String,
    @SerialName("city")
    val city: String,
    @SerialName("state")
    val state: String,
    @SerialName("stateCode")
    val stateCode: String,
    @SerialName("pinCode")
    val pinCode: String,
    @SerialName("country")
    val country: String,
    @SerialName("gstin")
    val gstin: String? = null,
    @SerialName("contactName")
    val contactName: String? = null,
    @SerialName("contactMobile")
    val contactMobile: String? = null,
    @SerialName("status")
    val status: String? = null,
    @SerialName("version")
    val version: Int? = null
)
@Serializable
data class CommentReq(
    @SerialName("body")
    val body: String
)
@Serializable
data class CorrectReq(
    @SerialName("status")
    val status: String,
    @SerialName("isNightShift")
    val isNightShift: Boolean,
    @SerialName("reason")
    val reason: String,
    @SerialName("version")
    val version: Int
)
@Serializable
data class CorrectResult(
    @SerialName("day")
    val day: AttendanceDay,
    @SerialName("payEffect")
    val payEffect: String,
    @SerialName("billEffect")
    val billEffect: String
)
@Serializable
data class DecisionReq(
    @SerialName("decision")
    val decision: String,
    @SerialName("comment")
    val comment: String? = null,
    @SerialName("approvedAmountPaise")
    val approvedAmountPaise: Long? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class DeviceKeyReq(
    @SerialName("publicKey")
    val publicKey: String,
    @SerialName("algorithm")
    val algorithm: String
)
@Serializable
data class Download(
    @SerialName("url")
    val url: String,
    @SerialName("expiresAt")
    val expiresAt: String
)
@Serializable
data class Error(
    @SerialName("code")
    val code: String,
    @SerialName("message")
    val message: String,
    @SerialName("fields")
    val fields: List<FieldError>? = null,
    @SerialName("details")
    val details: JsonObject? = null
)
@Serializable
data class ExitReq(
    @SerialName("lastWorkingDate")
    val lastWorkingDate: String,
    @SerialName("reason")
    val reason: String,
    @SerialName("note")
    val note: String? = null
)
@Serializable
data class ExportReq(
    @SerialName("month")
    val month: String,
    @SerialName("projectId")
    val projectId: String? = null
)
@Serializable
data class FieldError(
    @SerialName("path")
    val path: String,
    @SerialName("code")
    val code: String,
    @SerialName("message")
    val message: String
)
@Serializable
data class FileRef(
    @SerialName("fileId")
    val fileId: String,
    @SerialName("status")
    val status: String
)
@Serializable
data class FinalizeReq(
    @SerialName("sha256")
    val sha256: String
)
@Serializable
data class Grant(
    @SerialName("grant")
    val grant: String,
    @SerialName("expiresAt")
    val expiresAt: String
)
@Serializable
data class ImportPreview(
    @SerialName("batchId")
    val batchId: String,
    @SerialName("rows")
    val rows: List<ImportRowResult>,
    @SerialName("createCount")
    val createCount: Int,
    @SerialName("updateCount")
    val updateCount: Int,
    @SerialName("skipCount")
    val skipCount: Int
)
@Serializable
data class ImportRowResult(
    @SerialName("rowNo")
    val rowNo: Int,
    @SerialName("action")
    val action: String,
    @SerialName("errors")
    val errors: List<FieldError>? = null
)
@Serializable
data class ImportUpload(
    @SerialName("fileId")
    val fileId: String
)
@Serializable
data class Invoice(
    @SerialName("id")
    val id: String? = null,
    @SerialName("invoiceNumber")
    val invoiceNumber: String? = null,
    @SerialName("status")
    val status: String? = null,
    @SerialName("isOverdue")
    val isOverdue: Boolean? = null,
    @SerialName("lines")
    val lines: List<InvoiceLine>,
    @SerialName("subtotalPaise")
    val subtotalPaise: Long,
    @SerialName("cgstPaise")
    val cgstPaise: Long,
    @SerialName("sgstPaise")
    val sgstPaise: Long,
    @SerialName("igstPaise")
    val igstPaise: Long,
    @SerialName("totalPaise")
    val totalPaise: Long,
    @SerialName("outstandingPaise")
    val outstandingPaise: Long? = null,
    @SerialName("dueDate")
    val dueDate: String? = null,
    @SerialName("warnings")
    val warnings: List<String>? = null,
    @SerialName("fileId")
    val fileId: String? = null,
    @SerialName("version")
    val version: Int? = null
)
@Serializable
data class InvoiceLine(
    @SerialName("id")
    val id: String? = null,
    @SerialName("workDate")
    val workDate: String,
    @SerialName("name")
    val name: String,
    @SerialName("kind")
    val kind: String,
    @SerialName("dayFraction")
    val dayFraction: Double,
    @SerialName("billRatePaise")
    val billRatePaise: Long,
    @SerialName("allowancePaise")
    val allowancePaise: Long,
    @SerialName("lineTotalPaise")
    val lineTotalPaise: Long
)
@Serializable
data class InvoiceReq(
    @SerialName("projectId")
    val projectId: String,
    @SerialName("month")
    val month: String,
    @SerialName("kind")
    val kind: String
)
@Serializable
data class JobRole(
    @SerialName("id")
    val id: String? = null,
    @SerialName("code")
    val code: String,
    @SerialName("name")
    val name: String,
    @SerialName("billRatePaise")
    val billRatePaise: Long,
    @SerialName("costRatePaise")
    val costRatePaise: Long,
    @SerialName("nightAllowancePaise")
    val nightAllowancePaise: Long,
    @SerialName("otherAllowancePaise")
    val otherAllowancePaise: Long,
    @SerialName("active")
    val active: Boolean? = null,
    @SerialName("version")
    val version: Int? = null
)
@Serializable
data class LeaveBalance(
    @SerialName("leaveTypeId")
    val leaveTypeId: String,
    @SerialName("name")
    val name: String,
    @SerialName("balanceDays")
    val balanceDays: Double
)
@Serializable
data class LeaveType(
    @SerialName("id")
    val id: String? = null,
    @SerialName("code")
    val code: String,
    @SerialName("name")
    val name: String,
    @SerialName("paid")
    val paid: Boolean,
    @SerialName("billable")
    val billable: Boolean,
    @SerialName("annualDays")
    val annualDays: Double,
    @SerialName("active")
    val active: Boolean? = null
)
@Serializable
data class LockReq(
    @SerialName("version")
    val version: Int,
    @SerialName("acknowledgeUnmarked")
    val acknowledgeUnmarked: Boolean
)
@Serializable
data class LoginReq(
    @SerialName("identifier")
    val identifier: String,
    @SerialName("password")
    val password: String,
    @SerialName("deviceId")
    val deviceId: String,
    @SerialName("deviceName")
    val deviceName: String? = null,
    @SerialName("sharedDevice")
    val sharedDevice: Boolean
)
@Serializable
data class MarkRow(
    @SerialName("placementId")
    val placementId: String,
    @SerialName("status")
    val status: String,
    @SerialName("isNightShift")
    val isNightShift: Boolean,
    @SerialName("leaveTypeId")
    val leaveTypeId: String? = null,
    @SerialName("baseVersion")
    val baseVersion: Int
)
@Serializable
data class Me(
    @SerialName("id")
    val id: String,
    @SerialName("fullName")
    val fullName: String,
    @SerialName("role")
    val role: String,
    @SerialName("orgName")
    val orgName: String,
    @SerialName("bankLast4")
    val bankLast4: String? = null,
    @SerialName("idLast4")
    val idLast4: String? = null,
    @SerialName("mobile")
    val mobile: String? = null
)
@Serializable
data class Message(
    @SerialName("id")
    val id: String? = null,
    @SerialName("authorName")
    val authorName: String? = null,
    @SerialName("body")
    val body: String,
    @SerialName("createdAt")
    val createdAt: String? = null
)
@Serializable
data class Meta(
    @SerialName("nextCursor")
    val nextCursor: String? = null,
    @SerialName("hasMore")
    val hasMore: Boolean? = null,
    @SerialName("policyVersion")
    val policyVersion: String? = null,
    @SerialName("serverTime")
    val serverTime: String? = null
)
@Serializable
data class MoneyOutReq(
    @SerialName("paidOn")
    val paidOn: String,
    @SerialName("reference")
    val reference: String,
    @SerialName("version")
    val version: Int
)
@Serializable
data class Notification(
    @SerialName("id")
    val id: String,
    @SerialName("type")
    val type: String,
    @SerialName("deepLink")
    val deepLink: String,
    @SerialName("readAt")
    val readAt: String? = null
)
@Serializable
data class Ok(
    @SerialName("ok")
    val ok: Boolean
)
@Serializable
data class Org(
    @SerialName("name")
    val name: String,
    @SerialName("legalName")
    val legalName: String? = null,
    @SerialName("address")
    val address: String? = null,
    @SerialName("city")
    val city: String? = null,
    @SerialName("state")
    val state: String? = null,
    @SerialName("stateCode")
    val stateCode: String? = null,
    @SerialName("pinCode")
    val pinCode: String? = null,
    @SerialName("gstin")
    val gstin: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class Overview(
    @SerialName("date")
    val date: String,
    @SerialName("headcount")
    val headcount: Int,
    @SerialName("presentToday")
    val presentToday: Int,
    @SerialName("unmarkedToday")
    val unmarkedToday: Int,
    @SerialName("activeProjects")
    val activeProjects: Int,
    @SerialName("invoicedThisMonthPaise")
    val invoicedThisMonthPaise: Long,
    @SerialName("waitingRequests")
    val waitingRequests: Int
)
@Serializable
data class PasswordReq(
    @SerialName("currentPassword")
    val currentPassword: String,
    @SerialName("newPassword")
    val newPassword: String
)
@Serializable
data class PayItem(
    @SerialName("kind")
    val kind: String,
    @SerialName("description")
    val description: String,
    @SerialName("workDate")
    val workDate: String? = null,
    @SerialName("amountPaise")
    val amountPaise: Long
)
@Serializable
data class PayLine(
    @SerialName("id")
    val id: String,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("name")
    val name: String,
    @SerialName("payableDays")
    val payableDays: Double,
    @SerialName("grossPaise")
    val grossPaise: Long,
    @SerialName("netPaise")
    val netPaise: Long,
    @SerialName("status")
    val status: String,
    @SerialName("paidAt")
    val paidAt: String? = null,
    @SerialName("bankLast4")
    val bankLast4: String? = null,
    @SerialName("items")
    val items: List<PayItem>,
    @SerialName("payslipFileId")
    val payslipFileId: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class PayRun(
    @SerialName("id")
    val id: String? = null,
    @SerialName("periodStart")
    val periodStart: String,
    @SerialName("periodEnd")
    val periodEnd: String,
    @SerialName("status")
    val status: String,
    @SerialName("lines")
    val lines: List<PayLine>,
    @SerialName("policyVersion")
    val policyVersion: String,
    @SerialName("unmarkedDays")
    val unmarkedDays: Int,
    @SerialName("version")
    val version: Int
)
@Serializable
data class PayRunReq(
    @SerialName("periodStart")
    val periodStart: String,
    @SerialName("periodEnd")
    val periodEnd: String
)
@Serializable
data class Payment(
    @SerialName("id")
    val id: String,
    @SerialName("entryType")
    val entryType: String,
    @SerialName("amountPaise")
    val amountPaise: Long,
    @SerialName("receivedOn")
    val receivedOn: String,
    @SerialName("method")
    val method: String,
    @SerialName("reference")
    val reference: String? = null
)
@Serializable
data class PaymentReq(
    @SerialName("amountPaise")
    val amountPaise: Long,
    @SerialName("receivedOn")
    val receivedOn: String,
    @SerialName("method")
    val method: String,
    @SerialName("reference")
    val reference: String? = null
)
@Serializable
data class Person(
    @SerialName("id")
    val id: String,
    @SerialName("fullName")
    val fullName: String,
    @SerialName("role")
    val role: String,
    @SerialName("email")
    val email: String? = null,
    @SerialName("mobile")
    val mobile: String? = null,
    @SerialName("status")
    val status: String,
    @SerialName("joinedOn")
    val joinedOn: String? = null,
    @SerialName("exitedOn")
    val exitedOn: String? = null,
    @SerialName("bankLast4")
    val bankLast4: String? = null,
    @SerialName("idLast4")
    val idLast4: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class PersonPatch(
    @SerialName("fullName")
    val fullName: String? = null,
    @SerialName("role")
    val role: String? = null,
    @SerialName("email")
    val email: String? = null,
    @SerialName("mobile")
    val mobile: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class PersonReq(
    @SerialName("fullName")
    val fullName: String,
    @SerialName("role")
    val role: String,
    @SerialName("email")
    val email: String? = null,
    @SerialName("mobile")
    val mobile: String? = null,
    @SerialName("joinedOn")
    val joinedOn: String,
    @SerialName("bankAccountName")
    val bankAccountName: String? = null,
    @SerialName("bankAccountNumber")
    val bankAccountNumber: String? = null,
    @SerialName("bankIfsc")
    val bankIfsc: String? = null,
    @SerialName("idNumber")
    val idNumber: String? = null,
    @SerialName("address")
    val address: String? = null
)
@Serializable
data class PinReq(
    @SerialName("password")
    val password: String,
    @SerialName("pin")
    val pin: String
)
@Serializable
data class Placement(
    @SerialName("id")
    val id: String? = null,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("projectId")
    val projectId: String,
    @SerialName("jobRoleId")
    val jobRoleId: String,
    @SerialName("supervisorId")
    val supervisorId: String? = null,
    @SerialName("startDate")
    val startDate: String,
    @SerialName("endDate")
    val endDate: String? = null,
    @SerialName("endReason")
    val endReason: String? = null,
    @SerialName("billRatePaise")
    val billRatePaise: Long? = null,
    @SerialName("costRatePaise")
    val costRatePaise: Long? = null,
    @SerialName("nightAllowancePaise")
    val nightAllowancePaise: Long? = null,
    @SerialName("otherAllowancePaise")
    val otherAllowancePaise: Long? = null,
    @SerialName("defaultNightShift")
    val defaultNightShift: Boolean? = null,
    @SerialName("weeklyOffDays")
    val weeklyOffDays: List<Int>? = null,
    @SerialName("version")
    val version: Int? = null
)
@Serializable
data class Prefs(
    @SerialName("locale")
    val locale: String? = null,
    @SerialName("notificationPrefs")
    val notificationPrefs: JsonObject? = null
)
@Serializable
data class Project(
    @SerialName("id")
    val id: String? = null,
    @SerialName("kind")
    val kind: String,
    @SerialName("clientId")
    val clientId: String? = null,
    @SerialName("name")
    val name: String,
    @SerialName("status")
    val status: String,
    @SerialName("startDate")
    val startDate: String,
    @SerialName("endDate")
    val endDate: String? = null,
    @SerialName("siteAddress")
    val siteAddress: String? = null,
    @SerialName("siteCity")
    val siteCity: String? = null,
    @SerialName("siteState")
    val siteState: String? = null,
    @SerialName("siteStateCode")
    val siteStateCode: String? = null,
    @SerialName("sitePinCode")
    val sitePinCode: String? = null,
    @SerialName("version")
    val version: Int? = null
)
@Serializable
data class PushReq(
    @SerialName("token")
    val token: String
)
@Serializable
data class ReasonReq(
    @SerialName("reason")
    val reason: String,
    @SerialName("version")
    val version: Int
)
@Serializable
data class RefreshReq(
    @SerialName("refreshToken")
    val refreshToken: String,
    @SerialName("deviceId")
    val deviceId: String
)
@Serializable
data class Rejected(
    @SerialName("placementId")
    val placementId: String,
    @SerialName("code")
    val code: String,
    @SerialName("message")
    val message: String,
    @SerialName("current")
    val current: RosterRow? = null
)
@Serializable
data class ReportRow(
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("name")
    val name: String,
    @SerialName("present")
    val present: Int,
    @SerialName("halfDay")
    val halfDay: Int,
    @SerialName("wfh")
    val wfh: Int,
    @SerialName("leave")
    val leave: Int,
    @SerialName("absent")
    val absent: Int,
    @SerialName("holiday")
    val holiday: Int,
    @SerialName("weeklyOff")
    val weeklyOff: Int,
    @SerialName("unmarked")
    val unmarked: Int
)
@Serializable
data class Request(
    @SerialName("id")
    val id: String,
    @SerialName("type")
    val type: String,
    @SerialName("status")
    val status: String,
    @SerialName("summary")
    val summary: String,
    @SerialName("details")
    val details: JsonObject,
    @SerialName("messages")
    val messages: List<Message>? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class RequestReq(
    @SerialName("type")
    val type: String,
    @SerialName("leaveTypeId")
    val leaveTypeId: String? = null,
    @SerialName("fromDate")
    val fromDate: String? = null,
    @SerialName("toDate")
    val toDate: String? = null,
    @SerialName("amountPaise")
    val amountPaise: Long? = null,
    @SerialName("expenseDate")
    val expenseDate: String? = null,
    @SerialName("category")
    val category: String? = null,
    @SerialName("receiptFileId")
    val receiptFileId: String? = null,
    @SerialName("workDate")
    val workDate: String? = null,
    @SerialName("message")
    val message: String? = null,
    @SerialName("changes")
    val changes: JsonObject? = null
)
@Serializable
data class Roster(
    @SerialName("projectId")
    val projectId: String,
    @SerialName("date")
    val date: String,
    @SerialName("locked")
    val locked: Boolean,
    @SerialName("rows")
    val rows: List<RosterRow>
)
@Serializable
data class RosterRow(
    @SerialName("placementId")
    val placementId: String,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("name")
    val name: String,
    @SerialName("dayId")
    val dayId: String? = null,
    @SerialName("status")
    val status: String? = null,
    @SerialName("isNightShift")
    val isNightShift: Boolean,
    @SerialName("version")
    val version: Int,
    @SerialName("expected")
    val expected: Boolean
)
@Serializable
data class Settlement(
    @SerialName("id")
    val id: String,
    @SerialName("employeeId")
    val employeeId: String,
    @SerialName("lastWorkingDate")
    val lastWorkingDate: String,
    @SerialName("status")
    val status: String,
    @SerialName("items")
    val items: List<PayItem>,
    @SerialName("netPaise")
    val netPaise: Long,
    @SerialName("fileId")
    val fileId: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class Timesheet(
    @SerialName("id")
    val id: String? = null,
    @SerialName("weekStart")
    val weekStart: String,
    @SerialName("days")
    val days: List<TimesheetDay>,
    @SerialName("submit")
    val submit: Boolean,
    @SerialName("status")
    val status: String? = null,
    @SerialName("version")
    val version: Int
)
@Serializable
data class TimesheetDay(
    @SerialName("workDate")
    val workDate: String,
    @SerialName("placementId")
    val placementId: String? = null,
    @SerialName("status")
    val status: String,
    @SerialName("note")
    val note: String? = null
)
@Serializable
data class Tokens(
    @SerialName("accessToken")
    val accessToken: String,
    @SerialName("refreshToken")
    val refreshToken: String,
    @SerialName("expiresIn")
    val expiresIn: Int
)
@Serializable
data class Upload(
    @SerialName("fileId")
    val fileId: String,
    @SerialName("uploadUrl")
    val uploadUrl: String,
    @SerialName("expiresAt")
    val expiresAt: String
)
@Serializable
data class UploadReq(
    @SerialName("kind")
    val kind: String,
    @SerialName("fileName")
    val fileName: String,
    @SerialName("contentType")
    val contentType: String,
    @SerialName("sizeBytes")
    val sizeBytes: Int
)
@Serializable
data class VerifyReq(
    @SerialName("action")
    val action: String,
    @SerialName("resourceId")
    val resourceId: String? = null,
    @SerialName("pin")
    val pin: String? = null,
    @SerialName("challengeId")
    val challengeId: String? = null,
    @SerialName("signature")
    val signature: String? = null
)
