import { StatCard } from "@/components/ui/StatCard";
import {
  formatProfileDate,
  ProfileField,
  ProfileSection,
} from "@/components/employees/profile/ProfileField";
import { ActivityList, ProjectTable } from "./ClientProfileTables";
import type { ClientProfileTabProps } from "./client-profile-types";

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-full w-full"
    >
      {children}
    </svg>
  );
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function ClientOverviewTab({
  client,
  projects,
  workforce,
  invoices,
  activity,
  onViewTab,
}: ClientProfileTabProps & { onViewTab: (tabId: string) => void }) {
  const activeProjects = projects.filter(
    (project) => project.status === "ACTIVE",
  );
  const completedProjects = projects.filter(
    (project) => project.status === "COMPLETED",
  );
  const activeWorkforce = workforce.filter(
    (member) => member.employmentStatus === "ACTIVE",
  );
  const outstanding = invoices.reduce(
    (total, invoice) => total + invoice.invoiceAmount,
    0,
  );
  const latestInvoice = invoices[0];

  return (
    <div className="space-y-4 pt-1">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Total Projects"
          value={projects.length}
          subtitle={`Active: ${activeProjects.length} · Completed: ${completedProjects.length}`}
          iconBgClassName="bg-blue-50"
          iconClassName="text-blue-600"
          icon={
            <Icon>
              <path d="M3 7h7l2 2h9v11H3z" />
              <path d="M3 11h18" />
            </Icon>
          }
        />
        <StatCard
          title="Total Workforce"
          value={workforce.length}
          subtitle={`Active employees: ${activeWorkforce.length}`}
          iconBgClassName="bg-emerald-50"
          iconClassName="text-emerald-600"
          icon={
            <Icon>
              <circle cx="9" cy="8" r="3" />
              <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" />
            </Icon>
          }
        />
        <StatCard
          title="Outstanding Amount"
          value={formatCurrency(outstanding)}
          subtitle={`From ${invoices.length} invoice${invoices.length === 1 ? "" : "s"} · payments not tracked`}
          iconBgClassName="bg-amber-50"
          iconClassName="text-amber-600"
          icon={
            <Icon>
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </Icon>
          }
        />
        <StatCard
          title="Last Invoice Date"
          value={
            latestInvoice ? formatProfileDate(latestInvoice.invoiceDate) : "—"
          }
          subtitle={latestInvoice?.invoiceNumber ?? "No invoices recorded"}
          iconBgClassName="bg-violet-50"
          iconClassName="text-violet-600"
          icon={
            <Icon>
              <rect x="3" y="4" width="18" height="17" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18M8 14h3" />
            </Icon>
          }
        />
        <StatCard
          title="Total Paid Amount"
          value="Not tracked"
          subtitle="No payment records in the system"
          iconBgClassName="bg-cyan-50"
          iconClassName="text-cyan-600"
          icon={
            <Icon>
              <circle cx="12" cy="12" r="9" />
              <path d="M8 9h8M8 12h8M10 7c4 0 5 2 5 4s-1 4-5 4h-1l6 4" />
            </Icon>
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ProfileSection title="Client Information">
          <ProfileField label="Legal / Company Name" value={client.legalName} />
          <ProfileField label="GST Number" value={client.gstNumber} />
          <ProfileField label="PAN Number" value={client.panNumber} />
          <ProfileField label="Business Type" value={client.businessType} />
          <ProfileField label="Industry / Category" value={client.industry} />
          <ProfileField
            label="Website"
            value={
              client.website ? (
                <a
                  href={client.website}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-700 hover:underline"
                >
                  {client.website}
                </a>
              ) : null
            }
          />
          <ProfileField label="Description" value={client.description} />
        </ProfileSection>
        <ProfileSection title="Primary Contact">
          <ProfileField
            label="Contact Person"
            value={client.contactPersonName}
          />
          <ProfileField label="Designation" value={client.designation} />
          <ProfileField
            label="Phone Number"
            value={
              <a href={`tel:${client.phoneNumber}`} className="text-blue-700">
                {client.phoneNumber}
              </a>
            }
          />
          <ProfileField
            label="Email Address"
            value={
              <a
                href={`mailto:${client.email}`}
                className="break-all text-blue-700"
              >
                {client.email}
              </a>
            }
          />
        </ProfileSection>
        <ProfileSection title="Address">
          <ProfileField label="Address Line 1" value={client.addressLine1} />
          <ProfileField label="Address Line 2" value={client.addressLine2} />
          <ProfileField label="City" value={client.city} />
          <ProfileField label="State" value={client.state} />
          <ProfileField label="PIN Code" value={client.pinCode} />
          <ProfileField label="Country" value={client.country} />
        </ProfileSection>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ProfileSection
          title="Projects (Recent)"
          action={
            <button
              type="button"
              onClick={() => onViewTab("projects")}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              View All
            </button>
          }
          className="min-w-0"
        >
          <ProjectTable projects={projects.slice(0, 4)} />
        </ProfileSection>
        <ProfileSection
          title="Recent Activity"
          action={
            <button
              type="button"
              onClick={() => onViewTab("activity")}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              View All
            </button>
          }
        >
          <ActivityList activity={activity.slice(0, 4)} />
        </ProfileSection>
      </div>
    </div>
  );
}
