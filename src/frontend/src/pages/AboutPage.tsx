import AboutBlocks from "@/components/AboutBlocks";
import ErrorState from "@/components/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { documentFromBackend } from "@/lib/about";
import { useGetAboutDocument } from "@/lib/api";
import { useMemo } from "react";

/**
 * The public About page. Reads the saved rich-text document from the backend
 * and renders it in order: formatted text, inline images and embedded YouTube
 * players. Readable by everyone, signed in or not; editing lives in the admin
 * dashboard.
 */
export default function AboutPage() {
  const { data, isLoading, isError, refetch } = useGetAboutDocument();

  const nodes = useMemo(() => (data ? documentFromBackend(data) : []), [data]);

  return (
    <div data-ocid="about_page" className="container max-w-3xl py-10 sm:py-14">
      <header className="mb-8 border-b pb-6">
        <p className="text-sm font-medium uppercase tracking-wider text-accent">
          About
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold text-foreground sm:text-5xl">
          About In Stitches
        </h1>
        <p className="mt-3 text-lg text-muted-foreground">
          The story, the people, and the craft behind the community.
        </p>
      </header>

      {isLoading ? (
        <div data-ocid="about.loading_state" className="space-y-4">
          {Array.from({ length: 4 }, (_, i) => `about-skeleton-${i}`).map(
            (id) => (
              <Skeleton key={id} className="h-5 w-full" />
            ),
          )}
        </div>
      ) : isError ? (
        <ErrorState
          title="Couldn't load the About page"
          description="The About content failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="about.error_state"
        />
      ) : nodes.length === 0 ? (
        <div
          data-ocid="about.empty_state"
          className="rounded-xl border border-dashed bg-card p-10 text-center card-shadow"
        >
          <h2 className="font-display text-xl font-semibold text-foreground">
            Nothing here yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            The About page hasn't been written yet. Check back soon — or, if you
            are an admin, add some content from the admin dashboard.
          </p>
        </div>
      ) : (
        <article data-ocid="about.content" className="max-w-none">
          <AboutBlocks nodes={nodes} />
        </article>
      )}
    </div>
  );
}
