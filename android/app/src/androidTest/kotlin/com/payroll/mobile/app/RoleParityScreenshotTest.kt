package com.payroll.mobile.app

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.PayrollBottomTabs
import com.payroll.mobile.designsystem.PayrollTab
import com.payroll.mobile.designsystem.PayrollTheme
import com.payroll.mobile.designsystem.ProvidePayrollLanguage
import com.payroll.mobile.designsystem.payrollStrings
import com.payroll.mobile.feature.activity.ActivityFilter
import com.payroll.mobile.feature.attendance.AttendanceProject
import com.payroll.mobile.feature.attendance.AttendanceReportRowView
import com.payroll.mobile.feature.attendance.AttendanceReportScreen
import com.payroll.mobile.feature.attendance.AttendanceReportUiState
import com.payroll.mobile.feature.attendance.AttendanceRowUi
import com.payroll.mobile.feature.attendance.AttendanceUiState
import com.payroll.mobile.feature.attendance.CorrectDayScreen
import com.payroll.mobile.feature.attendance.CorrectDayUiState
import com.payroll.mobile.feature.attendance.DayChangeView
import com.payroll.mobile.feature.attendance.MarkAttendanceScreen
import com.payroll.mobile.feature.attendance.OverviewScreen
import com.payroll.mobile.feature.attendance.OverviewUiState
import com.payroll.mobile.feature.attendance.OverviewView
import com.payroll.mobile.feature.auth.AuthPhase
import com.payroll.mobile.feature.auth.AuthUiState
import com.payroll.mobile.feature.auth.LoginScreen
import com.payroll.mobile.feature.chat.CapabilityManifest
import com.payroll.mobile.feature.chat.ChatCardRow
import com.payroll.mobile.feature.chat.ChatCardView
import com.payroll.mobile.feature.chat.ChatMessage
import com.payroll.mobile.feature.chat.ChatShell
import com.payroll.mobile.feature.chat.ChatUiState
import com.payroll.mobile.feature.chat.PendingAction
import com.payroll.mobile.feature.chat.PendingStatus
import com.payroll.mobile.feature.chat.ReviewRow
import com.payroll.mobile.feature.chat.StepUpMethod
import com.payroll.mobile.feature.chat.StepUpUiState
import com.payroll.mobile.feature.chat.ToolDefinition
import com.payroll.mobile.feature.billing.BillingAccess
import com.payroll.mobile.feature.billing.BillingRepository
import com.payroll.mobile.feature.billing.BillingSection
import com.payroll.mobile.feature.billing.BillingShell
import com.payroll.mobile.feature.billing.BillingUiState
import com.payroll.mobile.feature.billing.BillingViewModel
import com.payroll.mobile.feature.billing.ClientOption
import com.payroll.mobile.feature.billing.InvoiceFormState
import com.payroll.mobile.feature.billing.InvoiceLineView
import com.payroll.mobile.feature.billing.InvoiceView
import com.payroll.mobile.feature.billing.PaymentFormState
import com.payroll.mobile.feature.billing.PaymentView
import com.payroll.mobile.feature.billing.ProjectOption
import com.payroll.mobile.feature.payroll.AdvanceFormState
import com.payroll.mobile.feature.payroll.AdvanceView
import com.payroll.mobile.feature.payroll.ExitFormState
import com.payroll.mobile.feature.payroll.PayFormState
import com.payroll.mobile.feature.payroll.PayItemView
import com.payroll.mobile.feature.payroll.PayLineView
import com.payroll.mobile.feature.payroll.PayrollAccess
import com.payroll.mobile.feature.payroll.PayrollRepository
import com.payroll.mobile.feature.payroll.PayrollSection
import com.payroll.mobile.feature.payroll.PayrollShell
import com.payroll.mobile.feature.payroll.PayrollUiState
import com.payroll.mobile.feature.payroll.PayrollViewModel
import com.payroll.mobile.feature.payroll.SettlementItemView
import com.payroll.mobile.feature.payroll.SettlementView
import com.payroll.mobile.feature.selfservice.AskAdminFormState
import com.payroll.mobile.feature.selfservice.AttendanceDayView
import com.payroll.mobile.feature.selfservice.ExpenseFormState
import com.payroll.mobile.feature.selfservice.LeaveBalanceView
import com.payroll.mobile.feature.selfservice.LeaveFormState
import com.payroll.mobile.feature.selfservice.LeaveTypeView
import com.payroll.mobile.feature.selfservice.PayQueryFormState
import com.payroll.mobile.feature.selfservice.ProfileFormState
import com.payroll.mobile.feature.selfservice.RequestMessageView
import com.payroll.mobile.feature.selfservice.RequestView
import com.payroll.mobile.feature.selfservice.SelfServiceAccess
import com.payroll.mobile.feature.selfservice.SelfServiceRepository
import com.payroll.mobile.feature.selfservice.SelfServiceSection
import com.payroll.mobile.feature.selfservice.SelfServiceShell
import com.payroll.mobile.feature.selfservice.SelfServiceUiState
import com.payroll.mobile.feature.selfservice.SelfServiceViewModel
import com.payroll.mobile.feature.selfservice.TimesheetDayEdit
import com.payroll.mobile.feature.selfservice.TimesheetFormState
import com.payroll.mobile.feature.selfservice.TimesheetView
import com.payroll.mobile.feature.settings.SettingsScreen
import com.payroll.mobile.feature.settings.SettingsUiState
import com.payroll.mobile.feature.setup.ImportPreview
import com.payroll.mobile.feature.setup.ImportRowResult
import com.payroll.mobile.feature.setup.SetupAccess
import com.payroll.mobile.feature.setup.SetupClient
import com.payroll.mobile.feature.setup.SetupFormKind
import com.payroll.mobile.feature.setup.SetupFormState
import com.payroll.mobile.feature.setup.SetupJobRole
import com.payroll.mobile.feature.setup.SetupPerson
import com.payroll.mobile.feature.setup.SetupPlacement
import com.payroll.mobile.feature.setup.SetupProject
import com.payroll.mobile.feature.setup.SetupSection
import com.payroll.mobile.feature.setup.SetupSheet
import com.payroll.mobile.feature.setup.SetupShell
import com.payroll.mobile.feature.setup.SetupUiState
import com.payroll.mobile.network.generated.Me
import com.payroll.mobile.network.generated.Org
import java.io.File
import java.io.FileOutputStream
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Role x task parity screenshot test (A01-A08). One capture per role and one
 * of the 32 parity tasks in handoff/LLD_Architecture_API_Web_Android.md §4.
 * Every capture renders the production composable; denied roles render the
 * same production screen in its denied / read-only state.
 */
