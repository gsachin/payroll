package com.payroll.mobile.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollBottomTabs
import com.payroll.mobile.designsystem.PayrollTab
import com.payroll.mobile.designsystem.PayrollTheme
import com.payroll.mobile.designsystem.ProvidePayrollLanguage
import com.payroll.mobile.designsystem.activityTab
import com.payroll.mobile.designsystem.chatsTab
import com.payroll.mobile.designsystem.meTab
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollSafeArea
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.designsystem.toolsTab
import com.payroll.mobile.feature.activity.ActivityRoute
import com.payroll.mobile.feature.activity.ActivityViewModel
import com.payroll.mobile.feature.activity.ActivityViewModelFactory
import com.payroll.mobile.feature.activity.DeepLinkDecision
import com.payroll.mobile.feature.activity.DeepLinkDestination
import com.payroll.mobile.feature.activity.DeepLinkRouter
import com.payroll.mobile.feature.activity.NotificationsRoute
import com.payroll.mobile.feature.attendance.AttendanceReportRoute
import com.payroll.mobile.feature.attendance.AttendanceReportViewModel
import com.payroll.mobile.feature.attendance.AttendanceReportViewModelFactory
import com.payroll.mobile.feature.attendance.AttendanceRoute
import com.payroll.mobile.feature.attendance.AttendanceSignOutGuard
import com.payroll.mobile.feature.attendance.AttendanceViewModel
import com.payroll.mobile.feature.attendance.AttendanceViewModelFactory
import com.payroll.mobile.feature.attendance.CorrectDayRoute
import com.payroll.mobile.feature.attendance.CorrectDayViewModel
import com.payroll.mobile.feature.attendance.CorrectDayViewModelFactory
import com.payroll.mobile.feature.attendance.OverviewRoute
import com.payroll.mobile.feature.attendance.OverviewViewModel
import com.payroll.mobile.feature.attendance.OverviewViewModelFactory
import com.payroll.mobile.feature.attendance.SignOutDecision
import com.payroll.mobile.feature.auth.AuthViewModel
import com.payroll.mobile.feature.auth.AuthViewModelFactory
import com.payroll.mobile.feature.auth.PayrollAuthApp
import com.payroll.mobile.feature.billing.BillingRoute
import com.payroll.mobile.feature.billing.BillingViewModel
import com.payroll.mobile.feature.billing.BillingViewModelFactory
import com.payroll.mobile.feature.chat.AndroidBiometricStepUpGateway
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

private const val ROUTE_CHATS = "chats"
private const val ROUTE_ACTIVITY = "activity"
private const val ROUTE_TOOLS = "tools"
private const val ROUTE_ME = "me"
private const val ROUTE_ATTENDANCE = "attendance"
private const val ROUTE_OVERVIEW = "overview"
private const val ROUTE_ATTENDANCE_REPORT = "attendance_report"
private const val ROUTE_CORRECT_DAY = "correct_day?locked={locked}"
private const val ROUTE_SETUP = "setup?toolId={toolId}"
private const val ROUTE_PAYROLL = "payroll?toolId={toolId}&section={section}"
private const val ROUTE_BILLING = "billing?toolId={toolId}"
private const val ROUTE_SELF_SERVICE = "selfservice?toolId={toolId}&requestId={requestId}"
private const val ROUTE_SETTINGS = "settings"
private const val ROUTE_NOTIFICATIONS = "notifications"

private val TOP_LEVEL_ROUTES = setOf(ROUTE_CHATS, ROUTE_ACTIVITY, ROUTE_TOOLS, ROUTE_ME)

