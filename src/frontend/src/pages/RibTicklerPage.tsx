import { Button } from "@/components/ui/button";
import { useGetRibTicklers } from "@/lib/api";
import { ChevronLeft, ChevronRight, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";

function formatRelativeTime(createdAt: bigint): string {
  const seconds = Math.floor(
    (Date.now() - Number(createdAt) / 1_000_000) / 1000,
  );
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

export default function RibTicklerPage() {
  const { data, isLoading, isError, refetch } = useGetRibTicklers();
  const [index, setIndex] = useState(0);

  const ticklers = data ?? [];
  const current = ticklers[index];
  const hasPrevious = index > 0;
  const hasNext = index < ticklers.length - 1;

  return (
    <div data-ocid="ribtickler_page" className="container py-10">
      <div className="mx-auto max-w-2xl">
        <header className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-accent/10 px-4 py-1.5 text-sm font-medium text-accent">
            <Sparkles className="h-4 w-4" />
            Daily chuckle
          </div>
          <h1 className="font-display text-3xl font-semibold text-foreground sm:text-4xl">
            Rib Tickler
          </h1>
          <p className="mt-2 text-muted-foreground">
            A hand-picked cartoon from the InStitches community to brighten your
            day.
          </p>
        </header>

        <div className="rounded-3xl border bg-card p-6 card-shadow sm:p-8">
          {isLoading ? (
            <div
              data-ocid="ribtickler.loading_state"
              className="flex aspect-square w-full items-center justify-center rounded-2xl bg-muted/40"
            >
              <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <div
              data-ocid="ribtickler.error_state"
              className="flex flex-col items-center gap-4 py-12 text-center"
            >
              <p className="text-muted-foreground">
                We couldn&apos;t fetch a cartoon right now.
              </p>
              <Button
                data-ocid="ribtickler.retry_button"
                variant="outline"
                onClick={() => refetch()}
              >
                Try again
              </Button>
            </div>
          ) : current ? (
            <figure>
              <div className="overflow-hidden rounded-2xl bg-muted/30">
                <img
                  src={current.image.directURL}
                  alt="A cartoon from the InStitches Rib Tickler"
                  className="mx-auto max-h-[60vh] w-auto object-contain"
                />
              </div>
              <figcaption className="mt-4 text-center text-sm text-muted-foreground">
                Added {formatRelativeTime(current.createdAt)}
              </figcaption>
            </figure>
          ) : (
            <div
              data-ocid="ribtickler.empty_state"
              className="flex flex-col items-center gap-4 py-16 text-center"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted/50">
                <Sparkles className="h-8 w-8 text-muted-foreground" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">
                  No cartoons yet
                </h2>
                <p className="mt-1 text-muted-foreground">
                  The Admin hasn&apos;t added any Rib Tickler cartoons yet.
                  Check back soon for a chuckle.
                </p>
              </div>
            </div>
          )}

          {ticklers.length > 0 && (
            <div className="mt-6 flex items-center justify-center gap-4">
              <Button
                data-ocid="ribtickler.prev_button"
                variant="outline"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                disabled={!hasPrevious}
                aria-label="Newer cartoon"
                className="gap-2"
              >
                <ChevronLeft className="h-4 w-4" />
                Newer
              </Button>
              <span className="text-sm text-muted-foreground">
                {index + 1} of {ticklers.length}
              </span>
              <Button
                data-ocid="ribtickler.next_button"
                variant="outline"
                onClick={() =>
                  setIndex((i) => Math.min(ticklers.length - 1, i + 1))
                }
                disabled={!hasNext}
                aria-label="Older cartoon"
                className="gap-2"
              >
                Older
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
