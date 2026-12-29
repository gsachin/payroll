package com.payroll.mobile.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf

enum class AppLanguage(val code: String) {
    EN("en"),
    HI("hi"),
    ;

    companion object {
        fun fromCode(code: String?): AppLanguage =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: EN
    }
}

@Immutable
data class PayrollStrings(
    val language: AppLanguage,
    val part1: PayrollStringsPart1,
    val part2: PayrollStringsPart2,
    val part3: PayrollStringsPart3,
    val part4: PayrollStringsPart4,
    val part5: PayrollStringsPart5,
    val part6: PayrollStringsPart6,
    val part7: PayrollStringsPart7,
    val part8: PayrollStringsPart8,
) {
    val appName: String get() = part1.appName
    val signInSubtitle: String get() = part1.signInSubtitle
    val emailOrMobile: String get() = part1.emailOrMobile
    val password: String get() = part1.password
    val sharedDevice: String get() = part1.sharedDevice
    val signIn: String get() = part1.signIn
    val signingIn: String get() = part1.signingIn
    val checkingStatus: String get() = part1.checkingStatus
    val couldNotConnect: String get() = part1.couldNotConnect
    val couldNotStart: String get() = part1.couldNotStart
    val tryAgain: String get() = part1.tryAgain
    val requestId: String get() = part1.requestId
    val updateRequired: String get() = part1.updateRequired
    val updateRequiredBody: String get() = part1.updateRequiredBody
    val minVersion: String get() = part1.minVersion
    val latestVersion: String get() = part1.latestVersion
    val payrollChat: String get() = part1.payrollChat
    val loadingTools: String get() = part1.loadingTools
    val couldNotLoadTools: String get() = part1.couldNotLoadTools
    val chooseTask: String get() = part1.chooseTask
    val usePlusForTools: String get() = part1.usePlusForTools
    val signOut: String get() = part1.signOut
    val signOutWipeNote: String get() = part1.signOutWipeNote
    val cancel: String get() = part1.cancel
    val back: String get() = part1.back
    val dismiss: String get() = part1.dismiss
    val save: String get() = part1.save
    val open: String get() = part1.open
    val submit: String get() = part1.submit
    val submitting: String get() = part1.submitting
    val activity: String get() = part1.activity
    val notifications: String get() = part1.notifications
    val settings: String get() = part1.settings
    val all: String get() = part1.all
    val waiting: String get() = part1.waiting
    val done: String get() = part1.done
    val activityEmpty: String get() = part1.activityEmpty
    val comments: String get() = part1.comments
    val commentsEmpty: String get() = part1.commentsEmpty
    val writeComment: String get() = part1.writeComment
    val postComment: String get() = part1.postComment
    val notificationsEmpty: String get() = part1.notificationsEmpty
    val markAllRead: String get() = part1.markAllRead
    val markRead: String get() = part1.markRead
    val unread: String get() = part1.unread
    val read: String get() = part1.read
    val notificationPrivacyNote: String get() = part1.notificationPrivacyNote
    val settingsTitle: String get() = part1.settingsTitle
    val languageLabel: String get() = part1.languageLabel
    val english: String get() = part1.english
    val hindi: String get() = part1.hindi
    val notificationPreferences: String get() = part1.notificationPreferences
    val pushNotifications: String get() = part1.pushNotifications
    val inAppNotifications: String get() = part1.inAppNotifications
    val emailNotifications: String get() = part1.emailNotifications
    val alwaysOnNote: String get() = part1.alwaysOnNote
    val savePreferences: String get() = part1.savePreferences
    val preferencesSaved: String get() = part1.preferencesSaved
    val accountDetails: String get() = part1.accountDetails
    val organizationDetails: String get() = part1.organizationDetails
    val policyVersion: String get() = part1.policyVersion
    val changePassword: String get() = part1.changePassword
    val currentPassword: String get() = part1.currentPassword
    val newPassword: String get() = part1.newPassword
    val updatePassword: String get() = part1.updatePassword
    val passwordUpdated: String get() = part2.passwordUpdated
    val pinSetup: String get() = part2.pinSetup
    val pinLabel: String get() = part2.pinLabel
    val setupPin: String get() = part2.setupPin
    val pinSet: String get() = part2.pinSet
    val invalidPin: String get() = part2.invalidPin
    val noPermission: String get() = part2.noPermission
    val offlineRequired: String get() = part2.offlineRequired
    val deepLinkDenied: String get() = part2.deepLinkDenied
    val notificationGenericTitle: String get() = part2.notificationGenericTitle
    val notificationGenericBody: String get() = part2.notificationGenericBody
    val notificationRequestSubmittedTitle: String get() = part2.notificationRequestSubmittedTitle
    val notificationRequestSubmittedBody: String get() = part2.notificationRequestSubmittedBody
    val notificationRequestDecidedTitle: String get() = part2.notificationRequestDecidedTitle
    val notificationRequestDecidedBody: String get() = part2.notificationRequestDecidedBody
    val notificationPayslipReadyTitle: String get() = part2.notificationPayslipReadyTitle
    val notificationPayslipReadyBody: String get() = part2.notificationPayslipReadyBody
    val notificationQueryReplyTitle: String get() = part2.notificationQueryReplyTitle
    val notificationQueryReplyBody: String get() = part2.notificationQueryReplyBody
    val notificationInvoiceGeneratedTitle: String get() = part2.notificationInvoiceGeneratedTitle
    val notificationInvoiceGeneratedBody: String get() = part2.notificationInvoiceGeneratedBody
    val notificationInvoicePaidTitle: String get() = part2.notificationInvoicePaidTitle
    val notificationInvoicePaidBody: String get() = part2.notificationInvoicePaidBody
    val notificationAttendanceReminderTitle: String get() = part2.notificationAttendanceReminderTitle
    val notificationAttendanceReminderBody: String get() = part2.notificationAttendanceReminderBody
    val notificationSecurityTitle: String get() = part2.notificationSecurityTitle
    val notificationSecurityBody: String get() = part2.notificationSecurityBody
    val notificationMoneyTitle: String get() = part2.notificationMoneyTitle
    val notificationMoneyBody: String get() = part2.notificationMoneyBody
    val categoryRequests: String get() = part2.categoryRequests
    val categoryPayslip: String get() = part2.categoryPayslip
    val categoryQueryReply: String get() = part2.categoryQueryReply
    val categoryInvoices: String get() = part2.categoryInvoices
    val categoryAttendance: String get() = part2.categoryAttendance
    val categorySecurity: String get() = part2.categorySecurity
    val categoryMoney: String get() = part2.categoryMoney
    val refresh: String get() = part2.refresh
    val openRequest: String get() = part2.openRequest
    val showAmounts: String get() = part2.showAmounts
    val hideAmounts: String get() = part2.hideAmounts
    val send: String get() = part2.send
    val close: String get() = part2.close
    val tools: String get() = part2.tools
    val needsIdentity: String get() = part2.needsIdentity
    val typeTask: String get() = part2.typeTask
    val signedIn: String get() = part2.signedIn
    val signingOut: String get() = part2.signingOut
    val confirm: String get() = part2.confirm
    val retry: String get() = part2.retry
    val verifyIdentity: String get() = part2.verifyIdentity
    val sending: String get() = part2.sending
    val identityConfirm: String get() = part2.identityConfirm
    val confirmIdentityToContinue: String get() = part2.confirmIdentityToContinue
    val resultUnknownChecking: String get() = part2.resultUnknownChecking
    val serverRejected: String get() = part2.serverRejected
    val savedLabel: String get() = part2.savedLabel
    val partialLabel: String get() = part2.partialLabel
    val rejectedLabel: String get() = part2.rejectedLabel
    val draftLabel: String get() = part2.draftLabel
    val waitingIdentity: String get() = part2.waitingIdentity
    val pinLabelChat: String get() = part2.pinLabelChat
    val pinHelp: String get() = part2.pinHelp
    val pinLocked: String get() = part2.pinLocked
    val stepUpRequiredFor: String get() = part2.stepUpRequiredFor
    val unsentAttendance: String get() = part2.unsentAttendance
    val unsentAttendanceBody: String get() = part3.unsentAttendanceBody
    val sendNow: String get() = part3.sendNow
    val discard: String get() = part3.discard
    val stillNotSent: String get() = part3.stillNotSent
    val myAttendance: String get() = part3.myAttendance
    val applyLeave: String get() = part3.applyLeave
    val claimExpense: String get() = part3.claimExpense
    val payQuestion: String get() = part3.payQuestion
    val askAdmin: String get() = part3.askAdmin
    val sendTimesheet: String get() = part3.sendTimesheet
    val myDetails: String get() = part3.myDetails
    val approvals: String get() = part3.approvals
    val myRequests: String get() = part3.myRequests
    val attendanceTitle: String get() = part3.attendanceTitle
    val reviewAttendance: String get() = part3.reviewAttendance
    val editLabel: String get() = part3.editLabel
    val myPayslip: String get() = part3.myPayslip
    val myAdvances: String get() = part3.myAdvances
    val payrollTitle: String get() = part3.payrollTitle
    val payrollSummary: String get() = part3.payrollSummary
    val payRun: String get() = part3.payRun
    val giveAdvance: String get() = part3.giveAdvance
    val exitSettlement: String get() = part3.exitSettlement
    val summary: String get() = part3.summary
    val exitLabel: String get() = part3.exitLabel
    val billingTitle: String get() = part3.billingTitle
    val createInvoice: String get() = part3.createInvoice
    val invoices: String get() = part3.invoices
    val invoiceDetail: String get() = part3.invoiceDetail
    val recordClientPayment: String get() = part3.recordClientPayment
    val recordPayment: String get() = part3.recordPayment
    val setupTitle: String get() = part3.setupTitle
    val findPerson: String get() = part3.findPerson
    val clientsProjects: String get() = part3.clientsProjects
    val projects: String get() = part3.projects
    val jobRoles: String get() = part3.jobRoles
    val placements: String get() = part3.placements
    val addPerson: String get() = part3.addPerson
    val addClient: String get() = part3.addClient
    val addProject: String get() = part3.addProject
    val jobRoleRates: String get() = part3.jobRoleRates
    val assignPeople: String get() = part3.assignPeople
    val importSpreadsheet: String get() = part3.importSpreadsheet
    val person: String get() = part3.person
    val readOnlyView: String get() = part3.readOnlyView
    val readOnlyRole: String get() = part3.readOnlyRole
    val accessDeniedAction: String get() = part3.accessDeniedAction
    val offlineMessage: String get() = part3.offlineMessage
    val offlineShort: String get() = part3.offlineShort
    val offlineRoster: String get() = part3.offlineRoster
    val loadingSites: String get() = part3.loadingSites
    val loadingRoster: String get() = part3.loadingRoster
    val couldNotLoadAttendance: String get() = part3.couldNotLoadAttendance
    val loadLabel: String get() = part3.loadLabel
    val refreshRequests: String get() = part3.refreshRequests
    val noRequests: String get() = part3.noRequests
    val stepUpPin: String get() = part3.stepUpPin
    val savingLabel: String get() = part3.savingLabel
    val statusLabel: String get() = part3.statusLabel
    val typeLabel: String get() = part3.typeLabel
    val categoryLabel: String get() = part3.categoryLabel
    val monthLabel: String get() = part3.monthLabel
    val dateLabel: String get() = part3.dateLabel
    val siteLabel: String get() = part3.siteLabel
    val noteLabel: String get() = part3.noteLabel
    val noteOptional: String get() = part4.noteOptional
    val amountRupees: String get() = part4.amountRupees
    val projectLabel: String get() = part4.projectLabel
    val clientLabel: String get() = part4.clientLabel
    val employeeIdLabel: String get() = part4.employeeIdLabel
    val bankAccountPrefix: String get() = part4.bankAccountPrefix
    val idNumberPrefix: String get() = part4.idNumberPrefix
    val mobileLabel: String get() = part4.mobileLabel
    val notSet: String get() = part4.notSet
    val notAvailable: String get() = part4.notAvailable
    val doneLabel: String get() = part4.doneLabel
    val rowsAccepted: String get() = part4.rowsAccepted
    val rowsNotSaved: String get() = part4.rowsNotSaved
    val daysLabel: String get() = part4.daysLabel
    val leaveBlankSuffix: String get() = part4.leaveBlankSuffix
    val decisionHeading: String get() = part4.decisionHeading
    val readOnlyChanges: String get() = part4.readOnlyChanges
    val permissionScreen: String get() = part4.permissionScreen
    val lockedPeriodMessage: String get() = part4.lockedPeriodMessage
    val syncNow: String get() = part4.syncNow
    val syncSending: String get() = part4.syncSending
    val pendingSyncPrefix: String get() = part4.pendingSyncPrefix
    val allAttendanceSynced: String get() = part4.allAttendanceSynced
    val noPeopleRoster: String get() = part4.noPeopleRoster
    val expectedWorkDay: String get() = part4.expectedWorkDay
    val notExpectedToWork: String get() = part4.notExpectedToWork
    val savedVersionPrefix: String get() = part4.savedVersionPrefix
    val notMarked: String get() = part4.notMarked
    val markPresent: String get() = part4.markPresent
    val changeStatus: String get() = part4.changeStatus
    val nightShiftOn: String get() = part4.nightShiftOn
    val nightShiftOff: String get() = part4.nightShiftOff
    val savedPrefix: String get() = part4.savedPrefix
    val rejectedRowsTitle: String get() = part4.rejectedRowsTitle
    val serverStatusPrefix: String get() = part4.serverStatusPrefix
    val confirmAttendance: String get() = part4.confirmAttendance
    val editAttendance: String get() = part4.editAttendance
    val rowsWillBeSent: String get() = part4.rowsWillBeSent
    val batchOfflineHint: String get() = part4.batchOfflineHint
    val nightSuffix: String get() = part4.nightSuffix
    val addMessage: String get() = part4.addMessage
    val amountOptional: String get() = part4.amountOptional
    val bankIfsc: String get() = part4.bankIfsc
    val bankAccountName: String get() = part4.bankAccountName
    val bankAccountNumber: String get() = part4.bankAccountNumber
    val cancelRequest: String get() = part4.cancelRequest
    val cancellationReason: String get() = part4.cancellationReason
    val commentLabel: String get() = part4.commentLabel
    val currentProfile: String get() = part4.currentProfile
    val dayInQuestion: String get() = part4.dayInQuestion
    val descriptionOptional: String get() = part4.descriptionOptional
    val expenseDate: String get() = part4.expenseDate
    val fromDate: String get() = part4.fromDate
    val fullName: String get() = part4.fullName
    val leaveBalances: String get() = part4.leaveBalances
    val leaveType: String get() = part4.leaveType
    val messageLabel: String get() = part4.messageLabel
    val messagesLabel: String get() = part4.messagesLabel
    val messagePayrollAdmin: String get() = part4.messagePayrollAdmin
    val openReceiptFile: String get() = part4.openReceiptFile
    val outcome: String get() = part4.outcome
    val pickFile: String get() = part4.pickFile
    val questionThisDay: String get() = part4.questionThisDay
    val reasonOptional: String get() = part4.reasonOptional
    val receiptLabel: String get() = part4.receiptLabel
    val reloadLeaveTypes: String get() = part5.reloadLeaveTypes
    val removeReceipt: String get() = part5.removeReceipt
    val saveDraft: String get() = part5.saveDraft
    val sendMessage: String get() = part5.sendMessage
    val serverConfirmation: String get() = part5.serverConfirmation
    val submitDecision: String get() = part5.submitDecision
    val submitExpenseClaim: String get() = part5.submitExpenseClaim
    val submitLeaveRequest: String get() = part5.submitLeaveRequest
    val submitPayQuestion: String get() = part5.submitPayQuestion
    val submitProfileChange: String get() = part5.submitProfileChange
    val takePhoto: String get() = part5.takePhoto
    val toDate: String get() = part5.toDate
    val topicLabel: String get() = part5.topicLabel
    val uploadingSubmitting: String get() = part5.uploadingSubmitting
    val weekStarting: String get() = part5.weekStarting
    val noAttendanceDays: String get() = part5.noAttendanceDays
    val typeLeave: String get() = part5.typeLeave
    val typeExpense: String get() = part5.typeExpense
    val typeTimesheet: String get() = part5.typeTimesheet
    val typePayQuery: String get() = part5.typePayQuery
    val typeAskAdmin: String get() = part5.typeAskAdmin
    val typeProfileChange: String get() = part5.typeProfileChange
    val statusWaiting: String get() = part5.statusWaiting
    val statusApproved: String get() = part5.statusApproved
    val statusReturned: String get() = part5.statusReturned
    val statusRejected: String get() = part5.statusRejected
    val statusAnswered: String get() = part5.statusAnswered
    val statusCancelled: String get() = part5.statusCancelled
    val statusSubmitted: String get() = part5.statusSubmitted
    val statusDraft: String get() = part5.statusDraft
    val statusPresent: String get() = part5.statusPresent
    val statusHalfDay: String get() = part5.statusHalfDay
    val statusWfh: String get() = part5.statusWfh
    val statusLeave: String get() = part5.statusLeave
    val statusAbsent: String get() = part5.statusAbsent
    val statusHoliday: String get() = part5.statusHoliday
    val statusWeeklyOff: String get() = part5.statusWeeklyOff
    val decisionApprove: String get() = part5.decisionApprove
    val decisionReturn: String get() = part5.decisionReturn
    val decisionReject: String get() = part5.decisionReject
    val detailLeaveTypeName: String get() = part5.detailLeaveTypeName
    val detailFromDate: String get() = part5.detailFromDate
    val detailToDate: String get() = part5.detailToDate
    val detailRequestedDays: String get() = part5.detailRequestedDays
    val detailReason: String get() = part5.detailReason
    val detailClaimedAmount: String get() = part5.detailClaimedAmount
    val detailApprovedAmount: String get() = part5.detailApprovedAmount
    val detailExpenseDate: String get() = part5.detailExpenseDate
    val detailDescription: String get() = part5.detailDescription
    val detailReceiptFile: String get() = part5.detailReceiptFile
    val detailPayoutChannel: String get() = part5.detailPayoutChannel
    val detailWorkDate: String get() = part5.detailWorkDate
    val detailChangedFields: String get() = part5.detailChangedFields
    val detailSensitiveChange: String get() = part5.detailSensitiveChange
    val detailRedacted: String get() = part5.detailRedacted
    val detailApplied: String get() = part5.detailApplied
    val detailWeekStart: String get() = part5.detailWeekStart
    val detailDays: String get() = part5.detailDays
    val payableDaysPrefix: String get() = part5.payableDaysPrefix
    val grossPrefix: String get() = part5.grossPrefix
    val netPrefix: String get() = part5.netPrefix
    val paidAtPrefix: String get() = part5.paidAtPrefix
    val bankAccountEndingPrefix: String get() = part5.bankAccountEndingPrefix
    val markPaid: String get() = part5.markPaid
    val draftPayRun: String get() = part5.draftPayRun
    val periodStart: String get() = part6.periodStart
    val periodEnd: String get() = part6.periodEnd
    val noPayRuns: String get() = part6.noPayRuns
    val payRuns: String get() = part6.payRuns
    val versionLabel: String get() = part6.versionLabel
    val acknowledgeUnmarked: String get() = part6.acknowledgeUnmarked
    val unmarkedAcknowledged: String get() = part6.unmarkedAcknowledged
    val lockPayRun: String get() = part6.lockPayRun
    val voidReason: String get() = part6.voidReason
    val voidPayRun: String get() = part6.voidPayRun
    val linesLabel: String get() = part6.linesLabel
    val adjustmentsLabel: String get() = part6.adjustmentsLabel
    val reviewPayment: String get() = part6.reviewPayment
    val paidOn: String get() = part6.paidOn
    val paymentReference: String get() = part6.paymentReference
    val paymentServerNote: String get() = part6.paymentServerNote
    val confirmPayment: String get() = part6.confirmPayment
    val givenOn: String get() = part6.givenOn
    val givenOnPrefix: String get() = part6.givenOnPrefix
    val confirmAdjustment: String get() = part6.confirmAdjustment
    val adjustAdvance: String get() = part6.adjustAdvance
    val noAdvances: String get() = part6.noAdvances
    val employeeAdvances: String get() = part6.employeeAdvances
    val adjustmentLabel: String get() = part6.adjustmentLabel
    val repaidLabel: String get() = part6.repaidLabel
    val outstandingLabel: String get() = part6.outstandingLabel
    val noPayslips: String get() = part6.noPayslips
    val recordExit: String get() = part6.recordExit
    val lastWorkingDate: String get() = part6.lastWorkingDate
    val settlementLabel: String get() = part6.settlementLabel
    val settlementId: String get() = part6.settlementId
    val finaliseReason: String get() = part6.finaliseReason
    val finaliseSettlement: String get() = part6.finaliseSettlement
    val paySettlement: String get() = part6.paySettlement
    val settlementPaid: String get() = part6.settlementPaid
    val lastWorkingDatePrefix: String get() = part6.lastWorkingDatePrefix
    val resultFromServer: String get() = part6.resultFromServer
    val noPayrollLines: String get() = part6.noPayrollLines
    val invoiceKind: String get() = part6.invoiceKind
    val noProjects: String get() = part6.noProjects
    val serverPreview: String get() = part6.serverPreview
    val loadingPreview: String get() = part6.loadingPreview
    val previewInvoice: String get() = part6.previewInvoice
    val generateInvoice: String get() = part6.generateInvoice
    val generating: String get() = part6.generating
    val openExistingInvoice: String get() = part6.openExistingInvoice
    val noBillableLines: String get() = part6.noBillableLines
    val subtotal: String get() = part6.subtotal
    val cgst: String get() = part6.cgst
    val sgst: String get() = part6.sgst
    val igst: String get() = part6.igst
    val total: String get() = part6.total
    val createdInvoice: String get() = part6.createdInvoice
    val openSharePdf: String get() = part6.openSharePdf
    val viewInvoices: String get() = part6.viewInvoices
    val refreshInvoices: String get() = part6.refreshInvoices
    val noInvoices: String get() = part6.noInvoices
    val loadInvoices: String get() = part6.loadInvoices
    val viewDetails: String get() = part6.viewDetails
    val backToInvoices: String get() = part6.backToInvoices
    val noPayments: String get() = part6.noPayments
    val amountLabel: String get() = part6.amountLabel
    val dateReceived: String get() = part6.dateReceived
    val methodField: String get() = part6.methodField
    val bankReference: String get() = part6.bankReference
    val referenceLabel: String get() = part7.referenceLabel
    val invoiceWord: String get() = part7.invoiceWord
    val overdueLabel: String get() = part7.overdueLabel
    val dueDatePrefix: String get() = part7.dueDatePrefix
    val duePrefix: String get() = part7.duePrefix
    val confirmedByServer: String get() = part7.confirmedByServer
    val recording: String get() = part7.recording
    val confirmRecordPayment: String get() = part7.confirmRecordPayment
    val allowanceLabel: String get() = part7.allowanceLabel
    val lineTotalLabel: String get() = part7.lineTotalLabel
    val importButton: String get() = part7.importButton
    val searchButton: String get() = part7.searchButton
    val searchPeopleHint: String get() = part7.searchPeopleHint
    val createPerson: String get() = part7.createPerson
    val createClient: String get() = part7.createClient
    val createProject: String get() = part7.createProject
    val saveJobRole: String get() = part7.saveJobRole
    val addJobRole: String get() = part7.addJobRole
    val assignPerson: String get() = part7.assignPerson
    val updatePerson: String get() = part7.updatePerson
    val archivePerson: String get() = part7.archivePerson
    val deleteTestUser: String get() = part7.deleteTestUser
    val archiveReason: String get() = part7.archiveReason
    val idEndingPrefix: String get() = part7.idEndingPrefix
    val chooseSpreadsheet: String get() = part7.chooseSpreadsheet
    val commitImport: String get() = part7.commitImport
    val uploadSpreadsheetHint: String get() = part7.uploadSpreadsheetHint
    val uploadingLabel: String get() = part7.uploadingLabel
    val noPeopleFound: String get() = part7.noPeopleFound
    val noClientsYet: String get() = part7.noClientsYet
    val noProjectsYet: String get() = part7.noProjectsYet
    val noJobRolesYet: String get() = part7.noJobRolesYet
    val noPlacementsYet: String get() = part7.noPlacementsYet
    val clientsTab: String get() = part7.clientsTab
    val rolesTab: String get() = part7.rolesTab
    val rowPrefix: String get() = part7.rowPrefix
    val startsPrefix: String get() = part7.startsPrefix
    val fromPrefix: String get() = part7.fromPrefix
    val billPrefix: String get() = part7.billPrefix
    val costPrefix: String get() = part7.costPrefix
    val payableDaysShort: String get() = part7.payableDaysShort
    val unmarkedDaysSuffix: String get() = part7.unmarkedDaysSuffix
    val reviewAndGenerate: String get() = part7.reviewAndGenerate
    val totalsEditableNote: String get() = part7.totalsEditableNote
    val duplicateInvoiceWarning: String get() = part7.duplicateInvoiceWarning
    val dayFractionPrefix: String get() = part7.dayFractionPrefix
    val ratePrefix: String get() = part7.ratePrefix
    val invoiceGenerated: String get() = part7.invoiceGenerated
    val confirmedByServerPrefix: String get() = part7.confirmedByServerPrefix
    val invoicePdf: String get() = part7.invoicePdf
    val noInvoicesFound: String get() = part7.noInvoicesFound
    val invoiceNotAvailable: String get() = part7.invoiceNotAvailable
    val paymentHistory: String get() = part7.paymentHistory
    val fillPaymentDetails: String get() = part7.fillPaymentDetails
    val paymentAuditNote: String get() = part7.paymentAuditNote
    val paymentRecorded: String get() = part7.paymentRecorded
    val amountPrefix: String get() = part7.amountPrefix
    val datePrefix: String get() = part7.datePrefix
    val statusGenerated: String get() = part7.statusGenerated
    val statusPartiallyPaid: String get() = part7.statusPartiallyPaid
    val statusPaid: String get() = part7.statusPaid
    val statusVoid: String get() = part7.statusVoid
    val kindRegular: String get() = part7.kindRegular
    val kindSupplementary: String get() = part7.kindSupplementary
    val methodBankTransfer: String get() = part7.methodBankTransfer
    val methodUpi: String get() = part8.methodUpi
    val methodCheque: String get() = part8.methodCheque
    val methodCash: String get() = part8.methodCash
    val methodOther: String get() = part8.methodOther
    val fieldRole: String get() = part8.fieldRole
    val fieldRoleChoice: String get() = part8.fieldRoleChoice
    val fieldEmail: String get() = part8.fieldEmail
    val fieldJoinedOn: String get() = part8.fieldJoinedOn
    val fieldAddress: String get() = part8.fieldAddress
    val fieldClientName: String get() = part8.fieldClientName
    val fieldAddressLine: String get() = part8.fieldAddressLine
    val fieldCity: String get() = part8.fieldCity
    val fieldState: String get() = part8.fieldState
    val fieldStateCode: String get() = part8.fieldStateCode
    val fieldPinCode: String get() = part8.fieldPinCode
    val fieldCountry: String get() = part8.fieldCountry
    val fieldGstin: String get() = part8.fieldGstin
    val fieldContactName: String get() = part8.fieldContactName
    val fieldContactMobile: String get() = part8.fieldContactMobile
    val fieldKind: String get() = part8.fieldKind
    val fieldClientId: String get() = part8.fieldClientId
    val fieldProjectName: String get() = part8.fieldProjectName
    val fieldStartDate: String get() = part8.fieldStartDate
    val fieldEndDate: String get() = part8.fieldEndDate
    val fieldSiteAddress: String get() = part8.fieldSiteAddress
    val fieldSiteCity: String get() = part8.fieldSiteCity
    val fieldSiteState: String get() = part8.fieldSiteState
    val fieldSiteStateCode: String get() = part8.fieldSiteStateCode
    val fieldSitePinCode: String get() = part8.fieldSitePinCode
    val fieldRoleCode: String get() = part8.fieldRoleCode
    val fieldRoleName: String get() = part8.fieldRoleName
    val fieldBillRate: String get() = part8.fieldBillRate
    val fieldCostRate: String get() = part8.fieldCostRate
    val fieldNightAllowance: String get() = part8.fieldNightAllowance
    val fieldOtherAllowance: String get() = part8.fieldOtherAllowance
    val fieldEmployee: String get() = part8.fieldEmployee
    val fieldJobRole: String get() = part8.fieldJobRole
    val fieldSupervisor: String get() = part8.fieldSupervisor
    val fieldWeeklyOffDays: String get() = part8.fieldWeeklyOffDays
    val deleteTestOnlyNote: String get() = part8.deleteTestOnlyNote
    val importPreviewSummaryPrefix: String get() = part8.importPreviewSummaryPrefix
    val importPreviewUpdatePrefix: String get() = part8.importPreviewUpdatePrefix
    val importPreviewSkipPrefix: String get() = part8.importPreviewSkipPrefix
    val importFieldRole: String get() = part8.importFieldRole
    val nightShiftTag: String get() = part8.nightShiftTag
    val paidDayTag: String get() = part8.paidDayTag
    val notPaidDayTag: String get() = part8.notPaidDayTag
    val billableTag: String get() = part8.billableTag
    val notBillableTag: String get() = part8.notBillableTag
    val noLeaveTypesLoaded: String get() = part8.noLeaveTypesLoaded
    val attachReceiptHint: String get() = part8.attachReceiptHint
    val weekOfPrefix: String get() = part8.weekOfPrefix
    val versionPrefix: String get() = part8.versionPrefix
    val timesheetLocked: String get() = part8.timesheetLocked
    val mondayHint: String get() = part8.mondayHint
    val roleOrgUnavailable: String get() = part8.roleOrgUnavailable
    val profileApprovalNote: String get() = part8.profileApprovalNote
    val stepUpProfileNote: String get() = part8.stepUpProfileNote
    val noMessagesYet: String get() = part8.noMessagesYet
    val userFallback: String get() = part8.userFallback
    val receiptReadError: String get() = part8.receiptReadError
    val captureReadError: String get() = part8.captureReadError
}

