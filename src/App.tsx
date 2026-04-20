import { useState, useCallback, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "motion/react";
import { 
  Upload, 
  Image as ImageIcon, 
  Settings2, 
  Sparkles, 
  Download, 
  RefreshCw,
  Info,
  ChevronRight,
  Layout,
  Palette,
  CheckCircle2,
  AlertCircle,
  X,
  Eye,
  Moon
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { generateCeilingLightImage, Style, ViewType, GenerationParams } from "./services/gemini";
import { cn } from "@/lib/utils";

const ALL_STYLES: Style[] = [
  "Modern Minimalist", 
  "Nordic Style", 
  "Minimalist", 
  "Industrial Style", 
  "Vintage Style", 
  "Art Deco"
];
const ALL_VIEWS: ViewType[] = [
  "Panorama 1", 
  "Medium-Close", 
  "Material Detail", 
  "Lighting Detail", 
  "Base Detail", 
  "Hardware Detail", 
  "Night View"
];

const DEFAULT_VIEWS: ViewType[] = ["Panorama 1", "Medium-Close"];
const OPTIONAL_VIEWS: ViewType[] = [
  "Material Detail", 
  "Lighting Detail", 
  "Base Detail", 
  "Hardware Detail", 
  "Night View"
];

const VIEW_LABELS: Record<ViewType, { en: string; zh: string }> = {
  "Panorama 1": { en: "Panorama", zh: "全景融入图" },
  "Medium-Close": { en: "Medium-Close", zh: "中近景特写" },
  "Material Detail": { en: "Material Detail", zh: "细节 1：材质工艺" },
  "Lighting Detail": { en: "Lighting Detail", zh: "细节 2：光影效果" },
  "Base Detail": { en: "Base Detail", zh: "细节 3：底座连接" },
  "Hardware Detail": { en: "Hardware Detail", zh: "细节 4：五金结构" },
  "Night View": { en: "Night View", zh: "深夜渲染图" },
};

interface GeneratedResult {
  viewType: ViewType;
  url: string | null;
  status: "idle" | "loading" | "success" | "error";
}

export default function App() {
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("");
  const [results, setResults] = useState<GeneratedResult[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);
  const [selectedOptionalViews, setSelectedOptionalViews] = useState<ViewType[]>([]);

  // SaaS State
  const [saasData, setSaasData] = useState<{
    userId: string | null;
    toolId: string | null;
    context: string | null;
    prompt: string[];
  }>({
    userId: null,
    toolId: null,
    context: null,
    prompt: [],
  });
  const [userIntegral, setUserIntegral] = useState<number | null>(null);

  const [params, setParams] = useState<{ 
    style: Style; 
    viewType: ViewType; 
    aspectRatio: "1:1" | "3:4" | "4:3" | "16:9" | "9:16";
    lampOn: boolean;
  }>({
    style: "Modern Minimalist",
    viewType: "Material Detail",
    aspectRatio: "1:1",
    lampOn: true,
  });

  // Initialize results once
  useEffect(() => {
    if (results.length === 0) {
      setResults(DEFAULT_VIEWS.map(viewType => ({ viewType, url: null, status: "idle" })));
    }
  }, []);

  // SaaS Lifecycle & Message Handling
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Check if data exists and has type SAAS_INIT
      if (event.data?.type === 'SAAS_INIT') {
        const { userId, toolId, context, prompt } = event.data;
        // Filter out "null" or "undefined" strings as per spec
        const filterStr = (s: any) => (s === "null" || s === "undefined" ? null : s);
        
        setSaasData({
          userId: filterStr(userId),
          toolId: filterStr(toolId),
          context: filterStr(context),
          prompt: Array.isArray(prompt) ? prompt : [],
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (saasData.userId && saasData.toolId) {
      fetch("/api/tool/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: saasData.userId, toolId: saasData.toolId }),
      })
        .then(res => res.json())
        .then(data => {
          if (data.success && data.data?.user?.integral !== undefined) {
            setUserIntegral(data.data.user.integral);
          }
        })
        .catch(err => console.error("Launch error:", err));
    }
  }, [saasData.userId, saasData.toolId]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      setMimeType(file.type);
      const reader = new FileReader();
      reader.onload = () => {
        setUploadedImage(reader.result as string);
        // Do not clear results here as per user request
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': [],
      'image/png': [],
      'image/webp': []
    },
    multiple: false,
  } as any);

  const handleGenerate = async () => {
    if (!uploadedImage) return;

    setIsGenerating(true);
    setError(null);

    // SaaS Verification Phase
    if (saasData.userId && saasData.toolId) {
      try {
        const verifyRes = await fetch("/api/tool/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: saasData.userId, toolId: saasData.toolId }),
        });
        const verifyData = await verifyRes.json();
        if (!verifyData.success) {
          setError(verifyData.message || "积分不足");
          setIsGenerating(false);
          return;
        }
      } catch (err) {
        console.error("SaaS Verify request error:", err);
      }
    }
    
    const base64Data = uploadedImage.split(",")[1];
    
    const viewsToGenerate = [...DEFAULT_VIEWS, ...selectedOptionalViews];
    
    const generateWithRetry = async (viewType: ViewType, style: Style, retryCount = 0, referenceImage?: string): Promise<string | null> => {
      try {
        return await generateCeilingLightImage(
          uploadedImage, 
          mimeType, 
          { ...params, viewType, style }, 
          referenceImage,
          { context: saasData.context || undefined, prompt: saasData.prompt }
        );
      } catch (err: any) {
        const errorMsg = err?.message || "";
        const isSpendingCap = errorMsg.includes("spending cap") || errorMsg.includes("RESOURCE_EXHAUSTED");
        const isRateLimit = errorMsg.includes("429");

        if (isSpendingCap) {
          setError("您的项目已达到 AI Studio 支出上限。请前往 https://ai.studio/spend 调整上限。");
          throw err;
        }

        if (isRateLimit && retryCount < 3) {
          setError(`正在重试 ${viewType} (第 ${retryCount + 1} 次)...`);
          // Exponential backoff: 10s, 20s, 30s
          await new Promise(r => setTimeout(r, (retryCount + 1) * 10000));
          return generateWithRetry(viewType, style, retryCount + 1, referenceImage);
        }
        throw err;
      }
    };

    setResults(viewsToGenerate.map(viewType => ({ viewType, url: null, status: "idle" })));
    
    let firstImageUrl: string | null = null;

    for (const viewType of viewsToGenerate) {
      setResults(prev => prev.map(r => r.viewType === viewType ? { ...r, status: "loading" } : r));
      
      try {
        const url = await generateWithRetry(viewType, params.style, 0, (viewType !== "Panorama 1" && firstImageUrl) ? firstImageUrl : undefined);
        
        if (viewType === "Panorama 1") {
          firstImageUrl = url;
        }

        setResults(prev => prev.map(r => r.viewType === viewType ? { ...r, url, status: "success" } : r));
        
        // SaaS Consumption Phase (After success)
        if (saasData.userId && saasData.toolId && url) {
          try {
            const consumeRes = await fetch("/api/tool/consume", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: saasData.userId, toolId: saasData.toolId }),
            });
            const consumeData = await consumeRes.json();
            if (consumeData.success && consumeData.data?.currentIntegral !== undefined) {
              setUserIntegral(consumeData.data.currentIntegral);
            }
          } catch (consumeErr) {
            console.error("SaaS Consume error:", consumeErr);
          }
        }

        setError(null);
        
        if (viewType !== viewsToGenerate[viewsToGenerate.length - 1]) {
          await new Promise(r => setTimeout(r, 5000));
        }
      } catch (err: any) {
        console.error(`Error generating ${viewType}:`, err);
        setResults(prev => prev.map(r => r.viewType === viewType ? { ...r, status: "error" } : r));
        setError(`Failed to generate ${viewType}. Please try again later.`);
      }
    }

    setIsGenerating(false);
  };

  const downloadImage = (url: string, viewType: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = `lumina-${params.style.toLowerCase()}-${viewType.toLowerCase().replace(" ", "-")}.png`;
    link.click();
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans selection:bg-primary/20">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <Sparkles className="text-white w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight">LuminaStyle AI</h1>
          </div>
          <div className="flex items-center gap-4">
            {userIntegral !== null && (
              <div className="bg-primary/10 text-primary px-3 py-1 rounded-full text-sm font-medium flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5" />
                积分: {userIntegral}
              </div>
            )}
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              <Info className="w-4 h-4 mr-2" />
              How it works
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Sidebar Controls */}
          <div className="lg:col-span-4 space-y-6">
            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Upload className="w-5 h-5 text-primary" />
                  Upload Ceiling Light
                </CardTitle>
                <CardDescription>
                  Upload a clear photo of your ceiling light
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div 
                  {...getRootProps()} 
                  className={cn(
                    "border-2 border-dashed rounded-xl p-6 transition-all cursor-pointer flex flex-col items-center justify-center gap-3",
                    isDragActive ? "border-primary bg-primary/5" : "border-gray-200 hover:border-primary/50",
                    uploadedImage ? "p-2" : "py-12"
                  )}
                >
                  <input {...getInputProps()} />
                  {uploadedImage ? (
                    <div className="relative w-full aspect-square rounded-lg overflow-hidden group">
                      <img 
                        src={uploadedImage} 
                        alt="Uploaded ceiling light" 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <p className="text-white text-sm font-medium">Change Image</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center">
                        <Upload className="w-6 h-6 text-gray-400" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-medium">Click or drag image</p>
                        <p className="text-xs text-muted-foreground mt-1">PNG, JPG up to 10MB</p>
                      </div>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-primary" />
                  Configuration
                </CardTitle>
                <CardDescription>
                  Choose style and scene settings
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-3">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    Interior Style
                  </Label>
                  <div className="grid grid-cols-1 gap-2">
                    {ALL_STYLES.map((style) => (
                      <button
                        key={style}
                        onClick={() => setParams({ ...params, style })}
                        className={cn(
                          "flex items-center justify-between px-4 py-3 rounded-lg border text-sm font-medium transition-all",
                          params.style === style 
                            ? "border-primary bg-primary/5 text-primary ring-1 ring-primary" 
                            : "border-gray-100 bg-gray-50/50 hover:bg-gray-100 text-gray-600"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <Palette className={cn("w-4 h-4", params.style === style ? "text-primary" : "text-gray-400")} />
                          {style}
                        </div>
                        {params.style === style && <ChevronRight className="w-4 h-4" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center justify-between">
                    Lamp State
                    <span className={cn("text-[10px] px-2 py-0.5 rounded-full", params.lampOn ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600")}>
                      {params.lampOn ? "ON" : "OFF"}
                    </span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Button
                      variant={params.lampOn ? "default" : "outline"}
                      className="flex-1 h-12 gap-2"
                      onClick={() => setParams({ ...params, lampOn: true })}
                    >
                      <Sparkles className="w-4 h-4" />
                      Turn On
                    </Button>
                    <Button
                      variant={!params.lampOn ? "default" : "outline"}
                      className="flex-1 h-12 gap-2"
                      onClick={() => setParams({ ...params, lampOn: false })}
                    >
                      <Moon className="w-4 h-4" />
                      Turn Off
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    Aspect Ratio
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["1:1", "3:4", "4:3", "16:9", "9:16"] as const).map((ratio) => (
                      <Button
                        key={ratio}
                        variant={params.aspectRatio === ratio ? "default" : "outline"}
                        size="sm"
                        className="h-10"
                        onClick={() => setParams({ ...params, aspectRatio: ratio })}
                      >
                        {ratio}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    Select Optional Views
                  </Label>
                  <div className="grid grid-cols-1 gap-2">
                    {OPTIONAL_VIEWS.map((viewType, idx) => (
                      <Button
                        key={viewType}
                        variant={selectedOptionalViews.includes(viewType) ? "default" : "outline"}
                        size="sm"
                        className="justify-start h-10 px-3"
                        onClick={() => {
                          setSelectedOptionalViews(prev => 
                            prev.includes(viewType) 
                              ? prev.filter(v => v !== viewType) 
                              : [...prev, viewType]
                          );
                        }}
                      >
                        <div className="flex items-center gap-2">
                          {selectedOptionalViews.includes(viewType) ? (
                            <CheckCircle2 className="w-4 h-4 text-white" />
                          ) : (
                            <div className="w-4 h-4 border rounded-full border-gray-300" />
                          )}
                          <span className="text-xs">按钮 {idx + 1}：{VIEW_LABELS[viewType].zh}</span>
                        </div>
                      </Button>
                    ))}
                  </div>
                </div>

                <Button 
                  className="w-full h-12 text-base font-semibold shadow-lg shadow-primary/20"
                  disabled={!uploadedImage || isGenerating}
                  onClick={handleGenerate}
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5 mr-2" />
                      Generate Selected Views
                    </>
                  )}
                </Button>
                
                {error && (
                  <p className="text-xs text-destructive text-center font-medium">{error}</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Main Preview Area */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xl font-semibold flex items-center gap-2">
                <Layout className="w-5 h-5 text-primary" />
                Visualizations
              </h2>
              {results.some(r => r.status === "success") && (
                <p className="text-sm text-muted-foreground">
                  {results.filter(r => r.status === "success").length} views ready
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-12">
              {[...DEFAULT_VIEWS, ...selectedOptionalViews].map((viewType) => {
                const result = results.find(r => r.viewType === viewType) || { viewType, status: "idle", url: null };
                return (
                  <div 
                    key={viewType} 
                    className="flex flex-col transition-all duration-500"
                  >
                  {/* Decorative Title with Line */}
                  <div className="mb-4">
                    <div className="h-[1px] bg-gray-200 w-full mb-2" />
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Eye className="w-3.5 h-3.5 text-primary" />
                        <span className="text-sm font-medium text-gray-800">
                          {VIEW_LABELS[result.viewType].zh}
                        </span>
                      </div>
                      {result.status === "success" && result.url && (
                        <div className="flex items-center gap-1">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-7 w-7" 
                            onClick={() => setPreviewImage({ url: result.url!, title: VIEW_LABELS[result.viewType].zh })}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => downloadImage(result.url!, result.viewType)}>
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  <Card className="border-none shadow-none bg-transparent overflow-hidden flex flex-col">
                    <CardContent 
                      className={cn(
                        "p-0 relative bg-gray-50/50 flex items-center justify-center overflow-hidden rounded-none",
                        result.status === "success"
                      )}
                      style={{
                        aspectRatio: params.aspectRatio.replace(":", "/")
                      }}
                    >
                      <AnimatePresence mode="wait">
                        {result.status === "loading" ? (
                          <motion.div 
                            key="loading"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex flex-col items-center gap-3"
                          >
                            <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">
                              {VIEW_LABELS[result.viewType].en}
                            </p>
                          </motion.div>
                        ) : result.status === "success" && result.url ? (
                          <motion.div 
                            key="success"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="w-full h-full"
                          >
                            <img 
                              src={result.url} 
                              alt={result.viewType} 
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </motion.div>
                        ) : result.status === "error" ? (
                          <motion.div 
                            key="error"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex flex-col items-center gap-2 text-destructive"
                          >
                            <AlertCircle className="w-6 h-6" />
                            <p className="text-[10px] font-medium uppercase tracking-widest">Failed</p>
                          </motion.div>
                        ) : (
                          <motion.div 
                            key="idle"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex flex-col items-center gap-3 text-gray-300"
                          >
                            <ImageIcon className="w-10 h-10" />
                            <p className="text-[10px] font-medium uppercase tracking-widest">Ready</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </div>

            {/* Info Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border-none shadow-sm bg-white">
                <CardHeader>
                  <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    View Perspectives
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    We generate five distinct views: <strong>Panorama</strong> for full context, 
                    <strong>Medium-Close</strong> for spatial depth, <strong>Material & Lighting Details</strong> for 
                    texture and craftsmanship, and <strong>Night View</strong> for lighting performance.
                  </p>
                </CardContent>
              </Card>

              <Card className="border-none shadow-sm bg-white">
                <CardHeader>
                  <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Night Rendering
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Our night mode simulates realistic light spill on the ceiling and floor, 
                    creating high-contrast shadows that highlight the lamp's design in low-light conditions.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 py-8 mt-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            © 2026 LuminaStyle AI. Powered by Gemini.
          </p>
          <div className="flex items-center gap-6">
            <a href="#" className="text-sm text-muted-foreground hover:text-primary transition-colors">Privacy</a>
            <a href="#" className="text-sm text-muted-foreground hover:text-primary transition-colors">Terms</a>
            <a href="#" className="text-sm text-muted-foreground hover:text-primary transition-colors">Support</a>
          </div>
        </div>
      </footer>

      <Dialog open={!!previewImage} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-[95vw] max-h-[95vh] p-0 overflow-hidden border-none bg-black/90">
          <div className="relative w-full h-full flex items-center justify-center p-4">
            <Button 
              variant="ghost" 
              size="icon" 
              className="absolute top-4 right-4 z-50 text-white hover:bg-white/20 rounded-full"
              onClick={() => setPreviewImage(null)}
            >
              <X className="w-6 h-6" />
            </Button>
            {previewImage && (
              <div className="flex flex-col items-center gap-4 w-full h-full">
                <div className="text-white text-lg font-medium bg-black/40 px-4 py-1 rounded-full backdrop-blur-sm">
                  {previewImage.title}
                </div>
                <div className="relative flex-1 w-full flex items-center justify-center overflow-hidden">
                  <img 
                    src={previewImage.url} 
                    alt={previewImage.title}
                    className="max-w-full max-h-[80vh] object-contain shadow-2xl rounded-sm"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <Button 
                  className="bg-white text-black hover:bg-gray-200"
                  onClick={() => {
                    const link = document.createElement("a");
                    link.href = previewImage.url;
                    link.download = `${previewImage.title}.png`;
                    link.click();
                  }}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download High-Res Image
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
