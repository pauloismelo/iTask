/** Light or dark is the browser's own: `dark` on the page, and the choice, if any, kept here. */
export const THEME_KEY = "theme";

/** Runs before the first paint: the chosen theme, or else the system's. */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.classList.toggle("dark",t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)})()`;

const system = () => window.matchMedia("(prefers-color-scheme: dark)");

function chosen() {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

function apply(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
}

export function chooseTheme(dark: boolean) {
  apply(dark);
  try {
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  } catch {
    // Storage may be refused: the choice then lasts as long as the page.
  }
}

/** Tells of each change: from the switch, from another tab, or from the system while nothing is chosen. */
export function watchTheme(changed: () => void) {
  const follow = () => {
    const theme = chosen();
    apply(theme ? theme === "dark" : system().matches);
  };
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  const media = system();
  media.addEventListener("change", follow);
  window.addEventListener("storage", follow);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", follow);
    window.removeEventListener("storage", follow);
  };
}
