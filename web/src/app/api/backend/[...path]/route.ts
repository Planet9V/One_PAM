import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function proxyToBackend(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const baseUrl = (
    process.env.AIRLOCK_API_INTERNAL_URL || "http://127.0.0.1:8600"
  ).replace(/\/$/, "");
  const targetUrl = `${baseUrl}/${path.join("/")}${request.nextUrl.search}`;

  const fwdHeaders = new Headers();
  const passHeaders = [
    "accept",
    "authorization",
    "content-type",
    "cookie",
    "x-requested-with",
    "x-airlock-bootstrap-token",
  ];
  for (const name of passHeaders) {
    const val = request.headers.get(name);
    if (val) fwdHeaders.set(name, val);
  }
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) fwdHeaders.set("x-forwarded-for", forwardedFor);

  const method = request.method.toUpperCase();
  const body =
    method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: fwdHeaders,
      body,
      redirect: "manual",
      cache: "no-store",
    });

    const resHeaders = new Headers();
    const passResponseHeaders = [
      "content-type",
      "content-disposition",
      "content-security-policy",
      "x-content-type-options",
    ];
    for (const name of passResponseHeaders) {
      const val = upstream.headers.get(name);
      if (val) resHeaders.set(name, val);
    }
    const getSetCookie = (
      upstream.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie;
    if (typeof getSetCookie === "function") {
      for (const sc of getSetCookie.call(upstream.headers)) {
        resHeaders.append("set-cookie", sc);
      }
    } else {
      const single = upstream.headers.get("set-cookie");
      if (single) resHeaders.append("set-cookie", single);
    }

    const resBody = await upstream.arrayBuffer();
    return new NextResponse(resBody, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (error) {
    console.error(`[onepam-web] Backend proxy failed for ${targetUrl}:`, error);
    return NextResponse.json(
      { detail: "Upstream Eigenia Airlock API unreachable" },
      { status: 502 }
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return proxyToBackend(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return proxyToBackend(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return proxyToBackend(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return proxyToBackend(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return proxyToBackend(request, context);
}
