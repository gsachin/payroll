package com.payroll.mobile.feature.payroll

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakePayrollRemote : PayrollRemote {
    var blockPay = false
    val payStarted = CompletableDeferred<Unit>()
    val payRelease = CompletableDeferred<Unit>()
    var failPayOnce = false
    var payCalls = 0
    var payKeys = mutableListOf<String>()
    var verifyCalls = 0
    var listCalls = 0

    override suspend fun getPayrollSummary(month: String, projectId: String?): List<PayLineView> {
        listCalls += 1
        return listOf(sampleLine())
    }

    override suspend fun listPayRuns(): List<PayRunView> {
        listCalls += 1
        return listOf(sampleRun())
    }

    override suspend fun draftPayRun(
        idempotencyKey: String,
        periodStart: String,
        periodEnd: String,
    ): PayRunView {
        listCalls += 1
        return sampleRun(periodStart = periodStart, periodEnd = periodEnd)
    }

    override suspend fun getPayRun(id: String): PayRunView = sampleRun()

    override suspend fun lockPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        version: Int,
        acknowledgeUnmarked: Boolean,
    ): PayRunView = sampleRun().copy(status = "LOCKED")

    override suspend fun voidPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayRunView = sampleRun().copy(status = "VOID")

    override suspend fun payLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): PayLineView {
        payCalls += 1
        payKeys += idempotencyKey
        if (failPayOnce) {
            failPayOnce = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
        if (blockPay) {
            payStarted.complete(Unit)
            payRelease.await()
        }
        return sampleLine().copy(status = "PAID", paidAt = "${paidOn}T00:00:00Z")
    }

    override suspend fun reversePayLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayLineView = sampleLine().copy(status = "VOID")

    override suspend fun listAdjustments(): List<AdjustmentView> = emptyList()

    override suspend fun createAdjustment(
        idempotencyKey: String,
        grant: String,
        employeeId: String,
        amountPaise: Long,
        reason: String,
    ): AdjustmentView = AdjustmentView(
        id = "adjust-1",
        employeeId = employeeId,
        amountPaise = amountPaise,
        reason = reason,
        status = "PENDING",
    )

    override suspend fun listMyPayslips(): List<PayLineView> = listOf(sampleLine())

    override suspend fun getMyPayslip(id: String): PayLineView = sampleLine()

    override suspend fun listAdvances(): List<AdvanceView> = listOf(sampleAdvance())

    override suspend fun giveAdvance(
        idempotencyKey: String,
        grant: String,
        input: GiveAdvanceInput,
    ): List<AdvanceView> = listOf(sampleAdvance())

    override suspend fun adjustAdvance(
        idempotencyKey: String,
        id: String,
        grant: String,
        deltaPaise: Long,
        note: String,
    ): AdvanceView = sampleAdvance()

    override suspend fun listMyAdvances(): List<AdvanceView> = listOf(sampleAdvance())

    override suspend fun exitPerson(
        idempotencyKey: String,
        grant: String,
        id: String,
        input: ExitInput,
    ): SettlementView = sampleSettlement()

    override suspend fun getSettlement(id: String): SettlementView = sampleSettlement()

    override suspend fun finaliseSettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): SettlementView = sampleSettlement().copy(status = "FINALISED")

    override suspend fun paySettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): SettlementView = sampleSettlement().copy(status = "PAID")

    override suspend fun verifyStepUp(action: String, resourceId: String?, pin: String): String {
        verifyCalls += 1
        return "grant-$action"
    }

    private fun sampleLine() = PayLineView(
        id = "line-1",
        employeeId = "employee-1",
        name = "Asha Demo",
        payableDays = 10.0,
        grossPaise = 800000,
        netPaise = 760000,
        status = "PENDING",
        items = listOf(
            PayItemView(
                kind = "BASE",
                description = "Present days",
                workDate = null,
                amountPaise = 800000,
            ),
        ),
        version = 1,
    )

    private fun sampleRun(
        periodStart: String = "2026-12-01",
        periodEnd: String = "2026-12-31",
    ) = PayRunView(
        id = "run-1",
        periodStart = periodStart,
        periodEnd = periodEnd,
        status = "DRAFT",
        lines = listOf(sampleLine()),
        policyVersion = "1",
        unmarkedDays = 0,
        version = 1,
    )

    private fun sampleAdvance() = AdvanceView(
        id = "advance-1",
        employeeId = "employee-1",
        givenPaise = 500000,
        repaidPaise = 0,
        outstandingPaise = 500000,
        givenOn = "2026-12-25",
    )

    private fun sampleSettlement() = SettlementView(
        id = "settlement-1",
        employeeId = "employee-1",
        lastWorkingDate = "2026-12-31",
        status = "PENDING",
        items = listOf(
            SettlementItemView(
                kind = "BASE",
                description = "Final wages",
                workDate = null,
                amountPaise = 160000,
            ),
        ),
        netPaise = 323000,
        version = 1,
    )
}

