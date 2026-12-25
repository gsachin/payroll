"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useRouter } from "next/navigation";

type RoleData = {
  id?: string;
  code?: string;
  name?: string;
  clientId?: string;
  projectId?: string;
  grade?: string;
  billRate?: number | string;
  costRate?: number | string;
  nightShiftAllowance?: number | string;
  otherAllowance?: number | string;
  status?: string;
};

type ClientOption = { value: string; label: string };
type ProjectOption = { id: string; name: string; clientId?: string | null };
type ClientRecord = { id: string; name: string };
type ProjectRecord = {
  id: string;
  name: string;
  clientId?: string | null;
  client?: { id?: string | null; name?: string } | null;
};

const sanitizeCodeSegment = (value?: string | null) => {
  const clean = (value ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .replace(/\s+/g, "")
    .slice(0, 3)
    .toUpperCase();

  return clean || "XXX";
};

const generateRoleCode = (
  clientName?: string,
  projectName?: string,
  roleName?: string,
) => {
  const code = [
    sanitizeCodeSegment(clientName),
    sanitizeCodeSegment(projectName),
    sanitizeCodeSegment(roleName),
  ].join("-");

  return code === "XXX-XXX-XXX" ? "" : code;
};

export default function RoleForm({ initialData }: { initialData?: RoleData }) {
  const router = useRouter();
  const [form, setForm] = useState<RoleData>({
    code: initialData?.code ?? "",
    name: initialData?.name ?? "",
    clientId: initialData?.clientId ?? "",
    projectId: initialData?.projectId ?? "",
    grade: initialData?.grade ?? "",
    billRate: initialData?.billRate ?? 0,
    costRate: initialData?.costRate ?? 0,
    nightShiftAllowance: initialData?.nightShiftAllowance ?? 0,
    otherAllowance: initialData?.otherAllowance ?? 0,
    status: initialData?.status ?? "ACTIVE",
  });
  const [saving, setSaving] = useState(false);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);

  const handleTextChange =
    (key: "name" | "grade" | "status" | "clientId" | "projectId" | "code") =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.target.value;
      setForm((state) => ({ ...state, [key]: value }));
    };

  const handleNumberChange =
    (key: "billRate" | "costRate" | "nightShiftAllowance" | "otherAllowance") =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setForm((state) => ({ ...state, [key]: value }));
    };

  useEffect(() => {
    let mounted = true;

    async function loadClients() {
      try {
        const res = await fetch("/api/clients");
        if (!res.ok) return;

        const data = (await res.json()) as ClientRecord[];
        if (!mounted) return;

        setClients([
          { value: "", label: "None" },
          ...data.map((client) => ({ value: client.id, label: client.name })),
        ]);
      } catch (err) {
        console.error(err);
      }
    }

    async function loadProjects() {
      try {
        const res = await fetch("/api/projects");
        if (!res.ok) return;

        const data = (await res.json()) as ProjectRecord[];
        if (!mounted) return;

        const mapped = data.map((project) => ({
          id: project.id,
          name: project.name,
          clientId: project.clientId ?? project.client?.id ?? null,
        }));

        setProjects(mapped);
      } catch (err) {
        console.error(err);
      }
    }

    loadClients();
    loadProjects();

    return () => {
      mounted = false;
    };
  }, []);

  const resolvedClientName =
    clients.find((client) => client.value === form.clientId)?.label ?? "";
  const resolvedProjectName =
    projects.find((project) => project.id === form.projectId)?.name ?? "";
  const generatedCode = generateRoleCode(
    resolvedClientName,
    resolvedProjectName,
    form.name ?? "",
  );

  const filteredProjects = form.clientId
    ? projects.filter((project) => project.clientId === form.clientId)
    : projects;

  const projectOptions = [
    { value: "", label: form.clientId ? "Select Project" : "None" },
    ...filteredProjects.map((project) => ({
      value: project.id,
      label: project.name,
    })),
  ];

  const activeCode = generatedCode || form.code || "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: activeCode,
        name: form.name,
        projectId: form.projectId || null,
        grade: form.grade || null,
        billRate: Number(form.billRate) || 0,
        costRate: Number(form.costRate) || 0,
        nightShiftAllowance: Number(form.nightShiftAllowance) || 0,
        otherAllowance: Number(form.otherAllowance) || 0,
        status: form.status || "ACTIVE",
      };

      if (initialData?.id) {
        await fetch(`/api/roles/${initialData.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
          headers: { "Content-Type": "application/json" },
        });
      } else {
        await fetch(`/api/roles`, {
          method: "POST",
          body: JSON.stringify(payload),
          headers: { "Content-Type": "application/json" },
        });
      }

      router.push("/dashboard/roles");
      router.refresh();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div>
          <Select
            label="Client"
            options={clients}
            variant="default"
            name="clientId"
            value={form.clientId ?? ""}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) => {
              const clientId = event.target.value;
              setForm((state) => ({ ...state, clientId, projectId: "" }));
            }}
          />
        </div>

        <div>
          <Select
            label="Project"
            options={projectOptions}
            variant="default"
            name="projectId"
            value={form.projectId ?? ""}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) => {
              const selectedProjectId = event.target.value;
              const selectedProject = projects.find(
                (project) => project.id === selectedProjectId,
              );

              setForm((state) => ({
                ...state,
                projectId: selectedProjectId,
                clientId: selectedProject?.clientId ?? state.clientId ?? "",
              }));
            }}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Role Code
          </label>
          <Input value={activeCode} readOnly />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Role Name *
          </label>
          <Input
            required
            value={form.name ?? ""}
            onChange={handleTextChange("name")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Grade / Level
          </label>
          <Input
            value={form.grade ?? ""}
            onChange={handleTextChange("grade")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Bill Rate
          </label>
          <Input
            type="number"
            value={String(form.billRate ?? "")}
            onChange={handleNumberChange("billRate")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Cost Rate
          </label>
          <Input
            type="number"
            value={String(form.costRate ?? "")}
            onChange={handleNumberChange("costRate")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Night Shift Allowance
          </label>
          <Input
            type="number"
            value={String(form.nightShiftAllowance ?? "")}
            onChange={handleNumberChange("nightShiftAllowance")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">
            Other Allowance
          </label>
          <Input
            type="number"
            value={String(form.otherAllowance ?? "")}
            onChange={handleNumberChange("otherAllowance")}
          />
        </div>

        <div>
          <label className="text-sm font-medium text-slate-700">Status</label>
          <Select
            variant="default"
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "INACTIVE", label: "Inactive" },
            ]}
            name="status"
            value={form.status ?? "ACTIVE"}
            onChange={handleTextChange("status")}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={saving}>
          {initialData?.id ? "Save" : "Add Role"}
        </Button>
        <Button
          variant="secondary"
          type="button"
          size="lg"
          onClick={() => {
            window.location.href = "/dashboard/roles";
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
