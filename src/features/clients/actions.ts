"use server";

import { revalidatePath } from "next/cache";

import { createClientSchema, type CreateClientInput } from "@/features/clients/schemas";
import { createClient } from "@/features/clients/service";

export async function createClientAction(_prevState: unknown, formData: FormData) {
  const raw = Object.fromEntries(formData.entries());

  const parsed = createClientSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      success: false,
      error: "Please fix the highlighted fields and try again.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    await createClient(parsed.data as CreateClientInput);
    revalidatePath("/dashboard/clients");
    return {
      success: true,
      error: "",
    };
  } catch (error) {
    console.error("Failed to create client", error);
    return {
      success: false,
      error: "Unable to save the client right now. Please try again.",
    };
  }
}
