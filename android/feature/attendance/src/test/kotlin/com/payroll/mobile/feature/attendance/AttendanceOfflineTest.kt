package com.payroll.mobile.feature.attendance

import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class InMemoryAttendanceStore : AttendanceLocalStore {
    private val rosters = mutableMapOf<String, AttendanceRoster>()
    private val batches = linkedMapOf<String, PendingAttendanceBatch>()

    override suspend fun saveRoster(ownerUserId: String, roster: AttendanceRoster) {
        rosters[rosterKey(ownerUserId, roster.projectId, roster.date)] = roster
    }

    override suspend fun loadRoster(
        ownerUserId: String,
        projectId: String,
        date: String,
    ): AttendanceRoster? = rosters[rosterKey(ownerUserId, projectId, date)]

    override suspend fun saveBatch(batch: PendingAttendanceBatch) {
        batches[batch.id] = batch
    }

    override suspend fun loadBatch(batchId: String): PendingAttendanceBatch? = batches[batchId]

    override suspend fun nextPendingBatch(ownerUserId: String): PendingAttendanceBatch? =
        batches.values.firstOrNull { batch ->
            batch.ownerUserId == ownerUserId &&
                batch.state in setOf(
                    AttendanceBatchState.DRAFT,
                    AttendanceBatchState.SENDING,
                    AttendanceBatchState.RETRY,
                )
        }

    override suspend fun latestBatch(ownerUserId: String): PendingAttendanceBatch? =
        batches.values.lastOrNull { it.ownerUserId == ownerUserId }

    override suspend fun unsentCount(ownerUserId: String): Int =
        batches.values.count { batch ->
            batch.ownerUserId == ownerUserId &&
                batch.state in setOf(
                    AttendanceBatchState.DRAFT,
                    AttendanceBatchState.SENDING,
                    AttendanceBatchState.RETRY,
                )
        }

    override suspend fun clear(ownerUserId: String) {
        rosters.keys.removeAll { it.startsWith("$ownerUserId|") }
        batches.entries.removeAll { it.value.ownerUserId == ownerUserId }
    }

    private fun rosterKey(ownerUserId: String, projectId: String, date: String): String =
        "$ownerUserId|$projectId|$date"
}

private class FakeAttendanceRemote(
    var online: Boolean = true,
    var failNextAfterStore: Boolean = false,
) : AttendanceRemote {
    var projects: List<AttendanceProject> = listOf(
        AttendanceProject(id = "project-1", name = "Tower A"),
    )
    var roster: AttendanceRoster = AttendanceRoster(
        projectId = "project-1",
        date = "2026-12-25",
        locked = false,
        rows = listOf(
            AttendanceRosterRow(
                placementId = "placement-1",
                employeeId = "employee-1",
                name = "Asha Demo",
                dayId = null,
                status = null,
                isNightShift = false,
                version = 0,
                expected = true,
            ),
            AttendanceRosterRow(
                placementId = "placement-2",
                employeeId = "employee-2",
                name = "Ravi Sample",
                dayId = null,
                status = null,
                isNightShift = false,
                version = 0,
                expected = true,
            ),
        ),
    )
    var respond: (AttendanceBatchRequest) -> AttendanceBatchResponse = { request ->
        AttendanceBatchResponse(
            accepted = request.rows.mapIndexed { index, row ->
                AttendanceAccepted(
                    placementId = row.placementId,
                    dayId = "day-${index + 1}",
                    version = row.baseVersion + 1,
                )
            },
            rejected = emptyList(),
        )
    }
    val requests = mutableListOf<Pair<String, AttendanceBatchRequest>>()
    val effects = mutableListOf<String>()
    private val stored = mutableMapOf<String, AttendanceBatchResponse>()

    override suspend fun listProjects(): List<AttendanceProject> {
        ensureOnline()
        return projects
    }

    override suspend fun getRoster(projectId: String, date: String): AttendanceRoster {
        ensureOnline()
        return roster.copy(projectId = projectId, date = date)
    }

    override suspend fun markAttendance(
        idempotencyKey: String,
        request: AttendanceBatchRequest,
    ): AttendanceBatchResponse {
        ensureOnline()
        requests += idempotencyKey to request
        val response = if (idempotencyKey in stored) {
            stored.getValue(idempotencyKey)
        } else {
            val created = respond(request)
            stored[idempotencyKey] = created
            effects += idempotencyKey
            created
        }
        if (failNextAfterStore) {
            failNextAfterStore = false
            throw ApiException(
                code = "NETWORK_ERROR",
                message = "Network unavailable. Check your connection and try again.",
                requestId = null,
                status = 0,
            )
        }
        return response
    }

    private fun ensureOnline() {
        if (!online) {
            throw ApiException(
                code = "NETWORK_ERROR",
                message = "Network unavailable. Check your connection and try again.",
                requestId = null,
                status = 0,
            )
        }
    }
}

