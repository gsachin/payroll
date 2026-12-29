package com.payroll.mobile.feature.chat

import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.Grant
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StepUpControllerTest {
    private class FakeStepUpGateway(
        private val handler: suspend (String, String?, String) -> Grant,
    ) : StepUpGateway {
        var lastAction: String? = null
        var lastResourceId: String? = null
        var calls = 0

        override suspend fun verifyPin(action: String, resourceId: String?, pin: String): Grant {
            calls += 1
            lastAction = action
            lastResourceId = resourceId
            return handler(action, resourceId, pin)
        }
    }

    @Test
    fun `shared device hides biometric and verifies pin with server`() = runBlocking {
        val gateway = FakeStepUpGateway { _, _, pin ->
            Grant(grant = "grant-$pin", expiresAt = "2026-12-29T12:00:00Z")
        }
        val controller = StepUpController(sharedDevice = true, gateway = gateway)

        val prepared = controller.prepare("giveAdvance", "emp-1")
        assertTrue(prepared.visible)
        assertFalse(prepared.biometricAvailable)
        assertEquals(listOf(StepUpMethod.PIN), prepared.methods)
        assertTrue(prepared.sharedDeviceNotice != null)

        controller.updatePin("12ab")
        assertEquals("12", controller.state.value.pin)
        assertNull(controller.submitPin())
        assertEquals("Enter your 4-digit PIN.", controller.state.value.errorMessage)
        assertEquals(0, gateway.calls)

        controller.updatePin("12ab34")
        assertEquals("1234", controller.state.value.pin)
        val grant = controller.submitPin()
        assertNotNull(grant)
        assertEquals("grant-1234", grant!!.grant)
        assertEquals("giveAdvance", gateway.lastAction)
        assertEquals("emp-1", gateway.lastResourceId)
        assertFalse(controller.state.value.visible)
    }

    @Test
    fun `non shared device offers biometric but keeps pin fallback`() {
        val gateway = FakeStepUpGateway { _, _, _ -> Grant("g", "2026-12-29T12:00:00Z") }
        val controller = StepUpController(sharedDevice = false, gateway = gateway)
        val prepared = controller.prepare("payLine", "line-1")
        assertTrue(prepared.biometricAvailable)
        assertEquals(
            listOf(StepUpMethod.BIOMETRIC, StepUpMethod.PIN),
            prepared.methods,
        )
        assertEquals("payLine", prepared.action)
        assertEquals("line-1", prepared.resourceId)
    }

    @Test
    fun `fifth wrong pin lockout message is shown as locked`() = runBlocking {
        val gateway = FakeStepUpGateway { _, _, _ ->
            throw ApiException(
                code = "STEP_UP_INVALID",
                message = "Invalid PIN. PIN is locked for 15 minutes.",
                requestId = "req-fifth",
                status = 412,
            )
        }
        val controller = StepUpController(sharedDevice = true, gateway = gateway)
        controller.prepare("giveAdvance", "emp-1")
        controller.updatePin("9999")
        assertNull(controller.submitPin())
        val state = controller.state.value
        assertTrue(state.locked)
        assertEquals("req-fifth", state.requestId)
        assertEquals("", state.pin)
    }

    @Test
    fun `lockout and request id are shown from server errors`() = runBlocking {
        val gateway = FakeStepUpGateway { _, _, _ ->
            throw ApiException(
                code = "RATE_LIMITED",
                message = "Step-up PIN is locked. Try again later.",
                requestId = "req-lock",
                status = 429,
            )
        }
        val controller = StepUpController(sharedDevice = true, gateway = gateway)
        controller.prepare("exitPerson", "emp-9")
        controller.updatePin("0000")
        assertNull(controller.submitPin())
        val state = controller.state.value
        assertEquals("Step-up PIN is locked. Try again later.", state.errorMessage)
        assertEquals("req-lock", state.requestId)
        assertTrue(state.locked)
        assertFalse(state.submitting)
        assertEquals("", state.pin)
    }
}
