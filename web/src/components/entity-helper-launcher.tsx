"use client";

/**
 * The "Ask helper" button in the rail, plus the Cmd/Ctrl-K shortcut. Tiny on
 * purpose: the dialog itself is loaded only when first opened, so the shared
 * bundle (gate G9) does not pay for it on every page.
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const EntityHelper = dynamic(() => import("./entity-helper").then((m) => m.EntityHelper), {
  ssr: false,
});

export function EntityHelperLauncher() {
  const [open, setOpen] = useState(false);
  // data-ready="true" marks the moment the shortcut listener is attached.
  // Before hydration a ⌘K press goes nowhere, so the e2e gates wait on this
  // attribute instead of racing it. Set on the DOM, not in state: nothing
  // renders differently because of it.
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    button.current?.setAttribute("data-ready", "true");
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        data-testid="helper-launcher"
        ref={button}
        onClick={() => setOpen(true)}
        className="w-full rounded border border-neutral-800 px-2 py-2 text-left text-xs text-neutral-300 hover:border-neutral-600"
      >
        Ask helper <span className="float-right text-neutral-400">⌘K</span>
      </button>
      {open && <EntityHelper onClose={() => setOpen(false)} />}
    </>
  );
}
