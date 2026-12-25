import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { z } from "zod";

const bodySchema = z.object({ url: z.string().url() });

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = bodySchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid Google Sheet URL." }, { status: 400 });
  }

  const url = parsed.data.url.trim();

  let sheetId: string;
  let gid: string | null = null;

  const getGidFromUrl = (parsedUrl: URL) => {
    const searchGid = parsedUrl.searchParams.get("gid");
    if (searchGid) {
      return searchGid;
    }

    if (parsedUrl.hash) {
      const match = parsedUrl.hash.match(/(?:#|&|\?)gid=([0-9]+)/);
      if (match?.[1]) {
        return match[1];
      }
    }

    return null;
  };

  try {
    const parsedUrl = new URL(url);
    const match = parsedUrl.pathname.match(/\/spreadsheets\/d\/([^\/]+)/);

    if (!match?.[1]) {
      return NextResponse.json({ error: "Invalid Google Sheet URL." }, { status: 400 });
    }

    sheetId = match[1];
    gid = getGidFromUrl(parsedUrl);
  } catch {
    return NextResponse.json({ error: "Invalid Google Sheet URL." }, { status: 400 });
  }

  const buildCsvUrl = (url: string) => {
    if (url.includes("/export?format=csv") || url.includes("output=csv") || url.includes("gviz/tq")) {
      return url;
    }

    const parsed = new URL(url);
    const pathMatch = parsed.pathname.match(/\/spreadsheets\/d\/([^\/]+)/);
    const sheetIdFromPath = pathMatch?.[1];
    const idFromQuery = parsed.searchParams.get("id");
    const finalSheetId = sheetIdFromPath || idFromQuery;
    const gidParam = getGidFromUrl(parsed);

    if (!finalSheetId) {
      throw new Error("Invalid Google Sheet URL.");
    }

    return gidParam
      ? `https://docs.google.com/spreadsheets/d/${finalSheetId}/export?format=csv&gid=${gidParam}`
      : `https://docs.google.com/spreadsheets/d/${finalSheetId}/export?format=csv`;
  };

  const csvUrl = buildCsvUrl(url);
  let response = await fetch(csvUrl, { headers: { Accept: "text/csv" } });

  if (!response.ok && !csvUrl.includes("gviz/tq")) {
    const alternateCsvUrl = gid
      ? `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`
      : `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;

    response = await fetch(alternateCsvUrl, { headers: { Accept: "text/csv" } });
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const snippet = body.slice(0, 300).replace(/\s+/g, " ");
    return NextResponse.json(
      {
        error:
          `Unable to fetch Google Sheet. Ensure it is published or shared publicly. Status: ${response.status}. ${
            snippet ? `Response: ${snippet}` : ""
          }`,
      },
      { status: 400 },
    );
  }

  const text = await response.text();
  const workbook = XLSX.read(text, { type: "string" });
  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    return NextResponse.json({ error: "No worksheet found in the Google Sheet." }, { status: 400 });
  }

  const worksheet = workbook.Sheets[sheetName];
  const rows: Array<Record<string, unknown>> = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: "",
    raw: false,
  });

  return NextResponse.json(rows);
}
