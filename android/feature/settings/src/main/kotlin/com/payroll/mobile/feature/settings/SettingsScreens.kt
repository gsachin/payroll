package com.payroll.mobile.feature.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollCard
import com.payroll.mobile.designsystem.PayrollPalette
import com.payroll.mobile.designsystem.PayrollPillButton
import com.payroll.mobile.designsystem.PayrollTopBar
import com.payroll.mobile.designsystem.payrollRoleLabel
import com.payroll.mobile.network.generated.Me
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.designsystem.meTab

@Composable
fun SettingsRoute(
    viewModel: SettingsViewModel,
    onBack: () -> Unit,
    onSignOut: () -> Unit,
    policyVersion: String? = null,
    user: Me? = null,
    showBack: Boolean = true,
    onLanguageSaved: (AppLanguage) -> Unit = {},
) {
    val state by viewModel.uiState.collectAsState()
    val strings = LocalPayrollStrings.current
    LaunchedEffect(state.savedLanguage) {
        onLanguageSaved(state.savedLanguage)
    }
    SettingsScreen(
        state = state,
        strings = strings,
        policyVersion = policyVersion,
        user = user,
        showBack = showBack,
        onBack = onBack,
        onLanguageSelect = viewModel::selectLanguage,
        onTogglePush = viewModel::togglePush,
        onToggleInApp = viewModel::toggleInApp,
        onToggleEmail = viewModel::toggleEmail,
        onToggleRequests = viewModel::toggleRequests,
        onTogglePayslip = viewModel::togglePayslip,
        onToggleQueryReply = viewModel::toggleQueryReply,
        onToggleInvoices = viewModel::toggleInvoices,
        onToggleAttendance = viewModel::toggleAttendance,
        onSavePreferences = viewModel::savePreferences,
        onDismissMessage = viewModel::dismissMessage,
        onPasswordFieldChange = viewModel::updatePasswordField,
        onSubmitPassword = viewModel::submitPassword,
        onPinFieldChange = viewModel::updatePinField,
        onSubmitPin = viewModel::submitPin,
        onSignOut = onSignOut,
    )
}

