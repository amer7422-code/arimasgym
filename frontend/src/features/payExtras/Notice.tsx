import type { ReactNode } from "react";
import { FormNotice } from "../../shared/ui/FormFeedback";

// PAY-EXTRAS-01: something to do soon that is not an error, with the step that settles it.
export default function Notice({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <FormNotice tone="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{message}</p>
        {action}
      </div>
    </FormNotice>
  );
}
