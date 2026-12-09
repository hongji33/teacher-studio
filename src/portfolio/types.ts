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
};

export type PortfolioData = {
  version: 1;
  categories: string[];
  apps: PortfolioApp[];
};
