package com.payroll.mobile.feature.auth

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class SessionState {
    private val _invalidated = MutableStateFlow(0)
    val invalidated: StateFlow<Int> = _invalidated.asStateFlow()

    fun invalidate() {
        _invalidated.value = _invalidated.value + 1
    }
}
