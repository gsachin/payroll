package com.payroll.mobile.feature.activity

import com.payroll.mobile.network.generated.Activity as GeneratedActivity
import com.payroll.mobile.network.generated.Notification as GeneratedNotification

data class ActivityItem(
    val id: String,
    val summary: String,
    val entityType: String,
    val entityId: String,
    val createdAt: String,
) {
    fun toGenerated(): GeneratedActivity = GeneratedActivity(
        id = id,
        summary = summary,
        entityType = entityType,
        entityId = entityId,
        createdAt = createdAt,
    )
}

data class AppNotification(
    val id: String,
    val type: String,
    val deepLink: String,
    val readAt: String? = null,
) {
    val isRead: Boolean get() = !readAt.isNullOrBlank()
}

fun GeneratedActivity.toModel(): ActivityItem = ActivityItem(
    id = id,
    summary = summary,
    entityType = entityType,
    entityId = entityId,
    createdAt = createdAt,
)

fun GeneratedNotification.toModel(): AppNotification = AppNotification(
    id = id,
    type = type,
    deepLink = deepLink,
    readAt = readAt,
)

enum class ActivityFilter {
    ALL,
    WAITING,
    DONE;

    fun matches(item: ActivityItem): Boolean = when (this) {
        ALL -> true
        WAITING -> classify(item) == WAITING
        DONE -> classify(item) == DONE
    }

    companion object {
        private val doneMarkers = listOf(
            "approved",
            "rejected",
            "paid",
            "completed",
            "cancelled",
            "applied",
            "decided",
        )
        private val waitingMarkers = listOf(
            "waiting",
            "pending",
            "submitted",
            "requested",
        )

        fun classify(item: ActivityItem): ActivityFilter {
            val text = "${item.entityType} ${item.summary}".lowercase()
            return if (doneMarkers.any { text.contains(it) }) {
                DONE
            } else if (waitingMarkers.any { text.contains(it) }) {
                WAITING
            } else {
                DONE
            }
        }
    }
}

sealed interface DeepLinkDestination {
    data object ActivityFeed : DeepLinkDestination
    data object Notifications : DeepLinkDestination
    data object Settings : DeepLinkDestination
    data object Attendance : DeepLinkDestination
    data class RequestDetail(val requestId: String) : DeepLinkDestination
    data class SelfService(val toolId: String) : DeepLinkDestination
    data class Payroll(val section: String) : DeepLinkDestination
    data class Billing(val toolId: String) : DeepLinkDestination
    data class Setup(val toolId: String) : DeepLinkDestination
}

sealed interface DeepLinkDecision {
    data class Allowed(
        val destination: DeepLinkDestination,
        val source: String,
    ) : DeepLinkDecision

    data class Denied(val reason: String) : DeepLinkDecision
}

