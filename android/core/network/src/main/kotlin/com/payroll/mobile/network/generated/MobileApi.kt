package com.payroll.mobile.network.generated

import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface MobileApi {
    @GET("app/config")
    suspend fun getAppConfig(): Response<ApiEnvelope<AppConfig>>

    @POST("auth/login")
    suspend fun login(@Body body: LoginReq): Response<ApiEnvelope<Tokens>>

    @POST("auth/refresh")
    suspend fun refresh(@Body body: RefreshReq): Response<ApiEnvelope<Tokens>>

    @POST("auth/logout")
    suspend fun logout(): Response<ApiEnvelope<Ok>>

    @GET("me")
    suspend fun getMe(): Response<ApiEnvelope<Me>>

    @GET("me/capabilities")
    suspend fun getCapabilities(): Response<ApiEnvelope<Capabilities>>

    @POST("me/device-keys")
    suspend fun registerDeviceKey(@Body body: DeviceKeyReq): Response<ApiEnvelope<Ok>>

    @POST("me/step-up/pin")
    suspend fun setPin(@Body body: PinReq): Response<ApiEnvelope<Ok>>

    @POST("me/step-up/challenge")
    suspend fun stepUpChallenge(@Body body: ChallengeReq): Response<ApiEnvelope<Challenge>>

    @POST("me/step-up/verify")
    suspend fun stepUpVerify(@Body body: VerifyReq): Response<ApiEnvelope<Grant>>

    @GET("projects")
    suspend fun listProjects(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Project>>>

    @GET("attendance/roster")
    suspend fun getRoster(@Query("projectId") projectId: String, @Query("date") date: String): Response<ApiEnvelope<Roster>>

    @POST("attendance/batches")
    suspend fun markAttendance(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: BatchReq, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String? = null): Response<ApiEnvelope<BatchResult>>

    @GET("overview")
    suspend fun getOverview(): Response<ApiEnvelope<Overview>>

    @GET("attendance/report")
    suspend fun getAttendanceReport(@Query("month") month: String, @Query("projectId") projectId: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<ReportRow>>>

    @POST("attendance/report/export")
    suspend fun exportAttendance(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: ExportReq): Response<ApiEnvelope<FileRef>>

    @GET("attendance/days/{id}/history")
    suspend fun getDayHistory(@Path("id") id: String, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Change>>>

    @PATCH("attendance/days/{id}")
    suspend fun correctDay(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: CorrectReq, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String? = null): Response<ApiEnvelope<CorrectResult>>

    @GET("people")
    suspend fun listPeople(@Query("q") q: String? = null, @Query("status") status: String? = null, @Query("role") role: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Person>>>

    @POST("people")
    suspend fun createPerson(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: PersonReq): Response<ApiEnvelope<Person>>

    @GET("people/{id}")
    suspend fun getPerson(@Path("id") id: String): Response<ApiEnvelope<Person>>

    @PATCH("people/{id}")
    suspend fun updatePerson(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: PersonPatch): Response<ApiEnvelope<Person>>

    @DELETE("people/{id}")
    suspend fun deleteTestPerson(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String): Response<ApiEnvelope<Ok>>

    @POST("people/{id}/archive")
    suspend fun archivePerson(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: ReasonReq): Response<ApiEnvelope<Person>>

    @POST("files/upload-url")
    suspend fun createUpload(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: UploadReq): Response<ApiEnvelope<Upload>>

    @POST("files/{id}/finalize")
    suspend fun finalizeUpload(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: FinalizeReq): Response<ApiEnvelope<FileRef>>

    @POST("people/import/preview")
    suspend fun previewImport(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: ImportUpload): Response<ApiEnvelope<ImportPreview>>

    @POST("people/import/{batchId}/commit")
    suspend fun commitImport(@Path("batchId") batchId: String, @Header("Idempotency-Key") Idempotency_Key: String): Response<ApiEnvelope<ImportPreview>>

    @GET("clients")
    suspend fun listClients(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Client>>>

    @POST("clients")
    suspend fun createClient(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: Client): Response<ApiEnvelope<Client>>

    @PATCH("clients/{id}")
    suspend fun updateClient(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: Client): Response<ApiEnvelope<Client>>

    @POST("projects")
    suspend fun createProject(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: Project): Response<ApiEnvelope<Project>>

    @PATCH("projects/{id}")
    suspend fun updateProject(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: Project): Response<ApiEnvelope<Project>>

    @GET("roles")
    suspend fun listJobRoles(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<JobRole>>>

    @POST("roles")
    suspend fun createJobRole(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: JobRole): Response<ApiEnvelope<JobRole>>

    @PATCH("roles/{id}")
    suspend fun updateJobRole(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: JobRole): Response<ApiEnvelope<JobRole>>

    @GET("placements")
    suspend fun listPlacements(@Query("projectId") projectId: String? = null, @Query("employeeId") employeeId: String? = null, @Query("date") date: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Placement>>>

    @POST("placements")
    suspend fun createPlacement(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: Placement): Response<ApiEnvelope<Placement>>

    @PATCH("placements/{id}")
    suspend fun updatePlacement(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: Placement): Response<ApiEnvelope<Placement>>

    @GET("payroll/summary")
    suspend fun getPayrollSummary(@Query("month") month: String, @Query("projectId") projectId: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<PayLine>>>

    @GET("payroll/runs")
    suspend fun listPayRuns(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<PayRun>>>

    @POST("payroll/runs")
    suspend fun draftPayRun(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: PayRunReq): Response<ApiEnvelope<PayRun>>

    @GET("payroll/runs/{id}")
    suspend fun getPayRun(@Path("id") id: String): Response<ApiEnvelope<PayRun>>

    @POST("payroll/runs/{id}/lock")
    suspend fun lockPayRun(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: LockReq): Response<ApiEnvelope<PayRun>>

    @POST("payroll/runs/{id}/void")
    suspend fun voidPayRun(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: ReasonReq): Response<ApiEnvelope<PayRun>>

    @POST("payroll/lines/{id}/pay")
    suspend fun payLine(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: MoneyOutReq): Response<ApiEnvelope<PayLine>>

    @POST("payroll/lines/{id}/reverse")
    suspend fun reversePayLine(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: ReasonReq): Response<ApiEnvelope<PayLine>>

    @GET("payroll/adjustments")
    suspend fun listAdjustments(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Adjustment>>>

    @POST("payroll/adjustments")
    suspend fun createAdjustment(@Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: Adjustment): Response<ApiEnvelope<Adjustment>>

    @GET("me/payslips")
    suspend fun listMyPayslips(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<PayLine>>>

    @GET("me/payslips/{id}")
    suspend fun getMyPayslip(@Path("id") id: String): Response<ApiEnvelope<PayLine>>

    @GET("advances")
    suspend fun listAdvances(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Advance>>>

    @POST("advances")
    suspend fun giveAdvance(@Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: AdvanceReq): Response<ApiEnvelope<List<Advance>>>

    @POST("advances/{id}/adjustments")
    suspend fun adjustAdvance(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: AdvanceAdjustReq): Response<ApiEnvelope<Advance>>

    @GET("me/advances")
    suspend fun listMyAdvances(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Advance>>>

    @POST("people/{id}/exit")
    suspend fun exitPerson(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: ExitReq): Response<ApiEnvelope<Settlement>>

    @GET("settlements/{id}")
    suspend fun getSettlement(@Path("id") id: String): Response<ApiEnvelope<Settlement>>

    @POST("settlements/{id}/finalise")
    suspend fun finaliseSettlement(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: ReasonReq): Response<ApiEnvelope<Settlement>>

    @POST("settlements/{id}/pay")
    suspend fun paySettlement(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: MoneyOutReq): Response<ApiEnvelope<Settlement>>

    @GET("invoices/preview")
    suspend fun previewInvoice(@Query("projectId") projectId: String, @Query("month") month: String, @Query("kind") kind: String): Response<ApiEnvelope<Invoice>>

    @POST("invoices")
    suspend fun createInvoice(@Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: InvoiceReq): Response<ApiEnvelope<Invoice>>

    @GET("invoices")
    suspend fun listInvoices(@Query("status") status: String? = null, @Query("clientId") clientId: String? = null, @Query("projectId") projectId: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Invoice>>>

    @GET("invoices/{id}")
    suspend fun getInvoice(@Path("id") id: String): Response<ApiEnvelope<Invoice>>

    @GET("invoices/{id}/payments")
    suspend fun listPayments(@Path("id") id: String, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Payment>>>

    @POST("invoices/{id}/payments")
    suspend fun recordPayment(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String, @Body body: PaymentReq): Response<ApiEnvelope<Payment>>

    @POST("files/{id}/download-url")
    suspend fun createDownload(@Path("id") id: String): Response<ApiEnvelope<Download>>

    @GET("me/attendance")
    suspend fun getMyAttendance(@Query("month") month: String, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<AttendanceDay>>>

    @POST("timesheets")
    suspend fun saveTimesheet(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: Timesheet): Response<ApiEnvelope<Timesheet>>

    @GET("timesheets/{id}")
    suspend fun getTimesheet(@Path("id") id: String): Response<ApiEnvelope<Timesheet>>

    @GET("requests")
    suspend fun listRequests(@Query("status") status: String? = null, @Query("type") type: String? = null, @Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Request>>>

    @POST("requests")
    suspend fun createRequest(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: RequestReq, @Header("X-Step-Up-Grant") X_Step_Up_Grant: String? = null): Response<ApiEnvelope<Request>>

    @GET("requests/{id}")
    suspend fun getRequest(@Path("id") id: String): Response<ApiEnvelope<Request>>

    @POST("requests/{id}/messages")
    suspend fun addMessage(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: Message): Response<ApiEnvelope<Request>>

    @POST("requests/{id}/decision")
    suspend fun decideRequest(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: DecisionReq): Response<ApiEnvelope<Request>>

    @POST("requests/{id}/cancel")
    suspend fun cancelRequest(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: ReasonReq): Response<ApiEnvelope<Request>>

    @GET("me/leave/balances")
    suspend fun getLeaveBalances(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<LeaveBalance>>>

    @GET("leave-types")
    suspend fun listLeaveTypes(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<LeaveType>>>

    @GET("activity")
    suspend fun listActivity(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Activity>>>

    @POST("activity/{id}/comments")
    suspend fun commentActivity(@Path("id") id: String, @Header("Idempotency-Key") Idempotency_Key: String, @Body body: CommentReq): Response<ApiEnvelope<Ok>>

    @GET("notifications")
    suspend fun listNotifications(@Query("cursor") cursor: String? = null, @Query("limit") limit: Int? = null): Response<ApiEnvelope<List<Notification>>>

    @POST("notifications/{id}/read")
    suspend fun readNotification(@Path("id") id: String): Response<ApiEnvelope<Ok>>

    @POST("notifications/read-all")
    suspend fun readAllNotifications(): Response<ApiEnvelope<Ok>>

    @POST("devices/push-token")
    suspend fun putPushToken(@Body body: PushReq): Response<ApiEnvelope<Ok>>

    @DELETE("devices/push-token")
    suspend fun deletePushToken(): Response<ApiEnvelope<Ok>>

    @PATCH("me/preferences")
    suspend fun updatePreferences(@Header("Idempotency-Key") Idempotency_Key: String, @Body body: Prefs): Response<ApiEnvelope<Prefs>>

    @POST("me/password")
    suspend fun changePassword(@Body body: PasswordReq): Response<ApiEnvelope<Ok>>

    @GET("organization")
    suspend fun getOrganization(): Response<ApiEnvelope<Org>>

}
