"use client";

import { useEffect, useState } from "react";
import Advances from "@/components/payroll/Advances";
import Dashboard, { type PayrollRow } from "@/components/payroll/Dashboard";
import Expenses from "@/components/payroll/Expenses";
import FullAndFinal from "@/components/payroll/FullAndFinal";
import PaymentHistory from "@/components/payroll/PaymentHistory";
import Tabs from "@/components/common/Tabs";

type ClientRecord = { id: string; name: string };
type ProjectRecord = {
  id: string;
  name: string;
  clientId?: string | null;
  client?: { id?: string | null } | null;
};

const tabs = [
  { id: "dashboard", label: "Dashboard" },
  { id: "advances", label: "Advances" },
  { id: "expenses", label: "Expenses" },
  { id: "full-and-final", label: "FNF / Full & Final" },
  { id: "payment-history", label: "Payment History" },
];

function getPayrollMonths() {
  const today = new Date();
  return [0, 1, 2].map((monthsAgo) => {
    const date = new Date(today.getFullYear(), today.getMonth() - monthsAgo, 1);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("en-IN", {
        month: "short",
        year: "numeric",
      }).format(date),
    };
  });
}

export default function PayrollManagementScreen() {
  const payrollMonths = getPayrollMonths();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [client, setClient] = useState("");
  const [project, setProject] = useState("");
  const [month, setMonth] = useState(payrollMonths[0].value);
  const [status, setStatus] = useState("");
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [allProjects, setAllProjects] = useState<ProjectRecord[]>([]);
  const [payrollRows, setPayrollRows] = useState<PayrollRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [payrollError, setPayrollError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let mounted = true;
    async function loadPayroll() {
      try {
        const payrollResponse = await fetch(`/api/payroll?month=${month}`);
        const [clientsResponse, projectsResponse] = await Promise.all([
          fetch("/api/clients"),
          fetch("/api/projects"),
        ]);
        if (
          !clientsResponse.ok ||
          !projectsResponse.ok ||
          !payrollResponse.ok ||
          !mounted
        )
          return;
        setClients((await clientsResponse.json()) as ClientRecord[]);
        setAllProjects((await projectsResponse.json()) as ProjectRecord[]);
        setPayrollRows(
          ((await payrollResponse.json()) as { rows: PayrollRow[] }).rows,
        );
        setPayrollError(null);
      } catch (error) {
        console.error("Failed to load payroll filters:", error);
        setPayrollError("Unable to load employee payroll data.");
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadPayroll();
    return () => {
      mounted = false;
    };
  }, [month]);

  const availableProjects = allProjects.filter((availableProject) => {
    const projectClientId =
      availableProject.clientId ?? availableProject.client?.id ?? null;
    return !client || projectClientId === client;
  });
  const filteredRows = payrollRows.filter(
    (row) =>
      (!client || row.clientId === client) &&
      (!project || row.projectId === project) &&
      (!status || row.status === status),
  );
  const refreshPayrollRows = async () => {
    const response = await fetch(`/api/payroll?month=${encodeURIComponent(month)}`);
    if (!response.ok) throw new Error("Unable to refresh payroll data.");
    const payload = (await response.json()) as { rows: PayrollRow[] };
    setPayrollRows(payload.rows);
  };
  const resetPage = () => setPage(1);
  const clientOptions = [
    { value: "", label: "All Clients" },
    ...clients.map((record) => ({ value: record.id, label: record.name })),
  ];
  const projectOptions = [
    { value: "", label: "All Projects" },
    ...availableProjects.map((record) => ({
      value: record.id,
      label: record.name,
    })),
  ];

  function exportPayroll() {
    const csv = [
      "Employee,Project,Role,Rate,Days Worked,Gross Earned,Net Payable,Status",
      ...filteredRows.map((row) =>
        [
          row.name,
          row.project,
          row.role,
          row.rate,
          row.worked,
          row.gross,
          row.net,
          row.status,
        ].join(","),
      ),
    ].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "payroll-summary.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-5">
      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
      {activeTab === "dashboard" && (
        <Dashboard
          payrollMonths={payrollMonths}
          client={client}
          project={project}
          month={month}
          status={status}
          clientOptions={clientOptions}
          projectOptions={projectOptions}
          filteredRows={filteredRows}
          isLoading={isLoading}
          payrollError={payrollError}
          page={page}
          onClientChange={(value) => {
            setClient(value);
            setProject("");
            resetPage();
          }}
          onProjectChange={(value) => {
            setProject(value);
            resetPage();
          }}
          onMonthChange={(value) => {
            setMonth(value);
            resetPage();
          }}
          onStatusChange={(value) => {
            setStatus(value);
            resetPage();
          }}
          onExport={exportPayroll}
          onPageChange={setPage}
          onPaymentRecorded={refreshPayrollRows}
        />
      )}
      {activeTab === "advances" && <Advances />}
      {activeTab === "expenses" && <Expenses />}
      {activeTab === "full-and-final" && <FullAndFinal />}
      {activeTab === "payment-history" && <PaymentHistory />}
    </div>
  );
}