@Immutable
data class PayrollStringsPart1(
    val appName: String,
    val signInSubtitle: String,
    val emailOrMobile: String,
    val password: String,
    val sharedDevice: String,
    val signIn: String,
    val signingIn: String,
    val checkingStatus: String,
    val couldNotConnect: String,
    val couldNotStart: String,
    val tryAgain: String,
    val requestId: String,
    val updateRequired: String,
    val updateRequiredBody: String,
    val minVersion: String,
    val latestVersion: String,
    val payrollChat: String,
    val loadingTools: String,
    val couldNotLoadTools: String,
    val chooseTask: String,
    val usePlusForTools: String,
    val signOut: String,
    val signOutWipeNote: String,
    val cancel: String,
    val back: String,
    val dismiss: String,
    val save: String,
    val open: String,
    val submit: String,
    val submitting: String,
    val activity: String,
    val notifications: String,
    val settings: String,
    val all: String,
    val waiting: String,
    val done: String,
    val activityEmpty: String,
    val comments: String,
    val commentsEmpty: String,
    val writeComment: String,
    val postComment: String,
    val notificationsEmpty: String,
    val markAllRead: String,
    val markRead: String,
    val unread: String,
    val read: String,
    val notificationPrivacyNote: String,
    val settingsTitle: String,
    val languageLabel: String,
    val english: String,
    val hindi: String,
    val notificationPreferences: String,
    val pushNotifications: String,
    val inAppNotifications: String,
    val emailNotifications: String,
    val alwaysOnNote: String,
    val savePreferences: String,
    val preferencesSaved: String,
    val accountDetails: String,
    val organizationDetails: String,
    val policyVersion: String,
    val changePassword: String,
    val currentPassword: String,
    val newPassword: String,
    val updatePassword: String,
)

