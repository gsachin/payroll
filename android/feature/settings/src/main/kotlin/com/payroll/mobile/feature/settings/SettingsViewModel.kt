package com.payroll.mobile.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class SettingsViewModel(
    private val repository: SettingsRepository,
) : ViewModel() {
    private val initial = repository.loadSettings()
    private val _uiState = MutableStateFlow(
        SettingsUiState(
            language = initial.language,
            savedLanguage = initial.language,
            preferences = initial.notificationPrefs,
        ),
    )
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    init {
        loadOrganization()
    }

    fun loadOrganization() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
            )
            try {
                val organization = repository.loadOrganization()
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    organization = organization,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = "Could not load organisation details.",
                )
            }
        }
    }

    fun selectLanguage(language: AppLanguage) {
        _uiState.value = _uiState.value.copy(
            language = language,
            savedMessage = null,
            errorMessage = null,
            requestId = null,
        )
    }

    fun togglePush(value: Boolean) {
        updatePreferences { copy(push = value) }
    }

    fun toggleInApp(value: Boolean) {
        updatePreferences { copy(inApp = value) }
    }

    fun toggleEmail(value: Boolean) {
        updatePreferences { copy(email = value) }
    }

    fun toggleRequests(value: Boolean) {
        updatePreferences { copy(requests = value) }
    }

    fun togglePayslip(value: Boolean) {
        updatePreferences { copy(payslip = value) }
    }

    fun toggleQueryReply(value: Boolean) {
        updatePreferences { copy(queryReply = value) }
    }

    fun toggleInvoices(value: Boolean) {
        updatePreferences { copy(invoices = value) }
    }

    fun toggleAttendance(value: Boolean) {
        updatePreferences { copy(attendance = value) }
    }

    private fun updatePreferences(transform: NotificationPrefs.() -> NotificationPrefs) {
        val state = _uiState.value
        _uiState.value = state.copy(
            preferences = state.preferences.transform(),
            savedMessage = null,
            errorMessage = null,
            requestId = null,
        )
    }

    fun savePreferences() {
        val state = _uiState.value
        if (state.submitting) return
        _uiState.value = state.copy(
            submitting = true,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                val saved = repository.savePreferences(
                    language = _uiState.value.language,
                    prefs = _uiState.value.preferences,
                )
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    language = saved.language,
                    savedLanguage = saved.language,
                    preferences = saved.notificationPrefs,
                    savedMessage = "Preferences saved.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Could not save preferences. Check your connection and try again.",
                )
            }
        }
    }

    fun updatePasswordField(field: String, value: String) {
        val state = _uiState.value
        val form = state.passwordForm
        val updated = when (field) {
            "current" -> form.copy(
                currentPassword = value,
                fieldErrors = form.fieldErrors - "currentPassword",
            )
            "new" -> form.copy(
                newPassword = value,
                fieldErrors = form.fieldErrors - "newPassword",
            )
            else -> form
        }
        _uiState.value = state.copy(
            passwordForm = updated,
            passwordSavedMessage = null,
            errorMessage = null,
            requestId = null,
        )
    }

    fun submitPassword() {
        val state = _uiState.value
        if (state.submitting) return
        val form = state.passwordForm
        val errors = buildMap {
            if (form.currentPassword.isBlank()) {
                put("currentPassword", "Enter your current password.")
            }
            if (form.newPassword.isBlank()) {
                put("newPassword", "Enter a new password.")
            }
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                passwordForm = form.copy(fieldErrors = errors),
                errorMessage = "Fix the highlighted fields.",
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            passwordSavedMessage = null,
            errorMessage = null,
            requestId = null,
        )
        viewModelScope.launch {
            try {
                repository.changePassword(form.currentPassword, form.newPassword)
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    passwordForm = PasswordFormState(),
                    passwordSavedMessage = "Password updated.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    passwordForm = _uiState.value.passwordForm.copy(
                        fieldErrors = error.fields.associate { it.path to it.message },
                    ),
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Could not update the password. Try again.",
                )
            }
        }
    }

    fun updatePinField(field: String, value: String) {
        val state = _uiState.value
        val form = state.pinForm
        val updated = when (field) {
            "password" -> form.copy(
                password = value,
                fieldErrors = form.fieldErrors - "password",
            )
            "pin" -> form.copy(
                pin = value.filter { it.isDigit() }.take(4),
                fieldErrors = form.fieldErrors - "pin",
            )
            else -> form
        }
        _uiState.value = state.copy(
            pinForm = updated,
            pinSavedMessage = null,
            errorMessage = null,
            requestId = null,
        )
    }

    fun submitPin() {
        val state = _uiState.value
        if (state.submitting) return
        val form = state.pinForm
        val errors = buildMap {
            if (form.password.isBlank()) put("password", "Enter your password.")
            if (!Regex("^\\d{4}$").matches(form.pin)) put("pin", "Enter a 4-digit PIN.")
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                pinForm = form.copy(fieldErrors = errors),
                errorMessage = "Fix the highlighted fields.",
            )
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            pinSavedMessage = null,
            errorMessage = null,
            requestId = null,
        )
        viewModelScope.launch {
            try {
                repository.setPin(form.password, form.pin)
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    pinForm = PinFormState(),
                    pinSavedMessage = "PIN saved.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    pinForm = _uiState.value.pinForm.copy(
                        fieldErrors = error.fields.associate { it.path to it.message },
                    ),
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Could not save the PIN. Try again.",
                )
            }
        }
    }

    fun dismissMessage() {
        _uiState.value = _uiState.value.copy(
            errorMessage = null,
            requestId = null,
            savedMessage = null,
            passwordSavedMessage = null,
            pinSavedMessage = null,
        )
    }

    fun onSignedOut() {
        repository.wipeLocal()
        _uiState.value = _uiState.value.afterSignOut()
    }
}

class SettingsViewModelFactory(
    private val repository: SettingsRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(SettingsViewModel::class.java)) {
            return SettingsViewModel(repository) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
