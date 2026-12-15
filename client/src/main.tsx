import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/ui/theme-provider";
import App from "./App";
import { initPosthog } from "@/lib/posthog";
import { captureFirstTouch } from "@/lib/signup-attribution";
import "./index.css";

initPosthog();
// Record where this visitor first came from (UTM / referrer), once.
captureFirstTouch();

createRoot(document.getElementById("root")!).render(
  <ThemeProvider defaultTheme="light" storageKey="tateo-theme">
    <App />
  </ThemeProvider>
);
