package com.payroll.mobile.app

import com.payroll.mobile.network.generated.GeneratedContract
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class BuildContractTest {
    private fun repositoryRoot(): File {
        val userDir = System.getProperty("user.dir") ?: "."
        var current = File(userDir).absoluteFile
        while (true) {
            if (File(current, "handoff/openapi.yaml").isFile) return current
            current = current.parentFile ?: error("Repository root not found from $userDir")
        }
    }

    @Test
    fun `A01-02 build from clean checkout`() {
        val root = repositoryRoot()
        val appBuild = File(root, "android/app/build.gradle.kts").readText()
        assertTrue(
            "App module must declare minSdk 26",
            Regex("""minSdk\s*=\s*26\b""").containsMatchIn(appBuild),
        )

        val openApi = File(root, "handoff/openapi.yaml").readText()
        val expectedOperations = mapOf(
            "getAppConfig" to "GET /app/config",
            "login" to "POST /auth/login",
            "refresh" to "POST /auth/refresh",
            "logout" to "POST /auth/logout",
            "getMe" to "GET /me",
        )
        for ((operationId, signature) in expectedOperations) {
            assertTrue("openapi.yaml must declare $operationId", openApi.contains("operationId: $operationId"))
            assertEquals(signature, GeneratedContract.operations[operationId])
        }

        assertEquals(
            setOf("identifier", "password", "deviceId", "sharedDevice"),
            GeneratedContract.requiredFields["LoginReq"],
        )
        assertEquals(
            setOf("refreshToken", "deviceId"),
            GeneratedContract.requiredFields["RefreshReq"],
        )
        assertEquals(
            setOf("accessToken", "refreshToken", "expiresIn"),
            GeneratedContract.requiredFields["Tokens"],
        )
        assertEquals(
            setOf("minVersionCode", "latestVersionCode"),
            GeneratedContract.requiredFields["AppConfig"],
        )
    }
}
