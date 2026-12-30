package com.payroll.mobile.feature.chat

import com.payroll.mobile.network.ApiClient
import com.payroll.mobile.network.generated.Capabilities
import com.payroll.mobile.network.generated.Challenge
import com.payroll.mobile.network.generated.ChallengeReq
import com.payroll.mobile.network.generated.DeviceKeyReq
import com.payroll.mobile.network.generated.Grant
import com.payroll.mobile.network.generated.PinReq
import com.payroll.mobile.network.generated.VerifyReq

class ChatRepository(
    private val apiClient: ApiClient,
) {
    suspend fun capabilities(): Capabilities =
        apiClient.execute { getCapabilities() }

    suspend fun registerDeviceKey(
        publicKey: String,
        algorithm: String = "ES256",
    ) {
        apiClient.execute {
            registerDeviceKey(DeviceKeyReq(publicKey = publicKey, algorithm = algorithm))
        }
    }

    suspend fun setPin(password: String, pin: String) {
        apiClient.execute { setPin(PinReq(password = password, pin = pin)) }
    }

    suspend fun challenge(action: String, resourceId: String?): Challenge =
        apiClient.execute {
            stepUpChallenge(ChallengeReq(action = action, resourceId = resourceId))
        }

    suspend fun verifyPin(action: String, resourceId: String?, pin: String): Grant =
        apiClient.execute {
            stepUpVerify(
                VerifyReq(
                    action = action,
                    resourceId = resourceId,
                    pin = pin,
                ),
            )
        }

    suspend fun verifyBiometric(
        action: String,
        resourceId: String?,
        challengeId: String,
        signature: String,
    ): Grant =
        apiClient.execute {
            stepUpVerify(
                VerifyReq(
                    action = action,
                    resourceId = resourceId,
                    challengeId = challengeId,
                    signature = signature,
                ),
            )
        }
}

class NetworkStepUpGateway(
    private val repository: ChatRepository,
) : StepUpGateway {
    override suspend fun verifyPin(
        action: String,
        resourceId: String?,
        pin: String,
    ): Grant = repository.verifyPin(action, resourceId, pin)
}
