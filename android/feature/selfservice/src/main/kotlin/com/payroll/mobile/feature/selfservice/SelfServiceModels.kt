package com.payroll.mobile.feature.selfservice

enum class SelfServiceSection {
    MY_ATTENDANCE,
    APPLY_LEAVE,
    CLAIM_EXPENSE,
    PAY_QUESTION,
    ASK_ADMIN,
    SEND_TIMESHEET,
    MY_DETAILS,
    APPROVALS,
}

data class SelfServiceAccess(
    val role: String,
    val capabilities: Set<String>,
) {
    val canSelfService: Boolean =
        role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE") &&
            "requests.self_service" in capabilities

    val canApprove: Boolean =
        role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR") &&
            "requests.approve" in capabilities

    val canViewRequests: Boolean = canSelfService || canApprove

    val canUploadReceipt: Boolean = canSelfService

    val canViewFiles: Boolean = "files.view_download" in capabilities

    val canEditTimesheet: Boolean = canSelfService

    val canViewOwnAttendance: Boolean = canSelfService

    val readOnly: Boolean = !(canSelfService || canApprove)

    fun canOpenTool(toolId: String): Boolean = when (toolId) {
        "my_attendance" -> role == "EMPLOYEE" && canViewOwnAttendance
        "send_timesheet" -> role == "EMPLOYEE" && canEditTimesheet
        "apply_leave",
        "claim_expense",
        "pay_question",
        "ask_admin",
        "my_details",
        -> canSelfService
        "approve_requests" -> canApprove
        "my_requests" -> canViewRequests
        else -> false
    }

    companion object {
        fun forRole(role: String, capabilities: Set<String>): SelfServiceAccess =
            SelfServiceAccess(role = role, capabilities = capabilities)
    }
}

data class AttendanceDayView(
    val id: String,
    val workDate: String,
    val status: String,
    val isNightShift: Boolean,
    val paid: Boolean,
    val billed: Boolean,
)

data class LeaveTypeView(
    val id: String,
    val code: String,
    val name: String,
    val paid: Boolean,
    val billable: Boolean,
    val annualDays: Double,
    val active: Boolean,
)

data class LeaveBalanceView(
    val leaveTypeId: String,
    val name: String,
    val balanceDays: Double,
)

data class RequestMessageView(
    val id: String,
    val authorName: String,
    val body: String,
    val createdAt: String,
)

data class RequestView(
    val id: String,
    val type: String,
    val status: String,
    val summary: String,
    val details: Map<String, String>,
    val messages: List<RequestMessageView>,
    val version: Int,
)

data class RequestCreateInput(
    val type: String,
    val leaveTypeId: String? = null,
    val fromDate: String? = null,
    val toDate: String? = null,
    val amountPaise: Long? = null,
    val expenseDate: String? = null,
    val category: String? = null,
    val receiptFileId: String? = null,
    val workDate: String? = null,
    val message: String? = null,
    val changes: Map<String, String> = emptyMap(),
    val grant: String? = null,
) {
    fun asDetails(): Map<String, String> = buildMap {
        put("type", type)
        leaveTypeId?.let { put("leaveTypeId", it) }
        fromDate?.let { put("fromDate", it) }
        toDate?.let { put("toDate", it) }
        amountPaise?.let { put("amountPaise", it.toString()) }
        expenseDate?.let { put("expenseDate", it) }
        category?.let { put("category", it) }
        receiptFileId?.let { put("receiptFileId", it) }
        workDate?.let { put("workDate", it) }
        message?.let { put("message", it) }
        changes.forEach { (key, value) -> put(key, value) }
    }
}

data class LeaveRequestInput(
    val leaveTypeId: String,
    val fromDate: String,
    val toDate: String,
    val reason: String? = null,
)

data class ExpenseRequestInput(
    val amountPaise: Long,
    val expenseDate: String,
    val category: String,
    val description: String? = null,
)

data class PayQueryRequestInput(
    val category: String,
    val workDate: String? = null,
    val message: String,
)

data class AskAdminRequestInput(
    val category: String,
    val message: String,
)

data class ProfileChangeInput(
    val changes: Map<String, String>,
)

data class TimesheetDayEdit(
    val workDate: String,
    val status: String,
    val note: String = "",
)

data class TimesheetInput(
    val weekStart: String,
    val days: List<TimesheetDayEdit>,
    val submit: Boolean,
    val version: Int,
)

data class TimesheetView(
    val id: String,
    val weekStart: String,
    val days: List<TimesheetDayEdit>,
    val submit: Boolean,
    val status: String,
    val version: Int,
)

data class DecisionInput(
    val decision: String,
    val comment: String? = null,
    val approvedAmountPaise: Long? = null,
    val version: Int,
)

data class UploadTicket(
    val fileId: String,
    val uploadUrl: String,
    val expiresAt: String,
)

