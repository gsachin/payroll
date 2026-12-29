package com.payroll.mobile.feature.billing

enum class BillingSection {
    PREVIEW,
    LIST,
    DETAIL,
    RECORD_PAYMENT,
}

data class BillingAccess(
    val role: String,
    val capabilities: Set<String>,
) {
    private val isAdmin: Boolean = role == "SUPER_ADMIN" || role == "ADMIN"

    val canViewInvoices: Boolean =
        role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER") &&
            "invoices.view" in capabilities

    val canCreateInvoice: Boolean =
        isAdmin && "invoices.create_void" in capabilities

    val canRecordPayment: Boolean =
        role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR") &&
            "payments.record_reverse" in capabilities

    val readOnly: Boolean = !(canCreateInvoice || canRecordPayment)

    fun canOpenTool(toolId: String): Boolean = when (toolId) {
        "invoices" -> canViewInvoices
        "create_invoice" -> canCreateInvoice
        "record_payment" -> canRecordPayment
        else -> false
    }

    companion object {
        fun forRole(role: String, capabilities: Set<String>): BillingAccess =
            BillingAccess(role = role, capabilities = capabilities)
    }
}

data class ProjectOption(
    val id: String,
    val name: String,
)

data class ClientOption(
    val id: String,
    val name: String,
)

data class InvoiceLineView(
    val id: String?,
    val workDate: String,
    val name: String,
    val kind: String,
    val dayFraction: Double,
    val billRatePaise: Long,
    val allowancePaise: Long,
    val lineTotalPaise: Long,
)

data class InvoiceView(
    val id: String?,
    val invoiceNumber: String?,
    val status: String?,
    val isOverdue: Boolean,
    val lines: List<InvoiceLineView>,
    val subtotalPaise: Long,
    val cgstPaise: Long,
    val sgstPaise: Long,
    val igstPaise: Long,
    val totalPaise: Long,
    val outstandingPaise: Long?,
    val dueDate: String?,
    val warnings: List<String>,
    val fileId: String?,
    val version: Int?,
)

data class PaymentView(
    val id: String,
    val entryType: String,
    val amountPaise: Long,
    val receivedOn: String,
    val method: String,
    val reference: String?,
)

data class DownloadTicket(
    val url: String,
    val expiresAt: String,
)

data class BillingFilters(
    val status: String? = null,
    val clientId: String? = null,
    val projectId: String? = null,
)

data class InvoiceFormState(
    val projectId: String = "",
    val month: String = "",
    val kind: String = "REGULAR",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): InvoiceFormState = when (field) {
        "projectId" -> copy(projectId = value, fieldErrors = fieldErrors - field)
        "month" -> copy(month = value, fieldErrors = fieldErrors - field)
        "kind" -> copy(kind = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class PaymentFormState(
    val invoiceId: String = "",
    val amount: String = "",
    val receivedOn: String = "",
    val method: String = "BANK_TRANSFER",
    val reference: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
) {
    fun errorFor(field: String): String? = fieldErrors[field]

    fun withValue(field: String, value: String): PaymentFormState = when (field) {
        "invoiceId" -> copy(invoiceId = value, fieldErrors = fieldErrors - field)
        "amount" -> copy(amount = value, fieldErrors = fieldErrors - field)
        "receivedOn" -> copy(receivedOn = value, fieldErrors = fieldErrors - field)
        "method" -> copy(method = value, fieldErrors = fieldErrors - field)
        "reference" -> copy(reference = value, fieldErrors = fieldErrors - field)
        else -> this
    }
}

data class BillingUiState(
    val access: BillingAccess,
    val section: BillingSection = BillingSection.LIST,
    val loading: Boolean = false,
    val amountsVisible: Boolean = false,
    val projects: List<ProjectOption> = emptyList(),
    val clients: List<ClientOption> = emptyList(),
    val invoices: List<InvoiceView> = emptyList(),
    val filters: BillingFilters = BillingFilters(),
    val preview: InvoiceView? = null,
    val createdInvoice: InvoiceView? = null,
    val selectedInvoice: InvoiceView? = null,
    val payments: List<PaymentView> = emptyList(),
    val recordedPayment: PaymentView? = null,
    val invoiceForm: InvoiceFormState = InvoiceFormState(),
    val paymentForm: PaymentFormState = PaymentFormState(),
    val submitting: Boolean = false,
    val downloadUrl: String? = null,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val savedMessage: String? = null,
    val duplicateInvoiceId: String? = null,
    val offline: Boolean = false,
) {
    fun amountText(paise: Long): String = BillingMoney.format(paise, amountsVisible)

    fun withAmountsVisible(visible: Boolean): BillingUiState =
        copy(amountsVisible = visible)

    fun afterSignOut(): BillingUiState = copy(
        amountsVisible = false,
        invoices = emptyList(),
        filters = BillingFilters(),
        preview = null,
        createdInvoice = null,
        selectedInvoice = null,
        payments = emptyList(),
        recordedPayment = null,
        downloadUrl = null,
        errorMessage = null,
        requestId = null,
        denied = false,
        savedMessage = null,
        duplicateInvoiceId = null,
        offline = false,
        submitting = false,
    )
}

object BillingMoney {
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

val INVOICE_KINDS: List<String> = listOf("REGULAR", "SUPPLEMENTARY")

val INVOICE_STATUSES: List<String> = listOf(
    "GENERATED",
    "PARTIALLY_PAID",
    "PAID",
    "VOID",
)

val PAYMENT_METHODS: List<String> = listOf(
    "BANK_TRANSFER",
    "UPI",
    "CHEQUE",
    "CASH",
    "OTHER",
)
