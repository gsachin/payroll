package com.payroll.mobile.feature.selfservice

import com.payroll.mobile.network.ApiException
import java.security.MessageDigest
import java.util.UUID

class SelfServiceRepository(
    private val remote: SelfServiceRemote,
    val access: SelfServiceAccess,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private val lock = Any()
    private val retryKeys = mutableMapOf<String, String>()
    private val finalizedUploads = mutableMapOf<String, String>()

    private fun requireSelfService() {
        if (!access.canSelfService) forbidden()
    }

    private fun requireApprove() {
        if (!access.canApprove) forbidden()
    }

    private fun requireViewRequests() {
        if (!access.canViewRequests) forbidden()
    }

    private fun forbidden(): Nothing = throw ApiException(
        code = "FORBIDDEN",
        message = "You do not have permission to perform this action.",
        requestId = null,
        status = 403,
    )

    private fun validation(message: String): Nothing = throw ApiException(
        code = "VALIDATION_FAILED",
        message = message,
        requestId = null,
        status = 400,
    )

    private fun keyFor(actionKey: String): String = synchronized(lock) {
        retryKeys.getOrPut(actionKey) { idGenerator() }
    }

    private fun clearKey(actionKey: String) {
        synchronized(lock) { retryKeys.remove(actionKey) }
    }

    suspend fun loadMyAttendance(month: String): List<AttendanceDayView> {
        requireSelfService()
        return remote.listMyAttendance(month = month, cursor = null, limit = 200)
    }

    suspend fun loadLeaveTypes(): List<LeaveTypeView> {
        requireSelfService()
        return remote.listLeaveTypes(cursor = null, limit = 200)
    }

    suspend fun loadLeaveBalances(): List<LeaveBalanceView> {
        requireSelfService()
        return remote.getLeaveBalances(cursor = null, limit = 200)
    }

    suspend fun createLeaveRequest(input: LeaveRequestInput): RequestView {
        requireSelfService()
        if (input.leaveTypeId.isBlank()) validation("Select a leave type.")
        if (input.fromDate.isBlank() || input.toDate.isBlank()) {
            validation("Select the leave dates.")
        }
        val reason = input.reason?.trim()?.takeIf { it.isNotEmpty() }
        val actionKey = "createRequest:LEAVE:${input.leaveTypeId}:${input.fromDate}:${input.toDate}:${reason.orEmpty()}"
        val request = RequestCreateInput(
            type = "LEAVE",
            leaveTypeId = input.leaveTypeId,
            fromDate = input.fromDate,
            toDate = input.toDate,
            message = reason,
        )
        return submitRequest(actionKey, request, grant = null)
    }

    suspend fun createExpenseRequest(
        input: ExpenseRequestInput,
        selectedFile: ReceiptFile?,
    ): RequestView {
        requireSelfService()
        if (input.amountPaise <= 0L) validation("Enter an amount greater than zero.")
        if (input.expenseDate.isBlank()) validation("Select the expense date.")
        if (input.category.isBlank()) validation("Select a category.")
        if (selectedFile == null) validation("Attach a receipt to claim an expense.")
        if (selectedFile.fileName.isBlank() || selectedFile.contentType.isBlank()) {
            validation("The receipt file is not valid.")
        }
        if (selectedFile.bytes.isEmpty()) validation("The receipt file is empty.")

        val digest = MessageDigest.getInstance("SHA-256")
            .digest(selectedFile.bytes)
            .joinToString("") { "%02x".format(it) }
        val fileId = finalizedFileFor(digest, selectedFile)
        val description = input.description?.trim()?.takeIf { it.isNotEmpty() }
        val actionKey = buildString {
            append("createRequest:EXPENSE:$digest:")
            append("${input.amountPaise}:${input.expenseDate}:${input.category}:")
            append(description.orEmpty())
        }
        val created = submitRequest(
            actionKey = actionKey,
            request = RequestCreateInput(
                type = "EXPENSE",
                amountPaise = input.amountPaise,
                expenseDate = input.expenseDate,
                category = input.category,
                receiptFileId = fileId,
                message = description,
            ),
            grant = null,
        )
        synchronized(lock) { finalizedUploads.remove(digest) }
        return created
    }

    private suspend fun finalizedFileFor(
        digest: String,
        selectedFile: ReceiptFile,
    ): String {
        synchronized(lock) { finalizedUploads[digest] }?.let { return it }
        val uploadKey = "createUpload:$digest:${selectedFile.fileName}"
        val uploadTicket = remote.createUpload(
            idempotencyKey = keyFor(uploadKey),
            kind = "RECEIPT",
            fileName = selectedFile.fileName,
            contentType = selectedFile.contentType,
            sizeBytes = selectedFile.bytes.size.toLong(),
        )
        try {
            remote.uploadSignedUrl(
                url = uploadTicket.uploadUrl,
                contentType = selectedFile.contentType,
                bytes = selectedFile.bytes,
            )
        } catch (error: ApiException) {
            clearKey(uploadKey)
            throw error
        }
        val finalizeKey = "finalizeUpload:${uploadTicket.fileId}"
        val fileId = remote.finalizeUpload(
            idempotencyKey = keyFor(finalizeKey),
            fileId = uploadTicket.fileId,
            sha256 = digest,
        )
        clearKey(uploadKey)
        clearKey(finalizeKey)
        synchronized(lock) { finalizedUploads[digest] = fileId }
        return fileId
    }

    suspend fun createPayQuery(input: PayQueryRequestInput): RequestView {
        requireSelfService()
        if (input.category.isBlank()) validation("Select a category.")
        if (input.message.isBlank()) validation("Enter a message.")
        val message = input.message.trim()
        val workDate = input.workDate?.trim()?.takeIf { it.isNotBlank() }
        val actionKey = "createRequest:PAY_QUERY:${input.category}:${workDate.orEmpty()}:$message"
        return submitRequest(
            actionKey = actionKey,
            request = RequestCreateInput(
                type = "PAY_QUERY",
                category = input.category,
                workDate = workDate,
                message = message,
            ),
            grant = null,
        )
    }

    suspend fun createAskAdmin(input: AskAdminRequestInput): RequestView {
        requireSelfService()
        if (input.category.isBlank()) validation("Select a category.")
        if (input.message.isBlank()) validation("Enter a message.")
        val message = input.message.trim()
        val actionKey = "createRequest:ASK_PAYROLL_ADMIN:${input.category}:$message"
        return submitRequest(
            actionKey = actionKey,
            request = RequestCreateInput(
                type = "ASK_PAYROLL_ADMIN",
                category = input.category,
                message = message,
            ),
            grant = null,
        )
    }

    suspend fun createProfileChange(
        input: ProfileChangeInput,
        pin: String?,
        actorId: String,
    ): RequestView {
        requireSelfService()
        if (input.changes.isEmpty()) validation("Select at least one profile field to change.")
        if (input.changes.values.any { it.trim().isEmpty() }) {
            validation("Profile values must not be empty.")
        }
        val sensitive = input.changes.keys.any { it in SENSITIVE_PROFILE_FIELDS }
        val grant = if (sensitive) {
            if (pin.isNullOrBlank()) {
                throw ApiException(
                    code = "STEP_UP_REQUIRED",
                    message = "A step-up PIN is required for sensitive profile changes.",
                    requestId = null,
                    status = 403,
                )
            }
            remote.verifyStepUp("createRequest", actorId, pin)
        } else {
            null
        }
        val actionKey = "createRequest:PROFILE_CHANGE:" + input.changes.toSortedMap()
            .entries
            .joinToString("&") { (field, value) -> "$field=$value" }
        return submitRequest(
            actionKey = actionKey,
            request = RequestCreateInput(
                type = "PROFILE_CHANGE",
                changes = input.changes,
                grant = grant,
            ),
            grant = grant,
        )
    }

    private suspend fun submitRequest(
        actionKey: String,
        request: RequestCreateInput,
        grant: String?,
    ): RequestView {
        val key = keyFor(actionKey)
        val result = remote.createRequest(
            idempotencyKey = key,
            grant = grant,
            input = request,
        )
        clearKey(actionKey)
        return result
    }

    suspend fun saveTimesheet(input: TimesheetInput): TimesheetView {
        requireSelfService()
        if (input.weekStart.isBlank()) validation("Select the week.")
        if (input.days.isEmpty()) validation("Add at least one day.")
        if (input.days.size > 7) validation("A timesheet has at most seven days.")
        val actionKey = "saveTimesheet:${input.weekStart}:${input.submit}:${input.days.joinToString(",") { "${it.workDate}:${it.status}:${it.note}" }}"
        val result = remote.saveTimesheet(
            idempotencyKey = keyFor(actionKey),
            input = input,
        )
        clearKey(actionKey)
        return result
    }

    suspend fun getTimesheet(id: String): TimesheetView {
        requireViewRequests()
        return remote.getTimesheet(id)
    }

    suspend fun listRequests(
        status: String? = null,
        type: String? = null,
    ): List<RequestView> {
        requireViewRequests()
        return remote.listRequests(status = status, type = type, cursor = null, limit = 200)
    }

    suspend fun getRequest(id: String): RequestView {
        requireViewRequests()
        return remote.getRequest(id)
    }

    suspend fun addMessage(id: String, body: String): RequestView {
        requireViewRequests()
        if (body.isBlank()) validation("Enter a message.")
        val message = body.trim()
        val actionKey = "addMessage:$id:$message"
        val result = remote.addMessage(
            idempotencyKey = keyFor(actionKey),
            id = id,
            body = message,
        )
        clearKey(actionKey)
        return result
    }

    suspend fun decideRequest(
        id: String,
        input: DecisionInput,
    ): RequestView {
        requireApprove()
        if (input.decision !in setOf("APPROVE", "RETURN", "REJECT")) {
            validation("Select a valid decision.")
        }
        if (
            input.decision in setOf("RETURN", "REJECT") &&
            input.comment.isNullOrBlank()
        ) {
            validation("A comment is required when returning or rejecting.")
        }
        val actionKey = buildString {
            append("decideRequest:$id:${input.decision}:${input.version}:")
            append("${input.comment.orEmpty()}:${input.approvedAmountPaise ?: ""}")
        }
        val result = remote.decideRequest(
            idempotencyKey = keyFor(actionKey),
            id = id,
            input = input,
        )
        clearKey(actionKey)
        return result
    }

    suspend fun cancelRequest(
        id: String,
        reason: String,
        version: Int,
    ): RequestView {
        requireViewRequests()
        if (reason.isBlank()) validation("Enter a reason.")
        val actionKey = "cancelRequest:$id:$version:${reason.trim()}"
        val result = remote.cancelRequest(
            idempotencyKey = keyFor(actionKey),
            id = id,
            reason = reason.trim(),
            version = version,
        )
        clearKey(actionKey)
        return result
    }

    suspend fun createDownload(fileId: String): DownloadTicket {
        if (!access.canViewFiles) forbidden()
        return remote.createDownload(fileId)
    }
}
