import { createRoot } from "react-dom/client";
import { App } from "./App";
import "../shared/fonts.css";
import "../shared/tokens.css";
import "./llamador.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(<App />);
