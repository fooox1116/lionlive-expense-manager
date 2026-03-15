"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import {
  LayoutDashboard,
  Upload,
  ClipboardList,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";

interface SessionUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role?: string;
}

interface SidebarProps {
  session: {
    user?: SessionUser;
  };
}

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/submit", label: "Submit Expense", icon: Upload },
  { href: "/history", label: "History", icon: ClipboardList },
];

const adminItems = [
  { href: "/review", label: "Review", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];

function getInitials(name?: string | null) {
  if (!name) return "U";
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function NavLinks({
  items,
  pathname,
  onNavigate,
}: {
  items: typeof navItems;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      {items.map((item) => {
        const isActive =
          item.href === "/"
            ? pathname === "/"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-gray-800 text-white"
                : "text-gray-400 hover:bg-gray-800 hover:text-white"
            }`}
          >
            <item.icon className="size-5" />
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

function SidebarContent({ session }: SidebarProps) {
  const pathname = usePathname();
  const isAdmin = session.user?.role === "admin";

  return (
    <div className="flex h-full flex-col">
      {/* Logo */}
      <div className="flex h-16 items-center gap-2 px-6">
        <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
          L
        </div>
        <span className="text-lg font-semibold text-white">
          Lionlive Expenses
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        <NavLinks items={navItems} pathname={pathname} />

        {isAdmin && (
          <>
            <div className="my-4 border-t border-gray-700" />
            <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
              Admin
            </p>
            <NavLinks items={adminItems} pathname={pathname} />
          </>
        )}
      </nav>

      {/* User info */}
      <div className="border-t border-gray-700 p-4">
        <div className="flex items-center gap-3">
          <Avatar className="size-9">
            <AvatarImage src={session.user?.image ?? undefined} />
            <AvatarFallback className="bg-gray-700 text-xs text-white">
              {getInitials(session.user?.name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 overflow-hidden">
            <p className="truncate text-sm font-medium text-white">
              {session.user?.name ?? "User"}
            </p>
            <Badge variant="secondary" className="mt-0.5 text-[10px]">
              {session.user?.role ?? "member"}
            </Badge>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-3 w-full justify-start text-gray-400 hover:bg-gray-800 hover:text-white"
          onClick={() => signOut({ callbackUrl: "/auth/signin" })}
        >
          <LogOut className="mr-2 size-4" />
          Sign out
        </Button>
      </div>
    </div>
  );
}

export function Sidebar({ session }: SidebarProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden h-screen w-64 flex-shrink-0 bg-gray-900 md:fixed md:inset-y-0 md:left-0 md:block">
        <SidebarContent session={session} />
      </aside>

      {/* Mobile header bar with hamburger */}
      <div className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b bg-gray-900 px-4 md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button variant="ghost" size="icon" className="text-white">
                <Menu className="size-5" />
                <span className="sr-only">Open menu</span>
              </Button>
            }
          />
          <SheetContent side="left" className="w-64 border-0 bg-gray-900 p-0">
            <SidebarContent session={session} />
          </SheetContent>
        </Sheet>
        <span className="text-sm font-semibold text-white">
          Lionlive Expenses
        </span>
      </div>
    </>
  );
}
