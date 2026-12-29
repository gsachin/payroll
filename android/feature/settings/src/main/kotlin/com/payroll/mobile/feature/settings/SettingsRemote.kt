package com.payroll.mobile.feature.settings

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Org
import com.payroll.mobile.network.generated.PasswordReq
import com.payroll.mobile.network.generated.PinReq
import com.payroll.mobile.network.generated.Prefs
import kotlinx.serialization.json.JsonObject

interface SettingsRemote {
    suspend fun updatePreferences(
        idempotencyKey: String,
        locale: String,
        notificationPrefs: JsonObject,
    ): Prefs

    suspend fun changePassword(currentPassword: String, newPassword: String)
    suspend fun setPin(password: String, pin: String)
    suspend fun getOrganization(): Org
}

class NetworkSettingsRemote(
    private val apiClient: ApiClient,
) : SettingsRemote {
    override suspend fun updatePreferences(
        idempotencyKey: String,
        locale: String,
        notificationPrefs: JsonObject,
    ): Prefs = apiClient.execute {
        updatePreferences(
            Idempotency_Key = idempotencyKey,
            body = Prefs(locale = locale, notificationPrefs = notificationPrefs),
        )
    }

    override suspend fun changePassword(currentPassword: String, newPassword: String) {
        apiClient.execute {
            changePassword(
                PasswordReq(
                    currentPassword = currentPassword,
                    newPassword = newPassword,
                ),
            )
        }
    }

    override suspend fun setPin(password: String, pin: String) {
        apiClient.execute { setPin(PinReq(password = password, pin = pin)) }
    }

    override suspend fun getOrganization(): Org = apiClient.execute { getOrganization() }
}
