import { createRoot } from "react-dom/client";

import { i18n, syncDocumentMeta } from "@/shared/config";

import { App } from "./App";

import "./styles/global.css";

// Мета-теги в index.html — EN-дефолт; после монтирования App синхронизируются
// под выбранный язык (и при каждой смене языка).
syncDocumentMeta();
i18n.on("languageChanged", syncDocumentMeta);

createRoot(document.getElementById("root")!).render(<App />);
