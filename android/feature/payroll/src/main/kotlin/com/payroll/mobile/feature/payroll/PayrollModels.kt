package com.payroll.mobile.feature.payroll

enum class PayrollSection {
    PAYROLL_SUMMARY,
    PAY_RUN,
    GIVE_ADVANCE,
    MY_ADVANCES,
    MY_PAYSLIP,
    EXIT_SETTLEMENT,
}

data class PayrollAccess(
    val role: String,
    val capabilities: Set<String>,
) {
    private val isAdmin: Boolean = role == "SUPER_ADMIN" || role == "ADMIN"

    val canViewPayroll: Boolean =
        role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER") &&
            "payroll.view" in capabilities

    val canViewPayRuns: Boolean = isAdmin && "payroll.view" in capabilities

    val canViewOwnPayslips: Boolean =
        role == "EMPLOYEE" && "payroll.view" in capabilities

    val canManagePayroll: Boolean = isAdmin && "payroll.mark_paid" in capabilities

    val canMarkPaid: Boolean = canManagePayroll

    val canGiveAdvance: Boolean = isAdmin && "advances.manage" in capabilities

    val canManageAdvances: Boolean = canGiveAdvance

    val canViewOwnAdvances: Boolean =
        role == "EMPLOYEE" && "advances.manage" in capabilities

    val canManageSettlement: Boolean = isAdmin && "settlement.exit" in capabilities

    val canExitPerson: Boolean = canManageSettlement

    val readOnly: Boolean =
        role == "VIEWER" ||
            !(canManagePayroll || canGiveAdvance || canManageSettlement)

    fun canOpenTool(toolId: String): Boolean = when (toolId) {
        "payroll_summary" -> canViewPayroll
        "mark_salary_paid" -> canMarkPaid
        "give_advance" -> canGiveAdvance
        "advances" -> canGiveAdvance
        "my_payslip" -> canViewOwnPayslips
        "my_advances" -> canViewOwnAdvances
        "settlement",
        "exit_person",
        "finalise_settlement",
        "pay_settlement",
        -> canManageSettlement
        else -> false
    }

    companion object {
        fun forRole(role: String, capabilities: Set<String>): PayrollAccess =
            PayrollAccess(role = role, capabilities = capabilities)
    }
}

data class PayItemView(
    val kind: String,
    val description: String,
    val workDate: String?,
    val amountPaise: Long,
)

data class PayLineView(
    val id: String,
    val employeeId: String,
    val name: String,
    val payableDays: Double,
    val grossPaise: Long,
    val netPaise: Long,
    val status: String,
    val paidAt: String? = null,
    val bankLast4: String? = null,
    val payslipFileId: String? = null,
    val items: List<PayItemView>,
    val version: Int,
)

data class PayRunView(
    val id: String,
    val periodStart: String,
    val periodEnd: String,
    val status: String,
    val lines: List<PayLineView>,
    val policyVersion: String,
    val unmarkedDays: Int,
    val version: Int,
)

data class AdjustmentView(
    val id: String,
    val employeeId: String,
    val amountPaise: Long,
    val reason: String,
    val sourceChangeId: String? = null,
    val status: String,
)

data class AdvanceView(
    val id: String,
    val employeeId: String,
    val givenPaise: Long,
    val repaidPaise: Long,
    val outstandingPaise: Long,
    val givenOn: String,
)

data class SettlementItemView(
    val kind: String,
    val description: String,
    val workDate: String?,
    val amountPaise: Long,
)

data class SettlementView(
    val id: String,
    val employeeId: String,
    val lastWorkingDate: String,
    val status: String,
    val items: List<SettlementItemView>,
    val netPaise: Long,
    val fileId: String? = null,
    val version: Int,
)

data class GiveAdvanceInput(
    val employeeIds: List<String>,
    val amountPaise: Long,
    val givenOn: String,
    val clientId: String? = null,
    val projectId: String? = null,
    val note: String? = null,
)

data class ExitInput(
    val lastWorkingDate: String,
    val reason: String,
    val note: String? = null,
)