class PayrollScreensTest {
    private val adminAccess = PayrollAccess.forRole(
        role = "ADMIN",
        capabilities = setOf(
            "payroll.view",
            "payroll.mark_paid",
            "advances.manage",
            "settlement.exit",
        ),
    )

    private val employeeAccess = PayrollAccess.forRole(
        role = "EMPLOYEE",
        capabilities = setOf(
            "payroll.view",
            "advances.manage",
            "settlement.exit",
        ),
    )

    private val viewerAccess = PayrollAccess.forRole(
        role = "VIEWER",
        capabilities = setOf("payroll.view"),
    )

    @Test
    fun `A05-01 amounts hidden by default`() {
        val line = PayLineView(
            id = "line-1",
            employeeId = "employee-1",
            name = "Asha Demo",
            payableDays = 10.0,
            grossPaise = 800000,
            netPaise = 760000,
            status = "PENDING",
            items = emptyList(),
            version = 1,
        )
        val advance = AdvanceView(
            id = "advance-1",
            employeeId = "employee-1",
            givenPaise = 500000,
            repaidPaise = 0,
            outstandingPaise = 500000,
            givenOn = "2026-12-25",
        )
        val settlement = SettlementView(
            id = "settlement-1",
            employeeId = "employee-1",
            lastWorkingDate = "2026-12-31",
            status = "PENDING",
            items = emptyList(),
            netPaise = 323000,
            version = 1,
        )

        val sections = listOf(
            PayrollSection.PAYROLL_SUMMARY,
            PayrollSection.PAY_RUN,
            PayrollSection.GIVE_ADVANCE,
            PayrollSection.MY_ADVANCES,
            PayrollSection.MY_PAYSLIP,
            PayrollSection.EXIT_SETTLEMENT,
        )
        for (section in sections) {
            val state = PayrollUiState(
                access = adminAccess,
                section = section,
                summary = listOf(line),
                selectedRun = PayRunView(
                    id = "run-1",
                    periodStart = "2026-12-01",
                    periodEnd = "2026-12-31",
                    status = "DRAFT",
                    lines = listOf(line),
                    policyVersion = "1",
                    unmarkedDays = 0,
                    version = 1,
                ),
                advances = listOf(advance),
                myAdvances = listOf(advance),
                myPayslips = listOf(line),
                selectedPayslip = line,
                selectedSettlement = settlement,
            )
            assertFalse("Amounts must be hidden in $section by default", state.amountsVisible)
            assertEquals(PayrollMoney.MASK, state.amountText(line.netPaise))
            assertEquals(PayrollMoney.MASK, state.amountText(advance.outstandingPaise))
            assertEquals(PayrollMoney.MASK, state.amountText(settlement.netPaise))
            assertFalse(state.amountText(settlement.netPaise).contains("3230"))
            assertFalse(state.amountText(line.netPaise).contains("7600"))
        }

        val hidden = PayrollUiState(
            access = adminAccess,
            summary = listOf(line),
            selectedSettlement = settlement,
        )
        assertEquals("••••", hidden.amountText(line.netPaise))
        val shown = hidden.withAmountsVisible(true)
        assertTrue(shown.amountsVisible)
        assertEquals("₹7600.00", shown.amountText(line.netPaise))
        assertEquals("₹3230.00", shown.amountText(settlement.netPaise))
        assertEquals("₹0.00", shown.amountText(0L))
        val signedOut = shown.afterSignOut()
        assertFalse(signedOut.amountsVisible)
        assertEquals("••••", signedOut.amountText(line.netPaise))

        assertTrue(adminAccess.canViewPayroll)
        assertTrue(adminAccess.canManagePayroll)
        assertTrue(adminAccess.canGiveAdvance)
        assertTrue(adminAccess.canManageSettlement)
        assertTrue(viewerAccess.canViewPayroll)
        assertFalse(viewerAccess.canManagePayroll)
        assertFalse(viewerAccess.canGiveAdvance)
        assertFalse(viewerAccess.canManageSettlement)
        assertTrue(employeeAccess.canViewOwnPayslips)
        assertTrue(employeeAccess.canViewOwnAdvances)
        assertFalse(employeeAccess.canManagePayroll)
    }

