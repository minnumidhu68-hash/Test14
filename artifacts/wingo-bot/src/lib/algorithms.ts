export type Color = "Red" | "Green" | "Violet";
export type Size = "Big" | "Small";

export function numberToColor(n: number): Color {
  if (n === 0 || n === 5) return "Violet";
  if ([1, 3, 7, 9].includes(n)) return "Red";
  return "Green";
}

export function numberToSize(n: number): Size {
  return n >= 5 ? "Big" : "Small";
}