class DeepLinkRouter(
    @Suppress("unused")
    private val role: String,
    private val capabilities: Set<String>,
) {
    fun route(rawLink: String?): DeepLinkDecision {
        val link = rawLink?.trim().orEmpty()
        if (link.isEmpty() || link.length > 200) {
            return DeepLinkDecision.Denied("INVALID_LINK")
        }
        if (!link.startsWith("/") || link.startsWith("//")) {
            return DeepLinkDecision.Denied("INVALID_LINK")
        }
        if (
            link.contains('\\') ||
            link.contains('?') ||
            link.contains('#') ||
            link.contains('%') ||
            link.contains("://") ||
            link.contains("..")
        ) {
            return DeepLinkDecision.Denied("INVALID_LINK")
        }
        if (!link.matches(Regex("^/[a-z0-9/_-]+$"))) {
            return DeepLinkDecision.Denied("INVALID_LINK")
        }
        val segments = link.trim('/').split('/').filter { it.isNotBlank() }
        if (segments.isEmpty()) {
            return DeepLinkDecision.Denied("INVALID_LINK")
        }
        if (!has("auth.self")) {
            return DeepLinkDecision.Denied("FORBIDDEN")
        }
        val destination = when (segments.first()) {
            "activity" -> {
                if (segments.size <= 2 && safeSegment(segments.getOrNull(1))) {
                    DeepLinkDestination.ActivityFeed
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            "notifications" -> {
                if (segments.size == 1) DeepLinkDestination.Notifications
                else return DeepLinkDecision.Denied("INVALID_LINK")
            }
            "settings" -> {
                if (segments.size == 1) DeepLinkDestination.Settings
                else return DeepLinkDecision.Denied("INVALID_LINK")
            }
            "requests" -> routeRequests(segments)
                ?: return DeepLinkDecision.Denied("FORBIDDEN")
            "attendance" -> routeAttendance(segments)
                ?: return DeepLinkDecision.Denied("FORBIDDEN")
            "payroll" -> {
                if (segments.size == 1 && has("payroll.view")) {
                    DeepLinkDestination.Payroll("PAYROLL_SUMMARY")
                } else {
                    return DeepLinkDecision.Denied(
                        if (segments.size == 1) "FORBIDDEN" else "INVALID_LINK",
                    )
                }
            }
            "payslips" -> {
                if (segments.size <= 2 && safeSegment(segments.getOrNull(1)) && has("payroll.view")) {
                    DeepLinkDestination.Payroll("MY_PAYSLIP")
                } else if (!has("payroll.view")) {
                    return DeepLinkDecision.Denied("FORBIDDEN")
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            "advances" -> {
                if (segments.size == 1 && has("advances.manage")) {
                    DeepLinkDestination.Payroll("MY_ADVANCES")
                } else if (!has("advances.manage")) {
                    return DeepLinkDecision.Denied("FORBIDDEN")
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            "invoices" -> {
                if (segments.size <= 2 && safeSegment(segments.getOrNull(1)) && has("invoices.view")) {
                    DeepLinkDestination.Billing("invoices")
                } else if (!has("invoices.view")) {
                    return DeepLinkDecision.Denied("FORBIDDEN")
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            "people" -> {
                if (segments.size <= 2 && safeSegment(segments.getOrNull(1)) && has("people.view")) {
                    DeepLinkDestination.Setup("find_person")
                } else if (!has("people.view")) {
                    return DeepLinkDecision.Denied("FORBIDDEN")
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            "clients", "projects", "roles", "setup" -> {
                if (segments.size <= 2 && safeSegment(segments.getOrNull(1)) && has("admin.org")) {
                    DeepLinkDestination.Setup("people_setup")
                } else if (!has("admin.org")) {
                    return DeepLinkDecision.Denied("FORBIDDEN")
                } else {
                    return DeepLinkDecision.Denied("INVALID_LINK")
                }
            }
            else -> return DeepLinkDecision.Denied("UNKNOWN_ROUTE")
        }
        return DeepLinkDecision.Allowed(destination = destination, source = link)
    }

    private fun routeRequests(segments: List<String>): DeepLinkDestination? {
        val canView = has("requests.self_service") || has("requests.approve")
        if (!canView) return null
        return when (segments.size) {
            1 -> if (has("requests.approve")) {
                DeepLinkDestination.SelfService("approve_requests")
            } else {
                DeepLinkDestination.SelfService("my_requests")
            }
            2 -> {
                val id = segments[1]
                if (!safeSegment(id)) return null
                DeepLinkDestination.RequestDetail(id)
            }
            else -> null
        }
    }

    private fun routeAttendance(segments: List<String>): DeepLinkDestination? {
        if (segments.size > 2) return null
        if (segments.size == 2 && segments[1] != "report") return null
        if (segments.size == 2 && segments[1] == "report") {
            val canReport = has("attendance.mark") || has("overview.view")
            return if (canReport) DeepLinkDestination.Attendance else null
        }
        return if (has("attendance.mark")) DeepLinkDestination.Attendance else null
    }

    private fun has(capability: String): Boolean = capability in capabilities

    private fun safeSegment(value: String?): Boolean =
        value == null || value.matches(Regex("^[a-z0-9_-]{1,64}$"))
}
