package com.payroll.mobile.feature.setup

import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.FieldError
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeSetupRemote : SetupRemote {
    var nextError: ApiException? = null
    var listCalls = 0
    var writeCalls = 0

    private suspend fun <T> write(block: () -> T): T {
        nextError?.let { error ->
            nextError = null
            throw error
        }
        writeCalls += 1
        return block()
    }

    override suspend fun listPeople(query: String?): List<SetupPerson> {
        listCalls += 1
        return emptyList()
    }

    override suspend fun createPerson(
        idempotencyKey: String,
        input: PersonCreateInput,
    ): SetupPerson = write { samplePerson(input.fullName) }

    override suspend fun getPerson(id: String): SetupPerson = samplePerson("Asha")

    override suspend fun updatePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: PersonUpdateInput,
    ): SetupPerson = write { samplePerson(input.fullName ?: "Asha") }

    override suspend fun deleteTestPerson(
        idempotencyKey: String,
        id: String,
        grant: String,
    ) {
        write { Unit }
    }

    override suspend fun archivePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: ArchivePersonInput,
    ): SetupPerson = write { samplePerson("Asha").copy(status = "ARCHIVED") }

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String {
        if (pin != "1234") {
            throw ApiException("STEP_UP_INVALID", "PIN is incorrect.", null, 400)
        }
        return "grant-$action"
    }

    override suspend fun listClients(): List<SetupClient> {
        listCalls += 1
        return emptyList()
    }

    override suspend fun createClient(
        idempotencyKey: String,
        input: ClientInput,
    ): SetupClient = write { sampleClient(input.name) }

    override suspend fun updateClient(
        idempotencyKey: String,
        id: String,
        input: ClientInput,
    ): SetupClient = write { sampleClient(input.name) }

    override suspend fun listProjects(): List<SetupProject> {
        listCalls += 1
        return emptyList()
    }

    override suspend fun createProject(
        idempotencyKey: String,
        input: ProjectInput,
    ): SetupProject = write { sampleProject(input.name) }

    override suspend fun updateProject(
        idempotencyKey: String,
        id: String,
        input: ProjectInput,
    ): SetupProject = write { sampleProject(input.name) }

    override suspend fun listJobRoles(): List<SetupJobRole> {
        listCalls += 1
        return emptyList()
    }

    override suspend fun createJobRole(
        idempotencyKey: String,
        input: JobRoleInput,
    ): SetupJobRole = write { sampleRole(input.name) }

    override suspend fun updateJobRole(
        idempotencyKey: String,
        id: String,
        input: JobRoleInput,
    ): SetupJobRole = write { sampleRole(input.name) }

    override suspend fun listPlacements(): List<SetupPlacement> {
        listCalls += 1
        return emptyList()
    }

    override suspend fun createPlacement(
        idempotencyKey: String,
        input: PlacementInput,
    ): SetupPlacement = write { samplePlacement(input.projectId) }

    override suspend fun updatePlacement(
        idempotencyKey: String,
        id: String,
        input: PlacementInput,
    ): SetupPlacement = write { samplePlacement(input.projectId) }

    override suspend fun createUpload(
        idempotencyKey: String,
        input: UploadInput,
    ): UploadTicket {
        writeCalls += 1
        return UploadTicket("file-1", "http://localhost/upload", "2026-12-29T12:00:00Z")
    }

    override suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray) {
        writeCalls += 1
    }

    override suspend fun finalizeUpload(
        idempotencyKey: String,
        fileId: String,
        sha256: String,
    ): String = "file-1"

    override suspend fun previewImport(
        idempotencyKey: String,
        fileId: String,
    ): ImportPreview = ImportPreview(
        batchId = "batch-1",
        rows = listOf(ImportRowResult(2, "CREATE", emptyList())),
        createCount = 1,
        updateCount = 0,
        skipCount = 0,
    )

    override suspend fun commitImport(
        idempotencyKey: String,
        batchId: String,
    ): ImportPreview = previewImport(idempotencyKey, "file-1")

    private fun samplePerson(name: String) = SetupPerson(
        id = "person-1",
        fullName = name,
        role = "EMPLOYEE",
        status = "ACTIVE",
        version = 1,
    )

    private fun sampleClient(name: String) = SetupClient(
        id = "client-1",
        name = name,
        addressLine = "1 Main Road",
        city = "Pune",
        state = "Maharashtra",
        stateCode = "MH",
        pinCode = "411001",
        country = "IN",
        status = "ACTIVE",
        version = 1,
    )

    private fun sampleProject(name: String) = SetupProject(
        id = "project-1",
        kind = "CLIENT",
        clientId = "client-1",
        name = name,
        status = "ACTIVE",
        startDate = "2026-04-01",
        version = 1,
    )

    private fun sampleRole(name: String) = SetupJobRole(
        id = "role-1",
        code = "GUARD",
        name = name,
        billRatePaise = 10000,
        costRatePaise = 8000,
        nightAllowancePaise = 1000,
        otherAllowancePaise = 0,
        active = true,
        version = 1,
    )

    private fun samplePlacement(projectId: String) = SetupPlacement(
        id = "placement-1",
        employeeId = "person-1",
        projectId = projectId,
        jobRoleId = "role-1",
        startDate = "2026-04-01",
        defaultNightShift = false,
        weeklyOffDays = listOf(7),
        version = 1,
    )
}

