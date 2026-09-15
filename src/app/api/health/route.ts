import { NextResponse } from "next/server";
import { getPrisma } from "@/server/db";

export async function GET() {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "degraded", database: "unreachable" }, { status: 503 });
  }
}

export const dynamic = "force-dynamic";
