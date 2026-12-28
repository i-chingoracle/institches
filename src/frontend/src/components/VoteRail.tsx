import { Button } from "@/components/ui/button";
import { useVotePost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

interface VoteRailProps {
  postId: bigint;
  score: bigint;
}

function formatScore(score: bigint): string {
  const n = Number(score);
  if (Math.abs(n) >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(n);
}

export default function VoteRail({ postId, score }: VoteRailProps) {
  const vote = useVotePost();
  const [error, setError] = useState<string | null>(null);

  const handleVote = (value: bigint) => {
    setError(null);
    vote.mutate(
      { postId, value },
      {
        onError: (err) =>
          setError(
            err instanceof Error
              ? err.message
              : "Couldn't record your vote. Please try again.",
          ),
      },
    );
  };

  return (
    <div
      data-ocid="vote_rail"
      className="rail-reflow flex shrink-0 items-center gap-1 self-stretch rounded-l-2xl bg-accent/15 px-2 py-2 sm:w-12 sm:px-0 sm:py-3"
    >
      <Button
        variant="ghost"
        size="icon"
        data-ocid="vote_rail.upvote"
        aria-label="Upvote"
        className="size-8 rounded-full text-accent hover:bg-accent/20 hover:text-accent"
        onClick={() => handleVote(1n)}
      >
        <ChevronUp className="size-5" />
      </Button>
      <span
        data-ocid="vote_rail.score"
        className="text-sm font-semibold tabular-nums text-foreground"
      >
        {formatScore(score)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        data-ocid="vote_rail.downvote"
        aria-label="Downvote"
        className={cn(
          "size-8 rounded-full text-muted-foreground hover:bg-accent/20 hover:text-accent",
        )}
        onClick={() => handleVote(-1n)}
      >
        <ChevronDown className="size-5" />
      </Button>
      {error && (
        <span
          data-ocid="vote_rail.error_state"
          className="flex items-center gap-1 text-xs text-destructive"
        >
          <AlertCircle className="size-3.5 shrink-0" />
          <span className="min-w-0-safe break-safe">{error}</span>
        </span>
      )}
    </div>
  );
}
