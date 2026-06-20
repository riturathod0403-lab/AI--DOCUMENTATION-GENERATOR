export interface WorkspaceFile {
  id: string;
  name: string;
  content: string;
  language: string;
  size: number;
  analysis?: FileAnalysis;
  modifiedCode?: string;
  commentChangesSummary?: string;
}

export interface FileAnalysis {
  overview: string;
  language: string;
  imports: string[];
  symbols: FileSymbol[];
  qualityMetrics: {
    commentRatio: number;
    readability: number;
    hasDocstrings: boolean;
    rating: 'Poor' | 'Fair' | 'Good' | 'Excellent';
  };
  suggestions: string[];
}

export interface FileSymbol {
  name: string;
  type: string;
  description: string;
  parameters?: string[];
  returnType?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface GenSettings {
  language: string;
  style: string;
  verbosity: string;
}

export interface QualityReport {
  overallScore: number;
  criteriaBreakdown: {
    coverage: number;
    clarity: number;
    structure: number;
    examples: number;
  };
  status: string;
  pros: string[];
  cons: string[];
  roadmap: Array<{
    task: string;
    impact: 'High' | 'Medium' | 'Low';
    effort: 'Easy' | 'Medium' | 'Involved';
  }>;
}

export interface VersionHistoryItem {
  id: string;
  timestamp: string;
  title: string;
  type: 'readme' | 'apiDocs' | 'comments';
  content: string;
  language: string;
}
