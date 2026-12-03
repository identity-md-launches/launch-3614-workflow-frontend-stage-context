import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { loadDeployment, makeWagmiConfig } from "./config";
import { App } from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
const queryClient = new QueryClient();

loadDeployment().then((d) => {
  const config = makeWagmiConfig(d);
  root.render(
    <StrictMode>
      <WagmiProvider config={config}>
        <QueryClientProvider client={queryClient}>
          <App d={d} />
        </QueryClientProvider>
      </WagmiProvider>
    </StrictMode>,
  );
}, (e) => {
  const p = document.createElement("p");
  p.className = "fatal";
  p.textContent = `this page could not load its deployment configuration: ${e instanceof Error ? e.message : String(e)}`;
  document.getElementById("root")!.replaceChildren(p);
});
