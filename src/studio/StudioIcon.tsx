/** Vessel inside an orbit: the sidebar and card mark of the 3D Engineering Studio. */
export function StudioIcon({ size = 24 }: { size?: number }) {
  return (
    <svg className="studio-icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 7.2c0-2.6 8-2.6 8 0v9.6c0 2.6-8 2.6-8 0z" />
      <path d="M8 7.2c0 1.9 8 1.9 8 0" />
      <path d="M6 9.6C3.6 10.6 2 12 2 13.4c0 2.9 5.4 4.6 10.6 4.3" opacity=".75" />
      <path d="M18 9.6c2.4 1 4 2.4 4 3.8 0 1.5-1.5 2.7-3.7 3.5" opacity=".75" />
      <path d="m10.9 15.8 1.9 1.9-1.9 1.9" opacity=".75" />
    </svg>
  );
}