data class DownloadTicket(
    val url: String,
    val expiresAt: String,
)

data class LeaveFormState(
    val leaveTypeId: String = "",
    val fromDate: String = "",
    val toDate: String = "",
    val reason: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): LeaveFormState = when (field) {
        "leaveTypeId" -> copy(leaveTypeId = value, fieldErrors = fieldErrors - field)
        "fromDate" -> copy(fromDate = value, fieldErrors = fieldErrors - field)
        "toDate" -> copy(toDate = value, fieldErrors = fieldErrors - field)
        "reason" -> copy(reason = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class ExpenseFormState(
    val amount: String = "",
    val expenseDate: String = "",
    val category: String = "",
    val description: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): ExpenseFormState = when (field) {
        "amount" -> copy(amount = value, fieldErrors = fieldErrors - field)
        "expenseDate" -> copy(expenseDate = value, fieldErrors = fieldErrors - field)
        "category" -> copy(category = value, fieldErrors = fieldErrors - field)
        "description" -> copy(description = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class PayQueryFormState(
    val category: String = "",
    val workDate: String = "",
    val message: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): PayQueryFormState = when (field) {
        "category" -> copy(category = value, fieldErrors = fieldErrors - field)
        "workDate" -> copy(workDate = value, fieldErrors = fieldErrors - field)
        "message" -> copy(message = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class AskAdminFormState(
    val category: String = "",
    val message: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): AskAdminFormState = when (field) {
        "category" -> copy(category = value, fieldErrors = fieldErrors - field)
        "message" -> copy(message = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class ProfileFormState(
    val fullName: String = "",
    val mobile: String = "",
    val bankAccountName: String = "",
    val bankAccountNumber: String = "",
    val bankIfsc: String = "",
    val idNumber: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun valueFor(field: String): String = when (field) {
        "fullName" -> fullName
        "mobile" -> mobile
        "bankAccountName" -> bankAccountName
        "bankAccountNumber" -> bankAccountNumber
        "bankIfsc" -> bankIfsc
        "idNumber" -> idNumber
        else -> ""
    }

    fun withValue(field: String, value: String): ProfileFormState {
        val cleared = fieldErrors - field
        return when (field) {
            "fullName" -> copy(fullName = value, fieldErrors = cleared)
            "mobile" -> copy(mobile = value, fieldErrors = cleared)
            "bankAccountName" -> copy(bankAccountName = value, fieldErrors = cleared)
            "bankAccountNumber" -> copy(bankAccountNumber = value, fieldErrors = cleared)
            "bankIfsc" -> copy(bankIfsc = value, fieldErrors = cleared)
            "idNumber" -> copy(idNumber = value, fieldErrors = cleared)
            else -> this
        }
    }

    fun completeChanges(): Map<String, String> = buildMap {
        listOf(
            "fullName" to fullName,
            "mobile" to mobile,
            "bankAccountName" to bankAccountName,
            "bankAccountNumber" to bankAccountNumber,
            "bankIfsc" to bankIfsc,
            "idNumber" to idNumber,
        ).forEach { (field, value) ->
            if (value.isNotBlank()) put(field, value.trim())
        }
    }
}

data class TimesheetFormState(
    val weekStart: String = "",
    val days: List<TimesheetDayEdit> = emptyList(),
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]
}

data class DecisionFormState(
    val decision: String = "APPROVE",
    val comment: String = "",
    val approvedAmount: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): DecisionFormState = when (field) {
        "decision" -> copy(decision = value, fieldErrors = fieldErrors - field)
        "comment" -> copy(comment = value, fieldErrors = fieldErrors - field)
        "approvedAmount" -> copy(approvedAmount = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class ReceiptFile(
    val fileName: String,
    val contentType: String,
    val bytes: ByteArray,
)

data class ReceiptCaptureState(
    val cameraPermissionDenied: Boolean = false,
    val permissionMessage: String? = null,
    val pickFromFilesAvailable: Boolean = true,
    val selectedFile: ReceiptFile? = null,
) {
    fun onCameraPermissionDenied(): ReceiptCaptureState = copy(
        cameraPermissionDenied = true,
        permissionMessage = "Camera permission denied. Pick a receipt file instead.",
        pickFromFilesAvailable = true,
    )

    fun onFilePicked(file: ReceiptFile?): ReceiptCaptureState =
        copy(selectedFile = file)
}

data class SelfServiceUiState(
    val access: SelfServiceAccess,
    val section: SelfServiceSection = SelfServiceSection.MY_ATTENDANCE,
    val loading: Boolean = false,
    val submitting: Boolean = false,
    val month: String = "",
    val attendanceDays: List<AttendanceDayView> = emptyList(),
    val leaveTypes: List<LeaveTypeView> = emptyList(),
    val leaveBalances: List<LeaveBalanceView> = emptyList(),
    val requests: List<RequestView> = emptyList(),
    val selectedRequest: RequestView? = null,
    val timesheet: TimesheetView? = null,
    val receiptCapture: ReceiptCaptureState = ReceiptCaptureState(),
    val leaveForm: LeaveFormState = LeaveFormState(),
    val expenseForm: ExpenseFormState = ExpenseFormState(),
    val payQueryForm: PayQueryFormState = PayQueryFormState(),
    val askAdminForm: AskAdminFormState = AskAdminFormState(),
    val profileForm: ProfileFormState = ProfileFormState(),
    val timesheetForm: TimesheetFormState = TimesheetFormState(),
    val decisionForm: DecisionFormState = DecisionFormState(),
    val amountsVisible: Boolean = false,
    val profileRequiresStepUp: Boolean = false,
    val messageDraft: String = "",
    val cancelReason: String = "",
    val statusFilter: String? = null,
    val typeFilter: String? = null,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val offline: Boolean = false,
    val savedMessage: String? = null,
    val downloadUrl: String? = null,
) {
    fun amountText(paise: Long): String = SelfServiceMoney.format(paise, amountsVisible)

    fun withAmountsVisible(visible: Boolean): SelfServiceUiState =
        copy(amountsVisible = visible)

    fun afterSignOut(): SelfServiceUiState = copy(
        loading = false,
        month = "",
        attendanceDays = emptyList(),
        leaveTypes = emptyList(),
        leaveBalances = emptyList(),
        requests = emptyList(),
        selectedRequest = null,
        timesheet = null,
        receiptCapture = ReceiptCaptureState(),
        leaveForm = LeaveFormState(),
        expenseForm = ExpenseFormState(),
        payQueryForm = PayQueryFormState(),
        askAdminForm = AskAdminFormState(),
        profileForm = ProfileFormState(),
        timesheetForm = TimesheetFormState(),
        decisionForm = DecisionFormState(),
        amountsVisible = false,
        profileRequiresStepUp = false,
        messageDraft = "",
        cancelReason = "",
        statusFilter = null,
        typeFilter = null,
        errorMessage = null,
        requestId = null,
        denied = false,
        offline = false,
        savedMessage = null,
        downloadUrl = null,
        submitting = false,
    )
}

object SelfServiceMoney {
    const val MASK = "••••"

    fun format(paise: Long, visible: Boolean): String =
        if (visible) formatInr(paise) else MASK

    fun formatInr(paise: Long): String {
        val negative = paise < 0
        val abs = kotlin.math.abs(paise)
        val rupees = abs / 100
        val fraction = (abs % 100).toString().padStart(2, '0')
        val prefix = if (negative) "-" else ""
        return "${prefix}₹$rupees.$fraction"
    }

    fun parseInrToPaise(input: String): Long? {
        val text = input.trim().replace(",", "")
        if (!Regex("^\\d+(\\.\\d{1,2})?$").matches(text)) return null
        val parts = text.split(".")
        val rupees = parts[0].toLongOrNull() ?: return null
        val frac = parts.getOrNull(1).orEmpty().padEnd(2, '0').take(2)
        val paise = frac.toLongOrNull() ?: 0L
        return try {
            Math.addExact(Math.multiplyExact(rupees, 100L), paise)
        } catch (_: ArithmeticException) {
            null
        }
    }
}

val SENSITIVE_PROFILE_FIELDS: Set<String> = setOf(
    "mobile",
    "bankAccountName",
    "bankAccountNumber",
    "bankIfsc",
    "idNumber",
)

val TIMESHEET_DAY_STATUSES: List<String> = listOf(
    "PRESENT",
    "HALF_DAY",
    "WFH",
    "LEAVE",
    "ABSENT",
    "HOLIDAY",
    "WEEKLY_OFF",
)

val LEAVE_REQUEST_TYPES: List<String> = listOf(
    "LEAVE",
    "EXPENSE",
    "PAY_QUERY",
    "ASK_PAYROLL_ADMIN",
    "PROFILE_CHANGE",
)

val REQUEST_STATUSES: List<String> = listOf(
    "WAITING",
    "APPROVED",
    "RETURNED",
    "REJECTED",
    "ANSWERED",
    "CANCELLED",
)

val EXPENSE_CATEGORIES: List<String> = listOf(
    "TRAVEL",
    "FOOD",
    "STAY",
    "SUPPLIES",
    "OTHER",
)

val PAY_QUERY_CATEGORIES: List<String> = listOf(
    "PAY",
    "ATTENDANCE",
    "DEDUCTION",
    "ADVANCE",
    "OTHER",
)

val ASK_ADMIN_CATEGORIES: List<String> = listOf(
    "PAYROLL",
    "ADVANCE",
    "LEAVE",
    "PROFILE",
    "OTHER",
)

val DECISION_OPTIONS: List<String> = listOf("APPROVE", "RETURN", "REJECT")
