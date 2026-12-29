package com.payroll.mobile.designsystem

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AccessibilityLocalizationTest {
    private fun repositoryRoot(): File {
        val userDir = System.getProperty("user.dir") ?: "."
        var current = File(userDir).absoluteFile
        while (true) {
            if (File(current, "handoff/openapi.yaml").isFile) return current
            current = current.parentFile ?: error("Repository root not found from $userDir")
        }
    }

    private fun collectStringFields(
        value: Any,
        prefix: String,
        out: MutableList<Pair<String, String>>,
    ) {
        value.javaClass.declaredFields
            .filter { !it.isSynthetic && !java.lang.reflect.Modifier.isStatic(it.modifiers) }
            .forEach { field ->
                field.isAccessible = true
                val fieldValue = field.get(value)
                val name = if (prefix.isEmpty()) field.name else "$prefix.${field.name}"
                when {
                    field.type == String::class.java -> out.add(name to (fieldValue as String))
                    fieldValue != null && field.type.name.startsWith(
                        "com.payroll.mobile.designsystem.PayrollStringsPart",
                    ) -> collectStringFields(fieldValue, name, out)
                }
            }
    }

    private fun stringFields(strings: PayrollStrings): List<Pair<String, String>> =
        mutableListOf<Pair<String, String>>().also { collectStringFields(strings, "", it) }

    @Test
    fun `A08-02 largest font and TalkBack pass on main flows`() {
        val english = payrollStrings(AppLanguage.EN)
        val hindi = payrollStrings(AppLanguage.HI)

        for (strings in listOf(english, hindi)) {
            val fields = stringFields(strings)
            assertTrue("String bundle must cover the main flows", fields.size >= 60)
            fields.forEach { (name, value) ->
                assertTrue("$name must not be blank for ${strings.language}", value.isNotBlank())
            }

            val specs = AccessibilityAudit.mainFlowSpecs(strings)
            assertEquals(MainFlow.entries.toSet(), specs.map { it.flow }.toSet())
            val issues = AccessibilityAudit.audit(
                specs = specs,
                fontScale = MAX_SUPPORTED_FONT_SCALE,
            )
            assertTrue("Accessibility audit failed: $issues", issues.isEmpty())
            specs.forEach { spec ->
                assertTrue("${spec.flow} must scroll for large fonts", spec.scrollable)
                assertTrue("${spec.flow} must support large fonts", spec.supportsLargeFont)
                assertTrue(
                    "${spec.flow} touch targets must be at least 48dp",
                    spec.minTouchTargetDp >= MIN_TOUCH_TARGET_DP,
                )
                assertTrue(spec.interactiveLabels.isNotEmpty())
                assertTrue(spec.liveStatusLabels.isNotEmpty())
                spec.interactiveLabels.forEach { label ->
                    assertTrue("${spec.flow} has a blank TalkBack label", label.isNotBlank())
                }
                spec.liveStatusLabels.forEach { label ->
                    assertTrue("${spec.flow} has a blank live status label", label.isNotBlank())
                }
            }
        }

        val englishSpecs = AccessibilityAudit.mainFlowSpecs(english)
        val hindiSpecs = AccessibilityAudit.mainFlowSpecs(hindi)
        assertNotEquals(
            englishSpecs.flatMap { it.interactiveLabels },
            hindiSpecs.flatMap { it.interactiveLabels },
        )
        val fieldsEnglish = stringFields(english).associate { (name, value) ->
            name.substringAfterLast('.') to value
        }
        val fieldsHindi = stringFields(hindi).associate { (name, value) ->
            name.substringAfterLast('.') to value
        }
        listOf("signIn", "settingsTitle", "activity", "notifications", "save", "back")
            .forEach { field ->
                assertNotEquals(
                    "Hindi $field must be translated",
                    fieldsEnglish[field],
                    fieldsHindi[field],
                )
            }

        assertTrue(MAX_SUPPORTED_FONT_SCALE >= 2.0f)
        assertTrue(MIN_TOUCH_TARGET_DP >= 48)
    }

    @Test
    fun `A08-02 notification copy is localized and privacy safe`() {
        val english = payrollStrings(AppLanguage.EN)
        val hindi = payrollStrings(AppLanguage.HI)
        val types = listOf(
            "REQUEST_SUBMITTED",
            "REQUEST_DECIDED",
            "PROFILE_CHANGE_APPROVED",
            "PAYSLIP_READY",
            "INVOICE_GENERATED",
            "ATTENDANCE_REMINDER",
            "UNKNOWN_EVENT",
        )
        for (type in types) {
            val enCopy = notificationDisplay(type, english)
            val hiCopy = notificationDisplay(type, hindi)
            assertTrue(enCopy.title.isNotBlank() && enCopy.body.isNotBlank())
            assertTrue(hiCopy.title.isNotBlank() && hiCopy.body.isNotBlank())
            assertNotEquals(enCopy, hiCopy)
            assertFalse(enCopy.toString().contains("/requests/"))
            assertFalse(hiCopy.toString().contains("/requests/"))
            assertFalse(Regex("\\d").containsMatchIn(enCopy.toString()))
            assertFalse(Regex("\\d").containsMatchIn(hiCopy.toString()))
        }
        val hostile = notificationDisplay(
            "REQUEST_DECIDED amount 50000 account 12345678",
            english,
        )
        assertEquals(english.notificationGenericTitle, hostile.title)
        assertFalse(hostile.toString().contains("50000"))
        assertFalse(hostile.toString().contains("12345678"))
    }

    @Test
    fun `A08-02 app resources provide English and Hindi notification strings`() {
        val root = repositoryRoot()
        val english = File(root, "android/app/src/main/res/values/strings.xml")
        val hindi = File(root, "android/app/src/main/res/values-hi/strings.xml")
        assertTrue("Missing English resources: $english", english.isFile)
        assertTrue("Missing Hindi resources: $hindi", hindi.isFile)
        val englishText = english.readText()
        val hindiText = hindi.readText()
        listOf(
            "notification_channel_name",
            "notification_channel_description",
            "notification_generic_title",
            "notification_generic_body",
        ).forEach { name ->
            assertTrue("English resource missing $name", englishText.contains("name=\"$name\""))
            assertTrue("Hindi resource missing $name", hindiText.contains("name=\"$name\""))
        }
        assertNotEquals(englishText, hindiText)
    }
}
