package com.payroll.mobile.feature.auth

import com.payroll.mobile.network.generated.AppConfig

object UpdateGate {
    fun requiresUpdate(versionCode: Int, config: AppConfig): Boolean {
        return versionCode < config.minVersionCode
    }
}
