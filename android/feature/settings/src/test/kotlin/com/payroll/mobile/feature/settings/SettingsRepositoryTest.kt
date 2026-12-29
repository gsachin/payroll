package com.payroll.mobile.feature.settings

import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.Org
import com.payroll.mobile.network.generated.Prefs
import com.payroll.mobile.security.KeyValueStore
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class MemorySettingsKeyValueStore : KeyValueStore {
    val values = mutableMapOf<String, String>()
    override fun getString(key: String): String? = values[key]
    override fun putString(key: String, value: String) {
        values[key] = value
    }

    override fun remove(key: String) {
        values.remove(key)
    }
}

private class FakeSettingsRemote : SettingsRemote {
    var updateCalls = 0
    var updateKeys = mutableListOf<String>()
    var lastLocale: String? = null
    var lastPrefs: JsonObject? = null
    var passwordCalls = 0
    var pinCalls = 0
    var orgCalls = 0
    var failNext = false

    private fun maybeFail() {
        if (failNext) {
            failNext = false
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
    }

    override suspend fun updatePreferences(
        idempotencyKey: String,
        locale: String,
        notificationPrefs: JsonObject,
    ): Prefs {
        updateCalls += 1
        updateKeys += idempotencyKey
        lastLocale = locale
        lastPrefs = notificationPrefs
        maybeFail()
        return Prefs(locale = locale, notificationPrefs = notificationPrefs)
    }

    override suspend fun changePassword(currentPassword: String, newPassword: String) {
        passwordCalls += 1
        maybeFail()
    }

    override suspend fun setPin(password: String, pin: String) {
        pinCalls += 1
        maybeFail()
    }

    override suspend fun getOrganization(): Org {
        orgCalls += 1
        maybeFail()
        return Org(
            name = "Demo Org",
            legalName = "Demo Org Private Limited",
            address = "1 Main Road",
            city = "Pune",
            state = "Maharashtra",
            stateCode = "27",
            pinCode = "411001",
            gstin = "27AAAAA0000A1Z5",
            version = 3,
        )
    }
}

class SettingsRepositoryTest {
    @Test
    fun `A08-02 settings defaults persist preferences and wipe on sign out`() = runBlocking {
        val remote = FakeSettingsRemote()
        val store = MemorySettingsKeyValueStore()
        var generated = 0
        val repository = SettingsRepository(
            remote = remote,
            store = store,
            idGenerator = { "prefs-key-${++generated}" },
        )

        val defaults = repository.loadSettings()
        assertEquals(AppLanguage.EN, defaults.language)
        assertTrue(defaults.notificationPrefs.push)
        assertTrue(defaults.notificationPrefs.inApp)
        assertFalse(defaults.notificationPrefs.email)
        val defaultsJson = defaults.notificationPrefs.toJson()
        assertEquals(true, defaultsJson["security"]?.let { (it as JsonPrimitive).booleanOrNull })
        assertEquals(true, defaultsJson["moneyMovement"]?.let { (it as JsonPrimitive).booleanOrNull })

        val selected = defaults.notificationPrefs.copy(
            push = false,
            email = true,
            invoices = false,
        )
        val saved = repository.savePreferences(AppLanguage.HI, selected)
        assertEquals(AppLanguage.HI, saved.language)
        assertFalse(saved.notificationPrefs.push)
        assertTrue(saved.notificationPrefs.email)
        assertFalse(saved.notificationPrefs.invoices)
        assertEquals(1, remote.updateCalls)
        assertEquals(listOf("prefs-key-1"), remote.updateKeys)
        assertEquals("hi", remote.lastLocale)
        val sent = remote.lastPrefs
        assertNotNull(sent)
        assertEquals(false, sent!!["push"]?.let { (it as JsonPrimitive).booleanOrNull })
        assertEquals(true, sent["email"]?.let { (it as JsonPrimitive).booleanOrNull })
        assertEquals(true, sent["security"]?.let { (it as JsonPrimitive).booleanOrNull })
        assertEquals(true, sent["moneyMovement"]?.let { (it as JsonPrimitive).booleanOrNull })

        val reloaded = repository.loadSettings()
        assertEquals(AppLanguage.HI, reloaded.language)
        assertFalse(reloaded.notificationPrefs.push)
        assertTrue(reloaded.notificationPrefs.email)
        assertFalse(reloaded.notificationPrefs.invoices)
        assertEquals(AppLanguage.HI, repository.currentLanguage())

        remote.failNext = true
        val failed = runCatching {
            repository.savePreferences(AppLanguage.EN, defaults.notificationPrefs)
        }.exceptionOrNull()
        assertTrue(failed is ApiException)
        assertEquals(AppLanguage.HI, repository.currentLanguage())
        assertEquals(2, remote.updateCalls)

        val passwordBlank = runCatching {
            repository.changePassword("", "new-password")
        }.exceptionOrNull()
        assertTrue(passwordBlank is ApiException)
        assertEquals("VALIDATION_FAILED", (passwordBlank as ApiException).code)
        assertEquals(0, remote.passwordCalls)
        repository.changePassword("old-password", "new-password")
        assertEquals(1, remote.passwordCalls)

        val invalidPin = runCatching {
            repository.setPin("new-password", "12ab")
        }.exceptionOrNull()
        assertTrue(invalidPin is ApiException)
        assertEquals("VALIDATION_FAILED", (invalidPin as ApiException).code)
        assertEquals(0, remote.pinCalls)
        repository.setPin("new-password", "0427")
        assertEquals(1, remote.pinCalls)

        val org = repository.loadOrganization()
        assertEquals("Demo Org", org.name)
        assertEquals(3, org.version)
        assertEquals(1, remote.orgCalls)

        repository.wipeLocal()
        assertNull(store.getString("settings_language"))
        assertNull(store.getString("settings_notification_prefs"))
        val afterWipe = repository.loadSettings()
        assertEquals(AppLanguage.EN, afterWipe.language)
        assertTrue(afterWipe.notificationPrefs.push)
        assertFalse(afterWipe.notificationPrefs.email)
    }
}
