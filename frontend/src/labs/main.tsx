import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SoundLab } from "./SoundLab";

const container = document.getElementById("root");

if (container === null) {
  throw new Error("Root element #root was not found");
}

createRoot(container).render(
  <StrictMode>
    <SoundLab />
  </StrictMode>,
);
