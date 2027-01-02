package com.payroll.mobile.feature.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollTextField
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.designsystem.saveServerUrl
import com.payroll.mobile.designsystem.serverUrlHelper
import com.payroll.mobile.designsystem.serverUrlLabel
import com.payroll.mobile.network.generated.Me

@Composable
fun PayrollAuthApp(
    viewModel: AuthViewModel,
    signedInContent: @Composable (
        user: Me,
        sharedDevice: Boolean,
        signingOut: Boolean,
        onSignOut: () -> Unit,
    ) -> Unit = { user, _, signingOut, onSignOut ->
        SignedInScreen(
            user = user,
            signingOut = signingOut,
            onSignOut = onSignOut,
        )
    },
) {
    val state by viewModel.uiState.collectAsState()
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        when (state.phase) {
            AuthPhase.Checking -> CenteredMessage(strings.checkingStatus, showProgress = true)
            AuthPhase.StartupError -> StartupErrorScreen(
                message = state.errorMessage ?: strings.couldNotStart,
                requestId = state.requestId,
                baseUrl = state.baseUrl,
                baseUrlError = state.baseUrlError,
                strings = strings,
                onBaseUrlChange = viewModel::updateBaseUrl,
                onSaveBaseUrl = viewModel::saveBaseUrl,
                onRetry = viewModel::initialize,
            )
            AuthPhase.ForcedUpdate -> ForcedUpdateScreen(
                minVersionCode = state.config?.minVersionCode,
                latestVersionCode = state.config?.latestVersionCode,
                strings = strings,
            )
            AuthPhase.Login -> LoginScreen(
                state = state,
                strings = strings,
                onIdentifierChange = viewModel::updateIdentifier,
                onPasswordChange = viewModel::updatePassword,
                onSharedDeviceChange = viewModel::updateSharedDevice,
                onSignIn = viewModel::signIn,
                onBaseUrlChange = viewModel::updateBaseUrl,
                onSaveBaseUrl = viewModel::saveBaseUrl,
            )
            AuthPhase.SignedIn -> {
                val user = state.user
                if (user != null) {
                    signedInContent(user, state.sharedDevice, state.submitting, viewModel::signOut)
                } else {
                    SignedInScreen(
                        user = null,
                        signingOut = state.submitting,
                        onSignOut = viewModel::signOut,
                    )
                }
            }
        }
    }
}

@Composable
private fun CenteredMessage(
    message: String,
    showProgress: Boolean = false,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (showProgress) {
            CircularProgressIndicator(modifier = Modifier.size(40.dp))
            Spacer(modifier = Modifier.height(16.dp))
        }
        Text(
            text = message,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.payrollTalkBack(message, liveStatus = true),
        )
    }
}

@Composable
private fun StartupErrorScreen(
    message: String,
    requestId: String?,
    baseUrl: String,
    baseUrlError: String?,
    strings: PayrollStrings,
    onBaseUrlChange: (String) -> Unit,
    onSaveBaseUrl: () -> Unit,
    onRetry: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.couldNotConnect,
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.payrollTalkBack(strings.couldNotConnect, heading = true),
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.payrollTalkBack(message, liveStatus = true),
        )
        if (!requestId.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "${strings.requestId}: $requestId",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(modifier = Modifier.height(24.dp))
        Button(
            onClick = onRetry,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(strings.tryAgain, role = Role.Button),
        ) {
            Text(strings.tryAgain)
        }
        Spacer(modifier = Modifier.height(24.dp))
        ServerUrlEditor(
            baseUrl = baseUrl,
            baseUrlError = baseUrlError,
            strings = strings,
            onBaseUrlChange = onBaseUrlChange,
            onSaveBaseUrl = onSaveBaseUrl,
        )
    }
}

