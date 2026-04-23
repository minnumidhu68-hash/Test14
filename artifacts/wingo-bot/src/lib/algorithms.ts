export type Color = "Red" | "Green" | "Violet";
export type Size = "Big" | "Small";

export function numberToColor(n: number): Color {
  if (n === 0 || n === 5) return "Violet";
  if ([1, 3, 7, 9].includes(n)) return "Green";
  return "Red";
}

export function numberToSize(n: number): Size {
  return n >= 5 ? "Big" : "Small";
}

export function numberMatchesColor(n: number, predicted: Color): boolean {
  if (n === 0) return predicted === "Red" || predicted === "Violet";
  if (n === 5) return predicted === "Green" || predicted === "Violet";
  return numberToColor(n) === predicted;
}
