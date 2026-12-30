package com.payroll.mobile.feature.chat

import com.payroll.mobile.network.generated.Capabilities

data class CapabilityManifest(
    val capabilities: Set<String>,
    val gatedActions: Set<String>,
    val role: String? = null,
) {
    companion object {
        fun from(capabilities: Capabilities, role: String? = null): CapabilityManifest =
            CapabilityManifest(
                capabilities = capabilities.capabilities.toSet(),
                gatedActions = capabilities.gatedActions.toSet(),
                role = role,
            )
    }
}

data class ToolDefinition(
    val id: String,
    val title: String,
    val group: String,
    val intent: String,
    val keywords: List<String>,
    val capability: String? = null,
    val gatedAction: String? = null,
    val requiresStepUp: Boolean = false,
    val capabilitiesAny: List<String> = emptyList(),
    val allowedRoles: Set<String>? = null,
)

data class ToolGroup(
    val name: String,
    val tools: List<ToolDefinition>,
)

sealed interface RouteDecision {
    data class OpenTool(val tool: ToolDefinition) : RouteDecision
    data class Forbidden(val tool: ToolDefinition) : RouteDecision
    data class UnknownIntent(val message: String) : RouteDecision
}

object ChatToolCatalog {
    val tools: List<ToolDefinition> = listOf(
        ToolDefinition(
            id = "chat_home",
            title = "Chats",
            group = "Account",
            intent = "chat_home",
            keywords = listOf("chats", "home", "chat"),
            capability = "auth.self",
        ),
        ToolDefinition(
            id = "settings",
            title = "Settings",
            group = "Account",
            intent = "settings",
            keywords = listOf("settings", "account", "language", "password"),
            capability = "auth.self",
        ),
        ToolDefinition(
            id = "overview",
            title = "Business overview",
            group = "Overview",
            intent = "overview",
            keywords = listOf("business overview", "overview", "dashboard", "today"),
            capability = "overview.view",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "VIEWER"),
        ),
        ToolDefinition(
            id = "find_person",
            title = "Find a person",
            group = "People",
            intent = "find_person",
            keywords = listOf("find a person", "find person", "find", "search", "profile"),
            capability = "people.view",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"),
        ),
        ToolDefinition(
            id = "add_person",
            title = "Add a person",
            group = "People",
            intent = "add_person",
            keywords = listOf("add a person", "add person", "new person"),
            capability = "admin.org",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "people_setup",
            title = "Clients and projects",
            group = "Setup",
            intent = "people_setup",
            keywords = listOf("clients and projects", "clients", "projects", "job roles", "roles"),
            capability = "admin.org",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "import_people",
            title = "Import spreadsheet",
            group = "People",
            intent = "import_people",
            keywords = listOf("import spreadsheet", "import", "spreadsheet", "upload", "excel"),
            capability = "admin.org",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "organisation",
            title = "Organisation",
            group = "Setup",
            intent = "organisation",
            keywords = listOf("organisation", "organization", "company"),
            capability = "admin.org",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "mark_attendance",
            title = "Mark attendance",
            group = "Time",
            intent = "mark_attendance",
            keywords = listOf("mark attendance", "mark", "attendance", "present"),
            capability = "attendance.mark",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR"),
        ),
        ToolDefinition(
            id = "attendance_report",
            title = "Attendance report",
            group = "Time",
            intent = "attendance_report",
            keywords = listOf("attendance report", "attendance file"),
            capability = "attendance.mark",
            capabilitiesAny = listOf("attendance.mark", "overview.view"),
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"),
        ),
        ToolDefinition(
            id = "correct_day",
            title = "Correct a day",
            group = "Time",
            intent = "correct_day",
            keywords = listOf("correct a day", "correct attendance", "fix attendance"),
            capability = "attendance.correct_pre_lock",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR"),
        ),
        ToolDefinition(
            id = "correct_locked_day",
            title = "Correct a locked day",
            group = "Time",
            intent = "correct_locked_day",
            keywords = listOf("correct locked day", "locked day"),
            capability = "attendance.correct_post_lock",
            requiresStepUp = true,
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "approve_requests",
            title = "Approve requests",
            group = "Requests",
            intent = "approve_requests",
            keywords = listOf("approve requests", "approve", "approvals", "requests"),
            capability = "requests.approve",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR"),
        ),
        ToolDefinition(
            id = "payroll_summary",
            title = "Payroll summary",
            group = "Pay",
            intent = "payroll_summary",
            keywords = listOf("payroll summary", "payroll", "salaries"),
            capability = "payroll.view",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"),
        ),
        ToolDefinition(
            id = "my_payslip",
            title = "My payslip",
            group = "Pay",
            intent = "my_payslip",
            keywords = listOf("my payslip", "payslip", "salary slip"),
            capability = "payroll.view",
            allowedRoles = setOf("EMPLOYEE"),
        ),
        ToolDefinition(
            id = "mark_salary_paid",
            title = "Mark salary as paid",
            group = "Pay",
            intent = "mark_salary_paid",
            keywords = listOf("mark salary as paid", "mark salary paid", "mark paid", "disburse"),
            capability = "payroll.mark_paid",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "advances",
            title = "Advances",
            group = "Pay",
            intent = "advances",
            keywords = listOf("advance balance", "advances"),
            capability = "advances.manage",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "my_advances",
            title = "My advances",
            group = "Pay",
            intent = "my_advances",
            keywords = listOf("my advances", "my advance"),
            capability = "advances.manage",
            allowedRoles = setOf("EMPLOYEE"),
        ),
        ToolDefinition(
            id = "invoices",
            title = "Invoices",
            group = "Billing",
            intent = "invoices",
            keywords = listOf("invoices", "invoice list"),
            capability = "invoices.view",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"),
        ),
        ToolDefinition(
            id = "create_invoice",
            title = "Create an invoice",
            group = "Billing",
            intent = "create_invoice",
            keywords = listOf("create an invoice", "create invoice", "bill client", "new invoice"),
            capability = "invoices.create_void",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "record_payment",
            title = "Record client payment",
            group = "Billing",
            intent = "record_payment",
            keywords = listOf("record client payment", "record payment", "client paid", "receipt"),
            capability = "payments.record_reverse",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "settlement",
            title = "Settlement",
            group = "People",
            intent = "settlement",
            keywords = listOf("settlement", "final settlement"),
            capability = "settlement.exit",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "archive_user",
            title = "Archive or delete user",
            group = "People",
            intent = "archive_user",
            keywords = listOf("archive or delete user", "archive user", "delete user", "archive"),
            capability = "accounts.archive_delete",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "apply_leave",
            title = "Apply for leave",
            group = "Requests",
            intent = "apply_leave",
            keywords = listOf("apply for leave", "leave"),
            capability = "requests.self_service",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"),
        ),
        ToolDefinition(
            id = "claim_expense",
            title = "Claim expense",
            group = "Requests",
            intent = "claim_expense",
            keywords = listOf("claim expense", "expense"),
            capability = "requests.self_service",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"),
        ),
        ToolDefinition(
            id = "pay_question",
            title = "Pay question",
            group = "Requests",
            intent = "pay_question",
            keywords = listOf("pay question", "question my pay"),
            capability = "requests.self_service",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"),
        ),
        ToolDefinition(
            id = "ask_admin",
            title = "Ask payroll admin",
            group = "Requests",
            intent = "ask_admin",
            keywords = listOf("ask payroll admin", "ask admin", "message admin"),
            capability = "requests.self_service",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"),
        ),
        ToolDefinition(
            id = "send_timesheet",
            title = "Send timesheet",
            group = "Requests",
            intent = "send_timesheet",
            keywords = listOf("send timesheet", "timesheet"),
            capability = "requests.self_service",
            allowedRoles = setOf("EMPLOYEE"),
        ),
        ToolDefinition(
            id = "my_details",
            title = "My details",
            group = "Account",
            intent = "my_details",
            keywords = listOf("my details", "details"),
            capability = "requests.self_service",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE"),
        ),
        ToolDefinition(
            id = "my_attendance",
            title = "My attendance",
            group = "Time",
            intent = "my_attendance",
            keywords = listOf("my attendance", "check my days"),
            capability = "requests.self_service",
            allowedRoles = setOf("EMPLOYEE"),
        ),
        ToolDefinition(
            id = "files",
            title = "Files",
            group = "Account",
            intent = "files",
            keywords = listOf("files", "documents", "downloads"),
            capability = "files.view_download",
        ),
        ToolDefinition(
            id = "policy",
            title = "Policy",
            group = "Admin",
            intent = "policy",
            keywords = listOf("policy", "rules"),
            capability = "policy.configure",
            allowedRoles = setOf("SUPER_ADMIN", "ADMIN"),
        ),
        ToolDefinition(
            id = "give_advance",
            title = "Give an advance",
            group = "Pay",
            intent = "give_advance",
            keywords = listOf("give an advance", "give advance"),
            gatedAction = "giveAdvance",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "reset_pin",
            title = "Reset a PIN",
            group = "Admin",
            intent = "reset_pin",
            keywords = listOf("reset a pin", "reset pin"),
            gatedAction = "resetPin",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "update_person",
            title = "Update person",
            group = "People",
            intent = "update_person",
            keywords = listOf("update person", "edit person"),
            gatedAction = "updatePerson",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "delete_test_person",
            title = "Delete test person",
            group = "People",
            intent = "delete_test_person",
            keywords = listOf("delete test person", "delete test user"),
            gatedAction = "deleteTestPerson",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "archive_person",
            title = "Archive person",
            group = "People",
            intent = "archive_person",
            keywords = listOf("archive person"),
            gatedAction = "archivePerson",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "exit_person",
            title = "Exit an employee",
            group = "People",
            intent = "exit_person",
            keywords = listOf("exit an employee", "exit employee", "exit"),
            gatedAction = "exitPerson",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "finalise_settlement",
            title = "Finalise settlement",
            group = "Pay",
            intent = "finalise_settlement",
            keywords = listOf("finalise settlement", "finalize settlement"),
            gatedAction = "finaliseSettlement",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "pay_settlement",
            title = "Pay settlement",
            group = "Pay",
            intent = "pay_settlement",
            keywords = listOf("pay settlement"),
            gatedAction = "paySettlement",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "lock_pay_run",
            title = "Lock pay run",
            group = "Pay",
            intent = "lock_pay_run",
            keywords = listOf("lock pay run", "lock payroll"),
            gatedAction = "lockPayRun",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "void_pay_run",
            title = "Void pay run",
            group = "Pay",
            intent = "void_pay_run",
            keywords = listOf("void pay run", "void payroll"),
            gatedAction = "voidPayRun",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "pay_line",
            title = "Pay salary line",
            group = "Pay",
            intent = "pay_line",
            keywords = listOf("pay salary line", "pay line"),
            gatedAction = "payLine",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "reverse_pay_line",
            title = "Reverse pay line",
            group = "Pay",
            intent = "reverse_pay_line",
            keywords = listOf("reverse pay line", "reverse salary"),
            gatedAction = "reversePayLine",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "create_adjustment",
            title = "Create adjustment",
            group = "Pay",
            intent = "create_adjustment",
            keywords = listOf("create adjustment", "pay adjustment"),
            gatedAction = "createAdjustment",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "adjust_advance",
            title = "Adjust advance",
            group = "Pay",
            intent = "adjust_advance",
            keywords = listOf("adjust advance"),
            gatedAction = "adjustAdvance",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "create_recovery",
            title = "Create recovery",
            group = "Pay",
            intent = "create_recovery",
            keywords = listOf("create recovery", "expense recovery"),
            gatedAction = "createRecovery",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "void_invoice",
            title = "Void invoice",
            group = "Billing",
            intent = "void_invoice",
            keywords = listOf("void invoice"),
            gatedAction = "voidInvoice",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "reverse_payment",
            title = "Reverse payment",
            group = "Billing",
            intent = "reverse_payment",
            keywords = listOf("reverse payment"),
            gatedAction = "reversePayment",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "create_credit_note",
            title = "Create credit note",
            group = "Billing",
            intent = "create_credit_note",
            keywords = listOf("create credit note", "credit note"),
            gatedAction = "createCreditNote",
            requiresStepUp = true,
        ),
        ToolDefinition(
            id = "create_policy_version",
            title = "Create policy version",
            group = "Admin",
            intent = "create_policy_version",
            keywords = listOf("create policy version", "new policy version"),
            gatedAction = "createPolicyVersion",
            requiresStepUp = true,
        ),
    )
}