@Immutable
data class PayrollStringsPart2(
    val passwordUpdated: String,
    val pinSetup: String,
    val pinLabel: String,
    val setupPin: String,
    val pinSet: String,
    val invalidPin: String,
    val noPermission: String,
    val offlineRequired: String,
    val deepLinkDenied: String,
    val notificationGenericTitle: String,
    val notificationGenericBody: String,
    val notificationRequestSubmittedTitle: String,
    val notificationRequestSubmittedBody: String,
    val notificationRequestDecidedTitle: String,
    val notificationRequestDecidedBody: String,
    val notificationPayslipReadyTitle: String,
    val notificationPayslipReadyBody: String,
    val notificationQueryReplyTitle: String,
    val notificationQueryReplyBody: String,
    val notificationInvoiceGeneratedTitle: String,
    val notificationInvoiceGeneratedBody: String,
    val notificationInvoicePaidTitle: String,
    val notificationInvoicePaidBody: String,
    val notificationAttendanceReminderTitle: String,
    val notificationAttendanceReminderBody: String,
    val notificationSecurityTitle: String,
    val notificationSecurityBody: String,
    val notificationMoneyTitle: String,
    val notificationMoneyBody: String,
    val categoryRequests: String,
    val categoryPayslip: String,
    val categoryQueryReply: String,
    val categoryInvoices: String,
    val categoryAttendance: String,
    val categorySecurity: String,
    val categoryMoney: String,
    val refresh: String,
    val openRequest: String,
    val showAmounts: String,
    val hideAmounts: String,
    val send: String,
    val close: String,
    val tools: String,
    val needsIdentity: String,
    val typeTask: String,
    val signedIn: String,
    val signingOut: String,
    val confirm: String,
    val retry: String,
    val verifyIdentity: String,
    val sending: String,
    val identityConfirm: String,
    val confirmIdentityToContinue: String,
    val resultUnknownChecking: String,
    val serverRejected: String,
    val savedLabel: String,
    val partialLabel: String,
    val rejectedLabel: String,
    val draftLabel: String,
    val waitingIdentity: String,
    val pinLabelChat: String,
    val pinHelp: String,
    val pinLocked: String,
    val stepUpRequiredFor: String,
    val unsentAttendance: String,
)

@Immutable
data class PayrollStringsPart3(
    val unsentAttendanceBody: String,
    val sendNow: String,
    val discard: String,
    val stillNotSent: String,
    val myAttendance: String,
    val applyLeave: String,
    val claimExpense: String,
    val payQuestion: String,
    val askAdmin: String,
    val sendTimesheet: String,
    val myDetails: String,
    val approvals: String,
    val myRequests: String,
    val attendanceTitle: String,
    val reviewAttendance: String,
    val editLabel: String,
    val myPayslip: String,
    val myAdvances: String,
    val payrollTitle: String,
    val payrollSummary: String,
    val payRun: String,
    val giveAdvance: String,
    val exitSettlement: String,
    val summary: String,
    val exitLabel: String,
    val billingTitle: String,
    val createInvoice: String,
    val invoices: String,
    val invoiceDetail: String,
    val recordClientPayment: String,
    val recordPayment: String,
    val setupTitle: String,
    val findPerson: String,
    val clientsProjects: String,
    val projects: String,
    val jobRoles: String,
    val placements: String,
    val addPerson: String,
    val addClient: String,
    val addProject: String,
    val jobRoleRates: String,
    val assignPeople: String,
    val importSpreadsheet: String,
    val person: String,
    val readOnlyView: String,
    val readOnlyRole: String,
    val accessDeniedAction: String,
    val offlineMessage: String,
    val offlineShort: String,
    val offlineRoster: String,
    val loadingSites: String,
    val loadingRoster: String,
    val couldNotLoadAttendance: String,
    val loadLabel: String,
    val refreshRequests: String,
    val noRequests: String,
    val stepUpPin: String,
    val savingLabel: String,
    val statusLabel: String,
    val typeLabel: String,
    val categoryLabel: String,
    val monthLabel: String,
    val dateLabel: String,
    val siteLabel: String,
    val noteLabel: String,
)

@Immutable
data class PayrollStringsPart4(
    val noteOptional: String,
    val amountRupees: String,
    val projectLabel: String,
    val clientLabel: String,
    val employeeIdLabel: String,
    val bankAccountPrefix: String,
    val idNumberPrefix: String,
    val mobileLabel: String,
    val notSet: String,
    val notAvailable: String,
    val doneLabel: String,
    val rowsAccepted: String,
    val rowsNotSaved: String,
    val daysLabel: String,
    val leaveBlankSuffix: String,
    val decisionHeading: String,
    val readOnlyChanges: String,
    val permissionScreen: String,
    val lockedPeriodMessage: String,
    val syncNow: String,
    val syncSending: String,
    val pendingSyncPrefix: String,
    val allAttendanceSynced: String,
    val noPeopleRoster: String,
    val expectedWorkDay: String,
    val notExpectedToWork: String,
    val savedVersionPrefix: String,
    val notMarked: String,
    val markPresent: String,
    val changeStatus: String,
    val nightShiftOn: String,
    val nightShiftOff: String,
    val savedPrefix: String,
    val rejectedRowsTitle: String,
    val serverStatusPrefix: String,
    val confirmAttendance: String,
    val editAttendance: String,
    val rowsWillBeSent: String,
    val batchOfflineHint: String,
    val nightSuffix: String,
    val addMessage: String,
    val amountOptional: String,
    val bankIfsc: String,
    val bankAccountName: String,
    val bankAccountNumber: String,
    val cancelRequest: String,
    val cancellationReason: String,
    val commentLabel: String,
    val currentProfile: String,
    val dayInQuestion: String,
    val descriptionOptional: String,
    val expenseDate: String,
    val fromDate: String,
    val fullName: String,
    val leaveBalances: String,
    val leaveType: String,
    val messageLabel: String,
    val messagesLabel: String,
    val messagePayrollAdmin: String,
    val openReceiptFile: String,
    val outcome: String,
    val pickFile: String,
    val questionThisDay: String,
    val reasonOptional: String,
    val receiptLabel: String,
)

