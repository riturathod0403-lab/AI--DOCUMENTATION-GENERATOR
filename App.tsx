import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  BookOpen, 
  TrendingUp, 
  FileCode, 
  Bot, 
  Settings, 
  ChevronRight,
  Sparkles,
  Info,
  Archive,
  History,
  Check,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { WorkspaceFile, ChatMessage, GenSettings, QualityReport, VersionHistoryItem } from './types';
import { SAMPLE_FILES } from './utils/sampleData';
import FileSidebar from './components/FileSidebar';
import ActiveFileTab from './components/ActiveFileTab';
import DocViewer from './components/DocViewer';
import QualityPanel from './components/QualityPanel';
import CodeChat from './components/CodeChat';

export default function App() {
  // Core states
  const [files, setFiles] = useState<WorkspaceFile[]>(SAMPLE_FILES);
  const [activeFileId, setActiveFileId] = useState<string | null>('sample-python');
  const [activeTab, setActiveTab] = useState<'files' | 'readme' | 'api' | 'quality'>('files');
  
  // Settings
  const [settings, setSettings] = useState<GenSettings>({
    language: 'English',
    style: 'Google Style Docstrings',
    verbosity: 'Balanced'
  });
  const [showSettingsDropdown, setShowSettingsDropdown] = useState(false);

  // Async process flags
  const [isAnalyzingFile, setIsAnalyzingFile] = useState(false);
  const [isInjectingComments, setIsInjectingComments] = useState(false);
  const [isGeneratingReadme, setIsGeneratingReadme] = useState(false);
  const [isGeneratingApi, setIsGeneratingApi] = useState(false);
  const [isAuditingProgress, setIsAuditingProgress] = useState(false);

  // Outputs
  const [readmeMarkdown, setReadmeMarkdown] = useState<string>('');
  const [apiMarkdown, setApiMarkdown] = useState<string>('');
  const [qualityReport, setQualityReport] = useState<QualityReport | null>(null);

  // Chat conversation
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatSideBarOpen, setChatSideBarOpen] = useState(true);

  // Version tracking history list
  const [versions, setVersions] = useState<VersionHistoryItem[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Global Error banner
  const [errorBannerMsg, setErrorBannerMsg] = useState<string | null>(null);

  // Trigger file analyze upon first load of sample data of target
  useEffect(() => {
    // Check if sample python is loaded and not analyzed
    const py = files.find(f => f.id === 'sample-python');
    if (py && !py.analysis) {
      handleAnalyzeFile('sample-python', true); // Silent initial audit to prime UI
    }
  }, []);

  const triggerError = (msg: string) => {
    setErrorBannerMsg(msg);
    setTimeout(() => setErrorBannerMsg(null), 8000);
  };

  // Helper: Get active file structure
  const activeFile = files.find(f => f.id === activeFileId) || null;

  // Handler: Select active file
  const handleSelectFile = (id: string) => {
    setActiveFileId(id);
    setActiveTab('files');
  };

  // Handler: File Upload parsing
  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const uploaded = Array.from(e.target.files) as File[];
    
    for (const fileItem of uploaded) {
      try {
        const text = await fileItem.text();
        const ext = fileItem.name.split('.').pop()?.toLowerCase() || '';
        let detectedLang = 'text';
        if (ext === 'py') detectedLang = 'python';
        else if (ext === 'java') detectedLang = 'java';
        else if (ext === 'cpp' || ext === 'cc' || ext === 'cxx' || ext === 'h') detectedLang = 'cpp';
        else if (ext === 'js') detectedLang = 'javascript';
        else if (ext === 'ts' || ext === 'tsx') detectedLang = 'typescript';

        const customFileObj: WorkspaceFile = {
          id: 'uploaded-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
          name: fileItem.name,
          language: detectedLang,
          content: text,
          size: fileItem.size
        };

        setFiles(prev => [...prev, customFileObj]);
        setActiveFileId(customFileObj.id);
      } catch (err) {
        triggerError(`Error uploading ${fileItem.name}: ${(err as Error).message}`);
      }
    }
  };

  // Handler: Delete file from active workspace
  const handleDeleteFile = (id: string) => {
    setFiles(prev => prev.filter(f => f.id !== id));
    if (activeFileId === id) {
      const remaining = files.filter(f => f.id !== id);
      setActiveFileId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  // Handler: Create custom inline code file
  const handleAddCustomFile = (name: string, content: string, language: string) => {
    const customFileObj: WorkspaceFile = {
      id: 'custom-' + Date.now(),
      name,
      content,
      language,
      size: content.length
    };
    setFiles(prev => [...prev, customFileObj]);
    setActiveFileId(customFileObj.id);
    setActiveTab('files');
  };

  // Handler: Clear entire workspace state
  const handleClearWorkspace = () => {
    setFiles([]);
    setActiveFileId(null);
    setReadmeMarkdown('');
    setApiMarkdown('');
    setQualityReport(null);
  };

  // API Client call: Analyze Single File Metrics
  const handleAnalyzeFile = async (id: string, silent = false) => {
    const target = files.find(f => f.id === id);
    if (!target) return;

    if (!silent) setIsAnalyzingFile(true);
    try {
      const res = await fetch('/api/analyze-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: target.name,
          content: target.content,
          language: target.language
        })
      });
      const data = await res.json();
      if (res.ok) {
        setFiles(prev => prev.map(f => f.id === id ? { ...f, analysis: data } : f));
      } else {
        triggerError(data.error || 'Syntax extraction failed.');
      }
    } catch (err) {
      triggerError('Failed reaching files compiler proxy.');
    } finally {
      if (!silent) setIsAnalyzingFile(false);
    }
  };

  // API Client call: Injects Code Docstrings / Comments Side-by-Side
  const handleInjectComments = async (id: string) => {
    const target = files.find(f => f.id === id);
    if (!target) return;

    setIsInjectingComments(true);
    try {
      const res = await fetch('/api/add-comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: target.name,
          content: target.content,
          language: target.language,
          settings
        })
      });
      const data = await res.json();
      if (res.ok && data.modifiedCode) {
        setFiles(prev => prev.map(f => f.id === id ? { 
          ...f, 
          modifiedCode: data.modifiedCode, 
          commentChangesSummary: data.explanationOfChanges 
        } : f));
      } else {
        triggerError(data.error || 'Comment injector API failure.');
      }
    } catch (err) {
      triggerError('Failed contacting comment injector endpoint.');
    } finally {
      setIsInjectingComments(false);
    }
  };

  // Handler: Commits comments to the original code
  const handleCommitComments = (id: string) => {
    setFiles(prev => prev.map(f => {
      if (f.id === id && f.modifiedCode) {
        // Track the version history as of comments injection!
        const histItem: VersionHistoryItem = {
          id: 'ver-' + Date.now(),
          timestamp: new Date().toLocaleTimeString(),
          title: `Committed inline docstrings to ${f.name}`,
          type: 'comments',
          content: f.content, // save old content for restore
          language: f.language
        };
        setVersions(v => [histItem, ...v]);

        return {
          ...f,
          content: f.modifiedCode,
          size: f.modifiedCode.length,
          modifiedCode: undefined,
          commentChangesSummary: undefined
        };
      }
      return f;
    }));
    // Re-trigger static analysis of the newly commented file so scores increase!
    setTimeout(() => handleAnalyzeFile(id), 500);
  };

  // Handler: Discards the comments mock comparison
  const handleDiscardComments = (id: string) => {
    setFiles(prev => prev.map(f => f.id === id ? {
      ...f,
      modifiedCode: undefined,
      commentChangesSummary: undefined
    } : f));
  };

  // API Client call: Generate dynamic README Markdown
  const handleGenerateReadme = async () => {
    if (files.length === 0) return;
    setIsGeneratingReadme(true);
    try {
      const res = await fetch('/api/generate-readme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files, settings })
      });
      const data = await res.json();
      if (res.ok && data.markdown) {
        setReadmeMarkdown(data.markdown);
        // Add item to version history list
        const hist: VersionHistoryItem = {
          id: 'readme-' + Date.now(),
          timestamp: new Date().toLocaleTimeString(),
          title: `Generated Project README.md (${settings.language})`,
          type: 'readme',
          content: data.markdown,
          language: 'markdown'
        };
        setVersions(prev => [hist, ...prev]);
      } else {
        triggerError(data.error || 'README composition error.');
      }
    } catch (err) {
      triggerError('README server timeout error.');
    } finally {
      setIsGeneratingReadme(false);
    }
  };

  // API Client call: Generate API documentation for codebase
  const handleGenerateApiDocs = async () => {
    if (files.length === 0) return;
    setIsGeneratingApi(true);
    try {
      const res = await fetch('/api/generate-api-docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files, settings })
      });
      const data = await res.json();
      if (res.ok && data.markdown) {
        setApiMarkdown(data.markdown);
        // Add version state
        const hist: VersionHistoryItem = {
          id: 'api-' + Date.now(),
          timestamp: new Date().toLocaleTimeString(),
          title: `Generated API Specifications (${settings.language})`,
          type: 'apiDocs',
          content: data.markdown,
          language: 'markdown'
        };
        setVersions(prev => [hist, ...prev]);
      } else {
        triggerError(data.error || 'API docs compiler failure.');
      }
    } catch (err) {
      triggerError('API docs endpoint inaccessible.');
    } finally {
      setIsGeneratingApi(false);
    }
  };

  // API Client call: Comprehensive Quality rating Audit
  const handleAuditProjectHealth = async () => {
    if (files.length === 0) return;
    setIsAuditingProgress(true);
    try {
      const res = await fetch('/api/score-documentation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files })
      });
      const data = await res.json();
      if (res.ok) {
        setQualityReport(data);
        setActiveTab('quality');
      } else {
        triggerError(data.error || 'Failed constructing documentation scorecard.');
      }
    } catch (err) {
      triggerError('Failed contacting security score parser.');
    } finally {
      setIsAuditingProgress(false);
    }
  };

  // API Client call: Submits a prompt question inside active conversation history
  const handleSendChatMessage = async (msgText: string) => {
    if (!msgText.trim() || isChatSending) return;

    const userMsg: ChatMessage = {
      id: 'msg-' + Date.now() + '-user',
      role: 'user',
      content: msgText,
      timestamp: new Date().toLocaleTimeString()
    };

    setChatMessages(prev => [...prev, userMsg]);
    setIsChatSending(true);

    try {
      const response = await fetch('/api/chat-codebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...chatMessages, userMsg],
          files,
          settings
        })
      });
      const data = await response.json();
      if (response.ok && data.text) {
        const botMsg: ChatMessage = {
          id: 'msg-' + Date.now() + '-bot',
          role: 'assistant',
          content: data.text,
          timestamp: new Date().toLocaleTimeString()
        };
        setChatMessages(prev => [...prev, botMsg]);
      } else {
        triggerError(data.error || 'Codebase chat responder failed.');
      }
    } catch (err) {
      triggerError('Chat server gateway error.');
    } finally {
      setIsChatSending(false);
    }
  };

  // Handler: Submits a quick prompt from symbols click
  const quickChatPrompt = (template: string) => {
    setChatSideBarOpen(true);
    handleSendChatMessage(template);
  };

  // Restores an old documentation version state
  const handleRestoreVersion = (item: VersionHistoryItem) => {
    if (item.type === 'readme') {
      setReadmeMarkdown(item.content);
      setActiveTab('readme');
    } else if (item.type === 'apiDocs') {
      setApiMarkdown(item.content);
      setActiveTab('api');
    } else if (item.type === 'comments') {
      // Find files by name inside title and restore code content
      const searchName = item.title.replace('Committed inline docstrings to ', '').trim();
      setFiles(prev => prev.map(f => f.name === searchName ? { ...f, content: item.content } : f));
      setActiveTab('files');
    }
    setShowHistoryModal(false);
  };

  return (
    <div id="app-viewport-root" className="w-screen h-screen bg-slate-100 flex flex-col font-sans overflow-hidden antialiased">
      
      {/* 1. TOP BANNER / HEADER BRANDING */}
      <header id="app-top-navbar" className="h-14 shrink-0 bg-slate-900 border-b border-slate-950 px-6 flex items-center justify-between shadow-md z-40 text-white">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center font-bold text-sm tracking-tight shadow-sm border border-indigo-500 animate-pulse">
            AI
          </div>
          <div>
            <h1 className="font-semibold text-xs leading-none tracking-tight">AI Documentation Exporter</h1>
            <p className="text-[10px] text-slate-400 mt-0.5">Automated repository README, API manuals, and comment injection cockpit</p>
          </div>
        </div>

        {/* Global Toolbar Controls */}
        <div className="flex items-center gap-3">
          
          {/* Settings trigger ribbon */}
          <div className="relative">
            <button
              id="top-settings-menu-btn"
              onClick={() => setShowSettingsDropdown(!showSettingsDropdown)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-755 hover:text-slate-200 border border-slate-700 font-medium rounded-lg text-[11px] flex items-center gap-1.5 transition-all text-slate-350 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 animate-spin-hover" />
              Settings: <strong className="text-white">{settings.language}</strong>
            </button>

            {/* Config options dropdown */}
            {showSettingsDropdown && (
              <div id="settings-dropdown-box" className="absolute right-0 mt-2 bg-white text-slate-800 rounded-2xl border border-slate-200 shadow-2xl p-4 w-64 z-50 text-xs">
                <div className="flex items-center justify-between mb-3 border-b pb-2">
                  <span className="font-extrabold text-slate-700">Synthesis Config</span>
                  <button onClick={() => setShowSettingsDropdown(false)} className="text-[10px] text-slate-400">Close</button>
                </div>

                <div className="space-y-3">
                  {/* Lang */}
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Target Language</label>
                    <select
                      value={settings.language}
                      onChange={(e) => setSettings({ ...settings, language: e.target.value })}
                      className="w-full text-xs px-2.5 py-1.5 border rounded-lg bg-slate-50 font-sans"
                    >
                      <option value="English">English 🇺🇸</option>
                      <option value="Spanish">Spanish 🇪🇸</option>
                      <option value="French">French 🇫🇷</option>
                      <option value="German">German 🇩🇪</option>
                      <option value="Japanese">Japanese 🇯🇵</option>
                      <option value="Chinese">Chinese 🇨🇳</option>
                      <option value="Hindi">Hindi 🇮🇳</option>
                    </select>
                  </div>

                  {/* Comments standards */}
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Docstrings Standard</label>
                    <select
                      value={settings.style}
                      onChange={(e) => setSettings({ ...settings, style: e.target.value })}
                      className="w-full text-xs px-2.5 py-1.5 border rounded-lg bg-slate-50 font-sans"
                    >
                      <option value="Google Style Docstrings">Google Style docstrings</option>
                      <option value="Sphinx formats">Sphinx / Python ReST</option>
                      <option value="Javadoc standards">Javadoc specification</option>
                      <option value="Standard detailed Markdown format">Markdown inline guides</option>
                    </select>
                  </div>

                  {/* Verbosity standard */}
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Verbosity Detail</label>
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg">
                      {['Concise', 'Balanced', 'Detailed'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setSettings({ ...settings, verbosity: v })}
                          className={`text-[9px] py-1 font-semibold rounded text-center transition-colors ${
                            settings.verbosity === v ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* History modal toggle */}
          <button
            id="version-history-open-btn"
            onClick={() => setShowHistoryModal(true)}
            className="p-1 px-3 bg-slate-800 hover:bg-slate-755 border border-slate-700 text-slate-350 text-[11px] font-semibold flex items-center gap-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            History ({versions.length})
          </button>

          {/* Chat toggle */}
          <button
            id="chat-toggle-header-btn"
            onClick={() => setChatSideBarOpen(!chatSideBarOpen)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              chatSideBarOpen ? 'bg-indigo-650 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-400'
            }`}
            title="Toggle Code assistant chat sidebar"
          >
            <Bot className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 2. ERROR NOTIFIER ROW */}
      <AnimatePresence>
        {errorBannerMsg && (
          <motion.div 
            id="app-error-banner"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-rose-50 border-b border-rose-200 px-6 py-2 flex items-center gap-2.5 text-rose-800 font-sans text-xs select-none shrink-0"
          >
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="font-semibold flex-1 leading-snug">{errorBannerMsg}</span>
            <button onClick={() => setErrorBannerMsg(null)} className="text-rose-450 hover:text-rose-650 font-semibold px-1">Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. CORE INTERACTIVE CANVAS SPLIT (Left sidebar, central Tab panel, right chat) */}
      <div id="app-canvas-container" className="flex-1 flex overflow-hidden min-h-0 relative">
        
        {/* LEFT PANEL: Workspace file side manager */}
        <FileSidebar
          files={files}
          activeFileId={activeFileId}
          onSelectFile={handleSelectFile}
          onUploadFiles={handleUploadFiles}
          onDeleteFile={handleDeleteFile}
          onAddCustomFile={handleAddCustomFile}
          onClearWorkspace={handleClearWorkspace}
          isScoring={isAuditingProgress}
          scoreProject={handleAuditProjectHealth}
        />

        {/* CENTRAL PANEL: Main interactive tabs viewport */}
        <div id="central-view-viewport" className="flex-1 flex flex-col min-w-0 bg-slate-50 overflow-hidden h-full">
          
          {/* Main Visual Navigation Tabs Bar */}
          <nav id="central-navigation-bar" className="bg-white border-b border-[#e5e7eb] px-6 py-2 flex items-center justify-between shrink-0 font-medium">
            <div className="flex gap-1.5">
              <button
                id="main-tab-files"
                onClick={() => setActiveTab('files')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === 'files'
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'text-slate-500 hover:text-slate-850 hover:bg-slate-50'
                }`}
              >
                <FileCode className="w-4 h-4" />
                Code Viewer
                {activeFile && activeFile.modifiedCode && (
                  <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-ping" />
                )}
              </button>

              <button
                id="main-tab-readme"
                onClick={() => {
                  if (!readmeMarkdown && files.length > 0) handleGenerateReadme();
                  setActiveTab('readme');
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === 'readme'
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'text-slate-500 hover:text-slate-850 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-4 h-4" />
                Project README.md
              </button>

              <button
                id="main-tab-api"
                onClick={() => {
                  if (!apiMarkdown && files.length > 0) handleGenerateApiDocs();
                  setActiveTab('api');
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === 'api'
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'text-slate-500 hover:text-slate-850 hover:bg-slate-50'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                API Specifications
              </button>

              <button
                id="main-tab-quality"
                onClick={() => {
                  if (!qualityReport && files.length > 0) handleAuditProjectHealth();
                  setActiveTab('quality');
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === 'quality'
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'text-slate-500 hover:text-slate-850 hover:bg-slate-50'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                Health Metrics
              </button>
            </div>

            {/* Current Context status badge helper */}
            <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-slate-400 font-mono uppercase bg-slate-50 border px-2.5 py-1 rounded-lg select-none">
              <span className="text-slate-800 font-bold">{files.length}</span> files loaded
            </div>
          </nav>

          {/* Active Tab Screen Routing Canvas */}
          <div className="flex-1 overflow-hidden relative">
            
            {activeTab === 'files' && (
              activeFile ? (
                <ActiveFileTab
                  file={activeFile}
                  onAnalyze={handleAnalyzeFile}
                  onInjectComments={handleInjectComments}
                  onCommitComments={handleCommitComments}
                  onDiscardComments={handleDiscardComments}
                  isAnalyzing={isAnalyzingFile}
                  isInjecting={isInjectingComments}
                  quickChatPrompt={quickChatPrompt}
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-24 text-center h-full bg-slate-50/50">
                  <Archive className="w-10 h-10 text-slate-350 mb-3" />
                  <p className="text-xs font-bold text-slate-650">No active file selected</p>
                  <p className="text-[11px] text-slate-400 mt-1 max-w-[280px]">Select a code file from the left sidebar workspace list to inspect, explain, or enrich with comments.</p>
                </div>
              )
            )}

            {activeTab === 'readme' && (
              <DocViewer
                title="Project README.md"
                markdown={readmeMarkdown}
                onUpdateMarkdown={setReadmeMarkdown}
                onReGenerate={handleGenerateReadme}
                isGenerating={isGeneratingReadme}
                docType="readme"
                workspaceEmpty={files.length === 0}
              />
            )}

            {activeTab === 'api' && (
              <DocViewer
                title="API Reference Specifications"
                markdown={apiMarkdown}
                onUpdateMarkdown={setApiMarkdown}
                onReGenerate={handleGenerateApiDocs}
                isGenerating={isGeneratingApi}
                docType="apiDocs"
                workspaceEmpty={files.length === 0}
              />
            )}

            {activeTab === 'quality' && (
              <QualityPanel
                report={qualityReport}
                onAudit={handleAuditProjectHealth}
                isAuditing={isAuditingProgress}
                workspaceEmpty={files.length === 0}
              />
            )}

          </div>
        </div>

        {/* RIGHT PANEL: Persistent Codebase Aware Chat Sidebar */}
        {chatSideBarOpen && (
          <CodeChat
            messages={chatMessages}
            onSendMessage={handleSendChatMessage}
            isSending={isChatSending}
            files={files}
            chatSideBarOpen={chatSideBarOpen}
            setChatSideBarOpen={setChatSideBarOpen}
          />
        )}

      </div>

      {/* 4. DIALOG MODAL: HISTORICAL VERSION CONTROLS */}
      {showHistoryModal && (
        <div id="history-modal-overlay" className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[80vh] border border-slate-100">
            <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-1.5">
                <History className="w-4 h-4 text-indigo-500" />
                Version Tracking History Logs
              </h3>
              <button 
                onClick={() => setShowHistoryModal(false)}
                className="text-slate-400 hover:text-slate-600 text-base"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1 select-none">
              {versions.length === 0 ? (
                <div className="text-center py-10 px-4">
                  <Info className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs text-slate-500 font-medium">No previous versions preserved yet</p>
                  <p className="text-[11px] text-slate-400 mt-1">Versions are generated automatically whenever you modify READMEs, API specifications, or code files.</p>
                </div>
              ) : (
                versions.map((ver) => (
                  <div 
                    key={ver.id}
                    id={`ver-item-${ver.id}`}
                    onClick={() => handleRestoreVersion(ver)}
                    className="p-3 bg-slate-50 rounded-xl hover:bg-slate-100 border border-slate-200 cursor-pointer transition-all flex items-start gap-3 text-left"
                  >
                    <div className="p-2 bg-indigo-50 text-indigo-750 rounded-lg shrink-0 mt-0.5">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-slate-800 text-xs">{ver.title}</h4>
                      <p className="text-[10px] text-slate-400 mt-0.5 font-mono">
                        Saved at: {ver.timestamp} • Characters: {ver.content.length}
                      </p>
                    </div>
                    <span className="text-[10px] text-indigo-650 hover:underline shrink-0 self-center">
                      Restore ↗
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="text-xs bg-slate-900 text-white font-medium px-4 py-2 rounded-xl transition-colors hover:bg-slate-800"
              >
                Close History
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
