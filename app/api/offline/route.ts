import { NextRequest, NextResponse } from "next/server";
import { offlineSnapshot } from "@/lib/server/db";
import { currentUser } from "@/lib/server/auth";
import { apiError } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Songs are public; lineups need sign-in, exactly as on their own endpoints.
export async function GET(request: NextRequest) {
  try {
    const account = await currentUser(request);
    return NextResponse.json(await offlineSnapshot(!!account), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
