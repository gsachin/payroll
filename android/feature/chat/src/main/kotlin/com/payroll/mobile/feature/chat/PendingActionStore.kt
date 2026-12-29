package com.payroll.mobile.feature.chat

import com.payroll.mobile.security.KeyValueStore
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.util.UUID

enum class PendingStatus {
    DRAFT,
    SENDING,
    AWAITING_STEP_UP,
    SAVED,
    PARTIAL,
    REJECTED,
    RETRY,
}

@Serializable
data class ReviewRow(
    val key: String,
    val value: String,
    val masked: Boolean = false,
)

@Serializable
data class PendingAction(
    val threadId: String,
    val action: String,
    val resourceId: String? = null,
    val flowId: String,
    val step: Int = 0,
    val formValues: Map<String, String> = emptyMap(),
    val reviewTitle: String = "",
    val reviewRows: List<ReviewRow> = emptyList(),
    val reviewWarning: String? = null,
    val idempotencyKey: String,
    val status: PendingStatus = PendingStatus.DRAFT,
    val grant: String? = null,
    val errorCode: String? = null,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val resultMessage: String? = null,
)

class PendingActionStore(
    private val store: KeyValueStore,
    private val keyGenerator: () -> String = { UUID.randomUUID().toString() },
    private val json: Json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    },
) {
    fun load(threadId: String = DEFAULT_THREAD): PendingAction? {
        val raw = store.getString(storageKey(threadId)) ?: return null
        return runCatching { json.decodeFromString<PendingAction>(raw) }.getOrNull()
    }

    fun save(action: PendingAction) {
        store.putString(storageKey(action.threadId), json.encodeToString(PendingAction.serializer(), action))
    }

    fun clear(threadId: String = DEFAULT_THREAD) {
        store.remove(storageKey(threadId))
    }

    fun recoverInFlight(threadId: String = DEFAULT_THREAD): PendingAction? {
        val existing = load(threadId) ?: return null
        if (existing.status != PendingStatus.SENDING) return existing
        val recovered = existing.copy(
            status = PendingStatus.RETRY,
            errorCode = "RESULT_UNKNOWN",
            errorMessage = "Result unknown, checking. Retry uses the same request.",
        )
        save(recovered)
        return recovered
    }

    fun beginReview(
        threadId: String = DEFAULT_THREAD,
        action: String,
        resourceId: String?,
        flowId: String,
        step: Int,
        formValues: Map<String, String>,
        reviewTitle: String,
        reviewRows: List<ReviewRow>,
        reviewWarning: String?,
    ): PendingAction {
        val pending = PendingAction(
            threadId = threadId,
            action = action,
            resourceId = resourceId,
            flowId = flowId,
            step = step,
            formValues = formValues,
            reviewTitle = reviewTitle,
            reviewRows = reviewRows,
            reviewWarning = reviewWarning,
            idempotencyKey = keyGenerator(),
            status = PendingStatus.DRAFT,
        )
        save(pending)
        return pending
    }

    fun edit(
        threadId: String = DEFAULT_THREAD,
        formValues: Map<String, String>,
        reviewTitle: String,
        reviewRows: List<ReviewRow>,
        reviewWarning: String?,
    ): PendingAction {
        val existing = load(threadId)
            ?: throw IllegalStateException("No pending action to edit for thread $threadId.")
        val edited = existing.copy(
            formValues = formValues,
            reviewTitle = reviewTitle,
            reviewRows = reviewRows,
            reviewWarning = reviewWarning,
            idempotencyKey = keyGenerator(),
            status = PendingStatus.DRAFT,
            grant = null,
            errorCode = null,
            errorMessage = null,
            requestId = null,
            resultMessage = null,
        )
        save(edited)
        return edited
    }

    fun beginSend(threadId: String = DEFAULT_THREAD): PendingAction {
        val existing = requirePending(threadId)
        val sending = existing.copy(
            status = PendingStatus.SENDING,
            errorCode = null,
            errorMessage = null,
            requestId = null,
            resultMessage = null,
        )
        save(sending)
        return sending
    }

    fun retry(threadId: String = DEFAULT_THREAD): PendingAction = beginSend(threadId)

    fun requireStepUp(
        threadId: String = DEFAULT_THREAD,
        message: String = "Confirm your identity to continue.",
    ): PendingAction {
        val existing = requirePending(threadId)
        val waiting = existing.copy(
            status = PendingStatus.AWAITING_STEP_UP,
            errorCode = "STEP_UP_REQUIRED",
            errorMessage = message,
            grant = null,
        )
        save(waiting)
        return waiting
    }

    fun attachGrant(
        threadId: String = DEFAULT_THREAD,
        grant: String,
    ): PendingAction {
        val existing = requirePending(threadId)
        val withGrant = existing.copy(
            grant = grant,
            status = PendingStatus.DRAFT,
            errorMessage = null,
            errorCode = null,
        )
        save(withGrant)
        return withGrant
    }

    fun complete(
        threadId: String = DEFAULT_THREAD,
        status: PendingStatus,
        message: String,
        requestId: String? = null,
        errorCode: String? = null,
    ): PendingAction {
        val existing = requirePending(threadId)
        val completed = existing.copy(
            status = status,
            resultMessage = message,
            requestId = requestId,
            errorCode = errorCode,
            errorMessage = if (status == PendingStatus.PARTIAL || status == PendingStatus.REJECTED) {
                message
            } else {
                null
            },
            grant = if (status == PendingStatus.SAVED) null else existing.grant,
        )
        if (status == PendingStatus.SAVED) {
            clear(threadId)
        } else {
            save(completed)
        }
        return completed
    }

    private fun requirePending(threadId: String): PendingAction =
        load(threadId)
            ?: throw IllegalStateException("No pending action for thread $threadId.")

    private fun storageKey(threadId: String): String = "$KEY_PREFIX$threadId"

    companion object {
        const val DEFAULT_THREAD = "default"
        private const val KEY_PREFIX = "chat.pending."
    }
}