class MainActivity : FragmentActivity() {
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
                        val biometricGateway = remember {
                            AndroidBiometricStepUpGateway(
                                activity = this@MainActivity,
                                repository = container.chatRepository,
                            )
                        }
                        val chatViewModel: ChatViewModel = viewModel(
                            key = "chat-${user.id}",
                            factory = ChatViewModelFactory(
                                repository = container.chatRepository,
                                pendingStore = container.pendingActionStore,
                                threadId = "user-${user.id}",
                                sharedDevice = sharedDevice,
                                role = user.role,
                                biometricGateway = biometricGateway,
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
                        val canViewOverview = user.role in setOf(
                            "SUPER_ADMIN",
                            "ADMIN",
                            "VIEWER",
                        ) && "overview.view" in setupCapabilities
                        val canViewReport = user.role in setOf(
                            "SUPER_ADMIN",
                            "ADMIN",
                            "SUPERVISOR",
                            "VIEWER",
                        ) && (
                            "attendance.mark" in setupCapabilities ||
                                "overview.view" in setupCapabilities
                            )
                        val canCorrectDay = user.role in setOf(
                            "SUPER_ADMIN",
                            "ADMIN",
                            "SUPERVISOR",
                        ) && (
                            "attendance.correct_pre_lock" in setupCapabilities ||
                                "attendance.correct_post_lock" in setupCapabilities
                            )
                        val overviewViewModel: OverviewViewModel = viewModel(
                            key = "overview-${user.id}-$setupCapabilityKey",
                            factory = OverviewViewModelFactory(
                                remote = container.reportRemote,
                                canView = canViewOverview,
                            ),
                        )
                        val reportViewModel: AttendanceReportViewModel = viewModel(
                            key = "report-${user.id}-$setupCapabilityKey",
                            factory = AttendanceReportViewModelFactory(
                                remote = container.reportRemote,
                                canView = canViewReport,
                                canExport = canViewReport,
                            ),
                        )
                        val correctDayViewModel: CorrectDayViewModel = viewModel(
                            key = "correct-${user.id}-$setupCapabilityKey",
                            factory = CorrectDayViewModelFactory(
                                remote = container.reportRemote,
                                canCorrect = canCorrectDay,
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

                        val pendingExecutor = remember(user.id, setupCapabilityKey) {
                            container.pendingActionExecutor(user.role, setupCapabilities)
                        }
                        val navController = rememberNavController()
                        val backStackEntry by navController.currentBackStackEntryAsState()
                        val currentRoute = backStackEntry?.destination?.route
                        var showDeepLinkDenied by remember(user.id) {
                            mutableStateOf(false)
                        }
                        var blockedSignOut by remember(user.id) {
                            mutableStateOf<SignOutDecision.Blocked?>(null)
                        }
                        var signOutBusy by remember(user.id) { mutableStateOf(false) }
                        var signOutError by remember(user.id) { mutableStateOf<String?>(null) }

                        fun navigateTop(route: String) {
                            navController.navigate(route) {
                                popUpTo(navController.graph.findStartDestination().id) {
                                    saveState = true
                                }
                                launchSingleTop = true
                                restoreState = true
                            }
                        }

                        fun openTool(toolId: String) {
                            val route = when (toolId) {
                                "overview" -> ROUTE_OVERVIEW
                                "mark_attendance" -> ROUTE_ATTENDANCE
                                "attendance_report" -> ROUTE_ATTENDANCE_REPORT
                                "correct_day" -> "correct_day?locked=false"
                                "correct_locked_day" -> "correct_day?locked=true"
                                "settings", "reset_pin" -> ROUTE_SETTINGS
                                "find_person",
                                "people_setup",
                                "import_people",
                                "add_person",
                                "archive_user",
                                "organisation",
                                "add_client",
                                "add_project",
                                "job_role",
                                "assign_people",
                                -> "setup?toolId=$toolId"
                                "payroll_summary",
                                "mark_salary_paid",
                                "advances",
                                "my_payslip",
                                "my_advances",
                                "give_advance",
                                "settlement",
                                "exit_person",
                                "finalise_settlement",
                                "pay_settlement",
                                "lock_pay_run",
                                "void_pay_run",
                                "pay_line",
                                "reverse_pay_line",
                                "create_adjustment",
                                "adjust_advance",
                                -> "payroll?toolId=$toolId&section="
                                "invoices",
                                "create_invoice",
                                "record_payment",
                                -> "billing?toolId=$toolId"
                                "apply_leave",
                                "claim_expense",
                                "pay_question",
                                "ask_admin",
                                "send_timesheet",
                                "my_details",
                                "my_attendance",
                                "approve_requests",
                                -> "selfservice?toolId=$toolId&requestId="
                                else -> null
                            }
                            if (route != null) {
                                navController.navigate(route)
                            }
                        }

                        fun openDestination(destination: DeepLinkDestination, rawLink: String) {
                            when (destination) {
                                DeepLinkDestination.ActivityFeed ->
                                    navigateTop(ROUTE_ACTIVITY)
                                DeepLinkDestination.Notifications ->
                                    navController.navigate(ROUTE_NOTIFICATIONS)
                                DeepLinkDestination.Settings ->
                                    navController.navigate(ROUTE_SETTINGS)
                                DeepLinkDestination.Attendance -> {
                                    if (rawLink.trimEnd('/').endsWith("/report")) {
                                        navController.navigate(ROUTE_ATTENDANCE_REPORT)
                                    } else {
                                        navController.navigate(ROUTE_ATTENDANCE)
                                    }
                                }
                                is DeepLinkDestination.RequestDetail -> {
                                    navController.navigate(
                                        "selfservice?toolId=approve_requests" +
                                            "&requestId=${destination.requestId}",
                                    )
                                }
                                is DeepLinkDestination.SelfService ->
                                    openTool(destination.toolId)
                                is DeepLinkDestination.Payroll -> {
                                    navController.navigate(
                                        "payroll?toolId=&section=${destination.section}",
                                    )
                                }
                                is DeepLinkDestination.Billing ->
                                    openTool(destination.toolId)
                                is DeepLinkDestination.Setup ->
                                    openTool(destination.toolId)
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
                                    openDestination(decision.destination, rawLink)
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
                            runCatching {
                                navController.navigate(ROUTE_CHATS) {
                                    popUpTo(0) { inclusive = true }
                                }
                            }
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

                        Scaffold(
                            modifier = Modifier
                                .fillMaxSize()
                                .payrollSafeArea(),
                            contentWindowInsets = WindowInsets(0, 0, 0, 0),
                            bottomBar = {
                                val selectedTab = when (currentRoute) {
                                    ROUTE_ACTIVITY -> PayrollTab.ACTIVITY
                                    ROUTE_TOOLS -> PayrollTab.TOOLS
                                    ROUTE_ME -> PayrollTab.ME
                                    else -> PayrollTab.CHATS
                                }
                                PayrollBottomTabs(
                                    selected = selectedTab,
                                    onSelect = { tab ->
                                        navigateTop(
                                            when (tab) {
                                                PayrollTab.CHATS -> ROUTE_CHATS
                                                PayrollTab.ACTIVITY -> ROUTE_ACTIVITY
                                                PayrollTab.TOOLS -> ROUTE_TOOLS
                                                PayrollTab.ME -> ROUTE_ME
                                            },
                                        )
                                    },
                                )
                            },
                        ) { innerPadding ->
                            NavHost(
                                navController = navController,
                                startDestination = ROUTE_CHATS,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(innerPadding),
                            ) {
                                composable(ROUTE_CHATS) {
                                    ChatRoute(
                                        viewModel = chatViewModel,
                                        user = user,
                                        onSignOut = { requestSignOut() },
                                        executor = pendingExecutor,
                                        onOpenAttendance = {
                                            navController.navigate(ROUTE_ATTENDANCE)
                                        },
                                        onOpenOverview = {
                                            navController.navigate(ROUTE_OVERVIEW)
                                        },
                                        onOpenAttendanceReport = {
                                            navController.navigate(ROUTE_ATTENDANCE_REPORT)
                                        },
                                        onOpenCorrectDay = { locked ->
                                            navController.navigate(
                                                "correct_day?locked=$locked",
                                            )
                                        },
                                        onOpenSetup = { openTool(it) },
                                        onOpenPayroll = { openTool(it) },
                                        onOpenBilling = { openTool(it) },
                                        onOpenSelfService = { openTool(it) },
                                        onOpenActivity = {
                                            navigateTop(ROUTE_ACTIVITY)
                                        },
                                        onOpenNotifications = {
                                            navController.navigate(ROUTE_NOTIFICATIONS)
                                        },
                                        onOpenSettings = {
                                            navController.navigate(ROUTE_SETTINGS)
                                        },
                                        unreadNotifications = activityState.unreadCount,
                                    )
                                }
                                composable(ROUTE_ACTIVITY) {
                                    ActivityRoute(
                                        viewModel = activityViewModel,
                                        onBack = { navigateTop(ROUTE_CHATS) },
                                        onOpenDeepLink = { handleDeepLink(it) },
                                    )
                                }
                                composable(ROUTE_TOOLS) {
                                    ToolsTabScreen(
                                        groups = chatState.toolGroups,
                                        onToolSelected = { openTool(it) },
                                    )
                                }
                                composable(ROUTE_ME) {
                                    SettingsRoute(
                                        viewModel = settingsViewModel,
                                        policyVersion = chatState.policyVersion,
                                        user = user,
                                        showBack = false,
                                        onBack = { navigateTop(ROUTE_CHATS) },
                                        onSignOut = { requestSignOut() },
                                        onLanguageSaved = { language ->
                                            appLanguage = language
                                        },
                                    )
                                }
                                composable(ROUTE_SETTINGS) {
                                    SettingsRoute(
                                        viewModel = settingsViewModel,
                                        policyVersion = chatState.policyVersion,
                                        user = user,
                                        onBack = { navController.popBackStack() },
                                        onSignOut = { requestSignOut() },
                                        onLanguageSaved = { language ->
                                            appLanguage = language
                                        },
                                    )
                                }
                                composable(ROUTE_NOTIFICATIONS) {
                                    NotificationsRoute(
                                        viewModel = activityViewModel,
                                        onBack = { navController.popBackStack() },
                                        onOpenDeepLink = { handleDeepLink(it) },
                                    )
                                }
                                composable(ROUTE_ATTENDANCE) {
                                    AttendanceRoute(
                                        viewModel = attendanceViewModel,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(ROUTE_OVERVIEW) {
                                    OverviewRoute(
                                        viewModel = overviewViewModel,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(ROUTE_ATTENDANCE_REPORT) {
                                    AttendanceReportRoute(
                                        viewModel = reportViewModel,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(
                                    route = ROUTE_CORRECT_DAY,
                                    arguments = listOf(
                                        navArgument("locked") {
                                            type = NavType.BoolType
                                            defaultValue = false
                                        },
                                    ),
                                ) { entry ->
                                    val locked = entry.arguments?.getBoolean("locked") ?: false
                                    LaunchedEffect(locked) {
                                        correctDayViewModel.setLocked(locked)
                                    }
                                    CorrectDayRoute(
                                        viewModel = correctDayViewModel,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(
                                    route = ROUTE_SETUP,
                                    arguments = listOf(
                                        navArgument("toolId") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                    ),
                                ) { entry ->
                                    val toolId = entry.arguments
                                        ?.getString("toolId")
                                        ?.takeIf { it.isNotBlank() }
                                    SetupRoute(
                                        viewModel = setupViewModel,
                                        toolId = toolId,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(
                                    route = ROUTE_PAYROLL,
                                    arguments = listOf(
                                        navArgument("toolId") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                        navArgument("section") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                    ),
                                ) { entry ->
                                    val toolId = entry.arguments
                                        ?.getString("toolId")
                                        ?.takeIf { it.isNotBlank() }
                                    val section = entry.arguments
                                        ?.getString("section")
                                        ?.takeIf { it.isNotBlank() }
                                        ?.let { name ->
                                            runCatching {
                                                PayrollSection.valueOf(name)
                                            }.getOrNull()
                                        }
                                    PayrollRoute(
                                        viewModel = payrollViewModel,
                                        toolId = toolId,
                                        initialSection = section,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(
                                    route = ROUTE_BILLING,
                                    arguments = listOf(
                                        navArgument("toolId") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                    ),
                                ) { entry ->
                                    val toolId = entry.arguments
                                        ?.getString("toolId")
                                        ?.takeIf { it.isNotBlank() }
                                    BillingRoute(
                                        viewModel = billingViewModel,
                                        toolId = toolId,
                                        onBack = { navController.popBackStack() },
                                    )
                                }
                                composable(
                                    route = ROUTE_SELF_SERVICE,
                                    arguments = listOf(
                                        navArgument("toolId") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                        navArgument("requestId") {
                                            type = NavType.StringType
                                            defaultValue = ""
                                        },
                                    ),
                                ) { entry ->
                                    val toolId = entry.arguments
                                        ?.getString("toolId")
                                        ?.takeIf { it.isNotBlank() }
                                    val requestId = entry.arguments
                                        ?.getString("requestId")
                                        ?.takeIf { it.isNotBlank() }
                                    SelfServiceRoute(
                                        viewModel = selfServiceViewModel,
                                        toolId = toolId,
                                        openRequestId = requestId,
                                        user = user,
                                        onBack = { navController.popBackStack() },
                                        onOpenPayslip = {
                                            navController.navigate(
                                                "payroll?toolId=my_payslip&section=",
                                            )
                                        },
                                        onOpenAdvances = {
                                            navController.navigate(
                                                "payroll?toolId=my_advances&section=",
                                            )
                                        },
                                    )
                                }
                            }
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
