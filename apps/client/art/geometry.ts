import { cars } from "../../../packages/game-data/index.ts";

// Metres, except the rear/front contacts measured from the tail as a
// fraction of the side view. Both the slicer and projector use this grid.
export const layers = 28;
export const geometry = [
  { model: "plum", height: 1.58, radius: 0.33, rear: 0.171, front: 0.8 },
  { model: "swallow", height: 1.46, radius: 0.344, rear: 0.205, front: 0.786 },
  { model: "tide", height: 1.48, radius: 0.359, rear: 0.202, front: 0.761 },
  { model: "blaze", height: 1.37, radius: 0.392, rear: 0.225, front: 0.782 },
  { model: "meteor", height: 1.18, radius: 0.373, rear: 0.163, front: 0.755 },
  { model: "pine", height: 1.64, radius: 0.354, rear: 0.268, front: 0.815 },
].map((spec, id) => {
  const { len, width } = cars[id];
  const span = width * 1.06; // Existing visual allowance for mirrors.
  const step = spec.height / layers;
  return {
    ...spec,
    len,
    span,
    layers,
    rows: Math.round(len / step),
    columns: Math.round(span / step),
  };
});
