import type { ReactNode } from "react";

// The head of a section: its number in the page, a short label, and the
// title with its second half in gold.
export function SectionHead({
  num,
  label,
  title,
  turn,
  id,
  children,
}: {
  num: string;
  label: string;
  title: ReactNode;
  turn?: ReactNode;
  id: string;
  children?: ReactNode;
}) {
  return (
    <header className="sectionHead">
      <div className="sectionTitle">
        <p className="label">
          <span className="labelNum">{num}</span>
          {label}
        </p>
        <h2 id={id}>
          {title}
          {turn ? (
            <>
              {" "}
              <span className="turn">{turn}</span>
            </>
          ) : null}
        </h2>
      </div>
      {children ? <div className="sectionNote">{children}</div> : null}
    </header>
  );
}
