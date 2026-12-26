import type { PermitMark } from "../hr/hrShared";
import { PERMIT_KINDS, permitText, say } from "./shiftRequestsShared";

// SHIFT-SWAP-01: the approved permits of a day in the attendance lists, so nobody asks why a late arrival is not counted.
export default function PermitMarks({
  permits,
  isArabic,
  timeZone,
}: {
  permits: PermitMark[];
  isArabic: boolean;
  timeZone?: string;
}) {
  return (
    <>
      {permits.map((permit) => (
        <span className="block text-xs text-sky-700" key={permit.id}>
          {`${say(PERMIT_KINDS[permit.kind], isArabic)}: ${permitText(permit, timeZone, isArabic)}`}
        </span>
      ))}
    </>
  );
}
