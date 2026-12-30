package com.payroll.mobile.feature.setup

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollPalette
import com.payroll.mobile.designsystem.PayrollTextField
import com.payroll.mobile.designsystem.PayrollTopBar
import com.payroll.mobile.designsystem.PayrollDateField
import com.payroll.mobile.designsystem.PayrollDates
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun SetupRoute(
    viewModel: SetupViewModel,
    toolId: String? = null,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    LaunchedEffect(toolId) {
        when (toolId) {
            "find_person" -> viewModel.openSection(SetupSection.PEOPLE)
            "people_setup" -> viewModel.openSection(SetupSection.CLIENTS)
            "import_people" -> {
                viewModel.openSection(SetupSection.PEOPLE)
                viewModel.showImport()
            }
            "add_person" -> {
                viewModel.openSection(SetupSection.PEOPLE)
                viewModel.showAddPerson()
            }
            "archive_user" -> viewModel.openSection(SetupSection.PEOPLE)
            else -> viewModel.openSection(SetupSection.PEOPLE)
        }
    }
    SetupShell(
        state = state,
        onBack = onBack,
        onOpenSection = viewModel::openSection,
        onRefresh = viewModel::refresh,
        onQueryChange = viewModel::updatePeopleQuery,
        onSearch = viewModel::searchPeople,
        onShowAddPerson = viewModel::showAddPerson,
        onShowPerson = viewModel::showPerson,
        onShowAddClient = viewModel::showAddClient,
        onShowAddProject = viewModel::showAddProject,
        onShowJobRole = { viewModel.showJobRole() },
        onShowAssignPerson = viewModel::showAssignPerson,
        onShowImport = viewModel::showImport,
        onCloseSheet = viewModel::closeSheet,
        onFieldChange = viewModel::updateField,
        onSubmitPerson = viewModel::submitPerson,
        onSubmitClient = viewModel::submitClient,
        onSubmitProject = viewModel::submitProject,
        onSubmitRole = viewModel::submitJobRole,
        onSubmitPlacement = viewModel::submitPlacement,
        onUpdatePerson = viewModel::updateSelectedPerson,
        onArchivePerson = viewModel::archiveSelectedPerson,
        onDeletePerson = viewModel::deleteSelectedPerson,
        onUploadImport = viewModel::uploadImport,
        onCommitImport = viewModel::commitImport,
    )
}

