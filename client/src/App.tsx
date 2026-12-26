import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import ContractDetail from "./pages/ContractDetail";
import MissingContracts from "./pages/MissingContracts";
import Review from "./pages/Review";
import Overview from "./pages/Overview";
import Folder from "./pages/Folder";
import Focus from "./pages/Focus";
import NotFound from "./pages/NotFound";
import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider } from "@/contexts/AuthContext";
import { ContractsProvider } from "@/contexts/ContractsContext";
import { ContractDialogsProvider } from "@/contexts/ContractDialogsContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { LIST_PATH, INSIGHTS_PATH } from "@/lib/overview";

const queryClient = new QueryClient();

// The router adds this prefix itself; links inside the app never include it.
const basename = window.location.pathname.includes('/contracts/') ? '/contracts/' : '/';

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <ProtectedRoute>
          <ContractsProvider>
            <ContractDialogsProvider>
              <BrowserRouter basename={basename}>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route path="/" element={<Folder />} />
                    <Route path={INSIGHTS_PATH} element={<Overview />} />
                    <Route path={LIST_PATH} element={<Index />} />
                    <Route path="/contract/:id" element={<ContractDetail />} />
                    <Route path="/review" element={<Review />} />
                    <Route path="/focus" element={<Focus />} />
                    <Route path="/missing-contracts" element={<MissingContracts />} />
                    {/* The old coverage page is now part of the overview */}
                    <Route path="/coverage-matrix" element={<Navigate to={INSIGHTS_PATH} replace />} />
                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </BrowserRouter>
            </ContractDialogsProvider>
          </ContractsProvider>
        </ProtectedRoute>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
