import type { ReactNode } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import type { ModuleKind } from "../../types/engineering";
import { moduleGroup } from "../../utils/moduleGroup";
import { VISIBLE_MODULE_OPTIONS } from "../../constants/modules";
import { ModuleIcon } from "../ui";
import { IconCpu, IconArrowLeft, IconArrowRight } from "../common/Icon";
import { agentVersionState } from "../../utils/agentReleases";
import { ambientBus } from "../ambient/ambientBus";
import { studioBus } from "../../studio/studioBus";
import { StudioIcon } from "../../studio/StudioIcon";
import { equipmentForModule } from "../../studio/core/equipment";
import megaLogo from "../../assets/mega-logo.png";

type Page = "modules" | "jobs";

interface SidebarProps {
  page: Page;
  workspaceModule: ModuleKind | null;
  onGoHome: () => void;
  onNavigate: (page: Page) => void;
  onSelectModule: (module: ModuleKind) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  agentSummary: { online: number | undefined; total: number; version?: string; latest?: string };
  mobileOpen?: boolean;
  onClose?: () => void;
}

/** Collapsed sidebar hides link labels, so give collapsed icons a tooltip. */
function NavItem({ collapsed, label, children }: { collapsed: boolean; label: string; children: ReactNode }) {
  if (!collapsed) return <>{children}</>;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip-content" side="right" sideOffset={8}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Sidebar({
  page,
  workspaceModule,
  onGoHome,
  onNavigate,
  onSelectModule,
  collapsed,
  onToggleCollapsed,
  agentSummary,
  mobileOpen = false,
  onClose,
}: SidebarProps) {
  const onModules = page === "modules" && !workspaceModule;

  return (
    <aside
      className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-open" : ""}`}
      aria-label="Workspace navigation"
    >
      <div className="sidebar-header">
        <button type="button" className="sidebar-brand" onClick={onGoHome} title="MEGA Engineering Suite" aria-label="MEGA home">
          <div className="sidebar-brand-logo">
            <img src={megaLogo} alt="Mega EPC" />
          </div>
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-name">MEGA</span>
            <span className="sidebar-brand-tag">ENGINEERING SUITE</span>
          </div>
        </button>
        <button
          type="button"
          className="sidebar-toggle"
          onClick={onClose ?? onToggleCollapsed}
          aria-label={onClose ? "Close navigation" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={onClose ? undefined : !collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {onClose ? "×" : collapsed ? <IconArrowRight size={13} /> : <IconArrowLeft size={13} />}
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Primary" style={{ "--app-nav-index": onModules ? 0 : workspaceModule ? Math.max(0, VISIBLE_MODULE_OPTIONS.findIndex(m => m.kind === moduleGroup(workspaceModule))) + 1 : 4 } as React.CSSProperties}>
        <span className="app-nav-indicator" aria-hidden="true" />
        <div>

          <NavItem collapsed={collapsed} label="Command Center">
            <button
              type="button"
              className={`sidebar-link ${onModules ? "sidebar-link-active" : ""}`}
              aria-label="Command Center" aria-current={onModules ? "page" : undefined}
              onClick={() => onNavigate("modules")}
            >
              <ModuleIcon kind="home" />
              <span>Command Center</span>
            </button>
          </NavItem>
          <div className="sidebar-section-title">Engineering</div>
          {VISIBLE_MODULE_OPTIONS.map((mod) => (
            <NavItem key={mod.kind} collapsed={collapsed} label={mod.title}>
              <button
                type="button"
                className={`sidebar-link sidebar-link-sub ${workspaceModule && moduleGroup(workspaceModule) === mod.kind ? "sidebar-link-active" : ""}`}
                aria-label={mod.title} aria-current={workspaceModule && moduleGroup(workspaceModule) === mod.kind ? "page" : undefined}
                onClick={() => onSelectModule(mod.kind)}
                onPointerEnter={() => ambientBus.highlight(mod.kind)}
                onPointerLeave={() => ambientBus.highlight(null)}
              >
                <ModuleIcon kind={mod.kind === "ShopTank" ? "shop" : mod.kind === "SiteTank" ? "site" : "hx"} />
                <span>{mod.title}</span>
              </button>
            </NavItem>
          ))}
        </div>

        <div>
          <div className="sidebar-section-title">Operations</div>
          <NavItem collapsed={collapsed} label="Jobs Dashboard">
            <button
              type="button"
              className={`sidebar-link ${page === "jobs" && !workspaceModule ? "sidebar-link-active" : ""}`}
              aria-label="Jobs Dashboard" aria-current={page === "jobs" && !workspaceModule ? "page" : undefined}
              onClick={() => onNavigate("jobs")}
            >
              <ModuleIcon kind="jobs" />
              <span>Jobs Dashboard</span>
            </button>
          </NavItem>
        </div>

        <div>
          <div className="sidebar-section-title">Visualization</div>
          <NavItem collapsed={collapsed} label="3D Engineering Studio">
            <button
              type="button"
              className="sidebar-link"
              aria-label="3D Engineering Studio" aria-haspopup="dialog"
              onClick={(e) => {
                const trigger = e.currentTarget;
                onClose?.();
                studioBus.open(workspaceModule ? equipmentForModule(workspaceModule) : "hx", trigger);
              }}
            >
              <StudioIcon />
              <span>3D Engineering Studio</span>
            </button>
          </NavItem>
        </div>
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-system-status">
          <span
            className={`sidebar-status-dot ${
              agentSummary.total === 0
                ? "sidebar-status-dot-warn"
                : agentSummary.online === 0
                  ? "sidebar-status-dot-error"
                  : ""
            }`}
          />
          <IconCpu size={13} />
          <span>
            {agentSummary.online === undefined
              ? "Not reported"
              : agentSummary.total === 0
              ? "No agent paired"
              : `${agentSummary.online}/${agentSummary.total} agent online`}
          </span>
        </div>
        {(agentSummary.online ?? 0) > 0 && (
          <div
            className={`sidebar-agent-version agent-version-${agentVersionState(agentSummary.version, agentSummary.latest)}`}
            title="The version of your Local Agent. Restart the agent to update it."
          >
            {agentSummary.version ? `Agent v${agentSummary.version}` : "Agent version not reported"}
            {agentVersionState(agentSummary.version, agentSummary.latest) === "latest" && " · latest"}
            {agentVersionState(agentSummary.version, agentSummary.latest) === "outdated" && ` · update to v${agentSummary.latest}`}
          </div>
        )}
      </div>
    </aside>
  );
}
