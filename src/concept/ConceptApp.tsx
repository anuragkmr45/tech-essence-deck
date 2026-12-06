"use client";

import { useEffect, useRef } from "react";
import { BODY } from "./body";
// plain JS module
import { init } from "./scene";
import { runIntro } from "./loader";
import "./concept.css";

export default function ConceptApp() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stopIntro = runIntro();
    el.innerHTML = BODY;
    const cleanup = init(el) as unknown as (() => void) | undefined;
    return () => {
      stopIntro();
      if (typeof cleanup === "function") cleanup();
      el.innerHTML = "";
    };
  }, []);

  return <div id="concept-root" ref={ref} />;
}
