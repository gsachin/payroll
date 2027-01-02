package com.payroll.mobile.network

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ApiBaseUrlTest {
    @Test
    fun `normalize keeps existing mobile api path and adds trailing slash`() {
        assertEquals(
            "https://staging.example.com/api/mobile/v1/",
            ApiBaseUrl.normalize("https://staging.example.com/api/mobile/v1"),
        )
        assertEquals(
            "http://10.0.2.2:3000/api/mobile/v1/",
            ApiBaseUrl.normalize("  http://10.0.2.2:3000/api/mobile/v1/  "),
        )
    }

    @Test
    fun `normalize adds default api path and scheme when omitted`() {
        assertEquals(
            "http://payroll.example.com/api/mobile/v1/",
            ApiBaseUrl.normalize("payroll.example.com"),
        )
        assertEquals(
            "http://10.0.2.2:3000/api/mobile/v1/",
            ApiBaseUrl.normalize("10.0.2.2:3000"),
        )
    }

    @Test
    fun `normalize rejects unusable server urls`() {
        assertNull(ApiBaseUrl.normalize(""))
        assertNull(ApiBaseUrl.normalize("   "))
        assertNull(ApiBaseUrl.normalize("ftp://payroll.example.com"))
        assertNull(ApiBaseUrl.normalize("https://payroll.example.com/api?x=1"))
        assertNull(ApiBaseUrl.normalize("https://payroll.example.com/api#fragment"))
        assertNull(ApiBaseUrl.normalize("https://user:secret@payroll.example.com/api"))
        assertNull(ApiBaseUrl.normalize("not a url"))
    }

    @Test
    fun `resolveRequestUrl rewrites placeholder origin and prefixes base path`() {
        val requestUrl = "http://api.payroll.internal/app/config?limit=5".toHttpUrl()
        val resolved = ApiBaseUrl.resolveRequestUrl(
            requestUrl = requestUrl,
            baseUrl = "https://staging.example.com/api/mobile/v1/",
        )
        assertEquals(
            "https://staging.example.com/api/mobile/v1/app/config?limit=5",
            resolved.toString(),
        )
    }

    @Test
    fun `resolveRequestUrl keeps custom port and scheme`() {
        val requestUrl = "http://api.payroll.internal/auth/login".toHttpUrl()
        val resolved = ApiBaseUrl.resolveRequestUrl(
            requestUrl = requestUrl,
            baseUrl = "http://10.0.2.2:3000/api/mobile/v1/",
        )
        assertEquals("http://10.0.2.2:3000/api/mobile/v1/auth/login", resolved.toString())
    }

    @Test
    fun `base url holder switches all later requests`() {
        val holder = BaseUrlHolder("https://one.example.com/api/mobile/v1/")
        assertEquals("https://one.example.com/api/mobile/v1/", holder.current())

        val updated = holder.update("https://two.example.com/api/mobile/v1/")

        assertEquals("https://two.example.com/api/mobile/v1/", updated)
        assertEquals("https://two.example.com/api/mobile/v1/", holder.current())
        assertNull(holder.update("ftp://bad.example.com"))
        assertEquals("https://two.example.com/api/mobile/v1/", holder.current())
    }
}
