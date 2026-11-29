import { useEffect } from "react";
import { brandStyle } from "../../lib/brand.js";

// Sets the brand colour on the whole page for as long as the caller is mounted (so dialogs
// and toasts, which render outside the layout, get it too), and puts the default back after.
export const useBrandTheme = (color) => {
  useEffect(() => {
    const style = brandStyle(color);

    if (!style) {
      return undefined;
    }

    const root = document.documentElement;

    Object.entries(style).forEach(([name, value]) => {
      root.style.setProperty(name, value);
    });

    return () => {
      Object.keys(style).forEach((name) => {
        root.style.removeProperty(name);
      });
    };
  }, [color]);
};
