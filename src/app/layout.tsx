import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SIMBA MBG — Logistik Penyaluran Makan Bergizi Gratis",
  description:
    "Prototipe transparansi dan logistik penyaluran Makan Bergizi Gratis Kota Bukittinggi.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
