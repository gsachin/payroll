plugins {
    id("com.android.library")
}

android {
    namespace = "com.payroll.mobile.security"
    compileSdk = 36

    defaultConfig {
        minSdk = 26
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    api(project(":core:network"))
    testImplementation("junit:junit:4.13.2")
}
