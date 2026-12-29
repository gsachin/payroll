package com.payroll.mobile.app

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.payroll.mobile.feature.activity.PushTokenProvider
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

class FcmPushTokenProvider(
    private val context: Context,
) : PushTokenProvider {
    private fun isConfigured(): Boolean =
        FirebaseApp.getApps(context.applicationContext).isNotEmpty()

    override suspend fun currentToken(): String? {
        if (!isConfigured()) return null
        return suspendCancellableCoroutine { continuation ->
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (!continuation.isActive) return@addOnCompleteListener
                val token = if (task.isSuccessful) {
                    task.result?.trim()?.takeIf { it.isNotEmpty() }
                } else {
                    null
                }
                continuation.resume(token)
            }
        }
    }

    override suspend fun deleteToken() {
        if (!isConfigured()) return
        suspendCancellableCoroutine { continuation ->
            FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener {
                if (continuation.isActive) {
                    continuation.resume(Unit)
                }
            }
        }
    }
}
