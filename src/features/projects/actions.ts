"use server";

import { revalidatePath } from "next/cache";
import { createProjectSchema, type CreateProjectInput } from "@/features/projects/schemas";
import { createProject } from "@/features/projects/service";
import { prisma } from "@/lib/prisma";

async function generateUniqueProjectCode(clientId: string, clientName: string, preferredCode?: string) {
  const trimmedPreferred = preferredCode?.trim();
  if (trimmedPreferred) {
    const existing = await prisma.project.findUnique({ where: { code: trimmedPreferred } });
    if (!existing) return trimmedPreferred;
  }

  const base = (clientName?.slice(0, 3) || "PRJ").toUpperCase();
  let suffix = 1;
  let candidate = `${base}-${String(suffix).padStart(3, "0")}`;

  while (true) {
    const existingProject = await prisma.project.findUnique({ where: { code: candidate } });
    if (!existingProject) return candidate;
    suffix += 1;
    candidate = `${base}-${String(suffix).padStart(3, "0")}`;
  }
}

export async function createProjectAction(_prevState: unknown, formData: FormData) {
  const raw = Object.fromEntries(formData.entries());

  const normalized = {
    ...raw,
    ownerId: raw.ownerId === "" ? undefined : raw.ownerId,
    siteInchargeId: raw.siteInchargeId === "" ? undefined : raw.siteInchargeId,
    accountManagerId: raw.accountManagerId === "" ? undefined : raw.accountManagerId,
  };

  const parsed = createProjectSchema.safeParse(normalized);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((issue) => `${issue.path.join(".") || "field"}: ${issue.message}`).join("; "),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const input = parsed.data as CreateProjectInput;

    if (!input.clientId) {
      return {
        success: false,
        error: "Please select a client before creating the project.",
      };
    }

    const client = await prisma.client.findUnique({ where: { id: input.clientId } });
    if (!client) {
      return {
        success: false,
        error: "Selected client could not be found. Please choose another client.",
      };
    }

    input.code = await generateUniqueProjectCode(input.clientId, client.name, input.code || undefined);

    await createProject(input);
    // Revalidate the client projects page and clients list
    revalidatePath("/dashboard/clients");
    revalidatePath(`/dashboard/clients/${input.clientId}/projects`);
    return {
      success: true,
      error: "",
    };
  } catch (error) {
    console.error("Failed to create project", {
      raw,
      error,
    });

    const message = error instanceof Error ? error.message : "Unable to save the project right now. Please try again.";
    return {
      success: false,
      error: message,
    };
  }
}
