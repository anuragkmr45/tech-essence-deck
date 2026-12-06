"use client";

import { useEffect } from "react";
import "./standalone.css";

export type XpItem = {
  period?: string;
  title: string;
  org?: string;
  blurb: string;
  bullets?: string[];
  tags?: string[];
  href?: string;
  num?: string;
};

export default function StandalonePage({ label, title, em, intro, items, timeline }: { label: string; title: string; em: string; intro: string; items: XpItem[]; timeline?: boolean }) {
  useEffect(() => {
    let cx = -100, cy = -100, rx = -100, ry = -100, hot = false, shown = false, raf = 0;
    const mk = (cls: string, txt?: string) => { const e = document.createElement("div"); e.className = cls; if (txt) e.textContent = txt; document.body.appendChild(e); return e; };
    const els: HTMLDivElement[] = [];
    let bl: HTMLDivElement, br: HTMLDivElement, dot: HTMLDivElement, lab: HTMLDivElement;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (!bl) { bl = mk("xp-cb", "{"); br = mk("xp-cb", "}"); dot = mk("xp-cd"); lab = mk("xp-cl", "VIEW"); els.push(bl, br, dot, lab); document.body.classList.add("xp-nocur"); tick(); }
      cx = e.clientX; cy = e.clientY; if (!shown) { shown = true; rx = cx; ry = cy; }
      hot = !!(e.target as HTMLElement | null)?.closest?.("a,button,.xp-card");
    };
    let gap = 16;
    const tick = () => {
      rx += (cx - rx) * 0.22; ry += (cy - ry) * 0.22; gap += ((hot ? 38 : 16) - gap) * 0.2;
      bl.style.transform = `translate3d(${rx - gap}px,${ry}px,0) translate(-50%,-52%)`;
      br.style.transform = `translate3d(${rx + gap}px,${ry}px,0) translate(-50%,-52%)`;
      dot.style.transform = `translate3d(${cx}px,${cy}px,0) translate(-50%,-50%) scale(${hot ? 0 : 1})`;
      lab.style.transform = `translate3d(${rx}px,${ry}px,0) translate(-50%,-50%)`;
      lab.style.opacity = hot ? "1" : "0"; [bl, br, dot].forEach((x) => (x.style.opacity = shown ? "1" : "0"));
      raf = requestAnimationFrame(tick);
    };
    document.addEventListener("pointermove", onMove);
    const onLeave = () => { shown = false; };
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => { document.removeEventListener("pointermove", onMove); document.documentElement.removeEventListener("mouseleave", onLeave); cancelAnimationFrame(raf); els.forEach((x) => x.remove()); document.body.classList.remove("xp-nocur"); };
  }, []);

  return (
    <main className="xp">
      <header className="xp-top">
        <a className="xp-logo" href="/"><span>{"{a}"}</span> anuragkmr45</a>
        <nav><a href="/">Home</a><a href="/experience">Experience</a><a href="/projects">Projects</a><a href="/#contact">Contact</a></nav>
      </header>
      <section className="xp-head">
        <div className="xp-lab">{label}</div>
        <h1>{title} <em>{em}</em></h1>
        <p>{intro}</p>
      </section>
      <section className={timeline ? "xp-list xp-tl" : "xp-list"}>
        {items.map((it, i) => {
          const Tag = it.href ? "a" : "div";
          return (
            <Tag key={i} className="xp-card" {...(it.href ? { href: it.href } : {})}>
              <div className="xp-meta">{it.period ?? it.num ?? String(i + 1).padStart(2, "0")}</div>
              <div className="xp-body">
                <h3>{it.title}</h3>
                {it.org ? <p className="xp-org">{it.org}</p> : null}
                <p>{it.blurb}</p>
                {it.bullets?.length ? <ul>{it.bullets.map((b) => <li key={b}>{b}</li>)}</ul> : null}
                {it.tags?.length ? <div className="xp-tags">{it.tags.map((t) => <em key={t}>{t}</em>)}</div> : null}
              </div>
            </Tag>
          );
        })}
      </section>
      <footer className="xp-foot"><a href="/">&larr; Back to the site</a></footer>
    </main>
  );
}
