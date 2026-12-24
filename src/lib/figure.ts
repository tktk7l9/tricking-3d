/** The figures that can perform the tricks (the models are in src/character/models). */
export const FIGURE_IDS = ["man", "woman", "skeleton"] as const;
export type FigureId = (typeof FIGURE_IDS)[number];

export const DEFAULT_FIGURE: FigureId = "man";

export const FIGURE_LABEL: Record<FigureId, string> = {
  man: "男性",
  woman: "女性",
  skeleton: "骨格",
};

const STORAGE_KEY = "tricking-3d:figure";

/** The figure chosen on an earlier visit. Storage can be blocked; then it is the default one. */
export function loadFigureId(): FigureId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return FIGURE_IDS.find((id) => id === saved) ?? DEFAULT_FIGURE;
  } catch {
    return DEFAULT_FIGURE;
  }
}

export function saveFigureId(id: FigureId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
}
