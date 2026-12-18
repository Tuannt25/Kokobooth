import { bearerToken, remoteRoute } from "@/lib/remote-route";

export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return remoteRoute(request, async server => server.getRoom((await context.params).id, bearerToken(request)));
}
