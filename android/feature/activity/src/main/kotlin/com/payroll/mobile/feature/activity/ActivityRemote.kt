package com.payroll.mobile.feature.activity

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.CommentReq
import com.payroll.mobile.network.generated.PushReq

interface ActivityRemote {
    suspend fun listActivity(cursor: String?, limit: Int?): List<ActivityItem>
    suspend fun commentActivity(idempotencyKey: String, id: String, body: String)
    suspend fun listNotifications(cursor: String?, limit: Int?): List<AppNotification>
    suspend fun readNotification(id: String)
    suspend fun readAllNotifications()
    suspend fun putPushToken(token: String)
    suspend fun deletePushToken()
}

class NetworkActivityRemote(
    private val apiClient: ApiClient,
) : ActivityRemote {
    override suspend fun listActivity(cursor: String?, limit: Int?): List<ActivityItem> =
        apiClient.execute {
            listActivity(cursor = cursor, limit = limit)
        }.map { it.toModel() }

    override suspend fun commentActivity(idempotencyKey: String, id: String, body: String) {
        apiClient.execute {
            commentActivity(
                id = id,
                Idempotency_Key = idempotencyKey,
                body = CommentReq(body = body),
            )
        }
    }

    override suspend fun listNotifications(
        cursor: String?,
        limit: Int?,
    ): List<AppNotification> = apiClient.execute {
        listNotifications(cursor = cursor, limit = limit)
    }.map { it.toModel() }

    override suspend fun readNotification(id: String) {
        apiClient.execute { readNotification(id) }
    }

    override suspend fun readAllNotifications() {
        apiClient.execute { readAllNotifications() }
    }

    override suspend fun putPushToken(token: String) {
        apiClient.execute { putPushToken(PushReq(token = token)) }
    }

    override suspend fun deletePushToken() {
        apiClient.execute { deletePushToken() }
    }
}
