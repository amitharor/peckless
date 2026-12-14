import { lazy, Suspense } from "react";
import { PracticeView } from "./practice/PracticeView.js";

const ConnectView = lazy(() =>
  import("./account/ConnectView.js").then((module) => ({ default: module.ConnectView })),
);

export function App() {
  if (window.location.pathname === "/connect") {
    return (
      <Suspense fallback={null}>
        <ConnectView />
      </Suspense>
    );
  }
  return <PracticeView />;
}
