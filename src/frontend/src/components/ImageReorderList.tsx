import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type StagedImage, stagedImagePreview } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";

interface ImageReorderListProps {
  /** The staged images, in their current display order. */
  images: StagedImage[];
  /**
   * Called with the full reordered list whenever the author drags, uses the
   * keyboard move controls, or edits a caption. The parent owns the state.
   */
  onChange: (images: StagedImage[]) => void;
  /** Called when the author removes an image at the given index. */
  onRemove: (index: number) => void;
  /** Prefix for deterministic `data-ocid` markers, e.g. `edit_post`. */
  ocidPrefix: string;
  /** Accessible label for the list, e.g. "Post images". */
  label?: string;
  /** Disables every control while a save is in flight. */
  disabled?: boolean;
}

/** Move the item at `from` to `to`, returning a new array. */
function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length) return items;
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Shared image editing list used by every image edit surface. Each row renders
 * a drag handle, a thumbnail, an optional caption input, keyboard move
 * controls, and a remove control. Reordering works by mouse and touch drag
 * (pointer events) and by the keyboard-operable move up/down buttons, so
 * reordering is never drag-only. The component is controlled: it reports the
 * new order and caption edits back to its parent through `onChange`.
 */
export default function ImageReorderList({
  images,
  onChange,
  onRemove,
  ocidPrefix,
  label = "Images",
  disabled = false,
}: ImageReorderListProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const rowRefs = useRef<Array<HTMLLIElement | null>>([]);

  const handleCaptionChange = (index: number, caption: string) => {
    onChange(
      images.map((image, i) => (i === index ? { ...image, caption } : image)),
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    onChange(moveItem(images, index, target));
  };

  const endDrag = useCallback(() => {
    setDragIndex(null);
    setOverIndex(null);
  }, []);

  const handlePointerDown = (
    event: React.PointerEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragIndex(index);
    setOverIndex(index);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (dragIndex === null) return;
    const y = event.clientY;
    let target = dragIndex;
    for (let i = 0; i < rowRefs.current.length; i += 1) {
      const row = rowRefs.current[i];
      if (!row) continue;
      const rect = row.getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom) {
        target = i;
        break;
      }
      if (y < rect.top) {
        target = i;
        break;
      }
      target = i;
    }
    setOverIndex(target);
  };

  const handlePointerUp = () => {
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) {
      onChange(moveItem(images, dragIndex, overIndex));
    }
    endDrag();
  };

  return (
    <ul
      data-ocid={`${ocidPrefix}.image_list`}
      aria-label={label}
      className="space-y-2"
    >
      {images.map((image, index) => {
        const isDragging = dragIndex === index;
        const isDropTarget =
          dragIndex !== null && overIndex === index && dragIndex !== index;
        return (
          <li
            key={image.id}
            ref={(node) => {
              rowRefs.current[index] = node;
            }}
            data-ocid={`${ocidPrefix}.image_${index + 1}`}
            className={cn(
              "flex items-center gap-3 rounded-xl border bg-background p-2 transition-colors",
              isDragging && "opacity-60",
              isDropTarget && "border-primary ring-1 ring-primary",
            )}
          >
            <button
              type="button"
              data-ocid={`${ocidPrefix}.drag_handle_${index + 1}`}
              aria-label={`Reorder image ${index + 1}. Use the move up and move down buttons for keyboard reordering.`}
              disabled={disabled}
              onPointerDown={(e) => handlePointerDown(e, index)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={endDrag}
              className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GripVertical className="size-4" />
            </button>

            <img
              src={stagedImagePreview(image)}
              alt={image.caption?.trim() || `Attachment ${index + 1}`}
              className="size-14 shrink-0 rounded-lg border object-cover"
            />

            <div className="min-w-0 flex-1 space-y-1">
              <Label
                htmlFor={`${ocidPrefix}-caption-${index + 1}`}
                className="text-xs text-muted-foreground"
              >
                Caption (optional)
              </Label>
              <Input
                id={`${ocidPrefix}-caption-${index + 1}`}
                data-ocid={`${ocidPrefix}.caption_input_${index + 1}`}
                value={image.caption ?? ""}
                onChange={(e) => handleCaptionChange(index, e.target.value)}
                placeholder="Describe this image"
                maxLength={200}
                disabled={disabled}
                className="h-8 text-sm"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-ocid={`${ocidPrefix}.move_up_${index + 1}`}
                aria-label={`Move image ${index + 1} up`}
                onClick={() => handleMove(index, -1)}
                disabled={disabled || index === 0}
                className="size-8"
              >
                <ChevronUp className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-ocid={`${ocidPrefix}.move_down_${index + 1}`}
                aria-label={`Move image ${index + 1} down`}
                onClick={() => handleMove(index, 1)}
                disabled={disabled || index === images.length - 1}
                className="size-8"
              >
                <ChevronDown className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-ocid={`${ocidPrefix}.remove_image_${index + 1}`}
                aria-label={`Remove image ${index + 1}`}
                onClick={() => onRemove(index)}
                disabled={disabled}
                className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <X className="size-4" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
