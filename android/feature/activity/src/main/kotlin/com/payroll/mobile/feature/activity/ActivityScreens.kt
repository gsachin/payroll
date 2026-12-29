package com.payroll.mobile.feature.activity

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollStrings
import com.payroll.mobile.designsystem.notificationDisplay
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack

@Composable
fun ActivityRoute(
    viewModel: ActivityViewModel,
    onBack: () -> Unit,
    onOpenDeepLink: (String) -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    val strings = LocalPayrollStrings.current
    LaunchedEffect(viewModel) {
        viewModel.loadActivity()
    }
    ActivityScreen(
        state = state,
        strings = strings,
        onBack = onBack,
        onFilterChange = viewModel::setFilter,
        onRefresh = viewModel::loadActivity,
        onOpenComments = viewModel::openComments,
        onCloseComments = viewModel::closeComments,
        onCommentDraftChange = viewModel::updateCommentDraft,
        onSubmitComment = viewModel::submitComment,
        onDismissMessage = viewModel::dismissMessage,
        onOpenDeepLink = onOpenDeepLink,
    )
}

@Composable
fun ActivityScreen(
    state: ActivityUiState,
    strings: PayrollStrings,
    onBack: () -> Unit,
    onFilterChange: (ActivityFilter) -> Unit,
    onRefresh: () -> Unit,
    onOpenComments: (ActivityItem) -> Unit,
    onCloseComments: () -> Unit,
    onCommentDraftChange: (String) -> Unit,
    onSubmitComment: () -> Unit,
    onDismissMessage: () -> Unit,
    onOpenDeepLink: (String) -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            ActivityHeader(
                title = strings.activity,
                backLabel = strings.back,
                actionLabel = strings.refresh,
                onBack = onBack,
                onAction = onRefresh,
            )
            if (state.errorMessage != null) {
                StatusBanner(
                    message = state.errorMessage,
                    requestId = state.requestId,
                    onDismiss = onDismissMessage,
                    strings = strings,
                )
            }
            if (state.savedMessage != null) {
                Text(
                    text = state.savedMessage,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                        .payrollTalkBack(state.savedMessage, liveStatus = true),
                    color = MaterialTheme.colorScheme.primary,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ActivityFilter.entries.forEach { filter ->
                    val label = when (filter) {
                        ActivityFilter.ALL -> strings.all
                        ActivityFilter.WAITING -> strings.waiting
                        ActivityFilter.DONE -> strings.done
                    }
                    if (filter == state.filter) {
                        Button(
                            onClick = { onFilterChange(filter) },
                            modifier = Modifier
                                .payrollButtonTarget()
                                .payrollTalkBack(label, role = Role.Tab),
                        ) {
                            Text(label)
                        }
                    } else {
                        OutlinedButton(
                            onClick = { onFilterChange(filter) },
                            modifier = Modifier
                                .payrollButtonTarget()
                                .payrollTalkBack(label, role = Role.Tab),
                        ) {
                            Text(label)
                        }
                    }
                }
            }
            if (state.loadingActivity) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    CircularProgressIndicator()
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(strings.loadingTools, style = MaterialTheme.typography.bodyMedium)
                }
            } else if (state.filteredActivities.isEmpty()) {
                Text(
                    text = strings.activityEmpty,
                    modifier = Modifier
                        .padding(24.dp)
                        .payrollTalkBack(strings.activityEmpty, liveStatus = true),
                    style = MaterialTheme.typography.bodyLarge,
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .padding(horizontal = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item { Spacer(modifier = Modifier.height(4.dp)) }
                    items(state.filteredActivities, key = { it.id }) { item ->
                        ActivityCard(
                            item = item,
                            strings = strings,
                            comments = state.commentsByActivity[item.id].orEmpty(),
                            canComment = state.canWriteActivity,
                            onOpenComments = { onOpenComments(item) },
                            onOpenDeepLink = onOpenDeepLink,
                        )
                    }
                    item { Spacer(modifier = Modifier.height(16.dp)) }
                }
            }
        }
    }
    state.commentTarget?.let { target ->
        CommentsDialog(
            target = target,
            comments = state.commentsByActivity[target.id].orEmpty(),
            draft = state.commentDraft,
            errorMessage = state.commentError,
            submitting = state.submitting,
            strings = strings,
            onDraftChange = onCommentDraftChange,
            onSubmit = onSubmitComment,
            onClose = onCloseComments,
        )
    }
}

