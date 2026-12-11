export const THEME_KEY = "leadify.theme";

/**
 * Runs before first paint (inlined in <head>) to avoid a flash of the wrong theme.
 * Kept in a plain module so the server layout inlines the text itself, not a
 * reference to a client module.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;
