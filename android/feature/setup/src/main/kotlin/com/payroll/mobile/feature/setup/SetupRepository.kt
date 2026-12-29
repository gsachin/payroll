package com.payroll.mobile.feature.setup

import com.payroll.mobile.network.ApiException
import java.security.MessageDigest
import java.util.UUID

class SetupRepository(
    private val remote: SetupRemote,
    val access: SetupAccess,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
) {
    private fun requireWrite() {
        if (!access.canWrite || access.readOnly) {
            throw ApiException(
                code = "FORBIDDEN",
                message = "You do not have permission to perform this action.",
                requestId = null,
                status = 403,
            )
        }
    }

    private fun requireArchiveDelete() {
        requireWrite()
        if (!access.canArchiveDelete) {
            throw ApiException(
                code = "FORBIDDEN",
                message = "You do not have permission to perform this action.",
                requestId = null,
                status = 403,
            )
        }
    }

    suspend fun listPeople(query: String? = null): List<SetupPerson> = remote.listPeople(query)

    suspend fun getPerson(id: String): SetupPerson = remote.getPerson(id)

    suspend fun createPerson(input: PersonCreateInput): SetupPerson {
        requireWrite()
        return remote.createPerson(idGenerator(), input)
    }

    suspend fun updatePerson(
        id: String,
        input: PersonUpdateInput,
        pin: String,
    ): SetupPerson {
        requireWrite()
        val grant = remote.verifyStepUp("updatePerson", id, pin)
        return remote.updatePerson(idGenerator(), id, grant, input)
    }

    suspend fun deletePerson(id: String, pin: String) {
        requireArchiveDelete()
        val grant = remote.verifyStepUp("deleteTestPerson", id, pin)
        remote.deleteTestPerson(idGenerator(), id, grant)
    }

    suspend fun archivePerson(
        id: String,
        version: Int,
        reason: String,
        pin: String,
    ): SetupPerson {
        requireArchiveDelete()
        val grant = remote.verifyStepUp("archivePerson", id, pin)
        return remote.archivePerson(
            idempotencyKey = idGenerator(),
            id = id,
            grant = grant,
            input = ArchivePersonInput(reason = reason, version = version),
        )
    }

    suspend fun listClients(): List<SetupClient> = remote.listClients()

    suspend fun createClient(input: ClientInput): SetupClient {
        requireWrite()
        return remote.createClient(idGenerator(), input)
    }

    suspend fun updateClient(id: String, input: ClientInput): SetupClient {
        requireWrite()
        return remote.updateClient(idGenerator(), id, input)
    }

    suspend fun listProjects(): List<SetupProject> = remote.listProjects()

    suspend fun createProject(input: ProjectInput): SetupProject {
        requireWrite()
        return remote.createProject(idGenerator(), input)
    }

    suspend fun updateProject(id: String, input: ProjectInput): SetupProject {
        requireWrite()
        return remote.updateProject(idGenerator(), id, input)
    }

    suspend fun listJobRoles(): List<SetupJobRole> = remote.listJobRoles()

    suspend fun createJobRole(input: JobRoleInput): SetupJobRole {
        requireWrite()
        return remote.createJobRole(idGenerator(), input)
    }

    suspend fun updateJobRole(id: String, input: JobRoleInput): SetupJobRole {
        requireWrite()
        return remote.updateJobRole(idGenerator(), id, input)
    }

    suspend fun listPlacements(): List<SetupPlacement> = remote.listPlacements()

    suspend fun createPlacement(input: PlacementInput): SetupPlacement {
        requireWrite()
        return remote.createPlacement(idGenerator(), input)
    }

    suspend fun updatePlacement(id: String, input: PlacementInput): SetupPlacement {
        requireWrite()
        return remote.updatePlacement(idGenerator(), id, input)
    }

    suspend fun importSpreadsheet(
        fileName: String,
        contentType: String,
        bytes: ByteArray,
    ): ImportPreview {
        requireWrite()
        val ticket = remote.createUpload(
            idGenerator(),
            UploadInput(
                fileName = fileName,
                contentType = contentType,
                sizeBytes = bytes.size,
            ),
        )
        remote.uploadSignedUrl(ticket.uploadUrl, contentType, bytes)
        val sha256 = MessageDigest.getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { "%02x".format(it) }
        val fileId = remote.finalizeUpload(idGenerator(), ticket.fileId, sha256)
        return remote.previewImport(idGenerator(), fileId)
    }

    suspend fun commitImport(batchId: String): ImportPreview {
        requireWrite()
        return remote.commitImport(idGenerator(), batchId)
    }
}