@Immutable
data class PayrollStringsPart5(
    val reloadLeaveTypes: String,
    val removeReceipt: String,
    val saveDraft: String,
    val sendMessage: String,
    val serverConfirmation: String,
    val submitDecision: String,
    val submitExpenseClaim: String,
    val submitLeaveRequest: String,
    val submitPayQuestion: String,
    val submitProfileChange: String,
    val takePhoto: String,
    val toDate: String,
    val topicLabel: String,
    val uploadingSubmitting: String,
    val weekStarting: String,
    val noAttendanceDays: String,
    val typeLeave: String,
    val typeExpense: String,
    val typeTimesheet: String,
    val typePayQuery: String,
    val typeAskAdmin: String,
    val typeProfileChange: String,
    val statusWaiting: String,
    val statusApproved: String,
    val statusReturned: String,
    val statusRejected: String,
    val statusAnswered: String,
    val statusCancelled: String,
    val statusSubmitted: String,
    val statusDraft: String,
    val statusPresent: String,
    val statusHalfDay: String,
    val statusWfh: String,
    val statusLeave: String,
    val statusAbsent: String,
    val statusHoliday: String,
    val statusWeeklyOff: String,
    val decisionApprove: String,
    val decisionReturn: String,
    val decisionReject: String,
    val detailLeaveTypeName: String,
    val detailFromDate: String,
    val detailToDate: String,
    val detailRequestedDays: String,
    val detailReason: String,
    val detailClaimedAmount: String,
    val detailApprovedAmount: String,
    val detailExpenseDate: String,
    val detailDescription: String,
    val detailReceiptFile: String,
    val detailPayoutChannel: String,
    val detailWorkDate: String,
    val detailChangedFields: String,
    val detailSensitiveChange: String,
    val detailRedacted: String,
    val detailApplied: String,
    val detailWeekStart: String,
    val detailDays: String,
    val payableDaysPrefix: String,
    val grossPrefix: String,
    val netPrefix: String,
    val paidAtPrefix: String,
    val bankAccountEndingPrefix: String,
    val markPaid: String,
    val draftPayRun: String,
)

@Immutable
data class PayrollStringsPart6(
    val periodStart: String,
    val periodEnd: String,
    val noPayRuns: String,
    val payRuns: String,
    val versionLabel: String,
    val acknowledgeUnmarked: String,
    val unmarkedAcknowledged: String,
    val lockPayRun: String,
    val voidReason: String,
    val voidPayRun: String,
    val linesLabel: String,
    val adjustmentsLabel: String,
    val reviewPayment: String,
    val paidOn: String,
    val paymentReference: String,
    val paymentServerNote: String,
    val confirmPayment: String,
    val givenOn: String,
    val givenOnPrefix: String,
    val confirmAdjustment: String,
    val adjustAdvance: String,
    val noAdvances: String,
    val employeeAdvances: String,
    val adjustmentLabel: String,
    val repaidLabel: String,
    val outstandingLabel: String,
    val noPayslips: String,
    val recordExit: String,
    val lastWorkingDate: String,
    val settlementLabel: String,
    val settlementId: String,
    val finaliseReason: String,
    val finaliseSettlement: String,
    val paySettlement: String,
    val settlementPaid: String,
    val lastWorkingDatePrefix: String,
    val resultFromServer: String,
    val noPayrollLines: String,
    val invoiceKind: String,
    val noProjects: String,
    val serverPreview: String,
    val loadingPreview: String,
    val previewInvoice: String,
    val generateInvoice: String,
    val generating: String,
    val openExistingInvoice: String,
    val noBillableLines: String,
    val subtotal: String,
    val cgst: String,
    val sgst: String,
    val igst: String,
    val total: String,
    val createdInvoice: String,
    val openSharePdf: String,
    val viewInvoices: String,
    val refreshInvoices: String,
    val noInvoices: String,
    val loadInvoices: String,
    val viewDetails: String,
    val backToInvoices: String,
    val noPayments: String,
    val amountLabel: String,
    val dateReceived: String,
    val methodField: String,
    val bankReference: String,
)

@Immutable
data class PayrollStringsPart7(
    val referenceLabel: String,
    val invoiceWord: String,
    val overdueLabel: String,
    val dueDatePrefix: String,
    val duePrefix: String,
    val confirmedByServer: String,
    val recording: String,
    val confirmRecordPayment: String,
    val allowanceLabel: String,
    val lineTotalLabel: String,
    val importButton: String,
    val searchButton: String,
    val searchPeopleHint: String,
    val createPerson: String,
    val createClient: String,
    val createProject: String,
    val saveJobRole: String,
    val addJobRole: String,
    val assignPerson: String,
    val updatePerson: String,
    val archivePerson: String,
    val deleteTestUser: String,
    val archiveReason: String,
    val idEndingPrefix: String,
    val chooseSpreadsheet: String,
    val commitImport: String,
    val uploadSpreadsheetHint: String,
    val uploadingLabel: String,
    val noPeopleFound: String,
    val noClientsYet: String,
    val noProjectsYet: String,
    val noJobRolesYet: String,
    val noPlacementsYet: String,
    val clientsTab: String,
    val rolesTab: String,
    val rowPrefix: String,
    val startsPrefix: String,
    val fromPrefix: String,
    val billPrefix: String,
    val costPrefix: String,
    val payableDaysShort: String,
    val unmarkedDaysSuffix: String,
    val reviewAndGenerate: String,
    val totalsEditableNote: String,
    val duplicateInvoiceWarning: String,
    val dayFractionPrefix: String,
    val ratePrefix: String,
    val invoiceGenerated: String,
    val confirmedByServerPrefix: String,
    val invoicePdf: String,
    val noInvoicesFound: String,
    val invoiceNotAvailable: String,
    val paymentHistory: String,
    val fillPaymentDetails: String,
    val paymentAuditNote: String,
    val paymentRecorded: String,
    val amountPrefix: String,
    val datePrefix: String,
    val statusGenerated: String,
    val statusPartiallyPaid: String,
    val statusPaid: String,
    val statusVoid: String,
    val kindRegular: String,
    val kindSupplementary: String,
    val methodBankTransfer: String,
)

@Immutable
data class PayrollStringsPart8(
    val methodUpi: String,
    val methodCheque: String,
    val methodCash: String,
    val methodOther: String,
    val fieldRole: String,
    val fieldRoleChoice: String,
    val fieldEmail: String,
    val fieldJoinedOn: String,
    val fieldAddress: String,
    val fieldClientName: String,
    val fieldAddressLine: String,
    val fieldCity: String,
    val fieldState: String,
    val fieldStateCode: String,
    val fieldPinCode: String,
    val fieldCountry: String,
    val fieldGstin: String,
    val fieldContactName: String,
    val fieldContactMobile: String,
    val fieldKind: String,
    val fieldClientId: String,
    val fieldProjectName: String,
    val fieldStartDate: String,
    val fieldEndDate: String,
    val fieldSiteAddress: String,
    val fieldSiteCity: String,
    val fieldSiteState: String,
    val fieldSiteStateCode: String,
    val fieldSitePinCode: String,
    val fieldRoleCode: String,
    val fieldRoleName: String,
    val fieldBillRate: String,
    val fieldCostRate: String,
    val fieldNightAllowance: String,
    val fieldOtherAllowance: String,
    val fieldEmployee: String,
    val fieldJobRole: String,
    val fieldSupervisor: String,
    val fieldWeeklyOffDays: String,
    val deleteTestOnlyNote: String,
    val importPreviewSummaryPrefix: String,
    val importPreviewUpdatePrefix: String,
    val importPreviewSkipPrefix: String,
    val importFieldRole: String,
    val nightShiftTag: String,
    val paidDayTag: String,
    val notPaidDayTag: String,
    val billableTag: String,
    val notBillableTag: String,
    val noLeaveTypesLoaded: String,
    val attachReceiptHint: String,
    val weekOfPrefix: String,
    val versionPrefix: String,
    val timesheetLocked: String,
    val mondayHint: String,
    val roleOrgUnavailable: String,
    val profileApprovalNote: String,
    val stepUpProfileNote: String,
    val noMessagesYet: String,
    val userFallback: String,
    val receiptReadError: String,
    val captureReadError: String,
)

