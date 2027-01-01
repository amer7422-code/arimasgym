// SMALL-01.

export interface GuideResponse {
  id: string;
  title: string;
  section: string | null;
  /** Plain text; the screen keeps its lines and never reads it as markup. */
  body: string | null;
  videoUrl: string | null;
  sortOrder: number;
  /** False: only whoever manages the library sees it. */
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GuidesResponse {
  guides: GuideResponse[];
  actions: { manage: boolean };
}
