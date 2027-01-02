// POINTS-01: how other screens reach the points, without loading what the page itself needs.

/** Either of these opens the page; the server decides what it shows. */
export const STAFF_POINTS_READERS = ["hr.points.own", "hr.points.read"] as const;
export const STAFF_POINTS_HASH = "#/hr/points";
export const goToStaffPoints = (): void => {
  window.location.hash = STAFF_POINTS_HASH;
};