class AttendanceOfflineTest {
    private fun rosterWithTwoRows(): AttendanceRoster = AttendanceRoster(
        projectId = "project-1",
        date = "2026-12-25",
        locked = false,
        rows = listOf(
            AttendanceRosterRow(
                placementId = "placement-1",
                employeeId = "employee-1",
                name = "Asha Demo",
                dayId = null,
                status = null,
                isNightShift = false,
                version = 0,
                expected = true,
            ),
            AttendanceRosterRow(
                placementId = "placement-2",
                employeeId = "employee-2",
                name = "Ravi Sample",
                dayId = null,
                status = null,
                isNightShift = false,
                version = 0,
                expected = true,
            ),
        ),
    )

    @Test
    fun `A03-01 airplane mode then sync sends once`() = runBlocking {
        val store = InMemoryAttendanceStore()
        val remote = FakeAttendanceRemote(online = true)
        remote.roster = rosterWithTwoRows()
        val repository = AttendanceRepository(
            localStore = store,
            remote = remote,
            ownerUserId = "user-1",
            keyGenerator = { "idem-1" },
        )

        val cached = repository.refreshRoster("project-1", "2026-12-25")
        assertEquals(2, cached.rows.size)
        assertNotNull(store.loadRoster("user-1", "project-1", "2026-12-25"))

        remote.online = false
        val draft = repository.queueAttendance(
            projectId = "project-1",
            date = "2026-12-25",
            selections = listOf(
                AttendanceSelection(
                    placementId = "placement-1",
                    status = "ABSENT",
                    isNightShift = false,
                ),
                AttendanceSelection(
                    placementId = "placement-2",
                    status = "PRESENT",
                    isNightShift = false,
                ),
            ),
            online = false,
        )
        assertEquals("idem-1", draft.idempotencyKey)
        assertEquals(AttendanceBatchState.DRAFT, draft.state)
        assertEquals("ANDROID_OFFLINE", draft.source)
        assertEquals(1, repository.unsentCount())

        remote.online = true
        val outcome = repository.syncAll()
        assertTrue(outcome is AttendanceSyncOutcome.Synced)
        assertEquals(1, remote.requests.size)
        assertEquals("idem-1", remote.requests.single().first)
        assertEquals("ANDROID_OFFLINE", remote.requests.single().second.source)
        assertEquals(AttendanceBatchState.SAVED, store.loadBatch(draft.id)!!.state)
        assertEquals(0, repository.unsentCount())

        val second = repository.syncAll()
        assertTrue(second is AttendanceSyncOutcome.NothingPending)
        assertEquals(1, remote.requests.size)
    }

    @Test
    fun `A03-02 retry after lost response does not duplicate`() = runBlocking {
        val store = InMemoryAttendanceStore()
        val remote = FakeAttendanceRemote(online = true, failNextAfterStore = true)
        remote.roster = rosterWithTwoRows()
        val repository = AttendanceRepository(
            localStore = store,
            remote = remote,
            ownerUserId = "user-1",
            keyGenerator = { "idem-retry" },
        )
        repository.refreshRoster("project-1", "2026-12-25")

        val draft = repository.queueAttendance(
            projectId = "project-1",
            date = "2026-12-25",
            selections = listOf(
                AttendanceSelection("placement-1", "ABSENT", false),
            ),
            online = true,
        )
        assertEquals("ANDROID_ONLINE", draft.source)

        val first = repository.syncAll()
        assertTrue(first is AttendanceSyncOutcome.Retry)
        val pending = store.loadBatch(draft.id)!!
        assertEquals(AttendanceBatchState.RETRY, pending.state)
        assertEquals("idem-retry", pending.idempotencyKey)
        assertEquals(1, repository.unsentCount())

        val second = repository.syncAll()
        assertTrue(second is AttendanceSyncOutcome.Synced)
        assertEquals(listOf("idem-retry", "idem-retry"), remote.requests.map { it.first })
        assertEquals(listOf("idem-retry"), remote.effects)
        assertEquals(AttendanceBatchState.SAVED, store.loadBatch(draft.id)!!.state)
        assertEquals(0, repository.unsentCount())
    }

