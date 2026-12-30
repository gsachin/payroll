package com.payroll.mobile.feature.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.payroll.mobile.network.ApiException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class ChatCardRow(
    val label: String,
    val value: String,
    val masked: Boolean = false,
)

data class ChatCardView(
    val title: String,
    val rows: List<ChatCardRow> = emptyList(),
    val note: String? = null,
)

data class ChatFileView(
    val name: String,
    val meta: String,
)

data class ChatMessage(
    val id: Long,
    val fromUser: Boolean,
    val text: String,
    val card: ChatCardView? = null,
    val file: ChatFileView? = null,
    val actionLabel: String? = null,
    val statusNote: String? = null,
    val result: PendingAction? = null,
)

data class ChatUiState(
    val loading: Boolean = true,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val deniedMessage: String? = null,
    val policyVersion: String? = null,
    val manifest: CapabilityManifest? = null,
    val toolGroups: List<ToolGroup> = emptyList(),
    val chips: List<ToolDefinition> = emptyList(),
    val messages: List<ChatMessage> = emptyList(),
    val input: String = "",
    val toolSheetOpen: Boolean = false,
    val amountsVisible: Boolean = false,
    val pending: PendingAction? = null,
    val stepUp: StepUpUiState = StepUpUiState(),
)

sealed interface PendingExecutionResult {
    data class Saved(
        val message: String,
        val requestId: String? = null,
    ) : PendingExecutionResult

    data class Partial(
        val message: String,
        val requestId: String? = null,
    ) : PendingExecutionResult

    data class Rejected(
        val message: String,
        val requestId: String? = null,
        val errorCode: String? = null,
    ) : PendingExecutionResult

    data class StepUpRequired(
        val message: String = "Confirm your identity to continue.",
    ) : PendingExecutionResult

    data class Retry(
        val message: String,
        val requestId: String? = null,
    ) : PendingExecutionResult
}

fun interface PendingActionExecutor {
    suspend fun execute(pending: PendingAction): PendingExecutionResult
}

