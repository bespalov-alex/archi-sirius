export const defaultGridStep = 8;
export let gridStep = defaultGridStep;
export function setGridStep(value) {
  gridStep = Number.isInteger(value) && value >= 1 && value <= 64 ? value : defaultGridStep;
}
export const snap = (value, free = false) => Math.round(value / (free ? 1 : gridStep)) * (free ? 1 : gridStep);
export const gridFloor = value => Math.floor(value / gridStep) * gridStep;
export const gridCeil = value => Math.ceil(value / gridStep) * gridStep;
