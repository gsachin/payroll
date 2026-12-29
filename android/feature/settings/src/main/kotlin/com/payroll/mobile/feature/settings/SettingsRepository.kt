package com.payroll.mobile.feature.settings

import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.Org
import com.payroll.mobile.security.KeyValueStore
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.util.UUID

class SettingsRepository(
    private val remote: SettingsRemote,
    private val store: KeyValueStore,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val pinPattern = Regex("^\\d{4}$")

    fun currentLanguage(): AppLanguage = AppLanguage.fromCode(store.getString(KEY_LANGUAGE))

    fun loadSettings(): StoredSettings {
        val language = currentLanguage()
        val storedPrefs = store.getString(KEY_NOTIFICATION_PREFS)
        val prefs = storedPrefs?.let { raw ->
            runCatching {
                val decoded = json.decodeFromString(JsonObject.serializer(), raw)
                NotificationPrefs.fromJson(decoded)
            }.getOrNull()
        } ?: NotificationPrefs()
        return StoredSettings(language = language, notificationPrefs = prefs)
    }

    suspend fun savePreferences(
        language: AppLanguage,
        prefs: NotificationPrefs,
    ): StoredSettings {
        val sent = prefs.copy()
        val response = remote.updatePreferences(
            idempotencyKey = idGenerator(),
            locale = language.code,
            notificationPrefs = sent.toJson(),
        )
        val savedLanguage = AppLanguage.fromCode(response.locale ?: language.code)
        val savedPrefs = NotificationPrefs.fromJson(response.notificationPrefs ?: sent.toJson())
        store.putString(KEY_LANGUAGE, savedLanguage.code)
        store.putString(KEY_NOTIFICATION_PREFS, savedPrefs.toJson().toString())
        return StoredSettings(savedLanguage, savedPrefs)
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) {
        if (currentPassword.isBlank()) validation("Enter your current password.", "currentPassword")
        if (newPassword.isBlank()) validation("Enter a new password.", "newPassword")
        remote.changePassword(currentPassword, newPassword)
    }

    suspend fun setPin(password: String, pin: String) {
        if (password.isBlank()) validation("Enter your password.", "password")
        if (!pinPattern.matches(pin)) validation("Enter a 4-digit PIN.", "pin")
        remote.setPin(password, pin)
    }

    suspend fun loadOrganization(): Org = remote.getOrganization()

    fun wipeLocal() {
        store.remove(KEY_LANGUAGE)
        store.remove(KEY_NOTIFICATION_PREFS)
    }

    private fun validation(message: String, field: String): Nothing = throw ApiException(
        code = "VALIDATION_FAILED",
        message = message,
        requestId = null,
        status = 400,
        fields = listOf(
            com.payroll.mobile.network.generated.FieldError(
                path = field,
                code = "INVALID",
                message = message,
            ),
        ),
    )

    companion object {
        const val KEY_LANGUAGE = "settings_language"
        const val KEY_NOTIFICATION_PREFS = "settings_notification_prefs"
    }
}
