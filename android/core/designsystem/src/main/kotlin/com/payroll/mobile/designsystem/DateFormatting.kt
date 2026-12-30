package com.payroll.mobile.designsystem

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

/**
 * The single date presentation contract for the app: every user-visible date
 * uses `d MMM yyyy` (for example `25 Dec 2026`) while the API wire format is
 * ISO `yyyy-MM-dd`.
 */
object PayrollDates {
    private val ISO_PATTERN = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val DISPLAY_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)

    fun isValidIso(value: String): Boolean =
        ISO_PATTERN.matches(value.trim()) && runCatching { LocalDate.parse(value.trim()) }.isSuccess

    fun parseIso(value: String?): LocalDate? {
        val text = value?.trim().orEmpty()
        if (text.isEmpty() || !ISO_PATTERN.matches(text)) return null
        return try {
            LocalDate.parse(text)
        } catch (_: DateTimeParseException) {
            null
        }
    }

    fun format(iso: String?): String {
        val text = iso?.trim().orEmpty()
        if (text.isEmpty()) return text
        val parsed = parseIso(text)
        if (parsed != null) return DISPLAY_FORMAT.format(parsed)
        val displayParsed = parseDisplay(text)
        return if (displayParsed != null) DISPLAY_FORMAT.format(displayParsed) else text
    }

    fun parseDisplay(value: String?): LocalDate? {
        val text = value?.trim().orEmpty()
        if (text.isEmpty()) return null
        parseIso(text)?.let { return it }
        return try {
            LocalDate.parse(text, DISPLAY_FORMAT)
        } catch (_: DateTimeParseException) {
            null
        }
    }

    fun toIso(value: String?): String? = parseDisplay(value)?.toString()

    fun displayToIsoOrNull(value: String?): String? = toIso(value)

    fun isoFromMillis(millis: Long): String =
        Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate().toString()

    fun millisFromIso(iso: String?): Long? =
        parseIso(iso)?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli()

    private val ISO_MONTH_PATTERN = Regex("^\\d{4}-\\d{2}$")
    private val MONTH_DISPLAY_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH)

    fun formatMonth(isoMonth: String?): String {
        val text = isoMonth?.trim().orEmpty()
        if (text.isEmpty()) return text
        if (!ISO_MONTH_PATTERN.matches(text)) {
            return toIsoMonth(text)?.let { formatMonth(it) } ?: text
        }
        return runCatching {
            java.time.YearMonth.parse(text).format(MONTH_DISPLAY_FORMAT)
        }.getOrDefault(text)
    }

    fun toIsoMonth(value: String?): String? {
        val text = value?.trim().orEmpty()
        if (text.isEmpty()) return null
        if (ISO_MONTH_PATTERN.matches(text)) {
            return runCatching { java.time.YearMonth.parse(text).toString() }.getOrNull()
        }
        return runCatching {
            java.time.YearMonth.parse(text, MONTH_DISPLAY_FORMAT).toString()
        }.getOrNull()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PayrollDateField(
    label: String,
    isoValue: String,
    onIsoChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
    pickerTitle: String = label,
    confirmLabel: String = "OK",
    cancelLabel: String = "Cancel",
) {
    var text by rememberSaveable(isoValue) {
        mutableStateOf(if (PayrollDates.isValidIso(isoValue)) PayrollDates.format(isoValue) else isoValue)
    }
    LaunchedEffect(isoValue) {
        val display = if (PayrollDates.isValidIso(isoValue)) {
            PayrollDates.format(isoValue)
        } else {
            isoValue
        }
        if (display != text) text = display
    }
    var showPicker by rememberSaveable { mutableStateOf(false) }
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        OutlinedTextField(
            value = text,
            onValueChange = { entered ->
                text = entered
                val iso = PayrollDates.toIso(entered)
                if (iso != null) onIsoChange(iso) else if (entered.isBlank()) onIsoChange("")
            },
            label = { Text(label) },
            singleLine = true,
            enabled = enabled,
            isError = error != null,
            supportingText = error?.let { message -> { Text(message) } },
            modifier = Modifier
                .weight(1f)
                .heightIn(min = 48.dp),
        )
        IconButton(
            onClick = { showPicker = true },
            enabled = enabled,
            modifier = Modifier
                .heightIn(min = 48.dp)
                .payrollTalkBack(label, role = Role.Button),
        ) {
            Text("📅")
        }
    }
    if (showPicker) {
        val initial = PayrollDates.millisFromIso(isoValue)
            ?: PayrollDates.parseDisplay(text)?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli()
        val pickerState = rememberDatePickerState(initialSelectedDateMillis = initial)
        DatePickerDialog(
            onDismissRequest = { showPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { millis ->
                            val iso = PayrollDates.isoFromMillis(millis)
                            text = PayrollDates.format(iso)
                            onIsoChange(iso)
                        }
                        showPicker = false
                    },
                    modifier = Modifier.payrollButtonTarget(),
                ) {
                    Text(confirmLabel)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showPicker = false },
                    modifier = Modifier.payrollButtonTarget(),
                ) {
                    Text(cancelLabel)
                }
            },
        ) {
            DatePicker(
                state = pickerState,
                title = {
                    Text(
                        text = pickerTitle,
                        modifier = Modifier.padding(start = 24.dp, top = 16.dp),
                    )
                },
                headline = null,
                showModeToggle = false,
            )
        }
    }
}