    @Test
    fun `A05-02 double tap pays once`() = runBlocking {
        val remote = FakePayrollRemote().apply { blockPay = true }
        var generated = 0
        val repository = PayrollRepository(
            remote = remote,
            access = adminAccess,
            idGenerator = {
                generated += 1
                "key-$generated"
            },
        )

        val first = async {
            repository.payLine(
                id = "line-1",
                paidOn = "2026-12-31",
                reference = "NEFT-001",
                version = 1,
                pin = "1234",
            )
        }
        remote.payStarted.await()
        val second = async {
            repository.payLine(
                id = "line-1",
                paidOn = "2026-12-31",
                reference = "NEFT-001",
                version = 1,
                pin = "1234",
            )
        }
        yield()
        assertEquals("Double tap must call the server once", 1, remote.payCalls)
        remote.payRelease.complete(Unit)
        val firstResult = first.await()
        val secondResult = second.await()
        assertEquals("PAID", firstResult.status)
        assertEquals(firstResult, secondResult)
        assertEquals(1, remote.payCalls)
        assertEquals(1, remote.payKeys.toSet().size)
        assertEquals("key-1", remote.payKeys.single())
        assertEquals(1, remote.verifyCalls)

        val retryRemote = FakePayrollRemote().apply { failPayOnce = true }
        var retryGenerated = 0
        val retryRepository = PayrollRepository(
            remote = retryRemote,
            access = adminAccess,
            idGenerator = {
                retryGenerated += 1
                "retry-key-$retryGenerated"
            },
        )
        val failed = runCatching {
            retryRepository.payLine(
                id = "line-1",
                paidOn = "2026-12-31",
                reference = "NEFT-002",
                version = 1,
                pin = "1234",
            )
        }
        assertTrue(failed.isFailure)
        val retried = retryRepository.payLine(
            id = "line-1",
            paidOn = "2026-12-31",
            reference = "NEFT-002",
            version = 1,
            pin = "1234",
        )
        assertEquals("PAID", retried.status)
        assertEquals(2, retryRemote.payCalls)
        assertEquals(retryRemote.payKeys[0], retryRemote.payKeys[1])
        assertEquals("retry-key-1", retryRemote.payKeys[1])

        val viewerRepository = PayrollRepository(
            remote = FakePayrollRemote(),
            access = viewerAccess,
            idGenerator = { "viewer-key" },
        )
        val denied = runCatching {
            viewerRepository.payLine(
                id = "line-1",
                paidOn = "2026-12-31",
                reference = "NEFT-003",
                version = 1,
                pin = "1234",
            )
        }.exceptionOrNull()
        assertTrue(denied is ApiException)
        assertEquals("FORBIDDEN", (denied as ApiException).code)
    }
}
