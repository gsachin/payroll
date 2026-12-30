package com.payroll.mobile.feature.attendance

data class OverviewView(
    val date: String,
    val headcount: Int,
    val presentToday: Int,
    val unmarkedToday: Int,
    val activeProjects: Int,
    val invoicedThisMonthPaise: Long,
    val waitingRequests: Int,
)

data class AttendanceReportRowView(
    val employeeId: String,
    val name: String,
    val present: Int,
    val halfDay: Int,
    val wfh: Int,
    val leave: Int,
    val absent: Int,
    val holiday: Int,
    val weeklyOff: Int,
    val unmarked: Int,
)

data class DayChangeView(
    val actorName: String,
    val reason: String,
    val oldSummary: String,
    val newSummary: String,
    val createdAt: String,
)

data class CorrectDayResultView(
    val dayId: String,
    val status: String,
    val version: Int,
    val payEffect: String,
    val billEffect: String,
)

data class OverviewUiState(
    val loading: Boolean = false,
    val data: OverviewView? = null,
    val amountsVisible: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
) {
    fun amountText(): String {
        val paise = data?.invoicedThisMonthPaise ?: return MASK
        return if (amountsVisible) formatPaise(paise) else MASK
    }

    companion object {
        const val MASK = "••••"
    }
}

data class AttendanceReportUiState(
    val month: String = "",
    val projectId: String = "",
    val rows: List<AttendanceReportRowView> = emptyList(),
    val loading: Boolean = false,
    val exporting: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val exportedFileId: String? = null,
    val savedMessage: String? = null,
)

data class CorrectDayUiState(
    val dayId: String = "",
    val history: List<DayChangeView> = emptyList(),
    val loading: Boolean = false,
    val submitting: Boolean = false,
    val status: String = "PRESENT",
    val isNightShift: Boolean = false,
    val reason: String = "",
    val version: String = "",
    val locked: Boolean = false,
    val errorMessage: String? = null,
    val requestId: String? = null,
    val denied: Boolean = false,
    val savedMessage: String? = null,
    val payEffect: String? = null,
    val billEffect: String? = null,
    val stepUpVisible: Boolean = false,
    val pin: String = "",
    val stepUpError: String? = null,
    val stepUpRequestId: String? = null,
    val grant: String? = null,
)

internal fun formatPaise(paise: Long): String {
    val negative = paise < 0
    val abs = kotlin.math.abs(paise)
    val rupees = abs / 100
    val fraction = (abs % 100).toString().padStart(2, '0')
    val sign = if (negative) "-" else ""
    return "${sign}₹$rupees.$fraction"
}
