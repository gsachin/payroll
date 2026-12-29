package com.payroll.mobile.feature.attendance

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack

@Composable
fun AttendanceRoute(
    viewModel: AttendanceViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    MarkAttendanceScreen(
        state = state,
        onBack = onBack,
        onRetryLoad = viewModel::retryLoad,
        onSelectProject = viewModel::selectProject,
        onDateChange = viewModel::updateDate,
        onApplyDate = viewModel::applyDateAndLoad,
        onCycleStatus = viewModel::cycleStatus,
        onToggleNightShift = viewModel::toggleNightShift,
        onReview = viewModel::reviewAttendance,
        onCloseReview = viewModel::closeReview,
        onConfirm = viewModel::confirmAttendance,
        onSyncNow = viewModel::syncNow,
    )
}

@Composable
fun MarkAttendanceScreen(
    state: AttendanceUiState,
    onBack: () -> Unit,
    onRetryLoad: () -> Unit,
    onSelectProject: (String) -> Unit,
    onDateChange: (String) -> Unit,
    onApplyDate: () -> Unit,
    onCycleStatus: (String) -> Unit,
    onToggleNightShift: (String) -> Unit,
    onReview: () -> Unit,
    onCloseReview: () -> Unit,
    onConfirm: () -> Unit,
    onSyncNow: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            AttendanceHeader(
                title = if (state.reviewVisible) strings.reviewAttendance else strings.attendanceTitle,
                onBack = if (state.reviewVisible) onCloseReview else onBack,
                backLabel = if (state.reviewVisible) strings.editLabel else strings.back,
            )
            if (state.reviewVisible) {
                ReviewAttendanceScreen(
                    state = state,
                    onConfirm = onConfirm,
                    onBack = onCloseReview,
                )
            } else {
                AttendanceContent(
                    state = state,
                    onRetryLoad = onRetryLoad,
                    onSelectProject = onSelectProject,
                    onDateChange = onDateChange,
                    onApplyDate = onApplyDate,
                    onCycleStatus = onCycleStatus,
                    onToggleNightShift = onToggleNightShift,
                    onReview = onReview,
                    onSyncNow = onSyncNow,
                )
            }
        }
    }
}

@Composable
private fun AttendanceHeader(
    title: String,
    onBack: () -> Unit,
    backLabel: String,
) {
    Surface(
        color = MaterialTheme.colorScheme.primary,
        contentColor = MaterialTheme.colorScheme.onPrimary,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(
                onClick = onBack,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(backLabel, role = Role.Button),
            ) {
                Text(
                    backLabel,
                    color = MaterialTheme.colorScheme.onPrimary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                title,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier
                    .weight(1f)
                    .payrollTalkBack(title, heading = true),
            )
        }
    }
}

@Composable
private fun AttendanceContent(
    state: AttendanceUiState,
    onRetryLoad: () -> Unit,
    onSelectProject: (String) -> Unit,
    onDateChange: (String) -> Unit,
    onApplyDate: () -> Unit,
    onCycleStatus: (String) -> Unit,
    onToggleNightShift: (String) -> Unit,
    onReview: () -> Unit,
    onSyncNow: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    if (state.loading) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(8.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(40.dp))
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    strings.loadingSites,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.payrollTalkBack(strings.loadingSites, liveStatus = true),
                )
            }
        }
        return
    }
    if (state.errorMessage != null && state.projects.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(8.dp),
            ) {
                Text(
                    strings.couldNotLoadAttendance,
                    style = MaterialTheme.typography.headlineSmall,
                    modifier = Modifier.payrollTalkBack(
                        strings.couldNotLoadAttendance,
                        heading = true,
                    ),
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(state.errorMessage, style = MaterialTheme.typography.bodyLarge)
                state.requestId?.let { requestId ->
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        "${strings.requestId}: $requestId",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(modifier = Modifier.height(16.dp))
                Button(
                    onClick = onRetryLoad,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.tryAgain, role = Role.Button),
                ) {
                    Text(strings.tryAgain)
                }
            }
        }
        return
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Column(
        modifier = Modifier
            .fillMaxWidth()
            .weight(1f)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        SitePicker(
            state = state,
            onSelectProject = onSelectProject,
        )
        DatePicker(
            state = state,
            onDateChange = onDateChange,
            onApplyDate = onApplyDate,
        )
        SyncStatusBar(state = state, onSyncNow = onSyncNow)
        if (state.offlineNotice) {
            Surface(
                color = MaterialTheme.colorScheme.tertiaryContainer,
                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    strings.offlineRoster,
                    modifier = Modifier
                        .padding(10.dp)
                        .payrollTalkBack(strings.offlineRoster, liveStatus = true),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        state.errorMessage?.let { message ->
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                contentColor = MaterialTheme.colorScheme.onErrorContainer,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    Text(
                        message,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.payrollTalkBack(message, liveStatus = true),
                    )
                    state.requestId?.let { requestId ->
                        Text(
                            "${strings.requestId}: $requestId",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    if (state.rosterRows.isNotEmpty()) {
                        TextButton(
                            onClick = onRetryLoad,
                            modifier = Modifier
                                .payrollButtonTarget()
                                .payrollTalkBack(strings.retry, role = Role.Button),
                        ) {
                            Text(strings.retry)
                        }
                    }
                }
            }
        }
        state.result?.let { result ->
            if (result.rejected.isEmpty()) {
                SavedAttendanceBanner(result)
            } else {
                PartialRejectionScreen(result)
            }
        }
        if (state.rosterLocked) {
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                contentColor = MaterialTheme.colorScheme.onErrorContainer,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    strings.lockedPeriodMessage,
                    modifier = Modifier
                        .padding(10.dp)
                        .payrollTalkBack(strings.lockedPeriodMessage, liveStatus = true),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        if (state.loadingRoster) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    strings.loadingRoster,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.payrollTalkBack(strings.loadingRoster, liveStatus = true),
                )
            }
        }
        AttendanceRosterScreen(
            rows = state.rosterRows,
            enabled = !state.rosterLocked && !state.sending,
            onCycleStatus = onCycleStatus,
            onToggleNightShift = onToggleNightShift,
            modifier = Modifier.fillMaxWidth(),
        )
      }
        Button(
            onClick = onReview,
            enabled = !state.rosterLocked && !state.sending && state.rosterRows.any { it.status != null },
            modifier = Modifier
                .fillMaxWidth()
                .payrollButtonTarget()
                .payrollTalkBack(
                    if (state.sending) strings.sending else strings.reviewAttendance,
                    role = Role.Button,
                ),
        ) {
            Text(if (state.sending) strings.sending else strings.reviewAttendance)
        }
    }
}

