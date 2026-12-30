package com.payroll.mobile.feature.chat

import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.Grant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class StepUpMethod {
    BIOMETRIC,
    PIN,
}

data class StepUpUiState(
    val visible: Boolean = false,
    val action: String? = null,
    val resourceId: String? = null,
    val sharedDevice: Boolean = false,
    val methods: List<StepUpMethod> = emptyList(),
    val biometricAvailable: Boolean = false,
    val sharedDeviceNotice: String? = null,
    val pin: String = "",
    val submitting: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val locked: Boolean = false,
)

interface StepUpGateway {
    suspend fun verifyPin(action: String, resourceId: String?, pin: String): Grant
}

/** Optional biometric verifier. Kept separate so PIN-only callers and tests stay compatible. */
interface BiometricStepUpGateway {
    suspend fun verifyBiometric(action: String, resourceId: String?): Grant
}

class StepUpController(
    private val sharedDevice: Boolean,
    private val gateway: StepUpGateway,
    private val biometricGateway: BiometricStepUpGateway? = null,
) {
    private val _state = MutableStateFlow(StepUpUiState())
    val state: StateFlow<StepUpUiState> = _state.asStateFlow()

    fun prepare(action: String, resourceId: String?): StepUpUiState {
        val prepared = StepUpUiState(
            visible = true,
            action = action,
            resourceId = resourceId,
            sharedDevice = sharedDevice,
            methods = if (sharedDevice) {
                listOf(StepUpMethod.PIN)
            } else {
                listOf(StepUpMethod.BIOMETRIC, StepUpMethod.PIN)
            },
            biometricAvailable = !sharedDevice,
            sharedDeviceNotice = if (sharedDevice) {
                "Biometric is off on a shared device. Use your PIN."
            } else {
                null
            },
        )
        _state.value = prepared
        return prepared
    }

    fun updatePin(value: String) {
        val digits = value.filter(Char::isDigit).take(4)
        _state.value = _state.value.copy(
            pin = digits,
            errorMessage = null,
            requestId = null,
            locked = false,
        )
    }

    suspend fun submitPin(): Grant? {
        val current = _state.value
        if (!current.visible || current.submitting) return null
        if (!PIN_PATTERN.matches(current.pin)) {
            _state.value = current.copy(errorMessage = "Enter your 4-digit PIN.")
            return null
        }
        val action = current.action ?: return null
        _state.value = current.copy(submitting = true, errorMessage = null, requestId = null)
        return try {
            val grant = gateway.verifyPin(action, current.resourceId, current.pin)
            _state.value = StepUpUiState()
            grant
        } catch (error: ApiException) {
            _state.value = _state.value.copy(
                submitting = false,
                pin = "",
                errorMessage = error.message,
                requestId = error.requestId,
                locked = error.code == "RATE_LIMITED" ||
                    error.message.contains("locked", ignoreCase = true),
            )
            null
        } catch (_: Exception) {
            _state.value = _state.value.copy(
                submitting = false,
                pin = "",
                errorMessage = "Could not verify. Check your connection and try again.",
            )
            null
        }
    }

    suspend fun submitBiometric(): Grant? {
        val current = _state.value
        if (!current.visible || current.submitting) return null
        if (sharedDevice || !current.biometricAvailable || biometricGateway == null) {
            _state.value = current.copy(
                errorMessage = if (sharedDevice) {
                    "Biometric is off on a shared device. Use your PIN."
                } else {
                    "Biometric is not available. Use your PIN instead."
                },
                pin = "",
            )
            return null
        }
        val action = current.action ?: return null
        _state.value = current.copy(submitting = true, errorMessage = null, requestId = null)
        return try {
            val grant = biometricGateway.verifyBiometric(action, current.resourceId)
            _state.value = StepUpUiState()
            grant
        } catch (error: ApiException) {
            _state.value = _state.value.copy(
                submitting = false,
                pin = "",
                errorMessage = error.message,
                requestId = error.requestId,
                locked = error.code == "RATE_LIMITED" ||
                    error.message.contains("locked", ignoreCase = true),
            )
            null
        } catch (error: Exception) {
            _state.value = _state.value.copy(
                submitting = false,
                pin = "",
                errorMessage = error.message?.takeIf { it.isNotBlank() }
                    ?: "Biometric could not be verified. Use your PIN instead.",
            )
            null
        }
    }

    fun cancel() {
        _state.value = StepUpUiState()
    }

    companion object {
        private val PIN_PATTERN = Regex("^\\d{4}$")
    }
}
