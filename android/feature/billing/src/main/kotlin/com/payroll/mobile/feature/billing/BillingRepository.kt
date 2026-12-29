package com.payroll.mobile.feature.billing

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.CompletableDeferred
import java.util.UUID

class BillingRepository(
    private val remote: BillingRemote,
    val access: BillingAccess,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private val lock = Any()
    private val createInFlight = mutableMapOf<String, CompletableDeferred<InvoiceView>>()
    private val paymentInFlight = mutableMapOf<String, CompletableDeferred<PaymentView>>()
    private val retryKeys = mutableMapOf<String, String>()

    private fun requirePermission(allowed: Boolean) {
        if (!allowed) {
            throw ApiException(
                code = "FORBIDDEN",
                message = "You do not have permission to perform this action.",
                requestId = null,
                status = 403,
            )
        }
    }

    private fun keyFor(actionKey: String): String = synchronized(lock) {
        retryKeys.getOrPut(actionKey) { idGenerator() }
    }

    private fun clearKey(actionKey: String) {
        synchronized(lock) { retryKeys.remove(actionKey) }
    }

    suspend fun listProjects(): List<ProjectOption> {
        requirePermission(access.canViewInvoices || access.canCreateInvoice)
        return remote.listProjects()
    }

    suspend fun listClients(): List<ClientOption> {
        requirePermission(access.canViewInvoices || access.canCreateInvoice)
        return remote.listClients()
    }

    suspend fun previewInvoice(
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView {
        requirePermission(access.canCreateInvoice)
        return remote.previewInvoice(projectId, month, kind)
    }

    suspend fun createInvoice(
        projectId: String,
        month: String,
        kind: String,
        pin: String,
    ): InvoiceView {
        requirePermission(access.canCreateInvoice)
        val actionKey = "createInvoice:$projectId:$month:$kind"
        val deferred: CompletableDeferred<InvoiceView>
        val existing: CompletableDeferred<InvoiceView>?
        synchronized(lock) {
            existing = createInFlight[actionKey]
            if (existing == null) {
                deferred = CompletableDeferred()
                createInFlight[actionKey] = deferred
            } else {
                deferred = existing
            }
        }
        if (existing != null) return existing.await()
        try {
            val key = keyFor(actionKey)
            val grant = remote.verifyStepUp("createInvoice", projectId, pin)
            val result = remote.createInvoice(key, grant, projectId, month, kind)
            clearKey(actionKey)
            deferred.complete(result)
            return result
        } catch (error: Throwable) {
            deferred.completeExceptionally(error)
            throw error
        } finally {
            synchronized(lock) {
                if (createInFlight[actionKey] === deferred) createInFlight.remove(actionKey)
            }
        }
    }

    suspend fun listInvoices(
        status: String? = null,
        clientId: String? = null,
        projectId: String? = null,
        cursor: String? = null,
        limit: Int? = 200,
    ): List<InvoiceView> {
        requirePermission(access.canViewInvoices)
        return remote.listInvoices(status, clientId, projectId, cursor, limit)
    }

    suspend fun getInvoice(id: String): InvoiceView {
        requirePermission(access.canViewInvoices)
        return remote.getInvoice(id)
    }

    suspend fun listPayments(
        invoiceId: String,
        cursor: String? = null,
        limit: Int? = 200,
    ): List<PaymentView> {
        requirePermission(access.canViewInvoices)
        return remote.listPayments(invoiceId, cursor, limit)
    }

    suspend fun recordPayment(
        invoiceId: String,
        amountPaise: Long,
        receivedOn: String,
        method: String,
        reference: String?,
        pin: String,
    ): PaymentView {
        requirePermission(access.canRecordPayment)
        val actionKey =
            "recordPayment:$invoiceId:$amountPaise:$receivedOn:$method:${reference.orEmpty()}"
        val deferred: CompletableDeferred<PaymentView>
        val existing: CompletableDeferred<PaymentView>?
        synchronized(lock) {
            existing = paymentInFlight[actionKey]
            if (existing == null) {
                deferred = CompletableDeferred()
                paymentInFlight[actionKey] = deferred
            } else {
                deferred = existing
            }
        }
        if (existing != null) return existing.await()
        try {
            val key = keyFor(actionKey)
            val grant = remote.verifyStepUp("recordPayment", invoiceId, pin)
            val result = remote.recordPayment(
                idempotencyKey = key,
                invoiceId = invoiceId,
                grant = grant,
                amountPaise = amountPaise,
                receivedOn = receivedOn,
                method = method,
                reference = reference,
            )
            clearKey(actionKey)
            deferred.complete(result)
            return result
        } catch (error: Throwable) {
            deferred.completeExceptionally(error)
            throw error
        } finally {
            synchronized(lock) {
                if (paymentInFlight[actionKey] === deferred) paymentInFlight.remove(actionKey)
            }
        }
    }

    suspend fun createDownload(fileId: String): DownloadTicket {
        requirePermission(access.canViewInvoices)
        return remote.createDownload(fileId)
    }
}
