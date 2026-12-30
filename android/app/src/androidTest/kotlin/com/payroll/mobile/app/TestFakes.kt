package com.payroll.mobile.app

import com.payroll.mobile.feature.billing.BillingRemote
import com.payroll.mobile.feature.billing.ClientOption
import com.payroll.mobile.feature.billing.DownloadTicket
import com.payroll.mobile.feature.billing.InvoiceView
import com.payroll.mobile.feature.billing.PaymentView
import com.payroll.mobile.feature.billing.ProjectOption
import com.payroll.mobile.feature.payroll.AdjustmentView
import com.payroll.mobile.feature.payroll.AdvanceView
import com.payroll.mobile.feature.payroll.ExitInput
import com.payroll.mobile.feature.payroll.GiveAdvanceInput
import com.payroll.mobile.feature.payroll.PayLineView
import com.payroll.mobile.feature.payroll.PayRunView
import com.payroll.mobile.feature.payroll.PayrollRemote
import com.payroll.mobile.feature.payroll.SettlementView
import com.payroll.mobile.feature.selfservice.AttendanceDayView
import com.payroll.mobile.feature.selfservice.DecisionInput
import com.payroll.mobile.feature.selfservice.DownloadTicket as SelfServiceDownloadTicket
import com.payroll.mobile.feature.selfservice.LeaveBalanceView
import com.payroll.mobile.feature.selfservice.LeaveTypeView
import com.payroll.mobile.feature.selfservice.RequestCreateInput
import com.payroll.mobile.feature.selfservice.RequestView
import com.payroll.mobile.feature.selfservice.SelfServiceRemote
import com.payroll.mobile.feature.selfservice.TimesheetInput
import com.payroll.mobile.feature.selfservice.TimesheetView
import com.payroll.mobile.feature.selfservice.UploadTicket

private fun unused(): Nothing = error("Not used by offline UI fixture.")

class UnusedBillingRemote : BillingRemote {
    override suspend fun listProjects(): List<ProjectOption> = unused()
    override suspend fun listClients(): List<ClientOption> = unused()
    override suspend fun previewInvoice(
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView = unused()

    override suspend fun createInvoice(
        idempotencyKey: String,
        grant: String,
        projectId: String,
        month: String,
        kind: String,
    ): InvoiceView = unused()

    override suspend fun listInvoices(
        status: String?,
        clientId: String?,
        projectId: String?,
        cursor: String?,
        limit: Int?,
    ): List<InvoiceView> = unused()

    override suspend fun getInvoice(id: String): InvoiceView = unused()
    override suspend fun listPayments(
        invoiceId: String,
        cursor: String?,
        limit: Int?,
    ): List<PaymentView> = unused()

    override suspend fun recordPayment(
        idempotencyKey: String,
        invoiceId: String,
        grant: String,
        amountPaise: Long,
        receivedOn: String,
        method: String,
        reference: String?,
    ): PaymentView = unused()

    override suspend fun createDownload(fileId: String): DownloadTicket = unused()
    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String = unused()
}

class UnusedPayrollRemote : PayrollRemote {
    override suspend fun getPayrollSummary(
        month: String,
        projectId: String?,
    ): List<PayLineView> = unused()

    override suspend fun listPayRuns(): List<PayRunView> = unused()
    override suspend fun draftPayRun(
        idempotencyKey: String,
        periodStart: String,
        periodEnd: String,
    ): PayRunView = unused()

    override suspend fun getPayRun(id: String): PayRunView = unused()
    override suspend fun lockPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        version: Int,
        acknowledgeUnmarked: Boolean,
    ): PayRunView = unused()

    override suspend fun voidPayRun(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayRunView = unused()

    override suspend fun payLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): PayLineView = unused()

    override suspend fun reversePayLine(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): PayLineView = unused()

    override suspend fun listAdjustments(): List<AdjustmentView> = unused()
    override suspend fun createAdjustment(
        idempotencyKey: String,
        grant: String,
        employeeId: String,
        amountPaise: Long,
        reason: String,
    ): AdjustmentView = unused()

    override suspend fun listMyPayslips(): List<PayLineView> = unused()
    override suspend fun getMyPayslip(id: String): PayLineView = unused()
    override suspend fun listAdvances(): List<AdvanceView> = unused()
    override suspend fun giveAdvance(
        idempotencyKey: String,
        grant: String,
        input: GiveAdvanceInput,
    ): List<AdvanceView> = unused()

    override suspend fun adjustAdvance(
        idempotencyKey: String,
        id: String,
        grant: String,
        deltaPaise: Long,
        note: String,
    ): AdvanceView = unused()

    override suspend fun listMyAdvances(): List<AdvanceView> = unused()
    override suspend fun exitPerson(
        idempotencyKey: String,
        grant: String,
        id: String,
        input: ExitInput,
    ): SettlementView = unused()

    override suspend fun getSettlement(id: String): SettlementView = unused()
    override suspend fun finaliseSettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        reason: String,
        version: Int,
    ): SettlementView = unused()

    override suspend fun paySettlement(
        idempotencyKey: String,
        id: String,
        grant: String,
        paidOn: String,
        reference: String,
        version: Int,
    ): SettlementView = unused()

    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String = unused()
}

class UnusedSelfServiceRemote : SelfServiceRemote {
    override suspend fun listMyAttendance(
        month: String,
        cursor: String?,
        limit: Int?,
    ): List<AttendanceDayView> = unused()

    override suspend fun listLeaveTypes(
        cursor: String?,
        limit: Int?,
    ): List<LeaveTypeView> = unused()

    override suspend fun getLeaveBalances(
        cursor: String?,
        limit: Int?,
    ): List<LeaveBalanceView> = unused()

    override suspend fun listRequests(
        status: String?,
        type: String?,
        cursor: String?,
        limit: Int?,
    ): List<RequestView> = unused()

    override suspend fun createRequest(
        idempotencyKey: String,
        grant: String?,
        input: RequestCreateInput,
    ): RequestView = unused()

    override suspend fun getRequest(id: String): RequestView = unused()
    override suspend fun addMessage(
        idempotencyKey: String,
        id: String,
        body: String,
    ): RequestView = unused()

    override suspend fun decideRequest(
        idempotencyKey: String,
        id: String,
        input: DecisionInput,
    ): RequestView = unused()

    override suspend fun cancelRequest(
        idempotencyKey: String,
        id: String,
        reason: String,
        version: Int,
    ): RequestView = unused()

    override suspend fun saveTimesheet(
        idempotencyKey: String,
        input: TimesheetInput,
    ): TimesheetView = unused()

    override suspend fun getTimesheet(id: String): TimesheetView = unused()
    override suspend fun createUpload(
        idempotencyKey: String,
        kind: String,
        fileName: String,
        contentType: String,
        sizeBytes: Long,
    ): UploadTicket = unused()

    override suspend fun uploadSignedUrl(
        url: String,
        contentType: String,
        bytes: ByteArray,
    ) {
    }

    override suspend fun finalizeUpload(
        idempotencyKey: String,
        fileId: String,
        sha256: String,
    ): String = unused()

    override suspend fun createDownload(fileId: String): SelfServiceDownloadTicket = unused()
    override suspend fun verifyStepUp(
        action: String,
        resourceId: String?,
        pin: String,
    ): String = unused()
}
