package com.payroll.mobile.feature.chat

import com.payroll.mobile.security.KeyValueStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingActionStateTest {
    private class InMemoryKeyValueStore(
        initial: Map<String, String> = emptyMap(),
    ) : KeyValueStore {
        val values = initial.toMutableMap()

        override fun getString(key: String): String? = values[key]

        override fun putString(key: String, value: String) {
            values[key] = value
        }

        override fun remove(key: String) {
            values.remove(key)
        }
    }

    @Test
    fun `A02-02 process death keeps pending idempotency key`() {
        val backing = InMemoryKeyValueStore()
        val keys = ArrayDeque(listOf("idem-1", "idem-2"))
        val first = PendingActionStore(
            store = backing,
            keyGenerator = { keys.removeFirst() },
        )

        val review = first.beginReview(
            threadId = "thread-1",
            action = "markAttendance",
            resourceId = "site-1",
            flowId = "attendance",
            step = 2,
            formValues = linkedMapOf("site" to "Tower A", "date" to "2026-12-25"),
            reviewTitle = "Save attendance?",
            reviewRows = listOf(
                ReviewRow("Site", "Tower A"),
                ReviewRow("People", "5"),
            ),
            reviewWarning = null,
        )
        assertEquals("idem-1", review.idempotencyKey)
        assertEquals(PendingStatus.DRAFT, review.status)

        first.beginSend("thread-1")

        val afterDeathBacking = InMemoryKeyValueStore(backing.values)
        val afterDeath = PendingActionStore(
            store = afterDeathBacking,
            keyGenerator = { keys.removeFirst() },
        )
        val restored = afterDeath.load("thread-1")
        assertNotNull(restored)
        restored!!
        assertEquals("idem-1", restored.idempotencyKey)
        assertEquals(PendingStatus.SENDING, restored.status)
        assertEquals("markAttendance", restored.action)
        assertEquals("site-1", restored.resourceId)
        assertEquals("Tower A", restored.formValues["site"])
        assertEquals("2026-12-25", restored.formValues["date"])
        assertEquals("Save attendance?", restored.reviewTitle)

        val retried = afterDeath.retry("thread-1")
        assertEquals("idem-1", retried.idempotencyKey)
        assertEquals(PendingStatus.SENDING, retried.status)

        val awaiting = afterDeath.requireStepUp("thread-1", "Step-up required")
        assertEquals("idem-1", awaiting.idempotencyKey)
        assertEquals(PendingStatus.AWAITING_STEP_UP, awaiting.status)

        val withGrant = afterDeath.attachGrant("thread-1", "grant-1")
        assertEquals("idem-1", withGrant.idempotencyKey)
        assertEquals("grant-1", withGrant.grant)
        assertEquals(PendingStatus.DRAFT, withGrant.status)

        val edited = afterDeath.edit(
            threadId = "thread-1",
            formValues = linkedMapOf("site" to "Warehouse", "date" to "2026-12-25"),
            reviewTitle = "Save attendance?",
            reviewRows = listOf(
                ReviewRow("Site", "Warehouse"),
                ReviewRow("People", "4"),
            ),
            reviewWarning = null,
        )
        assertEquals("idem-2", edited.idempotencyKey)
        assertNotEquals("idem-1", edited.idempotencyKey)
        assertEquals("Warehouse", edited.formValues["site"])
        assertEquals(PendingStatus.DRAFT, edited.status)
        assertNull(edited.grant)

        afterDeath.beginSend("thread-1")
        val saved = afterDeath.complete(
            threadId = "thread-1",
            status = PendingStatus.SAVED,
            message = "Saved. The server confirmed 4 records.",
        )
        assertEquals(PendingStatus.SAVED, saved.status)
        assertEquals("Saved. The server confirmed 4 records.", saved.resultMessage)
        assertNull(afterDeath.load("thread-1"))
    }

    @Test
    fun `A02-02 process death recovery retries in flight action with same key`() {
        val backing = InMemoryKeyValueStore()
        val keys = ArrayDeque(listOf("idem-recover"))
        val beforeDeath = PendingActionStore(backing, keyGenerator = { keys.removeFirst() })
        beforeDeath.beginReview(
            threadId = "thread-recover",
            action = "recordPayment",
            resourceId = "invoice-9",
            flowId = "payment",
            step = 3,
            formValues = linkedMapOf("amount" to "500.00"),
            reviewTitle = "Record payment?",
            reviewRows = listOf(ReviewRow("Invoice", "INV-9")),
            reviewWarning = null,
        )
        beforeDeath.beginSend("thread-recover")

        val afterDeath = PendingActionStore(
            store = InMemoryKeyValueStore(backing.values),
            keyGenerator = { "unused" },
        )
        val recovered = afterDeath.recoverInFlight("thread-recover")
        assertNotNull(recovered)
        assertEquals("idem-recover", recovered!!.idempotencyKey)
        assertEquals(PendingStatus.RETRY, recovered.status)
        assertTrue(recovered.errorMessage?.contains("unknown", ignoreCase = true) == true)

        val retried = afterDeath.retry("thread-recover")
        assertEquals("idem-recover", retried.idempotencyKey)
        assertEquals(PendingStatus.SENDING, retried.status)
    }

    @Test
    fun `A02-02 step-up grant returns pending action to confirm with same key`() {
        val backing = InMemoryKeyValueStore()
        val store = PendingActionStore(backing, keyGenerator = { "idem-step" })
        store.beginReview(
            threadId = "thread-step",
            action = "giveAdvance",
            resourceId = "emp-1",
            flowId = "advance",
            step = 2,
            formValues = mapOf("amount" to "1000"),
            reviewTitle = "Give advance?",
            reviewRows = listOf(ReviewRow("Employee", "Asha")),
            reviewWarning = null,
        )
        store.beginSend("thread-step")
        store.requireStepUp("thread-step", "Step-up required")
        val granted = store.attachGrant("thread-step", "grant-42")
        assertEquals(PendingStatus.DRAFT, granted.status)
        assertEquals("grant-42", granted.grant)
        assertEquals("idem-step", granted.idempotencyKey)

        val sending = store.beginSend("thread-step")
        assertEquals("grant-42", sending.grant)
        assertEquals("idem-step", sending.idempotencyKey)
    }

    @Test
    fun `A02-02 partial result stays recoverable with same key`() {
        val backing = InMemoryKeyValueStore()
        val keys = ArrayDeque(listOf("idem-a", "idem-b"))
        val store = PendingActionStore(
            store = backing,
            keyGenerator = { keys.removeFirst() },
        )
        store.beginReview(
            threadId = "thread-2",
            action = "markAttendance",
            resourceId = "site-1",
            flowId = "attendance",
            step = 1,
            formValues = linkedMapOf("site" to "Tower A"),
            reviewTitle = "Save attendance?",
            reviewRows = emptyList(),
            reviewWarning = null,
        )
        store.beginSend("thread-2")
        val partial = store.complete(
            threadId = "thread-2",
            status = PendingStatus.PARTIAL,
            message = "1 row was rejected.",
            requestId = "req-123",
        )
        assertEquals(PendingStatus.PARTIAL, partial.status)
        assertEquals("req-123", partial.requestId)
        val reloaded = PendingActionStore(backing, keyGenerator = { "idem-unused" }).load("thread-2")
        assertNotNull(reloaded)
        assertEquals("idem-a", reloaded!!.idempotencyKey)
        assertEquals(PendingStatus.PARTIAL, reloaded.status)
    }
}
