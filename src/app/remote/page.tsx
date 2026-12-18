import type { Metadata } from "next";
import { RemotePhotobooth } from "@/components/remote-photobooth";
import "./remote.css";

export const metadata: Metadata = {
  title: "Chụp cùng bạn bè từ xa | Kokobooth",
  description: "Bốn ảnh của bạn, bốn ảnh của người thương. Chụp nối lượt qua link và giữ chung một khung hình.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RemotePage() {
  return <RemotePhotobooth />;
}