class CapabilityRouter(
    private val catalog: List<ToolDefinition> = ChatToolCatalog.tools,
) {
    fun visibleTools(manifest: CapabilityManifest): List<ToolDefinition> =
        catalog.filter { tool -> isAllowed(tool, manifest) }

    fun toolGroups(manifest: CapabilityManifest): List<ToolGroup> {
        val grouped = linkedMapOf<String, MutableList<ToolDefinition>>()
        for (tool in visibleTools(manifest)) {
            grouped.getOrPut(tool.group) { mutableListOf() }.add(tool)
        }
        return grouped.map { (name, tools) -> ToolGroup(name, tools) }
    }

    fun suggestionChips(manifest: CapabilityManifest, limit: Int = 4): List<ToolDefinition> =
        visibleTools(manifest)
            .filter { it.id !in setOf("chat_home", "settings") }
            .take(limit)

    fun routeText(text: String, manifest: CapabilityManifest): RouteDecision {
        val normalized = text.trim().lowercase().replace(Regex("\\s+"), " ")
        if (normalized.isEmpty()) {
            return RouteDecision.UnknownIntent(UNKNOWN_INTENT_MESSAGE)
        }
        val matched = catalog
            .asSequence()
            .mapNotNull { tool ->
                val bestKeyword = (tool.keywords + tool.title.lowercase())
                    .filter { it.isNotBlank() && normalized.contains(it.lowercase()) }
                    .maxByOrNull { it.length }
                bestKeyword?.let { keyword -> tool to keyword.length }
            }
            .maxByOrNull { it.second }
            ?.first
        return when {
            matched == null -> RouteDecision.UnknownIntent(UNKNOWN_INTENT_MESSAGE)
            isAllowed(matched, manifest) -> RouteDecision.OpenTool(matched)
            else -> RouteDecision.Forbidden(matched)
        }
    }

    private fun isAllowed(tool: ToolDefinition, manifest: CapabilityManifest): Boolean {
        val roleAllowed = manifest.role == null ||
            tool.allowedRoles == null ||
            manifest.role in tool.allowedRoles
        val capabilityAllowed =
            (tool.capability != null && tool.capability in manifest.capabilities) ||
                tool.capabilitiesAny.any { it in manifest.capabilities }
        val gatedAllowed =
            tool.gatedAction != null && tool.gatedAction in manifest.gatedActions
        return roleAllowed && (capabilityAllowed || gatedAllowed)
    }

    companion object {
        const val UNKNOWN_INTENT_MESSAGE =
            "I did not understand that request. Use + to choose a task."
    }
}
