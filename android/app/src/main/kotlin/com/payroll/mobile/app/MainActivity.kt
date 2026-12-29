package com.payroll.mobile.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollTheme
import com.payroll.mobile.designsystem.ProvidePayrollLanguage
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.feature.activity.ActivityRoute
import com.payroll.mobile.feature.activity.ActivityViewModel
import com.payroll.mobile.feature.activity.ActivityViewModelFactory
import com.payroll.mobile.feature.activity.DeepLinkDecision
import com.payroll.mobile.feature.activity.DeepLinkDestination
import com.payroll.mobile.feature.activity.DeepLinkRouter
import com.payroll.mobile.feature.activity.NotificationsRoute
import com.payroll.mobile.feature.attendance.AttendanceRoute
import com.payroll.mobile.feature.attendance.AttendanceSignOutGuard
import com.payroll.mobile.feature.attendance.AttendanceViewModel
import com.payroll.mobile.feature.attendance.AttendanceViewModelFactory
import com.payroll.mobile.feature.attendance.SignOutDecision
import com.payroll.mobile.feature.auth.AuthViewModel
import com.payroll.mobile.feature.auth.AuthViewModelFactory
import com.payroll.mobile.feature.auth.PayrollAuthApp
import com.payroll.mobile.feature.billing.BillingRoute
import com.payroll.mobile.feature.billing.BillingViewModel
import com.payroll.mobile.feature.billing.BillingViewModelFactory
import com.payroll.mobile.feature.chat.ChatRoute
import com.payroll.mobile.feature.chat.ChatViewModel
import com.payroll.mobile.feature.chat.ChatViewModelFactory
import com.payroll.mobile.feature.payroll.PayrollRoute
import com.payroll.mobile.feature.payroll.PayrollSection
import com.payroll.mobile.feature.payroll.PayrollViewModel
import com.payroll.mobile.feature.payroll.PayrollViewModelFactory
import com.payroll.mobile.feature.selfservice.SelfServiceRoute
import com.payroll.mobile.feature.selfservice.SelfServiceViewModel
import com.payroll.mobile.feature.selfservice.SelfServiceViewModelFactory
import com.payroll.mobile.feature.settings.SettingsRepository
import com.payroll.mobile.feature.settings.SettingsRoute
import com.payroll.mobile.feature.settings.SettingsViewModel
import com.payroll.mobile.feature.settings.SettingsViewModelFactory
import com.payroll.mobile.feature.setup.SetupRoute
import com.payroll.mobile.feature.setup.SetupViewModel
import com.payroll.mobile.feature.setup.SetupViewModelFactory
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

