package com.payroll.mobile.network

import kotlinx.coroutines.runBlocking
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class TokenAuthenticatorTest {
    private class RecordingStorage(initial: AuthTokens?) : TokenStorage {
        var tokens: AuthTokens? = initial
        var clearCount = 0

        override fun loadTokens(): AuthTokens? = tokens

        override fun saveTokens(tokens: AuthTokens) {
            this.tokens = tokens
        }

        override fun clearTokens() {
            tokens = null
            clearCount += 1
        }

        override fun deviceId(): String = "device-1"
    }

    private fun unauthorized(token: String, prior: Response? = null): Response {
        val request = Request.Builder()
            .url("http://localhost/api/mobile/v1/me")
            .header("Authorization", "Bearer $token")
            .build()
        return Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(401)
            .message("Unauthorized")
            .body("".toResponseBody())
            .priorResponse(prior)
            .build()
    }

    @Test
    fun `A01-01 401 refreshes once then signs out`() {
        val storage = RecordingStorage(AuthTokens("old-access", "old-refresh", 900))
        val refreshCalls = AtomicInteger(0)
        val signOuts = AtomicInteger(0)
        val authenticator = TokenAuthenticator(
            tokenStorage = storage,
            refreshTokens = { refreshToken ->
                refreshCalls.incrementAndGet()
                assertEquals("old-refresh", refreshToken)
                AuthTokens("new-access", "new-refresh", 900)
            },
            onSignedOut = { signOuts.incrementAndGet() },
        )

        val retried = authenticator.authenticate(null, unauthorized("old-access"))

        assertNotNull(retried)
        assertEquals("Bearer new-access", retried?.header("Authorization"))
        assertEquals(1, refreshCalls.get())
        assertEquals(0, signOuts.get())
        assertEquals("new-access", storage.tokens?.accessToken)
        assertEquals("new-refresh", storage.tokens?.refreshToken)
    }

    @Test
    fun `A01-01 concurrent 401 responses share one refresh`() {
        val storage = RecordingStorage(AuthTokens("old-access", "old-refresh", 900))
        val refreshCalls = AtomicInteger(0)
        val signOuts = AtomicInteger(0)
        val refreshStarted = CountDownLatch(1)
        val releaseRefresh = CountDownLatch(1)
        val authenticator = TokenAuthenticator(
            tokenStorage = storage,
            refreshTokens = {
                refreshCalls.incrementAndGet()
                refreshStarted.countDown()
                releaseRefresh.await(2, TimeUnit.SECONDS)
                AuthTokens("new-access", "new-refresh", 900)
            },
            onSignedOut = { signOuts.incrementAndGet() },
        )
        val pool = Executors.newFixedThreadPool(2)
        try {
            val first = pool.submit<Request?> { authenticator.authenticate(null, unauthorized("old-access")) }
            assertTrue(refreshStarted.await(2, TimeUnit.SECONDS))
            val second = pool.submit<Request?> { authenticator.authenticate(null, unauthorized("old-access")) }
            Thread.sleep(100)
            releaseRefresh.countDown()
            val results = listOf(first.get(2, TimeUnit.SECONDS), second.get(2, TimeUnit.SECONDS))
            assertEquals(2, results.size)
            results.forEach { request ->
                assertEquals("Bearer new-access", request?.header("Authorization"))
            }
        } finally {
            pool.shutdownNow()
        }
        assertEquals(1, refreshCalls.get())
        assertEquals(0, signOuts.get())
    }

    @Test
    fun `A01-01 refresh failure clears tokens and signs out`() {
        val storage = RecordingStorage(AuthTokens("old-access", "old-refresh", 900))
        val refreshCalls = AtomicInteger(0)
        val signOuts = AtomicInteger(0)
        val authenticator = TokenAuthenticator(
            tokenStorage = storage,
            refreshTokens = {
                refreshCalls.incrementAndGet()
                null
            },
            onSignedOut = { signOuts.incrementAndGet() },
        )

        val result = authenticator.authenticate(null, unauthorized("old-access"))

        assertNull(result)
        assertEquals(1, refreshCalls.get())
        assertEquals(1, signOuts.get())
        assertEquals(1, storage.clearCount)
        assertNull(storage.tokens)
    }

    @Test
    fun `A01-01 refresh exception clears tokens and signs out`() {
        val storage = RecordingStorage(AuthTokens("old-access", "old-refresh", 900))
        val signOuts = AtomicInteger(0)
        val authenticator = TokenAuthenticator(
            tokenStorage = storage,
            refreshTokens = {
                throw IllegalStateException("network unavailable")
            },
            onSignedOut = { signOuts.incrementAndGet() },
        )

        val result = authenticator.authenticate(null, unauthorized("old-access"))

        assertNull(result)
        assertEquals(1, signOuts.get())
        assertEquals(1, storage.clearCount)
        assertNull(storage.tokens)
    }

    @Test
    fun `A01-01 second 401 after refresh signs out without retrying again`() {
        val storage = RecordingStorage(AuthTokens("new-access", "new-refresh", 900))
        val refreshCalls = AtomicInteger(0)
        val signOuts = AtomicInteger(0)
        val authenticator = TokenAuthenticator(
            tokenStorage = storage,
            refreshTokens = {
                refreshCalls.incrementAndGet()
                AuthTokens("newer-access", "newer-refresh", 900)
            },
            onSignedOut = { signOuts.incrementAndGet() },
        )

        val priorWithoutBody = unauthorized("old-access").newBuilder().body(null).build()
        val result = authenticator.authenticate(
            null,
            unauthorized("new-access", prior = priorWithoutBody),
        )

        assertNull(result)
        assertEquals(0, refreshCalls.get())
        assertEquals(1, signOuts.get())
    }
}
