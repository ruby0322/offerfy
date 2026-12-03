import { markFor, markPaths, monogram } from "@/components/employer-marks";

type Props = {
  company: string;
  /**
   * "xs" is the 19px tile the portrait 分流圖 puts beside a leak line, "sm"
   * the live board's 34px one; the default is the 42px list tile.
   */
  size?: "xs" | "sm" | "md";
};

/**
 * The employer's mark, or two letters on Offerfy's own paper when we have no
 * mark for it (5 of 90 boards — see components/employer-marks.ts).
 *
 * Always aria-hidden: the company name is already in the text beside it in
 * every call site, so announcing it again would read the employer twice.
 */
export default function EmployerLogo({ company, size = "md" }: Props) {
  const mark = markFor(company);
  return (
    <span
      className={`job-logo${size === "md" ? "" : ` job-logo-${size}`}`}
      aria-hidden="true"
    >
      {mark ? (
        <svg viewBox="0 0 24 24" fillRule={mark.fillRule}>
          {markPaths(mark.d, mark.hex, mark.parts).map((path) => (
            <path key={path.d} d={path.d} fill={path.fill} />
          ))}
        </svg>
      ) : (
        <span className="job-logo-mono">{monogram(company)}</span>
      )}
    </span>
  );
}
