package com.payroll.mobile.feature.activity

interface PushTokenProvider {
    suspend fun currentToken(): String?
    suspend fun deleteToken()
}

class PushTokenManager(
    private val remote: ActivityRemote,
    private val localStore: ActivityLocalStore,
    private val provider: PushTokenProvider,
) {
    suspend fun register(): String? {
        val token = provider.currentToken()
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: localStore.pendingPushToken()
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: return null
        remote.putPushToken(token)
        localStore.savePushToken(token)
        localStore.clearPendingPushToken()
        return token
    }

    suspend fun unregister() {
        try {
            remote.deletePushToken()
        } finally {
            runCatching { provider.deleteToken() }
            localStore.clear()
        }
    }

    fun clearLocal() {
        localStore.clear()
    }
}
