package com.payroll.mobile.feature.setup

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Client
import com.payroll.mobile.network.generated.FinalizeReq
import com.payroll.mobile.network.generated.ImportUpload
import com.payroll.mobile.network.generated.JobRole
import com.payroll.mobile.network.generated.Person
import com.payroll.mobile.network.generated.PersonPatch
import com.payroll.mobile.network.generated.PersonReq
import com.payroll.mobile.network.generated.Placement
import com.payroll.mobile.network.generated.Project
import com.payroll.mobile.network.generated.ReasonReq
import com.payroll.mobile.network.generated.UploadReq
import com.payroll.mobile.network.generated.VerifyReq

interface SetupRemote {
    suspend fun listPeople(query: String?): List<SetupPerson>
    suspend fun createPerson(idempotencyKey: String, input: PersonCreateInput): SetupPerson
    suspend fun getPerson(id: String): SetupPerson
    suspend fun updatePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: PersonUpdateInput,
    ): SetupPerson

    suspend fun deleteTestPerson(idempotencyKey: String, id: String, grant: String)
    suspend fun archivePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: ArchivePersonInput,
    ): SetupPerson

    suspend fun verifyStepUp(action: String, resourceId: String?, pin: String): String

    suspend fun listClients(): List<SetupClient>
    suspend fun createClient(idempotencyKey: String, input: ClientInput): SetupClient
    suspend fun updateClient(idempotencyKey: String, id: String, input: ClientInput): SetupClient

    suspend fun listProjects(): List<SetupProject>
    suspend fun createProject(idempotencyKey: String, input: ProjectInput): SetupProject
    suspend fun updateProject(idempotencyKey: String, id: String, input: ProjectInput): SetupProject

    suspend fun listJobRoles(): List<SetupJobRole>
    suspend fun createJobRole(idempotencyKey: String, input: JobRoleInput): SetupJobRole
    suspend fun updateJobRole(idempotencyKey: String, id: String, input: JobRoleInput): SetupJobRole

    suspend fun listPlacements(): List<SetupPlacement>
    suspend fun createPlacement(idempotencyKey: String, input: PlacementInput): SetupPlacement
    suspend fun updatePlacement(
        idempotencyKey: String,
        id: String,
        input: PlacementInput,
    ): SetupPlacement

    suspend fun createUpload(idempotencyKey: String, input: UploadInput): UploadTicket
    suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray)
    suspend fun finalizeUpload(idempotencyKey: String, fileId: String, sha256: String): String
    suspend fun previewImport(idempotencyKey: String, fileId: String): ImportPreview
    suspend fun commitImport(idempotencyKey: String, batchId: String): ImportPreview
}

