import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

// Increase payload sizes for uploading multiple files
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ limit: '30mb', extended: true }));

// Lazy initializer for Google GenAI client
let aiInstance: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'GEMINI_API_KEY is missing. Please set your Gemini API key in the secrets panel.'
      );
    }
    aiInstance = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiInstance;
}

// Global error wrapper helper
function asyncHandler(fn: (req: Request, res: Response) => Promise<any>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((err) => {
      console.error('API Error:', err);
      res.status(500).json({
        error: err.message || 'An internal server error occurred',
      });
    });
  };
}

// 1. Health & Config endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    hasApiKey: !!process.env.GEMINI_API_KEY,
    time: new Date().toISOString(),
  });
});

// 2. File Analyzer: extract structure, symbols, quality rating, overview
app.post(
  '/api/analyze-file',
  asyncHandler(async (req, res) => {
    const { name, content, language } = req.body;
    if (!content) {
      return res.status(400).json({ error: 'Content is required' });
    }

    const ai = getGeminiClient();
    const systemInstruction = `You are an expert static analyzer and code documenter. Examine the code from the file "${name}" (language: ${language || 'detected'}). Extract its principal overview, modules, key functions, classes, and properties into the structured JSON fields. Conduct a documentation audit to rate comment ratio and readability. Provide concrete recommendations.`;

    const prompt = `Here is the code of "${name}":\n\n\`\`\`${language || ''}\n${content}\n\`\`\``;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overview: {
              type: Type.STRING,
              description: 'A comprehensive high-level description of what the module/file does.',
            },
            language: {
              type: Type.STRING,
              description: 'The detected programming language.',
            },
            imports: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Major library imports or dependencies used.',
            },
            symbols: {
              type: Type.ARRAY,
              description: 'Main classes, methods, functions, or interface definitions parsed.',
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  type: { type: Type.STRING, description: 'class, function, method, struct, enum, global' },
                  description: { type: Type.STRING, description: 'What this symbol represents or performs.' },
                  parameters: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Parameter list with type clues if available (e.g. "x: number").',
                  },
                  returnType: { type: Type.STRING },
                },
                required: ['name', 'type', 'description'],
              },
            },
            qualityMetrics: {
              type: Type.OBJECT,
              properties: {
                commentRatio: {
                  type: Type.NUMBER,
                  description: 'Approximate ratio of comments to pure source lines, from 0 to 1.0.',
                },
                readability: {
                  type: Type.NUMBER,
                  description: 'Estimated standard readability index code out of 100.',
                },
                hasDocstrings: { type: Type.BOOLEAN },
                rating: {
                  type: Type.STRING,
                  description: 'Documentation rating: "Poor", "Fair", "Good", or "Excellent".',
                },
              },
              required: ['commentRatio', 'readability', 'hasDocstrings', 'rating'],
            },
            suggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Clear, actionable steps to make the code easier to grasp or better documented.',
            },
          },
          required: ['overview', 'language', 'symbols', 'qualityMetrics', 'suggestions'],
        },
      },
    });

    const docResult = JSON.parse(response.text || '{}');
    res.json(docResult);
  })
);

// 3. README Generator: aggregate context for entire uploaded project workspace
app.post(
  '/api/generate-readme',
  asyncHandler(async (req, res) => {
    const { files, settings } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'At least one workspace file is required' });
    }

    const ai = getGeminiClient();
    const docLangVal = settings?.language || 'English';
    const docStyleVal = settings?.style || 'Standard markdown';
    const verbosityVal = settings?.verbosity || 'Balanced';

    const systemInstruction = `You are a professional Technical Writer. Generate an extensive, production-ready, highly polished, professional README.md for the provided code repository.
Style guidelines: ${docStyleVal}.
Target Language: ${docLangVal}.
Detail level: ${verbosityVal}.

Structure your README.md with standard headings:
# Project Title
## Overview
## Key Features
## Directory Structure & Modules
## API Reference Overview (list major functions/methods with brief signatures)
## Getting Started & Installation
## Usage Examples
## Contributing & Maintenance

Include gorgeous formatting, clear code blocks, and markdown checkboxes. Present clean documentation of high quality. Do not include placeholders - describe the actual codebase files provided.`;

    let fileSummaries = '';
    files.forEach((f: any) => {
      fileSummaries += `--- File Path: "${f.name}" ---\n\`\`\`\n${f.content || ''}\n\`\`\`\n\n`;
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: `Generate a README.md for the following files:\n\n${fileSummaries}`,
      config: {
        systemInstruction,
      },
    });

    res.json({ markdown: response.text || '' });
  })
);

