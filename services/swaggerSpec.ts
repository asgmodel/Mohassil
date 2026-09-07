
export const swaggerSpec = {
  openapi: "3.0.0",
  info: {
    title: "Mohassil API",
    description: "API for Mohassil AI services including Chat, Vision, TTS, STT, and Video Generation.",
    version: "1.0.0",
    contact: {
      name: "Ossos Digital Intelligence",
      url: "https://ossos.sa"
    }
  },
  servers: [
    {
      url: "/api/v1",
      description: "Mohassil API v1"
    }
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "X-Mohassil-Key",
        description: "Your Mohassil API Key (or X-Lahja-Key)"
      }
    },
    schemas: {
      ChatRequest: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string", description: "The user message" },
          system_instruction: { type: "string", description: "Optional system instructions" },
          stream: { type: "boolean", default: false, description: "Whether to stream the response" }
        }
      },
      VisionRequest: {
        type: "object",
        required: ["image", "prompt"],
        properties: {
          image: { type: "string", description: "Base64 encoded image data" },
          prompt: { type: "string", description: "The prompt for image analysis" }
        }
      },
      TTSRequest: {
        type: "object",
        required: ["text"],
        properties: {
          text: { type: "string", description: "The text to convert to speech" },
          voice: { type: "string", enum: ["Kore", "Puck", "Charon", "Fenrir", "Zephyr", "Aoede"], default: "Kore" }
        }
      },
      VideoRequest: {
        type: "object",
        required: ["prompt"],
        properties: {
          prompt: { type: "string", description: "The video generation prompt" },
          resolution: { type: "string", enum: ["720p", "1080p"], default: "720p" },
          aspectRatio: { type: "string", enum: ["16:9", "9:16", "1:1"], default: "16:9" }
        }
      }
    }
  },
  security: [
    { ApiKeyAuth: [] }
  ],
  paths: {
    "/chat": {
      post: {
        summary: "Chat Completion",
        description: "Generate a response from the Mohassil AI model.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ChatRequest" }
            }
          }
        },
        responses: {
          200: { description: "Successful response" },
          401: { description: "Unauthorized" }
        }
      }
    },
    "/vision": {
      post: {
        summary: "Vision & Analysis",
        description: "Analyze images using the Mohassil Vision model.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/VisionRequest" }
            }
          }
        },
        responses: {
          200: { description: "Successful analysis" },
          401: { description: "Unauthorized" }
        }
      }
    },
    "/tts": {
      post: {
        summary: "Text to Speech",
        description: "Convert text to high-quality Saudi dialect speech.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/TTSRequest" }
            }
          }
        },
        responses: {
          200: { description: "Audio generated successfully" },
          401: { description: "Unauthorized" }
        }
      }
    },
    "/stt": {
      post: {
        summary: "Speech to Text",
        description: "Transcribe audio files into text.",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  audio: { type: "string", format: "binary", description: "The audio file to transcribe" }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Transcription successful" },
          401: { description: "Unauthorized" }
        }
      }
    },
    "/video": {
      post: {
        summary: "Video Generation",
        description: "Generate high-quality videos from text prompts.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/VideoRequest" }
            }
          }
        },
        responses: {
          200: { description: "Video generation started" },
          401: { description: "Unauthorized" }
        }
      }
    },
    "/usage": {
      get: {
        summary: "Usage Stats",
        description: "Get API usage statistics for the current key.",
        responses: {
          200: { description: "Usage stats retrieved" },
          401: { description: "Unauthorized" }
        }
      }
    }
  }
};
