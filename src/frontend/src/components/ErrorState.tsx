import { Button } from "@/components/ui/button";
import { AlertTriangle, RotateCw } from "lucide-react";

interface ErrorStateProps {
  /** Headline shown above the description. */
  title?: string;
  /** Short explanation of what failed and how the user can recover. */
  description?: string;
  /** Called when the user taps the retry action. Omit to hide the action. */
  onRetry?: () => void;
  /** Label for the retry action. */
  retryLabel?: string;
  /** data-ocid terminal token for this error state. */
  dataOcid?: string;
}

/**
 * Reusable query-failure state with a retry action. Used wherever an async
 * data view can fail so users never mistake a failed fetch for an empty
 * result. Distinct from empty states, which offer a "next step" rather than a
 * retry.
 */
export default function ErrorState({
  title = "Something went wrong",
  description = "We couldn't load this content. Please try again.",
  onRetry,
  retryLabel = "Try again",
  dataOcid = "error_state",
}: ErrorStateProps) {
  return (
    <div
      data-ocid={dataOcid}
      className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-6 py-12 text-center"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-6" />
      </span>
      <div className="max-w-md">
        <p className="font-display text-lg font-semibold text-foreground">
          {title}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          data-ocid={`${dataOcid}.retry_button`}
          onClick={onRetry}
          className="mt-1 rounded-full"
        >
          <RotateCw className="size-4" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
