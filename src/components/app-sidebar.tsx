"use client"

import * as React from "react"
import { NavLink } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"

import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import {
  LayoutDashboardIcon,
  FolderOpenIcon,
  UsersIcon,
  Settings2Icon,
  Trash2Icon,
  ArchiveIcon,
  Building2,
  FileText,
  QrCode,
  Layers,
} from "lucide-react"

import logoUrl from "@/assets/logo.png"

import { getDefaultAllowedPath, hasPagePermission } from "@/utils/navigation"

const data = {
  user: {
    name: "L&T User",
    email: "user@landt.com",
    avatar: "",
  },
  navMain: [
    {
      title: "Scanner",
      url: "/qr-scanner",
      icon: <QrCode />,
      isActive: false,
      items: [],
    },
    {
      title: "Split Tool Scanner",
      url: "/split-tool-scanner",
      icon: <Layers />,
      isActive: false,
      items: [],
    },
    {
      title: "Dashboard",
      url: "/dashboard",
      icon: <LayoutDashboardIcon />,
      isActive: false,
      items: [],
    },
    {
      title: "Projects",
      url: "/projects",
      icon: <FolderOpenIcon />,
      isActive: false,
      items: [],
    },
    {
      title: "Challan History",
      url: "/challans/history",
      icon: <FileText />,
      isActive: false,
      items: [],
    },
    {
      title: "Scrap",
      url: "/scrap",
      icon: <ArchiveIcon />,
      isActive: false,
      items: [],
    },
    {
      title: "Profile Management",
      url: "/profiles",
      icon: <Building2 />,
      isActive: false,
      items: [],
    },
    {
      title: "Trash",
      url: "/trash",
      icon: <Trash2Icon />,
      isActive: false,
      items: [],
    },
    {
      title: "Users",
      url: "/users",
      icon: <UsersIcon />,
      isActive: false,
      items: [],
    },
        // {
    //   title: "Reports & Audit",
    //   url: "/reports",
    //   icon: <BarChart3 />,
    //   isActive: false,
    //   items: [],
    // },
    // {
    //   title: "Login Report",
    //   url: "/reports/logins",
    //   icon: <FileText />,
    //   isActive: false,
    //   items: [],
    // },
    {
      title: "Settings",
      url: "/settings",
      icon: <Settings2Icon />,
    },
  ],
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { user } = useAuth()
  const { setOpen } = useSidebar()

  const filteredNavMain = React.useMemo(() => {
    if (user?.role === "Guest") {
      return [
        {
          title: "Scanner",
          url: "/qr-scanner",
          icon: <QrCode />,
          isActive: true,
          items: [],
        },
        {
          title: "Split Tool Scanner",
          url: "/split-tool-scanner",
          icon: <Layers />,
          isActive: false,
          items: [],
        }
      ]
    }
    if (user?.role === "Admin") {
      return data.navMain
    }
    if (user?.role === "Vendor") {
      return data.navMain.filter((item) => item.url === "/stores" || item.url === "/qr-scanner" || item.url === "/split-tool-scanner")
    }
    const adminOnlyUrls = [
      "/reports/logins",
    ];
    const allowed = user?.allowedPages || [];
    return data.navMain
      .filter((item) => {
        if (adminOnlyUrls.includes(item.url)) return false;
        if (item.url === "/users") {
          return Boolean(user?.canCreateUser || hasPagePermission(allowed, "/users"));
        }
        if (item.url === "/qr-scanner" || item.url === "/split-tool-scanner") return true;
        if (item.url === "/dashboard") return hasPagePermission(allowed, "/dashboard");
        if (item.url === "/projects") return hasPagePermission(allowed, "/projects");
        if (item.url === "/stores") return hasPagePermission(allowed, "/stores");
        if (item.url === "/profiles") return hasPagePermission(allowed, "/profiles");
        if (item.url === "/trash" || item.url === "/tools/trash") return hasPagePermission(allowed, "/trash");
        if (item.url === "/challans/history") return hasPagePermission(allowed, "/challans");
        if (item.url === "/scrap" || item.url === "/tools/scrap") return hasPagePermission(allowed, "/scrap");
        if (item.url === "/settings") return hasPagePermission(allowed, "/settings");
        return true;
      })
      .map((item) => {
        if (item.url === "/users" && user?.role !== "Admin") {
          return { ...item, title: "Subusers" };
        }
        return item;
      });
  }, [user])

  const currentUserData = React.useMemo(() => {
    if (!user) return data.user
    return {
      name: user.username || user.email,
      email: user.email,
      avatar: "",
    }
  }, [user])

  const homePath = React.useMemo(() => getDefaultAllowedPath(user), [user]);

  return (
    <Sidebar
      variant="sidebar"
      collapsible="icon"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      {...props}
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<NavLink to={homePath} />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-white p-1">
                <img src={logoUrl} alt="L&T Logo" className="w-full h-full object-contain" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">L&T Portal</span>
                <span className="truncate text-xs">{user?.role || "Enterprise"}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={filteredNavMain} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={currentUserData} />
      </SidebarFooter>
    </Sidebar>
  )
}
