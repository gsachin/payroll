package com.payroll.mobile.network

import kotlinx.coroutines.runBlocking
import okhttp3.Authenticator
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route

class TokenAuthenticator(
    private val tokenStorage: TokenStorage,
    private val refreshTokens: suspend (String) -> AuthTokens?,
    private val onSignedOut: () -> Unit,
) : Authenticator {
    private val lock = Any()

    override fun authenticate(route: Route?, response: Response): Request? {
        if (responseCount(response) >= 2) {
            signOut()
            return null
        }
        synchronized(lock) {
            val requestToken = response.request.header("Authorization")
                ?.removePrefix("Bearer")
                ?.trim()
            val current = tokenStorage.loadTokens()
            if (current == null) {
                onSignedOut()
                return null
            }
            if (requestToken != null && current.accessToken != requestToken) {
                return retryWith(response, current.accessToken)
            }
            val refreshed = runCatching {
                runBlocking { refreshTokens(current.refreshToken) }
            }.getOrNull()
            if (refreshed == null) {
                signOut()
                return null
            }
            tokenStorage.saveTokens(refreshed)
            return retryWith(response, refreshed.accessToken)
        }
    }

    private fun retryWith(response: Response, accessToken: String): Request {
        return response.request.newBuilder()
            .header("Authorization", "Bearer $accessToken")
            .build()
    }

    private fun signOut() {
        tokenStorage.clearTokens()
        onSignedOut()
    }

    private fun responseCount(response: Response): Int {
        var count = 1
        var prior = response.priorResponse
        while (prior != null) {
            count += 1
            prior = prior.priorResponse
        }
        return count
    }
}