class NetworkSetupRemote(
    private val apiClient: ApiClient,
) : SetupRemote {
    override suspend fun listPeople(query: String?): List<SetupPerson> =
        apiClient.execute { listPeople(q = query) }.map { it.toModel() }

    override suspend fun createPerson(
        idempotencyKey: String,
        input: PersonCreateInput,
    ): SetupPerson = apiClient.execute {
        createPerson(
            Idempotency_Key = idempotencyKey,
            body = PersonReq(
                fullName = input.fullName,
                role = input.role,
                email = input.email,
                mobile = input.mobile,
                joinedOn = input.joinedOn,
                bankAccountName = input.bankAccountName,
                bankAccountNumber = input.bankAccountNumber,
                bankIfsc = input.bankIfsc,
                idNumber = input.idNumber,
                address = input.address,
            ),
        )
    }.toModel()

    override suspend fun getPerson(id: String): SetupPerson =
        apiClient.execute { getPerson(id) }.toModel()

    override suspend fun updatePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: PersonUpdateInput,
    ): SetupPerson = apiClient.execute {
        updatePerson(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = PersonPatch(
                fullName = input.fullName,
                role = input.role,
                email = input.email,
                mobile = input.mobile,
                version = input.version,
            ),
        )
    }.toModel()

    override suspend fun deleteTestPerson(idempotencyKey: String, id: String, grant: String) {
        apiClient.execute {
            deleteTestPerson(
                id = id,
                Idempotency_Key = idempotencyKey,
                X_Step_Up_Grant = grant,
            )
        }
    }

    override suspend fun archivePerson(
        idempotencyKey: String,
        id: String,
        grant: String,
        input: ArchivePersonInput,
    ): SetupPerson = apiClient.execute {
        archivePerson(
            id = id,
            Idempotency_Key = idempotencyKey,
            X_Step_Up_Grant = grant,
            body = ReasonReq(reason = input.reason, version = input.version),
        )
    }.toModel()

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String = apiClient.execute {
        stepUpVerify(
            VerifyReq(action = action, resourceId = resourceId, pin = pin),
        )
    }.grant

    override suspend fun listClients(): List<SetupClient> =
        apiClient.execute { listClients() }.map { it.toModel() }

    override suspend fun createClient(idempotencyKey: String, input: ClientInput): SetupClient =
        apiClient.execute {
            createClient(
                Idempotency_Key = idempotencyKey,
                body = input.toBody(),
            )
        }.toModel()

    override suspend fun updateClient(
        idempotencyKey: String,
        id: String,
        input: ClientInput,
    ): SetupClient = apiClient.execute {
        updateClient(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun listProjects(): List<SetupProject> =
        apiClient.execute { listProjects() }.map { it.toModel() }

    override suspend fun createProject(
        idempotencyKey: String,
        input: ProjectInput,
    ): SetupProject = apiClient.execute {
        createProject(
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun updateProject(
        idempotencyKey: String,
        id: String,
        input: ProjectInput,
    ): SetupProject = apiClient.execute {
        updateProject(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun listJobRoles(): List<SetupJobRole> =
        apiClient.execute { listJobRoles() }.map { it.toModel() }

    override suspend fun createJobRole(
        idempotencyKey: String,
        input: JobRoleInput,
    ): SetupJobRole = apiClient.execute {
        createJobRole(
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun updateJobRole(
        idempotencyKey: String,
        id: String,
        input: JobRoleInput,
    ): SetupJobRole = apiClient.execute {
        updateJobRole(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun listPlacements(): List<SetupPlacement> =
        apiClient.execute { listPlacements() }.map { it.toModel() }

    override suspend fun createPlacement(
        idempotencyKey: String,
        input: PlacementInput,
    ): SetupPlacement = apiClient.execute {
        createPlacement(
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun updatePlacement(
        idempotencyKey: String,
        id: String,
        input: PlacementInput,
    ): SetupPlacement = apiClient.execute {
        updatePlacement(
            id = id,
            Idempotency_Key = idempotencyKey,
            body = input.toBody(),
        )
    }.toModel()

    override suspend fun createUpload(
        idempotencyKey: String,
        input: UploadInput,
    ): UploadTicket = apiClient.execute {
        createUpload(
            Idempotency_Key = idempotencyKey,
            body = UploadReq(
                kind = input.kind,
                fileName = input.fileName,
                contentType = input.contentType,
                sizeBytes = input.sizeBytes,
            ),
        )
    }.let { UploadTicket(it.fileId, it.uploadUrl, it.expiresAt) }

    override suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray) {
        apiClient.uploadSignedUrl(url = url, contentType = contentType, bytes = bytes)
    }

    override suspend fun finalizeUpload(
        idempotencyKey: String,
        fileId: String,
        sha256: String,
    ): String = apiClient.execute {
        finalizeUpload(
            id = fileId,
            Idempotency_Key = idempotencyKey,
            body = FinalizeReq(sha256 = sha256),
        )
    }.fileId

    override suspend fun previewImport(idempotencyKey: String, fileId: String): ImportPreview =
        apiClient.execute {
            previewImport(
                Idempotency_Key = idempotencyKey,
                body = ImportUpload(fileId = fileId),
            )
        }.toModel()

    override suspend fun commitImport(idempotencyKey: String, batchId: String): ImportPreview =
        apiClient.execute {
            commitImport(
                batchId = batchId,
                Idempotency_Key = idempotencyKey,
            )
        }.toModel()
}

private fun Person.toModel() = SetupPerson(
    id = id,
    fullName = fullName,
    role = role,
    status = status,
    version = version,
    email = email,
    mobile = mobile,
    joinedOn = joinedOn,
    exitedOn = exitedOn,
    bankLast4 = bankLast4,
    idLast4 = idLast4,
)

private fun Client.toModel() = SetupClient(
    id = id.orEmpty(),
    name = name,
    addressLine = addressLine,
    city = city,
    state = state,
    stateCode = stateCode,
    pinCode = pinCode,
    country = country,
    gstin = gstin,
    contactName = contactName,
    contactMobile = contactMobile,
    status = status,
    version = version,
)

private fun Project.toModel() = SetupProject(
    id = id.orEmpty(),
    kind = kind,
    clientId = clientId,
    name = name,
    status = status,
    startDate = startDate,
    endDate = endDate,
    siteAddress = siteAddress,
    siteCity = siteCity,
    siteState = siteState,
    siteStateCode = siteStateCode,
    sitePinCode = sitePinCode,
    version = version,
)

private fun JobRole.toModel() = SetupJobRole(
    id = id.orEmpty(),
    code = code,
    name = name,
    billRatePaise = billRatePaise,
    costRatePaise = costRatePaise,
    nightAllowancePaise = nightAllowancePaise,
    otherAllowancePaise = otherAllowancePaise,
    active = active ?: true,
    version = version ?: 1,
)

private fun Placement.toModel() = SetupPlacement(
    id = id.orEmpty(),
    employeeId = employeeId,
    projectId = projectId,
    jobRoleId = jobRoleId,
    startDate = startDate,
    endDate = endDate,
    supervisorId = supervisorId,
    billRatePaise = billRatePaise,
    costRatePaise = costRatePaise,
    nightAllowancePaise = nightAllowancePaise,
    otherAllowancePaise = otherAllowancePaise,
    defaultNightShift = defaultNightShift ?: false,
    weeklyOffDays = weeklyOffDays.orEmpty(),
    version = version,
)

private fun ClientInput.toBody() = Client(
    id = null,
    name = name,
    addressLine = addressLine,
    city = city,
    state = state,
    stateCode = stateCode,
    pinCode = pinCode,
    country = country,
    gstin = gstin,
    contactName = contactName,
    contactMobile = contactMobile,
    version = version,
)

private fun ProjectInput.toBody() = Project(
    id = null,
    kind = kind,
    clientId = clientId,
    name = name,
    status = status,
    startDate = startDate,
    endDate = endDate,
    siteAddress = siteAddress,
    siteCity = siteCity,
    siteState = siteState,
    siteStateCode = siteStateCode,
    sitePinCode = sitePinCode,
    version = version,
)

private fun JobRoleInput.toBody() = JobRole(
    id = null,
    code = code,
    name = name,
    billRatePaise = billRatePaise,
    costRatePaise = costRatePaise,
    nightAllowancePaise = nightAllowancePaise,
    otherAllowancePaise = otherAllowancePaise,
    active = active,
    version = version,
)

private fun PlacementInput.toBody() = Placement(
    id = null,
    employeeId = employeeId,
    projectId = projectId,
    jobRoleId = jobRoleId,
    supervisorId = supervisorId,
    startDate = startDate,
    endDate = endDate,
    billRatePaise = billRatePaise,
    costRatePaise = costRatePaise,
    nightAllowancePaise = nightAllowancePaise,
    otherAllowancePaise = otherAllowancePaise,
    defaultNightShift = defaultNightShift,
    weeklyOffDays = weeklyOffDays,
    version = version,
)

private fun com.payroll.mobile.network.generated.ImportPreview.toModel() = ImportPreview(
    batchId = batchId,
    rows = rows.map { row ->
        ImportRowResult(
            rowNo = row.rowNo,
            action = row.action,
            errors = row.errors.orEmpty(),
        )
    },
    createCount = createCount,
    updateCount = updateCount,
    skipCount = skipCount,
)
