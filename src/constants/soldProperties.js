// Closed listings remain accessible by their original links, not in available inventory.
const soldPropertyIds = new Set([22]); // Sotogrande Alto: golf and lake views, private spa

export const isPropertySold = (id) => soldPropertyIds.has(Number(id));
export const availableProperties = (properties) => properties.filter(({ id }) => !isPropertySold(id));
