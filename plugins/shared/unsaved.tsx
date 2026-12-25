/** Unsaved work on a page of ours: asked about before anything takes its
 * place, by the app's own dialog inside the app and by the browser's when the
 * tab is closed or loaded again. */
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import { AlertDialog } from "../../src/shared/design-system/ui/AlertDialog";
import { guardPage } from "../../web/app/departure";

type Decide = (proceed: boolean) => void;

export function useUnsavedWork(unsaved: boolean, description: ReactNode) {
  const [decide, setDecide] = useState<Decide>();
  useEffect(() => {
    if (!unsaved) return;
    const release = guardPage((next) => setDecide(() => next));
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      release();
      window.removeEventListener("beforeunload", warn);
      setDecide(undefined);
    };
  }, [unsaved]);
  const answer = (proceed: boolean) => {
    setDecide(undefined);
    decide?.(proceed);
  };
  return {
    /** Runs `leave` at once, or once the member gives the work up. */
    leaving(leave: () => void) {
      if (unsaved) setDecide(() => (proceed: boolean) => proceed && leave());
      else leave();
    },
    dialog: decide ? (
      <AlertDialog
        title="Discard your changes?"
        description={description}
        onClose={() => answer(false)}
        actions={
          <>
            <Button type="button" onClick={() => answer(false)}>
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => answer(true)}
            >
              Discard
            </Button>
          </>
        }
      />
    ) : null,
  };
}