@Composable
private fun SitePicker(
    state: AttendanceUiState,
    onSelectProject: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Text(
        strings.siteLabel,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.payrollTalkBack(strings.siteLabel, heading = true),
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        state.projects.forEach { project ->
            val selected = project.id == state.selectedProjectId
            if (selected) {
                Button(
                    onClick = { onSelectProject(project.id) },
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(project.name, role = Role.RadioButton),
                ) {
                    Text(project.name)
                }
            } else {
                OutlinedButton(
                    onClick = { onSelectProject(project.id) },
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(project.name, role = Role.RadioButton),
                ) {
                    Text(project.name)
                }
            }
        }
    }
}

@Composable
private fun DatePicker(
    state: AttendanceUiState,
    onDateChange: (String) -> Unit,
    onApplyDate: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OutlinedTextField(
            value = state.date,
            onValueChange = onDateChange,
            label = { Text(strings.dateLabel) },
            singleLine = true,
            isError = state.dateError != null,
            supportingText = state.dateError?.let { error -> { Text(error) } },
            modifier = Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .payrollTalkBack(strings.dateLabel),
        )
        Button(
            onClick = onApplyDate,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(strings.loadLabel, role = Role.Button),
        ) {
            Text(strings.loadLabel)
        }
    }
}

@Composable
fun SyncStatusBar(
    state: AttendanceUiState,
    onSyncNow: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val hasPending = state.unsentCount > 0 || state.pending != null
    Surface(
        tonalElevation = 2.dp,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = when {
                        state.sending -> strings.syncSending
                        hasPending -> "${strings.pendingSyncPrefix}: ${state.unsentCount}"
                        else -> strings.allAttendanceSynced
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .weight(1f)
                        .payrollTalkBack(
                            when {
                                state.sending -> strings.syncSending
                                hasPending -> "${strings.pendingSyncPrefix}: ${state.unsentCount}"
                                else -> strings.allAttendanceSynced
                            },
                            liveStatus = true,
                        ),
                )
                if (state.sending || state.pending?.state == AttendanceBatchState.SENDING) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.dp,
                    )
                }
            }
            if (hasPending) {
                Button(
                    onClick = onSyncNow,
                    enabled = !state.sending,
                    modifier = Modifier
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.syncNow, role = Role.Button),
                ) {
                    Text(strings.syncNow)
                }
            }
            state.syncMessage?.let { message ->
                Text(
                    message,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
fun AttendanceRosterScreen(
    rows: List<AttendanceRowUi>,
    enabled: Boolean,
    onCycleStatus: (String) -> Unit,
    onToggleNightShift: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (rows.isEmpty()) {
        val strings = LocalPayrollStrings.current
        Box(
            modifier = modifier.padding(16.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                strings.noPeopleRoster,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.payrollTalkBack(strings.noPeopleRoster, liveStatus = true),
            )
        }
        return
    }
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        rows.forEach { row ->
            AttendanceRowCard(
                row = row,
                enabled = enabled,
                onCycleStatus = onCycleStatus,
                onToggleNightShift = onToggleNightShift,
            )
        }
    }
}

@Composable
private fun AttendanceRowCard(
    row: AttendanceRowUi,
    enabled: Boolean,
    onCycleStatus: (String) -> Unit,
    onToggleNightShift: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        row.name.ifBlank { row.employeeId },
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        when {
                            row.dayId != null -> "${strings.savedVersionPrefix} ${row.version}"
                            row.expected -> strings.expectedWorkDay
                            else -> strings.notExpectedToWork
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Text(
                    row.status ?: strings.notMarked,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = { onCycleStatus(row.placementId) },
                    enabled = enabled,
                    modifier = Modifier
                        .weight(1f)
                        .payrollButtonTarget()
                        .payrollTalkBack(
                            if (row.status == null) strings.markPresent else strings.changeStatus,
                            role = Role.Button,
                        ),
                ) {
                    Text(if (row.status == null) strings.markPresent else strings.changeStatus)
                }
                OutlinedButton(
                    onClick = { onToggleNightShift(row.placementId) },
                    enabled = enabled,
                    modifier = Modifier
                        .weight(1f)
                        .payrollButtonTarget()
                        .payrollTalkBack(
                            if (row.isNightShift) strings.nightShiftOn else strings.nightShiftOff,
                            role = Role.Button,
                        ),
                ) {
                    Text(if (row.isNightShift) strings.nightShiftOn else strings.nightShiftOff)
                }
            }
        }
    }
}

