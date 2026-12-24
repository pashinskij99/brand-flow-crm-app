import { CRMSidebar } from "@/components/crm-sidebar";
import { DashboardHeader } from "@/components/ui/dashboard-header";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider className="h-screen w-full">
      <CRMSidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <DashboardHeader />
        {children}
      </div>
    </SidebarProvider>
  );
}
