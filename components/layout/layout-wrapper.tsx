"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { SidebarProvider, useSidebar } from "@/components/providers/sidebar-provider";
import { RefreshProvider } from "@/components/providers/refresh-provider";
import { Sidebar } from "./sidebar";
import { Navbar } from "./navbar";
import { InstallPrompt } from "./install-prompt";
import { Footer } from "@/components/landing/footer";

function MainContent({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar();

  // CSS breakpoint instead of JS measuring, so the first paint already has the
  // right offset (measuring after mount slid the page over and hurt CLS).
  // Mobile sidebar is an overlay, so no offset below md.
  return (
    <main
      className={cn(
        "pt-14 min-h-screen bg-background transition-[padding] duration-200 ease-in-out",
        isCollapsed ? "md:pl-16" : "md:pl-64"
      )}
    >
      <div className="w-full h-full px-4 md:px-8 pb-8">{children}</div>
      {/* Inside main so it shares the sidebar offset */}
      <Footer />
    </main>
  );
}

export function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname.startsWith("/login") || pathname.startsWith("/signin");
  

  // On login/signin page, hide sidebar and navbar
  if (isLoginPage) {
    return <div className="w-full h-full">{children}</div>;
  }

  // Show layout for all other pages
  return (
    <RefreshProvider>
      <SidebarProvider>
        <Navbar />
        <Sidebar />
        <MainContent>{children}</MainContent>
        <InstallPrompt />
      </SidebarProvider>
    </RefreshProvider>
  );
}

