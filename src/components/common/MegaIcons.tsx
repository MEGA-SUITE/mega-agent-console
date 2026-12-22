import type { SVGProps } from "react";

/**
 * MEGA engineering icon family.
 *
 * Shared grid: 24 x 24, 1.5 stroke, round caps and joins, currentColor, no fills. Live area is
 * 2.5-21.5. The three equipment icons are side elevations of the same assemblies as the card
 * renders (scripts/equipment-art/build_equipment.py): change one, change the other.
 */
export const MEGA_ICON_PATHS = {
  /** Operations console: display frame, duty gauge with needle, status line. */
  commandCenter: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M7.5 13a4.5 4.5 0 0 1 9 0 M12 13l2-2.5 M7.5 16.5h9",
  /** Shell between two flanged joints, dished ends, two nozzles, two saddles. */
  heatExchanger: "M6 8.5h12 M6 14.5h12 M6 6.75v9.5 M18 6.75v9.5 M6 8.5a3.5 3 0 0 0 0 6 M18 8.5a3.5 3 0 0 1 0 6 M9.25 8.5V5 M8 5h2.5 M14.75 8.5V5 M13.5 5H16 M9.25 14.5V19 M7.75 19h3 M14.75 14.5V19 M13.25 19h3",
  /** Vertical shell, dished heads at the tangent lines, top and side nozzle, legs on base plates. */
  shopTank: "M6.5 7.5v8 M17.5 7.5v8 M6.5 7.5a5.5 3 0 0 1 11 0Z M6.5 15.5a5.5 3 0 0 0 11 0Z M12 4.5v-2 M10.75 2.5h2.5 M17.5 11.5H20 M20 10.25v2.5 M8.25 17.75v3.75 M15.75 17.75v3.75 M7 21.5h2.5 M14.5 21.5H17",
  /** Shallow cone roof with vent, curved shell and course seam, stair climbing to the curb. */
  siteTank: "M3.5 9 12 5l8.5 4 M12 5V3 M3.5 9a8.5 2.25 0 0 0 17 0 M3.5 9v9.25a8.5 2.25 0 0 0 17 0V9 M3.5 13.75c.7 1.1 2.6 1.8 5 2.1 M8.75 20.3v-2.55h3V15.2h3v-2.55h3v-2",
  /** Job register sheet: two signed-off lines, one open. */
  jobsRegister: "M6.5 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7.75 8l1 1 1.75-2 M13 8h3.25 M7.75 12.5l1 1 1.75-2 M13 12.5h3.25 M8 17h2.25 M13 17h3.25",
} as const;

export type MegaIconName = keyof typeof MEGA_ICON_PATHS;

interface MegaIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
}

function icon(name: MegaIconName) {
  return function MegaIcon({ size = 24, ...props }: MegaIconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden={props["aria-label"] ? undefined : true} data-mega-icon={name} {...props}>
        <path d={MEGA_ICON_PATHS[name]} />
      </svg>
    );
  };
}

export const IconCommandCenter = icon("commandCenter");
export const IconHeatExchanger = icon("heatExchanger");
export const IconShopTank = icon("shopTank");
export const IconSiteTank = icon("siteTank");
export const IconJobsRegister = icon("jobsRegister");
