/**
 * ASB brand tokens (pure, no React Native imports so they can be unit-tested).
 * ASB_BLUE is the EXISTING brand blue: it is the light-theme primary color since the first release, it is the color used by the web pages (web/*.html, #2d59ee),
 * and it matches the opaque blue of the official logo (median of the logo's blue pixels is rgb(45, 89, 235), the logo gradient runs about #3965FA to #204ADB). No new shade was introduced.
 */
export const ASB_BLUE = '#2D59EE';
export const ON_ASB_BLUE = '#FFFFFF';

const channel = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255); };
/** WCAG contrast ratio between two #RRGGBB colors. */
export const contrastRatio = (a: string, b: string): number => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
