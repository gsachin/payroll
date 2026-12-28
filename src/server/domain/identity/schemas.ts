import { z } from "zod";

export const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
  deviceId: z.string().min(1),
  deviceName: z.string().min(1).optional(),
  sharedDevice: z.boolean(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
  deviceId: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().min(1),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(1),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(1),
});

export const preferencesSchema = z.object({
  locale: z.enum(["en", "hi"]).optional(),
  notificationPrefs: z.record(z.string(), z.unknown()).optional(),
});

export const deviceKeySchema = z.object({
  publicKey: z.string().min(1),
  algorithm: z.literal("ES256"),
});

export const pinSchema = z.object({
  password: z.string().min(1),
  pin: z.string().min(1),
});

export const challengeSchema = z.object({
  action: z.string().min(1),
  resourceId: z.string().min(1).optional(),
});

export const verifySchema = z
  .object({
    action: z.string().min(1),
    resourceId: z.string().min(1).optional(),
    pin: z.string().min(1).optional(),
    challengeId: z.string().uuid().optional(),
    signature: z.string().min(1).optional(),
  })
  .superRefine((value, context) => {
    const hasPin = value.pin !== undefined;
    const hasChallengeId = value.challengeId !== undefined;
    const hasSignature = value.signature !== undefined;
    if (hasPin && (hasChallengeId || hasSignature)) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: "Provide either pin or a biometric signature, not both.",
      });
      return;
    }
    if (!hasPin && (!hasChallengeId || !hasSignature)) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: "Provide a PIN or challengeId with signature.",
      });
    }
  });

export const resetPinParamsSchema = z.object({
  id: z.string().uuid(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type PreferencesInput = z.infer<typeof preferencesSchema>;
export type DeviceKeyInput = z.infer<typeof deviceKeySchema>;
export type PinInput = z.infer<typeof pinSchema>;
export type ChallengeInput = z.infer<typeof challengeSchema>;
export type VerifyInput = z.infer<typeof verifySchema>;
export type ResetPinParams = z.infer<typeof resetPinParamsSchema>;
