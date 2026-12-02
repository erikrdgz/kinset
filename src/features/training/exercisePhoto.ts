/** Empty training spaces provide atmosphere without posing as exercise instructions. */
export function workoutPhoto(name: string) {
  const file = /lower|leg/i.test(name) ? 'lower-body.jpg' : /upper|chest|back|shoulder|arm/i.test(name) ? 'upper-body.jpg' : 'equipment.jpg';
  return `${import.meta.env.BASE_URL}images/editorial/${file}`;
}