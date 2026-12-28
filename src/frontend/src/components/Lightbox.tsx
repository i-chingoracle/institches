import type { PostImage } from "@/lib/backend";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

interface LightboxProps {
  images: PostImage[];
  initialIndex: number;
  onClose: () => void;
}

/**
 * Full-screen image lightbox with prev/next navigation, a close button, and
 * keyboard support (Esc closes, arrow keys navigate). Renders the image at
 * `initialIndex` and keeps focus trapped inside while open.
 */
export default function Lightbox({
  images,
  initialIndex,
  onClose,
}: LightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const count = images.length;
  const hasPrev = count > 1;
  const hasNext = count > 1;

  const goPrev = useCallback(() => {
    setIndex((i) => (i - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    setIndex((i) => (i + 1) % count);
  }, [count]);

  useEffect(() => {
    dialogRef.current?.showModal();
    closeRef.current?.focus();
  }, []);

  // Lock body scroll while the lightbox is open.
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  const current = images[index];

  return (
    <dialog
      ref={dialogRef}
      data-ocid="lightbox"
      aria-label="Image viewer"
      className="fixed inset-0 z-50 m-auto flex h-full w-full items-center justify-center bg-transparent p-4 backdrop:bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          goPrev();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          goNext();
        }
      }}
    >
      <button
        ref={closeRef}
        data-ocid="lightbox.close_button"
        type="button"
        aria-label="Close image viewer"
        onClick={onClose}
        className="absolute right-4 top-4 z-10 flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <X className="size-6" />
      </button>

      {hasPrev && (
        <button
          data-ocid="lightbox.prev_button"
          type="button"
          aria-label="Previous image"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          className="absolute left-4 top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ChevronLeft className="size-6" />
        </button>
      )}

      {hasNext && (
        <button
          data-ocid="lightbox.next_button"
          type="button"
          aria-label="Next image"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          className="absolute right-4 top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ChevronRight className="size-6" />
        </button>
      )}

      <figure className="flex max-h-full max-w-full flex-col items-center gap-3">
        <img
          src={current.blob.getDirectURL()}
          alt={current.caption?.trim() || `Post ${index + 1} of ${count}`}
          className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
        />
        {current.caption?.trim() ? (
          <figcaption
            data-ocid="lightbox.caption"
            className="max-w-2xl rounded-xl bg-white/10 px-4 py-2 text-center text-sm text-white"
          >
            {current.caption.trim()}
          </figcaption>
        ) : null}
        {count > 1 && (
          <figcaption className="rounded-full bg-white/10 px-4 py-1 text-sm text-white">
            {index + 1} / {count}
          </figcaption>
        )}
      </figure>
    </dialog>
  );
}