private val EnglishStrings = PayrollStrings(
    language = AppLanguage.EN,
    part1 = PayrollStringsPart1(
        appName = "Payroll",
        signInSubtitle = "Sign in to continue",
        emailOrMobile = "Email or mobile",
        password = "Password",
        sharedDevice = "This is a shared device",
        signIn = "Sign in",
        signingIn = "Signing in…",
        checkingStatus = "Checking app status...",
        couldNotConnect = "Could not connect",
        couldNotStart = "Could not start the app. Check your connection and try again.",
        tryAgain = "Try again",
        requestId = "Request ID",
        updateRequired = "Update required",
        updateRequiredBody = "This version is no longer supported. Install the latest app update to continue.",
        minVersion = "Minimum supported version",
        latestVersion = "Latest",
        payrollChat = "Payroll chat",
        loadingTools = "Loading your tools...",
        couldNotLoadTools = "Could not load tools",
        chooseTask = "Choose a task below or type what you need. Use + to see every tool.",
        usePlusForTools = "Use + to see every tool.",
        signOut = "Sign out",
        signOutWipeNote = "Signing out clears local data, notifications and push registration on this device.",
        cancel = "Cancel",
        back = "Back",
        dismiss = "Dismiss",
        save = "Save",
        open = "Open",
        submit = "Submit",
        submitting = "Submitting…",
        activity = "Activity",
        notifications = "Notifications",
        settings = "Settings",
        all = "All",
        waiting = "Waiting",
        done = "Done",
        activityEmpty = "No activity yet.",
        comments = "Comments",
        commentsEmpty = "No comments yet.",
        writeComment = "Write a comment",
        postComment = "Post comment",
        notificationsEmpty = "No notifications.",
        markAllRead = "Mark all read",
        markRead = "Mark read",
        unread = "Unread",
        read = "Read",
        notificationPrivacyNote = "Notifications show only the event type and open the relevant screen after permission checks. Amounts and personal data are never shown.",
        settingsTitle = "Settings",
        languageLabel = "Language",
        english = "English",
        hindi = "Hindi",
        notificationPreferences = "Notification preferences",
        pushNotifications = "Push notifications",
        inAppNotifications = "In-app notifications",
        emailNotifications = "Email notifications (optional)",
        alwaysOnNote = "Security, account and money-movement confirmations stay on.",
        savePreferences = "Save preferences",
        preferencesSaved = "Preferences saved.",
        accountDetails = "Account details",
        organizationDetails = "Organisation details",
        policyVersion = "Policy version",
        changePassword = "Change password",
        currentPassword = "Current password",
        newPassword = "New password",
        updatePassword = "Update password",
    ),
    part2 = PayrollStringsPart2(
        passwordUpdated = "Password updated.",
        pinSetup = "Set up step-up PIN",
        pinLabel = "4-digit PIN",
        setupPin = "Set PIN",
        pinSet = "PIN saved.",
        invalidPin = "Enter a 4-digit PIN.",
        noPermission = "You do not have permission to perform this action.",
        offlineRequired = "This action requires a connection.",
        deepLinkDenied = "You do not have permission to open this link.",
        notificationGenericTitle = "Payroll update",
        notificationGenericBody = "Open the app to view this update.",
        notificationRequestSubmittedTitle = "Request submitted",
        notificationRequestSubmittedBody = "Open the app to view your request.",
        notificationRequestDecidedTitle = "Request updated",
        notificationRequestDecidedBody = "Open the app to view the decision.",
        notificationPayslipReadyTitle = "Payslip ready",
        notificationPayslipReadyBody = "Open the app to view your payslip.",
        notificationQueryReplyTitle = "Reply received",
        notificationQueryReplyBody = "Open the app to view the reply.",
        notificationInvoiceGeneratedTitle = "Invoice generated",
        notificationInvoiceGeneratedBody = "Open the app to view the invoice.",
        notificationInvoicePaidTitle = "Invoice paid",
        notificationInvoicePaidBody = "Open the app to view the payment status.",
        notificationAttendanceReminderTitle = "Attendance reminder",
        notificationAttendanceReminderBody = "Open the app to review attendance.",
        notificationSecurityTitle = "Account security",
        notificationSecurityBody = "Open the app to review account security.",
        notificationMoneyTitle = "Payment update",
        notificationMoneyBody = "Open the app to review the payment update.",
        categoryRequests = "Requests",
        categoryPayslip = "Payslip",
        categoryQueryReply = "Query replies",
        categoryInvoices = "Invoices",
        categoryAttendance = "Attendance reminders",
        categorySecurity = "Security and account",
        categoryMoney = "Money movement",
        refresh = "Refresh",
        openRequest = "Open request",
        showAmounts = "Show amounts",
        hideAmounts = "Hide amounts",
        send = "Send",
        close = "Close",
        tools = "Tools",
        needsIdentity = "Needs identity confirmation",
        typeTask = "Type a task, e.g. mark paid",
        signedIn = "Signed in",
        signingOut = "Signing out…",
        confirm = "Confirm",
        retry = "Retry",
        verifyIdentity = "Verify identity",
        sending = "Sending…",
        identityConfirm = "Confirm your identity",
        confirmIdentityToContinue = "Confirm your identity to continue.",
        resultUnknownChecking = "Result unknown, checking.",
        serverRejected = "The server rejected this request.",
        savedLabel = "Saved",
        partialLabel = "Partial",
        rejectedLabel = "Rejected",
        draftLabel = "Draft",
        waitingIdentity = "Waiting for identity confirmation",
        pinLabelChat = "4-digit security PIN",
        pinHelp = "Enter your 4-digit security PIN. The server verifies it and never stores it on this device.",
        pinLocked = "PIN is locked. Try again later or ask an admin to reset it.",
        stepUpRequiredFor = "Step-up is required for %1\$s.",
        unsentAttendance = "Unsent attendance",
    ),
    part3 = PayrollStringsPart3(
        unsentAttendanceBody = "Some attendance batches have not been sent. Send now or explicitly discard before signing out.",
        sendNow = "Send now",
        discard = "Discard",
        stillNotSent = "Still not sent. Check the connection, or discard the batch.",
        myAttendance = "My attendance",
        applyLeave = "Apply for leave",
        claimExpense = "Claim expense",
        payQuestion = "Pay question",
        askAdmin = "Ask payroll admin",
        sendTimesheet = "Timesheet",
        myDetails = "My details",
        approvals = "Approvals",
        myRequests = "My requests",
        attendanceTitle = "Attendance",
        reviewAttendance = "Review attendance",
        editLabel = "Edit",
        myPayslip = "My payslip",
        myAdvances = "My advances",
        payrollTitle = "Payroll",
        payrollSummary = "Payroll summary",
        payRun = "Pay run",
        giveAdvance = "Give advance",
        exitSettlement = "Exit and settlement",
        summary = "Summary",
        exitLabel = "Exit",
        billingTitle = "Billing",
        createInvoice = "Create invoice",
        invoices = "Invoices",
        invoiceDetail = "Invoice detail",
        recordClientPayment = "Record client payment",
        recordPayment = "Record payment",
        setupTitle = "Setup",
        findPerson = "Find a person",
        clientsProjects = "Clients and projects",
        projects = "Projects",
        jobRoles = "Job roles",
        placements = "Placements",
        addPerson = "Add a person",
        addClient = "Add a client",
        addProject = "Add a project",
        jobRoleRates = "Job role and rates",
        assignPeople = "Assign people",
        importSpreadsheet = "Import spreadsheet",
        person = "Person",
        readOnlyView = "Read-only view: no changes are available for your role.",
        readOnlyRole = "Read-only view: your role can view this information but cannot change it.",
        accessDeniedAction = "Access denied for this action.",
        offlineMessage = "You appear to be offline. Check your connection and try again.",
        offlineShort = "You appear to be offline.",
        offlineRoster = "Offline — showing the roster saved on this device.",
        loadingSites = "Loading sites...",
        loadingRoster = "Loading roster...",
        couldNotLoadAttendance = "Could not load attendance",
        loadLabel = "Load",
        refreshRequests = "Refresh requests",
        noRequests = "No requests found.",
        stepUpPin = "Step-up PIN",
        savingLabel = "Saving…",
        statusLabel = "Status",
        typeLabel = "Type",
        categoryLabel = "Category",
        monthLabel = "Month (YYYY-MM)",
        dateLabel = "Date",
        siteLabel = "Site",
        noteLabel = "Note",
    ),
    part4 = PayrollStringsPart4(
        noteOptional = "Note (optional)",
        amountRupees = "Amount (₹)",
        projectLabel = "Project",
        clientLabel = "Client",
        employeeIdLabel = "Employee ID",
        bankAccountPrefix = "Bank account",
        idNumberPrefix = "ID number",
        mobileLabel = "Mobile",
        notSet = "Not set",
        notAvailable = "Not available",
        doneLabel = "Done",
        rowsAccepted = "row(s) accepted.",
        rowsNotSaved = "row(s) were not saved.",
        daysLabel = "days",
        leaveBlankSuffix = "leave blank to keep",
        decisionHeading = "Decision",
        readOnlyChanges = "Read-only view: changes are disabled for your role.",
        permissionScreen = "You do not have permission to view this screen.",
        lockedPeriodMessage = "This pay period is locked. Android cannot submit attendance for a locked period.",
        syncNow = "Sync now",
        syncSending = "Sending attendance...",
        pendingSyncPrefix = "Pending sync",
        allAttendanceSynced = "All attendance synced",
        noPeopleRoster = "No people on this roster for the selected site and date.",
        expectedWorkDay = "Expected work day",
        notExpectedToWork = "Not expected to work",
        savedVersionPrefix = "Saved version",
        notMarked = "Not marked",
        markPresent = "Mark present",
        changeStatus = "Change status",
        nightShiftOn = "Night shift: on",
        nightShiftOff = "Night shift: off",
        savedPrefix = "Saved —",
        rejectedRowsTitle = "Rejected rows — server values",
        serverStatusPrefix = "Server status",
        confirmAttendance = "Confirm attendance",
        editAttendance = "Edit attendance",
        rowsWillBeSent = "row(s) will be sent",
        batchOfflineHint = "If the connection is unavailable or drops after sending, this batch stays on the device and retries with the same request key.",
        nightSuffix = "Night",
        addMessage = "Add a message",
        amountOptional = "Approved amount (₹, optional)",
        bankIfsc = "Bank IFSC",
        bankAccountName = "Bank account name",
        bankAccountNumber = "Bank account number",
        cancelRequest = "Cancel request",
        cancellationReason = "Cancellation reason",
        commentLabel = "Comment",
        currentProfile = "Current profile",
        dayInQuestion = "Day in question (YYYY-MM-DD, optional)",
        descriptionOptional = "Description (optional)",
        expenseDate = "Expense date (YYYY-MM-DD)",
        fromDate = "From date (YYYY-MM-DD)",
        fullName = "Full name",
        leaveBalances = "Leave balances",
        leaveType = "Leave type",
        messageLabel = "Message",
        messagesLabel = "Messages",
        messagePayrollAdmin = "Message payroll admin",
        openReceiptFile = "Open receipt file",
        outcome = "Outcome",
        pickFile = "Pick file",
        questionThisDay = "Question this day",
        reasonOptional = "Reason (optional)",
        receiptLabel = "Receipt",
    ),
    part5 = PayrollStringsPart5(
        reloadLeaveTypes = "Reload leave types",
        removeReceipt = "Remove receipt",
        saveDraft = "Save draft",
        sendMessage = "Send message",
        serverConfirmation = "Server confirmation",
        submitDecision = "Submit decision",
        submitExpenseClaim = "Submit expense claim",
        submitLeaveRequest = "Submit leave request",
        submitPayQuestion = "Submit pay question",
        submitProfileChange = "Submit profile change",
        takePhoto = "Take photo",
        toDate = "To date (YYYY-MM-DD)",
        topicLabel = "Topic",
        uploadingSubmitting = "Uploading and submitting…",
        weekStarting = "Week starting Monday (YYYY-MM-DD)",
        noAttendanceDays = "No attendance days for this month.",
        typeLeave = "Leave",
        typeExpense = "Expense",
        typeTimesheet = "Timesheet",
        typePayQuery = "Pay question",
        typeAskAdmin = "Ask payroll admin",
        typeProfileChange = "Profile change",
        statusWaiting = "Waiting",
        statusApproved = "Approved",
        statusReturned = "Returned",
        statusRejected = "Rejected",
        statusAnswered = "Answered",
        statusCancelled = "Cancelled",
        statusSubmitted = "Submitted",
        statusDraft = "Draft",
        statusPresent = "Present",
        statusHalfDay = "Half day",
        statusWfh = "Work from home",
        statusLeave = "Leave",
        statusAbsent = "Absent",
        statusHoliday = "Holiday",
        statusWeeklyOff = "Weekly off",
        decisionApprove = "Approve",
        decisionReturn = "Return",
        decisionReject = "Reject",
        detailLeaveTypeName = "Leave type name",
        detailFromDate = "From date",
        detailToDate = "To date",
        detailRequestedDays = "Requested days",
        detailReason = "Reason",
        detailClaimedAmount = "Claimed amount",
        detailApprovedAmount = "Approved amount",
        detailExpenseDate = "Expense date",
        detailDescription = "Description",
        detailReceiptFile = "Receipt file",
        detailPayoutChannel = "Payout channel",
        detailWorkDate = "Work date",
        detailChangedFields = "Changed fields",
        detailSensitiveChange = "Sensitive change",
        detailRedacted = "Redacted",
        detailApplied = "Applied",
        detailWeekStart = "Week start",
        detailDays = "Days",
        payableDaysPrefix = "Payable days",
        grossPrefix = "Gross",
        netPrefix = "Net",
        paidAtPrefix = "Paid at",
        bankAccountEndingPrefix = "Bank account ending",
        markPaid = "Mark paid",
        draftPayRun = "Draft pay run",
    ),
    part6 = PayrollStringsPart6(
        periodStart = "Period start",
        periodEnd = "Period end",
        noPayRuns = "No pay runs yet.",
        payRuns = "Pay runs",
        versionLabel = "Version",
        acknowledgeUnmarked = "Acknowledge unmarked days",
        unmarkedAcknowledged = "Unmarked days acknowledged",
        lockPayRun = "Lock pay run",
        voidReason = "Void reason",
        voidPayRun = "Void pay run",
        linesLabel = "Lines",
        adjustmentsLabel = "Adjustments",
        reviewPayment = "Review payment",
        paidOn = "Paid on (YYYY-MM-DD)",
        paymentReference = "Payment reference",
        paymentServerNote = "Payment is recorded only after the server confirms it.",
        confirmPayment = "Confirm payment",
        givenOn = "Given on (YYYY-MM-DD)",
        givenOnPrefix = "Given on",
        confirmAdjustment = "Confirm adjustment",
        adjustAdvance = "Adjust advance",
        noAdvances = "No advances yet.",
        employeeAdvances = "Employee advances",
        adjustmentLabel = "Adjustment (₹, negative for recovery)",
        repaidLabel = "Repaid",
        outstandingLabel = "Outstanding",
        noPayslips = "No payslips yet.",
        recordExit = "Record exit",
        lastWorkingDate = "Last working date (YYYY-MM-DD)",
        settlementLabel = "Settlement",
        settlementId = "Settlement ID",
        finaliseReason = "Finalise reason",
        finaliseSettlement = "Finalise settlement",
        paySettlement = "Pay settlement",
        settlementPaid = "Settlement paid (server-confirmed).",
        lastWorkingDatePrefix = "Last working date",
        resultFromServer = "Result from server",
        noPayrollLines = "No payroll lines for this month.",
        invoiceKind = "Invoice kind",
        noProjects = "No projects loaded. Check your connection and refresh.",
        serverPreview = "Server preview",
        loadingPreview = "Loading preview…",
        previewInvoice = "Preview invoice from server",
        generateInvoice = "Generate invoice",
        generating = "Generating…",
        openExistingInvoice = "Open existing invoice",
        noBillableLines = "No billable lines.",
        subtotal = "Subtotal",
        cgst = "CGST",
        sgst = "SGST",
        igst = "IGST",
        total = "Total",
        createdInvoice = "Created invoice",
        openSharePdf = "Open / share PDF",
        viewInvoices = "View invoices",
        refreshInvoices = "Refresh invoices",
        noInvoices = "No invoices loaded.",
        loadInvoices = "Load invoices",
        viewDetails = "View details",
        backToInvoices = "Back to invoices",
        noPayments = "No payments recorded.",
        amountLabel = "Amount",
        dateReceived = "Date received (YYYY-MM-DD)",
        methodField = "Method",
        bankReference = "Bank reference (optional)",
    ),
    part7 = PayrollStringsPart7(
        referenceLabel = "Reference",
        invoiceWord = "Invoice",
        overdueLabel = "Overdue",
        dueDatePrefix = "Due date",
        duePrefix = "Due",
        confirmedByServer = "Confirmed by server.",
        recording = "Recording…",
        confirmRecordPayment = "Confirm and record payment",
        allowanceLabel = "Allowance",
        lineTotalLabel = "Line total",
        importButton = "Import",
        searchButton = "Search",
        searchPeopleHint = "Search name, email or mobile",
        createPerson = "Create person",
        createClient = "Create client",
        createProject = "Create project",
        saveJobRole = "Save job role",
        addJobRole = "Add a job role",
        assignPerson = "Assign person",
        updatePerson = "Update person",
        archivePerson = "Archive person",
        deleteTestUser = "Delete test user",
        archiveReason = "Archive reason",
        idEndingPrefix = "ID ending",
        chooseSpreadsheet = "Choose spreadsheet",
        commitImport = "Commit import",
        uploadSpreadsheetHint = "Upload an Excel or CSV spreadsheet with the people columns.",
        uploadingLabel = "Uploading…",
        noPeopleFound = "No people found.",
        noClientsYet = "No clients yet.",
        noProjectsYet = "No projects yet.",
        noJobRolesYet = "No job roles yet.",
        noPlacementsYet = "No placements yet.",
        clientsTab = "Clients",
        rolesTab = "Roles",
        rowPrefix = "Row",
        startsPrefix = "starts",
        fromPrefix = "from",
        billPrefix = "Bill",
        costPrefix = "Cost",
        payableDaysShort = "Payable days",
        unmarkedDaysSuffix = "unmarked day(s) in this period.",
        reviewAndGenerate = "Review and generate",
        totalsEditableNote = "Check the server totals above. No amount is editable on the device.",
        duplicateInvoiceWarning = "A live regular invoice already exists for this project and month.",
        dayFractionPrefix = "Day fraction",
        ratePrefix = "Rate",
        invoiceGenerated = "Invoice generated",
        confirmedByServerPrefix = "Confirmed by server",
        invoicePdf = "Invoice PDF",
        noInvoicesFound = "No invoices found.",
        invoiceNotAvailable = "Invoice not available.",
        paymentHistory = "Payment history",
        fillPaymentDetails = "Fill in payment details, then review.",
        paymentAuditNote = "Payment entries cannot be edited or deleted. This action is recorded in the audit log.",
        paymentRecorded = "Payment recorded",
        amountPrefix = "Amount",
        datePrefix = "Date",
        statusGenerated = "Generated",
        statusPartiallyPaid = "Partially paid",
        statusPaid = "Paid",
        statusVoid = "Void",
        kindRegular = "Regular",
        kindSupplementary = "Supplementary",
        methodBankTransfer = "Bank transfer",
    ),
    part8 = PayrollStringsPart8(
        methodUpi = "UPI",
        methodCheque = "Cheque",
        methodCash = "Cash",
        methodOther = "Other",
        fieldRole = "Role",
        fieldRoleChoice = "Role (ADMIN, SUPERVISOR, EMPLOYEE, VIEWER)",
        fieldEmail = "Email",
        fieldJoinedOn = "Joined on (YYYY-MM-DD)",
        fieldAddress = "Address",
        fieldClientName = "Client name",
        fieldAddressLine = "Address line",
        fieldCity = "City",
        fieldState = "State",
        fieldStateCode = "State code",
        fieldPinCode = "PIN code",
        fieldCountry = "Country",
        fieldGstin = "GSTIN",
        fieldContactName = "Contact name",
        fieldContactMobile = "Contact mobile",
        fieldKind = "Kind (CLIENT or INTERNAL)",
        fieldClientId = "Client ID (required for CLIENT)",
        fieldProjectName = "Project name",
        fieldStartDate = "Start date (YYYY-MM-DD)",
        fieldEndDate = "End date (YYYY-MM-DD)",
        fieldSiteAddress = "Site address",
        fieldSiteCity = "Site city",
        fieldSiteState = "Site state",
        fieldSiteStateCode = "Site state code",
        fieldSitePinCode = "Site PIN code",
        fieldRoleCode = "Role code",
        fieldRoleName = "Role name",
        fieldBillRate = "Bill rate (₹ per month)",
        fieldCostRate = "Cost rate (₹ per month)",
        fieldNightAllowance = "Night allowance (₹)",
        fieldOtherAllowance = "Other allowance (₹)",
        fieldEmployee = "Employee",
        fieldJobRole = "Job role",
        fieldSupervisor = "Supervisor",
        fieldWeeklyOffDays = "Weekly off days (1-7, comma separated)",
        deleteTestOnlyNote = "Delete is only available for test users.",
        importPreviewSummaryPrefix = "Create",
        importPreviewUpdatePrefix = "Update",
        importPreviewSkipPrefix = "Skip",
        importFieldRole = "Role",
        nightShiftTag = "Night shift",
        paidDayTag = "Paid day",
        notPaidDayTag = "Not paid",
        billableTag = "Billable",
        notBillableTag = "Not billable",
        noLeaveTypesLoaded = "No leave types loaded. Check your connection and reload.",
        attachReceiptHint = "Attach a receipt photo or file before submitting.",
        weekOfPrefix = "Week of",
        versionPrefix = "Version",
        timesheetLocked = "This timesheet can no longer be edited.",
        mondayHint = "Enter a Monday date to load the seven days of the week.",
        roleOrgUnavailable = "Role and organisation unavailable",
        profileApprovalNote = "Profile changes are submitted for approval. Nothing changes until approved.",
        stepUpProfileNote = "Mobile, bank and ID changes require step-up verification before submission.",
        noMessagesYet = "No messages yet.",
        userFallback = "User",
        receiptReadError = "Could not read the selected receipt. Choose a JPEG, PNG, WebP or PDF up to 10 MB.",
        captureReadError = "Could not process the captured photo. Pick a file instead.",
    ),
)