@Composable
private fun SavedAttendanceBanner(result: AttendanceResultUi) {
    val strings = LocalPayrollStrings.current
    Surface(
        color = MaterialTheme.colorScheme.secondaryContainer,
        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        val message = "${strings.savedPrefix} ${result.acceptedCount} ${strings.rowsAccepted}"
        Text(
            message,
            modifier = Modifier
                .padding(10.dp)
                .payrollTalkBack(message, liveStatus = true),
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
fun PartialRejectionScreen(result: AttendanceResultUi) {
    val strings = LocalPayrollStrings.current
    Surface(
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                strings.rejectedRowsTitle,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.payrollTalkBack(strings.rejectedRowsTitle, heading = true),
            )
            Text(
                "${result.acceptedCount} ${strings.rowsAccepted} " +
                    "${result.rejected.size} ${strings.rowsNotSaved}",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.payrollTalkBack(
                    "${result.acceptedCount} ${strings.rowsAccepted} " +
                        "${result.rejected.size} ${strings.rowsNotSaved}",
                    liveStatus = true,
                ),
            )
            result.rejected.forEach { rejected ->
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    contentColor = MaterialTheme.colorScheme.onSurface,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            rejected.name,
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Text(
                            "${strings.serverStatusPrefix}: ${rejected.serverStatus} · " +
                                "${strings.versionLabel} ${rejected.serverVersion}",
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            "${rejected.code}: ${rejected.message}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ReviewAttendanceScreen(
    state: AttendanceUiState,
    onConfirm: () -> Unit,
    onBack: () -> Unit,
) {
    val strings = LocalPayrollStrings.current
    val selectedRows = state.rosterRows.filter { it.status != null }
    val counts = selectedRows.groupingBy { it.status ?: "" }.eachCount()
    val siteName = state.projects.firstOrNull { it.id == state.selectedProjectId }?.name
        ?: state.selectedProjectId.orEmpty()
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(2.dp, MaterialTheme.colorScheme.primary),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        strings.confirmAttendance,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.payrollTalkBack(
                            strings.confirmAttendance,
                            heading = true,
                        ),
                    )
                    Text(
                        "${strings.siteLabel}: $siteName",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        "${strings.dateLabel}: ${state.date}",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        "${selectedRows.size} ${strings.rowsWillBeSent}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    StatusCounts(counts = counts)
                    Text(
                        strings.batchOfflineHint,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
        items(selectedRows, key = { it.placementId }) { row ->
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        row.name.ifBlank { row.employeeId },
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        "${row.status}" +
                            if (row.isNightShift) " · ${strings.nightSuffix}" else "",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
        item {
            Button(
                onClick = onConfirm,
                enabled = !state.sending,
                modifier = Modifier
                    .fillMaxWidth()
                    .payrollButtonTarget()
                    .payrollTalkBack(
                        if (state.sending) strings.sending else strings.confirmAttendance,
                        role = Role.Button,
                    ),
            ) {
                Text(if (state.sending) strings.sending else strings.confirmAttendance)
            }
        }
        item {
            OutlinedButton(
                onClick = onBack,
                enabled = !state.sending,
                modifier = Modifier
                    .fillMaxWidth()
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.editAttendance, role = Role.Button),
            ) {
                Text(strings.editAttendance)
            }
        }
    }
}

@Composable
private fun StatusCounts(counts: Map<String, Int>) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        counts.toSortedMap().forEach { (status, count) ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(status, style = MaterialTheme.typography.bodyMedium)
                Text(
                    count.toString(),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}
