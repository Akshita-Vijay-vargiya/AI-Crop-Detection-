import { useState, useEffect } from "react";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { Landing } from "./pages/Landing";
import { DiseaseDetection } from "./pages/DiseaseDetection";
import { Results } from "./pages/Results";
import { Weather } from "./pages/Weather";
import {MandiRates} from "./pages/MandiRates";   // ✅ FIXED: no curly braces
import { HowItWorks } from "./pages/HowItWorks";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { DiseaseRisk } from "./pages/DiseaseRisk";
import { FarmManagement } from "./pages/FarmManagement";
import { GovernmentSchemes } from "./pages/GovernmentSchemes";
import { FloatingAgriMitra } from "./components/chat/FloatingAgriMitra";
// import { Signup } from "./pages/Signup";
// import { ForgotPassword } from "./pages/ForgotPassword";

export type DetectionResult = {
  scanId?: string | null;
  diseaseName: string;
  confidence: number;
  severity: "Low" | "Medium" | "High";
  cropType: string;
  image: string;
  treatments: {
    immediate: string[];
    organic: string[];
    chemical: string[];
    preventive: string[];
  };
  description: string;
  symptoms: string[];
};

function App() {
  const [currentPage, setCurrentPage] = useState("landing");
  const [detectionResult, setDetectionResult] = useState<DetectionResult | null>(null);
  const [chatScanId, setChatScanId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [riskPrefill, setRiskPrefill] = useState<{
    city?: string;
    crop?: string;
    farmName?: string;
    needsCityPrompt?: boolean;
  } | null>(null);

  // Enforce authentication for protected pages
  useEffect(() => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    const protectedPages = ["dashboard", "detect", "results", "weather", "mandi", "risk", "farms", "schemes"];
    if (protectedPages.includes(currentPage) && !token) {
      setCurrentPage("login");
    }
  }, [currentPage]);

  useEffect(() => {
    const apiUrl = import.meta.env.VITE_API_URL;
    if (!apiUrl) return;

    fetch(apiUrl)
      .then((res) => res.json())
      .then((data) => {
        console.log("✅ Backend connected:", data);
      })
      .catch((err) => {
        console.error("❌ Backend connection failed:", err);
      });
  }, []);

  const handleDetectionComplete = (result: DetectionResult) => {
    setDetectionResult(result);
    setCurrentPage("results");
  };

  const handleAskAgriMitra = (scanId: string | null = null) => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) {
      setCurrentPage("login");
      return;
    }
    setChatScanId(scanId || null);
    setChatOpen(true);
  };

  const handleOpenDiseaseRisk = (prefill: any = null) => {
    setRiskPrefill(prefill);
    setCurrentPage("risk");
  };

  const renderPage = () => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    const protectedPages = ["dashboard", "detect", "results", "weather", "mandi", "risk", "farms", "schemes"];

    if (protectedPages.includes(currentPage) && !token) {
      return <Login onNavigate={setCurrentPage} />;
    }

    switch (currentPage) {
      case "landing":
        return <Landing onNavigate={setCurrentPage} />;
      case "login":
        return <Login onNavigate={setCurrentPage} />;
      case "dashboard":
        return <Dashboard onNavigate={setCurrentPage} onAskAgriMitra={handleAskAgriMitra} />;
      case "detect":
        return (
          <DiseaseDetection
            onDetectionComplete={handleDetectionComplete}
            onNavigate={setCurrentPage}
          />
        );
      case "results":
        return (
          <Results
            result={detectionResult}
            onNavigate={setCurrentPage}
            onAskAgriMitra={handleAskAgriMitra}
          />
        );
      case "weather":
        return <Weather onNavigate={setCurrentPage} />;
      case "risk":
        return (
          <DiseaseRisk
            onNavigate={setCurrentPage}
            onAskAgriMitra={handleAskAgriMitra}
            prefill={riskPrefill}
            onClearPrefill={() => setRiskPrefill(null)}
          />
        );
      case "farms":
        return (
          <FarmManagement
            onNavigate={setCurrentPage}
            onOpenDiseaseRisk={handleOpenDiseaseRisk}
            onAskAgriMitra={handleAskAgriMitra}
          />
        );
      case "schemes":
        return <GovernmentSchemes onNavigate={setCurrentPage} />;
      case "mandi":
        return <MandiRates onNavigate={setCurrentPage} />;   // ✅ pass onNavigate if defined
      case "how-it-works":
        return <HowItWorks onNavigate={setCurrentPage} />;
      default:
        return <Landing onNavigate={setCurrentPage} />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-green-50 to-white">
      <Header currentPage={currentPage} onNavigate={setCurrentPage} />
      <main className="flex-1">{renderPage()}</main>
      <Footer onNavigate={setCurrentPage} currentPage={currentPage} />
      <FloatingAgriMitra
        isOpen={chatOpen}
        onToggle={() => setChatOpen((prev) => !prev)}
        onClose={() => setChatOpen(false)}
        scanId={chatScanId}
        onClearScanId={() => setChatScanId(null)}
        onRequireLogin={() => setCurrentPage("login")}
      />
    </div>
  );
}

export default App;
