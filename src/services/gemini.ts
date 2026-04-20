export type Style = 
  | "Modern Minimalist" 
  | "Nordic Style" 
  | "Minimalist" 
  | "Industrial Style" 
  | "Vintage Style" 
  | "Art Deco";

export type ViewType = 
  | "Panorama 1" 
  | "Medium-Close" 
  | "Material Detail" 
  | "Lighting Detail" 
  | "Base Detail" 
  | "Hardware Detail" 
  | "Night View";

export interface GenerationParams {
  style: Style;
  viewType: ViewType;
  imageSize?: "1K" | "2K" | "4K";
  aspectRatio?: "1:1" | "3:4" | "4:3" | "16:9" | "9:16";
  lampOn?: boolean;
}

export async function generateCeilingLightImage(
  base64Image: string,
  mimeType: string,
  params: GenerationParams,
  referenceImage?: string,
  saasData?: { context?: string; prompt?: string[] }
) {
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        base64Image,
        mimeType,
        params,
        referenceImage,
        saasContext: saasData?.context,
        saasPrompt: saasData?.prompt,
      }),
    });

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.message || "Failed to generate image");
    }
    return data.url;
  } catch (error) {
    console.error("API request error:", error);
    throw error;
  }
}
