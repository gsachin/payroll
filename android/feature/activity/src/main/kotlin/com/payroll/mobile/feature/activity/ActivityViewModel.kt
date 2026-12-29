package com.payroll.mobile.feature.activity

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class ActivityUiState(
    val loadingActivity: Boolean = false,
    val loadingNotifications: Boolean = false,
    val activities: List<ActivityItem> = emptyList(),
    val notifications: List<AppNotification> = emptyList(),
    val filter: ActivityFilter = ActivityFilter.ALL,
    val canWriteActivity: Boolean = true,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val submitting: Boolean = false,
    val savedMessage: String? = null,
    val commentTarget: ActivityItem? = null,
    val commentDraft: String = "",
    val commentError: String? = null,
    val commentsByActivity: Map<String, List<String>> = emptyMap(),
) {
    val filteredActivities: List<ActivityItem>
        get() = activities.filter { filter.matches(it) }

    val unreadCount: Int
        get() = notifications.count { !it.isRead }

    fun afterSignOut(): ActivityUiState = ActivityUiState(
        canWriteActivity = canWriteActivity,
    )
}

class ActivityViewModel(
    private val repository: ActivityRepository,
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        ActivityUiState(canWriteActivity = repository.canWriteActivity),
    )
    val uiState: StateFlow<ActivityUiState> = _uiState.asStateFlow()

    init {
        loadActivity()
        loadNotifications()
    }

    fun loadActivity() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loadingActivity = true,
                errorMessage = null,
                requestId = null,
                denied = false,
                savedMessage = null,
            )
            try {
                val items = repository.loadActivity()
                _uiState.value = _uiState.value.copy(
                    loadingActivity = false,
                    activities = items,
                )
            } catch (error: ApiException) {
                handleError(error)
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loadingActivity = false,
                    errorMessage = "Could not load activity. Check your connection and try again.",
                )
            }
        }
    }

    fun setFilter(filter: ActivityFilter) {
        _uiState.value = _uiState.value.copy(filter = filter)
    }

    fun openComments(item: ActivityItem) {
        _uiState.value = _uiState.value.copy(
            commentTarget = item,
            commentDraft = "",
            commentError = null,
            savedMessage = null,
        )
    }

    fun closeComments() {
        _uiState.value = _uiState.value.copy(
            commentTarget = null,
            commentDraft = "",
            commentError = null,
        )
    }

    fun updateCommentDraft(value: String) {
        _uiState.value = _uiState.value.copy(
            commentDraft = value,
            commentError = null,
        )
    }

    fun submitComment() {
        val state = _uiState.value
        val target = state.commentTarget ?: return
        if (state.submitting) return
        val body = state.commentDraft.trim()
        if (body.isEmpty()) {
            _uiState.value = state.copy(commentError = "Enter a comment.")
            return
        }
        _uiState.value = state.copy(
            submitting = true,
            commentError = null,
            errorMessage = null,
            requestId = null,
            savedMessage = null,
        )
        viewModelScope.launch {
            try {
                repository.comment(target.id, body)
                val current = _uiState.value
                val updated = current.commentsByActivity.toMutableMap()
                updated[target.id] = (updated[target.id].orEmpty() + body)
                _uiState.value = current.copy(
                    submitting = false,
                    commentDraft = "",
                    commentsByActivity = updated,
                    savedMessage = "Comment added.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    commentError = error.message,
                    requestId = error.requestId,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    commentError = "Could not add the comment. Try again.",
                )
            }
        }
    }

    fun loadNotifications() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loadingNotifications = true,
                errorMessage = null,
                requestId = null,
                denied = false,
            )
            try {
                val items = repository.loadNotifications()
                _uiState.value = _uiState.value.copy(
                    loadingNotifications = false,
                    notifications = items,
                )
            } catch (error: ApiException) {
                handleError(error)
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loadingNotifications = false,
                    errorMessage = "Could not load notifications. Check your connection and try again.",
                )
            }
        }
    }

    fun markRead(notification: AppNotification) {
        if (notification.isRead) return
        viewModelScope.launch {
            try {
                repository.markRead(notification.id)
                _uiState.value = _uiState.value.copy(
                    notifications = _uiState.value.notifications.map { item ->
                        if (item.id == notification.id) item.copy(readAt = "read") else item
                    },
                    errorMessage = null,
                    requestId = null,
                )
            } catch (error: ApiException) {
                handleError(error)
            }
        }
    }

    fun markAllRead() {
        val state = _uiState.value
        if (state.unreadCount == 0 || state.loadingNotifications) return
        viewModelScope.launch {
            _uiState.value = state.copy(submitting = true, errorMessage = null, requestId = null)
            try {
                repository.markAllRead()
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    notifications = _uiState.value.notifications.map {
                        if (it.isRead) it else it.copy(readAt = "read")
                    },
                    savedMessage = "All notifications marked read.",
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(submitting = false)
                handleError(error)
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    submitting = false,
                    errorMessage = "Could not update notifications. Try again.",
                )
            }
        }
    }

    fun dismissMessage() {
        _uiState.value = _uiState.value.copy(
            errorMessage = null,
            requestId = null,
            denied = false,
            savedMessage = null,
        )
    }

    fun onSignedOut() {
        _uiState.value = _uiState.value.afterSignOut()
    }

    private fun handleError(error: ApiException) {
        _uiState.value = _uiState.value.copy(
            loadingActivity = false,
            loadingNotifications = false,
            submitting = false,
            denied = error.code == "FORBIDDEN",
            errorMessage = error.message,
            requestId = error.requestId,
        )
    }
}

class ActivityViewModelFactory(
    private val repository: ActivityRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(ActivityViewModel::class.java)) {
            return ActivityViewModel(repository) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
