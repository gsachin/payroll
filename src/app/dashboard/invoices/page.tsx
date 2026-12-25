"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import Tabs from "@/components/common/Tabs";
import CreateInvoice from "@/components/invoices/CreateInvoice";
import InvoicesDashboard from "@/components/invoices/InvoicesDashboard";
import Payments from "@/components/invoices/Payments";
import Templates from "@/components/invoices/Templates";

const tabs = [
  { id: "invoices", label: "Invoices" },
  { id: "create", label: "Create Invoice" },
  { id: "payments", label: "Payments" },
  { id: "templates", label: "Templates" },
];

export default function InvoicesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("invoices");

  useEffect(() => {
    if (status !== "loading" && !session?.user) {
      router.replace("/login");
    }
  }, [session, status, router]);

  if (status === "loading" || !session?.user) {
    return <div className="flex min-h-screen items-center justify-center">Loading...</div>;
  }

  return <div className="invoice-screen space-y-6">
    <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
    {activeTab === "invoices" && <InvoicesDashboard />}
    {activeTab === "create" && <CreateInvoice />}
    {activeTab === "payments" && <Payments />}
    {activeTab === "templates" && <Templates />}
  </div>;
}
