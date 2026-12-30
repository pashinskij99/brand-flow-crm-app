import { CRMSidebar } from "@/components/crm-sidebar";
import { DashboardHeader } from "@/components/ui/dashboard-header";
import { SidebarProvider } from "@/components/ui/sidebar";
import { OnboardingGate } from "@/features/auth/components/onboarding-gate";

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
        <OnboardingGate>{children}</OnboardingGate>
      </div>
    </SidebarProvider>
  );
}
