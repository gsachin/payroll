package com.payroll.mobile.feature.settings

import com.payroll.mobile.designsystem.AppLanguage
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject

data class NotificationPrefs(
    val push: Boolean = true,
    val inApp: Boolean = true,
    val email: Boolean = false,
    val requests: Boolean = true,
    val payslip: Boolean = true,
    val queryReply: Boolean = true,
    val invoices: Boolean = true,
    val attendance: Boolean = true,
) {
    fun toJson(): JsonObject = buildJsonObject {
        put("push", JsonPrimitive(push))
        put("inApp", JsonPrimitive(inApp))
        put("email", JsonPrimitive(email))
        put("requests", JsonPrimitive(requests))
        put("payslip", JsonPrimitive(payslip))
        put("queryReply", JsonPrimitive(queryReply))
        put("invoices", JsonPrimitive(invoices))
        put("attendance", JsonPrimitive(attendance))
        put("security", JsonPrimitive(true))
        put("moneyMovement", JsonPrimitive(true))
    }

    companion object {
        fun fromJson(value: JsonObject?): NotificationPrefs {
            val defaults = NotificationPrefs()
            if (value == null) return defaults
            fun bool(key: String, fallback: Boolean): Boolean =
                (value[key] as? JsonPrimitive)?.booleanOrNull ?: fallback
            return NotificationPrefs(
                push = bool("push", defaults.push),
                inApp = bool("inApp", defaults.inApp),
                email = bool("email", defaults.email),
                requests = bool("requests", defaults.requests),
                payslip = bool("payslip", defaults.payslip),
                queryReply = bool("queryReply", defaults.queryReply),
                invoices = bool("invoices", defaults.invoices),
                attendance = bool("attendance", defaults.attendance),
            )
        }
    }
}

data class StoredSettings(
    val language: AppLanguage = AppLanguage.EN,
    val notificationPrefs: NotificationPrefs = NotificationPrefs(),
)

data class PasswordFormState(
    val currentPassword: String = "",
    val newPassword: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
)

data class PinFormState(
    val password: String = "",
    val pin: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
)

data class SettingsUiState(
    val loading: Boolean = false,
    val submitting: Boolean = false,
    val language: AppLanguage = AppLanguage.EN,
    val savedLanguage: AppLanguage = AppLanguage.EN,
    val preferences: NotificationPrefs = NotificationPrefs(),
    val organization: com.payroll.mobile.network.generated.Org? = null,
    val passwordForm: PasswordFormState = PasswordFormState(),
    val pinForm: PinFormState = PinFormState(),
    val errorMessage: String? = null,
    val requestId: String? = null,
    val savedMessage: String? = null,
    val passwordSavedMessage: String? = null,
    val pinSavedMessage: String? = null,
) {
    fun afterSignOut(): SettingsUiState = SettingsUiState(
        language = AppLanguage.EN,
        savedLanguage = AppLanguage.EN,
        preferences = NotificationPrefs(),
        savedMessage = "Signed out locally.",
    )
}
