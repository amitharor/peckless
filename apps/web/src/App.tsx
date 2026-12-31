import { lazy, Suspense } from "react";
import { useVisualViewport } from "./layout/viewport.js";
import { PracticeView } from "./practice/PracticeView.js";

const ConnectView = lazy(() =>
  import("./account/ConnectView.js").then((module) => ({ default: module.ConnectView })),
);

export function App() {
  useVisualViewport();
  if (window.location.pathname === "/connect") {
    return (
      <Suspense fallback={null}>
        <ConnectView />
      </Suspense>
    );
  }
  return <PracticeView />;
}
