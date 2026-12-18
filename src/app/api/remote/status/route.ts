import { remoteJson } from "@/lib/remote-route";
import { remoteConfiguration } from "@/lib/remote-server";

export const runtime = "nodejs";
export function GET() {
  try {
    remoteConfiguration();
    // Configuration presence only: no database request, credentials, or claims
    // about connectivity/scheduler health are exposed by this public endpoint.
    return remoteJson({ configured: true });
  } catch { return remoteJson({ configured: false }); }
}
