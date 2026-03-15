import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Sidebar } from "./sidebar";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  const sidebarSession = {
    user: {
      name: session?.user?.name,
      email: session?.user?.email,
      image: session?.user?.image,
      role: (session?.user as { role?: string })?.role ?? "member",
    },
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar session={sidebarSession} />

      {/* Main content */}
      <main className="md:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
