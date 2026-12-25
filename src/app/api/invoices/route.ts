import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function getInvoiceNumber(sequence: number) {
  return `INV-${new Date().getFullYear()}-${String(sequence).padStart(5, "0")}`;
}

export async function GET(request: Request) {
  try {
    const month = new URL(request.url).searchParams.get("month");
    const invoices = await prisma.invoice.findMany({
      where: month ? { billingPeriod: month } : undefined,
      include: {
        client: { select: { name: true } },
        project: { select: { name: true } },
      },
      orderBy: { invoiceDate: "desc" },
    });

    return NextResponse.json(invoices);
  } catch (error) {
    console.error("Failed to load invoices:", error);
    return NextResponse.json({ error: "Failed to load invoices." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      clientId?: string;
      projectId?: string;
      billingPeriod?: string;
      invoiceFormat?: "SUMMARY" | "DETAILED";
      labourCharges?: number;
      gstAmount?: number;
      invoiceAmount?: number;
    };

    if (!body.clientId || !body.projectId || !body.billingPeriod) {
      return NextResponse.json(
        { error: "Client, project, and billing period are required." },
        { status: 400 },
      );
    }

    const [client, project] = await Promise.all([
      prisma.client.findUnique({ where: { id: body.clientId } }),
      prisma.project.findUnique({ where: { id: body.projectId } }),
    ]);

    if (!client || !project || project.clientId !== client.id) {
      return NextResponse.json({ error: "Invalid client or project." }, { status: 400 });
    }

    const count = await prisma.invoice.count();
    const created = await prisma.invoice.create({
      data: {
        invoiceNumber: getInvoiceNumber(count + 1),
        clientId: client.id,
        projectId: project.id,
        billingPeriod: body.billingPeriod,
        invoiceFormat: body.invoiceFormat === "DETAILED" ? "DETAILED" : "SUMMARY",
        status: "GENERATED",
        labourCharges: Number(body.labourCharges ?? 0),
        gstAmount: Number(body.gstAmount ?? 0),
        invoiceAmount: Number(body.invoiceAmount ?? 0),
      },
      include: { client: true, project: true },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Failed to generate invoice:", error);
    return NextResponse.json({ error: "Failed to generate invoice." }, { status: 500 });
  }
}