private val HindiStrings = PayrollStrings(
    language = AppLanguage.HI,
    part1 = PayrollStringsPart1(
        appName = "पेरोल",
        signInSubtitle = "जारी रखने के लिए साइन इन करें",
        emailOrMobile = "ईमेल या मोबाइल",
        password = "पासवर्ड",
        sharedDevice = "यह साझा डिवाइस है",
        signIn = "साइन इन करें",
        signingIn = "साइन इन हो रहा है…",
        checkingStatus = "ऐप की स्थिति जाँची जा रही है...",
        couldNotConnect = "कनेक्ट नहीं हो सका",
        couldNotStart = "ऐप शुरू नहीं हो सका। कनेक्शन जाँचें और फिर कोशिश करें।",
        tryAgain = "फिर कोशिश करें",
        requestId = "अनुरोध आईडी",
        updateRequired = "अपडेट आवश्यक है",
        updateRequiredBody = "यह संस्करण अब समर्थित नहीं है। जारी रखने के लिए नवीनतम ऐप अपडेट इंस्टॉल करें।",
        minVersion = "न्यूनतम समर्थित संस्करण",
        latestVersion = "नवीनतम",
        payrollChat = "पेरोल चैट",
        loadingTools = "आपके टूल लोड हो रहे हैं...",
        couldNotLoadTools = "टूल लोड नहीं हो सके",
        chooseTask = "नीचे कार्य चुनें या जो चाहिए वह टाइप करें। सभी टूल देखने के लिए + दबाएँ।",
        usePlusForTools = "सभी टूल देखने के लिए + दबाएँ।",
        signOut = "साइन आउट",
        signOutWipeNote = "साइन आउट करने से इस डिवाइस का स्थानीय डेटा, सूचनाएँ और पुश पंजीकरण साफ हो जाता है।",
        cancel = "रद्द करें",
        back = "वापस",
        dismiss = "बंद करें",
        save = "सहेजें",
        open = "खोलें",
        submit = "जमा करें",
        submitting = "जमा हो रहा है…",
        activity = "गतिविधि",
        notifications = "सूचनाएँ",
        settings = "सेटिंग्स",
        all = "सभी",
        waiting = "प्रतीक्षारत",
        done = "पूर्ण",
        activityEmpty = "अभी कोई गतिविधि नहीं है।",
        comments = "टिप्पणियाँ",
        commentsEmpty = "अभी कोई टिप्पणी नहीं है।",
        writeComment = "टिप्पणी लिखें",
        postComment = "टिप्पणी भेजें",
        notificationsEmpty = "कोई सूचना नहीं है।",
        markAllRead = "सभी पढ़ी हुई मार्क करें",
        markRead = "पढ़ी हुई मार्क करें",
        unread = "अपठित",
        read = "पढ़ी हुई",
        notificationPrivacyNote = "सूचनाएँ केवल घटना का प्रकार दिखाती हैं और अनुमति जाँच के बाद संबंधित स्क्रीन खोलती हैं। राशि और व्यक्तिगत डेटा कभी नहीं दिखाया जाता।",
        settingsTitle = "सेटिंग्स",
        languageLabel = "भाषा",
        english = "अंग्रेज़ी",
        hindi = "हिंदी",
        notificationPreferences = "सूचना प्राथमिकताएँ",
        pushNotifications = "पुश सूचनाएँ",
        inAppNotifications = "ऐप के अंदर सूचनाएँ",
        emailNotifications = "ईमेल सूचनाएँ (वैकल्पिक)",
        alwaysOnNote = "सुरक्षा, खाता और धन-लेनदेन की पुष्टियाँ हमेशा चालू रहती हैं।",
        savePreferences = "प्राथमिकताएँ सहेजें",
        preferencesSaved = "प्राथमिकताएँ सहेजी गईं।",
        accountDetails = "खाता विवरण",
        organizationDetails = "संगठन विवरण",
        policyVersion = "नीति संस्करण",
        changePassword = "पासवर्ड बदलें",
        currentPassword = "वर्तमान पासवर्ड",
        newPassword = "नया पासवर्ड",
        updatePassword = "पासवर्ड अपडेट करें",
    ),
    part2 = PayrollStringsPart2(
        passwordUpdated = "पासवर्ड अपडेट हो गया।",
        pinSetup = "स्टेप-अप पिन सेट करें",
        pinLabel = "4 अंकों का पिन",
        setupPin = "पिन सेट करें",
        pinSet = "पिन सहेजा गया।",
        invalidPin = "4 अंकों का पिन दर्ज करें।",
        noPermission = "आपको यह कार्रवाई करने की अनुमति नहीं है।",
        offlineRequired = "इस कार्रवाई के लिए कनेक्शन आवश्यक है।",
        deepLinkDenied = "इस लिंक को खोलने की आपको अनुमति नहीं है।",
        notificationGenericTitle = "पेरोल अपडेट",
        notificationGenericBody = "यह अपडेट देखने के लिए ऐप खोलें।",
        notificationRequestSubmittedTitle = "अनुरोध जमा हुआ",
        notificationRequestSubmittedBody = "अपना अनुरोध देखने के लिए ऐप खोलें।",
        notificationRequestDecidedTitle = "अनुरोध अपडेट हुआ",
        notificationRequestDecidedBody = "निर्णय देखने के लिए ऐप खोलें।",
        notificationPayslipReadyTitle = "पेस्लिप तैयार है",
        notificationPayslipReadyBody = "अपनी पेस्लिप देखने के लिए ऐप खोलें।",
        notificationQueryReplyTitle = "उत्तर मिला",
        notificationQueryReplyBody = "उत्तर देखने के लिए ऐप खोलें।",
        notificationInvoiceGeneratedTitle = "इनवॉइस तैयार हुआ",
        notificationInvoiceGeneratedBody = "इनवॉइस देखने के लिए ऐप खोलें।",
        notificationInvoicePaidTitle = "इनवॉइस का भुगतान हुआ",
        notificationInvoicePaidBody = "भुगतान स्थिति देखने के लिए ऐप खोलें।",
        notificationAttendanceReminderTitle = "उपस्थिति अनुस्मारक",
        notificationAttendanceReminderBody = "उपस्थिति देखने के लिए ऐप खोलें।",
        notificationSecurityTitle = "खाता सुरक्षा",
        notificationSecurityBody = "खाता सुरक्षा देखने के लिए ऐप खोलें।",
        notificationMoneyTitle = "भुगतान अपडेट",
        notificationMoneyBody = "भुगतान अपडेट देखने के लिए ऐप खोलें।",
        categoryRequests = "अनुरोध",
        categoryPayslip = "पेस्लिप",
        categoryQueryReply = "प्रश्न के उत्तर",
        categoryInvoices = "इनवॉइस",
        categoryAttendance = "उपस्थिति अनुस्मारक",
        categorySecurity = "सुरक्षा और खाता",
        categoryMoney = "धन-लेनदेन",
        refresh = "रीफ़्रेश करें",
        openRequest = "अनुरोध खोलें",
        showAmounts = "राशि दिखाएँ",
        hideAmounts = "राशि छिपाएँ",
        send = "भेजें",
        close = "बंद करें",
        tools = "टूल",
        needsIdentity = "पहचान की पुष्टि आवश्यक",
        typeTask = "कार्य टाइप करें, जैसे भुगतान दर्ज करें",
        signedIn = "साइन इन है",
        signingOut = "साइन आउट हो रहा है…",
        confirm = "पुष्टि करें",
        retry = "फिर कोशिश करें",
        verifyIdentity = "पहचान सत्यापित करें",
        sending = "भेजा जा रहा है…",
        identityConfirm = "अपनी पहचान की पुष्टि करें",
        confirmIdentityToContinue = "जारी रखने के लिए अपनी पहचान की पुष्टि करें।",
        resultUnknownChecking = "परिणाम अज्ञात है, जाँच हो रही है।",
        serverRejected = "सर्वर ने यह अनुरोध अस्वीकार किया।",
        savedLabel = "सहेजा गया",
        partialLabel = "आंशिक",
        rejectedLabel = "अस्वीकृत",
        draftLabel = "ड्राफ़्ट",
        waitingIdentity = "पहचान पुष्टि की प्रतीक्षा",
        pinLabelChat = "4 अंकों का सुरक्षा पिन",
        pinHelp = "अपना 4 अंकों का सुरक्षा पिन दर्ज करें। सर्वर इसे सत्यापित करता है और इस डिवाइस पर कभी संग्रहीत नहीं करता।",
        pinLocked = "पिन लॉक है। बाद में फिर कोशिश करें या एडमिन से रीसेट कराएँ।",
        stepUpRequiredFor = "%1\$s के लिए स्टेप-अप आवश्यक है।",
        unsentAttendance = "भेजी नहीं गई उपस्थिति",
    ),
    part3 = PayrollStringsPart3(
        unsentAttendanceBody = "कुछ उपस्थिति बैच नहीं भेजे गए हैं। साइन आउट करने से पहले अभी भेजें या स्पष्ट रूप से छोड़ें।",
        sendNow = "अभी भेजें",
        discard = "छोड़ें",
        stillNotSent = "अभी भी नहीं भेजा गया। कनेक्शन जाँचें, या बैच छोड़ें।",
        myAttendance = "मेरी उपस्थिति",
        applyLeave = "छुट्टी के लिए आवेदन करें",
        claimExpense = "खर्च का दावा करें",
        payQuestion = "वेतन प्रश्न",
        askAdmin = "पेरोल एडमिन से पूछें",
        sendTimesheet = "टाइमशीट",
        myDetails = "मेरा विवरण",
        approvals = "स्वीकृतियाँ",
        myRequests = "मेरे अनुरोध",
        attendanceTitle = "उपस्थिति",
        reviewAttendance = "उपस्थिति की समीक्षा करें",
        editLabel = "संपादित करें",
        myPayslip = "मेरी पेस्लिप",
        myAdvances = "मेरे अग्रिम",
        payrollTitle = "पेरोल",
        payrollSummary = "पेरोल सारांश",
        payRun = "पेरोल रन",
        giveAdvance = "अग्रिम दें",
        exitSettlement = "निकासी और निपटान",
        summary = "सारांश",
        exitLabel = "निकासी",
        billingTitle = "बिलिंग",
        createInvoice = "इनवॉइस बनाएँ",
        invoices = "इनवॉइस",
        invoiceDetail = "इनवॉइस विवरण",
        recordClientPayment = "ग्राहक भुगतान दर्ज करें",
        recordPayment = "भुगतान दर्ज करें",
        setupTitle = "सेटअप",
        findPerson = "व्यक्ति खोजें",
        clientsProjects = "ग्राहक और प्रोजेक्ट",
        projects = "प्रोजेक्ट",
        jobRoles = "कार्य भूमिकाएँ",
        placements = "नियुक्तियाँ",
        addPerson = "व्यक्ति जोड़ें",
        addClient = "ग्राहक जोड़ें",
        addProject = "प्रोजेक्ट जोड़ें",
        jobRoleRates = "कार्य भूमिका और दरें",
        assignPeople = "लोगों को नियुक्त करें",
        importSpreadsheet = "स्प्रेडशीट आयात करें",
        person = "व्यक्ति",
        readOnlyView = "केवल पढ़ने का दृश्य: आपकी भूमिका के लिए कोई बदलाव उपलब्ध नहीं हैं।",
        readOnlyRole = "केवल पढ़ने का दृश्य: आपकी भूमिका यह जानकारी देख सकती है, बदल नहीं सकती।",
        accessDeniedAction = "इस कार्रवाई के लिए पहुँच अस्वीकृत है।",
        offlineMessage = "आप ऑफ़लाइन प्रतीत होते हैं। कनेक्शन जाँचें और फिर कोशिश करें।",
        offlineShort = "आप ऑफ़लाइन प्रतीत होते हैं।",
        offlineRoster = "ऑफ़लाइन — इस डिवाइस पर सहेजी गई सूची दिखाई जा रही है।",
        loadingSites = "साइटें लोड हो रही हैं...",
        loadingRoster = "सूची लोड हो रही है...",
        couldNotLoadAttendance = "उपस्थिति लोड नहीं हो सकी",
        loadLabel = "लोड करें",
        refreshRequests = "अनुरोध रीफ़्रेश करें",
        noRequests = "कोई अनुरोध नहीं मिला।",
        stepUpPin = "स्टेप-अप पिन",
        savingLabel = "सहेजा जा रहा है…",
        statusLabel = "स्थिति",
        typeLabel = "प्रकार",
        categoryLabel = "श्रेणी",
        monthLabel = "महीना (YYYY-MM)",
        dateLabel = "तारीख",
        siteLabel = "साइट",
        noteLabel = "टिप्पणी",
    ),
    part4 = PayrollStringsPart4(
        noteOptional = "टिप्पणी (वैकल्पिक)",
        amountRupees = "राशि (₹)",
        projectLabel = "प्रोजेक्ट",
        clientLabel = "ग्राहक",
        employeeIdLabel = "कर्मचारी आईडी",
        bankAccountPrefix = "बैंक खाता",
        idNumberPrefix = "आईडी नंबर",
        mobileLabel = "मोबाइल",
        notSet = "सेट नहीं है",
        notAvailable = "उपलब्ध नहीं है",
        doneLabel = "पूर्ण",
        rowsAccepted = "पंक्ति(याँ) स्वीकृत।",
        rowsNotSaved = "पंक्ति(याँ) सहेजी नहीं गईं।",
        daysLabel = "दिन",
        leaveBlankSuffix = "बदलाव न करने के लिए खाली छोड़ें",
        decisionHeading = "निर्णय",
        readOnlyChanges = "केवल पढ़ने का दृश्य: आपकी भूमिका के लिए बदलाव बंद हैं।",
        permissionScreen = "आपको यह स्क्रीन देखने की अनुमति नहीं है।",
        lockedPeriodMessage = "यह वेतन अवधि लॉक है। लॉक अवधि के लिए Android उपस्थिति जमा नहीं कर सकता।",
        syncNow = "अभी सिंक करें",
        syncSending = "उपस्थिति भेजी जा रही है...",
        pendingSyncPrefix = "सिंक बाकी",
        allAttendanceSynced = "सारी उपस्थिति सिंक हो गई",
        noPeopleRoster = "चुनी गई साइट और तारीख के लिए इस सूची में कोई व्यक्ति नहीं है।",
        expectedWorkDay = "अपेक्षित कार्य दिवस",
        notExpectedToWork = "काम पर आना अपेक्षित नहीं",
        savedVersionPrefix = "सहेजा संस्करण",
        notMarked = "चिह्नित नहीं",
        markPresent = "उपस्थित चिह्नित करें",
        changeStatus = "स्थिति बदलें",
        nightShiftOn = "रात्रि शिफ्ट: चालू",
        nightShiftOff = "रात्रि शिफ्ट: बंद",
        savedPrefix = "सहेजा गया —",
        rejectedRowsTitle = "अस्वीकृत पंक्तियाँ — सर्वर मान",
        serverStatusPrefix = "सर्वर स्थिति",
        confirmAttendance = "उपस्थिति की पुष्टि करें",
        editAttendance = "उपस्थिति संपादित करें",
        rowsWillBeSent = "पंक्ति(याँ) भेजी जाएँगी",
        batchOfflineHint = "यदि कनेक्शन उपलब्ध नहीं है या भेजने के बाद टूट जाता है, तो यह बैच डिवाइस पर रहता है और उसी अनुरोध कुंजी से फिर कोशिश करता है।",
        nightSuffix = "रात्रि",
        addMessage = "संदेश जोड़ें",
        amountOptional = "स्वीकृत राशि (₹, वैकल्पिक)",
        bankIfsc = "बैंक IFSC",
        bankAccountName = "बैंक खाता नाम",
        bankAccountNumber = "बैंक खाता संख्या",
        cancelRequest = "अनुरोध रद्द करें",
        cancellationReason = "रद्दीकरण का कारण",
        commentLabel = "टिप्पणी",
        currentProfile = "वर्तमान प्रोफ़ाइल",
        dayInQuestion = "प्रश्न वाला दिन (YYYY-MM-DD, वैकल्पिक)",
        descriptionOptional = "विवरण (वैकल्पिक)",
        expenseDate = "खर्च की तारीख (YYYY-MM-DD)",
        fromDate = "से तारीख (YYYY-MM-DD)",
        fullName = "पूरा नाम",
        leaveBalances = "छुट्टी शेष",
        leaveType = "छुट्टी प्रकार",
        messageLabel = "संदेश",
        messagesLabel = "संदेश",
        messagePayrollAdmin = "पेरोल एडमिन को संदेश",
        openReceiptFile = "रसीद फ़ाइल खोलें",
        outcome = "परिणाम",
        pickFile = "फ़ाइल चुनें",
        questionThisDay = "इस दिन का प्रश्न",
        reasonOptional = "कारण (वैकल्पिक)",
        receiptLabel = "रसीद",
    ),
    part5 = PayrollStringsPart5(
        reloadLeaveTypes = "छुट्टी प्रकार फिर लोड करें",
        removeReceipt = "रसीद हटाएँ",
        saveDraft = "ड्राफ़्ट सहेजें",
        sendMessage = "संदेश भेजें",
        serverConfirmation = "सर्वर पुष्टि",
        submitDecision = "निर्णय जमा करें",
        submitExpenseClaim = "खर्च दावा जमा करें",
        submitLeaveRequest = "छुट्टी अनुरोध जमा करें",
        submitPayQuestion = "वेतन प्रश्न जमा करें",
        submitProfileChange = "प्रोफ़ाइल परिवर्तन जमा करें",
        takePhoto = "फ़ोटो लें",
        toDate = "तक तारीख (YYYY-MM-DD)",
        topicLabel = "विषय",
        uploadingSubmitting = "अपलोड और जमा हो रहा है…",
        weekStarting = "सप्ताह सोमवार से (YYYY-MM-DD)",
        noAttendanceDays = "इस महीने की कोई उपस्थिति नहीं है।",
        typeLeave = "छुट्टी",
        typeExpense = "खर्च",
        typeTimesheet = "टाइमशीट",
        typePayQuery = "वेतन प्रश्न",
        typeAskAdmin = "पेरोल एडमिन से पूछें",
        typeProfileChange = "प्रोफ़ाइल परिवर्तन",
        statusWaiting = "प्रतीक्षारत",
        statusApproved = "स्वीकृत",
        statusReturned = "वापस भेजा गया",
        statusRejected = "अस्वीकृत",
        statusAnswered = "उत्तर दिया गया",
        statusCancelled = "रद्द",
        statusSubmitted = "जमा किया गया",
        statusDraft = "ड्राफ़्ट",
        statusPresent = "उपस्थित",
        statusHalfDay = "आधा दिन",
        statusWfh = "घर से काम",
        statusLeave = "छुट्टी",
        statusAbsent = "अनुपस्थित",
        statusHoliday = "अवकाश",
        statusWeeklyOff = "साप्ताहिक अवकाश",
        decisionApprove = "स्वीकृत करें",
        decisionReturn = "वापस भेजें",
        decisionReject = "अस्वीकार करें",
        detailLeaveTypeName = "छुट्टी प्रकार का नाम",
        detailFromDate = "से तारीख",
        detailToDate = "तक तारीख",
        detailRequestedDays = "अनुरोधित दिन",
        detailReason = "कारण",
        detailClaimedAmount = "दावा राशि",
        detailApprovedAmount = "स्वीकृत राशि",
        detailExpenseDate = "खर्च की तारीख",
        detailDescription = "विवरण",
        detailReceiptFile = "रसीद फ़ाइल",
        detailPayoutChannel = "भुगतान माध्यम",
        detailWorkDate = "कार्य तारीख",
        detailChangedFields = "बदले हुए विवरण",
        detailSensitiveChange = "संवेदनशील बदलाव",
        detailRedacted = "छिपाया गया",
        detailApplied = "लागू",
        detailWeekStart = "सप्ताह प्रारंभ",
        detailDays = "दिन",
        payableDaysPrefix = "देय दिन",
        grossPrefix = "सकल",
        netPrefix = "शुद्ध",
        paidAtPrefix = "भुगतान समय",
        bankAccountEndingPrefix = "बैंक खाता अंत",
        markPaid = "भुगतान दर्ज करें",
        draftPayRun = "पेरोल रन ड्राफ़्ट करें",
    ),
    part6 = PayrollStringsPart6(
        periodStart = "अवधि प्रारंभ",
        periodEnd = "अवधि अंत",
        noPayRuns = "अभी कोई पेरोल रन नहीं है।",
        payRuns = "पेरोल रन",
        versionLabel = "संस्करण",
        acknowledgeUnmarked = "चिह्नित न किए दिन स्वीकार करें",
        unmarkedAcknowledged = "चिह्नित न किए दिन स्वीकृत",
        lockPayRun = "पेरोल रन लॉक करें",
        voidReason = "रद्द करने का कारण",
        voidPayRun = "पेरोल रन रद्द करें",
        linesLabel = "पंक्तियाँ",
        adjustmentsLabel = "समायोजन",
        reviewPayment = "भुगतान की समीक्षा करें",
        paidOn = "भुगतान तिथि (YYYY-MM-DD)",
        paymentReference = "भुगतान संदर्भ",
        paymentServerNote = "भुगतान सर्वर की पुष्टि के बाद ही दर्ज होता है।",
        confirmPayment = "भुगतान की पुष्टि करें",
        givenOn = "दिया गया (YYYY-MM-DD)",
        givenOnPrefix = "दिया गया",
        confirmAdjustment = "समायोजन की पुष्टि करें",
        adjustAdvance = "अग्रिम समायोजित करें",
        noAdvances = "अभी कोई अग्रिम नहीं है।",
        employeeAdvances = "कर्मचारी अग्रिम",
        adjustmentLabel = "समायोजन (₹, वसूली के लिए ऋणात्मक)",
        repaidLabel = "चुकाया गया",
        outstandingLabel = "बकाया",
        noPayslips = "अभी कोई पेस्लिप नहीं है।",
        recordExit = "निकासी दर्ज करें",
        lastWorkingDate = "अंतिम कार्य तिथि (YYYY-MM-DD)",
        settlementLabel = "निपटान",
        settlementId = "निपटान आईडी",
        finaliseReason = "अंतिम करने का कारण",
        finaliseSettlement = "निपटान अंतिम करें",
        paySettlement = "निपटान भुगतान करें",
        settlementPaid = "निपटान भुगतान हो गया (सर्वर-पुष्टि)।",
        lastWorkingDatePrefix = "अंतिम कार्य तिथि",
        resultFromServer = "सर्वर से परिणाम",
        noPayrollLines = "इस महीने के लिए कोई पेरोल पंक्ति नहीं है।",
        invoiceKind = "इनवॉइस प्रकार",
        noProjects = "कोई प्रोजेक्ट लोड नहीं हुआ। कनेक्शन जाँचें और रीफ़्रेश करें।",
        serverPreview = "सर्वर पूर्वावलोकन",
        loadingPreview = "पूर्वावलोकन लोड हो रहा है…",
        previewInvoice = "सर्वर से इनवॉइस का पूर्वावलोकन करें",
        generateInvoice = "इनवॉइस बनाएँ",
        generating = "बनाया जा रहा है…",
        openExistingInvoice = "मौजूदा इनवॉइस खोलें",
        noBillableLines = "कोई बिल योग्य पंक्ति नहीं है।",
        subtotal = "उप-कुल",
        cgst = "सीजीएसटी",
        sgst = "एसजीएसटी",
        igst = "आईजीएसटी",
        total = "कुल",
        createdInvoice = "बनाया गया इनवॉइस",
        openSharePdf = "PDF खोलें / साझा करें",
        viewInvoices = "इनवॉइस देखें",
        refreshInvoices = "इनवॉइस रीफ़्रेश करें",
        noInvoices = "कोई इनवॉइस लोड नहीं हुआ।",
        loadInvoices = "इनवॉइस लोड करें",
        viewDetails = "विवरण देखें",
        backToInvoices = "इनवॉइस पर वापस",
        noPayments = "कोई भुगतान दर्ज नहीं है।",
        amountLabel = "राशि",
        dateReceived = "प्राप्ति तिथि (YYYY-MM-DD)",
        methodField = "तरीका",
        bankReference = "बैंक संदर्भ (वैकल्पिक)",
    ),
    part7 = PayrollStringsPart7(
        referenceLabel = "संदर्भ",
        invoiceWord = "इनवॉइस",
        overdueLabel = "अतिदेय",
        dueDatePrefix = "देय तिथि",
        duePrefix = "देय",
        confirmedByServer = "सर्वर द्वारा पुष्टि की गई।",
        recording = "दर्ज हो रहा है…",
        confirmRecordPayment = "भुगतान की पुष्टि करें और दर्ज करें",
        allowanceLabel = "भत्ता",
        lineTotalLabel = "पंक्ति कुल",
        importButton = "आयात करें",
        searchButton = "खोजें",
        searchPeopleHint = "नाम, ईमेल या मोबाइल खोजें",
        createPerson = "व्यक्ति बनाएँ",
        createClient = "ग्राहक बनाएँ",
        createProject = "प्रोजेक्ट बनाएँ",
        saveJobRole = "कार्य भूमिका सहेजें",
        addJobRole = "कार्य भूमिका जोड़ें",
        assignPerson = "व्यक्ति नियुक्त करें",
        updatePerson = "व्यक्ति अपडेट करें",
        archivePerson = "व्यक्ति संग्रहीत करें",
        deleteTestUser = "परीक्षण उपयोगकर्ता हटाएँ",
        archiveReason = "संग्रहण का कारण",
        idEndingPrefix = "आईडी अंत",
        chooseSpreadsheet = "स्प्रेडशीट चुनें",
        commitImport = "आयात सहेजें",
        uploadSpreadsheetHint = "लोगों के कॉलम वाली Excel या CSV स्प्रेडशीट अपलोड करें।",
        uploadingLabel = "अपलोड हो रहा है…",
        noPeopleFound = "कोई व्यक्ति नहीं मिला।",
        noClientsYet = "अभी कोई ग्राहक नहीं है।",
        noProjectsYet = "अभी कोई प्रोजेक्ट नहीं है।",
        noJobRolesYet = "अभी कोई कार्य भूमिका नहीं है।",
        noPlacementsYet = "अभी कोई नियुक्ति नहीं है।",
        clientsTab = "ग्राहक",
        rolesTab = "भूमिकाएँ",
        rowPrefix = "पंक्ति",
        startsPrefix = "प्रारंभ",
        fromPrefix = "से",
        billPrefix = "बिल",
        costPrefix = "लागत",
        payableDaysShort = "देय दिन",
        unmarkedDaysSuffix = "इस अवधि में चिह्नित न किए दिन।",
        reviewAndGenerate = "समीक्षा करें और बनाएँ",
        totalsEditableNote = "ऊपर दिए सर्वर कुल देखें। डिवाइस पर कोई राशि संपादित नहीं की जा सकती।",
        duplicateInvoiceWarning = "इस प्रोजेक्ट और महीने के लिए एक सक्रिय नियमित इनवॉइस पहले से मौजूद है।",
        dayFractionPrefix = "दिन अंश",
        ratePrefix = "दर",
        invoiceGenerated = "इनवॉइस तैयार हुआ",
        confirmedByServerPrefix = "सर्वर द्वारा पुष्टि",
        invoicePdf = "इनवॉइस PDF",
        noInvoicesFound = "कोई इनवॉइस नहीं मिला।",
        invoiceNotAvailable = "इनवॉइस उपलब्ध नहीं है।",
        paymentHistory = "भुगतान इतिहास",
        fillPaymentDetails = "भुगतान विवरण भरें, फिर समीक्षा करें।",
        paymentAuditNote = "भुगतान प्रविष्टियाँ संपादित या हटाई नहीं जा सकतीं। यह कार्रवाई ऑडिट लॉग में दर्ज होती है।",
        paymentRecorded = "भुगतान दर्ज हुआ",
        amountPrefix = "राशि",
        datePrefix = "तारीख",
        statusGenerated = "तैयार",
        statusPartiallyPaid = "आंशिक भुगतान",
        statusPaid = "भुगतान हुआ",
        statusVoid = "रद्द",
        kindRegular = "नियमित",
        kindSupplementary = "पूरक",
        methodBankTransfer = "बैंक ट्रांसफ़र",
    ),
    part8 = PayrollStringsPart8(
        methodUpi = "यूपीआई",
        methodCheque = "चेक",
        methodCash = "नकद",
        methodOther = "अन्य",
        fieldRole = "भूमिका",
        fieldRoleChoice = "भूमिका (ADMIN, SUPERVISOR, EMPLOYEE, VIEWER)",
        fieldEmail = "ईमेल",
        fieldJoinedOn = "जॉइनिंग तिथि (YYYY-MM-DD)",
        fieldAddress = "पता",
        fieldClientName = "ग्राहक का नाम",
        fieldAddressLine = "पता पंक्ति",
        fieldCity = "शहर",
        fieldState = "राज्य",
        fieldStateCode = "राज्य कोड",
        fieldPinCode = "PIN कोड",
        fieldCountry = "देश",
        fieldGstin = "GSTIN",
        fieldContactName = "संपर्क नाम",
        fieldContactMobile = "संपर्क मोबाइल",
        fieldKind = "प्रकार (CLIENT या INTERNAL)",
        fieldClientId = "ग्राहक आईडी (CLIENT के लिए आवश्यक)",
        fieldProjectName = "प्रोजेक्ट नाम",
        fieldStartDate = "प्रारंभ तिथि (YYYY-MM-DD)",
        fieldEndDate = "समाप्ति तिथि (YYYY-MM-DD)",
        fieldSiteAddress = "साइट पता",
        fieldSiteCity = "साइट शहर",
        fieldSiteState = "साइट राज्य",
        fieldSiteStateCode = "साइट राज्य कोड",
        fieldSitePinCode = "साइट PIN कोड",
        fieldRoleCode = "भूमिका कोड",
        fieldRoleName = "भूमिका नाम",
        fieldBillRate = "बिल दर (₹ प्रति माह)",
        fieldCostRate = "लागत दर (₹ प्रति माह)",
        fieldNightAllowance = "रात्रि भत्ता (₹)",
        fieldOtherAllowance = "अन्य भत्ता (₹)",
        fieldEmployee = "कर्मचारी",
        fieldJobRole = "कार्य भूमिका",
        fieldSupervisor = "सुपरवाइज़र",
        fieldWeeklyOffDays = "साप्ताहिक अवकाश दिन (1-7, अल्पविराम से)",
        deleteTestOnlyNote = "हटाना केवल परीक्षण उपयोगकर्ताओं के लिए उपलब्ध है।",
        importPreviewSummaryPrefix = "बनाएँ",
        importPreviewUpdatePrefix = "अपडेट",
        importPreviewSkipPrefix = "छोड़ें",
        importFieldRole = "भूमिका",
        nightShiftTag = "रात्रि शिफ्ट",
        paidDayTag = "भुगतान दिन",
        notPaidDayTag = "भुगतान नहीं",
        billableTag = "बिल योग्य",
        notBillableTag = "बिल अयोग्य",
        noLeaveTypesLoaded = "कोई छुट्टी प्रकार लोड नहीं हुआ। कनेक्शन जाँचें और फिर लोड करें।",
        attachReceiptHint = "जमा करने से पहले रसीद की फ़ोटो या फ़ाइल संलग्न करें।",
        weekOfPrefix = "सप्ताह",
        versionPrefix = "संस्करण",
        timesheetLocked = "इस टाइमशीट को अब संपादित नहीं किया जा सकता।",
        mondayHint = "सप्ताह के सात दिन लोड करने के लिए सोमवार की तारीख दर्ज करें।",
        roleOrgUnavailable = "भूमिका और संगठन उपलब्ध नहीं",
        profileApprovalNote = "प्रोफ़ाइल परिवर्तन स्वीकृति के लिए जमा किए जाते हैं। स्वीकृति तक कुछ नहीं बदलता।",
        stepUpProfileNote = "मोबाइल, बैंक और आईडी परिवर्तनों के लिए जमा करने से पहले स्टेप-अप सत्यापन आवश्यक है।",
        noMessagesYet = "अभी कोई संदेश नहीं है।",
        userFallback = "उपयोगकर्ता",
        receiptReadError = "चुनी गई रसीद पढ़ी नहीं जा सकी। 10 MB तक की JPEG, PNG, WebP या PDF चुनें।",
        captureReadError = "खींची गई फ़ोटो संसाधित नहीं हो सकी। इसके बजाय फ़ाइल चुनें।",
    ),
)
val LocalPayrollStrings = staticCompositionLocalOf { EnglishStrings }
val LocalAppLanguage = staticCompositionLocalOf { AppLanguage.EN }