@Composable
private fun ActivityHeader(
    title: String,
    backLabel: String,
    actionLabel: String,
    onBack: () -> Unit,
    onAction: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TextButton(
            onClick = onBack,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(backLabel, role = Role.Button),
        ) {
            Text(backLabel)
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .weight(1f)
                .payrollTalkBack(title, heading = true),
        )
        OutlinedButton(
            onClick = onAction,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(actionLabel, role = Role.Button),
        ) {
            Text(actionLabel)
        }
    }
}

@Composable
private fun StatusBanner(
    message: String,
    requestId: String?,
    onDismiss: () -> Unit,
    strings: PayrollStrings,
) {
    Surface(
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = message,
                modifier = Modifier.payrollTalkBack(message, liveStatus = true),
                style = MaterialTheme.typography.bodyMedium,
            )
            if (!requestId.isNullOrBlank()) {
                Text(
                    text = "${strings.requestId}: $requestId",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(
                onClick = onDismiss,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.dismiss, role = Role.Button),
            ) {
                Text(strings.dismiss)
            }
        }
    }
}

@Composable
private fun ActivityCard(
    item: ActivityItem,
    strings: PayrollStrings,
    comments: List<String>,
    canComment: Boolean,
    onOpenComments: () -> Unit,
    onOpenDeepLink: (String) -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = item.summary,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.payrollTalkBack(item.summary, heading = true),
            )
            Text(
                text = "${item.entityType} · ${item.createdAt}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (comments.isNotEmpty()) {
                Text(
                    text = "${strings.comments}: ${comments.size}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (item.entityType.equals("REQUEST", ignoreCase = true) && item.entityId.isNotBlank()) {
                    OutlinedButton(
                        onClick = { onOpenDeepLink("/requests/${item.entityId}") },
                        modifier = Modifier
                            .weight(1f)
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.openRequest, role = Role.Button),
                    ) {
                        Text(strings.openRequest)
                    }
                }
                if (canComment) {
                    Button(
                        onClick = onOpenComments,
                        modifier = Modifier
                            .weight(1f)
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.comments, role = Role.Button),
                    ) {
                        Text(strings.comments)
                    }
                }
            }
        }
    }
}

