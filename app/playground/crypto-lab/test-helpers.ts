// Re-exports for the test file so that it has one place to import mission data from.
import { TOY17, allPoints } from "./ec";
export { missions, rankFor, WORLDS } from "./missions";
export const allPointsCount = () => allPoints(TOY17).length;
