package com.payroll.mobile.feature.setup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class SetupUiState(
    val access: SetupAccess,
    val section: SetupSection = SetupSection.PEOPLE,
    val loading: Boolean = false,
    val people: List<SetupPerson> = emptyList(),
    val clients: List<SetupClient> = emptyList(),
    val projects: List<SetupProject> = emptyList(),
    val roles: List<SetupJobRole> = emptyList(),
    val placements: List<SetupPlacement> = emptyList(),
    val peopleQuery: String = "",
    val form: SetupFormState? = null,
    val activeSheet: SetupSheet = SetupSheet.NONE,
    val selectedPerson: SetupPerson? = null,
    val importPreview: ImportPreview? = null,
    val stepUpAction: StepUpAction? = null,
    val submitting: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val savedMessage: String? = null,
    val conflictCurrent: String? = null,
    val successRequestId: String? = null,
)

data class StepUpAction(
    val action: String,
    val resourceId: String,
    val label: String,
)

enum class SetupSheet {
    NONE,
    ADD_PERSON,
    PERSON_DETAIL,
    ADD_CLIENT,
    ADD_PROJECT,
    JOB_ROLE,
    ASSIGN_PERSON,
    IMPORT_PREVIEW,
}

class SetupViewModel(
    private val repository: SetupRepository,
) : ViewModel() {
    val access: SetupAccess = repository.access

    private val _uiState = MutableStateFlow(
        SetupUiState(
            access = access,
            form = SetupFormState.forKind(
                kind = SetupFormKind.PERSON,
                initialValues = mapOf("role" to "EMPLOYEE"),
            ),
        ),
    )
    val uiState: StateFlow<SetupUiState> = _uiState.asStateFlow()

    fun openSection(section: SetupSection) {
        _uiState.value = _uiState.value.copy(
            section = section,
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
            conflictCurrent = null,
        )
        loadSection(section)
    }

    fun refresh() {
        loadSection(_uiState.value.section)
    }

    private fun loadSection(section: SetupSection) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(loading = true, errorMessage = null, requestId = null)
            try {
                when (section) {
                    SetupSection.PEOPLE -> {
                        val people = repository.listPeople(_uiState.value.peopleQuery.ifBlank { null })
                        _uiState.value = _uiState.value.copy(loading = false, people = people)
                    }
                    SetupSection.CLIENTS -> {
                        val clients = repository.listClients()
                        val projects = repository.listProjects()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            clients = clients,
                            projects = projects,
                        )
                    }
                    SetupSection.PROJECTS -> {
                        val projects = repository.listProjects()
                        val clients = repository.listClients()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            projects = projects,
                            clients = clients,
                        )
                    }
                    SetupSection.ROLES -> {
                        val roles = repository.listJobRoles()
                        _uiState.value = _uiState.value.copy(loading = false, roles = roles)
                    }
                    SetupSection.PLACEMENTS -> {
                        val placements = repository.listPlacements()
                        val people = repository.listPeople(null)
                        val projects = repository.listProjects()
                        val roles = repository.listJobRoles()
                        _uiState.value = _uiState.value.copy(
                            loading = false,
                            placements = placements,
                            people = people,
                            projects = projects,
                            roles = roles,
                        )
                    }
                }
            } catch (error: ApiException) {
                handleError(error)
            }
        }
    }

    fun updatePeopleQuery(value: String) {
        _uiState.value = _uiState.value.copy(peopleQuery = value)
    }

    fun searchPeople() {
        loadSection(SetupSection.PEOPLE)
    }

    fun showAddPerson() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.ADD_PERSON,
            form = SetupFormState.forKind(
                SetupFormKind.PERSON,
                mapOf("role" to "EMPLOYEE"),
            ),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showPerson(person: SetupPerson) {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.PERSON_DETAIL,
            selectedPerson = person,
            form = SetupFormState.forKind(
                SetupFormKind.PERSON,
                mapOf(
                    "fullName" to person.fullName,
                    "role" to person.role,
                    "email" to person.email.orEmpty(),
                    "mobile" to person.mobile.orEmpty(),
                    "joinedOn" to person.joinedOn.orEmpty(),
                ),
            ),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showAddClient() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.ADD_CLIENT,
            form = SetupFormState.forKind(
                SetupFormKind.CLIENT,
                mapOf("country" to "IN"),
            ),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showAddProject() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.ADD_PROJECT,
            form = SetupFormState.forKind(
                SetupFormKind.PROJECT,
                mapOf("kind" to "CLIENT", "status" to "ACTIVE"),
            ),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showJobRole(role: SetupJobRole? = null) {
        val values = if (role == null) {
            mapOf("active" to "true")
        } else {
            mapOf(
                "code" to role.code,
                "name" to role.name,
                "billRate" to PaiseFormat.formatInr(role.billRatePaise),
                "costRate" to PaiseFormat.formatInr(role.costRatePaise),
                "nightAllowance" to PaiseFormat.formatInr(role.nightAllowancePaise),
                "otherAllowance" to PaiseFormat.formatInr(role.otherAllowancePaise),
                "active" to role.active.toString(),
            )
        }
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.JOB_ROLE,
            form = SetupFormState.forKind(SetupFormKind.JOB_ROLE, values),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showAssignPerson() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.ASSIGN_PERSON,
            form = SetupFormState.forKind(SetupFormKind.PLACEMENT),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun showImport() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.IMPORT_PREVIEW,
            importPreview = null,
            form = SetupFormState.forKind(SetupFormKind.PERSON),
            errorMessage = null,
            requestId = null,
            denied = false,
        )
        if (!access.canWrite) {
            _uiState.value = _uiState.value.copy(
                denied = true,
                errorMessage = "You do not have permission to perform this action.",
            )
        }
    }

    fun closeSheet() {
        _uiState.value = _uiState.value.copy(
            activeSheet = SetupSheet.NONE,
            selectedPerson = null,
            stepUpAction = null,
            savedMessage = null,
            conflictCurrent = null,
        )
    }

    fun updateField(field: String, value: String) {
        val form = _uiState.value.form ?: return
        _uiState.value = _uiState.value.copy(
            form = form.withValue(field, value).copy(formError = null, requestId = null),
            errorMessage = null,
            requestId = null,
        )
    }

    fun submitPerson() {
        val form = _uiState.value.form ?: return
        val values = form.values
        submitForm(form) {
            repository.createPerson(
                PersonCreateInput(
                    fullName = values["fullName"].orEmpty().trim(),
                    role = values["role"].orEmpty().trim(),
                    joinedOn = values["joinedOn"].orEmpty().trim(),
                    email = values["email"]?.takeIf { it.isNotBlank() },
                    mobile = values["mobile"]?.takeIf { it.isNotBlank() },
                    bankAccountName = values["bankAccountName"]?.takeIf { it.isNotBlank() },
                    bankAccountNumber = values["bankAccountNumber"]?.takeIf { it.isNotBlank() },
                    bankIfsc = values["bankIfsc"]?.takeIf { it.isNotBlank() },
                    idNumber = values["idNumber"]?.takeIf { it.isNotBlank() },
                    address = values["address"]?.takeIf { it.isNotBlank() },
                ),
            )
            closeSheet()
            loadSection(SetupSection.PEOPLE)
        }
    }

    fun updateSelectedPerson(pin: String) {
        val person = _uiState.value.selectedPerson ?: return
        val form = _uiState.value.form ?: return
        val values = form.values
        submitForm(form) {
            repository.updatePerson(
                id = person.id,
                input = PersonUpdateInput(
                    fullName = values["fullName"]?.takeIf { it.isNotBlank() },
                    role = values["role"]?.takeIf { it.isNotBlank() },
                    email = values["email"],
                    mobile = values["mobile"],
                    version = person.version,
                ),
                pin = pin,
            )
            closeSheet()
            loadSection(SetupSection.PEOPLE)
        }
    }

    fun archiveSelectedPerson(reason: String, pin: String) {
        val person = _uiState.value.selectedPerson ?: return
        val form = _uiState.value.form ?: SetupFormState.forKind(SetupFormKind.PERSON)
        submitForm(form) {
            repository.archivePerson(
                id = person.id,
                version = person.version,
                reason = reason,
                pin = pin,
            )
            closeSheet()
            loadSection(SetupSection.PEOPLE)
        }
    }

    fun deleteSelectedPerson(pin: String) {
        val person = _uiState.value.selectedPerson ?: return
        val form = _uiState.value.form ?: SetupFormState.forKind(SetupFormKind.PERSON)
        submitForm(form) {
            repository.deletePerson(person.id, pin)
            closeSheet()
            loadSection(SetupSection.PEOPLE)
        }
    }

    fun submitClient() {
        val form = _uiState.value.form ?: return
        val values = form.values
        submitForm(form) {
            repository.createClient(
                ClientInput(
                    name = values["name"].orEmpty().trim(),
                    addressLine = values["addressLine"].orEmpty().trim(),
                    city = values["city"].orEmpty().trim(),
                    state = values["state"].orEmpty().trim(),
                    stateCode = values["stateCode"].orEmpty().trim(),
                    pinCode = values["pinCode"].orEmpty().trim(),
                    country = values["country"].orEmpty().trim(),
                    gstin = values["gstin"]?.takeIf { it.isNotBlank() },
                    contactName = values["contactName"]?.takeIf { it.isNotBlank() },
                    contactMobile = values["contactMobile"]?.takeIf { it.isNotBlank() },
                ),
            )
            closeSheet()
            loadSection(SetupSection.CLIENTS)
        }
    }

    fun submitProject() {
        val form = _uiState.value.form ?: return
        val values = form.values
        submitForm(form) {
            repository.createProject(
                ProjectInput(
                    kind = values["kind"].orEmpty().trim(),
                    clientId = values["clientId"]?.takeIf { it.isNotBlank() },
                    name = values["name"].orEmpty().trim(),
                    status = values["status"].orEmpty().trim().ifBlank { "ACTIVE" },
                    startDate = values["startDate"].orEmpty().trim(),
                    endDate = values["endDate"]?.takeIf { it.isNotBlank() },
                    siteAddress = values["siteAddress"]?.takeIf { it.isNotBlank() },
                    siteCity = values["siteCity"]?.takeIf { it.isNotBlank() },
                    siteState = values["siteState"]?.takeIf { it.isNotBlank() },
                    siteStateCode = values["siteStateCode"]?.takeIf { it.isNotBlank() },
                    sitePinCode = values["sitePinCode"]?.takeIf { it.isNotBlank() },
                ),
            )
            closeSheet()
            loadSection(SetupSection.PROJECTS)
        }
    }

    fun submitJobRole() {
        val form = _uiState.value.form ?: return
        val values = form.values
        val bill = PaiseFormat.parseInrToPaise(values["billRate"].orEmpty())
        val cost = PaiseFormat.parseInrToPaise(values["costRate"].orEmpty())
        val night = PaiseFormat.parseInrToPaise(values["nightAllowance"].orEmpty().ifBlank { "0" })
        val other = PaiseFormat.parseInrToPaise(values["otherAllowance"].orEmpty().ifBlank { "0" })
        val errors = linkedMapOf<String, String>()
        if (bill == null) errors["billRate"] = "Enter a rupee amount with up to 2 decimals."
        if (cost == null) errors["costRate"] = "Enter a rupee amount with up to 2 decimals."
        if (night == null) errors["nightAllowance"] = "Enter a rupee amount with up to 2 decimals."
        if (other == null) errors["otherAllowance"] = "Enter a rupee amount with up to 2 decimals."
        if (errors.isNotEmpty()) {
            _uiState.value = _uiState.value.copy(
                form = form.copy(fieldErrors = errors, formError = "Check the highlighted fields."),
            )
            return
        }
        submitForm(form) {
            repository.createJobRole(
                JobRoleInput(
                    code = values["code"].orEmpty().trim(),
                    name = values["name"].orEmpty().trim(),
                    billRatePaise = bill ?: 0L,
                    costRatePaise = cost ?: 0L,
                    nightAllowancePaise = night ?: 0L,
                    otherAllowancePaise = other ?: 0L,
                    active = (values["active"] ?: "true") == "true",
                ),
            )
            closeSheet()
            loadSection(SetupSection.ROLES)
        }
    }

    fun submitPlacement() {
        val form = _uiState.value.form ?: return
        val values = form.values
        submitForm(form) {
            repository.createPlacement(
                PlacementInput(
                    employeeId = values["employeeId"].orEmpty().trim(),
                    projectId = values["projectId"].orEmpty().trim(),
                    jobRoleId = values["jobRoleId"].orEmpty().trim(),
                    startDate = values["startDate"].orEmpty().trim(),
                    endDate = values["endDate"]?.takeIf { it.isNotBlank() },
                    supervisorId = values["supervisorId"]?.takeIf { it.isNotBlank() },
                    weeklyOffDays = values["weeklyOffDays"]
                        .orEmpty()
                        .split(",")
                        .mapNotNull { it.trim().toIntOrNull() },
                ),
            )
            closeSheet()
            loadSection(SetupSection.PLACEMENTS)
        }
    }

    fun uploadImport(fileName: String, contentType: String, bytes: ByteArray) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                submitting = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                savedMessage = null,
            )
            try {
                val preview = repository.importSpreadsheet(fileName, contentType, bytes)
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    importPreview = preview,
                )
            } catch (error: ApiException) {
                handleFormError(error)
            }
        }
    }

    fun commitImport() {
        val preview = _uiState.value.importPreview ?: return
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(submitting = true, errorMessage = null, requestId = null)
            try {
                val result = repository.commitImport(preview.batchId)
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    importPreview = result,
                    savedMessage = "Import committed: ${result.createCount} created, " +
                        "${result.updateCount} updated, ${result.skipCount} skipped.",
                )
            } catch (error: ApiException) {
                handleFormError(error)
            }
        }
    }

    private fun submitForm(
        form: SetupFormState,
        action: suspend () -> Unit,
    ) {
        viewModelScope.launch {
            if (!access.canWrite || access.readOnly) {
                _uiState.value = _uiState.value.copy(
                    denied = true,
                    errorMessage = "You do not have permission to perform this action.",
                    form = form,
                )
                return@launch
            }
            _uiState.value = _uiState.value.copy(
                submitting = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                savedMessage = null,
                conflictCurrent = null,
                form = form.copy(submitting = true, fieldErrors = emptyMap(), formError = null),
            )
            try {
                action()
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    form = null,
                    savedMessage = "Saved.",
                )
            } catch (error: ApiException) {
                handleFormError(error)
            }
        }
    }

    private fun handleFormError(error: ApiException) {
        if (error.code == "STEP_UP_REQUIRED") {
            _uiState.value = _uiState.value.copy(
                submitting = false,
                errorMessage = "Confirm your identity with your PIN to continue.",
                requestId = error.requestId,
                stepUpAction = _uiState.value.selectedPerson?.let { person ->
                    StepUpAction(
                        action = _uiState.value.activeSheet.name,
                        resourceId = person.id,
                        label = "Confirm your identity to continue.",
                    )
                },
            )
            return
        }
        if (error.code == "FORBIDDEN") {
            _uiState.value = _uiState.value.copy(
                submitting = false,
                denied = true,
                errorMessage = error.message,
                requestId = error.requestId,
                form = _uiState.value.form?.applyServerError(error),
            )
            return
        }
        val form = _uiState.value.form
        _uiState.value = _uiState.value.copy(
            submitting = false,
            errorMessage = if (error.code == "VERSION_CONFLICT") {
                "This record changed on the server. Review the latest values and try again."
            } else {
                error.message
            },
            requestId = error.requestId,
            conflictCurrent = if (error.code == "VERSION_CONFLICT") {
                "Please refresh and review the current value before retrying."
            } else {
                null
            },
            form = form?.applyServerError(error),
        )
    }

    private fun handleError(error: ApiException) {
        _uiState.value = _uiState.value.copy(
            loading = false,
            errorMessage = error.message,
            requestId = error.requestId,
            denied = error.code == "FORBIDDEN",
        )
    }
}

class SetupViewModelFactory(
    private val repository: SetupRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T =
        SetupViewModel(repository) as T
}