// 4. API Docs Generator
app.post(
  '/api/generate-api-docs',
  asyncHandler(async (req, res) => {
    const { files, settings } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'At least one file is required' });
    }

    const ai = getGeminiClient();
    const docLangVal = settings?.language || 'English';
    const styleVal = settings?.style || 'Javadoc/Sphinx standard markdown';

    const systemInstruction = `You are a technical documenter. Your task is to generate complete, formal, and structured API Reference/Specification documentation for the uploaded classes, interfaces, methods, functions, and models. 
Target Language: ${docLangVal}.
Documentation style: ${styleVal}.

The output must be pure markdown containing:
1. Module/File introductions
2. Class & Class Method signatures, constructors, attributes, and definitions
3. Functions lists with detailed parameter descriptions (type, required/optional), return type specifications, and exception triggers.
4. Clean code invocation snippets demonstrating accurate syntax.
5. Absolute literal descriptors. No hand-waving or omissions. Make it exhaustive.`;

    let fileBundles = '';
    files.forEach((f: any) => {
      fileBundles += `--- Source Code File: "${f.name}" ---\n\`\`\`\n${f.content || ''}\n\`\`\`\n\n`;
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: `Generate API Documentation for these modules:\n\n${fileBundles}`,
      config: {
        systemInstruction,
      },
    });

    res.json({ markdown: response.text || '' });
  })
);

