export const siteYellow = '#EDAB18';

const rgb = Number.parseInt(siteYellow.slice(1), 16);
export const siteYellowRgb = { red: rgb >> 16, green: (rgb >> 8) & 255, blue: rgb & 255 };
