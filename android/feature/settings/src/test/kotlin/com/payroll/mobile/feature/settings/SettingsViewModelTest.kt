package com.payroll.mobile.feature.settings

import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.network.generated.Org
import com.payroll.mobile.network.generated.Prefs
import com.payroll.mobile.security.KeyValueStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private class ViewModelStore : KeyValueStore {
    val values = mutableMapOf<String, String>()
    override fun getString(key: String): String? = values[key]
    override fun putString(key: String, value: String) {
        values[key] = value
    }

    override fun remove(key: String) {
        values.remove(key)
    }
}

private class ViewModelRemote : SettingsRemote {
    var updateCalls = 0
    var lastPrefs: JsonObject? = null
    override suspend fun updatePreferences(
        idempotencyKey: String,
        locale: String,
        notificationPrefs: JsonObject,
    ): Prefs {
        updateCalls += 1
        lastPrefs = notificationPrefs
        return Prefs(locale = locale, notificationPrefs = notificationPrefs)
    }

    override suspend fun changePassword(currentPassword: String, newPassword: String) = Unit
    override suspend fun setPin(password: String, pin: String) = Unit
    override suspend fun getOrganization(): Org = Org(name = "Org", version = 1)
}

@OptIn(ExperimentalCoroutinesApi::class)
class SettingsViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `settings view model saves language preferences and wipes forms`() = runTest(dispatcher) {
        val remote = ViewModelRemote()
        val store = ViewModelStore()
        val repository = SettingsRepository(
            remote = remote,
            store = store,
            idGenerator = { "key-1" },
        )
        val viewModel = SettingsViewModel(repository)
        advanceUntilIdle()
        assertNotNull(viewModel.uiState.value.organization)
        assertEquals(AppLanguage.EN, viewModel.uiState.value.language)

        viewModel.selectLanguage(AppLanguage.HI)
        viewModel.togglePush(false)
        viewModel.toggleEmail(true)
        viewModel.savePreferences()
        advanceUntilIdle()
        assertEquals(1, remote.updateCalls)
        assertEquals(AppLanguage.HI, viewModel.uiState.value.language)
        assertEquals(AppLanguage.HI, viewModel.uiState.value.savedLanguage)
        assertFalse(viewModel.uiState.value.preferences.push)
        assertTrue(viewModel.uiState.value.preferences.email)
        assertNotNull(viewModel.uiState.value.savedMessage)
        assertEquals(AppLanguage.HI, repository.currentLanguage())

        viewModel.updatePasswordField("current", "old")
        viewModel.updatePasswordField("new", "new-password")
        viewModel.submitPassword()
        advanceUntilIdle()
        assertNotNull(viewModel.uiState.value.passwordSavedMessage)
        assertEquals("", viewModel.uiState.value.passwordForm.currentPassword)

        viewModel.updatePinField("password", "new-password")
        viewModel.updatePinField("pin", "1234")
        viewModel.submitPin()
        advanceUntilIdle()
        assertNotNull(viewModel.uiState.value.pinSavedMessage)

        viewModel.onSignedOut()
        assertEquals(AppLanguage.EN, viewModel.uiState.value.language)
        assertTrue(viewModel.uiState.value.preferences.push)
        assertFalse(viewModel.uiState.value.preferences.email)
        assertNotNull(viewModel.uiState.value.savedMessage)
        // Wipe resets the persisted values and returns to defaults.
        assertEquals(AppLanguage.EN, repository.currentLanguage())
    }
}
