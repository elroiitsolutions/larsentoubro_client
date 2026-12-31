import { Outlet } from "react-router-dom"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { MobileBottomNav } from "@/components/layout/MobileBottomNav"

export function SidebarLayout() {
    return (
        <SidebarProvider defaultOpen={false} className="h-dvh w-full overflow-hidden">
            <AppSidebar />
            <SidebarInset className="h-dvh w-full overflow-hidden flex flex-col min-w-0">
                <SiteHeader />
                <div className="flex-1 min-h-0 w-full px-3 sm:px-4 pt-2 pb-24 md:pb-4 flex flex-col overflow-y-auto overflow-x-hidden">
                    <div className="w-full min-w-0 flex-1 flex flex-col">
                        <Outlet />
                    </div>
                </div>
                {/* Mobile Fixed Bottom Navigation Bar */}
                <MobileBottomNav />
            </SidebarInset>
        </SidebarProvider>
    )
}
