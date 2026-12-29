package com.payroll.mobile.feature.attendance

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

interface AttendanceSyncScheduler {
    fun schedule(ownerUserId: String)
    fun cancel(ownerUserId: String)
}

interface AttendanceSyncHost {
    suspend fun syncPendingAttendance(ownerUserId: String): AttendanceSyncOutcome
}

class WorkManagerAttendanceScheduler(
    private val context: Context,
) : AttendanceSyncScheduler {
    override fun schedule(ownerUserId: String) {
        val request = OneTimeWorkRequestBuilder<AttendanceSyncWorker>()
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build(),
            )
            .setBackoffCriteria(
                BackoffPolicy.EXPONENTIAL,
                30,
                TimeUnit.SECONDS,
            )
            .setInputData(workDataOf(AttendanceSyncWorker.KEY_OWNER_USER_ID to ownerUserId))
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            workName(ownerUserId),
            ExistingWorkPolicy.KEEP,
            request,
        )
    }

    override fun cancel(ownerUserId: String) {
        WorkManager.getInstance(context).cancelUniqueWork(workName(ownerUserId))
    }

    private fun workName(ownerUserId: String): String = "attendance-sync-$ownerUserId"
}

class AttendanceSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val ownerUserId = inputData.getString(KEY_OWNER_USER_ID) ?: return Result.failure()
        val host = applicationContext as? AttendanceSyncHost ?: return Result.failure()
        return when (host.syncPendingAttendance(ownerUserId)) {
            is AttendanceSyncOutcome.Synced,
            AttendanceSyncOutcome.NothingPending,
            -> Result.success()
            is AttendanceSyncOutcome.Retry -> Result.retry()
        }
    }

    companion object {
        const val KEY_OWNER_USER_ID = "ownerUserId"
    }
}
