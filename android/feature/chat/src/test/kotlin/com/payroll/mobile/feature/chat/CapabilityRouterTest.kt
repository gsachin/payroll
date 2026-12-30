package com.payroll.mobile.feature.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CapabilityRouterTest {
    private val router = CapabilityRouter()

    private val employeeManifest = CapabilityManifest(
        capabilities = setOf(
            "auth.self",
            "people.view",
            "payroll.view",
            "advances.manage",
            "requests.self_service",
            "files.view_download",
        ),
        gatedActions = emptySet(),
    )

    private val supervisorManifest = CapabilityManifest(
        capabilities = setOf(
            "auth.self",
            "people.view",
            "attendance.mark",
            "attendance.correct_pre_lock",
            "requests.approve",
            "payroll.view",
            "invoices.view",
            "payments.record_reverse",
            "files.view_download",
        ),
        gatedActions = setOf("recordPayment"),
    )

    private val viewerManifest = CapabilityManifest(
        capabilities = setOf(
            "auth.self",
            "overview.view",
            "people.view",
            "payroll.view",
            "invoices.view",
            "files.view_download",
        ),
        gatedActions = emptySet(),
    )

    private val adminManifest = CapabilityManifest(
        capabilities = setOf(
            "auth.self",
            "admin.org",
            "overview.view",
            "people.view",
            "attendance.mark",
            "attendance.correct_pre_lock",
            "attendance.correct_post_lock",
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
        ),
        gatedActions = setOf(
            "resetPin",
            "updatePerson",
            "deleteTestPerson",
            "archivePerson",
            "exitPerson",
            "finaliseSettlement",
            "paySettlement",
            "lockPayRun",
            "voidPayRun",
            "payLine",
            "reversePayLine",
            "createAdjustment",
            "giveAdvance",
            "adjustAdvance",
            "createRecovery",
            "createInvoice",
            "voidInvoice",
            "recordPayment",
            "reversePayment",
            "createCreditNote",
            "createPolicyVersion",
        ),
    )

    private val manifests = listOf(
        "EMPLOYEE" to employeeManifest,
        "SUPERVISOR" to supervisorManifest,
        "VIEWER" to viewerManifest,
        "ADMIN" to adminManifest,
    )

    @Test
    fun `A02-01 tools match role`() {
        for ((role, manifest) in manifests) {
            val tools = router.visibleTools(manifest)
            assertTrue("$role must have at least one tool", tools.isNotEmpty())
            for (tool in tools) {
                val capabilityAllowed =
                    (tool.capability != null && tool.capability in manifest.capabilities) ||
                        tool.capabilitiesAny.any { it in manifest.capabilities }
                val actionAllowed =
                    tool.gatedAction != null && tool.gatedAction in manifest.gatedActions
                assertTrue(
                    "$role received unauthorized tool ${tool.id}",
                    capabilityAllowed || actionAllowed,
                )
            }
            val groups = router.toolGroups(manifest)
            assertTrue("$role tool groups must not be empty", groups.isNotEmpty())
            assertTrue(
                "$role tool groups must not contain empty groups",
                groups.all { it.tools.isNotEmpty() },
            )
            assertEquals(
                tools.map { it.id }.sorted(),
                groups.flatMap { it.tools }.map { it.id }.sorted(),
            )
        }

        val employeeTools = router.visibleTools(employeeManifest)
        assertFalse(employeeTools.any { it.id == "mark_attendance" })
        assertFalse(employeeTools.any { it.id == "give_advance" })
        assertFalse(employeeTools.any { it.gatedAction != null })
        assertTrue(employeeTools.any { it.id == "apply_leave" })

        val supervisorTools = router.visibleTools(supervisorManifest)
        assertTrue(supervisorTools.any { it.id == "mark_attendance" })
        assertFalse(supervisorTools.any { it.id == "give_advance" })
        assertTrue(supervisorTools.any { it.id == "record_payment" })

        val viewerTools = router.visibleTools(viewerManifest)
        assertTrue(viewerTools.any { it.id == "overview" })
        assertFalse(viewerTools.any { it.id == "mark_attendance" })
        assertFalse(viewerTools.any { it.requiresStepUp })
        assertTrue(viewerTools.none { it.gatedAction != null })

        val adminTools = router.visibleTools(adminManifest)
        assertTrue(adminTools.any { it.id == "give_advance" && it.requiresStepUp })
        assertTrue(adminTools.any { it.id == "mark_attendance" })
        assertTrue(adminTools.any { it.id == "policy" })
    }

    @Test
    fun `A02-01 free text routes only to permitted known intents`() {
        val allowed = router.routeText("Mark attendance", supervisorManifest)
        assertTrue(allowed is RouteDecision.OpenTool)
        assertEquals("mark_attendance", (allowed as RouteDecision.OpenTool).tool.id)

        val denied = router.routeText("mark attendance", employeeManifest)
        assertTrue(denied is RouteDecision.Forbidden)
        assertEquals("mark_attendance", (denied as RouteDecision.Forbidden).tool.id)

        val gated = router.routeText("give an advance", employeeManifest)
        assertTrue(gated is RouteDecision.Forbidden)
        assertEquals("give_advance", (gated as RouteDecision.Forbidden).tool.id)

        val gatedAllowed = router.routeText("give an advance", adminManifest)
        assertTrue(gatedAllowed is RouteDecision.OpenTool)
        assertTrue((gatedAllowed as RouteDecision.OpenTool).tool.requiresStepUp)

        val unknown = router.routeText("write me a poem", adminManifest)
        assertTrue(unknown is RouteDecision.UnknownIntent)
        assertTrue((unknown as RouteDecision.UnknownIntent).message.contains("+"))

        val chips = router.suggestionChips(adminManifest)
        assertTrue(chips.isNotEmpty())
        assertEquals(chips.map { it.id }.distinct(), chips.map { it.id })
        assertTrue(chips.all { router.visibleTools(adminManifest).contains(it) })
    }
}
