package com.payroll.mobile.app

import com.payroll.mobile.feature.billing.BillingAccess
import com.payroll.mobile.feature.billing.NetworkBillingRemote
import com.payroll.mobile.feature.chat.PendingAction
import com.payroll.mobile.feature.chat.PendingActionExecutor
import com.payroll.mobile.feature.chat.PendingExecutionResult
import com.payroll.mobile.feature.payroll.ExitInput
import com.payroll.mobile.feature.payroll.GiveAdvanceInput
import com.payroll.mobile.feature.payroll.NetworkPayrollRemote
import com.payroll.mobile.feature.payroll.PayrollAccess
import com.payroll.mobile.feature.selfservice.DecisionInput
import com.payroll.mobile.feature.selfservice.NetworkSelfServiceRemote
import com.payroll.mobile.feature.selfservice.RequestCreateInput
import com.payroll.mobile.feature.selfservice.SelfServiceAccess
import com.payroll.mobile.feature.setup.ArchivePersonInput
import com.payroll.mobile.feature.setup.ClientInput
import com.payroll.mobile.feature.setup.JobRoleInput
import com.payroll.mobile.feature.setup.NetworkSetupRemote
import com.payroll.mobile.feature.setup.PersonCreateInput
import com.payroll.mobile.feature.setup.PersonUpdateInput
import com.payroll.mobile.feature.setup.PlacementInput
import com.payroll.mobile.feature.setup.ProjectInput
import com.payroll.mobile.feature.setup.SetupAccess
import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.CancellationException

/**
 * Executes a reviewed chat action against the mobile API using the pending
 * action's stable idempotency key and (when required) its step-up grant.
 */
