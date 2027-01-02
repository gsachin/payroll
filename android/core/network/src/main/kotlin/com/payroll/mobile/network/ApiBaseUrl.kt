package com.payroll.mobile.network

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

object ApiBaseUrl {
    private const val DEFAULT_API_PATH = "/api/mobile/v1"
    internal const val PLACEHOLDER_HOST = "api.payroll.internal"
    internal const val PLACEHOLDER_BASE_URL = "http://$PLACEHOLDER_HOST/"

    /**
     * Returns a normalized absolute base URL ending with "/", or null when [raw] is not a
     * usable http(s) server URL. A scheme-less value defaults to http, and a host-only value
     * defaults to the mobile API path.
     */
    fun normalize(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val withScheme = if (trimmed.contains("://")) trimmed else "http://$trimmed"
        val url = withScheme.toHttpUrlOrNull() ?: return null
        if (url.scheme != "http" && url.scheme != "https") return null
        if (url.host.isBlank()) return null
        if (url.query != null || url.fragment != null) return null
        if (url.username.isNotEmpty() || url.password.isNotEmpty()) return null
        val trimmedPath = url.encodedPath.trimEnd('/')
        val path = trimmedPath.ifEmpty { DEFAULT_API_PATH }
        return url.newBuilder()
            .encodedPath("$path/")
            .build()
            .toString()
    }

    /**
     * Rewrites a request that Retrofit built against the internal placeholder origin so that it
     * targets the currently selected [baseUrl], keeping the base path prefix and request query.
     */
    fun resolveRequestUrl(requestUrl: HttpUrl, baseUrl: String): HttpUrl {
        val base = baseUrl.toHttpUrl()
        val basePath = base.encodedPath.trimEnd('/')
        val requestPath = requestUrl.encodedPath.trimStart('/')
        val resolvedPath = if (basePath.isEmpty()) "/$requestPath" else "$basePath/$requestPath"
        return requestUrl.newBuilder()
            .scheme(base.scheme)
            .host(base.host)
            .port(base.port)
            .encodedPath(resolvedPath)
            .build()
    }
}

internal class BaseUrlHolder(initialBaseUrl: String) {
    @Volatile
    private var baseUrl: String = ApiBaseUrl.normalize(initialBaseUrl)
        ?: throw IllegalArgumentException("Invalid base URL: $initialBaseUrl")

    fun current(): String = baseUrl

    fun update(rawBaseUrl: String): String? {
        val normalized = ApiBaseUrl.normalize(rawBaseUrl) ?: return null
        baseUrl = normalized
        return normalized
    }
}
