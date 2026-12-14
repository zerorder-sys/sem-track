"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Bell,
  BookCopy,
  BookOpen,
  Building2,
  Calculator,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  ChevronsLeft,
  ClipboardCheck,
  ClipboardList,
  FileChartColumn,
  Flag,
  FolderArchive,
  GraduationCap,
  Home,
  Layers3,
  LayoutDashboard,
  ListChecks,
  Menu,
  Megaphone,
  PanelLeftOpen,
  Settings,
  Shield,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { MarkLogo } from "@/components/ui/logo";
import { Appearance } from "@/components/ui/appearance";
import { Logout } from "./actions";
import { SubjectHelp } from "./subject-help";
import type { Actor } from "@/types/session";
import type { SubjectReference } from "@/types/academic";
import { useResource } from "@/lib/client";
const student = [
  ["dashboard", "Overview", LayoutDashboard],
  ["marks", "My marks", ClipboardList],
  ["semesters", "Semesters", Layers3],
  ["internal-marks", "Internal marks", BookOpen],
  ["analytics", "Performance analytics", Activity],
  ["results", "SGPA and CGPA", GraduationCap],
  ["backlogs", "Backlogs", Flag],
  ["calculator", "Target calculator", Calculator],
  ["announcements", "Announcements", Megaphone],
  ["profile", "Profile", UserRound],
  ["settings", "Settings", Settings],
] as const;
const admin = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["students", "Students", UsersRound],
  ["accounts", "Staff accounts", UserRound],
  ["classes", "Classes and batches", Building2],
  ["departments", "Departments", BookCopy],
  ["semesters", "Semesters", Layers3],
  ["subjects", "Subjects", BookOpen],
  ["examinations", "Examinations", CalendarDays],
  ["marks", "Marks management", ClipboardList],
  ["internal-marks", "Internal marks", BookOpen],
  ["verification", "Verification requests", ClipboardCheck],
  ["analytics", "Analytics", ChartNoAxesCombined],
  ["announcements", "Announcements", Megaphone],
  ["reports", "Reports", FileChartColumn],
  ["audit-logs", "Activity logs", ListChecks],
  ["schemes", "Academic settings", SlidersHorizontal],
  ["settings", "System settings", Settings],
] as const;
const spring = { type: "spring", stiffness: 420, damping: 38, mass: 0.7 } as const;
export function Shell({
  actor,
  base,
  branding,
  subjects,
  children,
}: {
  actor: Actor;
  base: string;
  branding: { appName: string; institutionName: string; logo: string };
  subjects: SubjectReference[];
  children: React.ReactNode;
}) {
  const path = usePathname(),
    isStaff = actor.role !== "STUDENT",
    links = isStaff
      ? admin.filter(([url]) => actor.role === "ADMIN" || !["accounts", "settings"].includes(url))
      : student;
  const [collapsed, setCollapsed] = useState(false),
    [open, setOpen] = useState(false);
  const title = links.find(([url]) => path === base + url)?.[1] ?? "Notifications";
  const { data, refresh } = useResource<{ unread: number }>(
    isStaff ? null : "/api/student/notifications?limit=1",
  );
  useEffect(() => {
    window.addEventListener("notices-read", refresh);
    return () => window.removeEventListener("notices-read", refresh);
  }, [refresh]);
  return (
    <div className={`app-shell ${collapsed ? "collapsed" : ""} ${open ? "drawer-open" : ""}`}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      {open && <button className="drawer-overlay" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside className="sidebar glass-regular" data-glass="press">
        <Link href={base + "dashboard"} className="logo" onClick={() => setOpen(false)}>
          {branding.logo ? (
            <span className="custom-logo" style={{ backgroundImage: `url("${branding.logo}")` }} />
          ) : (
            <MarkLogo />
          )}
          <span>{branding.appName}</span>
        </Link>
        <button className="mobile-close icon-btn" aria-label="Close menu" onClick={() => setOpen(false)}>
          <X size={18} />
        </button>
        <div className="side-caption">{isStaff ? "ADMINISTRATION" : "WORKSPACE"}</div>
        <nav aria-label="Workspace navigation">
          {links.map(([url, label, Icon]) => {
            const active = path === base + url;
            return (
              <Link
                title={label}
                key={url}
                aria-current={active ? "page" : undefined}
                className={`nav-link ${active ? "active" : ""}`}
                href={base + url}
                onClick={() => setOpen(false)}
              >
                {active && (
                  <motion.span layoutId="nav-active" className="nav-pill" transition={spring} aria-hidden="true" />
                )}
                <Icon size={17} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="side-end">
          <Logout />
          <button
            className="nav-link collapse"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <ChevronsLeft size={17} />}
            <span>Collapse sidebar</span>
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar glass-regular" data-glass="press">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-btn"
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>
            <Home size={15} />
            <ChevronRight size={12} />
            <span>{isStaff ? "Administration" : "Workspace"}</span>
            <ChevronRight size={12} />
            <strong>{title}</strong>
          </div>
          <div className="top-actions">
            <Appearance />
            {!isStaff && (
              <Link
                className="icon-btn notice-count"
                aria-label={`Notifications: ${data?.unread ?? 0} unread`}
                href="/student/notifications"
              >
                <Bell size={17} />
                {!!data?.unread && <i>{data.unread}</i>}
              </Link>
            )}
            <span className="avatar" title={actor.fullName}>
              {actor.fullName
                .split(" ")
                .slice(0, 2)
                .map((n) => n[0])
                .join("")}
            </span>
          </div>
        </header>
        <main id="main" className="content" key={path}>
          {children}
        </main>
        <footer className="workspace-foot">
          <span>
            {branding.institutionName} <b>/</b> {branding.appName}
          </span>
          <Link href="/privacy">
            <Shield size={13} /> Privacy
          </Link>
        </footer>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {links.slice(0, 3).map(([url, label, Icon]) => {
          const active = path === base + url;
          return (
            <Link className={active ? "active" : ""} href={base + url} key={url}>
              {active && (
                <motion.span
                  layoutId="nav-active-mobile"
                  className="nav-pill"
                  transition={spring}
                  aria-hidden="true"
                />
              )}
              <Icon size={18} />
              <span>{label}</span>
            </Link>
          );
        })}
        <button onClick={() => setOpen(!open)}>
          <FolderArchive size={18} />
          <span>More</span>
        </button>
      </nav>
      <SubjectHelp subjects={subjects} />
    </div>
  );
}