@Composable
fun SetupShell(
    state: SetupUiState,
    onBack: () -> Unit,
    onOpenSection: (SetupSection) -> Unit,
    onRefresh: () -> Unit,
    onQueryChange: (String) -> Unit,
    onSearch: () -> Unit,
    onShowAddPerson: () -> Unit,
    onShowPerson: (SetupPerson) -> Unit,
    onShowAddClient: () -> Unit,
    onShowAddProject: () -> Unit,
    onShowJobRole: () -> Unit,
    onShowAssignPerson: () -> Unit,
    onShowImport: () -> Unit,
    onCloseSheet: () -> Unit,
    onFieldChange: (String, String) -> Unit,
    onSubmitPerson: () -> Unit,
    onSubmitClient: () -> Unit,
    onSubmitProject: () -> Unit,
    onSubmitRole: () -> Unit,
    onSubmitPlacement: () -> Unit,
    onUpdatePerson: (String) -> Unit,
    onArchivePerson: (String, String) -> Unit,
    onDeletePerson: (String) -> Unit,
    onUploadImport: (String, String, ByteArray) -> Unit,
    onCommitImport: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = PayrollPalette.ScreenBackground,
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Column(modifier = Modifier.fillMaxSize()) {
                PayrollTopBar(
                    title = sheetTitle(state.copy(activeSheet = SetupSheet.NONE), strings),
                    onBack = onBack,
                    backLabel = strings.back,
                )
                SetupStatusBanner(state = state, onRefresh = onRefresh)
                if (state.section == SetupSection.PEOPLE) {
                    FindPersonScreen(
                        state = state,
                        onQueryChange = onQueryChange,
                        onSearch = onSearch,
                        onRefresh = onRefresh,
                        onShowAddPerson = onShowAddPerson,
                        onShowImport = onShowImport,
                        onShowPerson = onShowPerson,
                    )
                } else {
                    ClientsProjectsScreen(
                        state = state,
                        onOpenSection = onOpenSection,
                        onRefresh = onRefresh,
                        onShowAddClient = onShowAddClient,
                        onShowAddProject = onShowAddProject,
                        onShowJobRole = onShowJobRole,
                        onShowAssignPerson = onShowAssignPerson,
                    )
                }
            }
            if (state.activeSheet != SetupSheet.NONE) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(PayrollPalette.Scrim)
                        .clickable(onClick = onCloseSheet),
                )
                Surface(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .fillMaxHeight(0.9f),
                    shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
                    color = PayrollPalette.Surface,
                ) {
                    Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 18.dp, end = 8.dp, top = 10.dp, bottom = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = sheetTitle(state, strings),
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .weight(1f)
                                    .payrollTalkBack(sheetTitle(state, strings), heading = true),
                            )
                            TextButton(
                                onClick = onCloseSheet,
                                modifier = Modifier
                                    .payrollButtonTarget()
                                    .payrollTalkBack(strings.close, role = Role.Button),
                            ) {
                                Text("×", style = MaterialTheme.typography.titleLarge)
                            }
                        }
                        when (state.activeSheet) {
                            SetupSheet.ADD_PERSON -> AddPersonScreen(
                                state = state,
                                onFieldChange = onFieldChange,
                                onSubmit = onSubmitPerson,
                            )
                            SetupSheet.PERSON_DETAIL -> PersonDetailSheet(
                                state = state,
                                onFieldChange = onFieldChange,
                                onUpdate = onUpdatePerson,
                                onArchive = onArchivePerson,
                                onDelete = onDeletePerson,
                            )
                            SetupSheet.ADD_CLIENT -> AddClientSheet(
                                state = state,
                                onFieldChange = onFieldChange,
                                onSubmit = onSubmitClient,
                            )
                            SetupSheet.ADD_PROJECT -> AddProjectSheet(
                                state = state,
                                onFieldChange = onFieldChange,
                                onSubmit = onSubmitProject,
                            )
                            SetupSheet.JOB_ROLE -> RoleFormSheet(
                                state = state,
                                onFieldChange = onFieldChange,
                                onSubmit = onSubmitRole,
                            )
                            SetupSheet.ASSIGN_PERSON -> AssignPeopleSheet(
                                state = state,
                                onFieldChange = onFieldChange,
                                onSubmit = onSubmitPlacement,
                            )
                            SetupSheet.IMPORT_PREVIEW -> ImportPreviewScreen(
                                state = state,
                                onChooseFile = onUploadImport,
                                onCommit = onCommitImport,
                            )
                            SetupSheet.NONE -> Unit
                        }
                    }
                }
            }
        }
    }
}

private fun sheetTitle(state: SetupUiState, strings: PayrollStrings): String =
    when (state.activeSheet) {
        SetupSheet.ADD_PERSON -> strings.addPerson
        SetupSheet.PERSON_DETAIL -> state.selectedPerson?.fullName ?: strings.person
        SetupSheet.ADD_CLIENT -> strings.addClient
        SetupSheet.ADD_PROJECT -> strings.addProject
        SetupSheet.JOB_ROLE -> strings.jobRoleRates
        SetupSheet.ASSIGN_PERSON -> strings.assignPeople
        SetupSheet.IMPORT_PREVIEW -> strings.importSpreadsheet
        SetupSheet.NONE -> when (state.section) {
            SetupSection.PEOPLE -> strings.findPerson
            SetupSection.CLIENTS -> strings.clientsProjects
            SetupSection.PROJECTS -> strings.projects
            SetupSection.ROLES -> strings.jobRoles
            SetupSection.PLACEMENTS -> strings.placements
        }
    }

