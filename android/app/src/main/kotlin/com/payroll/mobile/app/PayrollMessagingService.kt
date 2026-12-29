package com.payroll.mobile.app

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class PayrollMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val app = application as? PayrollApplication ?: return
        if (token.isNotBlank()) {
            app.onPushTokenRefreshed(token)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val type = message.data["type"].orEmpty()
        val deepLink = message.data["deepLink"].orEmpty()
        PushNotifications.show(this, type, deepLink)
    }
}
