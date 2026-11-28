export const gridStep = 22;
export const snap = (value, free = false) => Math.round(value / (free ? 1 : gridStep)) * (free ? 1 : gridStep);
export const gridFloor = value => Math.floor(value / gridStep) * gridStep;
export const gridCeil = value => Math.ceil(value / gridStep) * gridStep;
