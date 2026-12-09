import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = {
  title: "Simbly — Build Studio",
  description:
    "근거가 있는 사양으로 PC 구성, 호환성, Revision과 Branch를 비교하는 작업 공간",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
