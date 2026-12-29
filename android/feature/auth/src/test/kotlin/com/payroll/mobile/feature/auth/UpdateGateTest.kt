package com.payroll.mobile.feature.auth

import com.payroll.mobile.network.generated.AppConfig
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateGateTest {
    @Test
    fun `blocks versions below minimum and allows current or newer`() {
        val config = AppConfig(minVersionCode = 5, latestVersionCode = 7)

        assertTrue(UpdateGate.requiresUpdate(versionCode = 4, config = config))
        assertFalse(UpdateGate.requiresUpdate(versionCode = 5, config = config))
        assertFalse(UpdateGate.requiresUpdate(versionCode = 7, config = config))
    }
}
