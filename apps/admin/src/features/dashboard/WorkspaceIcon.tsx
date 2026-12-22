import type { LucideIcon } from "lucide-react";

const artwork = {
  drafts: (
    <>
      <path opacity=".62" d="M8 9h15v20H8z" transform="rotate(-9 16 18)" />
      <rect x="9" y="6" rx="2.6" width="17.5" height="22.5" />
      <path
        d="M13 11h9m-9 4h6m-6 4h3"
        stroke="var(--tile)"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="m16 26 1.4-5L27.8 10.5q1.1-.9 2.4.2l1.6 1.6q1.1 1.2.1 2.3L21.3 25.1Z"
        fill="var(--tile)"
      />
      <path d="m18.4 23.9.55-2.4L29 11.44l2.2 2.2-10.1 10.05Z" />
    </>
  ),
  studio: (
    <>
      <path d="M17 5C18.8 13.1 20.8 15.25 29.4 17c-8.5 2.2-10.35 4-12.4 12.4C15 21 13 19 4.6 17 13.1 15 15 13 17 5Z" />
      <path
        d="M17 12q.8 4.8 5.8 5-5 .8-5.8 5.8Q16.3 18 11.2 17q5-1 5.8-5"
        fill="var(--tile)"
        opacity=".75"
      />
      <path d="M27 3q.7 5 5 5-4.3.6-5 5-.5-4.4-5-5 4.6-.6 5-5M8.7 22q.5 4.4 4.4 4.4-3.8.7-4.4 4.4Q8.1 27 4.3 26.4q4-.6 4.4-4.4" />
    </>
  ),
  sentences: (
    <>
      <path
        d="M22 13c5.2 0 9.6 3.3 9.6 8 0 2.1-1.1 3.7-3 5l1.1 3.8-5.3-1.6q-1.1.4-2.5.4c-5.5 0-9.1-3.1-9.1-7.6s4-8 9.2-8"
        opacity=".62"
      />
      <path d="M15.3 5.6c6.4 0 11.1 3.9 11.1 9.1s-4.8 9.2-11.1 9.2c-1.1 0-2.2-.1-3.2-.4L6 26.2l1.4-5.1A8.6 8.6 0 0 1 4 14.7C4 9.5 8.9 5.6 15.3 5.6" />
      {[10.5, 15.25, 20].map((x) => (
        <circle key={x} cx={x} cy="14.9" r="1.38" fill="var(--tile)" />
      ))}
    </>
  ),
  voice: (
    <>
      {[5, 11, 19, 12, 24, 15, 8, 4].map((h, i) => (
        <rect
          key={h}
          x={4.35 + i * 3.56}
          y={18 - h / 2}
          width="2.25"
          height={h}
          rx="1.125"
        />
      ))}
    </>
  ),
  wordlists: (
    <>
      <path
        d="M4.5 10q6-1.8 13.5 2 7.5-3.8 13.5-2v17.2q-6.7-1.8-13.5 1.5-6.8-3.3-13.5-1.5Z"
        opacity=".64"
      />
      <path d="M6 7.5Q12 6 17.3 10v16Q12 22.5 6 24ZM30 7.5Q24 6 18.7 10v16Q24 22.5 30 24Z" />
      <path
        d="M23.2 7.9q1.8-.6 3.6-.75v9.5L25 15l-1.8 1.85Z"
        fill="var(--tile)"
      />
    </>
  )
};

export type WorkspaceGlyph = keyof typeof artwork | LucideIcon;
export function WorkspaceIcon({ icon: Icon }: { icon: WorkspaceGlyph }) {
  return (
    <span
      aria-hidden="true"
      className="dashboard-launch"
      data-icon={typeof Icon === "string" ? Icon : undefined}
    >
      {typeof Icon === "string" ? (
        <svg viewBox="0 0 36 36" fill="currentColor">
          {artwork[Icon]}
        </svg>
      ) : (
        <Icon />
      )}
    </span>
  );
}
