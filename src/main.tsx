import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/global.css";
import { openLifeSpaceDB } from "./lib/database";

void openLifeSpaceDB().then((db) => db.close()).catch((error) => {
  console.error("LIFE IN SPACE local database initialization:", error);
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
