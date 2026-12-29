package com.payroll.mobile.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.payroll.mobile.designsystem.AppLanguage
import com.payroll.mobile.designsystem.notificationDisplay
import com.payroll.mobile.designsystem.payrollStrings
import com.payroll.mobile.feature.settings.SettingsRepository

object PushNotifications {
    const val CHANNEL_ID = "payroll_updates"
    const val EXTRA_DEEP_LINK = "com.payroll.mobile.app.DEEP_LINK"
    private const val NOTIFICATION_ID = 8108

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.notification_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = context.getString(R.string.notification_channel_description)
        }
        manager.createNotificationChannel(channel)
    }

    fun show(context: Context, type: String, deepLink: String) {
        ensureChannel(context)
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val app = context.applicationContext as? PayrollApplication ?: return
        val language = AppLanguage.fromCode(
            app.settingsStore.getString(SettingsRepository.KEY_LANGUAGE),
        )
        val display = notificationDisplay(type, payrollStrings(language))
        val genericTitle = context.getString(R.string.notification_generic_title)
        val genericBody = context.getString(R.string.notification_generic_body)
        val safeLink = deepLink
            .trim()
            .takeIf { it.startsWith("/") && !it.startsWith("//") && it.length <= 200 }
            .orEmpty()
        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_DEEP_LINK, safeLink)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            safeLink.hashCode(),
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val publicVersion = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(genericTitle)
            .setContentText(genericBody)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(display.title)
            .setContentText(display.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(display.body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .build()
        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
    }
}
