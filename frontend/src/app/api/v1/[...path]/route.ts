import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function resolveBackendBaseUrl(): string {
  const raw =
    process.env.BACKEND_INTERNAL_URL?.trim() || "http://127.0.0.1:8000";
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw.replace(/\/+$/, "");
  }
  return `http://${raw.replace(/\/+$/, "")}`;
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const targetBase = resolveBackendBaseUrl();
  const query = req.nextUrl.search || "";
  const targetUrl = `${targetBase}/api/v1/${path.join("/")}${query}`;

  const forwardHeaders = new Headers();
  for (const key of [
    "content-type",
    "authorization",
    "cookie",
    "x-csrf-token",
    "x-agent-key",
    "x-agent-signature",
    "accept",
  ]) {
    const val = req.headers.get(key);
    if (val) {
      forwardHeaders.set(key, val);
    }
  }
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    forwardHeaders.set("x-forwarded-for", forwardedFor);
  }

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body: bodyBuffer,
      redirect: "manual",
    });

    const responseHeaders = new Headers();
    const contentType = upstream.headers.get("content-type");
    if (contentType) responseHeaders.set("content-type", contentType);
    const contentDisp = upstream.headers.get("content-disposition");
    if (contentDisp) responseHeaders.set("content-disposition", contentDisp);

    // Preserve all Set-Cookie headers across proxy boundary
    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : [];
    if (setCookies.length > 0) {
      for (const sc of setCookies) {
        responseHeaders.append("set-cookie", sc);
      }
    } else {
      const singleSetCookie = upstream.headers.get("set-cookie");
      if (singleSetCookie) {
        responseHeaders.append("set-cookie", singleSetCookie);
      }
    }

    const respBytes = await upstream.arrayBuffer();
    return new NextResponse(respBytes, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Backend service unreachable";
    return NextResponse.json(
      { detail: `API proxy error: ${message}` },
      { status: 502 }
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