@Composable
fun SettingsScreen(
    state: SettingsUiState,
    strings: PayrollStrings,
    policyVersion: String?,
    user: Me? = null,
    showBack: Boolean = true,
    onBack: () -> Unit,
    onLanguageSelect: (AppLanguage) -> Unit,
    onTogglePush: (Boolean) -> Unit,
    onToggleInApp: (Boolean) -> Unit,
    onToggleEmail: (Boolean) -> Unit,
    onToggleRequests: (Boolean) -> Unit,
    onTogglePayslip: (Boolean) -> Unit,
    onToggleQueryReply: (Boolean) -> Unit,
    onToggleInvoices: (Boolean) -> Unit,
    onToggleAttendance: (Boolean) -> Unit,
    onSavePreferences: () -> Unit,
    onDismissMessage: () -> Unit,
    onPasswordFieldChange: (String, String) -> Unit,
    onSubmitPassword: () -> Unit,
    onPinFieldChange: (String, String) -> Unit,
    onSubmitPin: () -> Unit,
    onSignOut: () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            PayrollTopBar(
                title = if (showBack) strings.settingsTitle else strings.meTab,
                onBack = if (showBack) onBack else null,
                backLabel = strings.back,
            )
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (user != null) {
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = user.fullName,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = PayrollPalette.TextPrimary,
                        modifier = Modifier.payrollTalkBack(user.fullName, heading = true),
                    )
                    Text(
                        text = "${payrollRoleLabel(user.role)} · ${user.orgName}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = PayrollPalette.TextMuted,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    PayrollPillButton(
                        label = strings.signOut,
                        onClick = onSignOut,
                        outlined = true,
                    )
                }
                if (state.errorMessage != null) {
                    MessageBanner(
                        message = state.errorMessage,
                        requestId = state.requestId,
                        requestIdLabel = strings.requestId,
                        dismissLabel = strings.dismiss,
                        isError = true,
                        onDismiss = onDismissMessage,
                    )
                }
                state.savedMessage?.let { message ->
                    MessageBanner(
                        message = message,
                        requestId = null,
                        requestIdLabel = strings.requestId,
                        dismissLabel = strings.dismiss,
                        isError = false,
                        onDismiss = onDismissMessage,
                    )
                }

                SectionTitle(strings.languageLabel)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    LanguageButton(
                        label = strings.english,
                        selected = state.language == AppLanguage.EN,
                        modifier = Modifier.weight(1f),
                        onClick = { onLanguageSelect(AppLanguage.EN) },
                    )
                    LanguageButton(
                        label = strings.hindi,
                        selected = state.language == AppLanguage.HI,
                        modifier = Modifier.weight(1f),
                        onClick = { onLanguageSelect(AppLanguage.HI) },
                    )
                }

                SectionTitle(strings.notificationPreferences)
                ToggleRow(
                    label = strings.pushNotifications,
                    checked = state.preferences.push,
                    onCheckedChange = onTogglePush,
                )
                ToggleRow(
                    label = strings.inAppNotifications,
                    checked = state.preferences.inApp,
                    onCheckedChange = onToggleInApp,
                )
                ToggleRow(
                    label = strings.emailNotifications,
                    checked = state.preferences.email,
                    onCheckedChange = onToggleEmail,
                )
                ToggleRow(
                    label = strings.categoryRequests,
                    checked = state.preferences.requests,
                    onCheckedChange = onToggleRequests,
                )
                ToggleRow(
                    label = strings.categoryPayslip,
                    checked = state.preferences.payslip,
                    onCheckedChange = onTogglePayslip,
                )
                ToggleRow(
                    label = strings.categoryQueryReply,
                    checked = state.preferences.queryReply,
                    onCheckedChange = onToggleQueryReply,
                )
                ToggleRow(
                    label = strings.categoryInvoices,
                    checked = state.preferences.invoices,
                    onCheckedChange = onToggleInvoices,
                )
                ToggleRow(
                    label = strings.categoryAttendance,
                    checked = state.preferences.attendance,
                    onCheckedChange = onToggleAttendance,
                )
                Text(
                    text = strings.alwaysOnNote,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.payrollTalkBack(strings.alwaysOnNote),
                )
                Button(
                    onClick = onSavePreferences,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.savePreferences, role = Role.Button),
                ) {
                    if (state.submitting) {
                        CircularProgressIndicator(
                            modifier = Modifier.height(20.dp),
                            strokeWidth = 2.dp,
                        )
                    } else {
                        Text(strings.savePreferences)
                    }
                }

                SectionTitle(strings.organizationDetails)
                if (state.loading) {
                    CircularProgressIndicator()
                } else {
                    val org = state.organization
                    if (org == null) {
                        Text(
                            text = strings.offlineRequired,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    } else {
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                DetailLine(org.name)
                                org.legalName?.takeIf { it.isNotBlank() }?.let { DetailLine(it) }
                                org.address?.takeIf { it.isNotBlank() }?.let { DetailLine(it) }
                                val cityLine = listOfNotNull(
                                    org.city?.takeIf { it.isNotBlank() },
                                    org.state?.takeIf { it.isNotBlank() },
                                    org.pinCode?.takeIf { it.isNotBlank() },
                                ).joinToString(", ")
                                if (cityLine.isNotBlank()) DetailLine(cityLine)
                                org.gstin?.takeIf { it.isNotBlank() }?.let { DetailLine(it) }
                                DetailLine("${strings.policyVersion}: ${org.version}")
                            }
                        }
                    }
                }
                if (!policyVersion.isNullOrBlank()) {
                    Text(
                        text = "${strings.policyVersion}: $policyVersion",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.payrollTalkBack(
                            "${strings.policyVersion}: $policyVersion",
                        ),
                    )
                }

                SectionTitle(strings.changePassword)
                val passwordForm = state.passwordForm
                OutlinedTextField(
                    value = passwordForm.currentPassword,
                    onValueChange = { onPasswordFieldChange("current", it) },
                    label = { Text(strings.currentPassword) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    isError = passwordForm.fieldErrors.containsKey("currentPassword"),
                    supportingText = passwordForm.fieldErrors["currentPassword"]?.let { error ->
                        { Text(error) }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(strings.currentPassword),
                )
                OutlinedTextField(
                    value = passwordForm.newPassword,
                    onValueChange = { onPasswordFieldChange("new", it) },
                    label = { Text(strings.newPassword) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    isError = passwordForm.fieldErrors.containsKey("newPassword"),
                    supportingText = passwordForm.fieldErrors["newPassword"]?.let { error ->
                        { Text(error) }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(strings.newPassword),
                )
                state.passwordSavedMessage?.let { message ->
                    Text(
                        text = message,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.payrollTalkBack(message, liveStatus = true),
                    )
                }
                Button(
                    onClick = onSubmitPassword,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.updatePassword, role = Role.Button),
                ) {
                    Text(strings.updatePassword)
                }

                SectionTitle(strings.pinSetup)
                val pinForm = state.pinForm
                OutlinedTextField(
                    value = pinForm.password,
                    onValueChange = { onPinFieldChange("password", it) },
                    label = { Text(strings.password) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    isError = pinForm.fieldErrors.containsKey("password"),
                    supportingText = pinForm.fieldErrors["password"]?.let { error ->
                        { Text(error) }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(strings.password),
                )
                OutlinedTextField(
                    value = pinForm.pin,
                    onValueChange = { onPinFieldChange("pin", it) },
                    label = { Text(strings.pinLabel) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    isError = pinForm.fieldErrors.containsKey("pin"),
                    supportingText = pinForm.fieldErrors["pin"]?.let { error ->
                        { Text(error) }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .payrollTalkBack(strings.pinLabel),
                )
                state.pinSavedMessage?.let { message ->
                    Text(
                        text = message,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.payrollTalkBack(message, liveStatus = true),
                    )
                }
                Button(
                    onClick = onSubmitPin,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.setupPin, role = Role.Button),
                ) {
                    Text(strings.setupPin)
                }

                SectionTitle(strings.accountDetails)
                Text(
                    text = strings.signOutWipeNote,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.payrollTalkBack(strings.signOutWipeNote),
                )
                OutlinedButton(
                    onClick = onSignOut,
                    enabled = !state.submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.signOut, role = Role.Button),
                ) {
                    Text(strings.signOut)
                }
                Spacer(modifier = Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun SectionTitle(title: String) {
    Text(
        text = title,
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .padding(top = 8.dp)
            .payrollTalkBack(title, heading = true),
    )
}

@Composable
private fun LanguageButton(
    label: String,
    selected: Boolean,
    modifier: Modifier,
    onClick: () -> Unit,
) {
    if (selected) {
        Button(
            onClick = onClick,
            modifier = modifier
                .payrollButtonTarget()
                .payrollTalkBack(label, role = Role.RadioButton),
        ) {
            Text(label)
        }
    } else {
        OutlinedButton(
            onClick = onClick,
            modifier = modifier
                .payrollButtonTarget()
                .payrollTalkBack(label, role = Role.RadioButton),
        ) {
            Text(label)
        }
    }
}

@Composable
private fun ToggleRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .toggleable(
                value = checked,
                role = Role.Switch,
                onValueChange = onCheckedChange,
            )
            .payrollTalkBack(label, role = Role.Switch),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.weight(1f),
        )
        Switch(
            checked = checked,
            onCheckedChange = null,
        )
    }
}

@Composable
private fun MessageBanner(
    message: String,
    requestId: String?,
    requestIdLabel: String,
    dismissLabel: String,
    isError: Boolean,
    onDismiss: () -> Unit,
) {
    val background = if (isError) {
        MaterialTheme.colorScheme.errorContainer
    } else {
        MaterialTheme.colorScheme.primaryContainer
    }
    val foreground = if (isError) {
        MaterialTheme.colorScheme.onErrorContainer
    } else {
        MaterialTheme.colorScheme.onPrimaryContainer
    }
    Surface(
        color = background,
        contentColor = foreground,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.payrollTalkBack(message, liveStatus = true),
            )
            if (!requestId.isNullOrBlank()) {
                Text(
                    text = "$requestIdLabel: $requestId",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(
                onClick = onDismiss,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(dismissLabel, role = Role.Button),
            ) {
                Text(dismissLabel)
            }
        }
    }
}

@Composable
private fun DetailLine(value: String) {
    Text(
        text = value,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.payrollTalkBack(value),
    )
}
