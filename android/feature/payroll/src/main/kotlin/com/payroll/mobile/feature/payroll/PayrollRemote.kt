package com.payroll.mobile.feature.payroll

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Adjustment
import com.payroll.mobile.network.generated.Advance
import com.payroll.mobile.network.generated.AdvanceAdjustReq
import com.payroll.mobile.network.generated.AdvanceReq
import com.payroll.mobile.network.generated.ExitReq
import com.payroll.mobile.network.generated.LockReq
import com.payroll.mobile.network.generated.MoneyOutReq
import com.payroll.mobile.network.generated.PayLine
import com.payroll.mobile.network.generated.PayRun
import com.payroll.mobile.network.generated.PayRunReq
import com.payroll.mobile.network.generated.ReasonReq
import com.payroll.mobile.network.generated.Settlement
import com.payroll.mobile.network.generated.VerifyReq

interface PayrollRemote {
    suspend fun getPayrollSummary(month: String, projectId: String?): List<PayLineView>
    suspend fun listPayRuns(): List<PayRunView>
    suspend fun draftPayRun(
        idempotencyKey: String,
        periodStart: String,
        periodEnd: String,
    ): PayRunView

    suspend fun getPayRun(id: String): PayRunView
    suspend fun lockPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        version: Int,
        acknowledgeUnmarked: Boolean,
    ): PayRunView

    suspend fun voidPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayRunView

    suspend fun payLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): PayLineView

    suspend fun reversePayLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayLineView

    suspend fun listAdjustments(): List<AdjustmentView>
    suspend fun createAdjustment(
        idempotencyKey: String,
        grant: String,
        employeeId: String,
        amountPaise: Long,
        reason: String,
    ): AdjustmentView

    suspend fun listMyPayslips(): List<PayLineView>
    suspend fun getMyPayslip(id: String): PayLineView

    suspend fun listAdvances(): List<AdvanceView>
    suspend fun giveAdvance(
        idempotencyKey: String,
        grant: String,
        input: GiveAdvanceInput,
    ): List<AdvanceView>

    suspend fun adjustAdvance(
        idempotencyKey: String,
        id: String,
        grant: String,
        deltaPaise: Long,
        note: String,
    ): AdvanceView

    suspend fun listMyAdvances(): List<AdvanceView>

    suspend fun exitPerson(
        idempotencyKey: String,
        grant: String,
        id: String,
        input: ExitInput,
    ): SettlementView

    suspend fun getSettlement(id: String): SettlementView
    suspend fun finaliseSettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): SettlementView

    suspend fun paySettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): SettlementView

    suspend fun verifyStepUp(action: String, resourceId: String?, pin: String): String
}