class PeopleSetupScreensTest {
    private val adminAccess = SetupAccess.forRole(
        role = "ADMIN",
        capabilities = setOf(
            "auth.self",
            "admin.org",
            "people.view",
            "accounts.archive_delete",
        ),
    )

    private val viewerAccess = SetupAccess.forRole(
        role = "VIEWER",
        capabilities = setOf(
            "auth.self",
            "overview.view",
            "people.view",
            "payroll.view",
            "invoices.view",
            "files.view_download",
        ),
    )

    @Test
    fun `A04-01 server field errors shown`() = runBlocking {
        val remote = FakeSetupRemote()
        val repository = SetupRepository(
            remote = remote,
            access = adminAccess,
            idGenerator = { "id-1" },
        )

        val clientForm = SetupFormState.forKind(
            kind = SetupFormKind.CLIENT,
            initialValues = mapOf("name" to "Acme", "addressLine" to "1 Main Road"),
        )
        remote.nextError = ApiException(
            code = "VALIDATION_FAILED",
            message = "Request validation failed.",
            requestId = "req-client",
            status = 400,
            fields = listOf(FieldError("city", "REQUIRED", "city is required.")),
        )
        val clientError = runCatching {
            repository.createClient(
                ClientInput(
                    name = "Acme",
                    addressLine = "1 Main Road",
                    city = "",
                    state = "Maharashtra",
                    stateCode = "MH",
                    pinCode = "411001",
                    country = "IN",
                ),
            )
        }.exceptionOrNull() as ApiException
        val clientAfter = clientForm.applyServerError(clientError)
        assertEquals("city is required.", clientAfter.errorFor("city"))
        assertTrue(clientAfter.hasError("city"))
        assertEquals("Acme", clientAfter.values["name"])
        assertEquals("1 Main Road", clientAfter.values["addressLine"])
        assertEquals("req-client", clientAfter.requestId)
        assertEquals("Request validation failed.", clientAfter.formError)

        val personForm = SetupFormState.forKind(
            kind = SetupFormKind.PERSON,
            initialValues = mapOf("fullName" to "Asha", "role" to "EMPLOYEE"),
        )
        remote.nextError = ApiException(
            code = "VALIDATION_FAILED",
            message = "Request validation failed.",
            requestId = "req-person",
            status = 400,
            fields = listOf(
                FieldError("mobile", "INVALID", "mobile must be a valid 10-digit Indian mobile number."),
            ),
        )
        val personError = runCatching {
            repository.createPerson(
                PersonCreateInput(
                    fullName = "Asha",
                    role = "EMPLOYEE",
                    joinedOn = "2026-04-01",
                    mobile = "123",
                ),
            )
        }.exceptionOrNull() as ApiException
        val personAfter = personForm.applyServerError(personError)
        assertEquals(
            "mobile must be a valid 10-digit Indian mobile number.",
            personAfter.errorFor("mobile"),
        )
        assertFalse(personAfter.hasError("fullName"))
        assertEquals("Asha", personAfter.values["fullName"])
        assertEquals("req-person", personAfter.requestId)

        val projectForm = SetupFormState.forKind(
            kind = SetupFormKind.PROJECT,
            initialValues = mapOf("name" to "Tower A", "kind" to "CLIENT"),
        )
        remote.nextError = ApiException(
            code = "VALIDATION_FAILED",
            message = "Request validation failed.",
            requestId = "req-project",
            status = 400,
            fields = listOf(FieldError("clientId", "REQUIRED", "clientId is required for CLIENT projects.")),
        )
        val projectError = runCatching {
            repository.createProject(
                ProjectInput(
                    kind = "CLIENT",
                    name = "Tower A",
                    status = "ACTIVE",
                    startDate = "2026-04-01",
                ),
            )
        }.exceptionOrNull() as ApiException
        val projectAfter = projectForm.applyServerError(projectError)
        assertEquals(
            "clientId is required for CLIENT projects.",
            projectAfter.errorFor("clientId"),
        )
        assertEquals("Tower A", projectAfter.values["name"])
        assertEquals("req-project", projectAfter.requestId)

        val roleForm = SetupFormState.forKind(
            kind = SetupFormKind.JOB_ROLE,
            initialValues = mapOf("code" to "GUARD", "name" to "Security Guard"),
        )
        remote.nextError = ApiException(
            code = "VALIDATION_FAILED",
            message = "Request validation failed.",
            requestId = "req-role",
            status = 400,
            fields = listOf(FieldError("code", "INVALID", "code is required.")),
        )
        val roleError = runCatching {
            repository.createJobRole(
                JobRoleInput(
                    code = "",
                    name = "Security Guard",
                    billRatePaise = 10000,
                    costRatePaise = 8000,
                    nightAllowancePaise = 1000,
                    otherAllowancePaise = 0,
                    active = true,
                ),
            )
        }.exceptionOrNull() as ApiException
        val roleAfter = roleForm.applyServerError(roleError)
        assertEquals("code is required.", roleAfter.errorFor("code"))
        assertEquals("Security Guard", roleAfter.values["name"])
        assertEquals("req-role", roleAfter.requestId)

        val placementForm = SetupFormState.forKind(
            kind = SetupFormKind.PLACEMENT,
            initialValues = mapOf("projectId" to "project-1", "startDate" to "2026-04-01"),
        )
        remote.nextError = ApiException(
            code = "VALIDATION_FAILED",
            message = "Request validation failed.",
            requestId = "req-placement",
            status = 400,
            fields = listOf(FieldError("startDate", "INVALID", "startDate must be a YYYY-MM-DD date.")),
        )
        val placementError = runCatching {
            repository.createPlacement(
                PlacementInput(
                    employeeId = "person-1",
                    projectId = "project-1",
                    jobRoleId = "role-1",
                    startDate = "bad-date",
                ),
            )
        }.exceptionOrNull() as ApiException
        val placementAfter = placementForm.applyServerError(placementError)
        assertEquals(
            "startDate must be a YYYY-MM-DD date.",
            placementAfter.errorFor("startDate"),
        )
        assertEquals("project-1", placementAfter.values["projectId"])
        assertEquals("req-placement", placementAfter.requestId)

        val screen = SetupScreenState.forForm(SetupFormKind.CLIENT, adminAccess, clientAfter)
        assertEquals("city is required.", screen.fieldError("city"))
        assertNotNull(screen.formError)
    }