// 5. Code Comment Injector: side-by-side live comparison
app.post(
  '/api/add-comments',
  asyncHandler(async (req, res) => {
    const { name, content, language, settings } = req.body;
    if (!content) {
      return res.status(400).json({ error: 'Content is required' });
    }

    const ai = getGeminiClient();
    const styleVal = settings?.style || 'Google Style docstrings (or language native)';
    const docLangVal = settings?.language || 'English';

    const systemInstruction = `You are an expert software developer with a dedication to crisp, descriptive inline documentation. 
Your goal is to take a raw source code file and return the SAME file, completely enriched with:
- Professional module-level docstrings/headers.
- Descriptive block-level, interface, functional docstrings (following: ${styleVal}).
- Helpful inline annotations of complex logical flows, algorithms, or branches.
- Accurate Type Hints/Clues (especially in Python/JS if applicable) to elevate typing compliance.

Language of comments: ${docLangVal}.

CRITICAL CONSTRAINT: Do NOT change any executable logic, rename variables, alter loop bounds, or modify performance characteristics. The code must function 100% identically. Preserve exact syntax.
Provide your response strictly in the structured JSON format:`;

    const prompt = `Code to document ("${name}"):\n\n${content}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            modifiedCode: {
              type: Type.STRING,
              description: 'The precise, completely functional source code containing all the injected comments and docstrings.',
            },
            explanationOfChanges: {
              type: Type.STRING,
              description: 'A summary memo logs where and why comments were injected (e.g. "Added function-level docstring to divide() method").',
            },
          },
          required: ['modifiedCode', 'explanationOfChanges'],
        },
      },
    });

    const commentResult = JSON.parse(response.text || '{}');
    res.json(commentResult);
  })
);

// 6. Project Quality Scorer: multi-aspect rating
app.post(
  '/api/score-documentation',
  asyncHandler(async (req, res) => {
    const { files } = req.body;
    if (!files || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'At least one file is required' });
    }

    const ai = getGeminiClient();
    const systemInstruction = `You are an AI Software Quality Assurance specialist. Analyze the documentation footprint of the provided files. Generate a granular score audit output.`;

    let fileAgg = '';
    files.forEach((f: any) => {
      fileAgg += `File: "${f.name}"\nLength: ${f.content?.length || 0} characters\nSnippet:\n${(f.content || '').substring(0, 3000)}\n\n`;
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: `Generate a thorough quality report for these current files:\n\n${fileAgg}`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.NUMBER, description: 'Composite documentation health (0-100).' },
            criteriaBreakdown: {
              type: Type.OBJECT,
              properties: {
                coverage: { type: Type.NUMBER, description: 'Percentage of functions/classes containing correct documentation/docstrings (0-100).' },
                clarity: { type: Type.NUMBER, description: 'Readability quality of explanation, docstrings, variable clarity, avoiding jargon (0-100).' },
                structure: { type: Type.NUMBER, description: 'Compliance with standard structural doc definitions like sphinx/javadoc (0-100).' },
                examples: { type: Type.NUMBER, description: 'Presence of example invocation codes and logical use-cases in file docstrings (0-100).' },
              },
              required: ['coverage', 'clarity', 'structure', 'examples'],
            },
            status: { type: Type.STRING, description: 'Status tag: e.g. "Critical Action Required", "Needs Work", "Healthy", "Pristine"' },
            pros: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Positive observations of current documentation.' },
            cons: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Blatant document omissions or bad habits found.' },
            roadmap: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  task: { type: Type.STRING },
                  impact: { type: Type.STRING, description: 'High, Medium, Low' },
                  effort: { type: Type.STRING, description: 'Easy, Medium, Involved' },
                },
                required: ['task', 'impact', 'effort'],
              },
              description: 'Step-by-step documentation repair checklist.',
            },
          },
          required: ['overallScore', 'criteriaBreakdown', 'status', 'pros', 'cons', 'roadmap'],
        },
      },
    });

    const scoreResult = JSON.parse(response.text || '{}');
    res.json(scoreResult);
  })
);

// 7. Codebase Interactive Chat Sidebar
app.post(
  '/api/chat-codebase',
  asyncHandler(async (req, res) => {
    const { messages, files, settings } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'Conversation history (messages) is required' });
    }

    const ai = getGeminiClient();
    const docLangVal = settings?.language || 'English';

    // Build the workspace files context index for LLM
    let codebaseContext = 'You have active visibility on the following user-submitted workspace files:\n\n';
    if (files && Array.isArray(files) && files.length > 0) {
      files.forEach((f: any) => {
        codebaseContext += `--- File Name: "${f.name}" (${f.language || 'Code'}) ---\n\`\`\`\n${f.content || ''}\n\`\`\`\n\n`;
      });
    } else {
      codebaseContext += 'The workspace is currently empty. No codebase files have been uploaded yet. Tell the user how to upload files to get started.';
    }

    const systemInstruction = `You are a helpful, expert AI Coding Specialist and Technical Documenter. 
Your target is to answer questions, explain operations, and address code requests using the loaded context files.

Context language setting: ${docLangVal}.

${codebaseContext}

Rules & Persona:
1. Speak objectively, clearly, and address specific functions, logic branches or files with accurate labels.
2. Provide high-quality code snippets in Python, Java, C++, JS, TS, etc. if asked.
3. If they ask about something absent in the code, point it out politely.
4. Keep answers clean, digestible, and well-coded. Organize markdown headings elegantly.`;

    // Process the conversation history into Part components
    // Map roles to standard gemini roles
    const apiMessages = messages.map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      contents: m.content || '',
    }));

    // Generate response using standard generateContent
    // Since we need full conversation context, we can construct standard chat session contents or send the aligned contents history.
    // Let's pass the contents as an array of messages or map appropriately.
    const contents: any[] = [];
    messages.forEach((msg: any) => {
      contents.push({
        role: msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      });
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: contents,
      config: {
        systemInstruction,
      },
    });

    res.json({ text: response.text || '' });
  })
);

// Vite middleware configuration for full-stack build support
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Core Dashboard running on http://localhost:${PORT}`);
  });
}

startServer();