    @Test
    fun `A03-03 rejected rows show server value`() = runBlocking {
        val store = InMemoryAttendanceStore()
        val remote = FakeAttendanceRemote(online = true)
        remote.roster = rosterWithTwoRows()
        remote.respond = { request ->
            AttendanceBatchResponse(
                accepted = listOf(
                    AttendanceAccepted(
                        placementId = request.rows[0].placementId,
                        dayId = "day-1",
                        version = 1,
                    ),
                ),
                rejected = listOf(
                    AttendanceRejected(
                        placementId = "placement-2",
                        code = "VERSION_CONFLICT",
                        message = "Attendance was modified by another request.",
                        current = AttendanceRosterRow(
                            placementId = "placement-2",
                            employeeId = "employee-2",
                            name = "Ravi Sample",
                            dayId = "day-2",
                            status = "HALF_DAY",
                            isNightShift = false,
                            version = 3,
                            expected = true,
                        ),
                    ),
                ),
            )
        }
        val repository = AttendanceRepository(
            localStore = store,
            remote = remote,
            ownerUserId = "user-1",
            keyGenerator = { "idem-conflict" },
        )
        repository.refreshRoster("project-1", "2026-12-25")
        val draft = repository.queueAttendance(
            projectId = "project-1",
            date = "2026-12-25",
            selections = listOf(
                AttendanceSelection("placement-1", "ABSENT", false),
                AttendanceSelection("placement-2", "PRESENT", false),
            ),
            online = true,
        )

        val outcome = repository.syncAll()
        assertTrue(outcome is AttendanceSyncOutcome.Synced)
        val batch = store.loadBatch(draft.id)!!
        assertEquals(AttendanceBatchState.PARTIAL, batch.state)
        val rejectedRow = batch.rows.first { it.placementId == "placement-2" }
        assertEquals("VERSION_CONFLICT", rejectedRow.rejectCode)
        assertEquals("HALF_DAY", rejectedRow.currentStatus)
        assertEquals(3, rejectedRow.currentVersion)
        assertEquals("Ravi Sample", rejectedRow.currentName)

        val resultUi = AttendanceResultUi.from(batch)
        val rejectedUi = resultUi.rejected.single()
        assertEquals("HALF_DAY", rejectedUi.serverStatus)
        assertEquals(3, rejectedUi.serverVersion)
        assertEquals("Ravi Sample", rejectedUi.name)

        val cached = repository.cachedRoster("project-1", "2026-12-25")!!
        val cachedRow = cached.rows.first { it.placementId == "placement-2" }
        assertEquals("HALF_DAY", cachedRow.status)
        assertEquals(3, cachedRow.version)
        assertEquals("day-2", cachedRow.dayId)
    }

    @Test
    fun `A03-04 sign-out blocked with unsent batch`() = runBlocking {
        val store = InMemoryAttendanceStore()
        val remote = FakeAttendanceRemote(online = true)
        remote.roster = rosterWithTwoRows()
        val repository = AttendanceRepository(
            localStore = store,
            remote = remote,
            ownerUserId = "user-1",
            keyGenerator = { "idem-signout" },
        )
        repository.refreshRoster("project-1", "2026-12-25")
        remote.online = false
        val discardedDraft = repository.queueAttendance(
            projectId = "project-1",
            date = "2026-12-25",
            selections = listOf(AttendanceSelection("placement-1", "ABSENT", false)),
            online = false,
        )
        var cancelCalls = 0
        val guard = AttendanceSignOutGuard(
            ownerUserId = "user-1",
            localStore = store,
            sync = { repository.syncAll() },
            cancelWork = { cancelCalls += 1 },
        )

        val blocked = guard.attemptSignOut()
        assertTrue(blocked is SignOutDecision.Blocked)
        assertEquals(1, (blocked as SignOutDecision.Blocked).unsentCount)
        assertNotNull(store.loadBatch(discardedDraft.id))
        assertEquals(0, cancelCalls)

        val discarded = guard.discard()
        assertEquals(SignOutDecision.Allowed, discarded)
        assertNull(store.loadBatch(discardedDraft.id))
        assertEquals(0, repository.unsentCount())
        assertEquals(1, cancelCalls)

        remote.online = true
        repository.refreshRoster("project-1", "2026-12-25")
        remote.online = false
        val sentDraft = repository.queueAttendance(
            projectId = "project-1",
            date = "2026-12-25",
            selections = listOf(AttendanceSelection("placement-2", "HALF_DAY", false)),
            online = false,
        )
        val blockedAgain = guard.attemptSignOut()
        assertTrue(blockedAgain is SignOutDecision.Blocked)
        remote.online = true
        val sent = guard.sendNow()
        assertEquals(SignOutDecision.Allowed, sent)
        assertEquals(1, remote.requests.size)
        assertEquals("idem-signout", remote.requests.single().first)
        assertNull(store.loadBatch(sentDraft.id))
        assertEquals(2, cancelCalls)
        assertEquals(SignOutDecision.Allowed, guard.attemptSignOut())
    }
}
