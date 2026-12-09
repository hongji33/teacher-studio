export type PortfolioApp = {
  id: string;
  title: string;
  description: string;
  url: string;
  repo: string;
  category: string;
  /** Uploaded capture path in the repo (public/...) or an absolute image URL. Empty = automatic capture. */
  screenshot: string;
  visible: boolean;
  order: number;
  /** Public how-to, one step per line. Shown to everyone. */
  guide: string;
  /** Teacher-only note (passwords etc.). Kept in the Apps Script store and only sent to the admin page. */
  note?: string;
};

export type PortfolioData = {
  version: 1;
  categories: string[];
  apps: PortfolioApp[];
};
