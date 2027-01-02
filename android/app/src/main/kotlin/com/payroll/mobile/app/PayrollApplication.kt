package com.payroll.mobile.app

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.payroll.mobile.database.PayrollDatabase
import com.payroll.mobile.feature.activity.ActivityLocalStore
import com.payroll.mobile.feature.activity.ActivityRepository
import com.payroll.mobile.feature.activity.NetworkActivityRemote
import com.payroll.mobile.feature.activity.PushTokenManager
import com.payroll.mobile.feature.attendance.AttendanceLocalStore
import com.payroll.mobile.feature.attendance.AttendanceRepository
import com.payroll.mobile.feature.attendance.AttendanceSyncHost
import com.payroll.mobile.feature.attendance.AttendanceSyncOutcome
import com.payroll.mobile.feature.attendance.AttendanceSyncScheduler
import com.payroll.mobile.feature.attendance.NetworkAttendanceRemote
import com.payroll.mobile.feature.attendance.NetworkReportRemote
import com.payroll.mobile.feature.attendance.ReportRemote
import com.payroll.mobile.feature.attendance.RoomAttendanceLocalStore
import com.payroll.mobile.feature.attendance.WorkManagerAttendanceScheduler
import com.payroll.mobile.feature.auth.AuthRepository
import com.payroll.mobile.feature.auth.SessionState
import com.payroll.mobile.feature.billing.BillingAccess
import com.payroll.mobile.feature.billing.BillingRepository
import com.payroll.mobile.feature.billing.NetworkBillingRemote
import com.payroll.mobile.feature.chat.ChatRepository
import com.payroll.mobile.feature.chat.PendingActionExecutor
import com.payroll.mobile.feature.chat.PendingActionStore
import com.payroll.mobile.feature.payroll.NetworkPayrollRemote
import com.payroll.mobile.feature.payroll.PayrollAccess
import com.payroll.mobile.feature.payroll.PayrollRepository
import com.payroll.mobile.feature.selfservice.NetworkSelfServiceRemote
import com.payroll.mobile.feature.selfservice.SelfServiceAccess
import com.payroll.mobile.feature.selfservice.SelfServiceRepository
import com.payroll.mobile.feature.setup.NetworkSetupRemote
import com.payroll.mobile.feature.setup.SetupAccess
import com.payroll.mobile.feature.settings.NetworkSettingsRemote
import com.payroll.mobile.feature.settings.SettingsRepository
import com.payroll.mobile.feature.setup.SetupRepository
import com.payroll.mobile.network.ApiBaseUrl
import com.payroll.mobile.network.ApiClientFactory
import com.payroll.mobile.network.TokenStorage
import com.payroll.mobile.security.AndroidTokenStore
import com.payroll.mobile.security.SharedPreferencesKeyValueStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class PayrollApplication : Application(), AttendanceSyncHost {
    val sessionState = SessionState()

    val tokenStorage: TokenStorage by lazy {
        AndroidTokenStore.create(this)
    }

    private val networkStore by lazy {
        SharedPreferencesKeyValueStore(this, "payroll_network")
    }

    private val apiClient by lazy {
        val savedBaseUrl = networkStore.getString(AuthRepository.KEY_BASE_URL)
            ?.let(ApiBaseUrl::normalize)
        ApiClientFactory.create(
            baseUrl = savedBaseUrl ?: BuildConfig.API_BASE_URL,
            tokenStorage = tokenStorage,
            onSignedOut = { sessionState.invalidate() },
        )
    }

    val authRepository: AuthRepository by lazy {
        AuthRepository(apiClient, tokenStorage, networkStore)
    }

    val chatRepository: ChatRepository by lazy {
        ChatRepository(apiClient)
    }

    val pendingActionStore: PendingActionStore by lazy {
        PendingActionStore(
            SharedPreferencesKeyValueStore(this, "payroll_chat_state"),
        )
    }

    val reportRemote: ReportRemote by lazy {
        NetworkReportRemote(apiClient)
    }

    val settingsStore by lazy {
        SharedPreferencesKeyValueStore(this, "payroll_settings")
    }

    val activityLocalStore by lazy {
        ActivityLocalStore(
            SharedPreferencesKeyValueStore(this, "payroll_activity_state"),
        )
    }

    private val applicationScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val pushTokenProvider by lazy {
        FcmPushTokenProvider(this)
    }

    val pushTokenManager by lazy {
        PushTokenManager(
            remote = NetworkActivityRemote(apiClient),
            localStore = activityLocalStore,
            provider = pushTokenProvider,
        )
    }

    override fun onCreate() {
        super.onCreate()
        PushNotifications.ensureChannel(this)
        val applicationId = BuildConfig.FCM_APPLICATION_ID
        val apiKey = BuildConfig.FCM_API_KEY
        val projectId = BuildConfig.FCM_PROJECT_ID
        val senderId = BuildConfig.FCM_SENDER_ID
        if (
            listOf(applicationId, apiKey, projectId, senderId).all { it.isNotBlank() } &&
            FirebaseApp.getApps(this).isEmpty()
        ) {
            val options = FirebaseOptions.Builder()
                .setApplicationId(applicationId)
                .setApiKey(apiKey)
                .setProjectId(projectId)
                .setGcmSenderId(senderId)
                .build()
            FirebaseApp.initializeApp(this, options)
        }
    }

    fun onPushTokenRefreshed(token: String) {
        activityLocalStore.savePendingPushToken(token)
        if (tokenStorage.loadTokens() == null) return
        applicationScope.launch {
            runCatching { pushTokenManager.register() }
        }
    }

    private val payrollDatabase by lazy {
        PayrollDatabase.create(this)
    }

    val attendanceLocalStore: AttendanceLocalStore by lazy {
        RoomAttendanceLocalStore(payrollDatabase)
    }

    val attendanceScheduler: AttendanceSyncScheduler by lazy {
        WorkManagerAttendanceScheduler(this)
    }

    fun attendanceRepository(ownerUserId: String): AttendanceRepository =
        AttendanceRepository(
            localStore = attendanceLocalStore,
            remote = NetworkAttendanceRemote(apiClient),
            ownerUserId = ownerUserId,
        )

    fun pendingActionExecutor(
        role: String,
        capabilities: Set<String>,
    ): PendingActionExecutor = NetworkPendingActionExecutor(
        apiClient = apiClient,
        role = role,
        capabilities = capabilities,
    )

    fun setupRepository(role: String, capabilities: Set<String>): SetupRepository =
        SetupRepository(
            remote = NetworkSetupRemote(apiClient),
            access = SetupAccess.forRole(role, capabilities),
        )

    fun payrollRepository(role: String, capabilities: Set<String>): PayrollRepository =
        PayrollRepository(
            remote = NetworkPayrollRemote(apiClient),
            access = PayrollAccess.forRole(role, capabilities),
        )

    fun billingRepository(role: String, capabilities: Set<String>): BillingRepository =
        BillingRepository(
            remote = NetworkBillingRemote(apiClient),
            access = BillingAccess.forRole(role, capabilities),
        )

    fun selfServiceRepository(
        role: String,
        capabilities: Set<String>,
    ): SelfServiceRepository =
        SelfServiceRepository(
            remote = NetworkSelfServiceRemote(apiClient),
            access = SelfServiceAccess.forRole(role, capabilities),
        )

    fun activityRepository(
        role: String,
        capabilities: Set<String>,
    ): ActivityRepository =
        ActivityRepository(
            remote = NetworkActivityRemote(apiClient),
            capabilities = capabilities,
            localStore = activityLocalStore,
        )

    fun settingsRepository(): SettingsRepository =
        SettingsRepository(
            remote = NetworkSettingsRemote(apiClient),
            store = settingsStore,
        )

    override suspend fun syncPendingAttendance(ownerUserId: String): AttendanceSyncOutcome =
        attendanceRepository(ownerUserId).syncAll()

    fun isNetworkOnline(): Boolean {
        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: return false
        val capabilities = manager.getNetworkCapabilities(network) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }
}
