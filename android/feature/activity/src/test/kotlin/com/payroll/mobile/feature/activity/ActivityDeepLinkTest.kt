package com.payroll.mobile.feature.activity

import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.notificationDisplay
import com.payroll.mobile.designsystem.payrollStrings
import com.payroll.mobile.network.ApiException
import com.payroll.mobile.security.KeyValueStore
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class MemoryActivityKeyValueStore : KeyValueStore {
    private val values = mutableMapOf<String, String>()
    override fun getString(key: String): String? = values[key]
    override fun putString(key: String, value: String) {
        values[key] = value
    }

    override fun remove(key: String) {
        values.remove(key)
    }
}

private class FakeActivityRemote : ActivityRemote {
    var activityCalls = 0
    var notificationCalls = 0
    var commentCalls = 0
    var commentKeys = mutableListOf<String>()
    var lastCommentId: String? = null
    var lastCommentBody: String? = null
    var readCalls = mutableListOf<String>()
    var readAllCalls = 0
    var putTokenCalls = mutableListOf<String>()
    var deleteTokenCalls = 0
    var failDelete = false

    override suspend fun listActivity(cursor: String?, limit: Int?): List<ActivityItem> {
        activityCalls += 1
        return listOf(
            ActivityItem(
                id = "activity-1",
                summary = "Leave request waiting",
                entityType = "REQUEST",
                entityId = "request-1",
                createdAt = "2026-12-29T10:00:00Z",
            ),
        )
    }

    override suspend fun commentActivity(
        idempotencyKey: String,
        id: String,
        body: String,
    ) {
        commentCalls += 1
        commentKeys += idempotencyKey
        lastCommentId = id
        lastCommentBody = body
    }

    override suspend fun listNotifications(
        cursor: String?,
        limit: Int?,
    ): List<AppNotification> {
        notificationCalls += 1
        return listOf(
            AppNotification(
                id = "notification-1",
                type = "REQUEST_DECIDED",
                deepLink = "/requests/request-1",
            ),
        )
    }

    override suspend fun readNotification(id: String) {
        readCalls += id
    }

    override suspend fun readAllNotifications() {
        readAllCalls += 1
    }

    override suspend fun putPushToken(token: String) {
        putTokenCalls += token
    }

    override suspend fun deletePushToken() {
        deleteTokenCalls += 1
        if (failDelete) {
            throw ApiException("NETWORK_ERROR", "Connection lost.", null, 0)
        }
    }
}

private class FakePushTokenProvider(
    var token: String? = "fcm-token-1",
) : PushTokenProvider {
    var deleted = false
    var currentCalls = 0

    override suspend fun currentToken(): String? {
        currentCalls += 1
        return token
    }

    override suspend fun deleteToken() {
        deleted = true
        token = null
    }
}

class ActivityDeepLinkTest {
    private val employeeCaps = setOf(
        "auth.self",
        "people.view",
        "payroll.view",
        "advances.manage",
        "requests.self_service",
        "files.view_download",
    )
    private val viewerCaps = setOf(
        "auth.self",
        "overview.view",
        "people.view",
        "payroll.view",
        "invoices.view",
        "files.view_download",
    )
    private val supervisorCaps = setOf(
        "auth.self",
        "people.view",
        "attendance.mark",
        "attendance.correct_pre_lock",
        "requests.approve",
        "payroll.view",
        "invoices.view",
        "payments.record_reverse",
        "files.view_download",
    )
    private val adminCaps = setOf(
        "auth.self",
        "admin.org",
        "overview.view",
        "people.view",
        "attendance.mark",
        "requests.approve",
        "payroll.view",
        "payroll.mark_paid",
        "advances.manage",
        "invoices.view",
        "invoices.create_void",
        "payments.record_reverse",
        "settlement.exit",
        "accounts.archive_delete",
        "requests.self_service",
        "files.view_download",
        "policy.configure",
    )

    private fun allowed(
        router: DeepLinkRouter,
        link: String,
    ): DeepLinkDestination {
        val decision = router.route(link)
        assertTrue("Expected $link to be allowed, got $decision", decision is DeepLinkDecision.Allowed)
        return (decision as DeepLinkDecision.Allowed).destination
    }

    private fun denied(router: DeepLinkRouter, link: String) {
        val decision = router.route(link)
        assertTrue("Expected $link to be denied, got $decision", decision is DeepLinkDecision.Denied)
    }

