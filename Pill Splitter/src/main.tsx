import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import PillSplitter from "./PillSplitter.tsx";

createRoot(document.getElementById("root")!).render(<PillSplitter />);
