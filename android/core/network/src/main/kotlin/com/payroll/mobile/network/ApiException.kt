package com.payroll.mobile.network

import com.payroll.mobile.network.generated.FieldError
import kotlinx.serialization.json.JsonObject

class ApiException(
    val code: String,
    override val message: String,
    val requestId: String?,
    val status: Int,
    val fields: List<FieldError> = emptyList(),
    val details: JsonObject? = null,
) : Exception(message)
