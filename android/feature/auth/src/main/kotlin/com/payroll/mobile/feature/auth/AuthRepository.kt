package com.payroll.mobile.feature.auth

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.AuthTokens
import com.payroll.mobile.network.TokenStorage
import com.payroll.mobile.network.generated.AppConfig
import com.payroll.mobile.network.generated.LoginReq
import com.payroll.mobile.network.generated.Me

class AuthRepository(
    private val apiClient: ApiClient,
    private val tokenStorage: TokenStorage,
) {
    suspend fun appConfig(): AppConfig {
        return apiClient.execute { getAppConfig() }
    }

    suspend fun login(
        identifier: String,
        password: String,
        sharedDevice: Boolean,
    ): Me {
        val tokens = apiClient.execute {
            login(
                LoginReq(
                    identifier = identifier.trim(),
                    password = password,
                    deviceId = tokenStorage.deviceId(),
                    deviceName = android.os.Build.MODEL,
                    sharedDevice = sharedDevice,
                ),
            )
        }
        tokenStorage.saveTokens(
            AuthTokens(
                accessToken = tokens.accessToken,
                refreshToken = tokens.refreshToken,
                expiresIn = tokens.expiresIn.toLong(),
            ),
        )
        return try {
            apiClient.execute { getMe() }
        } catch (error: ApiException) {
            tokenStorage.clearTokens()
            throw error
        }
    }

    suspend fun restoreSession(): Me? {
        if (tokenStorage.loadTokens() == null) {
            return null
        }
        return try {
            apiClient.execute { getMe() }
        } catch (error: ApiException) {
            if (error.status == 401) {
                tokenStorage.clearTokens()
                null
            } else {
                throw error
            }
        }
    }

    suspend fun logout() {
        try {
            apiClient.execute { logout() }
        } catch (_: Exception) {
            // Local sign-out must still succeed when the network or session is gone.
        } finally {
            tokenStorage.clearTokens()
        }
    }
}