@Composable
private fun SetupStatusBanner(
    state: SetupUiState,
    onRefresh: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
        if (state.access.readOnly) {
            Text(
                text = strings.readOnlyRole,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .padding(bottom = 8.dp)
                    .payrollTalkBack(strings.readOnlyRole, liveStatus = true),
            )
        }
        if (state.denied) {
            Text(
                text = strings.noPermission,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier
                    .padding(bottom = 4.dp)
                    .payrollTalkBack(strings.noPermission, liveStatus = true),
            )
        }
        val error = state.errorMessage
        if (error != null) {
            Column(modifier = Modifier.padding(bottom = 8.dp)) {
                Text(
                    text = error,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.payrollTalkBack(error, liveStatus = true),
                )
                if (!state.requestId.isNullOrBlank()) {
                    Text(
                        text = "${strings.requestId}: ${state.requestId}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                TextButton(
                    onClick = onRefresh,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.tryAgain, role = Role.Button),
                ) {
                    Text(strings.tryAgain)
                }
            }
        }
        if (state.conflictCurrent != null) {
            Text(
                text = state.conflictCurrent,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier
                    .padding(bottom = 8.dp)
                    .payrollTalkBack(state.conflictCurrent, liveStatus = true),
            )
        }
        if (state.savedMessage != null) {
            Text(
                text = state.savedMessage,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .padding(bottom = 8.dp)
                    .payrollTalkBack(state.savedMessage, liveStatus = true),
            )
        }
    }
}

@Composable
private fun LoadingRow() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator(modifier = Modifier.size(32.dp))
    }
}

@Composable
private fun EmptyRow(message: String) {
    Text(
        text = message,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.padding(16.dp),
    )
}

@Composable
private fun FindPersonScreen(
    state: SetupUiState,
    onQueryChange: (String) -> Unit,
    onSearch: () -> Unit,
    onRefresh: () -> Unit,
    onShowAddPerson: () -> Unit,
    onShowImport: () -> Unit,
    onShowPerson: (SetupPerson) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.showWriteActions()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(
                    onClick = onShowAddPerson,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(strings.addPerson)
                }
                OutlinedButton(
                    onClick = onShowImport,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(strings.importButton)
                }
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = state.peopleQuery,
                onValueChange = onQueryChange,
                label = { Text(strings.searchPeopleHint) },
                singleLine = true,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp),
            )
            TextButton(
                onClick = onSearch,
                modifier = Modifier
                    .padding(start = 8.dp)
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.searchButton)
            }
        }
        when {
            state.loading -> LoadingRow()
            state.people.isEmpty() && state.errorMessage == null -> EmptyRow(strings.noPeopleFound)
            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.people, key = { it.id }) { person ->
                    PersonCard(person = person, onClick = { onShowPerson(person) })
                }
            }
        }
    }
}

private fun SetupUiState.showWriteActions(): Boolean =
    access.canWrite && !access.readOnly