class NetworkPendingActionExecutor(
    apiClient: ApiClient,
    role: String,
    capabilities: Set<String>,
) : PendingActionExecutor {
    private val setupRemote = NetworkSetupRemote(apiClient)
    private val payrollRemote = NetworkPayrollRemote(apiClient)
    private val billingRemote = NetworkBillingRemote(apiClient)
    private val selfServiceRemote = NetworkSelfServiceRemote(apiClient)

    private val setupAccess = SetupAccess.forRole(role, capabilities)
    private val payrollAccess = PayrollAccess.forRole(role, capabilities)
    private val billingAccess = BillingAccess.forRole(role, capabilities)
    private val selfServiceAccess = SelfServiceAccess.forRole(role, capabilities)

    override suspend fun execute(pending: PendingAction): PendingExecutionResult {
        return try {
            when (pending.action) {
                "createPerson" -> createPerson(pending)
                "updatePerson" -> updatePerson(pending)
                "deleteTestPerson" -> deleteTestPerson(pending)
                "archivePerson" -> archivePerson(pending)
                "createClient" -> createClient(pending)
                "createProject" -> createProject(pending)
                "createJobRole" -> createJobRole(pending)
                "createPlacement" -> createPlacement(pending)
                "draftPayRun" -> draftPayRun(pending)
                "lockPayRun" -> lockPayRun(pending)
                "voidPayRun" -> voidPayRun(pending)
                "payLine" -> payLine(pending)
                "reversePayLine" -> reversePayLine(pending)
                "createAdjustment" -> createAdjustment(pending)
                "giveAdvance" -> giveAdvance(pending)
                "adjustAdvance" -> adjustAdvance(pending)
                "exitPerson" -> exitPerson(pending)
                "finaliseSettlement" -> finaliseSettlement(pending)
                "paySettlement" -> paySettlement(pending)
                "createInvoice" -> createInvoice(pending)
                "recordPayment" -> recordPayment(pending)
                "createRequest" -> createRequest(pending)
                "decideRequest" -> decideRequest(pending)
                "addMessage" -> addMessage(pending)
                "cancelRequest" -> cancelRequest(pending)
                else -> PendingExecutionResult.Rejected(
                    message = "Open this task from the Tools tab to finish it.",
                    requestId = pending.requestId,
                    errorCode = "USE_DEDICATED_SCREEN",
                )
            }
        } catch (error: ApiException) {
            when (error.code) {
                "STEP_UP_REQUIRED" -> PendingExecutionResult.StepUpRequired(
                    error.message ?: "Confirm your identity to continue.",
                )
                "FORBIDDEN" -> PendingExecutionResult.Rejected(
                    message = error.message ?: "You do not have permission to perform this action.",
                    requestId = error.requestId,
                    errorCode = error.code,
                )
                "VERSION_CONFLICT" -> PendingExecutionResult.Rejected(
                    message = error.message ?: "This record changed. Reload and try again.",
                    requestId = error.requestId,
                    errorCode = error.code,
                )
                else -> if (error.status in 400..499) {
                    PendingExecutionResult.Rejected(
                        message = error.message,
                        requestId = error.requestId,
                        errorCode = error.code,
                    )
                } else {
                    PendingExecutionResult.Retry(
                        message = "Could not reach the server. Retry uses the same request.",
                        requestId = error.requestId,
                    )
                }
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            PendingExecutionResult.Retry(
                message = "Network lost after send. Result unknown, checking. Retry uses the same request.",
            )
        }
    }

    private fun forbid(): PendingExecutionResult.Rejected = PendingExecutionResult.Rejected(
        message = "You do not have permission to perform this action.",
        errorCode = "FORBIDDEN",
    )

    private fun grantFor(pending: PendingAction): String? =
        pending.grant?.takeIf { it.isNotBlank() }

    private fun stepUpRequired(): PendingExecutionResult.StepUpRequired =
        PendingExecutionResult.StepUpRequired("Confirm your identity to continue.")

    private suspend fun createPerson(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        val person = setupRemote.createPerson(
            idempotencyKey = pending.idempotencyKey,
            input = PersonCreateInput(
                fullName = pending.value("fullName"),
                role = pending.value("role").ifBlank { "EMPLOYEE" },
                joinedOn = pending.value("joinedOn"),
                email = pending.optional("email"),
                mobile = pending.optional("mobile"),
                bankAccountName = pending.optional("bankAccountName"),
                bankAccountNumber = pending.optional("bankAccountNumber"),
                bankIfsc = pending.optional("bankIfsc"),
                idNumber = pending.optional("idNumber"),
                address = pending.optional("address"),
            ),
        )
        return PendingExecutionResult.Saved("Saved ${person.fullName}.")
    }

    private suspend fun updatePerson(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        val person = setupRemote.updatePerson(
            idempotencyKey = pending.idempotencyKey,
            id = id,
            grant = grant,
            input = PersonUpdateInput(
                fullName = pending.optional("fullName"),
                role = pending.optional("role"),
                email = pending.optional("email"),
                mobile = pending.optional("mobile"),
                version = pending.value("version").toIntOrNull() ?: 0,
            ),
        )
        return PendingExecutionResult.Saved("Updated ${person.fullName}.")
    }

    private suspend fun deleteTestPerson(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canArchiveDelete) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        setupRemote.deleteTestPerson(pending.idempotencyKey, id, grant)
        return PendingExecutionResult.Saved("Deleted the test person.")
    }

    private suspend fun archivePerson(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canArchiveDelete) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        val person = setupRemote.archivePerson(
            idempotencyKey = pending.idempotencyKey,
            id = id,
            grant = grant,
            input = ArchivePersonInput(
                reason = pending.value("reason"),
                version = pending.value("version").toIntOrNull() ?: 0,
            ),
        )
        return PendingExecutionResult.Saved("Archived ${person.fullName}.")
    }

    private suspend fun createClient(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        val client = setupRemote.createClient(
            pending.idempotencyKey,
            ClientInput(
                name = pending.value("name"),
                addressLine = pending.value("addressLine"),
                city = pending.value("city"),
                state = pending.value("state"),
                stateCode = pending.value("stateCode"),
                pinCode = pending.value("pinCode"),
                country = pending.value("country").ifBlank { "IN" },
                gstin = pending.optional("gstin"),
                contactName = pending.optional("contactName"),
                contactMobile = pending.optional("contactMobile"),
            ),
        )
        return PendingExecutionResult.Saved("Saved client ${client.name}.")
    }

    private suspend fun createProject(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        val project = setupRemote.createProject(
            pending.idempotencyKey,
            ProjectInput(
                kind = pending.value("kind").ifBlank { "SITE" },
                name = pending.value("name"),
                status = pending.value("status").ifBlank { "ACTIVE" },
                startDate = pending.value("startDate"),
                clientId = pending.optional("clientId"),
                endDate = pending.optional("endDate"),
                siteAddress = pending.optional("siteAddress"),
                siteCity = pending.optional("siteCity"),
                siteState = pending.optional("siteState"),
                siteStateCode = pending.optional("siteStateCode"),
                sitePinCode = pending.optional("sitePinCode"),
            ),
        )
        return PendingExecutionResult.Saved("Saved project ${project.name}.")
    }

    private suspend fun createJobRole(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        val role = setupRemote.createJobRole(
            pending.idempotencyKey,
            JobRoleInput(
                code = pending.value("code"),
                name = pending.value("name"),
                billRatePaise = pending.value("billRatePaise").toLongOrNull() ?: 0L,
                costRatePaise = pending.value("costRatePaise").toLongOrNull() ?: 0L,
                nightAllowancePaise = pending.value("nightAllowancePaise").toLongOrNull() ?: 0L,
                otherAllowancePaise = pending.value("otherAllowancePaise").toLongOrNull() ?: 0L,
                active = pending.value("active").toBoolean(),
            ),
        )
        return PendingExecutionResult.Saved("Saved job role ${role.name}.")
    }

    private suspend fun createPlacement(pending: PendingAction): PendingExecutionResult {
        if (!setupAccess.canWrite || setupAccess.readOnly) return forbid()
        setupRemote.createPlacement(
            pending.idempotencyKey,
            PlacementInput(
                employeeId = pending.value("employeeId"),
                projectId = pending.value("projectId"),
                jobRoleId = pending.value("jobRoleId"),
                startDate = pending.value("startDate"),
                endDate = pending.optional("endDate"),
                supervisorId = pending.optional("supervisorId"),
                billRatePaise = pending.optional("billRatePaise")?.toLongOrNull(),
                costRatePaise = pending.optional("costRatePaise")?.toLongOrNull(),
                nightAllowancePaise = pending.optional("nightAllowancePaise")?.toLongOrNull(),
                otherAllowancePaise = pending.optional("otherAllowancePaise")?.toLongOrNull(),
                defaultNightShift = pending.value("defaultNightShift").toBoolean(),
            ),
        )
        return PendingExecutionResult.Saved("Assigned the person to the project.")
    }

    private suspend fun draftPayRun(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManagePayroll) return forbid()
        val run = payrollRemote.draftPayRun(
            pending.idempotencyKey,
            pending.value("periodStart"),
            pending.value("periodEnd"),
        )
        return PendingExecutionResult.Saved("Drafted pay run for ${run.periodStart} to ${run.periodEnd}.")
    }

    private suspend fun lockPayRun(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManagePayroll) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.lockPayRun(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("version").toIntOrNull() ?: 0,
            pending.value("acknowledgeUnmarked").toBoolean(),
        )
        return PendingExecutionResult.Saved("Locked the pay run.")
    }

    private suspend fun voidPayRun(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManagePayroll) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.voidPayRun(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("reason"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Voided the pay run.")
    }

    private suspend fun payLine(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canMarkPaid) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.payLine(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("paidOn"),
            pending.value("reference"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Marked the salary as paid.")
    }

    private suspend fun reversePayLine(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManagePayroll) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.reversePayLine(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("reason"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Reversed the salary payment.")
    }

    private suspend fun createAdjustment(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManagePayroll) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        payrollRemote.createAdjustment(
            pending.idempotencyKey,
            grant,
            pending.value("employeeId"),
            pending.value("amountPaise").toLongOrNull() ?: 0L,
            pending.value("reason"),
        )
        return PendingExecutionResult.Saved("Saved the adjustment.")
    }

    private suspend fun giveAdvance(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canGiveAdvance) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val employees = pending.value("employeeIds")
            .split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .ifEmpty { listOfNotNull(pending.resourceId) }
        payrollRemote.giveAdvance(
            pending.idempotencyKey,
            grant,
            GiveAdvanceInput(
                employeeIds = employees,
                amountPaise = pending.value("amountPaise").toLongOrNull() ?: 0L,
                givenOn = pending.value("givenOn"),
                clientId = pending.optional("clientId"),
                projectId = pending.optional("projectId"),
                note = pending.optional("note"),
            ),
        )
        return PendingExecutionResult.Saved("Saved the advance.")
    }

    private suspend fun adjustAdvance(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canGiveAdvance) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.adjustAdvance(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("deltaPaise").toLongOrNull() ?: 0L,
            pending.value("note"),
        )
        return PendingExecutionResult.Saved("Updated the advance.")
    }

    private suspend fun exitPerson(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManageSettlement) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.exitPerson(
            pending.idempotencyKey,
            grant,
            id,
            ExitInput(
                lastWorkingDate = pending.value("lastWorkingDate"),
                reason = pending.value("reason").ifBlank { "RESIGNATION" },
                note = pending.optional("note"),
            ),
        )
        return PendingExecutionResult.Saved("Started the exit settlement.")
    }

    private suspend fun finaliseSettlement(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManageSettlement) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.finaliseSettlement(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("reason"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Finalised the settlement.")
    }

    private suspend fun paySettlement(pending: PendingAction): PendingExecutionResult {
        if (!payrollAccess.canManageSettlement) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val id = pending.resourceId ?: pending.value("id")
        payrollRemote.paySettlement(
            pending.idempotencyKey,
            id,
            grant,
            pending.value("paidOn"),
            pending.value("reference"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Marked the settlement as paid.")
    }

    private suspend fun createInvoice(pending: PendingAction): PendingExecutionResult {
        if (!billingAccess.canCreateInvoice) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val invoice = billingRemote.createInvoice(
            pending.idempotencyKey,
            grant,
            pending.value("projectId").ifBlank { pending.resourceId.orEmpty() },
            pending.value("month"),
            pending.value("kind").ifBlank { "REGULAR" },
        )
        return PendingExecutionResult.Saved(
            "Created invoice ${invoice.invoiceNumber ?: "draft"}.",
        )
    }

    private suspend fun recordPayment(pending: PendingAction): PendingExecutionResult {
        if (!billingAccess.canRecordPayment) return forbid()
        val grant = grantFor(pending) ?: return stepUpRequired()
        val invoiceId = pending.resourceId ?: pending.value("invoiceId")
        billingRemote.recordPayment(
            pending.idempotencyKey,
            invoiceId,
            grant,
            pending.value("amountPaise").toLongOrNull() ?: 0L,
            pending.value("receivedOn"),
            pending.value("method").ifBlank { "BANK_TRANSFER" },
            pending.optional("reference"),
        )
        return PendingExecutionResult.Saved("Recorded the client payment.")
    }

    private suspend fun createRequest(pending: PendingAction): PendingExecutionResult {
        if (!selfServiceAccess.canSelfService) return forbid()
        val type = pending.value("type").ifBlank { pending.value("requestType") }
        val grant = grantFor(pending)
        val input = when (type) {
            "LEAVE" -> RequestCreateInput(
                type = "LEAVE",
                leaveTypeId = pending.optional("leaveTypeId"),
                fromDate = pending.optional("fromDate"),
                toDate = pending.optional("toDate"),
                message = pending.optional("message") ?: pending.optional("reason"),
            )
            "EXPENSE" -> RequestCreateInput(
                type = "EXPENSE",
                amountPaise = pending.optional("amountPaise")?.toLongOrNull(),
                expenseDate = pending.optional("expenseDate"),
                category = pending.optional("category"),
                receiptFileId = pending.optional("receiptFileId"),
                message = pending.optional("message") ?: pending.optional("description"),
            )
            "PAY_QUERY" -> RequestCreateInput(
                type = "PAY_QUERY",
                category = pending.optional("category"),
                workDate = pending.optional("workDate"),
                message = pending.optional("message"),
            )
            "ASK_PAYROLL_ADMIN" -> RequestCreateInput(
                type = "ASK_PAYROLL_ADMIN",
                category = pending.optional("category"),
                message = pending.optional("message"),
            )
            "PROFILE_CHANGE" -> RequestCreateInput(
                type = "PROFILE_CHANGE",
                changes = pending.formValues
                    .filterKeys { it.startsWith("changes.") }
                    .mapKeys { (key, _) -> key.removePrefix("changes.") },
                grant = grant,
            )
            else -> return PendingExecutionResult.Rejected(
                message = "Choose a valid request type.",
                errorCode = "VALIDATION_FAILED",
            )
        }
        val request = selfServiceRemote.createRequest(
            idempotencyKey = pending.idempotencyKey,
            grant = grant,
            input = input,
        )
        return PendingExecutionResult.Saved("Submitted ${request.summary}.")
    }

    private suspend fun decideRequest(pending: PendingAction): PendingExecutionResult {
        if (!selfServiceAccess.canApprove) return forbid()
        val id = pending.resourceId ?: pending.value("id")
        val request = selfServiceRemote.decideRequest(
            pending.idempotencyKey,
            id,
            DecisionInput(
                decision = pending.value("decision").ifBlank { "APPROVE" },
                comment = pending.optional("comment"),
                approvedAmountPaise = pending.optional("approvedAmountPaise")?.toLongOrNull(),
                version = pending.value("version").toIntOrNull() ?: 0,
            ),
        )
        return PendingExecutionResult.Saved("Request ${request.status.lowercase()}.")
    }

    private suspend fun addMessage(pending: PendingAction): PendingExecutionResult {
        if (!selfServiceAccess.canViewRequests) return forbid()
        val id = pending.resourceId ?: pending.value("id")
        selfServiceRemote.addMessage(
            pending.idempotencyKey,
            id,
            pending.value("message"),
        )
        return PendingExecutionResult.Saved("Message sent.")
    }

    private suspend fun cancelRequest(pending: PendingAction): PendingExecutionResult {
        if (!selfServiceAccess.canViewRequests) return forbid()
        val id = pending.resourceId ?: pending.value("id")
        selfServiceRemote.cancelRequest(
            pending.idempotencyKey,
            id,
            pending.value("reason"),
            pending.value("version").toIntOrNull() ?: 0,
        )
        return PendingExecutionResult.Saved("Request cancelled.")
    }

    private fun PendingAction.value(key: String): String = formValues[key].orEmpty().trim()

    private fun PendingAction.optional(key: String): String? =
        formValues[key]?.trim()?.takeIf { it.isNotEmpty() }
}
