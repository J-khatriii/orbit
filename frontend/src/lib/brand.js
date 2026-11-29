const HEX = /^#[0-9a-f]{6}$/i;

// Text on the brand colour is white, so the colour must be dark enough to read it.
export const MIN_BRAND_CONTRAST = 4.5;

const channel = (value) => {
  const scaled = value / 255;

  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) => {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);

  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
};

// How readable white text is on this colour: 1 (not at all) to 21 (as good as it gets).
export const contrastWithWhite = (hex) => {
  return 1.05 / (luminance(hex) + 0.05);
};

export const isUsableBrandColor = (hex) => {
  return typeof hex === "string" && HEX.test(hex) && contrastWithWhite(hex) >= MIN_BRAND_CONTRAST;
};

const mix = (hex, percent, other) => {
  return `color-mix(in oklab, ${hex} ${percent}%, ${other})`;
};

// The theme variables for one brand colour: lighter shades mixed with white, darker ones with
// black. Returns undefined for a colour that can't be used, so callers keep the default blue.
export const brandStyle = (hex) => {
  if (!isUsableBrandColor(hex)) {
    return undefined;
  }

  return {
    "--color-brand-50": mix(hex, 8, "white"),
    "--color-brand-100": mix(hex, 15, "white"),
    "--color-brand-200": mix(hex, 30, "white"),
    "--color-brand-300": mix(hex, 50, "white"),
    "--color-brand-400": mix(hex, 72, "white"),
    "--color-brand-500": mix(hex, 88, "white"),
    "--color-brand-600": hex,
    "--color-brand-700": mix(hex, 82, "black"),
    "--color-brand-800": mix(hex, 66, "black"),
    "--color-brand-900": mix(hex, 52, "black"),
  };
};
