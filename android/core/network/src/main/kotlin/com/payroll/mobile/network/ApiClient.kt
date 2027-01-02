package com.payroll.mobile.network

import com.payroll.mobile.network.generated.ApiEnvelope
import com.payroll.mobile.network.generated.ApiErrorEnvelope
import com.payroll.mobile.network.generated.MobileApi
import com.payroll.mobile.network.generated.RefreshReq
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response as OkHttpResponse
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.IOException

class ApiClient internal constructor(
    private val api: MobileApi,
    private val json: Json,
    private val uploadClient: OkHttpClient? = null,
    private val baseUrlHolder: BaseUrlHolder,
) {
    fun currentBaseUrl(): String = baseUrlHolder.current()

    fun updateBaseUrl(rawBaseUrl: String): String? = baseUrlHolder.update(rawBaseUrl)

    suspend fun <T> execute(call: suspend MobileApi.() -> Response<ApiEnvelope<T>>): T =
        executeEnvelope(call).data

    suspend fun <T> executeEnvelope(
        call: suspend MobileApi.() -> Response<ApiEnvelope<T>>,
    ): ApiEnvelope<T> {
        val response = try {
            api.call()
        } catch (error: IOException) {
            throw ApiException(
                code = "NETWORK_ERROR",
                message = "Network unavailable. Check your connection and try again.",
                requestId = null,
                status = 0,
            )
        }
        val envelope = response.body()
        if (response.isSuccessful && envelope != null) {
            return envelope
        }
        val rawError = response.errorBody()?.string()
        val parsed = rawError?.let {
            runCatching { json.decodeFromString<ApiErrorEnvelope>(it) }.getOrNull()
        }
        throw ApiException(
            code = parsed?.error?.code ?: "HTTP_${response.code()}",
            message = parsed?.error?.message
                ?: response.message().ifBlank { "Request failed." },
            requestId = parsed?.requestId,
            status = response.code(),
            fields = parsed?.error?.fields ?: emptyList(),
            details = parsed?.error?.details,
        )
    }

    suspend fun uploadSignedUrl(url: String, contentType: String, bytes: ByteArray) {
        val client = uploadClient ?: throw ApiException(
            code = "UPLOAD_UNAVAILABLE",
            message = "Upload client is not configured.",
            requestId = null,
            status = 0,
        )
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(url)
                .put(bytes.toRequestBody(contentType.toMediaTypeOrNull()))
                .build()
            val response = try {
                client.newCall(request).execute()
            } catch (_: IOException) {
                throw ApiException(
                    code = "NETWORK_ERROR",
                    message = "Network unavailable. Check your connection and try again.",
                    requestId = null,
                    status = 0,
                )
            }
            response.use {
                if (!it.isSuccessful) {
                    throw ApiException(
                        code = "UPLOAD_FAILED",
                        message = "Upload failed with status ${it.code}.",
                        requestId = null,
                        status = it.code,
                    )
                }
            }
        }
    }
}

private class DynamicBaseUrlInterceptor(
    private val baseUrlHolder: BaseUrlHolder,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): OkHttpResponse {
        val request = chain.request()
        if (request.url.host != ApiBaseUrl.PLACEHOLDER_HOST) {
            return chain.proceed(request)
        }
        val resolvedUrl = ApiBaseUrl.resolveRequestUrl(
            requestUrl = request.url,
            baseUrl = baseUrlHolder.current(),
        )
        return chain.proceed(request.newBuilder().url(resolvedUrl).build())
    }
}

object ApiClientFactory {
    fun create(
        baseUrl: String,
        tokenStorage: TokenStorage,
        onSignedOut: () -> Unit,
    ): ApiClient {
        val baseUrlHolder = BaseUrlHolder(baseUrl)
        val json = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
        }
        val contentType = "application/json".toMediaType()
        val plainClient = OkHttpClient.Builder()
            .addInterceptor(DynamicBaseUrlInterceptor(baseUrlHolder))
            .build()

        fun retrofit(client: OkHttpClient): Retrofit = Retrofit.Builder()
            .baseUrl(ApiBaseUrl.PLACEHOLDER_BASE_URL)
            .client(client)
            .addConverterFactory(
                json.asConverterFactory(contentType),
            )
            .build()

        val refreshApi = retrofit(plainClient).create(MobileApi::class.java)
        val authenticator = TokenAuthenticator(
            tokenStorage = tokenStorage,
            refreshTokens = { refreshToken ->
                val response = refreshApi.refresh(
                    RefreshReq(
                        refreshToken = refreshToken,
                        deviceId = tokenStorage.deviceId(),
                    ),
                )
                val tokens = response.body()?.data
                if (response.isSuccessful && tokens != null) {
                    AuthTokens(
                        accessToken = tokens.accessToken,
                        refreshToken = tokens.refreshToken,
                        expiresIn = tokens.expiresIn.toLong(),
                    )
                } else {
                    null
                }
            },
            onSignedOut = onSignedOut,
        )
        val authenticatedClient = plainClient.newBuilder()
            .addInterceptor(AuthInterceptor(tokenStorage))
            .authenticator(authenticator)
            .build()
        val authenticatedApi = retrofit(authenticatedClient).create(MobileApi::class.java)
        return ApiClient(authenticatedApi, json, plainClient, baseUrlHolder)
    }
}