@RunWith(AndroidJUnit4::class)
class RoleParityScreenshotTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun captureAllRoleTaskScreenshots_A01_A02_A03_A04_A05_A06_A07_A08() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val outputDir = File(context.getExternalFilesDir(null), "screenshots").apply { mkdirs() }
        outputDir.listFiles()
            ?.filter { it.isFile && it.extension.equals("png", ignoreCase = true) }
            ?.forEach { it.delete() }

        val selected = mutableStateOf(ParityCase(ROLES.first(), TASKS.first()))
        composeRule.setContent {
            PayrollTheme {
                ProvidePayrollLanguage(AppLanguage.EN) {
                    val current = selected.value
                    Column(modifier = Modifier.fillMaxSize()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                        ) {
                            ParityScreen(case = current)
                        }
                        if (current.task.id != "01") {
                            PayrollBottomTabs(
                                selected = tabFor(current.task.id),
                                onSelect = { },
                            )
                        }
                    }
                }
            }
        }

        val captured = mutableListOf<File>()
        for (task in TASKS) {
            for (role in ROLES) {
                val case = ParityCase(role, task)
                composeRule.runOnIdle { selected.value = case }
                composeRule.waitForIdle()
                val bitmap = composeRule.onRoot().captureToImage().asAndroidBitmap()
                val file = File(outputDir, "${role}__${task.fileName}.png")
                FileOutputStream(file).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
                }
                captured += file
                println("SCREENSHOT_CAPTURED: ${file.absolutePath}")
            }
        }
        println("SCREENSHOT_COUNT: ${captured.size}")
        println("SCREENSHOT_DIR: ${outputDir.absolutePath}")
        assertEquals(ROLES.size * TASKS.size, captured.size)
        assertEquals(
            ROLES.size * TASKS.size,
            outputDir.listFiles { file -> file.isFile && file.extension == "png" }?.size,
        )
        captured.forEach { file ->
            assertEquals(true, file.exists() && file.length() > 0L)
        }
    }
}

private const val TODAY = "2026-12-29"
private const val MONTH_ISO = "2026-12"
private const val MONTH_LABEL = "Dec 2026"

private val ROLES = listOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE", "VIEWER")

private data class ParityTask(
    val id: String,
    val title: String,
    val fileName: String,
    val allowedRoles: Set<String>,
) {
    fun allowed(role: String): Boolean = role in allowedRoles
}

private val ADMINS = setOf("SUPER_ADMIN", "ADMIN")
private val EMPLOYEE_ONLY = setOf("EMPLOYEE")
private val SELF_SERVICE = setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "EMPLOYEE")

