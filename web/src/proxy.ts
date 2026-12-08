import { NextRequest, NextResponse } from "next/server";
import { resolveSubdomainPath } from "@/lib/subdomainRouting";

export function proxy(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname !== "/") {
    return NextResponse.next();
  }

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const targetPath = resolveSubdomainPath(host, process.env.AIRLOCK_DEFAULT_SOLUTION_SLUG);
  if (targetPath) {
    return NextResponse.rewrite(new URL(targetPath, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/"],
};