class MainActivity : ComponentActivity() {
    private val incomingDeepLink = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        incomingDeepLink.value = readDeepLink(intent)
        val container = application as PayrollApplication
        setContent {
            val initialLanguage = remember {
                AppLanguage.fromCode(
                    container.settingsStore.getString(SettingsRepository.KEY_LANGUAGE),
                )
            }
            var appLanguage by remember { mutableStateOf(initialLanguage) }
            ProvidePayrollLanguage(appLanguage) {
                PayrollTheme {
                    val authViewModel: AuthViewModel = viewModel(
                        factory = AuthViewModelFactory(
                            repository = container.authRepository,
                            sessionState = container.sessionState,
                            versionCode = BuildConfig.VERSION_CODE,
                        ),
                    )
                    PayrollAuthApp(authViewModel) { user, sharedDevice, _, onSignOut ->
                        val strings = LocalPayrollStrings.current
                        val chatViewModel: ChatViewModel = viewModel(
                            key = "chat-${user.id}",
                            factory = ChatViewModelFactory(
                                repository = container.chatRepository,
                                pendingStore = container.pendingActionStore,
                                threadId = "user-${user.id}",
                                sharedDevice = sharedDevice,
                            ),
                        )
                        val attendanceRepository = remember(user.id) {
                            container.attendanceRepository(user.id)
                        }
                        val attendanceViewModel: AttendanceViewModel = viewModel(
                            key = "attendance-${user.id}",
                            factory = AttendanceViewModelFactory(
                                repository = attendanceRepository,
                                scheduler = container.attendanceScheduler,
                                ownerUserId = user.id,
                                isOnline = container::isNetworkOnline,
                            ),
                        )
                        val signOutGuard = remember(user.id) {
                            AttendanceSignOutGuard(
                                ownerUserId = user.id,
                                localStore = container.attendanceLocalStore,
                                sync = { attendanceRepository.syncAll() },
                                cancelWork = { container.attendanceScheduler.cancel(user.id) },
                            )
                        }
                        val scope = rememberCoroutineScope()
                        val chatState by chatViewModel.uiState.collectAsState()
                        val setupCapabilities = chatState.manifest?.capabilities.orEmpty()
                        val setupCapabilityKey = remember(setupCapabilities) {
                            setupCapabilities.sorted().joinToString(",")
                        }
                        val setupViewModel: SetupViewModel = viewModel(
                            key = "setup-${user.id}-$setupCapabilityKey",
                            factory = SetupViewModelFactory(
                                repository = container.setupRepository(
                                    user.role,
                                    setupCapabilities,
                                ),
                            ),
                        )
                        val payrollViewModel: PayrollViewModel = viewModel(
                            key = "payroll-${user.id}-$setupCapabilityKey",
                            factory = PayrollViewModelFactory(
                                repository = container.payrollRepository(
                                    user.role,
                                    setupCapabilities,
                                ),
                            ),
                        )
                        val billingViewModel: BillingViewModel = viewModel(
                            key = "billing-${user.id}-$setupCapabilityKey",
                            factory = BillingViewModelFactory(
                                repository = container.billingRepository(
                                    user.role,
                                    setupCapabilities,
                                ),
                            ),
                        )
                        val selfServiceViewModel: SelfServiceViewModel = viewModel(
                            key = "selfservice-${user.id}-$setupCapabilityKey",
                            factory = SelfServiceViewModelFactory(
                                repository = container.selfServiceRepository(
                                    user.role,
                                    setupCapabilities,
                                ),
                                actorId = user.id,
                            ),
                        )
                        val activityViewModel: ActivityViewModel = viewModel(
                            key = "activity-${user.id}-$setupCapabilityKey",
                            factory = ActivityViewModelFactory(
                                repository = container.activityRepository(
                                    user.role,
                                    setupCapabilities,
                                ),
                            ),
                        )
                        val settingsViewModel: SettingsViewModel = viewModel(
                            key = "settings-${user.id}",
                            factory = SettingsViewModelFactory(
                                repository = container.settingsRepository(),
                            ),
                        )
                        val activityState by activityViewModel.uiState.collectAsState()
                        val notificationPermissionLauncher = rememberLauncherForActivityResult(
                            contract = ActivityResultContracts.RequestPermission(),
                        ) { }
                        LaunchedEffect(user.id) {
                            if (
                                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                                ContextCompat.checkSelfPermission(
                                    this@MainActivity,
                                    Manifest.permission.POST_NOTIFICATIONS,
                                ) != PackageManager.PERMISSION_GRANTED
                            ) {
                                notificationPermissionLauncher.launch(
                                    Manifest.permission.POST_NOTIFICATIONS,
                                )
                            }
                        }
                        var registeredPushSession by remember(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        LaunchedEffect(user.id, setupCapabilityKey) {
                            if (
                                chatState.manifest != null &&
                                registeredPushSession != setupCapabilityKey
                            ) {
                                registeredPushSession = setupCapabilityKey
                                runCatching { container.pushTokenManager.register() }
                            }
                        }

                        var showAttendance by rememberSaveable(user.id) {
                            mutableStateOf(false)
                        }
                        var setupTool by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var payrollTool by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var payrollSection by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var billingTool by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var selfServiceTool by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var selfServiceRequestId by rememberSaveable(user.id) {
                            mutableStateOf<String?>(null)
                        }
                        var showActivity by rememberSaveable(user.id) {
                            mutableStateOf(false)
                        }
                        var showNotifications by rememberSaveable(user.id) {
                            mutableStateOf(false)
                        }
                        var showSettings by rememberSaveable(user.id) {
                            mutableStateOf(false)
                        }
                        var showDeepLinkDenied by remember(user.id) {
                            mutableStateOf(false)
                        }
                        var blockedSignOut by remember(user.id) {
                            mutableStateOf<SignOutDecision.Blocked?>(null)
                        }
                        var signOutBusy by remember(user.id) { mutableStateOf(false) }
                        var signOutError by remember(user.id) { mutableStateOf<String?>(null) }

                        fun resetScreens() {
                            showAttendance = false
                            setupTool = null
                            payrollTool = null
                            payrollSection = null
                            billingTool = null
                            selfServiceTool = null
                            selfServiceRequestId = null
                            showActivity = false
                            showNotifications = false
                            showSettings = false
                        }

                        fun openDestination(destination: DeepLinkDestination) {
                            resetScreens()
                            when (destination) {
                                DeepLinkDestination.ActivityFeed -> showActivity = true
                                DeepLinkDestination.Notifications -> showNotifications = true
                                DeepLinkDestination.Settings -> showSettings = true
                                DeepLinkDestination.Attendance -> showAttendance = true
                                is DeepLinkDestination.RequestDetail -> {
                                    selfServiceTool = "approve_requests"
                                    selfServiceRequestId = destination.requestId
                                }
                                is DeepLinkDestination.SelfService -> {
                                    selfServiceTool = destination.toolId
                                }
                                is DeepLinkDestination.Payroll -> {
                                    payrollSection = destination.section
                                }
                                is DeepLinkDestination.Billing -> {
                                    billingTool = destination.toolId
                                }
                                is DeepLinkDestination.Setup -> {
                                    setupTool = destination.toolId
                                }
                            }
                        }

                        fun handleDeepLink(rawLink: String?) {
                            if (rawLink.isNullOrBlank()) return
                            val decision = DeepLinkRouter(
                                role = user.role,
                                capabilities = setupCapabilities,
                            ).route(rawLink)
                            when (decision) {
                                is DeepLinkDecision.Allowed -> {
                                    openDestination(decision.destination)
                                }
                                is DeepLinkDecision.Denied -> {
                                    showDeepLinkDenied = true
                                }
                            }
                        }

                        LaunchedEffect(
                            incomingDeepLink.value,
                            chatState.manifest,
                            setupCapabilityKey,
                            user.id,
                        ) {
                            val link = incomingDeepLink.value
                            if (!link.isNullOrBlank() && chatState.manifest != null) {
                                incomingDeepLink.value = null
                                handleDeepLink(link)
                            }
                        }

                        suspend fun completeSignOut() {
                            val unregisterFinished = withTimeoutOrNull(5_000) {
                                runCatching { container.pushTokenManager.unregister() }
                                true
                            } ?: false
                            if (!unregisterFinished) {
                                runCatching { container.pushTokenProvider.deleteToken() }
                            }
                            container.activityLocalStore.clear()
                            settingsViewModel.onSignedOut()
                            activityViewModel.onSignedOut()
                            resetScreens()
                            showDeepLinkDenied = false
                            blockedSignOut = null
                            signOutError = null
                            appLanguage = AppLanguage.EN
                            payrollViewModel.signOut()
                            billingViewModel.signOut()
                            selfServiceViewModel.signOut()
                            container.pendingActionStore.clear("user-${user.id}")
                            onSignOut()
                        }

                        fun requestSignOut() {
                            if (signOutBusy) return
                            scope.launch {
                                signOutBusy = true
                                when (val decision = signOutGuard.attemptSignOut()) {
                                    SignOutDecision.Allowed -> completeSignOut()
                                    is SignOutDecision.Blocked -> {
                                        blockedSignOut = decision
                                        signOutError = null
                                    }
                                }
                                signOutBusy = false
                            }
                        }

                        if (showActivity) {
                            ActivityRoute(
                                viewModel = activityViewModel,
                                onBack = { showActivity = false },
                                onOpenDeepLink = { link -> handleDeepLink(link) },
                            )
                        } else if (showNotifications) {
                            NotificationsRoute(
                                viewModel = activityViewModel,
                                onBack = { showNotifications = false },
                                onOpenDeepLink = { link -> handleDeepLink(link) },
                            )
                        } else if (showSettings) {
                            SettingsRoute(
                                viewModel = settingsViewModel,
                                policyVersion = chatState.policyVersion,
                                onBack = { showSettings = false },
                                onSignOut = { requestSignOut() },
                                onLanguageSaved = { language -> appLanguage = language },
                            )
                        } else if (showAttendance) {
                            AttendanceRoute(
                                viewModel = attendanceViewModel,
                                onBack = { showAttendance = false },
                            )
                        } else if (setupTool != null) {
                            SetupRoute(
                                viewModel = setupViewModel,
                                toolId = setupTool,
                                onBack = { setupTool = null },
                            )
                        } else if (payrollTool != null || payrollSection != null) {
                            PayrollRoute(
                                viewModel = payrollViewModel,
                                toolId = payrollTool,
                                initialSection = payrollSection?.let { name ->
                                    runCatching { PayrollSection.valueOf(name) }.getOrNull()
                                },
                                onBack = {
                                    payrollTool = null
                                    payrollSection = null
                                },
                            )
                        } else if (billingTool != null) {
                            BillingRoute(
                                viewModel = billingViewModel,
                                toolId = billingTool,
                                onBack = { billingTool = null },
                            )
                        } else if (selfServiceTool != null) {
                            SelfServiceRoute(
                                viewModel = selfServiceViewModel,
                                toolId = selfServiceTool,
                                openRequestId = selfServiceRequestId,
                                user = user,
                                onBack = {
                                    selfServiceTool = null
                                    selfServiceRequestId = null
                                },
                                onOpenPayslip = {
                                    resetScreens()
                                    payrollSection = PayrollSection.MY_PAYSLIP.name
                                },
                                onOpenAdvances = {
                                    resetScreens()
                                    payrollSection = PayrollSection.MY_ADVANCES.name
                                },
                            )
                        } else {
                            ChatRoute(
                                viewModel = chatViewModel,
                                user = user,
                                onSignOut = { requestSignOut() },
                                onOpenAttendance = {
                                    resetScreens()
                                    showAttendance = true
                                },
                                onOpenSetup = {
                                    resetScreens()
                                    setupTool = it
                                },
                                onOpenPayroll = {
                                    resetScreens()
                                    payrollTool = it
                                },
                                onOpenBilling = {
                                    resetScreens()
                                    billingTool = it
                                },
                                onOpenSelfService = {
                                    resetScreens()
                                    selfServiceTool = it
                                },
                                onOpenActivity = {
                                    resetScreens()
                                    showActivity = true
                                },
                                onOpenNotifications = {
                                    resetScreens()
                                    showNotifications = true
                                },
                                onOpenSettings = {
                                    resetScreens()
                                    showSettings = true
                                },
                                unreadNotifications = activityState.unreadCount,
                            )
                        }

                        if (showDeepLinkDenied) {
                            AlertDialog(
                                onDismissRequest = { showDeepLinkDenied = false },
                                title = {
                                    Text(
                                        text = strings.notifications,
                                        modifier = Modifier.payrollTalkBack(
                                            strings.notifications,
                                            heading = true,
                                        ),
                                    )
                                },
                                text = {
                                    Text(
                                        text = strings.deepLinkDenied,
                                        modifier = Modifier.payrollTalkBack(
                                            strings.deepLinkDenied,
                                            liveStatus = true,
                                        ),
                                    )
                                },
                                confirmButton = {
                                    TextButton(
                                        onClick = { showDeepLinkDenied = false },
                                        modifier = Modifier
                                            .payrollButtonTarget()
                                            .payrollTalkBack(strings.close),
                                    ) {
                                        Text(strings.close)
                                    }
                                },
                            )
                        }

                        blockedSignOut?.let { blocked ->
                            AlertDialog(
                                onDismissRequest = {
                                    if (!signOutBusy) {
                                        blockedSignOut = null
                                        signOutError = null
                                    }
                                },
                                title = {
                                    Text(
                                        text = strings.unsentAttendance,
                                        modifier = Modifier.payrollTalkBack(
                                            strings.unsentAttendance,
                                            heading = true,
                                        ),
                                    )
                                },
                                text = {
                                    Text(
                                        text = "${blocked.unsentCount} " +
                                            "${strings.unsentAttendanceBody}" +
                                            (signOutError?.let { "\n$it" } ?: ""),
                                        modifier = Modifier.payrollTalkBack(
                                            strings.unsentAttendanceBody,
                                            liveStatus = true,
                                        ),
                                    )
                                },
                                confirmButton = {
                                    Button(
                                        onClick = {
                                            if (signOutBusy) return@Button
                                            scope.launch {
                                                signOutBusy = true
                                                when (
                                                    val decision = signOutGuard.sendNow()
                                                ) {
                                                    SignOutDecision.Allowed ->
                                                        completeSignOut()
                                                    is SignOutDecision.Blocked -> {
                                                        blockedSignOut = decision
                                                        signOutError = strings.stillNotSent
                                                    }
                                                }
                                                signOutBusy = false
                                            }
                                        },
                                        enabled = !signOutBusy,
                                        modifier = Modifier
                                            .payrollButtonTarget()
                                            .payrollTalkBack(strings.sendNow),
                                    ) {
                                        Text(strings.sendNow)
                                    }
                                },
                                dismissButton = {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        TextButton(
                                            onClick = {
                                                if (signOutBusy) return@TextButton
                                                scope.launch {
                                                    signOutBusy = true
                                                    when (signOutGuard.discard()) {
                                                        SignOutDecision.Allowed ->
                                                            completeSignOut()
                                                        is SignOutDecision.Blocked -> Unit
                                                    }
                                                    signOutBusy = false
                                                }
                                            },
                                            enabled = !signOutBusy,
                                            modifier = Modifier
                                                .payrollButtonTarget()
                                                .payrollTalkBack(strings.discard),
                                        ) {
                                            Text(strings.discard)
                                        }
                                        TextButton(
                                            onClick = {
                                                if (!signOutBusy) {
                                                    blockedSignOut = null
                                                    signOutError = null
                                                }
                                            },
                                            enabled = !signOutBusy,
                                            modifier = Modifier
                                                .payrollButtonTarget()
                                                .payrollTalkBack(strings.cancel),
                                        ) {
                                            Text(strings.cancel)
                                        }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        incomingDeepLink.value = readDeepLink(intent)
    }

    private fun readDeepLink(intent: Intent?): String? =
        intent?.getStringExtra(PushNotifications.EXTRA_DEEP_LINK)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
}
