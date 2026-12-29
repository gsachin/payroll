package com.payroll.mobile.network

interface TokenStorage {
    fun loadTokens(): AuthTokens?
    fun saveTokens(tokens: AuthTokens)
    fun clearTokens()
    fun deviceId(): String
}
