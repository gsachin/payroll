import { z } from "zod";

export const UPLOAD_KINDS = ["RECEIPT", "IMPORT", "LOGO"] as const;

export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const MAX_UPLOAD_BYTES: Readonly<Record<UploadKind, number>> = {
  RECEIPT: 10 * 1024 * 1024,
  IMPORT: 10 * 1024 * 1024,
  LOGO: 2 * 1024 * 1024,
};

export const ALLOWED_UPLOAD_CONTENT_TYPES: Readonly<
  Record<UploadKind, readonly string[]>
> = {
  RECEIPT: [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
  ],
  IMPORT: [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/csv",
  ],
  LOGO: ["image/jpeg", "image/png", "image/webp"],
};

export const uploadRequestSchema = z
  .object({
    kind: z.enum(UPLOAD_KINDS),
    fileName: z
      .string()
      .trim()
      .min(1, "fileName is required.")
      .max(255, "fileName must be at most 255 characters.")
      .refine(
        (value) => !/[\\/\u0000-\u001f]/.test(value),
        "fileName must not contain path separators or control characters.",
      ),
    contentType: z.string().trim().min(1, "contentType is required."),
    sizeBytes: z
      .number()
      .int("sizeBytes must be an integer.")
      .min(1, "sizeBytes must be at least 1."),
  })
  .superRefine((value, context) => {
    const allowed = ALLOWED_UPLOAD_CONTENT_TYPES[value.kind];
    if (!allowed.includes(value.contentType)) {
      context.addIssue({
        code: "custom",
        path: ["contentType"],
        message: `contentType is not allowed for ${value.kind}.`,
      });
    }
    if (value.sizeBytes > MAX_UPLOAD_BYTES[value.kind]) {
      context.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: `sizeBytes exceeds the ${value.kind} limit.`,
      });
    }
  });

export const finalizeUploadSchema = z.object({
  sha256: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{64}$/, "sha256 must be a 64-character hex digest.")
    .transform((value) => value.toLowerCase()),
});

export const fileParamsSchema = z.object({
  id: z.string().uuid("id must be a UUID."),
});

export type UploadRequestInput = z.infer<typeof uploadRequestSchema>;
export type FinalizeUploadInput = z.infer<typeof finalizeUploadSchema>;
export type FileParams = z.infer<typeof fileParamsSchema>;
