import express from "express";
import axios from "axios";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Gemini with the provided key or from environment
const genAIKey = process.env.GEMINI_API_KEY || "AIzaSyDB8Y2w41rsEZnVg8YQWohxaUp328ngEMQ";
const ai = new GoogleGenAI({ apiKey: genAIKey });

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "20mb" }));

  // CORS and Iframe permissions as per spec
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Content-Security-Policy", "frame-ancestors *");
    
    if (req.method === "OPTIONS") {
      res.status(200).end();
      return;
    }
    next();
  });

  // SaaS Proxy Logic
  const saasBackend = process.env.SAAS_BACKEND_URL || "http://aibigtree.com";
  
  const proxyToSaaS = async (req: express.Request, res: express.Response, targetPath: string) => {
    const targetUrl = `${saasBackend}${targetPath}`;
    console.log(`Proxying to SaaS: ${targetUrl}`);
    try {
      const response = await axios({
        method: "POST",
        url: targetUrl,
        data: req.body,
        headers: { "Content-Type": "application/json" }
      });
      res.status(response.status).json(response.data);
    } catch (error: any) {
      console.error(`SaaS Proxy Error (${targetPath}):`, error?.message);
      res.status(error?.response?.status || 500).json({ 
        success: false, 
        message: "SaaS 接口调用失败",
        error: error?.message 
      });
    }
  };

  app.post("/api/tool/launch", (req, res) => proxyToSaaS(req, res, "/api/tool/launch"));
  app.post("/api/tool/verify", (req, res) => proxyToSaaS(req, res, "/api/tool/verify"));
  app.post("/api/tool/consume", (req, res) => proxyToSaaS(req, res, "/api/tool/consume"));

  // AI Content Generation Route (Backend version of generateCeilingLightImage)
  app.post("/api/generate", async (req, res) => {
    const { base64Image, mimeType, params, referenceImage, saasContext, saasPrompt } = req.body;
    const { style, viewType, aspectRatio = "1:1", lampOn = true } = params;

    try {
      let viewPrompt = "";
      // (Prompts logic copied from original gemini.ts service)
      if (viewType === "Panorama 1") {
        viewPrompt = `
          Perspective: A wide-angle panoramic view of the entire room from a DIRECT FRONT-FACING angle.
          Composition: The camera is positioned straight ahead. The ceiling light is the central hero element.
          Background: A HIGH-END, SOPHISTICATED, and DESIGNER-CURATED ${style} LUXURY room background.
          Lighting: ${lampOn ? "The lamp is TURNED ON and emitting a warm, natural glow." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
        `;
      } else if (viewType === "Medium-Close") {
        viewPrompt = `
          Perspective: A camera zoom-in shot focusing on the ceiling light.
          Composition: The camera moves closer to the ceiling light compared to Panorama 1. This is a visual zoom effect to make the lamp appear larger and more prominent.
          ABSOLUTE POSITIONING: The lamp's position, tilt, and angle MUST be IDENTICAL to Panorama 1. Do not rotate, tilt, or shift the lamp.
          Zoom: The lamp should appear significantly larger in the frame (occupying about 70-75% of the frame) due to the camera being closer, while remaining in proportion with the visible room layout.
          Scene Consistency: The background and ceiling must remain identical to Panorama 1.
          Lighting: ${lampOn ? "The lamp is TURNED ON and emitting a warm, natural glow." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
        `;
      } else if (viewType === "Material Detail") {
        viewPrompt = `
          Perspective: An EXTREME CLOSE-UP detail shot (EXTREME特写).
          Focus: Material craftsmanship, frame surface treatment, and textures (e.g., metal, glass, fabric).
          Composition: ZOOM IN EXTREMELY CLOSE (90%+ frame fill). The lamp can be the ONLY object in the image to ensure total focus on the material.
          Lighting: ${lampOn ? "The lamp is TURNED ON." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
          Background: Use the same room materials as Panorama 1, but keep it minimal to focus on the lamp.
        `;
      } else if (viewType === "Lighting Detail") {
        viewPrompt = `
          Perspective: An EXTREME CLOSE-UP detail shot (EXTREME特写).
          Focus: Lighting effects, lampshade texture, and light-transmitting materials.
          Composition: ZOOM IN EXTREMELY CLOSE (90%+ frame fill). The lamp can be the ONLY object in the image to ensure total focus.
          Lighting: ${lampOn ? "The lamp is TURNED ON to showcase the material translucency." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. The shades should look opaque and non-illuminated. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
          Background: Use the same room materials as Panorama 1, but keep it minimal.
        `;
      } else if (viewType === "Base Detail") {
        viewPrompt = `
          Perspective: An EXTREME CLOSE-UP shot (EXTREME特写) focusing on the base plate and joints.
          Focus: Base connection, mounting plate, joints, and the junction with the ceiling. Showcase the design and texture.
          Composition: ZOOM IN EXTREMELY CLOSE (90%+ frame fill). The lamp base can be the ONLY object in the image to ensure total focus.
          Lighting: ${lampOn ? "The lamp is TURNED ON." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
          Background: Use the same ceiling texture as Panorama 1, but keep it minimal.
        `;
      } else if (viewType === "Hardware Detail") {
        viewPrompt = `
          Perspective: An EXTREME CLOSE-UP shot (EXTREME特写) focusing on hardware and structure.
          Focus: Hardware components, joints, screws, and structural engineering.
          Composition: ZOOM IN EXTREMELY CLOSE (90%+ frame fill). The hardware can be the ONLY object in the image to ensure total focus.
          Lighting: ${lampOn ? "The lamp is TURNED ON." : "CRITICAL: The lamp is COMPLETELY TURNED OFF. There is ABSOLUTELY NO light, NO glow, and NO illumination coming from the bulbs or shades. The lamp must look physically dark and cold. The room is lit ONLY by natural daylight from windows. Ensure NO light leakage from the fixture."}
          Background: Use the same room materials as Panorama 1, but keep it minimal.
        `;
      } else if (viewType === "Night View") {
        viewPrompt = `
          Perspective: SAME AS Panorama 1 (Wide-angle front view showing the ENTIRE ROOM).
          Time of Day: DEEP NIGHT (极致黑夜渲染).
          Environment: The windows show a PITCH BLACK, DEEP, DARK NIGHT SKY (漆黑、深邃的夜空).
          Lighting Effects: 
          - The ceiling light is TURNED ON (ALWAYS ON for this view to show lighting effects) and is the SOLE light source.
          - OPTIMIZED LIGHT RENDERING: The illumination must be highly realistic, mimicking a real-world environment.
          - NATURAL GLOW: The light should radiate from the bulbs and pass through the shades with realistic diffusion.
          - CEILING REFLECTIONS: The ceiling directly above the lamp should show a soft, bright reflection and a natural light pool.
          - REALISTIC SHADOWS: Furniture and room elements should cast soft, accurate shadows based on the lamp's central position.
          - NO AI ARTIFACTS: Strictly no fake light rays, no exaggerated bloom, and no unrealistic volumetric beams. It must look like a professional long-exposure interior photograph.
          Composition: Keep the lamp's size and position PIXEL-PERFECT IDENTICAL to Panorama 1.
        `;
      }

      // Merge SaaS parameters as per spec: 最终提示词 = 内部预设风格 + SaaS 内容主体 + SaaS 补充关键词
      const saasExtra = (saasContext ? `\nContent Subject: ${saasContext}` : "") + 
                        (saasPrompt && Array.isArray(saasPrompt) ? `\nExtra Keywords: ${saasPrompt.join(", ")}` : "");

      const prompt = `
        Task: Generate a professional, high-resolution interior design photograph of a ceiling light.
        
        CRITICAL REALISM REQUIREMENT:
        - The room background MUST look like a HIGH-END, DESIGNER-CURATED photograph from a premium interior design magazine.
        - Aesthetic: Ultra-modern, sophisticated, and visually stunning.
        - NO FAKE LIGHTING: Strictly forbid visible light rays, glowing beams, or exaggerated volumetric effects. The light must look like real physics-based photography.
        - Avoid "AI-generated" looks: no weird artifacts, no overly perfect symmetry.
        - RICH DECORATION SCHEMES: AVOID repetitive or simple layouts. Generate diverse, real-world home decor styles with appropriate furniture, lighting, and accessories.
        
        BACKGROUND VARIETY: Randomly feature diverse furniture arrangements that match the ${style} aesthetic.
        
        CRITICAL CONSISTENCY REQUIREMENT:
        - The lamp's design, materials, and details MUST be IDENTICAL to the uploaded image.
        - ABSOLUTE POSITIONING: The lamp's center point, overall size, and perspective MUST be consistent across the set.
        
        Environment:
        - Style: ${style} interior design style.
        - Quality: extremely high resolution.
        
        ${viewPrompt}
        ${saasExtra}
        
        Ensure the ceiling light fits naturally into the ${style} context. 
      `;

      const parts: any[] = [
        {
          inlineData: {
            data: base64Image.includes(",") ? base64Image.split(",")[1] : base64Image,
            mimeType: mimeType,
          },
        },
        {
          text: prompt,
        },
      ];

      if (referenceImage) {
        parts.splice(1, 0, {
          inlineData: {
            data: referenceImage.split(",")[1],
            mimeType: "image/png",
          },
        });
        parts[parts.length - 1].text += "\n\nUse the second image provided as a reference for the room layout and style consistency.";
      }

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-image",
        contents: { parts },
        config: {
          imageConfig: { aspectRatio: aspectRatio as any },
        },
      });

      let imageData = "";
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          imageData = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!imageData) throw new Error("No image data returned from Gemini");
      res.json({ success: true, url: imageData });

    } catch (error: any) {
      console.error("Gemini Generation Error:", error?.message);
      res.status(500).json({ success: false, message: "AI 生成失败", error: error?.message });
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