    @Test
    fun `A08-01 deep link respects permissions`() {
        val employee = DeepLinkRouter("EMPLOYEE", employeeCaps)
        assertEquals(DeepLinkDestination.Settings, allowed(employee, "/settings"))
        assertEquals(DeepLinkDestination.ActivityFeed, allowed(employee, "/activity"))
        assertEquals(DeepLinkDestination.Notifications, allowed(employee, "/notifications"))
        assertEquals(
            DeepLinkDestination.RequestDetail("request-1"),
            allowed(employee, "/requests/request-1"),
        )
        assertEquals(
            DeepLinkDestination.Payroll("PAYROLL_SUMMARY"),
            allowed(employee, "/payroll"),
        )
        assertEquals(
            DeepLinkDestination.Payroll("MY_PAYSLIP"),
            allowed(employee, "/payslips"),
        )
        assertEquals(
            DeepLinkDestination.Setup("find_person"),
            allowed(employee, "/people/person-1"),
        )
        denied(employee, "/invoices")
        denied(employee, "/clients")
        denied(employee, "/attendance")

        val viewer = DeepLinkRouter("VIEWER", viewerCaps)
        assertEquals(
            DeepLinkDestination.Billing("invoices"),
            allowed(viewer, "/invoices/invoice-1"),
        )
        denied(viewer, "/requests/request-1")
        denied(viewer, "/attendance")
        denied(viewer, "/clients")
        denied(viewer, "/advances")

        val supervisor = DeepLinkRouter("SUPERVISOR", supervisorCaps)
        assertEquals(
            DeepLinkDestination.RequestDetail("request-2"),
            allowed(supervisor, "/requests/request-2"),
        )
        assertEquals(DeepLinkDestination.Attendance, allowed(supervisor, "/attendance"))
        assertEquals(
            DeepLinkDestination.SelfService("approve_requests"),
            allowed(supervisor, "/requests"),
        )
        denied(supervisor, "/clients")
        denied(supervisor, "/settings".replace("/settings", "/policy"))

        val admin = DeepLinkRouter("ADMIN", adminCaps)
        assertEquals(
            DeepLinkDestination.Setup("people_setup"),
            allowed(admin, "/clients"),
        )
        assertEquals(DeepLinkDestination.Attendance, allowed(admin, "/attendance/report"))
        denied(admin, "/not-a-real-route")

        for (router in listOf(employee, viewer, supervisor, admin)) {
            denied(router, "https://evil.example/requests/request-1")
            denied(router, "//evil.example/settings")
            denied(router, "payroll")
            denied(router, "/requests/../settings")
            denied(router, "/requests/%2e%2e/settings")
            denied(router, "/settings?redirect=https://evil.example")
            denied(router, "/settings#fragment")
            denied(router, "")
        }
        val noAuth = DeepLinkRouter("EMPLOYEE", setOf("payroll.view"))
        denied(noAuth, "/settings")
        denied(noAuth, "/payroll")
    }

    @Test
    fun `A08-01 notification copy never exposes amounts or deep links`() {
        val english = payrollStrings(AppLanguage.EN)
        val display = notificationDisplay("REQUEST_DECIDED", english)
        assertTrue(display.title.isNotBlank())
        assertTrue(display.body.isNotBlank())
        assertFalse(display.toString().contains("/requests/"))
        assertFalse(Regex("\\d").containsMatchIn(display.toString()))

        val hostile = notificationDisplay(
            "REQUEST_DECIDED /requests/request-1 amount=50000 bank=1234",
            english,
        )
        assertEquals(english.notificationGenericTitle, hostile.title)
        assertEquals(english.notificationGenericBody, hostile.body)
    }

    @Test
    fun `A08-01 push token registration and sign out wipe use server contract`() = runBlocking {
        val remote = FakeActivityRemote()
        val store = MemoryActivityKeyValueStore()
        val local = ActivityLocalStore(store)
        val provider = FakePushTokenProvider()
        val manager = PushTokenManager(
            remote = remote,
            localStore = local,
            provider = provider,
        )

        val registered = manager.register()
        assertEquals("fcm-token-1", registered)
        assertEquals(listOf("fcm-token-1"), remote.putTokenCalls)
        assertEquals("fcm-token-1", local.pushToken())

        local.saveNotifications(
            listOf(
                AppNotification(
                    id = "notification-1",
                    type = "REQUEST_DECIDED",
                    deepLink = "/requests/request-1",
                ),
            ),
        )
        assertEquals(1, local.cachedNotifications().size)
        manager.unregister()
        assertEquals(1, remote.deleteTokenCalls)
        assertTrue(provider.deleted)
        assertNull(local.pushToken())
        assertTrue(local.cachedNotifications().isEmpty())

        remote.failDelete = true
        local.savePushToken("fcm-token-2")
        provider.token = "fcm-token-2"
        val error = runCatching { manager.unregister() }.exceptionOrNull()
        assertTrue(error is ApiException)
        assertEquals(2, remote.deleteTokenCalls)
        assertNull(local.pushToken())
        assertTrue(local.cachedNotifications().isEmpty())
        assertTrue(provider.deleted)
    }

    @Test
    fun `A08-01 activity comments and notification state follow repository gates`() = runBlocking {
        val remote = FakeActivityRemote()
        var generated = 0
        val repository = ActivityRepository(
            remote = remote,
            capabilities = employeeCaps,
            idGenerator = { "key-${++generated}" },
        )
        val activities = repository.loadActivity()
        assertEquals(1, activities.size)
        assertEquals(ActivityFilter.WAITING, ActivityFilter.classify(activities.single()))

        repository.comment(activities.single().id, "Please check this.")
        assertEquals(1, remote.commentCalls)
        assertEquals("key-1", remote.commentKeys.single())
        assertEquals("activity-1", remote.lastCommentId)
        assertEquals("Please check this.", remote.lastCommentBody)

        val blank = runCatching { repository.comment("activity-1", "   ") }.exceptionOrNull()
        assertTrue(blank is ApiException)
        assertEquals("VALIDATION_FAILED", (blank as ApiException).code)
        assertEquals(1, remote.commentCalls)

        val notifications = repository.loadNotifications()
        assertEquals(1, notifications.size)
        assertFalse(notifications.single().isRead)
        repository.markRead("notification-1")
        assertEquals(listOf("notification-1"), remote.readCalls)

        val viewerRepository = ActivityRepository(
            remote = remote,
            capabilities = viewerCaps,
            idGenerator = { "viewer-key" },
        )
        val denied = runCatching { viewerRepository.comment("activity-1", "Nope") }
            .exceptionOrNull()
        assertTrue(denied is ApiException)
        assertEquals("FORBIDDEN", (denied as ApiException).code)
        assertEquals(1, remote.commentCalls)
    }
}
