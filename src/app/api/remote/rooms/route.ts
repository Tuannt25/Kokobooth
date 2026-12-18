import { remoteBody, remoteRoute } from "@/lib/remote-route";

export const runtime = "nodejs";
export async function POST(request: Request) {
  return remoteRoute(request, async (server, identity) => server.createRoom(await remoteBody(request), identity));
}
