package com.payroll.mobile.feature.payroll

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.CompletableDeferred
import java.util.UUID

class PayrollRepository(
    private val remote: PayrollRemote,
    val access: PayrollAccess,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private val lock = Any()
    private val payInFlight = mutableMapOf<String, CompletableDeferred<PayLineView>>()
    private val retryKeys = mutableMapOf<String, String>()

    private fun requirePermission(allowed: Boolean) {
        if (!allowed || access.readOnly) {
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

    suspend fun getPayrollSummary(month: String, projectId: String? = null): List<PayLineView> =
        remote.getPayrollSummary(month, projectId)

    suspend fun listPayRuns(): List<PayRunView> = remote.listPayRuns()

    suspend fun draftPayRun(periodStart: String, periodEnd: String): PayRunView {
        requirePermission(access.canManagePayroll)
        val actionKey = "draftPayRun:$periodStart:$periodEnd"
        val key = keyFor(actionKey)
        val result = remote.draftPayRun(key, periodStart, periodEnd)
        clearKey(actionKey)
        return result
    }

    suspend fun getPayRun(id: String): PayRunView = remote.getPayRun(id)

    suspend fun lockPayRun(
        id: String,
        version: Int,
        acknowledgeUnmarked: Boolean,
        pin: String,
    ): PayRunView {
        requirePermission(access.canManagePayroll)
        val actionKey = "lockPayRun:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("lockPayRun", id, pin)
        val result = remote.lockPayRun(key, id, grant, version, acknowledgeUnmarked)
        clearKey(actionKey)
        return result
    }

    suspend fun voidPayRun(
        id: String,
        reason: String,
        version: Int,
        pin: String,
    ): PayRunView {
        requirePermission(access.canManagePayroll)
        val actionKey = "voidPayRun:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("voidPayRun", id, pin)
        val result = remote.voidPayRun(key, id, grant, reason, version)
        clearKey(actionKey)
        return result
    }

    suspend fun payLine(
        id: String,
        paidOn: String,
        reference: String,
        version: Int,
        pin: String,
    ): PayLineView {
        requirePermission(access.canMarkPaid)
        val actionKey = "payLine:$id"
        val deferred: CompletableDeferred<PayLineView>
        val existing: CompletableDeferred<PayLineView>?
        synchronized(lock) {
            existing = payInFlight[actionKey]
            if (existing == null) {
                deferred = CompletableDeferred()
                payInFlight[actionKey] = deferred
            } else {
                deferred = existing
            }
        }
        if (existing != null) return existing.await()
        try {
            val key = keyFor(actionKey)
            val grant = remote.verifyStepUp("payLine", id, pin)
            val result = remote.payLine(key, id, grant, paidOn, reference, version)
            clearKey(actionKey)
            deferred.complete(result)
            return result
        } catch (error: Throwable) {
            deferred.completeExceptionally(error)
            throw error
        } finally {
            synchronized(lock) {
                if (payInFlight[actionKey] === deferred) payInFlight.remove(actionKey)
            }
        }
    }

    suspend fun reversePayLine(
        id: String,
        reason: String,
        version: Int,
        pin: String,
    ): PayLineView {
        requirePermission(access.canManagePayroll)
        val actionKey = "reversePayLine:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("reversePayLine", id, pin)
        val result = remote.reversePayLine(key, id, grant, reason, version)
        clearKey(actionKey)
        return result
    }

    suspend fun listAdjustments(): List<AdjustmentView> = remote.listAdjustments()

    suspend fun createAdjustment(
        employeeId: String,
        amountPaise: Long,
        reason: String,
        pin: String,
    ): AdjustmentView {
        requirePermission(access.canManagePayroll)
        val actionKey = "createAdjustment:$employeeId"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("createAdjustment", employeeId, pin)
        val result = remote.createAdjustment(key, grant, employeeId, amountPaise, reason)
        clearKey(actionKey)
        return result
    }

    suspend fun listMyPayslips(): List<PayLineView> = remote.listMyPayslips()

    suspend fun getMyPayslip(id: String): PayLineView = remote.getMyPayslip(id)

    suspend fun listAdvances(): List<AdvanceView> = remote.listAdvances()

    suspend fun giveAdvance(input: GiveAdvanceInput, pin: String): List<AdvanceView> {
        requirePermission(access.canGiveAdvance)
        val actionKey = "giveAdvance:${input.employeeIds.sorted().joinToString(",")}:${input.givenOn}"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("giveAdvance", input.employeeIds.firstOrNull(), pin)
        val result = remote.giveAdvance(key, grant, input)
        clearKey(actionKey)
        return result
    }

    suspend fun adjustAdvance(
        id: String,
        deltaPaise: Long,
        note: String,
        pin: String,
    ): AdvanceView {
        requirePermission(access.canGiveAdvance)
        val actionKey = "adjustAdvance:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("adjustAdvance", id, pin)
        val result = remote.adjustAdvance(key, id, grant, deltaPaise, note)
        clearKey(actionKey)
        return result
    }

    suspend fun listMyAdvances(): List<AdvanceView> = remote.listMyAdvances()

    suspend fun exitPerson(id: String, input: ExitInput, pin: String): SettlementView {
        requirePermission(access.canManageSettlement)
        val actionKey = "exitPerson:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("exitPerson", id, pin)
        val result = remote.exitPerson(key, grant, id, input)
        clearKey(actionKey)
        return result
    }

    suspend fun getSettlement(id: String): SettlementView = remote.getSettlement(id)

    suspend fun finaliseSettlement(
        id: String,
        reason: String,
        version: Int,
        pin: String,
    ): SettlementView {
        requirePermission(access.canManageSettlement)
        val actionKey = "finaliseSettlement:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("finaliseSettlement", id, pin)
        val result = remote.finaliseSettlement(key, id, grant, reason, version)
        clearKey(actionKey)
        return result
    }

    suspend fun paySettlement(
        id: String,
        paidOn: String,
        reference: String,
        version: Int,
        pin: String,
    ): SettlementView {
        requirePermission(access.canManageSettlement)
        val actionKey = "paySettlement:$id"
        val key = keyFor(actionKey)
        val grant = remote.verifyStepUp("paySettlement", id, pin)
        val result = remote.paySettlement(key, id, grant, paidOn, reference, version)
        clearKey(actionKey)
        return result
    }
}