private val TASKS = listOf(
    ParityTask("01", "Sign in/out", "01_sign_in_out", ROLES.toSet()),
    ParityTask("02", "Account and settings", "02_account_and_settings", ROLES.toSet()),
    ParityTask("03", "Business overview", "03_business_overview", setOf("SUPER_ADMIN", "ADMIN", "VIEWER")),
    ParityTask("04", "Add a person", "04_add_a_person", ADMINS),
    ParityTask("05", "Import spreadsheet", "05_import_spreadsheet", ADMINS),
    ParityTask("06", "Find a person", "06_find_a_person", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER")),
    ParityTask("07", "Exit and settlement", "07_exit_and_settlement", ADMINS),
    ParityTask("08", "Archive/delete user", "08_archive_delete_user", ADMINS),
    ParityTask("09", "Add a client", "09_add_a_client", ADMINS),
    ParityTask("10", "Clients and projects", "10_clients_and_projects", setOf("SUPER_ADMIN", "ADMIN", "VIEWER")),
    ParityTask("11", "Add a project", "11_add_a_project", ADMINS),
    ParityTask("12", "Job role and rates", "12_job_role_and_rates", ADMINS),
    ParityTask("13", "Assign people", "13_assign_people", ADMINS),
    ParityTask("14", "Mark attendance", "14_mark_attendance", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR")),
    ParityTask("15", "Correct a day", "15_correct_a_day", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR")),
    ParityTask("16", "Attendance report", "16_attendance_report", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER")),
    ParityTask("17", "My attendance", "17_my_attendance", EMPLOYEE_ONLY),
    ParityTask("18", "Send timesheet", "18_send_timesheet", EMPLOYEE_ONLY),
    ParityTask("19", "Payroll summary", "19_payroll_summary", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER")),
    ParityTask("20", "Mark salary paid", "20_mark_salary_paid", ADMINS),
    ParityTask("21", "Give advance", "21_give_advance", ADMINS),
    ParityTask("22", "My advances", "22_my_advances", EMPLOYEE_ONLY),
    ParityTask("23", "My payslip", "23_my_payslip", EMPLOYEE_ONLY),
    ParityTask("24", "Pay question", "24_pay_question", SELF_SERVICE),
    ParityTask("25", "Ask payroll admin", "25_ask_payroll_admin", SELF_SERVICE),
    ParityTask("26", "Create invoice", "26_create_invoice", ADMINS),
    ParityTask("27", "Invoices", "27_invoices", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER")),
    ParityTask("28", "Record client payment", "28_record_client_payment", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR")),
    ParityTask("29", "Approve requests", "29_approve_requests", setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR")),
    ParityTask("30", "Apply for leave", "30_apply_for_leave", SELF_SERVICE),
    ParityTask("31", "Claim expense", "31_claim_expense", SELF_SERVICE),
    ParityTask("32", "My details", "32_my_details", SELF_SERVICE),
)

private data class ParityCase(
    val role: String,
    val task: ParityTask,
)

private val ALL_CAPABILITIES = setOf(
    "auth.self",
    "admin.org",
    "overview.view",
    "people.view",
    "attendance.mark",
    "attendance.correct_pre_lock",
    "attendance.correct_post_lock",
    "requests.approve",
    "payroll.view",
    "payroll.mark_paid",
    "advances.manage",
    "invoices.view",
    "invoices.create_void",
    "payments.record_reverse",
    "settlement.exit",
    "accounts.archive_delete",
    "requests.self_service",
    "files.view_download",
    "policy.configure",
)

private val SUPERVISOR_CAPABILITIES = setOf(
    "auth.self",
    "people.view",
    "attendance.mark",
    "attendance.correct_pre_lock",
    "requests.approve",
    "payroll.view",
    "invoices.view",
    "payments.record_reverse",
    "requests.self_service",
    "files.view_download",
)

private val EMPLOYEE_CAPABILITIES = setOf(
    "auth.self",
    "people.view",
    "payroll.view",
    "advances.manage",
    "settlement.exit",
    "requests.self_service",
    "files.view_download",
)

private val VIEWER_CAPABILITIES = setOf(
    "auth.self",
    "overview.view",
    "people.view",
    "payroll.view",
    "invoices.view",
    "files.view_download",
)

private val ADMIN_GATED_ACTIONS = setOf(
    "resetPin",
    "updatePerson",
    "deleteTestPerson",
    "archivePerson",
    "exitPerson",
    "finaliseSettlement",
    "paySettlement",
    "lockPayRun",
    "voidPayRun",
    "payLine",
    "reversePayLine",
    "createAdjustment",
    "giveAdvance",
    "adjustAdvance",
    "createRecovery",
    "createInvoice",
    "voidInvoice",
    "recordPayment",
    "reversePayment",
    "createCreditNote",
    "createPolicyVersion",
)

private fun capabilitiesFor(role: String): Set<String> = when (role) {
    "SUPER_ADMIN", "ADMIN" -> ALL_CAPABILITIES
    "SUPERVISOR" -> SUPERVISOR_CAPABILITIES
    "EMPLOYEE" -> EMPLOYEE_CAPABILITIES
    "VIEWER" -> VIEWER_CAPABILITIES
    else -> emptySet()
}

private fun userFor(role: String): Me = Me(
    id = "user-${role.lowercase()}",
    fullName = when (role) {
        "SUPER_ADMIN" -> "Aarav Mehta"
        "ADMIN" -> "Priya Sharma"
        "SUPERVISOR" -> "Imran Khan"
        "EMPLOYEE" -> "Ravi Kumar"
        else -> "Neha Verma"
    },
    role = role,
    orgName = "Acme Payroll Services",
    bankLast4 = "4321",
    idLast4 = "7766",
    mobile = "9876543210",
)

private const val DENIED_MESSAGE = "You do not have permission to perform this action."

private val samplePayLine = PayLineView(
    id = "line-001",
    employeeId = "emp-001",
    name = "Ravi Kumar",
    payableDays = 26.0,
    grossPaise = 3120000,
    netPaise = 2980000,
    status = "PENDING",
    paidAt = null,
    bankLast4 = "4321",
    payslipFileId = "file-ps-001",
    items = listOf(
        PayItemView(
            kind = "BASIC",
            description = "Basic pay",
            workDate = "2026-12-01",
            amountPaise = 2600000,
        ),
        PayItemView(
            kind = "ALLOWANCE",
            description = "Night allowance",
            workDate = "2026-12-15",
            amountPaise = 520000,
        ),
    ),
    version = 2,
)

private val sampleSettlement = SettlementView(
    id = "stl-001",
    employeeId = "emp-001",
    lastWorkingDate = "2026-12-31",
    status = "PENDING",
    items = listOf(
        SettlementItemView(
            kind = "SALARY",
            description = "Final salary",
            workDate = "2026-12-31",
            amountPaise = 1500000,
        ),
        SettlementItemView(
            kind = "LEAVE",
            description = "Leave encashment",
            workDate = null,
            amountPaise = 200000,
        ),
    ),
    netPaise = 1700000,
    fileId = null,
    version = 1,
)

private val sampleInvoice = InvoiceView(
    id = "inv-001",
    invoiceNumber = "INV-2026-001",
    status = "GENERATED",
    isOverdue = false,
    lines = listOf(
        InvoiceLineView(
            id = "inv-line-001",
            workDate = "2026-12-15",
            name = "Ravi Kumar",
            kind = "REGULAR",
            dayFraction = 1.0,
            billRatePaise = 120000,
            allowancePaise = 0,
            lineTotalPaise = 120000,
        ),
    ),
    subtotalPaise = 120000,
    cgstPaise = 10800,
    sgstPaise = 10800,
    igstPaise = 0,
    totalPaise = 141600,
    outstandingPaise = 141600,
    dueDate = "2027-01-15",
    warnings = emptyList(),
    fileId = "file-inv-001",
    version = 1,
)

private val samplePerson = SetupPerson(
    id = "emp-001",
    fullName = "Ravi Kumar",
    role = "EMPLOYEE",
    status = "ACTIVE",
    version = 3,
    email = "ravi.kumar@example.com",
    mobile = "9876543210",
    joinedOn = "2024-06-03",
    bankLast4 = "4321",
    idLast4 = "7766",
)

private val sampleClient = SetupClient(
    id = "client-001",
    name = "Acme Constructions",
    addressLine = "12 MG Road",
    city = "Pune",
    state = "Maharashtra",
    stateCode = "27",
    pinCode = "411001",
    country = "IN",
    gstin = "27ABCDE1234F1Z5",
    contactName = "Neha Sharma",
    contactMobile = "9812345678",
    status = "ACTIVE",
    version = 1,
)

private val sampleProject = SetupProject(
    id = "proj-001",
    kind = "FIXED",
    clientId = "client-001",
    name = "Metro Site",
    status = "ACTIVE",
    startDate = "2026-04-01",
    endDate = "2027-03-31",
    siteAddress = "Sector 12",
    siteCity = "Pune",
    siteState = "Maharashtra",
    siteStateCode = "27",
    sitePinCode = "411001",
    version = 1,
)

private val sampleJobRole = SetupJobRole(
    id = "role-001",
    code = "SEC",
    name = "Security Guard",
    billRatePaise = 120000,
    costRatePaise = 95000,
    nightAllowancePaise = 10000,
    otherAllowancePaise = 0,
    active = true,
    version = 1,
)

private val samplePlacement = SetupPlacement(
    id = "place-001",
    employeeId = "emp-001",
    projectId = "proj-001",
    jobRoleId = "role-001",
    startDate = "2026-12-01",
    endDate = null,
    supervisorId = null,
    billRatePaise = 120000,
    costRatePaise = 95000,
    nightAllowancePaise = 10000,
    otherAllowancePaise = 0,
    defaultNightShift = false,
    weeklyOffDays = listOf(0),
    version = 1,
)

private val sampleRequest = RequestView(
    id = "req-001",
    type = "LEAVE",
    status = "WAITING",
    summary = "Leave request · 30 Dec 2026 to 31 Dec 2026",
    details = mapOf(
        "leaveTypeId" to "leave-001",
        "fromDate" to "2026-12-30",
        "toDate" to "2026-12-31",
        "reason" to "Family function",
    ),
    messages = listOf(
        RequestMessageView(
            id = "msg-001",
            authorName = "Ravi Kumar",
            body = "Please approve my leave.",
            createdAt = "2026-12-29T09:30:00Z",
        ),
    ),
    version = 1,
)

private fun billingViewModel(role: String): BillingViewModel = BillingViewModel(
    repository = BillingRepository(
        remote = UnusedBillingRemote(),
        access = BillingAccess.forRole(role, capabilitiesFor(role)),
    ),
    todayProvider = { TODAY },
    monthProvider = { MONTH_ISO },
)

private fun payrollViewModel(role: String): PayrollViewModel = PayrollViewModel(
    repository = PayrollRepository(
        remote = UnusedPayrollRemote(),
        access = PayrollAccess.forRole(role, capabilitiesFor(role)),
    ),
    todayProvider = { TODAY },
    monthProvider = { MONTH_ISO },
)

private fun selfServiceViewModel(role: String): SelfServiceViewModel = SelfServiceViewModel(
    repository = SelfServiceRepository(
        remote = UnusedSelfServiceRemote(),
        access = SelfServiceAccess.forRole(role, capabilitiesFor(role)),
    ),
    actorId = "user-${role.lowercase()}",
    todayProvider = { TODAY },
    monthProvider = { MONTH_ISO },
)

@Composable
private fun ParityScreen(case: ParityCase) {
    val role = case.role
    val task = case.task
    val strings = payrollStrings(AppLanguage.EN)
    val allowed = task.allowed(role)
    val denied = !allowed
    when (task.id) {
        "01" -> LoginScreen(
            state = AuthUiState(
                phase = AuthPhase.Login,
                identifier = when (role) {
                    "SUPER_ADMIN" -> "super.admin@acme.test"
                    "ADMIN" -> "admin@acme.test"
                    "SUPERVISOR" -> "supervisor@acme.test"
                    "EMPLOYEE" -> "employee@acme.test"
                    else -> "viewer@acme.test"
                },
            ),
            strings = strings,
            onIdentifierChange = { },
            onPasswordChange = { },
            onSharedDeviceChange = { _ -> },
            onSignIn = { },
        )
        "02" -> SettingsScreen(
            state = SettingsUiState(
                organization = Org(
                    name = "Acme Payroll Services",
                    legalName = "Acme Payroll Services Private Limited",
                    address = "12 MG Road",
                    city = "Pune",
                    state = "Maharashtra",
                    stateCode = "27",
                    pinCode = "411001",
                    gstin = "27ABCDE1234F1Z5",
                    version = 3,
                ),
            ),
            strings = strings,
            policyVersion = "v3",
            user = userFor(role),
            showBack = false,
            onBack = { },
            onLanguageSelect = { _ -> },
            onTogglePush = { _ -> },
            onToggleInApp = { _ -> },
            onToggleEmail = { _ -> },
            onToggleRequests = { _ -> },
            onTogglePayslip = { _ -> },
            onToggleQueryReply = { _ -> },
            onToggleInvoices = { _ -> },
            onToggleAttendance = { _ -> },
            onSavePreferences = { },
            onDismissMessage = { },
            onPasswordFieldChange = { _, _ -> },
            onSubmitPassword = { },
            onPinFieldChange = { _, _ -> },
            onSubmitPin = { },
            onSignOut = { },
        )
        "03" -> ParityChat(
            role = role,
            state = if (allowed) {
                chatState(
                    role = role,
                    messages = overviewMessages(),
                    chips = defaultChips(),
                )
            } else {
                chatState(
                    role = role,
                    messages = listOf(ChatMessage(1L, false, DENIED_MESSAGE)),
                )
            },
        )
        "04" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PEOPLE,
                sheet = SetupSheet.ADD_PERSON,
                form = SetupFormState.forKind(
                    SetupFormKind.PERSON,
                    mapOf(
                        "fullName" to "Ravi Kumar",
                        "role" to "EMPLOYEE",
                        "email" to "ravi.kumar@example.com",
                        "mobile" to "9876543210",
                        "joinedOn" to "2026-12-01",
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "05" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PEOPLE,
                sheet = SetupSheet.IMPORT_PREVIEW,
                importPreview = ImportPreview(
                    batchId = "batch-001",
                    rows = listOf(
                        ImportRowResult(rowNo = 2, action = "CREATE"),
                        ImportRowResult(rowNo = 3, action = "UPDATE"),
                    ),
                    createCount = 1,
                    updateCount = 1,
                    skipCount = 0,
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "06" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PEOPLE,
                peopleQuery = "Ravi",
                people = if (allowed) listOf(samplePerson) else emptyList(),
            ),
            callbacks = setupCallbacks(),
        )
        "07" -> PayrollShell(
            state = if (allowed) {
                PayrollUiState(
                    access = PayrollAccess.forRole(role, capabilitiesFor(role)),
                    section = PayrollSection.EXIT_SETTLEMENT,
                    month = MONTH_LABEL,
                    exitForm = ExitFormState(
                        employeeId = "emp-001",
                        lastWorkingDate = "2026-12-31",
                        reason = "RESIGNATION",
                        note = "Relocating",
                    ),
                    selectedSettlement = sampleSettlement,
                    settlementPayForm = PayFormState(
                        paidOn = TODAY,
                        reference = "NEFT-STL-001",
                    ),
                )
            } else {
                PayrollUiState(
                    access = PayrollAccess.forRole(role, capabilitiesFor(role)),
                    section = PayrollSection.EXIT_SETTLEMENT,
                    month = MONTH_LABEL,
                    denied = true,
                    errorMessage = DENIED_MESSAGE,
                    requestId = "req-denied-07-${role.lowercase()}",
                )
            },
            viewModel = remember(role) { payrollViewModel(role) },
            onBack = { },
        )
        "08" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PEOPLE,
                sheet = SetupSheet.PERSON_DETAIL,
                selectedPerson = samplePerson,
                form = SetupFormState.forKind(
                    SetupFormKind.PERSON,
                    mapOf(
                        "fullName" to samplePerson.fullName,
                        "role" to samplePerson.role,
                        "email" to samplePerson.email.orEmpty(),
                        "mobile" to samplePerson.mobile.orEmpty(),
                        "joinedOn" to samplePerson.joinedOn.orEmpty(),
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "09" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.CLIENTS,
                sheet = SetupSheet.ADD_CLIENT,
                form = SetupFormState.forKind(
                    SetupFormKind.CLIENT,
                    mapOf(
                        "name" to "Acme Constructions",
                        "addressLine" to "12 MG Road",
                        "city" to "Pune",
                        "state" to "Maharashtra",
                        "stateCode" to "27",
                        "pinCode" to "411001",
                        "country" to "IN",
                        "gstin" to "27ABCDE1234F1Z5",
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "10" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.CLIENTS,
                clients = if (allowed) listOf(sampleClient) else emptyList(),
                projects = if (allowed) listOf(sampleProject) else emptyList(),
            ),
            callbacks = setupCallbacks(),
        )
        "11" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PROJECTS,
                sheet = SetupSheet.ADD_PROJECT,
                clients = if (allowed) listOf(sampleClient) else emptyList(),
                form = SetupFormState.forKind(
                    SetupFormKind.PROJECT,
                    mapOf(
                        "kind" to "FIXED",
                        "clientId" to "client-001",
                        "name" to "Metro Site",
                        "status" to "ACTIVE",
                        "startDate" to "2026-04-01",
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "12" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.ROLES,
                sheet = SetupSheet.JOB_ROLE,
                form = SetupFormState.forKind(
                    SetupFormKind.JOB_ROLE,
                    mapOf(
                        "code" to "SEC",
                        "name" to "Security Guard",
                        "billRate" to "1200",
                        "costRate" to "950",
                        "nightAllowance" to "100",
                        "otherAllowance" to "0",
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "13" -> SetupShell(
            state = setupState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SetupSection.PLACEMENTS,
                sheet = SetupSheet.ASSIGN_PERSON,
                people = if (allowed) listOf(samplePerson) else emptyList(),
                projects = if (allowed) listOf(sampleProject) else emptyList(),
                roles = if (allowed) listOf(sampleJobRole) else emptyList(),
                form = SetupFormState.forKind(
                    SetupFormKind.PLACEMENT,
                    mapOf(
                        "employeeId" to "emp-001",
                        "projectId" to "proj-001",
                        "jobRoleId" to "role-001",
                        "startDate" to "2026-12-01",
                    ),
                ),
            ),
            callbacks = setupCallbacks(),
        )
        "14" -> MarkAttendanceScreen(
            state = if (allowed) {
                AttendanceUiState(
                    projects = listOf(AttendanceProject("proj-001", "Metro Site")),
                    selectedProjectId = "proj-001",
                    date = TODAY,
                    rosterRows = listOf(
                        AttendanceRowUi(
                            placementId = "place-001",
                            employeeId = "emp-001",
                            name = "Ravi Kumar",
                            status = "PRESENT",
                            isNightShift = false,
                            version = 1,
                            dayId = "day-001",
                            expected = true,
                        ),
                        AttendanceRowUi(
                            placementId = "place-002",
                            employeeId = "emp-002",
                            name = "Sunita Devi",
                            status = null,
                            isNightShift = true,
                            version = 0,
                            dayId = null,
                            expected = true,
                        ),
                    ),
                    rosterLocked = false,
                    unsentCount = 1,
                )
            } else {
                AttendanceUiState(
                    date = TODAY,
                    errorMessage = DENIED_MESSAGE,
                    requestId = "req-denied-14-${role.lowercase()}",
                )
            },
            onBack = { },
            onRetryLoad = { },
            onSelectProject = { },
            onDateChange = { },
            onApplyDate = { },
            onCycleStatus = { },
            onToggleNightShift = { },
            onReview = { },
            onCloseReview = { },
            onConfirm = { },
            onSyncNow = { },
        )
        "15" -> CorrectDayScreen(
            state = if (allowed) {
                CorrectDayUiState(
                    dayId = "day-001",
                    history = listOf(
                        DayChangeView(
                            actorName = "Priya Sharma",
                            reason = "Forgot to mark",
                            oldSummary = "Unmarked",
                            newSummary = "Present",
                            createdAt = "2026-12-28T10:15:00Z",
                        ),
                    ),
                    status = "PRESENT",
                    isNightShift = false,
                    reason = "Worker was on site",
                    version = "4",
                    locked = false,
                )
            } else {
                CorrectDayUiState(
                    dayId = "day-001",
                    denied = true,
                    errorMessage = DENIED_MESSAGE,
                    requestId = "req-denied-15-${role.lowercase()}",
                )
            },
            onBack = { },
            onDayIdChange = { },
            onLoadHistory = { },
            onStatusChange = { },
            onToggleNightShift = { },
            onReasonChange = { },
            onVersionChange = { },
            onSubmit = { },
            onPinChange = { },
            onSubmitStepUp = { },
            onCancelStepUp = { },
        )
        "16" -> AttendanceReportScreen(
            state = if (allowed) {
                AttendanceReportUiState(
                    month = MONTH_LABEL,
                    projectId = "proj-001",
                    rows = listOf(
                        AttendanceReportRowView(
                            employeeId = "emp-001",
                            name = "Ravi Kumar",
                            present = 22,
                            halfDay = 1,
                            wfh = 0,
                            leave = 2,
                            absent = 1,
                            holiday = 1,
                            weeklyOff = 4,
                            unmarked = 0,
                        ),
                        AttendanceReportRowView(
                            employeeId = "emp-002",
                            name = "Sunita Devi",
                            present = 20,
                            halfDay = 0,
                            wfh = 1,
                            leave = 1,
                            absent = 0,
                            holiday = 1,
                            weeklyOff = 4,
                            unmarked = 2,
                        ),
                    ),
                    savedMessage = "Report ready",
                    exportedFileId = "file-report-001",
                )
            } else {
                AttendanceReportUiState(
                    month = MONTH_LABEL,
                    denied = true,
                    errorMessage = DENIED_MESSAGE,
                    requestId = "req-denied-16-${role.lowercase()}",
                )
            },
            onBack = { },
            onMonthChange = { },
            onProjectChange = { },
            onLoad = { },
            onExport = { },
        )
        "17" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.MY_ATTENDANCE,
                attendanceDays = if (allowed) {
                    listOf(
                        AttendanceDayView(
                            id = "day-001",
                            workDate = "2026-12-28",
                            status = "PRESENT",
                            isNightShift = false,
                            paid = false,
                            billed = false,
                        ),
                        AttendanceDayView(
                            id = "day-002",
                            workDate = "2026-12-27",
                            status = "WEEKLY_OFF",
                            isNightShift = false,
                            paid = false,
                            billed = false,
                        ),
                    )
                } else {
                    emptyList()
                },
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
        "18" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.SEND_TIMESHEET,
                timesheet = if (allowed) {
                    TimesheetView(
                        id = "ts-001",
                        weekStart = "2026-12-28",
                        days = listOf(
                            TimesheetDayEdit("2026-12-28", "PRESENT", "Metro Site"),
                            TimesheetDayEdit("2026-12-29", "PRESENT", "Metro Site"),
                        ),
                        submit = false,
                        status = "DRAFT",
                        version = 1,
                    )
                } else {
                    null
                },
                timesheetForm = TimesheetFormState(
                    weekStart = "2026-12-28",
                    days = listOf(
                        TimesheetDayEdit("2026-12-28", "PRESENT", "Metro Site"),
                        TimesheetDayEdit("2026-12-29", "PRESENT", "Metro Site"),
                    ),
                ),
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
        "19" -> PayrollShell(
            state = PayrollUiState(
                access = PayrollAccess.forRole(role, capabilitiesFor(role)),
                section = PayrollSection.PAYROLL_SUMMARY,
                month = MONTH_LABEL,
                summary = if (allowed) listOf(samplePayLine) else emptyList(),
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-19-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { payrollViewModel(role) },
            onBack = { },
        )
        "20" -> ParityChat(
            role = role,
            state = if (allowed) {
                chatState(
                    role = role,
                    messages = listOf(
                        ChatMessage(1L, true, "Mark Ravi Kumar's December salary paid"),
                        ChatMessage(
                            2L,
                            false,
                            "Check the details and confirm with your identity before I record the payment.",
                        ),
                    ),
                    chips = defaultChips(),
                    pending = markPaidPending(),
                    stepUp = StepUpUiState(
                        visible = true,
                        action = "payLine",
                        resourceId = "line-001",
                        sharedDevice = false,
                        methods = listOf(StepUpMethod.BIOMETRIC, StepUpMethod.PIN),
                        biometricAvailable = true,
                    ),
                )
            } else {
                chatState(
                    role = role,
                    messages = listOf(ChatMessage(1L, false, DENIED_MESSAGE)),
                )
            },
        )
        "21" -> ParityChat(
            role = role,
            state = if (allowed) {
                chatState(
                    role = role,
                    messages = listOf(
                        ChatMessage(1L, true, "Give Ravi Kumar a 5000 festival advance"),
                        ChatMessage(2L, false, "Here is the advance for review."),
                    ),
                    chips = defaultChips(),
                    pending = advancePending(),
                )
            } else {
                chatState(
                    role = role,
                    messages = listOf(ChatMessage(1L, false, DENIED_MESSAGE)),
                )
            },
        )
        "22" -> PayrollShell(
            state = PayrollUiState(
                access = PayrollAccess.forRole(role, capabilitiesFor(role)),
                section = PayrollSection.MY_ADVANCES,
                month = MONTH_LABEL,
                myAdvances = if (allowed) {
                    listOf(
                        AdvanceView(
                            id = "adv-001",
                            employeeId = "emp-001",
                            givenPaise = 500000,
                            repaidPaise = 200000,
                            outstandingPaise = 300000,
                            givenOn = "2026-11-15",
                        ),
                    )
                } else {
                    emptyList()
                },
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-22-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { payrollViewModel(role) },
            onBack = { },
        )
        "23" -> PayrollShell(
            state = PayrollUiState(
                access = PayrollAccess.forRole(role, capabilitiesFor(role)),
                section = PayrollSection.MY_PAYSLIP,
                month = MONTH_LABEL,
                myPayslips = if (allowed) {
                    listOf(samplePayLine.copy(status = "PAID", paidAt = TODAY))
                } else {
                    emptyList()
                },
                selectedPayslip = if (allowed) {
                    samplePayLine.copy(status = "PAID", paidAt = TODAY)
                } else {
                    null
                },
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-23-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { payrollViewModel(role) },
            onBack = { },
        )
        "24" -> ParityChat(
            role = role,
            state = if (allowed) {
                chatState(
                    role = role,
                    messages = listOf(
                        ChatMessage(1L, true, "Why is my payslip lower this month?"),
                        ChatMessage(
                            2L,
                            false,
                            "I checked your December payslip. Here is the summary.",
                            card = ChatCardView(
                                title = "Payslip · Dec 2026",
                                rows = listOf(
                                    ChatCardRow("Basic pay", "₹26,000", masked = true),
                                    ChatCardRow("Night allowance", "₹5,200", masked = true),
                                    ChatCardRow("Net pay", "₹29,800", masked = true),
                                ),
                                note = "Two leave days without pay were deducted.",
                            ),
                        ),
                    ),
                    chips = defaultChips(),
                )
            } else {
                chatState(
                    role = role,
                    messages = listOf(ChatMessage(1L, false, DENIED_MESSAGE)),
                )
            },
        )
        "25" -> ParityChat(
            role = role,
            state = if (allowed) {
                chatState(
                    role = role,
                    messages = listOf(
                        ChatMessage(1L, true, "Please share the December pay date."),
                        ChatMessage(
                            2L,
                            false,
                            "Message sent to payroll admin.",
                            result = PendingAction(
                                threadId = "thread-${role.lowercase()}",
                                action = "askAdmin",
                                flowId = "ask",
                                idempotencyKey = "idem-25-${role.lowercase()}",
                                status = PendingStatus.SAVED,
                                resultMessage = "Message sent to payroll admin.",
                                requestId = "req-msg-001",
                            ),
                        ),
                    ),
                    chips = defaultChips(),
                )
            } else {
                chatState(
                    role = role,
                    messages = listOf(ChatMessage(1L, false, DENIED_MESSAGE)),
                )
            },
        )
        "26" -> BillingShell(
            state = BillingUiState(
                access = BillingAccess.forRole(role, capabilitiesFor(role)),
                section = BillingSection.PREVIEW,
                amountsVisible = false,
                projects = if (allowed) listOf(ProjectOption("proj-001", "Metro Site")) else emptyList(),
                clients = if (allowed) listOf(ClientOption("client-001", "Acme Constructions")) else emptyList(),
                preview = if (allowed) sampleInvoice else null,
                invoiceForm = InvoiceFormState(
                    projectId = "proj-001",
                    month = MONTH_LABEL,
                    kind = "REGULAR",
                ),
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-26-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { billingViewModel(role) },
            onBack = { },
        )
        "27" -> BillingShell(
            state = BillingUiState(
                access = BillingAccess.forRole(role, capabilitiesFor(role)),
                section = BillingSection.LIST,
                amountsVisible = false,
                projects = if (allowed) listOf(ProjectOption("proj-001", "Metro Site")) else emptyList(),
                clients = if (allowed) listOf(ClientOption("client-001", "Acme Constructions")) else emptyList(),
                invoices = if (allowed) listOf(sampleInvoice) else emptyList(),
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-27-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { billingViewModel(role) },
            onBack = { },
        )
        "28" -> BillingShell(
            state = BillingUiState(
                access = BillingAccess.forRole(role, capabilitiesFor(role)),
                section = BillingSection.RECORD_PAYMENT,
                amountsVisible = false,
                projects = if (allowed) listOf(ProjectOption("proj-001", "Metro Site")) else emptyList(),
                clients = if (allowed) listOf(ClientOption("client-001", "Acme Constructions")) else emptyList(),
                invoices = if (allowed) listOf(sampleInvoice) else emptyList(),
                paymentForm = PaymentFormState(
                    invoiceId = "inv-001",
                    amount = "1416",
                    receivedOn = TODAY,
                    method = "BANK_TRANSFER",
                    reference = "UTR-20261229-001",
                ),
                denied = denied,
                errorMessage = if (denied) DENIED_MESSAGE else null,
                requestId = if (denied) "req-denied-28-${role.lowercase()}" else null,
            ),
            viewModel = remember(role) { billingViewModel(role) },
            onBack = { },
        )
        "29" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.APPROVALS,
                requests = if (allowed) listOf(sampleRequest) else emptyList(),
                selectedRequest = if (allowed) sampleRequest else null,
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
        "30" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.APPLY_LEAVE,
                leaveTypes = if (allowed) {
                    listOf(
                        LeaveTypeView(
                            id = "leave-001",
                            code = "EL",
                            name = "Earned Leave",
                            paid = true,
                            billable = false,
                            annualDays = 18.0,
                            active = true,
                        ),
                    )
                } else {
                    emptyList()
                },
                leaveBalances = if (allowed) {
                    listOf(LeaveBalanceView(leaveTypeId = "leave-001", name = "Earned Leave", balanceDays = 6.0))
                } else {
                    emptyList()
                },
                leaveForm = LeaveFormState(
                    leaveTypeId = "leave-001",
                    fromDate = "2026-12-30",
                    toDate = "2026-12-31",
                    reason = "Family function",
                ),
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
        "31" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.CLAIM_EXPENSE,
                expenseForm = ExpenseFormState(
                    amount = "1250",
                    expenseDate = "2026-12-20",
                    category = "TRAVEL",
                    description = "Site visit cab",
                ),
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
        "32" -> SelfServiceShell(
            state = selfServiceState(
                role = role,
                taskId = task.id,
                allowed = allowed,
                section = SelfServiceSection.MY_DETAILS,
                profileForm = ProfileFormState(
                    fullName = "Ravi Kumar",
                    mobile = "9876543210",
                    bankAccountName = "Ravi Kumar",
                    bankAccountNumber = "123456789012",
                    bankIfsc = "HDFC0001234",
                    idNumber = "ID99887766",
                ),
            ),
            viewModel = remember(role) { selfServiceViewModel(role) },
            user = userFor(role),
            onBack = { },
            onOpenPayslip = { },
            onOpenAdvances = { },
        )
    }
}

private fun tabFor(taskId: String): PayrollTab = when (taskId) {
    "02" -> PayrollTab.ME
    "03", "20", "21", "24", "25" -> PayrollTab.CHATS
    "29" -> PayrollTab.ACTIVITY
    else -> PayrollTab.TOOLS
}

private fun parityTool(id: String, title: String, group: String = "Everyday"): ToolDefinition =
    ToolDefinition(id = id, title = title, group = group, intent = id, keywords = listOf(title))

private fun defaultChips(): List<ToolDefinition> = listOf(
    parityTool("mark_attendance", "Mark attendance", "Attendance"),
    parityTool("attendance_report", "Attendance report", "Attendance"),
    parityTool("payroll_summary", "Payroll summary", "Payroll"),
)

private fun overviewMessages(): List<ChatMessage> = listOf(
    ChatMessage(1L, true, "Show me today's business overview"),
    ChatMessage(
        2L,
        false,
        "Here is today's overview.",
        card = ChatCardView(
            title = "Today · 29 Dec 2026",
            rows = listOf(
                ChatCardRow("People", "42"),
                ChatCardRow("Marked today", "36"),
                ChatCardRow("Active projects", "5"),
                ChatCardRow("Invoiced in Dec", "₹1,25,000", masked = true),
                ChatCardRow("Waiting for you", "3"),
            ),
        ),
    ),
)

private fun markPaidPending(): PendingAction = PendingAction(
    threadId = "thread-chair",
    action = "payLine",
    resourceId = "line-001",
    flowId = "payroll",
    formValues = mapOf(
        "employeeId" to "emp-001",
        "paidOn" to TODAY,
        "reference" to "NEFT-20261229-001",
    ),
    reviewTitle = "Mark salary paid",
    reviewRows = listOf(
        ReviewRow("Employee", "Ravi Kumar"),
        ReviewRow("Month", MONTH_LABEL),
        ReviewRow("Amount", "••••", masked = true),
        ReviewRow("Paid on", "29 Dec 2026"),
        ReviewRow("Reference", "NEFT-20261229-001"),
    ),
    reviewWarning = "This records the payment and cannot be undone.",
    idempotencyKey = "idem-mark-paid-001",
    status = PendingStatus.AWAITING_STEP_UP,
    errorMessage = "Confirm your identity to record the payment.",
)

private fun advancePending(): PendingAction = PendingAction(
    threadId = "thread-advance",
    action = "giveAdvance",
    flowId = "payroll",
    formValues = mapOf(
        "employeeId" to "emp-001",
        "amount" to "5000",
        "givenOn" to TODAY,
        "note" to "Festival advance",
    ),
    reviewTitle = "Give advance",
    reviewRows = listOf(
        ReviewRow("Employee", "Ravi Kumar"),
        ReviewRow("Amount", "₹5,000", masked = true),
        ReviewRow("Given on", "29 Dec 2026"),
        ReviewRow("Note", "Festival advance"),
    ),
    reviewWarning = "Advance is recovered from future salary.",
    idempotencyKey = "idem-advance-001",
    status = PendingStatus.DRAFT,
)

private fun chatState(
    role: String,
    messages: List<ChatMessage>,
    chips: List<ToolDefinition> = emptyList(),
    pending: PendingAction? = null,
    stepUp: StepUpUiState = StepUpUiState(),
): ChatUiState = ChatUiState(
    loading = false,
    manifest = CapabilityManifest(
        capabilities = capabilitiesFor(role),
        gatedActions = if (role == "SUPER_ADMIN" || role == "ADMIN") ADMIN_GATED_ACTIONS else emptySet(),
        role = role,
    ),
    chips = chips,
    messages = messages,
    pending = pending,
    stepUp = stepUp,
    input = "",
    toolGroups = listOf(
        com.payroll.mobile.feature.chat.ToolGroup("Attendance", defaultChips().take(2)),
        com.payroll.mobile.feature.chat.ToolGroup(
            "Payroll",
            listOf(parityTool("payroll_summary", "Payroll summary", "Payroll")),
        ),
    ),
)

@Composable
private fun ParityChat(
    role: String,
    state: ChatUiState,
) {
    ChatShell(
        state = state,
        user = userFor(role),
        onSignOut = { },
        onRetryLoad = { },
        onDismissDenied = { },
        onInputChange = { },
        onSend = { },
        onToolSheetOpen = { },
        onToolSheetClose = { },
        onToolSelected = { },
        onConfirm = { },
        onRetry = { },
        onCancel = { },
        onVerify = { },
        onPinChange = { },
        onSubmitPin = { },
        onCancelStepUp = { },
        onBiometric = { },
    )
}

private fun setupState(
    role: String,
    taskId: String,
    allowed: Boolean,
    section: SetupSection,
    sheet: SetupSheet = SetupSheet.NONE,
    form: SetupFormState? = null,
    people: List<SetupPerson> = emptyList(),
    clients: List<SetupClient> = emptyList(),
    projects: List<SetupProject> = emptyList(),
    roles: List<SetupJobRole> = emptyList(),
    placements: List<SetupPlacement> = emptyList(),
    peopleQuery: String = "",
    selectedPerson: SetupPerson? = null,
    importPreview: ImportPreview? = null,
): SetupUiState = SetupUiState(
    access = SetupAccess.forRole(role, capabilitiesFor(role)),
    section = section,
    people = people,
    clients = clients,
    projects = projects,
    roles = roles,
    placements = placements,
    peopleQuery = peopleQuery,
    form = form,
    activeSheet = sheet,
    selectedPerson = selectedPerson,
    importPreview = importPreview,
    denied = !allowed,
    errorMessage = if (allowed) null else DENIED_MESSAGE,
    requestId = if (allowed) null else "req-denied-$taskId-${role.lowercase()}",
)

private data class SetupCallbacks(
    val onBack: () -> Unit,
    val onOpenSection: (SetupSection) -> Unit,
    val onRefresh: () -> Unit,
    val onQueryChange: (String) -> Unit,
    val onSearch: () -> Unit,
    val onShowAddPerson: () -> Unit,
    val onShowPerson: (SetupPerson) -> Unit,
    val onShowAddClient: () -> Unit,
    val onShowAddProject: () -> Unit,
    val onShowJobRole: () -> Unit,
    val onShowAssignPerson: () -> Unit,
    val onShowImport: () -> Unit,
    val onCloseSheet: () -> Unit,
    val onFieldChange: (String, String) -> Unit,
    val onSubmitPerson: () -> Unit,
    val onSubmitClient: () -> Unit,
    val onSubmitProject: () -> Unit,
    val onSubmitRole: () -> Unit,
    val onSubmitPlacement: () -> Unit,
    val onUpdatePerson: (String) -> Unit,
    val onArchivePerson: (String, String) -> Unit,
    val onDeletePerson: (String) -> Unit,
    val onUploadImport: (String, String, ByteArray) -> Unit,
    val onCommitImport: () -> Unit,
)

private fun setupCallbacks(): SetupCallbacks = SetupCallbacks(
    onBack = { },
    onOpenSection = { _ -> },
    onRefresh = { },
    onQueryChange = { _ -> },
    onSearch = { },
    onShowAddPerson = { },
    onShowPerson = { _ -> },
    onShowAddClient = { },
    onShowAddProject = { },
    onShowJobRole = { },
    onShowAssignPerson = { },
    onShowImport = { },
    onCloseSheet = { },
    onFieldChange = { _, _ -> },
    onSubmitPerson = { },
    onSubmitClient = { },
    onSubmitProject = { },
    onSubmitRole = { },
    onSubmitPlacement = { },
    onUpdatePerson = { _ -> },
    onArchivePerson = { _, _ -> },
    onDeletePerson = { _ -> },
    onUploadImport = { _, _, _ -> },
    onCommitImport = { },
)

@Composable
private fun SetupShell(
    state: SetupUiState,
    callbacks: SetupCallbacks,
) {
    SetupShell(
        state = state,
        onBack = callbacks.onBack,
        onOpenSection = callbacks.onOpenSection,
        onRefresh = callbacks.onRefresh,
        onQueryChange = callbacks.onQueryChange,
        onSearch = callbacks.onSearch,
        onShowAddPerson = callbacks.onShowAddPerson,
        onShowPerson = callbacks.onShowPerson,
        onShowAddClient = callbacks.onShowAddClient,
        onShowAddProject = callbacks.onShowAddProject,
        onShowJobRole = callbacks.onShowJobRole,
        onShowAssignPerson = callbacks.onShowAssignPerson,
        onShowImport = callbacks.onShowImport,
        onCloseSheet = callbacks.onCloseSheet,
        onFieldChange = callbacks.onFieldChange,
        onSubmitPerson = callbacks.onSubmitPerson,
        onSubmitClient = callbacks.onSubmitClient,
        onSubmitProject = callbacks.onSubmitProject,
        onSubmitRole = callbacks.onSubmitRole,
        onSubmitPlacement = callbacks.onSubmitPlacement,
        onUpdatePerson = callbacks.onUpdatePerson,
        onArchivePerson = callbacks.onArchivePerson,
        onDeletePerson = callbacks.onDeletePerson,
        onUploadImport = callbacks.onUploadImport,
        onCommitImport = callbacks.onCommitImport,
    )
}

private fun selfServiceState(
    role: String,
    taskId: String,
    allowed: Boolean,
    section: SelfServiceSection,
    attendanceDays: List<AttendanceDayView> = emptyList(),
    leaveTypes: List<LeaveTypeView> = emptyList(),
    leaveBalances: List<LeaveBalanceView> = emptyList(),
    requests: List<RequestView> = emptyList(),
    selectedRequest: RequestView? = null,
    timesheet: TimesheetView? = null,
    leaveForm: LeaveFormState = LeaveFormState(),
    expenseForm: ExpenseFormState = ExpenseFormState(),
    payQueryForm: PayQueryFormState = PayQueryFormState(),
    askAdminForm: AskAdminFormState = AskAdminFormState(),
    profileForm: ProfileFormState = ProfileFormState(),
    timesheetForm: TimesheetFormState = TimesheetFormState(),
): SelfServiceUiState = SelfServiceUiState(
    access = SelfServiceAccess.forRole(role, capabilitiesFor(role)),
    section = section,
    month = MONTH_LABEL,
    attendanceDays = attendanceDays,
    leaveTypes = leaveTypes,
    leaveBalances = leaveBalances,
    requests = requests,
    selectedRequest = selectedRequest,
    timesheet = timesheet,
    leaveForm = leaveForm,
    expenseForm = expenseForm,
    payQueryForm = payQueryForm,
    askAdminForm = askAdminForm,
    profileForm = profileForm,
    timesheetForm = timesheetForm,
    denied = !allowed,
    errorMessage = if (allowed) null else DENIED_MESSAGE,
    requestId = if (allowed) null else "req-denied-$taskId-${role.lowercase()}",
)
