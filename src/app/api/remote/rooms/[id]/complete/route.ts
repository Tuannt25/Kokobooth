import { bearerToken, remoteBody, remoteRoute } from "@/lib/remote-route";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return remoteRoute(request, async server => server.complete((await context.params).id, bearerToken(request), await remoteBody(request)));
}
