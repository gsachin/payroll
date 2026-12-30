package com.payroll.mobile.feature.chat

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.payroll.mobile.network.generated.Grant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.PublicKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Raised when biometric step-up cannot complete. The caller keeps the PIN
 * fallback available and shows a message instead of locking the account.
 */
class BiometricStepUpUnavailable(message: String) : Exception(message)

/**
 * Real Android Keystore ES256 biometric step-up:
 * 1. ensures a user-auth EC key exists in Android Keystore,
 * 2. registers its SPKI public key through POST /me/device-keys,
 * 3. requests a server challenge bound to action + resource,
 * 4. signs `${challengeId}.${nonce}.${action}.${resourceId ?: ""}` only
 *    after BiometricPrompt authorises the private key,
 * 5. verifies the signature through POST /me/step-up/verify.
 */
class AndroidBiometricStepUpGateway(
    private val activity: FragmentActivity,
    private val repository: ChatRepository,
    private val alias: String = STEP_UP_KEY_ALIAS,
) : BiometricStepUpGateway {
    override suspend fun verifyBiometric(action: String, resourceId: String?): Grant {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            throw BiometricStepUpUnavailable(
                "Biometric is not available on this Android version. Use your PIN instead.",
            )
        }
        val manager = BiometricManager.from(activity)
        val canAuthenticate = manager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG,
        )
        if (canAuthenticate != BiometricManager.BIOMETRIC_SUCCESS) {
            throw BiometricStepUpUnavailable(
                "Biometric is not available. Use your PIN instead.",
            )
        }
        val key = withContext(Dispatchers.IO) { ensureKeyPair() }
        val publicKey = Base64.encodeToString(key.publicKey.encoded, Base64.NO_WRAP)
        repository.registerDeviceKey(publicKey, ALGORITHM)
        val challenge = repository.challenge(action, resourceId)
        val payload = "${challenge.challengeId}.${challenge.nonce}.$action.${resourceId ?: ""}"
        val rawSignature = signWithBiometric(key.privateKey, payload)
        val signature = Base64.encodeToString(rawSignature, Base64.NO_WRAP)
        return repository.verifyBiometric(
            action = action,
            resourceId = resourceId,
            challengeId = challenge.challengeId,
            signature = signature,
        )
    }

    private data class StepUpKeyPair(
        val publicKey: PublicKey,
        val privateKey: PrivateKey,
    )

    private fun ensureKeyPair(): StepUpKeyPair {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getEntry(alias, null) as? KeyStore.PrivateKeyEntry
        if (existing != null) {
            return StepUpKeyPair(existing.certificate.publicKey, existing.privateKey)
        }
        val generator = KeyPairGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_EC,
            ANDROID_KEYSTORE,
        )
        val builder = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(
                0,
                KeyProperties.AUTH_BIOMETRIC_STRONG,
            )
        } else {
            builder.setUserAuthenticationValidityDurationSeconds(-1)
        }
        generator.initialize(builder.build())
        val pair = generator.generateKeyPair()
        return StepUpKeyPair(pair.public, pair.private)
    }

    private suspend fun signWithBiometric(
        privateKey: PrivateKey,
        payload: String,
    ): ByteArray = suspendCancellableCoroutine { continuation ->
        if (!continuation.isActive) return@suspendCancellableCoroutine
        try {
            val signature = Signature.getInstance("SHA256withECDSA")
            signature.initSign(privateKey)
            val prompt = BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(
                        result: BiometricPrompt.AuthenticationResult,
                    ) {
                        try {
                            val signer = result.cryptoObject?.signature ?: signature
                            signer.update(payload.toByteArray(Charsets.UTF_8))
                            val signed = signer.sign()
                            if (continuation.isActive) continuation.resume(signed)
                        } catch (_: Exception) {
                            if (continuation.isActive) {
                                continuation.resumeWithException(
                                    BiometricStepUpUnavailable(
                                        "Biometric could not sign the challenge. Use your PIN instead.",
                                    ),
                                )
                            }
                        }
                    }

                    override fun onAuthenticationError(
                        errorCode: Int,
                        errString: CharSequence,
                    ) {
                        if (continuation.isActive) {
                            continuation.resumeWithException(
                                BiometricStepUpUnavailable(
                                    "Biometric was cancelled or is unavailable. Use your PIN instead.",
                                ),
                            )
                        }
                    }

                    override fun onAuthenticationFailed() {
                        // Keep the prompt open so the user can retry or fall back to PIN.
                    }
                },
            )
            val promptInfo = BiometricPrompt.PromptInfo.Builder()
                .setTitle("Confirm your identity")
                .setSubtitle("Use your fingerprint or face to approve this action.")
                .setNegativeButtonText("Use PIN instead")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .build()
            prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(signature))
        } catch (_: Exception) {
            if (continuation.isActive) {
                continuation.resumeWithException(
                    BiometricStepUpUnavailable(
                        "Biometric is not available. Use your PIN instead.",
                    ),
                )
            }
        }
    }

    companion object {
        const val ALGORITHM = "ES256"
        const val STEP_UP_KEY_ALIAS = "payroll_step_up_es256"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    }
}
