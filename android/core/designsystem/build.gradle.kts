plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.payroll.mobile.designsystem"
    compileSdk = 36

    defaultConfig {
        minSdk = 26
    }

    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    api("androidx.compose.ui:ui:1.8.3")
    api("androidx.compose.foundation:foundation:1.8.3")
    api("androidx.compose.material3:material3:1.3.2")
    api("androidx.compose.runtime:runtime:1.8.3")
    api("androidx.compose.ui:ui-tooling-preview:1.8.3")
    debugApi("androidx.compose.ui:ui-tooling:1.8.3")

    testImplementation("junit:junit:4.13.2")
}
