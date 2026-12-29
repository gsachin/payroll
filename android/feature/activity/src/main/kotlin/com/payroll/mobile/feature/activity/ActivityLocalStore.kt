package com.payroll.mobile.feature.activity

import com.payroll.mobile.security.KeyValueStore
import java.util.Base64

class ActivityLocalStore(
    private val store: KeyValueStore,
) {
    fun pushToken(): String? = store.getString(KEY_PUSH_TOKEN)

    fun savePushToken(token: String) {
        store.putString(KEY_PUSH_TOKEN, token)
    }

    fun clearPushToken() {
        store.remove(KEY_PUSH_TOKEN)
    }

    fun pendingPushToken(): String? = store.getString(KEY_PENDING_PUSH_TOKEN)

    fun savePendingPushToken(token: String) {
        store.putString(KEY_PENDING_PUSH_TOKEN, token)
    }

    fun clearPendingPushToken() {
        store.remove(KEY_PENDING_PUSH_TOKEN)
    }

    fun saveNotifications(notifications: List<AppNotification>) {
        if (notifications.isEmpty()) {
            store.remove(KEY_NOTIFICATIONS)
            return
        }
        val encoded = notifications.joinToString("\n") { notification ->
            listOf(
                notification.id,
                notification.type,
                notification.deepLink,
                notification.readAt.orEmpty(),
            ).joinToString("|") { encode(it) }
        }
        store.putString(KEY_NOTIFICATIONS, encoded)
    }

    fun cachedNotifications(): List<AppNotification> {
        val raw = store.getString(KEY_NOTIFICATIONS) ?: return emptyList()
        if (raw.isBlank()) return emptyList()
        return raw.lines().mapNotNull { line ->
            val parts = line.split('|')
            if (parts.size != 4) return@mapNotNull null
            val decoded = parts.map { decode(it) ?: return@mapNotNull null }
            AppNotification(
                id = decoded[0],
                type = decoded[1],
                deepLink = decoded[2],
                readAt = decoded[3].takeIf { it.isNotBlank() },
            )
        }
    }

    fun clearNotifications() {
        store.remove(KEY_NOTIFICATIONS)
    }

    fun clear() {
        clearPushToken()
        clearPendingPushToken()
        clearNotifications()
    }

    private fun encode(value: String): String =
        Base64.getUrlEncoder().withoutPadding()
            .encodeToString(value.toByteArray(Charsets.UTF_8))

    private fun decode(value: String): String? = runCatching {
        String(Base64.getUrlDecoder().decode(value), Charsets.UTF_8)
    }.getOrNull()

    private companion object {
        const val KEY_PUSH_TOKEN = "push_token"
        const val KEY_PENDING_PUSH_TOKEN = "pending_push_token"
        const val KEY_NOTIFICATIONS = "notifications_cache"
    }
}
