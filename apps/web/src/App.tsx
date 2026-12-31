import { lazy, Suspense } from "react";
import { isTouchScreen } from "./layout/touch.js";
import { PracticeView } from "./practice/PracticeView.js";

const ConnectView = lazy(() =>
  import("./account/ConnectView.js").then((module) => ({ default: module.ConnectView })),
);

// A touch screen gets the phone app, loaded on its own so a computer never
// downloads it.
const PhoneApp = lazy(() =>
  import("./phone/PhoneApp.js").then((module) => ({ default: module.PhoneApp })),
);

export function App() {
  if (window.location.pathname === "/connect") {
    return (
      <Suspense fallback={null}>
        <ConnectView />
      </Suspense>
    );
  }
  if (isTouchScreen()) {
    return (
      <Suspense fallback={null}>
        <PhoneApp />
      </Suspense>
    );
  }
  return <PracticeView />;
}
