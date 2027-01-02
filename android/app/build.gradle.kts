plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.payroll.mobile.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.payroll.mobile.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        val apiBaseUrl = providers.gradleProperty("API_BASE_URL")
            .getOrElse("http://10.0.2.2:3100/api/mobile/v1/")
        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
        fun firebaseField(name: String): String =
            providers.gradleProperty("FCM_$name").orElse("").get()
        listOf("APPLICATION_ID", "API_KEY", "PROJECT_ID", "SENDER_ID").forEach { name ->
            buildConfigField(
                "String",
                "FCM_$name",
                "\"${firebaseField(name)}\"",
            )
        }
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }

    testOptions {
        animationsDisabled = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(project(":core:network"))
    implementation(project(":core:security"))
    implementation(project(":core:database"))
    implementation(project(":core:designsystem"))
    implementation(project(":feature:auth"))
    implementation(project(":feature:chat"))
    implementation(project(":feature:attendance"))
    implementation(project(":feature:setup"))
    implementation(project(":feature:payroll"))
    implementation(project(":feature:billing"))
    implementation(project(":feature:selfservice"))
    implementation(project(":feature:activity"))
    implementation(project(":feature:settings"))

    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.0")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.navigation:navigation-compose:2.9.4")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.compose.ui:ui:1.8.3")
    implementation("androidx.compose.ui:ui-tooling-preview:1.8.3")
    implementation("androidx.compose.runtime:runtime:1.8.3")
    implementation("com.google.firebase:firebase-messaging:26.0.3")
    debugImplementation("androidx.compose.ui:ui-tooling:1.8.3")
    debugImplementation("androidx.compose.ui:ui-test-manifest:1.8.3")

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test:rules:1.7.0")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4:1.8.3")
}
