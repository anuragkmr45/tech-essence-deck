"use client";

import { useEffect, useRef } from "react";
import { BODY } from "./body";
import { runIntro } from "./loader";
import "./concept.css";

// The page markup is rendered on the server so the hero paints before any JS runs.
// The three.js scene is loaded as a separate chunk and attached afterwards.
export default function ConceptApp() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const stopIntro = runIntro();
    import("./scene").then(({ init }) => {
      if (cancelled) return;
      cleanup = init(el) as unknown as (() => void) | undefined;
    });
    return () => {
      cancelled = true;
      stopIntro();
      if (typeof cleanup === "function") cleanup();
      el.innerHTML = BODY;
    };
  }, []);

  return <div id="concept-root" ref={ref} dangerouslySetInnerHTML={{ __html: BODY }} suppressHydrationWarning />;
}