class ChatViewModel(
    private val repository: ChatRepository,
    private val pendingStore: PendingActionStore,
    private val threadId: String,
    sharedDevice: Boolean,
    private val router: CapabilityRouter = CapabilityRouter(),
    private val role: String? = null,
    biometricGateway: BiometricStepUpGateway? = null,
) : ViewModel() {
    private val _uiState = MutableStateFlow(ChatUiState())
    val uiState: StateFlow<ChatUiState> = _uiState.asStateFlow()

    private val _openToolEvents = MutableSharedFlow<String>(extraBufferCapacity = 1)
    val openToolEvents: SharedFlow<String> = _openToolEvents.asSharedFlow()

    private val stepUpController = StepUpController(
        sharedDevice = sharedDevice,
        gateway = NetworkStepUpGateway(repository),
        biometricGateway = biometricGateway,
    )
    private var nextMessageId = 1L

    init {
        restorePending()
        loadCapabilities()
    }

    fun loadCapabilities() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                loading = true,
                errorMessage = null,
                requestId = null,
            )
            try {
                val response = repository.capabilities()
                val manifest = CapabilityManifest.from(response, role)
                val tools = router.visibleTools(manifest)
                val welcome = if (_uiState.value.messages.isEmpty()) {
                    listOf(
                        newMessage(
                            fromUser = false,
                            text = "Hello. Tap + to see your tools, or type a task.",
                        ),
                    )
                } else {
                    emptyList()
                }
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = null,
                    requestId = null,
                    policyVersion = response.policyVersion,
                    manifest = manifest,
                    toolGroups = router.toolGroups(manifest),
                    chips = router.suggestionChips(manifest),
                    messages = _uiState.value.messages + welcome,
                )
            } catch (error: ApiException) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = error.message,
                    requestId = error.requestId,
                )
            } catch (_: Exception) {
                _uiState.value = _uiState.value.copy(
                    loading = false,
                    errorMessage = "Could not load your tools. Check your connection and try again.",
                )
            }
        }
    }

    fun updateInput(value: String) {
        _uiState.value = _uiState.value.copy(input = value)
    }

    fun toggleAmounts() {
        _uiState.value = _uiState.value.copy(amountsVisible = !_uiState.value.amountsVisible)
    }

    fun setToolSheetOpen(open: Boolean) {
        _uiState.value = _uiState.value.copy(toolSheetOpen = open)
    }

    fun sendInput() {
        val text = _uiState.value.input.trim()
        if (text.isEmpty()) return
        val withUser = _uiState.value.copy(
            input = "",
            messages = _uiState.value.messages + newMessage(fromUser = true, text = text),
            deniedMessage = null,
        )
        _uiState.value = withUser
        val manifest = withUser.manifest
        if (manifest == null) {
            appendAssistant("Your tools are still loading. Try again in a moment.")
            return
        }
        when (val decision = router.routeText(text, manifest)) {
            is RouteDecision.OpenTool -> selectTool(decision.tool)
            is RouteDecision.Forbidden -> {
                _uiState.value = _uiState.value.copy(
                    deniedMessage = "You do not have permission to perform this action.",
                )
                appendAssistant("You do not have permission to perform this action.")
                loadCapabilities()
            }
            is RouteDecision.UnknownIntent -> appendAssistant(decision.message)
        }
    }

    fun selectTool(tool: ToolDefinition) {
        _uiState.value = _uiState.value.copy(toolSheetOpen = false)
        _openToolEvents.tryEmit(tool.id)
        val note = if (tool.requiresStepUp) {
            " ${tool.title} is available. This task asks for identity confirmation before it is sent."
        } else {
            " ${tool.title} is available for your role."
        }
        appendAssistant(note.trim())
    }

    fun dismissDenied() {
        _uiState.value = _uiState.value.copy(deniedMessage = null)
    }

    fun startReview(
        flowId: String,
        action: String,
        resourceId: String?,
        step: Int,
        formValues: Map<String, String>,
        reviewTitle: String,
        reviewRows: List<ReviewRow>,
        reviewWarning: String? = null,
    ) {
        val pending = pendingStore.beginReview(
            threadId = threadId,
            action = action,
            resourceId = resourceId,
            flowId = flowId,
            step = step,
            formValues = formValues,
            reviewTitle = reviewTitle,
            reviewRows = reviewRows,
            reviewWarning = reviewWarning,
        )
        _uiState.value = _uiState.value.copy(pending = pending)
    }

    fun editPending(
        formValues: Map<String, String>,
        reviewTitle: String,
        reviewRows: List<ReviewRow>,
        reviewWarning: String? = null,
    ) {
        if (_uiState.value.pending == null) return
        val edited = pendingStore.edit(
            threadId = threadId,
            formValues = formValues,
            reviewTitle = reviewTitle,
            reviewRows = reviewRows,
            reviewWarning = reviewWarning,
        )
        _uiState.value = _uiState.value.copy(pending = edited)
    }

    fun cancelPending() {
        pendingStore.clear(threadId)
        _uiState.value = _uiState.value.copy(pending = null)
    }

    fun beginStepUp() {
        val pending = _uiState.value.pending ?: return
        val waiting = pendingStore.requireStepUp(threadId)
        val stepUp = stepUpController.prepare(pending.action, pending.resourceId)
        _uiState.value = _uiState.value.copy(pending = waiting, stepUp = stepUp)
    }

    fun updatePin(value: String) {
        stepUpController.updatePin(value)
        _uiState.value = _uiState.value.copy(stepUp = stepUpController.state.value)
    }

    fun submitPin() {
        viewModelScope.launch {
            val grant = stepUpController.submitPin()
            val currentPending = _uiState.value.pending
            if (grant != null && currentPending != null) {
                val updated = pendingStore.attachGrant(threadId, grant.grant)
                _uiState.value = _uiState.value.copy(
                    pending = updated,
                    stepUp = stepUpController.state.value,
                )
            } else {
                _uiState.value = _uiState.value.copy(stepUp = stepUpController.state.value)
            }
        }
    }

    fun submitBiometric() {
        viewModelScope.launch {
            val grant = stepUpController.submitBiometric()
            val currentPending = _uiState.value.pending
            if (grant != null && currentPending != null) {
                val updated = pendingStore.attachGrant(threadId, grant.grant)
                _uiState.value = _uiState.value.copy(
                    pending = updated,
                    stepUp = stepUpController.state.value,
                )
            } else {
                _uiState.value = _uiState.value.copy(stepUp = stepUpController.state.value)
            }
        }
    }

    fun cancelStepUp() {
        stepUpController.cancel()
        _uiState.value = _uiState.value.copy(stepUp = stepUpController.state.value)
    }

    fun confirmPending(executor: PendingActionExecutor) {
        val pending = _uiState.value.pending ?: return
        viewModelScope.launch {
            val sending = pendingStore.beginSend(threadId)
            _uiState.value = _uiState.value.copy(pending = sending)
            try {
                when (val result = executor.execute(sending)) {
                    is PendingExecutionResult.Saved -> {
                        val completed = pendingStore.complete(
                            threadId = threadId,
                            status = PendingStatus.SAVED,
                            message = result.message,
                            requestId = result.requestId,
                        )
                        _uiState.value = _uiState.value.copy(
                            pending = null,
                            messages = _uiState.value.messages + newMessage(
                                fromUser = false,
                                text = result.message,
                                result = completed,
                            ),
                        )
                    }
                    is PendingExecutionResult.Partial -> {
                        val updated = pendingStore.complete(
                            threadId = threadId,
                            status = PendingStatus.PARTIAL,
                            message = result.message,
                            requestId = result.requestId,
                        )
                        _uiState.value = _uiState.value.copy(pending = updated)
                    }
                    is PendingExecutionResult.Rejected -> {
                        val updated = pendingStore.complete(
                            threadId = threadId,
                            status = PendingStatus.REJECTED,
                            message = result.message,
                            requestId = result.requestId,
                            errorCode = result.errorCode,
                        )
                        _uiState.value = _uiState.value.copy(pending = updated)
                    }
                    is PendingExecutionResult.StepUpRequired -> {
                        val waiting = pendingStore.requireStepUp(threadId, result.message)
                        val stepUp = stepUpController.prepare(
                            pending.action,
                            pending.resourceId,
                        )
                        _uiState.value = _uiState.value.copy(
                            pending = waiting,
                            stepUp = stepUp,
                        )
                    }
                    is PendingExecutionResult.Retry -> {
                        val updated = pendingStore.complete(
                            threadId = threadId,
                            status = PendingStatus.RETRY,
                            message = result.message,
                            requestId = result.requestId,
                        )
                        _uiState.value = _uiState.value.copy(pending = updated)
                    }
                }
            } catch (error: ApiException) {
                if (error.code == "STEP_UP_REQUIRED") {
                    val waiting = pendingStore.requireStepUp(threadId, error.message)
                    val stepUp = stepUpController.prepare(pending.action, pending.resourceId)
                    _uiState.value = _uiState.value.copy(
                        pending = waiting,
                        stepUp = stepUp,
                    )
                } else {
                    val updated = pendingStore.complete(
                        threadId = threadId,
                        status = PendingStatus.RETRY,
                        message = error.message,
                        requestId = error.requestId,
                        errorCode = error.code,
                    )
                    _uiState.value = _uiState.value.copy(pending = updated)
                }
            } catch (_: Exception) {
                val updated = pendingStore.complete(
                    threadId = threadId,
                    status = PendingStatus.RETRY,
                    message = "Network lost after send. Result unknown, checking. Retry uses the same request.",
                )
                _uiState.value = _uiState.value.copy(pending = updated)
            }
        }
    }

    fun retryPending(executor: PendingActionExecutor) {
        if (_uiState.value.pending == null) return
        confirmPending(executor)
    }

    private fun restorePending() {
        val pending = pendingStore.recoverInFlight(threadId)
        _uiState.value = _uiState.value.copy(pending = pending)
    }

    private fun appendAssistant(text: String) {
        _uiState.value = _uiState.value.copy(
            messages = _uiState.value.messages + newMessage(fromUser = false, text = text),
        )
    }

    private fun newMessage(
        fromUser: Boolean,
        text: String,
        result: PendingAction? = null,
    ): ChatMessage {
        val message = ChatMessage(
            id = nextMessageId++,
            fromUser = fromUser,
            text = text,
            result = result,
        )
        return message
    }
}

class ChatViewModelFactory(
    private val repository: ChatRepository,
    private val pendingStore: PendingActionStore,
    private val threadId: String,
    private val sharedDevice: Boolean,
    private val role: String? = null,
    private val biometricGateway: BiometricStepUpGateway? = null,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        if (modelClass.isAssignableFrom(ChatViewModel::class.java)) {
            return ChatViewModel(
                repository = repository,
                pendingStore = pendingStore,
                threadId = threadId,
                sharedDevice = sharedDevice,
                role = role,
                biometricGateway = biometricGateway,
            ) as T
        }
        throw IllegalArgumentException("Unknown ViewModel: ${modelClass.name}")
    }
}
