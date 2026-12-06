// First-visit intro: braces draw, {a} mark appears, dark screen splits like curtains. ~1.8s.
const KEY = "ted-intro-seen";

export function runIntro(): () => void {
  if (typeof window === "undefined") return () => {};
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let seen = false;
  try { seen = sessionStorage.getItem(KEY) === "1" || localStorage.getItem(KEY) === "1"; } catch { /* storage blocked */ }
  const uncover = () => document.documentElement.classList.remove("ted-cover");
  if (reduce || seen) { uncover(); return () => {}; }
  try { sessionStorage.setItem(KEY, "1"); localStorage.setItem(KEY, "1"); } catch { /* ignore */ }

  const ns = "http://www.w3.org/2000/svg";
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true"); root.id = "ted-intro";
  root.style.cssText = "position:fixed;inset:0;z-index:100000;pointer-events:all;overflow:hidden";
  const half = (side: "l" | "r") => {
    const h = document.createElement("div");
    h.style.cssText = `position:absolute;top:0;bottom:0;${side === "l" ? "left:0" : "right:0"};width:50.5%;background:#0c0805;will-change:transform`;
    return h;
  };
  const L = half("l"), R = half("r");
  const mid = document.createElement("div");
  mid.style.cssText = "position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;will-change:opacity";
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;gap:clamp(10px,3vw,30px)";
  const brace = (d: string) => {
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 60 150");
    s.style.cssText = "height:clamp(120px,24vh,210px);width:auto;overflow:visible";
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "#ede8de");
    p.setAttribute("stroke-width", "2.4"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("pathLength", "1");
    p.style.strokeDasharray = "1"; p.style.strokeDashoffset = "1";
    s.appendChild(p);
    return { s, p };
  };
  const bl = brace("M48 4 C30 4 36 30 34 55 C33 68 28 74 14 75 C28 76 33 82 34 95 C36 120 30 146 48 146");
  const br = brace("M12 4 C30 4 24 30 26 55 C27 68 32 74 46 75 C32 76 27 82 26 95 C24 120 30 146 12 146");
  const a = document.createElement("div");
  a.textContent = "a";
  a.style.cssText = "font-family:'Fraunces',Georgia,serif;font-style:italic;font-weight:300;font-size:clamp(70px,16vh,120px);line-height:1;color:#ede8de;opacity:0;min-width:.6em;text-align:center";
  const name = document.createElement("div");
  name.textContent = "ANURAG KUMAR";
  name.style.cssText = "font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.4em;color:#b3a898;opacity:0";
  row.append(bl.s, a, br.s);
  mid.append(row, name);
  root.append(L, R, mid);
  document.body.appendChild(root);
  uncover();
  const prevOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";

  const ease = "cubic-bezier(.7,0,.2,1)";
  const anims: Animation[] = [];
  const go = (el: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => anims.push(el.animate(kf, { fill: "forwards", ...o }));
  go(bl.p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 650, easing: "ease-out" });
  go(br.p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 650, easing: "ease-out" });
  go(a, [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "scale(1)" }], { duration: 350, delay: 400, easing: "ease-out" });
  go(name, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 600 });
  go(mid, [{ opacity: 1 }, { opacity: 0 }], { duration: 350, delay: 1050, easing: "ease-in" });
  go(L, [{ transform: "translateX(0)" }, { transform: "translateX(-101%)" }], { duration: 750, delay: 1050, easing: ease });
  const last = R.animate([{ transform: "translateX(0)" }, { transform: "translateX(101%)" }], { duration: 750, delay: 1050, easing: ease, fill: "forwards" });
  anims.push(last);

  let done = false;
  const finish = () => {
    if (done) return; done = true;
    root.remove(); document.documentElement.style.overflow = prevOverflow;
  };
  last.onfinish = finish;
  const safety = window.setTimeout(finish, 3000);
  return () => { window.clearTimeout(safety); anims.forEach((x) => x.cancel()); finish(); };
}
