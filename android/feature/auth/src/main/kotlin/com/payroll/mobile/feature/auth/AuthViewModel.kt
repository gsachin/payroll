package com.payroll.mobile.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.AppConfig
import com.payroll.mobile.network.generated.Me
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

enum class AuthPhase {
    Checking,
    ForcedUpdate,
    Login,
    SignedIn,
    StartupError,
}

data class AuthUiState(
    val phase: AuthPhase = AuthPhase.Checking,
    val identifier: String = "",
    val password: String = "",
    val sharedDevice: Boolean = false,
    val submitting: Boolean = false,
    val user: Me? = null,
    val config: AppConfig? = null,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
)

class AuthViewModel(
    private val repository: AuthRepository,
    private val sessionState: SessionState,
    private val versionCode: Int,
) : ViewModel() {
    private val _uiState = MutableStateFlow(AuthUiState())
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    init {
        initialize()
        viewModelScope.launch {
            sessionState.invalidated.drop(1).collect {
                _uiState.value = AuthUiState(
                    phase = AuthPhase.Login,
                    identifier = _uiState.value.identifier,
                    errorMessage = "Your session ended. Sign in again.",
                )
            }
        }
    }

    fun initialize() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                phase = AuthPhase.Checking,
                errorMessage = null,
                requestId = null,
            )
            try {
                val config = repository.appConfig()
                if (UpdateGate.requiresUpdate(versionCode, config)) {
                    _uiState.value = _uiState.value.copy(
                        phase = AuthPhase.ForcedUpdate,
                        config = config,
                    )
                    return@launch
                }
                val user = repository.restoreSession()
                _uiState.value = _uiState.value.copy(
                    phase = if (user == null) AuthPhase.Login else AuthPhase.SignedIn,
                    user = user,
                    config = config,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    phase = AuthPhase.StartupError,
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    phase = AuthPhase.StartupError,
                    errorMessage = "Could not start the app. Check your connection and try again.",
                )
            }
        }
    }

    fun updateIdentifier(value: String) {
        _uiState.value = _uiState.value.copy(
            identifier = value,
            errorMessage = null,
            requestId = null,
            fieldErrors = _uiState.value.fieldErrors - "identifier",
        )
    }

    fun updatePassword(value: String) {
        _uiState.value = _uiState.value.copy(
            password = value,
            errorMessage = null,
            requestId = null,
            fieldErrors = _uiState.value.fieldErrors - "password",
        )
    }

    fun updateSharedDevice(value: Boolean) {
        _uiState.value = _uiState.value.copy(sharedDevice = value)
    }

    fun signIn() {
        val state = _uiState.value
        if (state.phase != AuthPhase.Login || state.submitting) return
        val errors = buildMap {
            if (state.identifier.isBlank()) put("identifier", "Enter your email or mobile number.")
            if (state.password.isBlank()) put("password", "Enter your password.")
        }
        if (errors.isNotEmpty()) {
            _uiState.value = state.copy(
                errorMessage = "Fix the highlighted fields.",
                fieldErrors = errors,
            )
            return
        }
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                submitting = true,
                errorMessage = null,
                requestId = null,
                fieldErrors = emptyMap(),
            )
            try {
                val user = repository.login(
                    identifier = state.identifier,
                    password = state.password,
                    sharedDevice = state.sharedDevice,
                )
                _uiState.value = _uiState.value.copy(
                    phase = AuthPhase.SignedIn,
                    submitting = false,
                    user = user,
                    password = "",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                    fieldErrors = error.fields.associate { it.path to it.message },
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Sign in failed. Please try again.",
                )
            }
        }
    }

    fun signOut() {
        if (_uiState.value.submitting) return
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(submitting = true)
            try {
                repository.logout()
            } finally {
                _uiState.value = AuthUiState(phase = AuthPhase.Login)
            }
        }
    }
}

class AuthViewModelFactory(
    private val repository: AuthRepository,
    private val sessionState: SessionState,
    private val versionCode: Int,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(AuthViewModel::class.java)) {
            return AuthViewModel(repository, sessionState, versionCode) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
