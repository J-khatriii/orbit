const HEX = /^#[0-9a-f]{6}$/i;

// Text on the brand colour is white, so the colour must be dark enough to read it. This is the
// same rule the web app uses.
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

// The colour in lower case if white text is readable on it, otherwise null.
export const usableBrandColor = (hex) => {
  if (typeof hex !== "string" || !HEX.test(hex)) {
    return null;
  }

  return 1.05 / (luminance(hex) + 0.05) >= MIN_BRAND_CONTRAST ? hex.toLowerCase() : null;
};
