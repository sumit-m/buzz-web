// The line one types on: history, suggestions, and the keys a terminal has.
import {
  type KeyboardEvent,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { help } from "./client";
import { abandon, clear, interrupt, submit, typedBefore } from "./session";
import {
  type Channel,
  sharedStart,
  suggest,
  type Suggestion,
  type Suggestions,
} from "./suggest";
import styles from "./Terminal.module.css";

export type CommandLineHandle = { focus(): void };

export function CommandLine({
  running,
  channel,
  channels,
  onChange,
  ref,
}: {
  running: boolean;
  /** The channel on screen. */
  channel: string | undefined;
  channels: readonly Channel[];
  /** The line or its suggestions changed size. */
  onChange(): void;
  ref: Ref<CommandLineHandle>;
}) {
  const [text, setText] = useState("");
  const [card, setCard] = useState<Suggestions & { chosen: number }>();
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** How many commands back the line shows; 0 is the one being typed. */
  const back = useRef(0);
  const draft = useRef("");
  const asked = useRef(0);
  const id = useId();
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus({ preventScroll: true }),
  }));

  // biome-ignore lint/correctness/useExhaustiveDependencies: Only these change its size.
  useLayoutEffect(onChange, [text, card]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: The chosen one comes from the card.
  useEffect(() => {
    list.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [card]);

  const close = () => {
    asked.current++;
    setCard(undefined);
  };
  const type = (next: string) => {
    setText(next);
    requestAnimationFrame(() =>
      field.current?.setSelectionRange(next.length, next.length),
    );
  };
  const look = async (value: string) => {
    const mine = ++asked.current;
    const found = await suggest(value, help, {
      all: channels,
      current: channel,
    }).catch(() => undefined);
    return mine === asked.current ? found : undefined;
  };
  const insert = (start: number, { insert: value }: Suggestion) => {
    type(`${text.slice(0, start)}${value} `);
    close();
  };
  const complete = async () => {
    const found = await look(text);
    const [first] = found?.items ?? [];
    if (!found || !first) return;
    if (found.items.length === 1) {
      insert(found.start, first);
      return;
    }
    const shared = sharedStart(found.items);
    if (shared.length > text.length - found.start)
      type(text.slice(0, found.start) + shared);
    setCard({ ...found, chosen: 0 });
  };
  const edit = async (value: string) => {
    setText(value);
    back.current = 0;
    if (!card) return;
    const found = await look(value);
    if (found?.items.length) setCard({ ...found, chosen: 0 });
    else if (found) setCard(undefined);
  };
  const recall = (step: number) => {
    const before = typedBefore();
    const next = back.current + step;
    if (next < 0 || next > before.length) return;
    if (!back.current) draft.current = text;
    back.current = next;
    type(next ? (before.at(-next) ?? "") : draft.current);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, currentTarget: target } = event;
    // An input method uses these keys itself.
    if (event.nativeEvent.isComposing) return;
    const bare = !event.altKey && !event.metaKey && !event.shiftKey;
    const control = bare && event.ctrlKey;
    if (control && key === "c") {
      const selected =
        target.selectionStart !== target.selectionEnd ||
        !getSelection()?.isCollapsed;
      if (selected && getSelection()?.toString()) return;
      event.preventDefault();
      if (running) interrupt();
      else {
        abandon(text);
        setText("");
        back.current = 0;
        close();
      }
      return;
    }
    if (control && key === "l") {
      event.preventDefault();
      clear();
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (running) {
      if (key.length === 1 || key === "Enter") event.preventDefault();
      return;
    }
    if (card) {
      const chosen = card.items[card.chosen];
      const size = card.items.length;
      if (key === "Escape") close();
      else if (key === "ArrowDown" || key === "ArrowUp")
        setCard({
          ...card,
          chosen: (card.chosen + (key === "ArrowDown" ? 1 : -1) + size) % size,
        });
      else if ((key === "Tab" || key === "Enter") && chosen)
        insert(card.start, chosen);
      else return;
      event.preventDefault();
      return;
    }
    if (key === "Tab" && !event.shiftKey && text.trim()) {
      event.preventDefault();
      if (target.selectionStart === text.length) void complete();
    } else if (key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      back.current = 0;
      type(submit(text, channel));
    } else if (
      key === "ArrowUp" &&
      !text.slice(0, target.selectionStart).includes("\n")
    ) {
      event.preventDefault();
      recall(1);
    } else if (
      key === "ArrowDown" &&
      !text.slice(target.selectionEnd).includes("\n")
    ) {
      event.preventDefault();
      recall(-1);
    }
  };

  return (
    <div className={styles.line} data-running={running || undefined}>
      <div className={styles.typed}>
        <span className={styles.prompt} aria-hidden="true">
          ${" "}
        </span>
        {/* The copy behind the field gives it the height of what's typed. */}
        <div className={styles.field} data-text={`${text} `}>
          <textarea
            ref={field}
            rows={1}
            value={text}
            readOnly={running}
            aria-label="Command"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={!!card}
            aria-controls={`${id}-list`}
            aria-activedescendant={card ? `${id}-${card.chosen}` : undefined}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            enterKeyHint="go"
            onChange={(event) => void edit(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={close}
          />
        </div>
      </div>
      {card && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label="Suggestions"
          className={styles.card}
          style={{ "--typed": `${card.start + 2}ch` } as object}
        >
          {card.items.map((item, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: The line keeps the focus and its keys choose.
            <div
              key={item.insert}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === card.chosen}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => insert(card.start, item)}
            >
              <span>{item.label}</span>
              <span className={styles.muted}>{item.about}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
