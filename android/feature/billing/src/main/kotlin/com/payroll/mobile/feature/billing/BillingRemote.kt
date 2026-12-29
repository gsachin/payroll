package com.payroll.mobile.feature.billing

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Invoice
import com.payroll.mobile.network.generated.InvoiceReq
import com.payroll.mobile.network.generated.Payment
import com.payroll.mobile.network.generated.PaymentReq
import com.payroll.mobile.network.generated.VerifyReq

interface BillingRemote {
    suspend fun listProjects(): List<ProjectOption>
    suspend fun listClients(): List<ClientOption>
    suspend fun previewInvoice(projectId: String, month: String, kind: String): InvoiceView

    suspend fun createInvoice(
        idempotencyKey: String,
        grant: String,
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView

    suspend fun listInvoices(
        status: String?,
        clientId: String?,
        projectId: String?,
        cursor: String?,
        limit: Int?,
    ): List<InvoiceView>

    suspend fun getInvoice(id: String): InvoiceView
    suspend fun listPayments(
        invoiceId: String,
        cursor: String?,
        limit: Int?,
    ): List<PaymentView>

    suspend fun recordPayment(
        idempotencyKey: String,
        invoiceId: String,
        grant: String,
        amountPaise: Long,
        receivedOn: String,
        method: String,
        reference: String?,
    ): PaymentView

    suspend fun createDownload(fileId: String): DownloadTicket
    suspend fun verifyStepUp(action: String, resourceId: String?, pin: String): String
}

class NetworkBillingRemote(
    private val apiClient: ApiClient,
) : BillingRemote {
    override suspend fun listProjects(): List<ProjectOption> =
        apiClient.execute { listProjects(limit = 200) }
            .mapNotNull { project ->
                project.id?.let { ProjectOption(id = it, name = project.name) }
            }

    override suspend fun listClients(): List<ClientOption> =
        apiClient.execute { listClients(limit = 200) }
            .mapNotNull { client ->
                client.id?.let { ClientOption(id = it, name = client.name) }
            }

    override suspend fun previewInvoice(
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView = apiClient.execute {
        previewInvoice(projectId = projectId, month = month, kind = kind)
    }.toModel()

    override suspend fun createInvoice(
        idempotencyKey: String,
        grant: String,
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView = apiClient.execute {
        createInvoice(
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = InvoiceReq(projectId = projectId, month = month, kind = kind),
        )
    }.toModel()

    override suspend fun listInvoices(
        status: String?,
        clientId: String?,
        projectId: String?,
        cursor: String?,
        limit: Int?,
    ): List<InvoiceView> = apiClient.execute {
        listInvoices(
            status = status,
            clientId = clientId,
            projectId = projectId,
            cursor = cursor,
            limit = limit,
        )
    }.map { it.toModel() }

    override suspend fun getInvoice(id: String): InvoiceView =
        apiClient.execute { getInvoice(id) }.toModel()

    override suspend fun listPayments(
        invoiceId: String,
        cursor: String?,
        limit: Int?,
    ): List<PaymentView> = apiClient.execute {
        listPayments(id = invoiceId, cursor = cursor, limit = limit)
    }.map { it.toModel() }

    override suspend fun recordPayment(
        idempotencyKey: String,
        invoiceId: String,
        grant: String,
        amountPaise: Long,
        receivedOn: String,
        method: String,
        reference: String?,
    ): PaymentView = apiClient.execute {
        recordPayment(
            id = invoiceId,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = PaymentReq(
                amountPaise = amountPaise,
                receivedOn = receivedOn,
                method = method,
                reference = reference?.trim()?.takeIf { it.isNotEmpty() },
            ),
        )
    }.toModel()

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

private fun Invoice.toModel() = InvoiceView(
    id = id,
    invoiceNumber = invoiceNumber,
    status = status,
    isOverdue = isOverdue ?: false,
    lines = lines.map { it.toModel() },
    subtotalPaise = subtotalPaise,
    cgstPaise = cgstPaise,
    sgstPaise = sgstPaise,
    igstPaise = igstPaise,
    totalPaise = totalPaise,
    outstandingPaise = outstandingPaise,
    dueDate = dueDate,
    warnings = warnings.orEmpty(),
    fileId = fileId,
    version = version,
)

private fun com.payroll.mobile.network.generated.InvoiceLine.toModel() = InvoiceLineView(
    id = id,
    workDate = workDate,
    name = name,
    kind = kind,
    dayFraction = dayFraction,
    billRatePaise = billRatePaise,
    allowancePaise = allowancePaise,
    lineTotalPaise = lineTotalPaise,
)

private fun Payment.toModel() = PaymentView(
    id = id,
    entryType = entryType,
    amountPaise = amountPaise,
    receivedOn = receivedOn,
    method = method,
    reference = reference,
)
