import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "FTD Analytics — Team Fighters" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const LINKS: [string, string][] = [
  ["/", "Dashboard"], ["/upload", "Upload Match"], ["/matches", "Match History"],
  ["/players", "Player Profiles"], ["/compare", "Player Comparison"],
  ["/tournaments", "Tournament Analysis"], ["/reports", "Excel Reports"], ["/settings", "Settings"],
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <nav className="nav">
            <div className="brand"><b>FTD ANALYTICS</b><span>TEAM FIGHTERS</span></div>
            {LINKS.map(([h, l]) => <Link key={h} href={h}>{l}</Link>)}
          </nav>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