fun payrollStrings(language: AppLanguage): PayrollStrings = when (language) {
    AppLanguage.EN -> EnglishStrings
    AppLanguage.HI -> HindiStrings
}

@Composable
fun ProvidePayrollLanguage(
    language: AppLanguage,
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalAppLanguage provides language,
        LocalPayrollStrings provides payrollStrings(language),
        content = content,
    )
}

data class NotificationDisplay(
    val title: String,
    val body: String,
)

fun notificationDisplay(
    type: String,
    strings: PayrollStrings,
): NotificationDisplay {
    val (title, body) = strings.notificationCopy(type)
    return NotificationDisplay(title = title, body = body)
}

fun PayrollStrings.notificationCopy(type: String): Pair<String, String> = when (type.uppercase()) {
    "REQUEST_SUBMITTED" -> notificationRequestSubmittedTitle to notificationRequestSubmittedBody
    "REQUEST_DECIDED", "REQUEST_APPROVED", "REQUEST_REJECTED", "REQUEST_RETURNED" ->
        notificationRequestDecidedTitle to notificationRequestDecidedBody
    "PAYSLIP_READY" -> notificationPayslipReadyTitle to notificationPayslipReadyBody
    "QUERY_REPLY", "PAY_QUERY_REPLY", "REQUEST_COMMENT" ->
        notificationQueryReplyTitle to notificationQueryReplyBody
    "INVOICE_GENERATED" -> notificationInvoiceGeneratedTitle to notificationInvoiceGeneratedBody
    "INVOICE_PAID", "PAYMENT_RECORDED" -> notificationInvoicePaidTitle to notificationInvoicePaidBody
    "ATTENDANCE_REMINDER" -> notificationAttendanceReminderTitle to notificationAttendanceReminderBody
    "SECURITY", "ACCOUNT_SECURITY" -> notificationSecurityTitle to notificationSecurityBody
    "MONEY_MOVEMENT", "PAYMENT", "ADVANCE" -> notificationMoneyTitle to notificationMoneyBody
    else -> notificationGenericTitle to notificationGenericBody
}
