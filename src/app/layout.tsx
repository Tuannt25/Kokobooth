import type { Metadata } from "next";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource-variable/anybody";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kokobooth | Giữ lại một chút Noel",
  description: "Chụp bốn ảnh trắng đen với đếm ngược 5 giây, ghép khung dây đèn Giáng sinh và lưu dải ảnh về máy. Ảnh được xử lý trên thiết bị của bạn.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body><a className="skip-link" href="#main">Đến khu vực chụp ảnh</a>{children}</body></html>;
}
