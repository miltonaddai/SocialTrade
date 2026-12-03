import type { Metadata, Viewport } from "next";
import { getUnreadCount } from "@socialtrade/db";
import { LiveProvider } from "@/components/LiveProvider";
import { BottomNav, TopBar } from "@/components/Nav";
import { currentUser } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "SocialTrade (demo)",
  description: "Follow simulated traders and copy their trades into a paper portfolio. Demo / paper trading only.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#07080c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let unread = 0;
  try {
    const user = await currentUser();
    unread = await getUnreadCount(user.id);
  } catch {
    // The page itself will show the setup error.
  }
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <LiveProvider initialUnread={unread}>
          <TopBar />
          <main className="mx-auto max-w-2xl px-4 pb-28 pt-3">{children}</main>
          <BottomNav />
        </LiveProvider>
      </body>
    </html>
  );
}
