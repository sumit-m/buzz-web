/** The app's hover text on what isn't one of its own buttons, in place of the
 * browser's (`title`). */
import {
  type AriaAttributes,
  cloneElement,
  type PointerEventHandler,
  type ReactElement,
  useRef,
  useState,
} from "react";
import { Tooltip } from "../../src/shared/design-system/ui/Tooltip";

type Hinted = ReactElement<
  Pick<
    AriaAttributes,
    "aria-describedby" | "aria-expanded" | "aria-haspopup"
  > & { onPointerEnter?: PointerEventHandler<HTMLElement> }
>;

export function Hint({
  children,
  text,
}: {
  children: Hinted;
  text: string | undefined;
}) {
  return text ? (
    <Tooltip content={text} disableHoverablePopup>
      {children}
    </Tooltip>
  ) : (
    children
  );
}

const isCut = (element: Element) =>
  [element, ...element.querySelectorAll("*")].some(
    (one) => one.scrollWidth > one.clientWidth && one.clientWidth > 0,
  );

/** A name in full, only where there was no room for all of it. */
export function CutHint({
  children,
  text,
}: {
  children: Hinted;
  text: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const cut = useRef(false);
  return (
    <Tooltip
      content={text}
      disableHoverablePopup
      onOpenChange={(next) => setOpen(next && !!text && cut.current)}
      open={open}
    >
      {cloneElement(children, {
        onPointerEnter: (event) => {
          cut.current = isCut(event.currentTarget);
          children.props.onPointerEnter?.(event);
        },
      })}
    </Tooltip>
  );
}
