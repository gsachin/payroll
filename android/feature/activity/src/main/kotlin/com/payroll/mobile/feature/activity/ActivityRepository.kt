package com.payroll.mobile.feature.activity

import com.payroll.mobile.network.ApiException
import java.util.UUID

class ActivityRepository(
    private val remote: ActivityRemote,
    private val capabilities: Set<String>,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
    private val localStore: ActivityLocalStore? = null,
) {
    private val lock = Any()
    private val commentKeys = mutableMapOf<String, String>()

    val canWriteActivity: Boolean
        get() = "requests.self_service" in capabilities ||
            "requests.approve" in capabilities ||
            "admin.org" in capabilities

    suspend fun loadActivity(
        cursor: String? = null,
        limit: Int? = null,
    ): List<ActivityItem> {
        requireAuth()
        return remote.listActivity(cursor = cursor, limit = limit)
    }

    suspend fun comment(activityId: String, body: String) {
        requireAuth()
        if (!canWriteActivity) forbidden()
        if (activityId.isBlank()) validation("Select an activity item.")
        val trimmed = body.trim()
        if (trimmed.isEmpty()) validation("Enter a comment.")
        val actionKey = "$activityId:$trimmed"
        val key = synchronized(lock) {
            commentKeys.getOrPut(actionKey) { idGenerator() }
        }
        remote.commentActivity(idempotencyKey = key, id = activityId, body = trimmed)
        synchronized(lock) { commentKeys.remove(actionKey) }
    }

    suspend fun loadNotifications(
        cursor: String? = null,
        limit: Int? = null,
    ): List<AppNotification> {
        requireAuth()
        val items = remote.listNotifications(cursor = cursor, limit = limit)
        localStore?.saveNotifications(items)
        return items
    }

    suspend fun markRead(id: String) {
        requireAuth()
        if (id.isBlank()) validation("Select a notification.")
        remote.readNotification(id)
        localStore?.saveNotifications(
            localStore.cachedNotifications().map { item ->
                if (item.id == id) item.copy(readAt = "read") else item
            },
        )
    }

    suspend fun markAllRead() {
        requireAuth()
        remote.readAllNotifications()
        localStore?.saveNotifications(
            localStore.cachedNotifications().map { item ->
                if (item.isRead) item else item.copy(readAt = "read")
            },
        )
    }

    private fun requireAuth() {
        if ("auth.self" !in capabilities) forbidden()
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
}
