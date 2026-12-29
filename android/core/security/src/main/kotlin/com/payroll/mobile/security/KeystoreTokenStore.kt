package com.payroll.mobile.security

import com.payroll.mobile.network.AuthTokens
import com.payroll.mobile.network.TokenStorage
import kotlinx.serialization.json.Json
import java.util.UUID

class KeystoreTokenStore(
    private val keyValueStore: KeyValueStore,
    private val cipher: TokenCipher,
) : TokenStorage {
    private val json = Json { ignoreUnknownKeys = true }

    override fun loadTokens(): AuthTokens? {
        val encrypted = keyValueStore.getString(KEY_TOKENS) ?: return null
        val plaintext = cipher.decrypt(encrypted)
        if (plaintext == null) {
            keyValueStore.remove(KEY_TOKENS)
            return null
        }
        return runCatching {
            json.decodeFromString(AuthTokens.serializer(), plaintext)
        }.getOrElse {
            keyValueStore.remove(KEY_TOKENS)
            null
        }
    }

    override fun saveTokens(tokens: AuthTokens) {
        val plaintext = json.encodeToString(AuthTokens.serializer(), tokens)
        keyValueStore.putString(KEY_TOKENS, cipher.encrypt(plaintext))
    }

    override fun clearTokens() {
        keyValueStore.remove(KEY_TOKENS)
    }

    override fun deviceId(): String {
        return synchronized(lock) {
            val existing = keyValueStore.getString(KEY_DEVICE_ID)
            if (!existing.isNullOrBlank()) {
                return@synchronized existing
            }
            val created = UUID.randomUUID().toString()
            keyValueStore.putString(KEY_DEVICE_ID, created)
            created
        }
    }

    private companion object {
        const val KEY_TOKENS = "tokens"
        const val KEY_DEVICE_ID = "device_id"
        val lock = Any()
    }
}