data class AdvanceFormState(
    val employeeId: String = "",
    val amount: String = "",
    val givenOn: String = "",
    val note: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): AdvanceFormState = when (field) {
        "employeeId" -> copy(employeeId = value, fieldErrors = fieldErrors - field)
        "amount" -> copy(amount = value, fieldErrors = fieldErrors - field)
        "givenOn" -> copy(givenOn = value, fieldErrors = fieldErrors - field)
        "note" -> copy(note = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class PayFormState(
    val paidOn: String = "",
    val reference: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): PayFormState = when (field) {
        "paidOn" -> copy(paidOn = value, fieldErrors = fieldErrors - field)
        "reference" -> copy(reference = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class ExitFormState(
    val employeeId: String = "",
    val lastWorkingDate: String = "",
    val reason: String = "RESIGNATION",
    val note: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): ExitFormState = when (field) {
        "employeeId" -> copy(employeeId = value, fieldErrors = fieldErrors - field)
        "lastWorkingDate" -> copy(lastWorkingDate = value, fieldErrors = fieldErrors - field)
        "reason" -> copy(reason = value, fieldErrors = fieldErrors - field)
        "note" -> copy(note = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class PayrollUiState(
    val access: PayrollAccess,
    val section: PayrollSection = PayrollSection.PAYROLL_SUMMARY,
    val loading: Boolean = false,
    val amountsVisible: Boolean = false,
    val month: String = "",
    val projectId: String? = null,
    val summary: List<PayLineView> = emptyList(),
    val payRuns: List<PayRunView> = emptyList(),
    val selectedRun: PayRunView? = null,
    val adjustments: List<AdjustmentView> = emptyList(),
    val advances: List<AdvanceView> = emptyList(),
    val myAdvances: List<AdvanceView> = emptyList(),
    val myPayslips: List<PayLineView> = emptyList(),
    val selectedPayslip: PayLineView? = null,
    val selectedSettlement: SettlementView? = null,
    val reviewLine: PayLineView? = null,
    val resultingAdvances: List<AdvanceView> = emptyList(),
    val advanceForm: AdvanceFormState = AdvanceFormState(),
    val payForm: PayFormState = PayFormState(),
    val settlementPayForm: PayFormState = PayFormState(),
    val exitForm: ExitFormState = ExitFormState(),
    val paying: Boolean = false,
    val submitting: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val savedMessage: String? = null,
    val conflictCurrent: String? = null,
    val offline: Boolean = false,
) {
    fun amountText(paise: Long): String = PayrollMoney.format(paise, amountsVisible)

    fun withAmountsVisible(visible: Boolean): PayrollUiState =
        copy(amountsVisible = visible)

    fun afterSignOut(): PayrollUiState = copy(
        amountsVisible = false,
        summary = emptyList(),
        payRuns = emptyList(),
        selectedRun = null,
        adjustments = emptyList(),
        advances = emptyList(),
        myAdvances = emptyList(),
        myPayslips = emptyList(),
        selectedPayslip = null,
        selectedSettlement = null,
        reviewLine = null,
        resultingAdvances = emptyList(),
    )
}

object PayrollMoney {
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
        if (!Regex("^-?\\d+(\\.\\d{1,2})?$").matches(text)) return null
        val negative = text.startsWith("-")
        val unsigned = text.removePrefix("-")
        val parts = unsigned.split(".")
        val rupees = parts[0].toLongOrNull() ?: return null
        val frac = parts.getOrNull(1).orEmpty().padEnd(2, '0').take(2)
        val paise = frac.toLongOrNull() ?: 0
        val total = try {
            Math.addExact(Math.multiplyExact(rupees, 100L), paise)
        } catch (_: ArithmeticException) {
            return null
        }
        return if (negative) -total else total
    }
}

val EXIT_REASONS: List<String> = listOf(
    "RESIGNATION",
    "TERMINATION",
    "CONTRACT_END",
    "RETIREMENT",
    "OTHER",
)