@Composable
private fun PersonCard(
    person: SetupPerson,
    onClick: () -> Unit,
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clickable(onClick = onClick),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(text = person.fullName, fontWeight = FontWeight.SemiBold)
            Text(
                text = "${person.role} · ${person.status}",
                style = MaterialTheme.typography.bodySmall,
            )
            if (!person.email.isNullOrBlank() || !person.mobile.isNullOrBlank()) {
                Text(
                    text = listOfNotNull(person.email, person.mobile).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun ClientsProjectsScreen(
    state: SetupUiState,
    onOpenSection: (SetupSection) -> Unit,
    onRefresh: () -> Unit,
    onShowAddClient: () -> Unit,
    onShowAddProject: () -> Unit,
    onShowJobRole: () -> Unit,
    onShowAssignPerson: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val sections = listOf(
        SetupSection.CLIENTS to strings.clientsTab,
        SetupSection.PROJECTS to strings.projects,
        SetupSection.ROLES to strings.rolesTab,
        SetupSection.PLACEMENTS to strings.placements,
    )
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            sections.forEach { (section, label) ->
                val selected = state.section == section
                if (selected) {
                    Button(
                        onClick = { onOpenSection(section) },
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(label, role = Role.Tab),
                    ) {
                        Text(label)
                    }
                } else {
                    OutlinedButton(
                        onClick = { onOpenSection(section) },
                        modifier = Modifier
                            .payrollButtonTarget()
                            .payrollTalkBack(label, role = Role.Tab),
                    ) {
                        Text(label)
                    }
                }
            }
        }
        when (state.section) {
            SetupSection.CLIENTS -> ClientsList(state, onShowAddClient)
            SetupSection.PROJECTS -> ProjectsList(state, onShowAddProject)
            SetupSection.ROLES -> RolesList(state, onShowJobRole)
            SetupSection.PLACEMENTS -> PlacementsList(state, onShowAssignPerson)
            SetupSection.PEOPLE -> FindPersonScreen(
                state = state,
                onQueryChange = {},
                onSearch = onRefresh,
                onRefresh = onRefresh,
                onShowAddPerson = {},
                onShowImport = {},
                onShowPerson = {},
            )
        }
    }
}

@Composable
private fun ClientsList(state: SetupUiState, onShowAddClient: () -> Unit) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.showWriteActions()) {
            Button(
                onClick = onShowAddClient,
                modifier = Modifier
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.addClient)
            }
        }
        when {
            state.loading -> LoadingRow()
            state.clients.isEmpty() -> EmptyRow(strings.noClientsYet)
            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.clients, key = { it.id }) { client ->
                    SetupItemCard(
                        title = client.name,
                        subtitle = "${client.city}, ${client.state} · ${client.stateCode}",
                    )
                }
            }
        }
    }
}

@Composable
private fun ProjectsList(state: SetupUiState, onShowAddProject: () -> Unit) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.showWriteActions()) {
            Button(
                onClick = onShowAddProject,
                modifier = Modifier
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.addProject)
            }
        }
        when {
            state.loading -> LoadingRow()
            state.projects.isEmpty() -> EmptyRow(strings.noProjectsYet)
            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.projects, key = { it.id }) { project ->
                    SetupItemCard(
                        title = project.name,
                        subtitle = "${project.kind} · ${project.status} · ${strings.startsPrefix} ${PayrollDates.format(project.startDate)}",
                    )
                }
            }
        }
    }
}

@Composable
private fun RolesList(state: SetupUiState, onShowJobRole: () -> Unit) {
    val strings = LocalPayrollStrings.current
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.showWriteActions()) {
            Button(
                onClick = onShowJobRole,
                modifier = Modifier
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.addJobRole)
            }
        }
        when {
            state.loading -> LoadingRow()
            state.roles.isEmpty() -> EmptyRow(strings.noJobRolesYet)
            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.roles, key = { it.id }) { role ->
                    SetupItemCard(
                        title = "${role.name} (${role.code})",
                        subtitle = "${strings.billPrefix} ₹${PaiseFormat.formatInr(role.billRatePaise)} · " +
                            "${strings.costPrefix} ₹${PaiseFormat.formatInr(role.costRatePaise)} · " +
                            "${strings.nightSuffix} ₹${PaiseFormat.formatInr(role.nightAllowancePaise)}",
                    )
                }
            }
        }
    }
}

@Composable
private fun PlacementsList(state: SetupUiState, onShowAssignPerson: () -> Unit) {
    val strings = LocalPayrollStrings.current
    val peopleById = state.people.associateBy { it.id }
    val projectsById = state.projects.associateBy { it.id }
    val rolesById = state.roles.associateBy { it.id }
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.showWriteActions()) {
            Button(
                onClick = onShowAssignPerson,
                modifier = Modifier
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.assignPerson)
            }
        }
        when {
            state.loading -> LoadingRow()
            state.placements.isEmpty() -> EmptyRow(strings.noPlacementsYet)
            else -> LazyColumn(modifier = Modifier.fillMaxSize()) {
                items(state.placements, key = { it.id }) { placement ->
                    SetupItemCard(
                        title = peopleById[placement.employeeId]?.fullName ?: placement.employeeId,
                        subtitle = "${projectsById[placement.projectId]?.name ?: placement.projectId} · " +
                            "${rolesById[placement.jobRoleId]?.name ?: placement.jobRoleId} · " +
                            "${strings.fromPrefix} ${PayrollDates.format(placement.startDate)}",
                    )
                }
            }
        }
    }
}

