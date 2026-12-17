import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
// Fonts are bundled (SIL OFL 1.1), not loaded from Google Fonts, so the browser makes no
// third-party requests: a self-hosted deployment stays fully inside the customer's network.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
