"use client";

import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = "leadify.theme";

/** Runs before first paint (inlined in <head>) to avoid a flash of the wrong theme. */
export const themeScript = `(function(){try{var t=localStorage.getItem("${KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

function apply(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function useTheme(): [ThemeChoice, (t: ThemeChoice) => void] {
  const [theme, setTheme] = useState<ThemeChoice>("system");

  useEffect(() => {
    setTheme((localStorage.getItem(KEY) as ThemeChoice | null) ?? "system");
  }, []);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  return [
    theme,
    (t) => {
      localStorage.setItem(KEY, t);
      apply(t);
      setTheme(t);
    },
  ];
}