@Composable
private fun SetupItemCard(title: String, subtitle: String) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(text = title, fontWeight = FontWeight.SemiBold)
            Text(text = subtitle, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun FormContainer(
    state: SetupUiState,
    content: @Composable () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (state.access.readOnly) {
            Text(
                text = strings.readOnlyChanges,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        val error = state.errorMessage
        if (error != null) {
            Column {
                Text(text = error, color = MaterialTheme.colorScheme.error)
                if (!state.requestId.isNullOrBlank()) {
                    Text(
                        text = "${strings.requestId}: ${state.requestId}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        if (state.conflictCurrent != null) {
            Text(text = state.conflictCurrent, color = MaterialTheme.colorScheme.error)
        }
        if (state.savedMessage != null) {
            Text(text = state.savedMessage, color = MaterialTheme.colorScheme.primary)
        }
        content()
    }
}

@Composable
private fun SetupTextField(
    form: SetupFormState?,
    field: String,
    label: String,
    enabled: Boolean,
    onFieldChange: (String, String) -> Unit,
    keyboardType: KeyboardType = KeyboardType.Text,
    singleLine: Boolean = true,
) {
    val value = form?.values?.get(field).orEmpty()
    val error = form?.errorFor(field)
    PayrollTextField(
        value = value,
        onValueChange = { onFieldChange(field, it) },
        label = label,
        enabled = enabled,
        singleLine = singleLine,
        isError = error != null,
        supportingText = error,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun SetupDateField(
    form: SetupFormState?,
    field: String,
    label: String,
    enabled: Boolean,
    onFieldChange: (String, String) -> Unit,
) {
    PayrollDateField(
        label = label,
        isoValue = form?.values?.get(field).orEmpty(),
        onIsoChange = { onFieldChange(field, it) },
        enabled = enabled,
        error = form?.errorFor(field),
    )
}

@Composable
private fun AddPersonScreen(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.showWriteActions() && !state.submitting
    val form = state.form
    FormContainer(state) {
        if (form?.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
        }
        SetupTextField(form, "fullName", strings.fullName, editable, onFieldChange)
        SetupTextField(form, "role", strings.fieldRoleChoice, editable, onFieldChange)
        SetupTextField(form, "email", strings.fieldEmail, editable, onFieldChange, KeyboardType.Email)
        SetupTextField(form, "mobile", strings.mobileLabel, editable, onFieldChange, KeyboardType.Phone)
        SetupDateField(form, "joinedOn", strings.fieldJoinedOn, editable, onFieldChange)
        SetupTextField(form, "bankAccountName", strings.bankAccountName, editable, onFieldChange)
        SetupTextField(form, "bankAccountNumber", strings.bankAccountNumber, editable, onFieldChange, KeyboardType.Number)
        SetupTextField(form, "bankIfsc", strings.bankIfsc, editable, onFieldChange)
        SetupTextField(form, "idNumber", strings.idNumberPrefix, editable, onFieldChange)
        SetupTextField(form, "address", strings.fieldAddress, editable, onFieldChange, singleLine = false)
        Button(
            onClick = onSubmit,
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.createPerson)
        }
    }
}

@Composable
private fun PersonDetailSheet(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onUpdate: (String) -> Unit,
    onArchive: (String, String) -> Unit,
    onDelete: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val person = state.selectedPerson ?: return
    val editable = state.showWriteActions() && !state.submitting
    var pin by remember(person.id) { mutableStateOf("") }
    var archiveReason by remember(person.id) { mutableStateOf("") }
    val form = state.form
    FormContainer(state) {
        Text(
            text = "${strings.statusLabel}: ${person.status} · ${strings.versionLabel}: ${person.version}",
            style = MaterialTheme.typography.bodySmall,
        )
        if (person.bankLast4 != null) {
            Text(text = "${strings.bankAccountEndingPrefix} ${person.bankLast4}", style = MaterialTheme.typography.bodySmall)
        }
        if (person.idLast4 != null) {
            Text(text = "${strings.idEndingPrefix} ${person.idLast4}", style = MaterialTheme.typography.bodySmall)
        }
        SetupTextField(form, "fullName", strings.fullName, editable, onFieldChange)
        SetupTextField(form, "role", strings.fieldRole, editable, onFieldChange)
        SetupTextField(form, "email", strings.fieldEmail, editable, onFieldChange, KeyboardType.Email)
        SetupTextField(form, "mobile", strings.mobileLabel, editable, onFieldChange, KeyboardType.Phone)
        OutlinedTextField(
            value = pin,
            onValueChange = { pin = it.filter(Char::isDigit).take(4) },
            label = { Text(strings.stepUpPin) },
            enabled = editable,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        )
        if (state.stepUpAction != null) {
            Text(
                text = state.stepUpAction.label,
                color = MaterialTheme.colorScheme.error,
            )
        }
        if (state.access.canArchiveDelete) {
            OutlinedTextField(
                value = archiveReason,
                onValueChange = { archiveReason = it },
                label = { Text(strings.archiveReason) },
                enabled = editable,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            )
        }
        Button(
            onClick = { onUpdate(pin) },
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.updatePerson)
        }
        if (state.access.canArchiveDelete) {
            OutlinedButton(
                onClick = { onArchive(archiveReason, pin) },
                enabled = editable && archiveReason.isNotBlank() && pin.length == 4,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.archivePerson)
            }
            OutlinedButton(
                onClick = { onDelete(pin) },
                enabled = editable && pin.length == 4 && person.status == "TEST",
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.deleteTestUser)
            }
            if (person.status != "TEST") {
                Text(
                    text = strings.deleteTestOnlyNote,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun AddClientSheet(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.showWriteActions() && !state.submitting
    val form = state.form
    FormContainer(state) {
        if (form?.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
        }
        SetupTextField(form, "name", strings.fieldClientName, editable, onFieldChange)
        SetupTextField(form, "addressLine", strings.fieldAddressLine, editable, onFieldChange)
        SetupTextField(form, "city", strings.fieldCity, editable, onFieldChange)
        SetupTextField(form, "state", strings.fieldState, editable, onFieldChange)
        SetupTextField(form, "stateCode", strings.fieldStateCode, editable, onFieldChange)
        SetupTextField(form, "pinCode", strings.fieldPinCode, editable, onFieldChange, KeyboardType.Number)
        SetupTextField(form, "country", strings.fieldCountry, editable, onFieldChange)
        SetupTextField(form, "gstin", strings.fieldGstin, editable, onFieldChange)
        SetupTextField(form, "contactName", strings.fieldContactName, editable, onFieldChange)
        SetupTextField(form, "contactMobile", strings.fieldContactMobile, editable, onFieldChange, KeyboardType.Phone)
        Button(
            onClick = onSubmit,
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.createClient)
        }
    }
}

@Composable
private fun AddProjectSheet(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.showWriteActions() && !state.submitting
    val form = state.form
    FormContainer(state) {
        if (form?.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
        }
        SetupTextField(form, "kind", strings.fieldKind, editable, onFieldChange)
        SetupTextField(form, "clientId", strings.fieldClientId, editable, onFieldChange)
        SetupTextField(form, "name", strings.fieldProjectName, editable, onFieldChange)
        SetupTextField(form, "status", strings.statusLabel, editable, onFieldChange)
        SetupDateField(form, "startDate", strings.fieldStartDate, editable, onFieldChange)
        SetupDateField(form, "endDate", strings.fieldEndDate, editable, onFieldChange)
        SetupTextField(form, "siteAddress", strings.fieldSiteAddress, editable, onFieldChange)
        SetupTextField(form, "siteCity", strings.fieldSiteCity, editable, onFieldChange)
        SetupTextField(form, "siteState", strings.fieldSiteState, editable, onFieldChange)
        SetupTextField(form, "siteStateCode", strings.fieldSiteStateCode, editable, onFieldChange)
        SetupTextField(form, "sitePinCode", strings.fieldSitePinCode, editable, onFieldChange, KeyboardType.Number)
        Button(
            onClick = onSubmit,
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.createProject)
        }
    }
}

@Composable
private fun RoleFormSheet(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.showWriteActions() && !state.submitting
    val form = state.form
    FormContainer(state) {
        if (form?.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
        }
        SetupTextField(form, "code", strings.fieldRoleCode, editable, onFieldChange)
        SetupTextField(form, "name", strings.fieldRoleName, editable, onFieldChange)
        SetupTextField(form, "billRate", strings.fieldBillRate, editable, onFieldChange, KeyboardType.Decimal)
        SetupTextField(form, "costRate", strings.fieldCostRate, editable, onFieldChange, KeyboardType.Decimal)
        SetupTextField(form, "nightAllowance", strings.fieldNightAllowance, editable, onFieldChange, KeyboardType.Decimal)
        SetupTextField(form, "otherAllowance", strings.fieldOtherAllowance, editable, onFieldChange, KeyboardType.Decimal)
        Button(
            onClick = onSubmit,
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.saveJobRole)
        }
    }
}

@Composable
private fun AssignPeopleSheet(
    state: SetupUiState,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val editable = state.showWriteActions() && !state.submitting
    val form = state.form
    FormContainer(state) {
        if (form?.formError != null) {
            Text(text = form.formError, color = MaterialTheme.colorScheme.error)
        }
        SetupTextField(form, "employeeId", strings.fieldEmployee, editable, onFieldChange)
        SetupTextField(form, "projectId", strings.projectLabel, editable, onFieldChange)
        SetupTextField(form, "jobRoleId", strings.fieldJobRole, editable, onFieldChange)
        SetupTextField(form, "supervisorId", strings.fieldSupervisor, editable, onFieldChange)
        SetupDateField(form, "startDate", strings.fieldStartDate, editable, onFieldChange)
        SetupDateField(form, "endDate", strings.fieldEndDate, editable, onFieldChange)
        SetupTextField(form, "weeklyOffDays", strings.fieldWeeklyOffDays, editable, onFieldChange)
        Button(
            onClick = onSubmit,
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.savingLabel else strings.assignPerson)
        }
    }
}

@Composable
private fun ImportPreviewScreen(
    state: SetupUiState,
    onChooseFile: (String, String, ByteArray) -> Unit,
    onCommit: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val editable = state.showWriteActions() && !state.submitting
    val picker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                val loaded = readSelectedFile(context, uri)
                if (loaded != null) {
                    onChooseFile(loaded.first, loaded.second, loaded.third)
                }
            }
        }
    }
    FormContainer(state) {
        Text(strings.uploadSpreadsheetHint, style = MaterialTheme.typography.bodyMedium)
        Button(
            onClick = { picker.launch(arrayOf("*/*")) },
            enabled = editable,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp),
        ) {
            Text(if (state.submitting) strings.uploadingLabel else strings.chooseSpreadsheet)
        }
        val preview = state.importPreview
        if (preview != null) {
            Text(
                text = "${strings.importPreviewSummaryPrefix} ${preview.createCount} · " +
                    "${strings.importPreviewUpdatePrefix} ${preview.updateCount} · " +
                    "${strings.importPreviewSkipPrefix} ${preview.skipCount}",
                fontWeight = FontWeight.SemiBold,
            )
            preview.rows.forEach { row ->
                Card(
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text("${strings.rowPrefix} ${row.rowNo}: ${row.action}")
                        row.errors.forEach { error ->
                            Text(
                                text = "${error.path}: ${error.message}",
                                color = MaterialTheme.colorScheme.error,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(4.dp))
            Button(
                onClick = onCommit,
                enabled = editable,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(strings.commitImport)
            }
        }
    }
}

private suspend fun readSelectedFile(
    context: Context,
    uri: Uri,
): Triple<String, String, ByteArray>? = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return@withContext null
    val mime = resolver.getType(uri) ?: "application/octet-stream"
    val displayName = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        }
        ?: "import.xlsx"
    Triple(displayName, mime, bytes)
}