class NetworkPayrollRemote(
    private val apiClient: ApiClient,
) : PayrollRemote {
    override suspend fun getPayrollSummary(
        month: String,
        projectId: String?,
    ): List<PayLineView> = apiClient.execute {
        getPayrollSummary(month = month, projectId = projectId)
    }.map { it.toModel() }

    override suspend fun listPayRuns(): List<PayRunView> =
        apiClient.execute { listPayRuns() }.map { it.toModel() }

    override suspend fun draftPayRun(
        idempotencyKey: String,
        periodStart: String,
        periodEnd: String,
    ): PayRunView = apiClient.execute {
        draftPayRun(
            Idempotency_Key = idempotencyKey,
            body = PayRunReq(periodStart = periodStart, periodEnd = periodEnd),
        )
    }.toModel()

    override suspend fun getPayRun(id: String): PayRunView =
        apiClient.execute { getPayRun(id) }.toModel()

    override suspend fun lockPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        version: Int,
        acknowledgeUnmarked: Boolean,
    ): PayRunView = apiClient.execute {
        lockPayRun(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = LockReq(version = version, acknowledgeUnmarked = acknowledgeUnmarked),
        )
    }.toModel()

    override suspend fun voidPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayRunView = apiClient.execute {
        voidPayRun(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = ReasonReq(reason = reason, version = version),
        )
    }.toModel()

    override suspend fun payLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): PayLineView = apiClient.execute {
        payLine(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = MoneyOutReq(paidOn = paidOn, reference = reference, version = version),
        )
    }.toModel()

    override suspend fun reversePayLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayLineView = apiClient.execute {
        reversePayLine(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = ReasonReq(reason = reason, version = version),
        )
    }.toModel()

    override suspend fun listAdjustments(): List<AdjustmentView> =
        apiClient.execute { listAdjustments() }.map { it.toModel() }

    override suspend fun createAdjustment(
        idempotencyKey: String,
        grant: String,
        employeeId: String,
        amountPaise: Long,
        reason: String,
    ): AdjustmentView = apiClient.execute {
        createAdjustment(
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = Adjustment(
                id = null,
                employeeId = employeeId,
                amountPaise = amountPaise,
                reason = reason,
                sourceChangeId = null,
                status = null,
            ),
        )
    }.toModel()

    override suspend fun listMyPayslips(): List<PayLineView> =
        apiClient.execute { listMyPayslips() }.map { it.toModel() }

    override suspend fun getMyPayslip(id: String): PayLineView =
        apiClient.execute { getMyPayslip(id) }.toModel()

    override suspend fun listAdvances(): List<AdvanceView> =
        apiClient.execute { listAdvances() }.map { it.toModel() }

    override suspend fun giveAdvance(
        idempotencyKey: String,
        grant: String,
        input: GiveAdvanceInput,
    ): List<AdvanceView> = apiClient.execute {
        giveAdvance(
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = AdvanceReq(
                employeeIds = input.employeeIds,
                amountPaise = input.amountPaise,
                givenOn = input.givenOn,
                clientId = input.clientId,
                projectId = input.projectId,
                note = input.note,
            ),
        )
    }.map { it.toModel() }

    override suspend fun adjustAdvance(
        idempotencyKey: String,
        id: String,
        grant: String,
        deltaPaise: Long,
        note: String,
    ): AdvanceView = apiClient.execute {
        adjustAdvance(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = AdvanceAdjustReq(deltaPaise = deltaPaise, note = note),
        )
    }.toModel()

    override suspend fun listMyAdvances(): List<AdvanceView> =
        apiClient.execute { listMyAdvances() }.map { it.toModel() }

    override suspend fun exitPerson(
        idempotencyKey: String,
        grant: String,
        id: String,
        input: ExitInput,
    ): SettlementView = apiClient.execute {
        exitPerson(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = ExitReq(
                lastWorkingDate = input.lastWorkingDate,
                reason = input.reason,
                note = input.note,
            ),
        )
    }.toModel()

    override suspend fun getSettlement(id: String): SettlementView =
        apiClient.execute { getSettlement(id) }.toModel()

    override suspend fun finaliseSettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): SettlementView = apiClient.execute {
        finaliseSettlement(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = ReasonReq(reason = reason, version = version),
        )
    }.toModel()

    override suspend fun paySettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): SettlementView = apiClient.execute {
        paySettlement(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = MoneyOutReq(paidOn = paidOn, reference = reference, version = version),
        )
    }.toModel()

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

private fun PayLine.toModel() = PayLineView(
    id = id,
    employeeId = employeeId,
    name = name,
    payableDays = payableDays,
    grossPaise = grossPaise,
    netPaise = netPaise,
    status = status,
    paidAt = paidAt,
    bankLast4 = bankLast4,
    payslipFileId = payslipFileId,
    items = items.map { it.toModel() },
    version = version,
)

private fun com.payroll.mobile.network.generated.PayItem.toModel() = PayItemView(
    kind = kind,
    description = description,
    workDate = workDate,
    amountPaise = amountPaise,
)

private fun PayRun.toModel() = PayRunView(
    id = id.orEmpty(),
    periodStart = periodStart,
    periodEnd = periodEnd,
    status = status,
    lines = lines.map { it.toModel() },
    policyVersion = policyVersion,
    unmarkedDays = unmarkedDays,
    version = version,
)

private fun Adjustment.toModel() = AdjustmentView(
    id = id.orEmpty(),
    employeeId = employeeId,
    amountPaise = amountPaise,
    reason = reason,
    sourceChangeId = sourceChangeId,
    status = status.orEmpty(),
)

private fun Advance.toModel() = AdvanceView(
    id = id,
    employeeId = employeeId,
    givenPaise = givenPaise,
    repaidPaise = repaidPaise,
    outstandingPaise = outstandingPaise,
    givenOn = givenOn,
)

private fun Settlement.toModel() = SettlementView(
    id = id,
    employeeId = employeeId,
    lastWorkingDate = lastWorkingDate,
    status = status,
    items = items.map {
        SettlementItemView(
            kind = it.kind,
            description = it.description,
            workDate = it.workDate,
            amountPaise = it.amountPaise,
        )
    },
    netPaise = netPaise,
    fileId = fileId,
    version = version,
)
