import React, { lazy, Suspense, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";

const App = lazy(() => import("./App"));
const Portfolio = lazy(() => import("./portfolio/Portfolio"));
const PortfolioAdmin = lazy(() => import("./portfolio/PortfolioAdmin"));

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

function Root() {
  const hash = useHash();
  // The gallery is the home page. The work log stays reachable at #/work but is not in the menu.
  const page = hash.startsWith("#/portfolio/admin") ? <PortfolioAdmin /> : hash.startsWith("#/work") ? <App /> : <Portfolio />;
  return <Suspense fallback={null}>{page}</Suspense>;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