    @Test
    fun `A04-02 viewer is read-only`() = runBlocking {
        assertTrue(viewerAccess.readOnly)
        assertFalse(viewerAccess.canWrite)
        assertTrue(viewerAccess.canViewPeople)
        assertFalse(viewerAccess.canManagePeople)

        val remote = FakeSetupRemote()
        val repository = SetupRepository(
            remote = remote,
            access = viewerAccess,
            idGenerator = { "viewer-id" },
        )
        repository.listPeople()
        repository.listClients()
        repository.listProjects()
        assertEquals(3, remote.listCalls)
        assertEquals(0, remote.writeCalls)

        val writeAttempts: List<suspend () -> Unit> = listOf(
            {
                repository.createPerson(
                    PersonCreateInput("Asha", "EMPLOYEE", "2026-04-01", email = "asha@example.com"),
                )
            },
            {
                repository.createClient(
                    ClientInput(
                        name = "Acme",
                        addressLine = "1 Main Road",
                        city = "Pune",
                        state = "Maharashtra",
                        stateCode = "MH",
                        pinCode = "411001",
                        country = "IN",
                    ),
                )
            },
            {
                repository.createProject(
                    ProjectInput(kind = "INTERNAL", name = "Office", status = "ACTIVE", startDate = "2026-04-01"),
                )
            },
            {
                repository.createJobRole(
                    JobRoleInput(
                        code = "GUARD",
                        name = "Guard",
                        billRatePaise = 10000,
                        costRatePaise = 8000,
                        nightAllowancePaise = 0,
                        otherAllowancePaise = 0,
                        active = true,
                    ),
                )
            },
            {
                repository.createPlacement(
                    PlacementInput(
                        employeeId = "person-1",
                        projectId = "project-1",
                        jobRoleId = "role-1",
                        startDate = "2026-04-01",
                    ),
                )
            },
            { repository.deletePerson("person-1", "1234") },
            { repository.archivePerson("person-1", 1, "Left", "1234") },
        )
        for (attempt in writeAttempts) {
            val result = runCatching { attempt() }
            assertTrue("Viewer write must fail", result.isFailure)
            val error = result.exceptionOrNull()
            assertTrue(error is ApiException)
            assertEquals("FORBIDDEN", (error as ApiException).code)
        }
        assertEquals(0, remote.writeCalls)

        val peopleScreen = SetupScreenState.forSection(SetupSection.PEOPLE, viewerAccess)
        assertTrue(peopleScreen.readOnly)
        assertFalse(peopleScreen.showWriteActions)
        val clientsScreen = SetupScreenState.forSection(SetupSection.CLIENTS, viewerAccess)
        assertTrue(clientsScreen.readOnly)
        assertFalse(clientsScreen.showWriteActions)
        val adminScreen = SetupScreenState.forSection(SetupSection.CLIENTS, adminAccess)
        assertFalse(adminScreen.readOnly)
        assertTrue(adminScreen.showWriteActions)
    }
}
