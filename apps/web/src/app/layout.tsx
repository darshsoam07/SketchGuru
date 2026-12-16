import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
export const metadata: Metadata = { title: { default: "SketchGuru — Hard concepts. Finally click.", template: "%s · SketchGuru" }, description: "Interactive hand-drawn flowcharts, Hinglish walkthroughs, syllabus mapping, and exam-ready revision for engineering students in India.", applicationName: "SketchGuru" };
export const viewport: Viewport = { themeColor: "#f7f3e9", colorScheme: "light" };
export default function RootLayout({ children }: { children: ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
