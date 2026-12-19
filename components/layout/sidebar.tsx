"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  StickyNote,
  FlaskConical,
  Puzzle,
  User,
  Code,
  Shield,
  Bell,
  MessageSquare,
  Braces,
  Gauge,
  Sparkles,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutDashboard,
  BookOpen,
  QrCode,
  Share2,
  Globe,
  ListTodo,
  ChevronDown,
  Lock,
  Search,
  Grid3x3,
  Keyboard
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/components/providers/sidebar-provider";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { useFocusHotkey } from "@/lib/use-focus-hotkey";

interface NavItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
  adminOnly?: boolean;
  authRequired?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { id: "notes", label: "Notes", description: "Encrypted notes, snippets and links in groups and tabs", icon: StickyNote, href: "/notes", authRequired: true },
      { id: "tasks", label: "Tasks", description: "A simple to-do list with priorities", icon: ListTodo, href: "/tasks" },
    ]
  },
  {
    label: "Tools",
    items: [
      { id: "json-tools", label: "JSON Tools", description: "Format, validate, minify and sort JSON; URL encode and decode", icon: Braces, href: "/json-tools" },
      { id: "qr-generator", label: "QR Code", description: "Make and download QR codes", icon: QrCode, href: "/qr-generator" },
      { id: "readme-preview", label: "README Preview", description: "Write Markdown and preview it live", icon: BookOpen, href: "/readme-preview" },
      { id: "quick-share", label: "Quick Share", description: "Send files and text device to device", icon: Share2, href: "/quick-share" },
      { id: "better-prompts", label: "Better Prompts", description: "A library of ready-to-use AI prompts", icon: Sparkles, href: "/better-prompts" },
    ]
  },
  {
    label: "API",
    items: [
      { id: "api", label: "API Tester", description: "Send HTTP requests and manage environments", icon: Code, href: "/api", authRequired: true },
      { id: "pages", label: "API Pages", description: "Pages built from your saved API calls", icon: Globe, href: "/pages", authRequired: true },
      { id: "load-test", label: "Load Test", description: "Fire concurrent requests and measure latency", icon: Gauge, href: "/load-test", authRequired: true },
    ]
  },
  {
    label: "Games",
    items: [
      { id: "tic-tac-toe", label: "Tic-tac-toe", description: "Play and climb the leaderboard", icon: Grid3x3, href: "/games/tic-tac-toe" },
      { id: "typing-test", label: "Typing Test", description: "Measure your typing speed", icon: Keyboard, href: "/games/typing-test" },
    ]
  },
  {
    // Profile lives in the avatar menu
    label: "More",
    items: [
      { id: "feedback", label: "Feedback", description: "Report a bug or suggest a tool", icon: MessageSquare, href: "/feedback", authRequired: true },
      { id: "admin-users", label: "Users", icon: Shield, href: "/admin/users", adminOnly: true, authRequired: true },
      { id: "admin-notifications", label: "Notifications", icon: Bell, href: "/admin/notifications", adminOnly: true, authRequired: true },
    ]
  }
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, isCollapsed, setIsCollapsed } = useSidebar();
  const { data: session, status } = useSession();
  const [isAdmin, setIsAdmin] = useState(false);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (session?.user?.email === 'gokruthik2003@gmail.com') {
      setIsAdmin(true);
    } else if (session?.user?.email) {
      fetch('/api/users/access')
        .then(res => {
          if (res.ok) {
            setIsAdmin(true);
          }
        })
        .catch(() => { });
    }
  }, [session]);

  const renderNavItems = (items: NavItem[], mobile = false) => {
    return items.map((item) => {
      const Icon = item.icon;
      const isActive = pathname === item.href;

      const content = (
        <Link
          key={item.id}
          href={item.href}
          onClick={(e) => {
            if (item.authRequired && status === "unauthenticated") {
              e.preventDefault();
              if (mobile) setIsMobileSidebarOpen(false);
              toast.error("Please sign in or sign up to access this feature.");
              router.push("/signin");
            } else if (mobile) {
              setIsMobileSidebarOpen(false);
            }
          }}
          className={cn(
            "relative flex items-center gap-3 transition-colors px-3 py-2 rounded-lg mx-3",
            isCollapsed && !mobile && "justify-center px-0",
            isActive 
              ? "bg-primary/10 text-primary font-semibold" 
              : "text-foreground hover:bg-foreground/5"
          )}
        >
          <Icon className="w-[18px] h-[18px] shrink-0" />
          {(!isCollapsed || mobile) && (
            <span className="text-sm flex-1">{item.label}</span>
          )}
          {item.authRequired && status === "unauthenticated" && (!isCollapsed || mobile) && (
            <Lock className="w-3.5 h-3.5 text-foreground/40" aria-label="Sign in required" />
          )}
        </Link>
      );

      if (isCollapsed && !mobile) {
        return (
          <Tooltip key={item.id}>
            <TooltipTrigger asChild>{content}</TooltipTrigger>
            <TooltipContent side="right">
              <p>{item.label}</p>
            </TooltipContent>
          </Tooltip>
        );
      }

      return content;
    });
  };

  // Shift+L focuses whichever menu search is on screen
  useFocusHotkey("L", "[data-menu-search]", () => setIsCollapsed(false));

  const q = query.trim().toLowerCase();
  const visibleGroups = navGroups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => (isAdmin || !i.adminOnly) && (!q || i.label.toLowerCase().includes(q))),
    }))
    .filter((g) => g.items.length > 0);

  const renderSearch = (mobile = false) => (
    <div className={cn("px-4 pb-2", mobile ? "px-6" : "")}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tools (Shift+L)"
          aria-label="Search menu"
          data-menu-search
          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-foreground/5 border border-border/50 outline-hidden focus:border-primary/50 placeholder:text-foreground/40"
        />
      </div>
    </div>
  );

  const renderGroup = (group: NavGroup, idx: number, mobile = false) => {
    const expanded = q ? true : !closedGroups.includes(group.label);
    const showHeader = group.label && (mobile || !isCollapsed);

    return (
      <div key={idx} className="space-y-0.5">
        {!mobile && isCollapsed && idx > 0 && (
          <div className="mx-4 mb-3 border-t border-border/50" />
        )}
        {showHeader && (
          <button
            onClick={() =>
              setClosedGroups((prev) =>
                prev.includes(group.label)
                  ? prev.filter((l) => l !== group.label)
                  : [...prev, group.label]
              )
            }
            aria-expanded={expanded}
            className="w-full flex items-center justify-between px-6 pb-1 text-foreground/50 hover:text-foreground transition-colors"
          >
            <span className="text-xs font-medium">
              {group.label}
            </span>
            <ChevronDown
              className={cn(
                "w-3 h-3 transition-transform duration-200",
                !expanded && "-rotate-90"
              )}
            />
          </button>
        )}
        {(expanded || (!mobile && isCollapsed)) && renderNavItems(group.items, mobile)}
      </div>
    );
  };

  return (
    <TooltipProvider>
      {/* Mobile Backdrop */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden md:flex fixed left-0 top-0 h-screen transition-[width] duration-200 ease-out",
          isCollapsed ? "w-16" : "w-64"
        )}
        style={{ zIndex: 100 }}
      >
        <div className="h-full w-full bg-background border-r border-border flex flex-col overflow-hidden">
          {/* Brand Logo */}
          <div className={cn("px-4 h-14 flex items-center gap-3", isCollapsed && "justify-center")}>
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 border border-border/50">
              <img src="/logo-sm.webp" width={32} height={32} alt="DevUtils Logo" className="w-full h-full object-contain" />
            </div>
            {!isCollapsed && (
              <>
                <Link href="/" className="flex-1 min-w-0 text-base font-semibold text-foreground leading-none hover:text-primary transition-colors">
                  DevUtils
                </Link>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => { setIsCollapsed(true); setQuery(""); }}
                      className="p-1.5 rounded-lg text-foreground/60 hover:text-foreground hover:bg-foreground/5 transition-colors"
                      aria-label="Collapse sidebar"
                    >
                      <PanelLeftClose className="w-4 h-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">
                    <p>Collapse sidebar (Ctrl+B)</p>
                  </TooltipContent>
                </Tooltip>
              </>
            )}
          </div>
          {isCollapsed && (
            <div className="px-4 pb-2 flex justify-center">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setIsCollapsed(false)}
                    className="p-1.5 rounded-lg text-foreground/60 hover:text-foreground hover:bg-foreground/5 transition-colors"
                    aria-label="Expand sidebar"
                  >
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p>Expand sidebar (Ctrl+B)</p>
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Nav Groups */}
          {!isCollapsed && renderSearch()}
          <div className="flex-1 overflow-y-auto py-3 space-y-5 custom-scrollbar">
            {visibleGroups.map((group, idx) => renderGroup(group, idx))}
            {visibleGroups.length === 0 && !isCollapsed && (
              <p className="px-7 text-xs text-foreground/50">No matches</p>
            )}
          </div>

          {/* User Profile */}
          <div className="p-4 border-t border-border mt-auto">
            {session?.user ? (
              <Link
                href="/profile"
                className={cn("flex items-center gap-3 rounded-lg hover:bg-foreground/5 transition-colors -m-2 p-2", isCollapsed && "justify-center")}
              >
                <div className="w-8 h-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-semibold">
                  {session.user.name?.charAt(0) || 'U'}
                </div>
                {!isCollapsed && (
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-foreground truncate">{session.user.name || 'User'}</div>
                    <div className="text-xs text-foreground/60 truncate">{session.user.email}</div>
                  </div>
                )}
              </Link>
            ) : status === "unauthenticated" ? (
              <Button asChild size={isCollapsed ? "icon" : "default"} className="w-full">
                <Link href="/signin" aria-label="Sign in">
                  <User className="w-4 h-4" />
                  {!isCollapsed && "Sign in"}
                </Link>
              </Button>
            ) : (
              <div className="h-8" />
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {isMobileSidebarOpen && (
        <aside
          className="fixed left-0 top-0 h-full w-72 z-50 md:hidden bg-background border-r border-border shadow-lg overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="p-6 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg overflow-hidden border border-border/50">
                <img src="/logo-sm.webp" width={32} height={32} alt="Logo" className="w-full h-full object-contain" />
              </div>
              <div className="flex flex-col">
                <span className="text-base font-semibold text-foreground">DevUtils</span>
              </div>
            </div>
            <Button aria-label="Close sidebar"
              variant="ghost"
              size="icon"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="text-foreground/55 hover:text-foreground"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto py-6 space-y-8">
            {renderSearch(true)}
            {visibleGroups.map((group, idx) => renderGroup(group, idx, true))}
            {visibleGroups.length === 0 && (
              <p className="px-6 text-xs text-foreground/50">No matches</p>
            )}
          </div>

          {/* Mobile User Footer */}
          {session?.user && (
            <div className="p-6 border-t border-border bg-secondary/50 mt-auto">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-semibold">
                  {session.user.name?.charAt(0) || 'U'}
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-sm font-medium text-foreground truncate">
                    {session.user.name || 'User'}
                  </div>
                  <div className="text-xs text-foreground/60 truncate">
                    {session.user.email}
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      )}
    </TooltipProvider>
  );
}