@Composable
private fun CommentsDialog(
    target: ActivityItem,
    comments: List<String>,
    draft: String,
    errorMessage: String?,
    submitting: Boolean,
    strings: PayrollStrings,
    onDraftChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onClose: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onClose,
        title = {
            Text(
                text = strings.comments,
                modifier = Modifier.payrollTalkBack(strings.comments, heading = true),
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 420.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = target.summary,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                if (comments.isEmpty()) {
                    Text(
                        text = strings.commentsEmpty,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                } else {
                    comments.forEach { comment ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = comment,
                                modifier = Modifier.padding(10.dp),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = draft,
                    onValueChange = onDraftChange,
                    label = { Text(strings.writeComment) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .payrollTalkBack(strings.writeComment),
                    isError = errorMessage != null,
                    supportingText = errorMessage?.let { message -> { Text(message) } },
                )
            }
        },
        confirmButton = {
            Button(
                onClick = onSubmit,
                enabled = !submitting,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.postComment, role = Role.Button),
            ) {
                Text(if (submitting) strings.submitting else strings.postComment)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onClose,
                modifier = Modifier
                    .payrollButtonTarget()
                    .payrollTalkBack(strings.close, role = Role.Button),
            ) {
                Text(strings.close)
            }
        },
    )
}

@Composable
fun NotificationsRoute(
    viewModel: ActivityViewModel,
    onBack: () -> Unit,
    onOpenDeepLink: (String) -> Unit,
) {
    val state by viewModel.uiState.collectAsState()
    val strings = LocalPayrollStrings.current
    LaunchedEffect(viewModel) {
        viewModel.loadNotifications()
    }
    NotificationsScreen(
        state = state,
        strings = strings,
        onBack = onBack,
        onRefresh = viewModel::loadNotifications,
        onMarkRead = viewModel::markRead,
        onMarkAllRead = viewModel::markAllRead,
        onDismissMessage = viewModel::dismissMessage,
        onOpenNotification = { notification ->
            if (!notification.isRead) viewModel.markRead(notification)
            onOpenDeepLink(notification.deepLink)
        },
    )
}

@Composable
fun NotificationsScreen(
    state: ActivityUiState,
    strings: PayrollStrings,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onMarkRead: (AppNotification) -> Unit,
    onMarkAllRead: () -> Unit,
    onDismissMessage: () -> Unit,
    onOpenNotification: (AppNotification) -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            NotificationsHeader(
                title = strings.notifications,
                backLabel = strings.back,
                actionLabel = strings.markAllRead,
                actionEnabled = state.unreadCount > 0 && !state.submitting,
                onBack = onBack,
                onAction = onMarkAllRead,
            )
            if (state.errorMessage != null) {
                StatusBanner(
                    message = state.errorMessage,
                    requestId = state.requestId,
                    onDismiss = onDismissMessage,
                    strings = strings,
                )
            }
            Text(
                text = strings.notificationPrivacyNote,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
                    .payrollTalkBack(strings.notificationPrivacyNote),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (state.loadingNotifications) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    CircularProgressIndicator()
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(strings.loadingTools, style = MaterialTheme.typography.bodyMedium)
                }
            } else if (state.notifications.isEmpty()) {
                Text(
                    text = strings.notificationsEmpty,
                    modifier = Modifier
                        .padding(24.dp)
                        .payrollTalkBack(strings.notificationsEmpty, liveStatus = true),
                    style = MaterialTheme.typography.bodyLarge,
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .padding(horizontal = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item { Spacer(modifier = Modifier.height(4.dp)) }
                    items(state.notifications, key = { it.id }) { notification ->
                        NotificationCard(
                            notification = notification,
                            strings = strings,
                            onMarkRead = { onMarkRead(notification) },
                            onOpen = { onOpenNotification(notification) },
                        )
                    }
                    item { Spacer(modifier = Modifier.height(16.dp)) }
                }
            }
        }
    }
}

@Composable
private fun NotificationsHeader(
    title: String,
    backLabel: String,
    actionLabel: String,
    actionEnabled: Boolean,
    onBack: () -> Unit,
    onAction: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TextButton(
            onClick = onBack,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(backLabel, role = Role.Button),
        ) {
            Text(backLabel)
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .weight(1f)
                .payrollTalkBack(title, heading = true),
        )
        OutlinedButton(
            onClick = onAction,
            enabled = actionEnabled,
            modifier = Modifier
                .payrollButtonTarget()
                .payrollTalkBack(actionLabel, role = Role.Button),
        ) {
            Text(actionLabel)
        }
    }
}

@Composable
private fun NotificationCard(
    notification: AppNotification,
    strings: PayrollStrings,
    onMarkRead: () -> Unit,
    onOpen: () -> Unit,
) {
    val display = notificationDisplay(notification.type, strings)
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = display.title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.payrollTalkBack(display.title, heading = true),
            )
            Text(
                text = display.body,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.payrollTalkBack(display.body),
            )
            Text(
                text = if (notification.isRead) strings.read else strings.unread,
                style = MaterialTheme.typography.labelMedium,
                color = if (notification.isRead) {
                    MaterialTheme.colorScheme.onSurfaceVariant
                } else {
                    MaterialTheme.colorScheme.primary
                },
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (!notification.isRead) {
                    OutlinedButton(
                        onClick = onMarkRead,
                        modifier = Modifier
                            .weight(1f)
                            .payrollButtonTarget()
                            .payrollTalkBack(strings.markRead, role = Role.Button),
                    ) {
                        Text(strings.markRead)
                    }
                }
                Button(
                    onClick = onOpen,
                    modifier = Modifier
                        .weight(1f)
                        .payrollButtonTarget()
                        .payrollTalkBack(strings.open, role = Role.Button),
                ) {
                    Text(strings.open)
                }
            }
        }
    }
}
