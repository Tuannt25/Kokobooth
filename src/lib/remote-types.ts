import type { FrameId } from "./frame-style";
import type { PhotoFilterId } from "./photo-processing";

export type RemoteRole = "owner" | "guest" | "viewer";
export type RemoteRoomStatus = "awaiting_host" | "awaiting_guest" | "complete";
export type RemotePhoto = { url: string; capturedAt: number };

export type CreatedRemoteRoom = {
  roomId: string;
  ownerToken: string;
  inviteToken: string;
  viewToken: string;
  expiresAt: string;
};

export type RoomSnapshot = {
  roomId: string;
  role: RemoteRole;
  frameId: FrameId;
  filterId: PhotoFilterId;
  expiresAt: string;
  status: RemoteRoomStatus;
  left: RemotePhoto[];
  right: RemotePhoto[];
  inviteToken?: string;
  viewToken?: string;
};

export type RemoteUploadBatch = {
  batchId: string;
  uploads: { url: string }[];
};
