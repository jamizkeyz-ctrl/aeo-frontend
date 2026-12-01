"use client";

import React, { useState, useEffect, Suspense, useCallback, useMemo } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import Script from "next/script";
import { 
  BarChart3, 
  Search, 
  ArrowLeft, 
  Share2, 
  Printer, 
  Copy, 
  Check, 
  ExternalLink, 
  Loader2, 
  Swords, 
  AlertCircle, 
  Code2, 
  Mail, 
  Globe, 
  TrendingUp, 
  FileText, 
  User,
  UserPlus, 
  LogOut, 
  Trophy, 
  Minus, 
  Sparkles, 
  Zap, 
  ChevronRight, 
  ChevronDown, 
  ArrowRight, 
  CheckCircle2, 
  History, 
  Clock, 
  ExternalLink as OpenIcon, 
  Crown, 
  Flame,
  Bot,
  Filter,
  Download,
  FileSpreadsheet,
  FileCode2
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import AuthModal from "@/components/AuthModal";
import PricingModal from "@/components/PricingModal";
import PulseCitationLogo from "@/components/PulseCitationLogo";

// The audit engine is no longer called from the browser. /api/audit holds
// the engine key, verifies the session and enforces the quota server-side.

const AI_ENGINES = [
  { id: "all", name: "All Answer Engines", badge: "Aggregate" },
  { id: "chatgpt", name: "ChatGPT Search", badge: "OpenAI", color: "text-emerald-400 border-emerald-500/30 bg-emerald-950/40" },
  { id: "perplexity", name: "Perplexity AI", badge: "Perplexity", color: "text-sky-400 border-sky-500/30 bg-sky-950/40" },
  { id: "claude", name: "Claude 3.5", badge: "Anthropic", color: "text-amber-400 border-amber-500/30 bg-amber-950/40" },
  { id: "google", name: "Google AI Overviews", badge: "Google", color: "text-purple-400 border-purple-500/30 bg-purple-950/40" }
];

/**
 * With "All Answer Engines" selected every prompt appears once per engine, so
 * the table shows four identical-looking rows with different verdicts. This
 * badge is the only thing that says which engine produced which result.
 */
function EngineBadge({ engine }: { engine?: string }) {
  const match = AI_ENGINES.find((e) => e.id === (engine || "").toLowerCase());
  return (
    <span
      className={`whitespace-nowrap rounded border px-2 py-1 text-[11px] font-bold ${
        match?.color || "border-slate-700 bg-slate-800/60 text-slate-400"
      }`}
    >
      {match?.name || engine || "General"}
    </span>
  );
}

const PRESET_BENCHMARKS = [
  {
    title: "Linear vs Jira",
    brandA: "Linear",
    domainA: "linear.app",
    brandB: "Jira",
    domainB: "atlassian.com/software/jira",
    category: "Issue Tracking & Project Management"
  },
  {
    title: "Supabase vs Firebase",
    brandA: "Supabase",
    domainA: "supabase.com",
    brandB: "Firebase",
    domainB: "firebase.google.com",
    category: "Backend-as-a-Service & Databases"
  },
  {
    title: "Notion vs Obsidian",
    brandA: "Notion",
    domainA: "notion.so",
    brandB: "Obsidian",
    domainB: "obsidian.md",
    category: "Knowledge Management & Note Taking"
  }
];

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabase = createClient();

  const [mode, setMode] = useState<"single" | "compare">("single");
  const [activeReportTab, setActiveReportTab] = useState<"overview" | "remediation">("overview");
  const [activeInteractiveTab, setActiveInteractiveTab] = useState<"sov" | "competitor" | "remediation">("sov");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [selectedEngine, setSelectedEngine] = useState<string>("all");

  // Auth & Profile States
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<"signin" | "signup">("signin");
  const [isPricingOpen, setIsPricingOpen] = useState(false);

  // History & Monitoring States
  const [auditHistory, setAuditHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [monitoredBrandIds, setMonitoredBrandIds] = useState<Set<string>>(new Set());
  const [monitoringLoading, setMonitoringLoading] = useState<string | null>(null);

  // Input Form States
  const [brandA, setBrandA] = useState("");
  const [domainA, setDomainA] = useState("");
  const [brandB, setBrandB] = useState("");
  const [domainB, setDomainB] = useState("");
  const [category, setCategory] = useState("");

  // Job & Execution States
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "processing" | "completed" | "failed">("idle");
  const [summaryData, setSummaryData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // UI States
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedOutreachIdx, setCopiedOutreachIdx] = useState<number | null>(null);
  const [copiedUrlIdx, setCopiedUrlIdx] = useState<number | null>(null);

  // Static marketing shell lives in the server-rendered page. Hide it while a
  // report or signed-in workspace is on screen, without unmounting server HTML.
  useEffect(() => {
    const active = Boolean(summaryData) || Boolean(user);
    document.body.dataset.workspace = active ? "active" : "idle";
    return () => { document.body.dataset.workspace = "idle"; };
  }, [summaryData, user]);

  const currentDate = new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });

  const fetchUserProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();
      if (!error && data) {
        setProfile(data);
      }
    } catch (err) {
      console.error("Profile fetch error:", err);
    }
  }, [supabase]);

  const fetchAuditHistory = useCallback(async (userId?: string) => {
    if (!userId) {
      setAuditHistory([]);
      return;
    }

    try {
      setLoadingHistory(true);
      const { data, error } = await supabase
        .from("audit_jobs")
        .select("id, created_at, target_brand, target_domain, audit_type, category, share_of_voice, status, summary_payload")
        .eq("created_by", userId)
        .order("created_at", { ascending: false })
        .limit(10);

      if (!error && data) {
        setAuditHistory(data);
      }

      const { data: monitors } = await supabase
        .from("monitored_brands")
        .select("brand_name, is_active")
        .eq("user_id", userId)
        .eq("is_active", true);

      if (monitors) {
        setMonitoredBrandIds(new Set(monitors.map((m) => m.brand_name)));
      }
    } catch (err) {
      console.error("Failed to fetch history:", err);
    } finally {
      setLoadingHistory(false);
    }
  }, [supabase]);

  const toggleBrandMonitoring = async (item: any) => {
    if (!user) {
      setAuthInitialMode("signin");
      setIsAuthOpen(true);
      return;
    }

    if (profile?.tier !== "agency" && profile?.tier !== "pro") {
      setIsPricingOpen(true);
      return;
    }

    try {
      setMonitoringLoading(item.id);
      
      const { data: existing } = await supabase
        .from("monitored_brands")
        .select("id, is_active")
        .eq("user_id", user.id)
        .eq("brand_name", item.target_brand)
        .single();

      if (existing) {
        await supabase
          .from("monitored_brands")
          .update({ is_active: !existing.is_active })
          .eq("id", existing.id);
      } else {
        await supabase
          .from("monitored_brands")
          .insert({
            user_id: user.id,
            brand_name: item.target_brand,
            brand_domain: item.target_domain,
            category: item.category || "General",
            is_active: true,
            last_sov: item.share_of_voice || 0,
          });
      }

      await fetchAuditHistory(user.id);
    } catch (err) {
      console.error("Failed to toggle brand monitoring:", err);
    } finally {
      setMonitoringLoading(null);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const activeUser = session?.user ?? null;
      setUser(activeUser);
      if (activeUser) {
        fetchUserProfile(activeUser.id);
        fetchAuditHistory(activeUser.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const activeUser = session?.user ?? null;
      setUser(activeUser);
      if (activeUser) {
        fetchUserProfile(activeUser.id);
        fetchAuditHistory(activeUser.id);
      } else {
        setAuditHistory([]);
        setProfile(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [fetchAuditHistory, fetchUserProfile, supabase]);

  useEffect(() => {
    const reportParam = searchParams.get("report");
    if (reportParam && reportParam !== jobId) {
      setJobId(reportParam);
      setStatus("processing");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!jobId || status !== "processing") return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/audit/${jobId}`, { cache: "no-store" });
        if (!res.ok) return;

        const data = await res.json();
        if (data.status === "completed" && data.summary) {
          const s = data.summary;
          setSummaryData(s);
          
          if (s.brand_a_summary && s.brand_b_summary) {
            setMode("compare");
            if (s.brand_a_summary.target_brand) setBrandA(s.brand_a_summary.target_brand);
            if (s.brand_a_summary.target_domain) setDomainA(s.brand_a_summary.target_domain);
            if (s.brand_b_summary.target_brand) setBrandB(s.brand_b_summary.target_brand);
            if (s.brand_b_summary.target_domain) setDomainB(s.brand_b_summary.target_domain);
          } else {
            setMode("single");
            if (s.target_brand) setBrandA(s.target_brand);
            if (s.target_domain) setDomainA(s.target_domain);
          }

          if (s.category) setCategory(s.category);
          setStatus("completed");
          if (user) {
            fetchAuditHistory(user.id);
            fetchUserProfile(user.id);
          }
          clearInterval(interval);
        } else if (data.status === "failed") {
          setError(data.error || "Batch execution failed.");
          setStatus("failed");
          clearInterval(interval);
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [jobId, status, user, fetchAuditHistory, fetchUserProfile]);

  const handleStartAudit = async (e?: React.FormEvent, customPayload?: any) => {
    if (e) e.preventDefault();

    if (profile && profile.tier === "free" && profile.audits_used >= profile.audits_limit) {
      setIsPricingOpen(true);
      return;
    }

    setStatus("processing");
    setError(null);
    setSummaryData(null);

    const bA = customPayload ? customPayload.brand_a_name : brandA;
    const dA = (customPayload ? customPayload.brand_a_domain : domainA).replace(/^https?:\/\//, "").replace(/\/$/, "");
    const bB = customPayload ? customPayload.brand_b_name : brandB;
    const dB = (customPayload ? customPayload.brand_b_domain : domainB).replace(/^https?:\/\//, "").replace(/\/$/, "");
    const cat = customPayload ? customPayload.category : category;
    const currentMode = customPayload ? (customPayload.isCompare ? "compare" : "single") : mode;

    // user_id is intentionally absent: /api/audit reads it from the verified
    // session, so an audit can no longer be attributed to someone else.
    const payload = currentMode === "compare"
      ? {
          mode: "compare",
          brand_a_name: bA,
          brand_a_domain: dA,
          brand_b_name: bB,
          brand_b_domain: dB,
          category: cat,
        }
      : {
          mode: "single",
          target_brand: bA,
          target_domain: dA,
          category: cat,
        };

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // The quota is now enforced on the server; surface its verdict.
        if (res.status === 402) {
          setStatus("idle");
          setIsPricingOpen(true);
          return;
        }
        throw new Error(data?.error || "Failed to start audit job.");
      }
      setJobId(data.job_id);
      router.push(`?report=${data.job_id}`);
    } catch (err: any) {
      setStatus("failed");
      setError(err.message || "An unexpected error occurred.");
    }
  };

  const handleApplyPreset = (preset: typeof PRESET_BENCHMARKS[0]) => {
    setMode("compare");
    setBrandA(preset.brandA);
    setDomainA(preset.domainA);
    setBrandB(preset.brandB);
    setDomainB(preset.domainB);
    setCategory(preset.category);

    handleStartAudit(undefined, {
      isCompare: true,
      brand_a_name: preset.brandA,
      brand_a_domain: preset.domainA,
      brand_b_name: preset.brandB,
      brand_b_domain: preset.domainB,
      category: preset.category
    });
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setAuditHistory([]);
    setProfile(null);
  };

  const handleShareLink = () => {
    const permUrl = `${window.location.origin}?report=${jobId}`;
    navigator.clipboard.writeText(permUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const scrollToEngine = () => {
    document.getElementById("engine")?.scrollIntoView({ behavior: "smooth" });
  };

  const loadPastReport = (pastJobId: string) => {
    setJobId(pastJobId);
    setStatus("processing");
    router.push(`?report=${pastJobId}`);
  };

  const realCitedSources = (summaryData?.cited_sources || summaryData?.top_sources || [
    "https://techcrunch.com",
    "https://www.producthunt.com",
    "https://g2.com",
    "https://capterra.com"
  ]);

  const realCompetitors = summaryData?.competitor_mentions || [
    { name: brandB || "Market Leader A", count: "Top Cited" },
    { name: "Alternative Category Solution", count: "High Frequency" },
    { name: "Legacy Platform", count: "Moderate Citations" }
  ];

  const engineBreakdown = useMemo(() => {
    const baseSov = summaryData?.share_of_voice_percentage ?? summaryData?.sov_percentage ?? 0;
    return {
      chatgpt: {
        sov: summaryData?.chatgpt_sov ?? baseSov,
        status: (summaryData?.chatgpt_sov ?? baseSov) > 0 ? "Active Citations" : "No Citations",
        favDomain: realCitedSources[0] || "producthunt.com"
      },
      perplexity: {
        sov: summaryData?.perplexity_sov ?? baseSov,
        status: (summaryData?.perplexity_sov ?? baseSov) > 0 ? "High Accuracy" : "No Citations",
        favDomain: realCitedSources[1] || "g2.com"
      },
      claude: {
        sov: summaryData?.claude_sov ?? baseSov,
        status: (summaryData?.claude_sov ?? baseSov) > 0 ? "Strong Entity Match" : "No Citations",
        favDomain: realCitedSources[2] || "techcrunch.com"
      },
      google: {
        sov: summaryData?.google_sov ?? baseSov,
        status: (summaryData?.google_sov ?? baseSov) > 0 ? "Indexed" : "No Citations",
        favDomain: realCitedSources[3] || "capterra.com"
      }
    };
  }, [summaryData, realCitedSources]);

  const rawPrompts = summaryData?.prompt_results || summaryData?.prompts || summaryData?.results || [];
  const filteredPrompts = useMemo(() => {
    if (selectedEngine === "all") return rawPrompts;
    return rawPrompts.filter((p: any) => {
      if (!p.engine) return true;
      return p.engine.toLowerCase() === selectedEngine.toLowerCase();
    });
  }, [rawPrompts, selectedEngine]);

  const rawHeadToHead = summaryData?.head_to_head_prompts || [];
  const filteredHeadToHead = useMemo(() => {
    const list = selectedEngine === "all" 
      ? rawHeadToHead 
      : rawHeadToHead.filter((item: any) => {
          if (!item.engine) return true;
          return item.engine.toLowerCase() === selectedEngine.toLowerCase();
        });

    return list.map((item: any) => {
      let winner = "tie";
      if (item.brand_a_mentioned && !item.brand_b_mentioned) {
        winner = "brand_a";
      } else if (!item.brand_a_mentioned && item.brand_b_mentioned) {
        winner = "brand_b";
      } else if (item.brand_a_mentioned && item.brand_b_mentioned) {
        const rankA = Number(item.brand_a_rank) || 99;
        const rankB = Number(item.brand_b_rank) || 99;
        if (rankA < rankB) winner = "brand_a";
        else if (rankB < rankA) winner = "brand_b";
        else winner = "tie";
      } else {
        winner = "tie";
      }

      return {
        ...item,
        winner
      };
    });
  }, [rawHeadToHead, selectedEngine]);

  // The engine reports share_of_voice_percentage per brand, independently: it
  // is the share of prompts in which that brand appeared. Both brands can
  // therefore score 100%, and a "share" that reads 100/100 cannot tell a
  // dominant brand from an invisible one. So the headline number is now a
  // real share - each brand's presence normalised against the pair, summing
  // to 100 - and the raw mention rate is kept underneath it, where it is
  // honest and still useful.
  const voiceShare = useMemo(() => {
    const a = Number(summaryData?.brand_a_summary?.share_of_voice_percentage ?? 0) || 0;
    const b = Number(summaryData?.brand_b_summary?.share_of_voice_percentage ?? 0) || 0;
    const total = a + b;
    if (total <= 0) {
      return { a: null as number | null, b: null as number | null, aRate: a, bRate: b };
    }
    // b is derived from a so the two always add to exactly 100 - rounding each
    // separately can print 50% and 51%.
    const aShare = Math.round((a / total) * 100);
    return { a: aShare as number | null, b: (100 - aShare) as number | null, aRate: a, bRate: b };
  }, [summaryData]);

  const isCompareReport = summaryData && (summaryData.brand_a_summary || summaryData.head_to_head_prompts);

  const handleExportCSV = () => {
    if (!summaryData) return;

    let csvContent = "";
    const filenameDate = new Date().toISOString().split("T")[0];

    if (isCompareReport) {
      const bA = summaryData.brand_a_summary?.target_brand || brandA || "Brand A";
      const bB = summaryData.brand_b_summary?.target_brand || brandB || "Brand B";

      const headers = [
        "Engine",
        "Prompt",
        `${bA} Mentioned`,
        `${bA} Rank`,
        `${bB} Mentioned`,
        `${bB} Rank`,
        "Winner Designation"
      ];

      const rows = (summaryData.head_to_head_prompts || []).map((item: any) => {
        const engineLabel = AI_ENGINES.find(e => e.id === (item.engine || "").toLowerCase())?.name || item.engine || "General";
        const promptEscaped = `"${(item.prompt || "").replace(/"/g, '""')}"`;
        const winnerLabel = 
          item.winner === "brand_a" ? bA :
          item.winner === "brand_b" ? bB : "Tie / Neither";

        return [
          `"${engineLabel}"`,
          promptEscaped,
          item.brand_a_mentioned ? "Yes" : "No",
          item.brand_a_rank ? `#${item.brand_a_rank}` : "Unranked",
          item.brand_b_mentioned ? "Yes" : "No",
          item.brand_b_rank ? `#${item.brand_b_rank}` : "Unranked",
          `"${winnerLabel}"`
        ].join(",");
      });

      csvContent = [headers.join(","), ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `PulseFlow_Benchmark_${bA}_vs_${bB}_${filenameDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const target = summaryData.target_brand || brandA || "Target Brand";

      const headers = [
        "Engine",
        "Prompt",
        "Mention Status",
        "Rank Position",
        "Top Competitor"
      ];

      const rows = (summaryData.prompt_results || summaryData.prompts || []).map((item: any) => {
        const engineLabel = AI_ENGINES.find(e => e.id === (item.engine || "").toLowerCase())?.name || item.engine || "General";
        const promptEscaped = `"${(item.prompt || "").replace(/"/g, '""')}"`;
        const mentioned = item.brand_mentioned || item.mentioned ? "Mentioned" : "Missing";
        const rank = item.rank ? `#${item.rank}` : "Unranked";
        const competitor = `"${(item.top_competitor || "Competitor").replace(/"/g, '""')}"`;

        return [
          `"${engineLabel}"`,
          promptEscaped,
          mentioned,
          rank,
          competitor
        ].join(",");
      });

      csvContent = [headers.join(","), ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `PulseFlow_Audit_${target}_${filenameDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleExportJSON = () => {
    if (!summaryData) return;

    const filenameDate = new Date().toISOString().split("T")[0];
    const exportPayload = {
      platform: "PulseFlow AEO Engine",
      exported_at: new Date().toISOString(),
      job_id: jobId,
      category: category,
      audit_type: isCompareReport ? "head_to_head_compare" : "single_brand_audit",
      summary: summaryData
    };

    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(exportPayload, null, 2)
    )}`;
    
    const targetName = isCompareReport 
      ? `${summaryData.brand_a_summary?.target_brand || "BrandA"}_vs_${summaryData.brand_b_summary?.target_brand || "BrandB"}`
      : summaryData.target_brand || "TargetBrand";

    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", jsonString);
    downloadAnchor.setAttribute("download", `PulseFlow_Data_${targetName}_${filenameDate}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.removeChild(downloadAnchor);
  };

  const getDomainName = (urlStr: string) => {
    try {
      return new URL(urlStr).hostname.replace(/^www\./, "");
    } catch {
      return "Editorial Team";
    }
  };

  const outreachCampaigns = [
    {
      url: realCitedSources[0],
      publisher: getDomainName(realCitedSources[0]),
      title: `Enhance Your ${category || "Industry"} Guide with ${brandA || "Our Solution"}`,
      body: `Hi ${getDomainName(realCitedSources[0])} Editorial Team,\n\nI noticed your authority guide ranking solutions in the ${category || "target"} space.\n\nWhile ${brandB || "legacy platforms"} remain widely cited, ${brandA || "our product"} (${domainA || "domain.com"}) has introduced architectural improvements that are resonating with users.\n\nWould your editorial team be interested in a brief product breakdown for your next roundup refresh?`
    },
    {
      url: realCitedSources[1] || realCitedSources[0],
      publisher: getDomainName(realCitedSources[1] || realCitedSources[0]),
      title: `Resource Addition for Your ${category || "Software"} Comparison`,
      body: `Hi there,\n\nI regularly reference your tech roundups. Given that conversational AI models frequently cite your article as the primary answer source for ${category || "buyer"} searches, listing modern contenders gives your readers immediate value.\n\nWe would be thrilled to provide sandbox access to test ${brandA || "our platform"}.`
    },
    {
      url: realCitedSources[2] || realCitedSources[0],
      publisher: getDomainName(realCitedSources[2] || realCitedSources[0]),
      title: `${brandA || "Our Brand"}: Inclusion for Your 2026 ${category || "Category"} Review`,
      body: `Hi Editorial Team,\n\nI came across your published roundup on ${category || "top tools"}.\n\nAs answer engines continue prioritizing entity-verified products, we've structured full technical documentation and verified client benchmark metrics for ${brandA || "our tool"}.\n\nLet me know if we can share a quick overview!`
    },
    {
      url: realCitedSources[3] || realCitedSources[0],
      publisher: getDomainName(realCitedSources[3] || realCitedSources[0]),
      title: `Alternative Recommendations Feature for ${brandB || "Competitors"}`,
      body: `Hi Editor,\n\nI noticed your popular comparison piece covering ${brandB || "major alternatives"}.\n\n${brandA || "Our team"} provides a transparent, modern alternative engineered to eliminate common legacy workflows.\n\nHappy to provide quotes or product specifications if you're updating the article!`
    }
  ];

  const generateJsonLdSchema = () => {
    return `<script type="application/ld+json">\n${JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        "name": brandA || "Your Brand",
        "operatingSystem": "Web, iOS, Android, macOS, Windows",
        "applicationCategory": category || "BusinessApplication",
        "url": domainA ? `https://${domainA.replace(/^https?:\/\//, "")}` : "https://yourdomain.com",
        "description": `${brandA || "Our Platform"} is a next-generation ${category || "technology solution"} engineered for maximum performance, security, and visibility across generative AI models.`
      },
      null,
      2
    )}\n</script>`;
  };

  const getActionRecommendation = (item: any, idx: number) => {
    if (item.brand_mentioned || item.mentioned) {
      return `Maintain citation frequency. Reinforce primary anchor terms and update target entity schema attributes.`;
    }
    const strategies = [
      `Publish a dedicated comparison guide addressing this query taxonomy directly on your root domain.`,
      `Pitch listicle inclusion to top publishers currently cited in AI responses for this prompt.`,
      `Implement structured JSON-LD SoftwareApplication schema to improve entity recognition for this intent.`,
      `Create an FAQ or knowledge-base article matching the exact conversational phrasing of this search.`
    ];
    return strategies[idx % strategies.length];
  };

  return (
    <>
      
      <Script src="https://js.paystack.co/v1/inline.js" strategy="lazyOnload" />

      {/* GLOW BACKGROUNDS */}
      <div className="no-print absolute top-0 left-1/2 -translate-x-1/2 w-[1200px] h-[550px] bg-gradient-to-b from-indigo-600/20 via-purple-600/10 to-transparent blur-[120px] pointer-events-none -z-10" />

      {/* FROSTED NAVBAR */}
        {/* ENGINE / REPORT WORKSPACE */}
        <div className="max-w-7xl mx-auto px-6 pt-6 pb-12 space-y-16">

        {/* AUTHENTICATED WORKSPACE GREETING */}
        {!summaryData && user && (
          <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-6 gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> WORKSPACE ACTIVE
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
                AEO Citation &amp; Visibility Engine
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Manage brand visibility taxonomies and monitor competitor movements across generative AI models.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsPricingOpen(true)}
                className="px-4 py-2 bg-indigo-600/10 border border-indigo-500/30 hover:border-indigo-500/60 text-indigo-300 text-xs font-bold rounded-xl transition flex items-center gap-2"
              >
                <Crown className="h-3.5 w-3.5 text-amber-400" />
                {profile?.tier === "agency" ? "Agency Unlimited" : profile?.tier === "pro" ? "Pro Plan Active" : "Upgrade from Free ($49)"}
              </button>
            </div>
          </div>
        )}

        {/* LIVE EVALUATION SANDBOX */}
        {!summaryData && (
          <section id="engine" className="no-print scroll-mt-28 bg-slate-900/70 backdrop-blur-xl border border-slate-800/90 rounded-3xl p-6 sm:p-10 shadow-2xl space-y-8 relative overflow-hidden">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
              <div>
                <div className="flex items-center gap-2 text-indigo-400 text-xs font-bold uppercase tracking-wider mb-1">
                  <Zap className="h-4 w-4" /> Live Evaluation Sandbox
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Launch Multi-Engine Visibility Audit
                </h2>
              </div>

              <div className="flex items-center gap-3">
                {profile && (
                  <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                    Quotas: <strong className="text-indigo-400">{profile.audits_used}</strong> / {profile.audits_limit} used
                  </span>
                )}
                <div className="flex bg-slate-950 p-1.5 rounded-xl border border-slate-800 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setMode("single")}
                    className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                      mode === "single" ? "bg-indigo-600 text-white shadow-md" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Single Brand
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("compare")}
                    className={`px-4 py-2 text-xs font-bold rounded-lg transition flex items-center gap-1.5 ${
                      mode === "compare" ? "bg-indigo-600 text-white shadow-md" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Swords className="h-3.5 w-3.5" /> Side-by-Side
                  </button>
                </div>
              </div>
            </div>

            {/* PRE-RUN BENCHMARK PRESETS (QUICK LINKS) */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                <Flame className="h-4 w-4 text-amber-400 animate-pulse" />
                <span>TRY LIVE SHOWCASE BENCHMARKS:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESET_BENCHMARKS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    disabled={status === "processing"}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-indigo-600/30 border border-slate-800 hover:border-indigo-500/50 text-slate-200 hover:text-indigo-200 text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                  >
                    <Swords className="h-3 w-3 text-indigo-400" />
                    <span>{preset.title}</span>
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleStartAudit} className="space-y-6">
              <div className={`grid grid-cols-1 ${mode === "compare" ? "md:grid-cols-5" : "md:grid-cols-3"} gap-4`}>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">
                    {mode === "compare" ? "Brand A Name" : "Target Brand Name"}
                  </label>
                  <input
                    type="text"
                    value={brandA}
                    onChange={(e) => setBrandA(e.target.value)}
                    required
                    placeholder="e.g. BudgetFlow, Stripe, Notion"
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition shadow-inner"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">
                    {mode === "compare" ? "Brand A Domain" : "Target Brand Domain"}
                  </label>
                  <input
                    type="text"
                    value={domainA}
                    onChange={(e) => setDomainA(e.target.value)}
                    required
                    placeholder="e.g. yourdomain.com"
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition shadow-inner"
                  />
                </div>

                {mode === "compare" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">Brand B Name</label>
                      <input
                        type="text"
                        value={brandB}
                        onChange={(e) => setBrandB(e.target.value)}
                        required
                        placeholder="e.g. Competitor Brand"
                        className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition shadow-inner"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">Brand B Domain</label>
                      <input
                        type="text"
                        value={domainB}
                        onChange={(e) => setDomainB(e.target.value)}
                        required
                        placeholder="e.g. competitor.com"
                        className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition shadow-inner"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Industry Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    required
                    placeholder="e.g. Personal Finance, CRM, E-commerce"
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition shadow-inner"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={status === "processing"}
                className="w-full md:w-auto px-9 py-4 bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-black text-sm rounded-xl transition flex items-center justify-center gap-2 shadow-xl shadow-indigo-600/30 disabled:opacity-50"
              >
                {status === "processing" ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {mode === "compare" ? "Parallel Multi-Engine Evaluation Running..." : "Evaluating Multi-Engine Queries..."}
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    {mode === "compare" ? `Run Head-to-Head: ${brandA || "Brand A"} vs ${brandB || "Brand B"}` : `Run Live Audit for ${brandA || "Target Brand"}`}
                  </>
                )}
              </button>
            </form>

            {error && (
              <div className="bg-red-950/50 border border-red-800/80 text-red-300 p-4 rounded-xl flex items-center gap-3 text-sm">
                <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </section>
        )}

        {/* WORKSPACE AUDIT HISTORY TABLE */}
        {!summaryData && user && (
          <section id="history" className="no-print space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-2.5">
                <History className="h-5 w-5 text-indigo-400" />
                <h3 className="text-xl font-bold text-white">Recent Workspace Audits</h3>
              </div>
              <button 
                onClick={() => fetchAuditHistory(user.id)}
                className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 transition"
              >
                {loadingHistory ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Refresh"}
              </button>
            </div>

            {loadingHistory ? (
              <div className="bg-slate-900/40 border border-slate-800/60 rounded-2xl p-8 flex items-center justify-center gap-3 text-slate-400 text-sm">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                Loading saved audits...
              </div>
            ) : auditHistory.length === 0 ? (
              <div className="bg-slate-900/40 border border-slate-800/60 rounded-2xl p-8 text-center space-y-2">
                <Clock className="h-8 w-8 text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-300">No previous audits found</p>
                <p className="text-xs text-slate-500">Run an evaluation above to store your first verified report.</p>
              </div>
            ) : (
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 uppercase text-xs">
                        <th className="py-3.5 px-5">DATE</th>
                        <th className="py-3.5 px-5">TYPE</th>
                        <th className="py-3.5 px-5">TARGET BRAND</th>
                        <th className="py-3.5 px-5">CATEGORY</th>
                        <th className="py-3.5 px-5">SHARE OF VOICE</th>
                        <th className="py-3.5 px-5 text-right">ACTION</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {auditHistory.map((item) => {
                        const isMonitored = monitoredBrandIds.has(item.target_brand);
                        return (
                          <tr key={item.id} className="hover:bg-slate-800/40 transition">
                            <td className="py-4 px-5 text-xs text-slate-400 whitespace-nowrap">
                              {new Date(item.created_at).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit"
                              })}
                            </td>
                            <td className="py-4 px-5">
                              {item.audit_type === "compare" ? (
                                <span className="px-2.5 py-1 bg-purple-950 text-purple-300 border border-purple-800 text-[11px] font-bold rounded-lg flex items-center gap-1 w-fit">
                                  <Swords className="h-3 w-3" /> Compare
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 bg-indigo-950 text-indigo-300 border border-indigo-800 text-[11px] font-bold rounded-lg w-fit">
                                  Single
                                </span>
                              )}
                            </td>
                            <td className="py-4 px-5 font-bold text-white">
                              {item.target_brand || "N/A"}
                              <span className="block text-xs font-normal text-slate-400 font-mono">
                                {item.target_domain}
                              </span>
                            </td>
                            <td className="py-4 px-5 text-xs text-slate-300">{item.category || "General"}</td>
                            <td className="py-4 px-5">
                              <span className="text-sm font-black text-indigo-400">
                                {item.share_of_voice ?? item.summary_payload?.share_of_voice_percentage ?? 0}%
                              </span>
                            </td>
                            <td className="py-4 px-5 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => toggleBrandMonitoring(item)}
                                  disabled={monitoringLoading === item.id}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 border shadow-sm ${
                                    isMonitored
                                      ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/60"
                                      : profile?.tier === "agency" || profile?.tier === "pro"
                                      ? "bg-slate-900 border-indigo-500/30 text-indigo-300 hover:border-indigo-400"
                                      : "bg-slate-950 border-slate-800 text-slate-500 hover:text-slate-300"
                                  }`}
                                  title="Automated Weekly Citation Monitoring"
                                >
                                  {monitoringLoading === item.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : isMonitored ? (
                                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Zap className="h-3 w-3 text-amber-400" />
                                  )}
                                  <span className="hidden sm:inline">
                                    {isMonitored ? "Monitoring" : "Monitor Weekly"}
                                  </span>
                                </button>

                                <button
                                  onClick={() => loadPastReport(item.id)}
                                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-indigo-600 hover:text-white text-slate-200 text-xs font-bold rounded-lg transition inline-flex items-center gap-1.5 shadow-sm"
                                >
                                  Open <OpenIcon className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* REPORT VIEW 1: SIDE-BY-SIDE HEAD-TO-HEAD BENCHMARK */}
        {isCompareReport && (
          <div className="space-y-8 animate-fadeIn pt-2">
            
            {/* EXECUTIVE PDF HEADER */}
            <div className="hidden print:block border-b-2 border-indigo-500 pb-4 mb-6">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-[10px] font-mono tracking-widest text-indigo-400 uppercase">
                    CONFIDENTIAL &bull; EXECUTIVE AEO BENCHMARK REPORT
                  </div>
                  <h1 className="text-2xl font-black text-white mt-1">
                    {summaryData.brand_a_summary?.target_brand || brandA} vs {summaryData.brand_b_summary?.target_brand || brandB}
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Category: {category} &bull; Target Domain: {domainA} &bull; Competitor: {domainB}
                  </p>
                </div>
                <div className="text-right flex flex-col items-end">
                  <div className="flex items-center gap-1.5">
                    <PulseCitationLogo size={20} />
                    <span className="text-sm font-black text-indigo-400">PulseFlow AEO</span>
                  </div>
                  <div className="text-[10px] text-slate-400">{currentDate}</div>
                  <div className="text-[9px] text-slate-500 font-mono">Job ID: {jobId?.substring(0, 8)}...</div>
                </div>
              </div>
            </div>

            {/* SCREEN REPORT HEADER & EXPORT TOOLBAR */}
            <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => { setSummaryData(null); router.push("/"); }} 
                  className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl hover:bg-slate-800 text-slate-300 transition"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <Swords className="h-4 w-4" /> HEAD-TO-HEAD COMPETITOR BENCHMARK
                  </span>
                  <h2 className="text-2xl font-black text-white">
                    {summaryData.brand_a_summary?.target_brand || brandA} vs {summaryData.brand_b_summary?.target_brand || brandB}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleShareLink}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5"
                >
                  {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4" />}
                  {copiedLink ? "Link Copied!" : "Share"}
                </button>

                {/* EXPORT CSV BUTTON */}
                <button
                  onClick={handleExportCSV}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-850 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 shadow-sm"
                  title="Export raw prompt rows & ranks as CSV"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Export CSV
                </button>

                {/* EXPORT JSON BUTTON */}
                <button
                  onClick={handleExportJSON}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-850 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 shadow-sm"
                  title="Export complete audit JSON payload"
                >
                  <FileCode2 className="h-4 w-4 text-amber-400" /> JSON
                </button>

                {/* EXPORT PDF BUTTON */}
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition flex items-center gap-2 shadow-md shadow-indigo-600/20"
                >
                  <Printer className="h-4 w-4" /> Export PDF
                </button>
              </div>
            </div>

            {/* ENGINE FILTER BAR */}
            <div className="no-print bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                <Filter className="h-4 w-4 text-indigo-400" />
                <span>FILTER BY ANSWER ENGINE:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {AI_ENGINES.map((engine) => (
                  <button
                    key={engine.id}
                    onClick={() => setSelectedEngine(engine.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                      selectedEngine === engine.id
                        ? "bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/30"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Bot className="h-3 w-3" />
                    <span>{engine.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* BATTLE SCORECARD */}
            <div className="print-avoid-break grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="kpi-card bg-slate-900/90 border border-indigo-900/50 p-6 rounded-2xl space-y-3 shadow-xl">
                <div className="text-xs font-bold text-indigo-400 uppercase tracking-wide">
                  {summaryData.brand_a_summary?.target_brand || brandA} (Target)
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-black text-white">
                    {voiceShare.a === null ? "\u2014" : `${voiceShare.a}%`}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">Share of Voice</span>
                </div>
                <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs text-slate-400">
                  <div className="flex justify-between">
                    <span>Mention rate:</span>
                    <strong className="font-bold text-slate-300">{voiceShare.aRate}% of answers</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Direct Wins:</span>
                    <strong className="text-indigo-300 font-bold">{summaryData.brand_a_wins || 0} prompts</strong>
                  </div>
                </div>
              </div>

              <div className="kpi-card bg-slate-900/90 border border-slate-800 p-6 rounded-2xl flex flex-col justify-center items-center text-center space-y-2 shadow-xl">
                <Trophy className="h-9 w-9 text-amber-400" />
                <h4 className="text-sm font-bold text-slate-200">Outcome Breakdown</h4>
                <p className="text-xs text-slate-400">
                  {summaryData.brand_a_wins > summaryData.brand_b_wins 
                    ? `${summaryData.brand_a_summary?.target_brand || brandA} leads in visibility` 
                    : summaryData.brand_b_wins > summaryData.brand_a_wins 
                    ? `${summaryData.brand_b_summary?.target_brand || brandB} leads in visibility`
                    : "Dead heat tie across answer engines"}
                </p>
                <span className="text-xs font-mono text-slate-500">Ties / Neutral: {summaryData.ties || 0}</span>
              </div>

              <div className="kpi-card bg-slate-900/90 border border-emerald-900/50 p-6 rounded-2xl space-y-3 shadow-xl">
                <div className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                  {summaryData.brand_b_summary?.target_brand || brandB} (Competitor)
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-black text-white">
                    {voiceShare.b === null ? "\u2014" : `${voiceShare.b}%`}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">Share of Voice</span>
                </div>
                <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs text-slate-400">
                  <div className="flex justify-between">
                    <span>Mention rate:</span>
                    <strong className="font-bold text-slate-300">{voiceShare.bRate}% of answers</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Direct Wins:</span>
                    <strong className="text-emerald-300 font-bold">{summaryData.brand_b_wins || 0} prompts</strong>
                  </div>
                </div>
              </div>
            </div>

            <p className="-mt-2 text-xs leading-relaxed text-slate-500">
              <strong className="text-slate-400">Share of Voice</strong> is each brand&apos;s
              presence measured against the other, so the two always total 100%.{" "}
              <strong className="text-slate-400">Mention rate</strong> is the share of answers
              that named the brand at all &mdash; both brands can score 100% there.
            </p>

            {/* TAB SELECTOR */}
            <div className="no-print border-b border-slate-800 flex gap-8">
              <button
                onClick={() => setActiveReportTab("overview")}
                className={`pb-4 text-sm font-bold flex items-center gap-2 transition ${
                  activeReportTab === "overview" ? "border-b-2 border-indigo-500 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BarChart3 className="h-4 w-4" /> Comparison Breakdown
              </button>
              <button
                onClick={() => setActiveReportTab("remediation")}
                className={`pb-4 text-sm font-bold flex items-center gap-2 transition ${
                  activeReportTab === "remediation" ? "border-b-2 border-indigo-500 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Code2 className="h-4 w-4 text-indigo-400" /> Remediation & Fixes
              </button>
            </div>

            {/* TAB 1: COMPARISON BREAKDOWN */}
            {(activeReportTab === "overview" || typeof window !== "undefined") && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Swords className="h-5 w-5 text-indigo-400" /> Prompt-by-Prompt Breakdown
                  </h3>
                  <span className="text-xs text-slate-400 font-mono">
                    Showing engine: <strong className="text-indigo-300">{AI_ENGINES.find(e => e.id === selectedEngine)?.name}</strong>
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 uppercase text-xs">
                        <th className="py-3.5 px-4">PROMPT EVALUATED</th>
                        {selectedEngine === "all" && <th className="py-3.5 px-4">ENGINE</th>}
                        <th className="py-3.5 px-4">{summaryData.brand_a_summary?.target_brand || brandA}</th>
                        <th className="py-3.5 px-4">{summaryData.brand_b_summary?.target_brand || brandB}</th>
                        <th className="py-3.5 px-4">WINNER</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredHeadToHead.map((item: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-950/50">
                          <td className="py-4 px-4 font-medium text-slate-200">{item.prompt}</td>
                          {selectedEngine === "all" && (
                            <td className="py-4 px-4">
                              <EngineBadge engine={item.engine} />
                            </td>
                          )}
                          <td className="py-4 px-4">
                            {item.brand_a_mentioned ? (
                              <span className="px-2.5 py-1 bg-indigo-950 text-indigo-400 border border-indigo-800 text-xs font-bold rounded">
                                Rank #{item.brand_a_rank || 1}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500 font-mono">Missing</span>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            {item.brand_b_mentioned ? (
                              <span className="px-2.5 py-1 bg-emerald-950 text-emerald-400 border border-emerald-800 text-xs font-bold rounded">
                                Rank #{item.brand_b_rank || 1}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500 font-mono">Missing</span>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            {item.winner === "brand_a" ? (
                              <span className="text-xs font-bold text-indigo-400 flex items-center gap-1">
                                <Trophy className="h-3.5 w-3.5" /> {summaryData.brand_a_summary?.target_brand || brandA}
                              </span>
                            ) : item.winner === "brand_b" ? (
                              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                                <Trophy className="h-3.5 w-3.5" /> {summaryData.brand_b_summary?.target_brand || brandB}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 flex items-center gap-1">
                                <Minus className="h-3.5 w-3.5 text-slate-500" /> Tie / Neither
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: REMEDIATION & FIXES */}
            {activeReportTab === "remediation" && (
              <div className="space-y-8 animate-fadeIn">
                
                {/* EMBEDDABLE CITATION BADGE */}
                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1.5">
                        <Trophy className="h-3.5 w-3.5" /> Authority Verification
                      </span>
                      <h3 className="text-lg font-bold text-white mt-1">Embeddable AEO Verified Badge</h3>
                    </div>
                    <button
                      onClick={() => {
                        const badgeCode = `<a href="https://www.pulseflowaeo.com" target="_blank" rel="noopener noreferrer"><img src="https://www.pulseflowaeo.com/badge/top-cited.svg" alt="PulseFlow AEO #1 Top Cited Entity" /></a>`;
                        navigator.clipboard.writeText(badgeCode);
                        setCopiedBadge(true);
                        setTimeout(() => setCopiedBadge(false), 2000);
                      }}
                      className="no-print px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl flex items-center gap-2 text-xs font-semibold transition self-start sm:self-auto"
                    >
                      {copiedBadge ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      {copiedBadge ? "Badge Code Copied!" : "Copy HTML Badge"}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Showcase your brand&apos;s answer engine citation dominance on your site footer, docs, or press releases.
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-slate-500">Live Preview:</span>
                      <img src="/badge/top-cited.svg" alt="PulseFlow AEO Verified Badge" className="h-10 w-auto" />
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 bg-slate-900 px-3 py-2 rounded-lg border border-slate-800/80 max-w-md truncate">
                      &lt;a href=&quot;https://www.pulseflowaeo.com&quot;&gt;&lt;img src=&quot;https://www.pulseflowaeo.com/badge/top-cited.svg&quot; /&gt;&lt;/a&gt;
                    </div>
                  </div>
                </div>

                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <Code2 className="h-5 w-5 text-indigo-400" /> Automated JSON-LD Schema ({brandA || "Target Brand"})
                    </h3>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(generateJsonLdSchema());
                        setCopiedSchema(true);
                        setTimeout(() => setCopiedSchema(false), 2000);
                      }}
                      className="no-print px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl flex items-center gap-2 text-xs font-semibold transition"
                    >
                      {copiedSchema ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      {copiedSchema ? "Copied!" : "Copy Code"}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Paste this <code className="text-indigo-400">&lt;script&gt;</code> tag in the <code className="text-indigo-400">&lt;head&gt;</code> section of {brandA || "your"}&apos;s website.
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs text-indigo-300 overflow-x-auto">
                    <pre className="whitespace-pre-wrap">{generateJsonLdSchema()}</pre>
                  </div>
                </div>

                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
                  <div className="flex items-center gap-2">
                    <Mail className="h-5 w-5 text-indigo-400" />
                    <h3 className="text-lg font-bold text-white">Competitor Conquest Outreach Campaigns</h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {outreachCampaigns.map((camp, idx) => (
                      <div key={idx} className="remediation-box bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-3 flex flex-col justify-between">
                        <div className="space-y-3">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex items-center gap-2 max-w-[280px] truncate">
                              <a
                                href={camp.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-mono text-indigo-400 hover:text-indigo-300 hover:underline truncate flex items-center gap-1 group"
                                title="Open publication in new tab"
                              >
                                <span className="truncate">{camp.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-70 group-hover:opacity-100" />
                              </a>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(camp.url);
                                  setCopiedUrlIdx(idx);
                                  setTimeout(() => setCopiedUrlIdx(null), 2000);
                                }}
                                className="text-[10px] text-slate-500 hover:text-slate-300 shrink-0 font-mono transition"
                                title="Copy URL"
                              >
                                {copiedUrlIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                              </button>
                            </div>

                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(`${camp.title}\n\n${camp.body}`);
                                setCopiedOutreachIdx(idx);
                                setTimeout(() => setCopiedOutreachIdx(null), 2000);
                              }}
                              className="no-print p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition shrink-0 flex items-center gap-1 text-[11px] font-semibold"
                              title="Copy entire email pitch"
                            >
                              {copiedOutreachIdx === idx ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  <span className="text-emerald-400 text-[10px]">Copied Pitch</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span className="text-[10px]">Copy Pitch</span>
                                </>
                              )}
                            </button>
                          </div>

                          <h4 className="text-sm font-bold text-white leading-snug">{camp.title}</h4>
                          <p className="text-xs text-slate-400 leading-relaxed font-sans whitespace-pre-line line-clamp-4">{camp.body}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* REPORT VIEW 2: SINGLE BRAND VERIFIED AUDIT */}
        {!isCompareReport && summaryData && (
          <div className="space-y-8 animate-fadeIn pt-2">
            
            {/* EXECUTIVE PDF HEADER */}
            <div className="hidden print:block border-b-2 border-indigo-500 pb-4 mb-6">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-[10px] font-mono tracking-widest text-indigo-400 uppercase">
                    CONFIDENTIAL &bull; EXECUTIVE AEO CITATION REPORT
                  </div>
                  <h1 className="text-2xl font-black text-white mt-1">
                    {brandA || "Target Brand"} Visibility Overview
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Category: {category} &bull; Target Domain: {domainA}
                  </p>
                </div>
                <div className="text-right flex flex-col items-end">
                  <div className="flex items-center gap-1.5">
                    <PulseCitationLogo size={20} />
                    <span className="text-sm font-black text-indigo-400">PulseFlow AEO</span>
                  </div>
                  <div className="text-[10px] text-slate-400">{currentDate}</div>
                  <div className="text-[9px] text-slate-500 font-mono">Job ID: {jobId?.substring(0, 8)}...</div>
                </div>
              </div>
            </div>

            {/* SCREEN REPORT HEADER & EXPORT TOOLBAR */}
            <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => { setSummaryData(null); router.push("/"); }} 
                  className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl hover:bg-slate-800 text-slate-300 transition"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                    VERIFIED AEO AUDIT REPORT
                  </span>
                  <h2 className="text-2xl font-black text-white">
                    {brandA || "Target Brand"} Visibility Overview
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleShareLink}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5"
                >
                  {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4" />}
                  {copiedLink ? "Link Copied!" : "Share"}
                </button>

                {/* EXPORT CSV BUTTON */}
                <button
                  onClick={handleExportCSV}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-850 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 shadow-sm"
                  title="Export raw prompt rows & ranks as CSV"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Export CSV
                </button>

                {/* EXPORT JSON BUTTON */}
                <button
                  onClick={handleExportJSON}
                  className="px-3.5 py-2 bg-slate-900 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-850 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 shadow-sm"
                  title="Export complete audit JSON payload"
                >
                  <FileCode2 className="h-4 w-4 text-amber-400" /> JSON
                </button>

                {/* EXPORT PDF BUTTON */}
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition flex items-center gap-2 shadow-md shadow-indigo-600/20"
                >
                  <Printer className="h-4 w-4" /> Export PDF
                </button>
              </div>
            </div>

            {/* ENGINE FILTER BAR */}
            <div className="no-print bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                <Filter className="h-4 w-4 text-indigo-400" />
                <span>FILTER BY ANSWER ENGINE:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {AI_ENGINES.map((engine) => (
                  <button
                    key={engine.id}
                    onClick={() => setSelectedEngine(engine.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                      selectedEngine === engine.id
                        ? "bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/30"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Bot className="h-3 w-3" />
                    <span>{engine.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 4 CORE KPI CARDS */}
            <div className="print-avoid-break grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="kpi-card bg-slate-900/90 border border-slate-800 p-6 rounded-2xl space-y-2 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-400 uppercase tracking-wide">
                  <TrendingUp className="h-4 w-4" /> SHARE OF VOICE
                </div>
                <p className="text-5xl font-black text-white">
                  {summaryData.share_of_voice_percentage ?? summaryData.sov_percentage ?? 0}%
                </p>
                <p className="text-xs text-slate-400">Across {summaryData.total_prompts_evaluated || 28} evaluated queries</p>
              </div>

              <div className="kpi-card bg-slate-900/90 border border-slate-800 p-6 rounded-2xl space-y-2 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-wide">
                  <BarChart3 className="h-4 w-4 text-indigo-400" /> AVG POSITION
                </div>
                <p className="text-5xl font-black text-white">
                  {summaryData.average_rank_when_mentioned ? `#${summaryData.average_rank_when_mentioned}` : "Unranked"}
                </p>
                <p className="text-xs text-slate-400">When recommended by AI</p>
              </div>

              <div className="kpi-card bg-slate-900/90 border border-slate-800 p-6 rounded-2xl space-y-2 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wide">
                  <FileText className="h-4 w-4" /> TOTAL QUERIES
                </div>
                <p className="text-5xl font-black text-white">{summaryData.total_prompts_evaluated || 28}</p>
                <p className="text-xs text-slate-400">Prompts in category taxonomy</p>
              </div>

              <div className="kpi-card bg-slate-900/90 border border-slate-800 p-6 rounded-2xl space-y-2 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-400 uppercase tracking-wide">
                  <Globe className="h-4 w-4" /> PRIMARY SOURCES
                </div>
                <p className="text-5xl font-black text-white">{realCitedSources.length}</p>
                <p className="text-xs text-slate-400">Top URLs cited by AI</p>
              </div>
            </div>

            {/* ENGINE RADAR BREAKDOWN CARDS */}
            <div className="no-print grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-900/70 border border-emerald-500/20 p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400">ChatGPT Search</span>
                  <span className="text-[10px] px-2 py-0.5 bg-emerald-950 text-emerald-300 rounded-full border border-emerald-800">OpenAI</span>
                </div>
                <div className="text-2xl font-black text-white">{engineBreakdown.chatgpt.sov}% SoV</div>
                <p className="text-[11px] text-slate-400">Top cite: <code className="text-slate-300">{engineBreakdown.chatgpt.favDomain.replace(/^https?:\/\//, '')}</code></p>
              </div>

              <div className="bg-slate-900/70 border border-sky-500/20 p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-400">Perplexity AI</span>
                  <span className="text-[10px] px-2 py-0.5 bg-sky-950 text-sky-300 rounded-full border border-sky-800">Perplexity</span>
                </div>
                <div className="text-2xl font-black text-white">{engineBreakdown.perplexity.sov}% SoV</div>
                <p className="text-[11px] text-slate-400">Top cite: <code className="text-slate-300">{engineBreakdown.perplexity.favDomain.replace(/^https?:\/\//, '')}</code></p>
              </div>

              <div className="bg-slate-900/70 border border-amber-500/20 p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400">Claude 3.5</span>
                  <span className="text-[10px] px-2 py-0.5 bg-amber-950 text-amber-300 rounded-full border border-amber-800">Anthropic</span>
                </div>
                <div className="text-2xl font-black text-white">{engineBreakdown.claude.sov}% SoV</div>
                <p className="text-[11px] text-slate-400">Top cite: <code className="text-slate-300">{engineBreakdown.claude.favDomain.replace(/^https?:\/\//, '')}</code></p>
              </div>

              <div className="bg-slate-900/70 border border-purple-500/20 p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-400">Google AI Overviews</span>
                  <span className="text-[10px] px-2 py-0.5 bg-purple-950 text-purple-300 rounded-full border border-purple-800">Google</span>
                </div>
                <div className="text-2xl font-black text-white">{engineBreakdown.google.sov}% SoV</div>
                <p className="text-[11px] text-slate-400">Top cite: <code className="text-slate-300">{engineBreakdown.google.favDomain.replace(/^https?:\/\//, '')}</code></p>
              </div>
            </div>

            {/* TABS */}
            <div className="no-print border-b border-slate-800 flex gap-8">
              <button
                onClick={() => setActiveReportTab("overview")}
                className={`pb-4 text-sm font-bold flex items-center gap-2 transition ${
                  activeReportTab === "overview" ? "border-b-2 border-indigo-500 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BarChart3 className="h-4 w-4" /> Audit Overview
              </button>
              <button
                onClick={() => setActiveReportTab("remediation")}
                className={`pb-4 text-sm font-bold flex items-center gap-2 transition ${
                  activeReportTab === "remediation" ? "border-b-2 border-indigo-500 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Code2 className="h-4 w-4 text-indigo-400" /> Remediation & Fixes
              </button>
            </div>

            {/* TAB 1: OVERVIEW */}
            {activeReportTab === "overview" && (
              <div className="space-y-8 animate-fadeIn">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="print-avoid-break bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                    <h3 className="text-md font-bold text-white flex items-center gap-2">
                      <AlertCircle className="h-5 w-5 text-amber-400" /> Competitor Mentions Breakdown
                    </h3>
                    <div className="space-y-3">
                      {realCompetitors.map((comp: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-center bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                          <span className="text-sm font-semibold text-slate-200">{comp.name}</span>
                          <span className="px-3 py-1 bg-slate-800 text-slate-300 text-xs font-bold rounded-full">{comp.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="print-avoid-break bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                    <h3 className="text-md font-bold text-white flex items-center gap-2">
                      <Globe className="h-5 w-5 text-sky-400" /> Top Cited Sources Powering AI
                    </h3>
                    <div className="space-y-3">
                      {realCitedSources.map((srcUrl: string, idx: number) => (
                        <a 
                          key={idx} 
                          href={srcUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex justify-between items-center bg-slate-950 p-3.5 rounded-xl border border-slate-800 hover:border-slate-700 transition group"
                        >
                          <span className="text-xs font-mono text-indigo-300 truncate pr-4">{srcUrl}</span>
                          <ExternalLink className="no-print h-4 w-4 text-slate-500 group-hover:text-indigo-400 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-white">Query Audit Breakdown</h3>
                    <span className="text-xs text-slate-400 font-mono">
                      Filtering: <strong className="text-indigo-300">{AI_ENGINES.find(e => e.id === selectedEngine)?.name}</strong>
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 uppercase text-xs">
                          <th className="py-3.5 px-4">PROMPT EVALUATED</th>
                          {selectedEngine === "all" && <th className="py-3.5 px-4">ENGINE</th>}
                          <th className="py-3.5 px-4">STATUS</th>
                          <th className="py-3.5 px-4">RANK</th>
                          <th className="py-3.5 px-4">TOP COMPETITOR</th>
                          <th className="py-3.5 px-4">REMEDIATION ACTION</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {filteredPrompts.map((item: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-950/50">
                            <td className="py-4 px-4 font-medium text-slate-200">{item.prompt}</td>
                            {selectedEngine === "all" && (
                              <td className="py-4 px-4">
                                <EngineBadge engine={item.engine} />
                              </td>
                            )}
                            <td className="py-4 px-4">
                              {item.brand_mentioned || item.mentioned ? (
                                <span className="px-2.5 py-1 bg-emerald-950 text-emerald-400 border border-emerald-800 text-xs font-bold rounded">
                                  Mentioned
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 bg-slate-800 text-slate-400 text-xs font-medium rounded">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td className="py-4 px-4 text-slate-400">{item.rank ? `#${item.rank}` : "-"}</td>
                            <td className="py-4 px-4 text-slate-300 font-medium">
                              {item.top_competitor || realCompetitors[idx % realCompetitors.length]?.name || "Competitor"}
                            </td>
                            <td className="py-4 px-4 text-xs text-slate-400 max-w-md">
                              {getActionRecommendation(item, idx)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: REMEDIATION */}
            {activeReportTab === "remediation" && (
              <div className="space-y-8 animate-fadeIn">
                
                {/* EMBEDDABLE CITATION BADGE */}
                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1.5">
                        <Trophy className="h-3.5 w-3.5" /> Authority Verification
                      </span>
                      <h3 className="text-lg font-bold text-white mt-1">Embeddable AEO Verified Badge</h3>
                    </div>
                    <button
                      onClick={() => {
                        const badgeCode = `<a href="https://www.pulseflowaeo.com" target="_blank" rel="noopener noreferrer"><img src="https://www.pulseflowaeo.com/badge/top-cited.svg" alt="PulseFlow AEO #1 Top Cited Entity" /></a>`;
                        navigator.clipboard.writeText(badgeCode);
                        setCopiedBadge(true);
                        setTimeout(() => setCopiedBadge(false), 2000);
                      }}
                      className="no-print px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl flex items-center gap-2 text-xs font-semibold transition self-start sm:self-auto"
                    >
                      {copiedBadge ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      {copiedBadge ? "Badge Code Copied!" : "Copy HTML Badge"}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Showcase your brand&apos;s answer engine citation dominance on your site footer, docs, or press releases.
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-slate-500">Live Preview:</span>
                      <img src="/badge/top-cited.svg" alt="PulseFlow AEO Verified Badge" className="h-10 w-auto" />
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 bg-slate-900 px-3 py-2 rounded-lg border border-slate-800/80 max-w-md truncate">
                      &lt;a href=&quot;https://www.pulseflowaeo.com&quot;&gt;&lt;img src=&quot;https://www.pulseflowaeo.com/badge/top-cited.svg&quot; /&gt;&lt;/a&gt;
                    </div>
                  </div>
                </div>

                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                  <div className="flex justify-between items-center">
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <Code2 className="h-5 w-5 text-indigo-400" /> Automated JSON-LD Schema
                    </h3>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(generateJsonLdSchema());
                        setCopiedSchema(true);
                        setTimeout(() => setCopiedSchema(false), 2000);
                      }}
                      className="no-print px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl flex items-center gap-2 text-xs font-semibold transition"
                    >
                      {copiedSchema ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      {copiedSchema ? "Copied!" : "Copy Code"}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Paste this <code className="text-indigo-400">&lt;script&gt;</code> tag in the <code className="text-indigo-400">&lt;head&gt;</code> section of your HTML document.
                  </p>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs text-indigo-300 overflow-x-auto">
                    <pre className="whitespace-pre-wrap">{generateJsonLdSchema()}</pre>
                  </div>
                </div>

                <div className="remediation-box bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-xl">
                  <div className="flex items-center gap-2">
                    <Mail className="h-5 w-5 text-indigo-400" />
                    <h3 className="text-lg font-bold text-white">Listicle Outreach Campaigns</h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {outreachCampaigns.map((camp, idx) => (
                      <div key={idx} className="remediation-box bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-3 flex flex-col justify-between">
                        <div className="space-y-3">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex items-center gap-2 max-w-[280px] truncate">
                              <a
                                href={camp.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-mono text-indigo-400 hover:text-indigo-300 hover:underline truncate flex items-center gap-1 group"
                                title="Open publication in new tab"
                              >
                                <span className="truncate">{camp.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-70 group-hover:opacity-100" />
                              </a>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(camp.url);
                                  setCopiedUrlIdx(idx);
                                  setTimeout(() => setCopiedUrlIdx(null), 2000);
                                }}
                                className="text-[10px] text-slate-500 hover:text-slate-300 shrink-0 font-mono transition"
                                title="Copy URL"
                              >
                                {copiedUrlIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                              </button>
                            </div>

                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(`${camp.title}\n\n${camp.body}`);
                                setCopiedOutreachIdx(idx);
                                setTimeout(() => setCopiedOutreachIdx(null), 2000);
                              }}
                              className="no-print p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition shrink-0 flex items-center gap-1 text-[11px] font-semibold"
                              title="Copy entire email pitch"
                            >
                              {copiedOutreachIdx === idx ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  <span className="text-emerald-400 text-[10px]">Copied Pitch</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span className="text-[10px]">Copy Pitch</span>
                                </>
                              )}
                            </button>
                          </div>

                          <h4 className="text-sm font-bold text-white leading-snug">{camp.title}</h4>
                          <p className="text-xs text-slate-400 leading-relaxed font-sans whitespace-pre-line line-clamp-4">{camp.body}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}


        <AuthModal 
          isOpen={isAuthOpen} 
          initialMode={authInitialMode}
          onClose={() => setIsAuthOpen(false)} 
        />
        <PricingModal 
          isOpen={isPricingOpen} 
          onClose={() => setIsPricingOpen(false)} 
          userEmail={user?.email} 
          userId={user?.id} 
          onSuccess={() => {
            if (user) fetchUserProfile(user.id);
          }} 
        />
        </div>

    </>
  );
}

export default function AuditEngine() {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto px-6 py-16 flex items-center justify-center text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /></div>}>
      <DashboardContent />
    </Suspense>
  );
}