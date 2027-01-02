// SALES-TEAM-01: how other screens reach the sales team, without loading what the page itself needs.

/** Any of these opens the page; the server decides what it shows. */
export const SALES_TEAM_READERS = [
  "sales.team.read",
  "sales.team.handover",
  "target.own",
] as const;
export const SALES_TEAM_HASH = "#/sales-team";
export const goToSalesTeam = (): void => {
  window.location.hash = SALES_TEAM_HASH;
};
