// How a race looks by the land it is run over: sky, ground, dust and light. Moved out of FlightScene.tsx on 2026-12-28.

export interface RaceLook { sky: string; zenith: string; ground: string; ground2: string; track: string; trail: string }
const RACE_LOOKS: Record<string, RaceLook> = {
  temperate: { sky: "#bcd4e6", zenith: "#4f86c6", ground: "#4f7a3c", ground2: "#6d8f48", track: "#8c7656", trail: "#6f5a42" },
  forest: { sky: "#b4cbd6", zenith: "#477bb0", ground: "#3d6634", ground2: "#55783f", track: "#7f6a4f", trail: "#5f4c39" },
  jungle: { sky: "#c4dbd2", zenith: "#3f8ab0", ground: "#2f6a35", ground2: "#4a8a40", track: "#86684a", trail: "#634c36" },
  swamp: { sky: "#b9c2a8", zenith: "#6a8a8a", ground: "#4f5a38", ground2: "#66704a", track: "#6f6248", trail: "#544a36" },
  desert: { sky: "#f0dcb8", zenith: "#6fa2d6", ground: "#d4b07a", ground2: "#c49a62", track: "#a8835a", trail: "#93704a" },
  ice: { sky: "#dfe9f1", zenith: "#86a9cf", ground: "#e9f0f4", ground2: "#cddbe5", track: "#9fb0bd", trail: "#b4c3cf" },
  volcanic: { sky: "#7a5a50", zenith: "#3a2a2a", ground: "#3d3632", ground2: "#4d3e34", track: "#2c2624", trail: "#3a2e28" },
  barren: { sky: "#d6cdbd", zenith: "#8a9aaa", ground: "#8a7f6c", ground2: "#a0937a", track: "#6f6556", trail: "#7d7060" },
  urban: { sky: "#c4ced8", zenith: "#5a7aa0", ground: "#4f6f45", ground2: "#647f52", track: "#5f6366", trail: "#6a5c48" },
  ocean: { sky: "#c6e0ec", zenith: "#3f86c8", ground: "#5a8a52", ground2: "#c8b88a", track: "#9a8462", trail: "#7a6448" },
};
export const raceLook = (biome: string) => RACE_LOOKS[biome] ?? RACE_LOOKS.temperate;