@Composable
private fun ServerUrlEditor(
    baseUrl: String,
    baseUrlError: String?,
    strings: PayrollStrings,
    onBaseUrlChange: (String) -> Unit,
    onSaveBaseUrl: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        PayrollTextField(
            value = baseUrl,
            onValueChange = onBaseUrlChange,
            label = strings.serverUrlLabel,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            isError = baseUrlError != null,
            supportingText = baseUrlError ?: strings.serverUrlHelper,
        )
        Spacer(modifier = Modifier.height(8.dp))
        OutlinedButton(
            onClick = onSaveBaseUrl,
            modifier = Modifier
                .fillMaxWidth()
                .payrollButtonTarget()
                .payrollTalkBack(strings.saveServerUrl, role = Role.Button),
        ) {
            Text(strings.saveServerUrl)
        }
    }
}

@Composable
private fun ForcedUpdateScreen(
    minVersionCode: Int?,
    latestVersionCode: Int?,
    strings: PayrollStrings,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.updateRequired,
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.payrollTalkBack(strings.updateRequired, heading = true),
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = strings.updateRequiredBody,
            style = MaterialTheme.typography.bodyLarge,
        )
        if (minVersionCode != null) {
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = "${strings.minVersion}: $minVersionCode" +
                    (latestVersionCode?.let { " · ${strings.latestVersion}: $it" } ?: ""),
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

@Composable
fun LoginScreen(
    state: AuthUiState,
    strings: PayrollStrings,
    onIdentifierChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onSharedDeviceChange: (Boolean) -> Unit,
    onSignIn: () -> Unit,
    onBaseUrlChange: (String) -> Unit = {},
    onSaveBaseUrl: () -> Unit = {},
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 32.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            Text(
                text = strings.appName,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.payrollTalkBack(strings.appName, heading = true),
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = strings.signInSubtitle,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(modifier = Modifier.height(24.dp))
            PayrollTextField(
                value = state.identifier,
                onValueChange = onIdentifierChange,
                label = strings.emailOrMobile,
                singleLine = true,
                isError = state.fieldErrors.containsKey("identifier"),
                supportingText = state.fieldErrors["identifier"],
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            )
            Spacer(modifier = Modifier.height(12.dp))
            PayrollTextField(
                value = state.password,
                onValueChange = onPasswordChange,
                label = strings.password,
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                isError = state.fieldErrors.containsKey("password"),
                supportingText = state.fieldErrors["password"],
            )
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .payrollTalkBack(strings.sharedDevice, role = Role.Checkbox),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(
                    checked = state.sharedDevice,
                    onCheckedChange = onSharedDeviceChange,
                )
                Text(strings.sharedDevice)
            }
            if (!state.errorMessage.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = state.errorMessage,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.payrollTalkBack(state.errorMessage, liveStatus = true),
                )
                if (!state.requestId.isNullOrBlank()) {
                    Text(
                        text = "${strings.requestId}: ${state.requestId}",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            Spacer(modifier = Modifier.height(20.dp))
            Button(
                onClick = onSignIn,
                enabled = !state.submitting,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.signIn, role = Role.Button),
            ) {
                if (state.submitting) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(22.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.onPrimary,
                    )
                } else {
                    Text(strings.signIn)
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = strings.loginHelper,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(24.dp))
            ServerUrlEditor(
                baseUrl = state.baseUrl,
                baseUrlError = state.baseUrlError,
                strings = strings,
                onBaseUrlChange = onBaseUrlChange,
                onSaveBaseUrl = onSaveBaseUrl,
            )
        }
    }
}

@Composable
private fun SignedInScreen(
    user: Me?,
    signingOut: Boolean,
    onSignOut: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = strings.signedIn,
            style = MaterialTheme.typography.headlineSmall,
        )
        Spacer(modifier = Modifier.height(12.dp))
        if (user != null) {
            Text(user.fullName, style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(4.dp))
            Text("${user.role} · ${user.orgName}", style = MaterialTheme.typography.bodyMedium)
        }
        Spacer(modifier = Modifier.height(24.dp))
        Button(
            onClick = onSignOut,
            enabled = !signingOut,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(strings.signOut, role = Role.Button),
        ) {
            Text(if (signingOut) strings.signingOut else strings.signOut)
        }
    }
}
