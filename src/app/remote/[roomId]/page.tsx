import type { Metadata } from "next";
import { RemotePhotobooth } from "@/components/remote-photobooth";
import "../remote.css";

export const metadata: Metadata = {
  title: "Khung ảnh của hai bạn | Kokobooth",
  description: "Mở lượt chụp từ xa để chụp tiếp, xem thành phẩm, lưu và in ảnh của hai bạn.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RemoteRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <RemotePhotobooth initialRoomId={roomId} />;
}
