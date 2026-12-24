import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronLeft, ChevronRight, LayoutGrid, X } from "lucide-react";
import type { Question } from "./model";
import "./question-nav.css";

type Navigation = Pick<Question, "marks" | "pos"> & {
  jump: (position: number) => void;
};

function status(mark: boolean | null) {
  return mark === null ? "unanswered" : mark ? "correct" : "incorrect";
}

function Numbers({ marks, pos, jump }: Navigation) {
  return marks.map((mark, i) => {
    const current = i + 1 === pos;
    const Icon = mark ? Check : X;
    return (
      <button
        type="button"
        key={i}
        className="question-number"
        data-result={status(mark)}
        aria-current={current ? "step" : undefined}
        aria-label={`Question ${i + 1}, ${status(mark)}`}
        tabIndex={current ? 0 : -1}
        onClick={() => jump(i + 1)}
      >
        {i + 1}
        {mark !== null && <Icon aria-hidden="true" size={12} strokeWidth={3} />}
      </button>
    );
  });
}

// One tab stop per list. Move focus locally, then Enter/Space selects a card.
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const container = event.currentTarget;
  const button = event.target;
  if (!(button instanceof HTMLButtonElement)) return;
  const buttons = Array.from(container.querySelectorAll("button"));
  const index = buttons.indexOf(button);
  const columns = container.classList.contains("question-grid")
    ? getComputedStyle(container).gridTemplateColumns.split(" ").length
    : 0;
  const targets: Record<string, number> = {
    Home: 0,
    End: buttons.length - 1,
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
  };
  if (columns) {
    targets.ArrowUp = index - columns;
    targets.ArrowDown = index + columns;
  }
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  buttons[targets[event.key]]?.focus();
}

function AllQuestions({
  marks,
  pos,
  jump,
  close,
}: Navigation & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const current = dialog.querySelector<HTMLButtonElement>(
      '[aria-current="step"]',
    )!;
    current.focus({ preventScroll: true });
    current.scrollIntoView({ block: "center" });
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="all-questions"
      aria-label="All questions"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="map-body">
        <div className="map-header">
          <h3>All questions</h3>
          <button
            className="icon"
            aria-label="Close question list"
            onClick={close}
          >
            <X size={19} />
          </button>
        </div>
        <div className="map-counts">
          <span>
            <Check size={14} />
            {marks.filter((m) => m === true).length} correct
          </span>
          <span>
            <X size={14} />
            {marks.filter((m) => m === false).length} incorrect
          </span>
          <span>{marks.filter((m) => m === null).length} unanswered</span>
        </div>
        {marks.length > 40 && (
          <form
            className="jump-form"
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(
                new FormData(e.currentTarget).get("position"),
              );
              if (
                Number.isInteger(value) &&
                value >= 1 &&
                value <= marks.length
              )
                jump(value);
            }}
          >
            <input
              aria-label="Question number"
              name="position"
              inputMode="numeric"
              required
              type="number"
              min={1}
              max={marks.length}
              placeholder={`Question 1–${marks.length}`}
            />
            <button type="submit" className="btn">
              Go
            </button>
          </form>
        )}
        <div className="question-grid" onKeyDown={moveFocus}>
          <Numbers marks={marks} pos={pos} jump={jump} />
        </div>
      </div>
    </dialog>
  );
}

export function QuestionNav({ marks, pos, jump }: Navigation) {
  const [open, setOpen] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = strip.current;
    if (!list) return;
    const align = () => {
      // Size whole tiles to the available rail, including three-digit numbers.
      const width = list.clientWidth;
      if (!width) return;
      const count = Math.max(
        1,
        Math.min(marks.length, Math.floor((width + 6) / 48)),
      );
      list.style.setProperty(
        "--tile",
        Math.min(54, (width + 6) / count - 6) + "px",
      );
      const current = list.children[pos - 1] as HTMLElement;
      list.scrollLeft = current.offsetLeft - (width - current.offsetWidth) / 2;
    };
    align();
    let frame: number;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    });
    observer.observe(list);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [pos, marks.length]);
  if (marks.length < 2) return null;
  return (
    <nav aria-label="Question navigation" className="question-nav">
      <button
        className="number-control"
        type="button"
        aria-label="Previous question"
        title="Previous question"
        disabled={pos === 1}
        onClick={() => jump(pos - 1)}
      >
        <ChevronLeft size={19} />
      </button>
      <div className="number-strip" ref={strip} onKeyDown={moveFocus}>
        <Numbers marks={marks} pos={pos} jump={jump} />
      </div>
      <button
        className="number-control"
        type="button"
        aria-label="Next numbered question"
        title="Next question in order"
        disabled={pos === marks.length}
        onClick={() => jump(pos + 1)}
      >
        <ChevronRight size={19} />
      </button>
      <button
        type="button"
        aria-label="All questions"
        title="All questions"
        aria-haspopup="dialog"
        className="number-control show-all"
        onClick={() => setOpen(true)}
      >
        <LayoutGrid size={17} />
      </button>
      {open && (
        <AllQuestions
          marks={marks}
          pos={pos}
          close={() => setOpen(false)}
          jump={(position) => {
            setOpen(false);
            jump(position);
          }}
        />
      )}
    </nav>
  );
}
