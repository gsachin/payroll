pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "payroll-mobile"

include(":app")
include(":core:network")
include(":core:security")
include(":core:database")
include(":core:designsystem")
include(":feature:auth")
include(":feature:chat")
include(":feature:attendance")
include(":feature:setup")
include(":feature:payroll")
include(":feature:billing")
include(":feature:selfservice")
include(":feature:activity")
include(":feature:settings")
