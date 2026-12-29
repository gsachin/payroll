package com.payroll.mobile.feature.billing

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeBillingRemote : BillingRemote {
    var blockPayment = false
    val paymentStarted = CompletableDeferred<Unit>()
    val paymentRelease = CompletableDeferred<Unit>()
    var failPaymentOnce = false
    var failCreateOnce = false
    var paymentCalls = 0
    val paymentKeys = mutableListOf<String>()
    var createCalls = 0
    val createKeys = mutableListOf<String>()
    var verifyCalls = 0
    var lastCreateGrant: String? = null
    var lastCreateMonth: String? = null
    var lastPaymentAmount: Long? = null
    var lastPaymentReference: String? = null
    var listCalls = 0

    override suspend fun listProjects(): List<ProjectOption> =
        listOf(ProjectOption(id = "project-1", name = "Tower A"))

    override suspend fun listClients(): List<ClientOption> =
        listOf(ClientOption(id = "client-1", name = "Acme"))

    override suspend fun previewInvoice(
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView = samplePreview()

    override suspend fun createInvoice(
        idempotencyKey: String,
        grant: String,
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView {
        createCalls += 1
        createKeys += idempotencyKey
        lastCreateGrant = grant
        lastCreateMonth = month
        if (failCreateOnce) {
            failCreateOnce = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
        return samplePreview().copy(
            id = "invoice-1",
            invoiceNumber = "INV-2026-00013",
            status = "GENERATED",
            version = 1,
        )
    }

    override suspend fun listInvoices(
        status: String?,
        clientId: String?,
        projectId: String?,
        cursor: String?,
        limit: Int?,
    ): List<InvoiceView> {
        listCalls += 1
        return listOf(
            samplePreview().copy(
                id = "invoice-1",
                invoiceNumber = "INV-2026-00013",
                status = "GENERATED",
                version = 1,
            ),
        )
    }

    override suspend fun getInvoice(id: String): InvoiceView =
        samplePreview().copy(
            id = id,
            invoiceNumber = "INV-2026-00013",
            status = "PARTIALLY_PAID",
            outstandingPaise = 60360,
            version = 2,
        )

    override suspend fun listPayments(
        invoiceId: String,
        cursor: String?,
        limit: Int?,
    ): List<PaymentView> = listOf(samplePayment())

    override suspend fun recordPayment(
        idempotencyKey: String,
        invoiceId: String,
        grant: String,
        amountPaise: Long,
        receivedOn: String,
        method: String,
        reference: String?,
    ): PaymentView {
        paymentCalls += 1
        paymentKeys += idempotencyKey
        lastPaymentAmount = amountPaise
        lastPaymentReference = reference
        if (failPaymentOnce) {
            failPaymentOnce = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
        if (blockPayment) {
            paymentStarted.complete(Unit)
            paymentRelease.await()
        }
        return samplePayment(amountPaise = amountPaise)
    }

    override suspend fun createDownload(fileId: String): DownloadTicket =
        DownloadTicket(url = "https://files.example.test/$fileId", expiresAt = "2026-12-29T12:00:00Z")

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String {
        verifyCalls += 1
        return "grant-$action"
    }

    private fun samplePreview(): InvoiceView = InvoiceView(
        id = null,
        invoiceNumber = null,
        status = null,
        isOverdue = false,
        lines = listOf(
            InvoiceLineView(
                id = null,
                workDate = "2026-12-01",
                name = "Asha Demo",
                kind = "ATTENDANCE",
                dayFraction = 1.0,
                billRatePaise = 100000,
                allowancePaise = 2000,
                lineTotalPaise = 102000,
            ),
        ),
        subtotalPaise = 102000,
        cgstPaise = 9180,
        sgstPaise = 9180,
        igstPaise = 0,
        totalPaise = 120360,
        outstandingPaise = 120360,
        dueDate = "2027-01-15",
        warnings = emptyList(),
        fileId = null,
        version = null,
    )

    private fun samplePayment(amountPaise: Long = 120360): PaymentView = PaymentView(
        id = "payment-1",
        entryType = "PAYMENT",
        amountPaise = amountPaise,
        receivedOn = "2026-12-29",
        method = "BANK_TRANSFER",
        reference = "REF-SAMPLE-1",
    )
}

class BillingScreensTest {
    private val adminAccess = BillingAccess.forRole(
        role = "ADMIN",
        capabilities = setOf(
            "invoices.view",
            "invoices.create_void",
            "payments.record_reverse",
        ),
    )

    private val supervisorAccess = BillingAccess.forRole(
        role = "SUPERVISOR",
        capabilities = setOf(
            "invoices.view",
            "payments.record_reverse",
        ),
    )

    private val viewerAccess = BillingAccess.forRole(
        role = "VIEWER",
        capabilities = setOf("invoices.view"),
    )

    @Test
    fun `A06-01 preview equals created totals`() = runBlocking {
        val remote = FakeBillingRemote()
        var generated = 0
        val repository = BillingRepository(
            remote = remote,
            access = adminAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )

        val preview = repository.previewInvoice(
            projectId = "project-1",
            month = "2026-12",
            kind = "REGULAR",
        )
        val created = repository.createInvoice(
            projectId = "project-1",
            month = "2026-12",
            kind = "REGULAR",
            pin = "1234",
        )

        assertEquals(preview.lines.size, created.lines.size)
        assertEquals(
            preview.lines.map { it.lineTotalPaise },
            created.lines.map { it.lineTotalPaise },
        )
        assertEquals(preview.subtotalPaise, created.subtotalPaise)
        assertEquals(preview.cgstPaise, created.cgstPaise)
        assertEquals(preview.sgstPaise, created.sgstPaise)
        assertEquals(preview.igstPaise, created.igstPaise)
        assertEquals(preview.totalPaise, created.totalPaise)
        assertEquals(preview.outstandingPaise, created.outstandingPaise)
        assertEquals(preview.dueDate, created.dueDate)
        assertEquals("GENERATED", created.status)
        assertEquals("INV-2026-00013", created.invoiceNumber)
        assertEquals(1, remote.verifyCalls)
        assertEquals("grant-createInvoice", remote.lastCreateGrant)
        assertEquals("2026-12", remote.lastCreateMonth)
        assertEquals("key-1", remote.createKeys.single())

        val state = BillingUiState(
            access = adminAccess,
            preview = preview,
            createdInvoice = created,
        )
        assertFalse("Amounts must be hidden by default", state.amountsVisible)
        assertEquals(BillingMoney.MASK, state.amountText(created.totalPaise))
        assertEquals(BillingMoney.MASK, state.amountText(preview.totalPaise))
        assertFalse(state.amountText(created.totalPaise).contains("1203"))

        val shown = state.withAmountsVisible(true)
        assertTrue(shown.amountsVisible)
        assertEquals("₹1203.60", shown.amountText(preview.totalPaise))
        assertEquals(shown.amountText(preview.totalPaise), shown.amountText(created.totalPaise))
        assertEquals("₹1020.00", shown.amountText(preview.subtotalPaise))
        assertEquals("₹91.80", shown.amountText(preview.cgstPaise))
        assertEquals("₹91.80", shown.amountText(preview.sgstPaise))
        assertEquals("₹0.00", shown.amountText(preview.igstPaise))

        val signedOut = shown.afterSignOut()
        assertFalse(signedOut.amountsVisible)
        assertEquals(BillingMoney.MASK, signedOut.amountText(created.totalPaise))
    }

    @Test
    fun `create invoice reuses idempotency key after lost response`() = runBlocking {
        val remote = FakeBillingRemote().apply { failCreateOnce = true }
        var generated = 0
        val repository = BillingRepository(
            remote = remote,
            access = adminAccess,
            idGenerator = {
                generated += 1
                "retry-key-$generated"
            },
        )

        val failed = runCatching {
            repository.createInvoice(
                projectId = "project-1",
                month = "2026-12",
                kind = "REGULAR",
                pin = "1234",
            )
        }
        assertTrue(failed.isFailure)

        val created = repository.createInvoice(
            projectId = "project-1",
            month = "2026-12",
            kind = "REGULAR",
            pin = "1234",
        )
        assertEquals("INV-2026-00013", created.invoiceNumber)
        assertEquals(2, remote.createCalls)
        assertEquals(remote.createKeys[0], remote.createKeys[1])
        assertEquals("retry-key-1", remote.createKeys[1])
    }

    @Test
    fun `record payment double tap uses one idempotency key`() = runBlocking {
        val remote = FakeBillingRemote().apply { blockPayment = true }
        var generated = 0
        val repository = BillingRepository(
            remote = remote,
            access = supervisorAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )

        val first = async {
            repository.recordPayment(
                invoiceId = "invoice-1",
                amountPaise = 60360,
                receivedOn = "2026-12-29",
                method = "BANK_TRANSFER",
                reference = "REF-SAMPLE-1",
                pin = "1234",
            )
        }
        remote.paymentStarted.await()
        val second = async {
            repository.recordPayment(
                invoiceId = "invoice-1",
                amountPaise = 60360,
                receivedOn = "2026-12-29",
                method = "BANK_TRANSFER",
                reference = "REF-SAMPLE-1",
                pin = "1234",
            )
        }
        yield()
        assertEquals("Double tap must call the server once", 1, remote.paymentCalls)
        remote.paymentRelease.complete(Unit)
        val firstResult = first.await()
        val secondResult = second.await()
        assertEquals(firstResult, secondResult)
        assertEquals(1, remote.paymentCalls)
        assertEquals(1, remote.paymentKeys.toSet().size)
        assertEquals("key-1", remote.paymentKeys.single())
        assertEquals(60360L, remote.lastPaymentAmount)
        assertEquals("REF-SAMPLE-1", remote.lastPaymentReference)
        assertEquals("PAYMENT", firstResult.entryType)

        val retryRemote = FakeBillingRemote().apply { failPaymentOnce = true }
        var retryGenerated = 0
        val retryRepository = BillingRepository(
            remote = retryRemote,
            access = supervisorAccess,
            idGenerator = {
                retryGenerated += 1
                "retry-key-$retryGenerated"
            },
        )
        val failed = runCatching {
            retryRepository.recordPayment(
                invoiceId = "invoice-1",
                amountPaise = 60360,
                receivedOn = "2026-12-29",
                method = "BANK_TRANSFER",
                reference = "REF-SAMPLE-2",
                pin = "1234",
            )
        }
        assertTrue(failed.isFailure)
        val retried = retryRepository.recordPayment(
            invoiceId = "invoice-1",
            amountPaise = 60360,
            receivedOn = "2026-12-29",
            method = "BANK_TRANSFER",
            reference = "REF-SAMPLE-2",
            pin = "1234",
        )
        assertEquals("PAYMENT", retried.entryType)
        assertEquals(2, retryRemote.paymentCalls)
        assertEquals(retryRemote.paymentKeys[0], retryRemote.paymentKeys[1])
        assertEquals("retry-key-1", retryRemote.paymentKeys[1])
    }

    @Test
    fun `viewer is read only for billing writes`() = runBlocking {
        val remote = FakeBillingRemote()
        val repository = BillingRepository(
            remote = remote,
            access = viewerAccess,
            idGenerator = { "viewer-key" },
        )

        assertTrue(viewerAccess.canViewInvoices)
        assertFalse(viewerAccess.canCreateInvoice)
        assertFalse(viewerAccess.canRecordPayment)
        assertTrue(viewerAccess.readOnly)
        assertTrue(supervisorAccess.canRecordPayment)
        assertFalse(supervisorAccess.canCreateInvoice)
        assertFalse(supervisorAccess.readOnly)

        val createDenied = runCatching {
            repository.createInvoice(
                projectId = "project-1",
                month = "2026-12",
                kind = "REGULAR",
                pin = "1234",
            )
        }
        assertTrue(createDenied.exceptionOrNull() is ApiException)
        assertEquals("FORBIDDEN", (createDenied.exceptionOrNull() as ApiException).code)
        assertEquals(0, remote.createCalls)

        val paymentDenied = runCatching {
            repository.recordPayment(
                invoiceId = "invoice-1",
                amountPaise = 1000,
                receivedOn = "2026-12-29",
                method = "CASH",
                reference = null,
                pin = "1234",
            )
        }
        assertTrue(paymentDenied.exceptionOrNull() is ApiException)
        assertEquals("FORBIDDEN", (paymentDenied.exceptionOrNull() as ApiException).code)
        assertEquals(0, remote.paymentCalls)

        val previewDenied = runCatching {
            repository.previewInvoice("project-1", "2026-12", "REGULAR")
        }
        assertTrue(previewDenied.exceptionOrNull() is ApiException)
        assertEquals("FORBIDDEN", (previewDenied.exceptionOrNull() as ApiException).code)
    }
}
