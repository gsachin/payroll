import { requireCapability } from "../identity/capabilities";
import type { Actor } from "../../platform/auth";
import { writeAuditLog } from "../../platform/audit";
import type { DbClient, TargetPrismaClient } from "../../platform/db";
import { DomainError } from "../../platform/errors";
import type { OrganizationUpdateInput } from "../policy/policySchemas";

export type OrganizationDto = {
  readonly name: string;
  readonly legalName?: string;
  readonly address?: string;
  readonly city?: string;
  readonly state?: string;
  readonly stateCode?: string;
  readonly pinCode?: string;
  readonly gstin?: string;
  readonly version: number;
};

type AnyDb = DbClient | TargetPrismaClient;

type OrganizationRow = {
  id: string;
  name: string;
  legal_name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  state_code: string | null;
  pin_code: string | null;
  gstin: string | null;
  version: number;
};

function toOrganizationDto(row: OrganizationRow): OrganizationDto {
  const dto: Record<string, unknown> = {
    name: row.name,
    version: row.version,
  };
  if (row.legal_name !== null) dto.legalName = row.legal_name;
  if (row.address !== null) dto.address = row.address;
  if (row.city !== null) dto.city = row.city;
  if (row.state !== null) dto.state = row.state;
  if (row.state_code !== null) dto.stateCode = row.state_code;
  if (row.pin_code !== null) dto.pinCode = row.pin_code;
  if (row.gstin !== null) dto.gstin = row.gstin;
  return dto as unknown as OrganizationDto;
}

export async function getOrganization(
  db: AnyDb,
  actor: Actor,
): Promise<OrganizationDto> {
  const org = await db.organization.findUnique({
    where: { id: actor.orgId },
  });
  if (!org) {
    throw new DomainError("NOT_FOUND", "Organization was not found.");
  }
  return toOrganizationDto(org);
}

export async function updateOrganization(
  tx: DbClient,
  actor: Actor,
  input: OrganizationUpdateInput,
  context: { requestId: string },
): Promise<OrganizationDto> {
  requireCapability(actor, "admin.org");
  const existing = await tx.organization.findUnique({
    where: { id: actor.orgId },
    select: { id: true, version: true },
  });
  if (!existing) {
    throw new DomainError("NOT_FOUND", "Organization was not found.");
  }
  if (existing.version !== input.version) {
    throw new DomainError(
      "VERSION_CONFLICT",
      "Organization was modified by another request.",
      { details: { currentVersion: existing.version } },
    );
  }

  const data: Record<string, unknown> = {
    name: input.name,
    version: { increment: 1 },
  };
  if (input.legalName !== undefined) data.legal_name = input.legalName;
  if (input.address !== undefined) data.address = input.address;
  if (input.city !== undefined) data.city = input.city;
  if (input.state !== undefined) data.state = input.state;
  if (input.stateCode !== undefined) data.state_code = input.stateCode;
  if (input.pinCode !== undefined) data.pin_code = input.pinCode;
  if (input.gstin !== undefined) data.gstin = input.gstin;

  const updatedCount = await tx.organization.updateMany({
    where: { id: actor.orgId, version: input.version },
    data,
  });
  if (updatedCount.count !== 1) {
    const current = await tx.organization.findUnique({
      where: { id: actor.orgId },
      select: { version: true },
    });
    if (!current) {
      throw new DomainError("NOT_FOUND", "Organization was not found.");
    }
    throw new DomainError(
      "VERSION_CONFLICT",
      "Organization was modified by another request.",
      { details: { currentVersion: current.version } },
    );
  }

  const updated = await tx.organization.findUniqueOrThrow({
    where: { id: actor.orgId },
  });
  await writeAuditLog(tx, {
    orgId: actor.orgId,
    actorId: actor.id,
    action: "organization.update",
    entityType: "organization",
    entityId: actor.orgId,
    result: "ALLOW",
    metadata: {
      previousVersion: input.version,
      version: updated.version,
      fields: Object.keys(input).filter((key) => key !== "version"),
    },
    requestId: context.requestId,
  });
  return toOrganizationDto(updated);
}
