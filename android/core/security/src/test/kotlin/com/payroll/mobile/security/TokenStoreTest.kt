package com.payroll.mobile.security

import com.payroll.mobile.network.AuthTokens
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.crypto.spec.SecretKeySpec

class TokenStoreTest {
    private class InMemoryKeyValueStore : KeyValueStore {
        val values = linkedMapOf<String, String>()

        override fun getString(key: String): String? = values[key]

        override fun putString(key: String, value: String) {
            values[key] = value
        }

        override fun remove(key: String) {
            values.remove(key)
        }
    }

    private val key = SecretKeySpec(ByteArray(32) { 7 }, "AES")

    @Test
    fun `tokens round trip encrypted and clear`() {
        val preferences = InMemoryKeyValueStore()
        val store = KeystoreTokenStore(
            keyValueStore = preferences,
            cipher = AesGcmTokenCipher { key },
        )
        val tokens = AuthTokens("access-secret", "refresh-secret", 900)

        store.saveTokens(tokens)

        assertEquals(tokens, store.loadTokens())
        assertFalse(preferences.values.values.any { it.contains("access-secret") })
        assertFalse(preferences.values.values.any { it.contains("refresh-secret") })
        assertTrue(preferences.values.values.any { it.contains(":") })

        store.clearTokens()
        assertNull(store.loadTokens())
    }

    @Test
    fun `device id is stable and only tokens are cleared`() {
        val preferences = InMemoryKeyValueStore()
        val store = KeystoreTokenStore(
            keyValueStore = preferences,
            cipher = AesGcmTokenCipher { key },
        )
        val firstId = store.deviceId()
        assertEquals(firstId, store.deviceId())
        store.saveTokens(AuthTokens("access", "refresh", 900))
        store.clearTokens()
        assertEquals(firstId, store.deviceId())
        assertNull(store.loadTokens())
    }

    @Test
    fun `tampered token payload is discarded`() {
        val preferences = InMemoryKeyValueStore()
        val store = KeystoreTokenStore(
            keyValueStore = preferences,
            cipher = AesGcmTokenCipher { key },
        )
        store.saveTokens(AuthTokens("access", "refresh", 900))
        val encrypted = preferences.values.getValue("tokens")
        preferences.putString("tokens", encrypted + "tampered")

        assertNull(store.loadTokens())
        assertFalse(preferences.values.containsKey("tokens"))
    }
}
