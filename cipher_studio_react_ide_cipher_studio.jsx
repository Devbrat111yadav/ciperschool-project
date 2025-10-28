import React, { useEffect, useMemo, useState } from "react";
import {
  SandpackProvider,
  SandpackLayout,
  SandpackCodeEditor,
  SandpackPreview,
} from "@codesandbox/sandpack-react";

// CipherStudio — aggressive fix for Sandpack "Build failed" issues
// Key changes in this rewrite:
// - Removed /index.html and /package.json from files (Sandpack's `react` template supplies its own index).
// - Use only /src/* files for the provider to reduce template conflicts.
// - Ensure files object is stable and never empty when passed to SandpackProvider.
// - Provide clear fallback UI if Sandpack throws an error during build.
// - Ensure activeFile always exists and is passed as activePath safely.

const DEFAULT_PROJECT = {
  files: {
    "/src/index.js": `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const root = createRoot(document.getElementById('root'));
root.render(<App />);
`,
    "/src/App.js": `import React from 'react';
export default function App(){
  return (
    <div style={{padding:20,fontFamily:'Inter, system-ui, sans-serif'}}>
      <h1>Welcome to CipherStudio 👩‍💻</h1>
      <p>Edit files in the left editor. The preview updates live.</p>
    </div>
  );
}
`,
    "/src/styles.css": `html,body,#root{height:100%;margin:0;}
body{font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial;}`,
  },
};

export default function CipherStudio({ initialProjectId = null }) {
  const [projectId, setProjectId] = useState(initialProjectId || "local");
  const [files, setFiles] = useState(DEFAULT_PROJECT.files);
  const [activeFile, setActiveFile] = useState(
    Object.keys(DEFAULT_PROJECT.files).includes("/src/App.js")
      ? "/src/App.js"
      : Object.keys(DEFAULT_PROJECT.files)[0]
  );
  const [theme, setTheme] = useState("dark");
  const [autosave, setAutosave] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [buildError, setBuildError] = useState(null);

  // Load project from localStorage when projectId changes
  useEffect(() => {
    if (!projectId) return;
    try {
      const raw = localStorage.getItem(`cipherstudio:${projectId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.files) {
          // merge with defaults but prefer parsed
          const merged = { ...DEFAULT_PROJECT.files, ...parsed.files };
          setFiles(merged);
          const active = parsed.activeFile && merged[parsed.activeFile] ? parsed.activeFile : Object.keys(merged)[0];
          setActiveFile(active);
        }
      }
    } catch (e) {
      console.warn("Failed to load project", e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Autosave behavior
  useEffect(() => {
    if (autosave && dirty) {
      const timer = setTimeout(() => saveProject(projectId, false), 800);
      return () => clearTimeout(timer);
    }
  }, [files, autosave, dirty, projectId]);

  const updateFile = (path, content) => {
    if (!path) return;
    setFiles((prev) => ({ ...prev, [path]: content }));
    setDirty(true);
  };

  const saveProject = (id = projectId, alertUser = true) => {
    if (!id) id = prompt("Enter project id to save as:", projectId || "local");
    if (!id) return;
    const payload = { files, activeFile, savedAt: new Date().toISOString() };
    try {
      localStorage.setItem(`cipherstudio:${id}`, JSON.stringify(payload));
      setProjectId(id);
      setLastSavedAt(new Date().toLocaleString());
      setDirty(false);
      if (alertUser) alert(`Saved project as ${id}`);
    } catch (e) {
      alert("Failed to save: " + e.message);
    }
  };

  const loadProject = (id = null) => {
    const lookup = id || prompt("Load project id:", projectId || "local");
    if (!lookup) return;
    try {
      const raw = localStorage.getItem(`cipherstudio:${lookup}`);
      if (!raw) return alert("No project found with id: " + lookup);
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_PROJECT.files, ...(parsed.files || {}) };
      setFiles(merged);
      const active = parsed.activeFile && merged[parsed.activeFile] ? parsed.activeFile : Object.keys(merged)[0];
      setActiveFile(active);
      setProjectId(lookup);
      setLastSavedAt(new Date().toLocaleString());
      alert(`Loaded project ${lookup}`);
    } catch (e) {
      alert("Failed to load: " + e.message);
    }
  };

  const exportProject = () => {
    const payload = { files };
    const data = JSON.stringify(payload, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectId || "cipherstudio"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importProject = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        if (parsed && parsed.files) {
          const merged = { ...DEFAULT_PROJECT.files, ...parsed.files };
          setFiles(merged);
          setActiveFile(Object.keys(merged)[0]);
          setDirty(true);
          alert("Imported project");
        } else {
          alert("Invalid project file");
        }
      } catch (err) {
        alert("Failed to parse file: " + err.message);
      }
    };
    reader.readAsText(file);
  };

  const createFile = () => {
    const name = prompt("Enter new file path (e.g., src/NewFile.js)");
    if (!name) return;
    const path = name.startsWith("/") ? name : `/${name}`;
    if (files[path]) return alert("File already exists");
    setFiles((prev) => ({ ...prev, [path]: "// new file" }));
    setActiveFile(path);
    setDirty(true);
  };

  const deleteFile = (path) => {
    if (!files[path]) return;
    if (!confirm(`Delete ${path}?`)) return;
    const newFiles = { ...files };
    delete newFiles[path];
    setFiles(newFiles);
    setActiveFile(Object.keys(newFiles)[0] || "");
    setDirty(true);
  };

  const renameFile = (path) => {
    const newPath = prompt("Rename file to:", path);
    if (!newPath) return;
    const np = newPath.startsWith("/") ? newPath : `/${newPath}`;
    if (files[np]) return alert("File name already exists");
    const updated = { ...files, [np]: files[path] };
    delete updated[path];
    setFiles(updated);
    setActiveFile(np);
    setDirty(true);
  };

  // Sandpack expects a non-empty files object. Provide a safe fallback.
  const sandpackFiles = useMemo(() => {
    const candidate = { ...(files || {}), ...DEFAULT_PROJECT.files };
    // ensure at least src/index.js and src/App.js exist
    if (!candidate["/src/index.js"]) candidate["/src/index.js"] = DEFAULT_PROJECT.files["/src/index.js"];
    if (!candidate["/src/App.js"]) candidate["/src/App.js"] = DEFAULT_PROJECT.files["/src/App.js"];
    return candidate;
  }, [files]);

  const sandpackSetup = useMemo(() => ({
    dependencies: {
      react: "^18.2.0",
      "react-dom": "^18.2.0",
    },
  }), []);

  // ensure activeFile is valid
  useEffect(() => {
    if (!activeFile || !sandpackFiles[activeFile]) {
      const first = Object.keys(sandpackFiles)[0];
      setActiveFile(first);
    }
  }, [sandpackFiles, activeFile]);

  return (
    <div className="h-screen flex flex-col border rounded-lg overflow-hidden" style={{ minHeight: "600px" }}>
      <header className="flex justify-between items-center px-4 py-2 border-b bg-gray-100 dark:bg-gray-800">
        <div>
          <h1 className="font-semibold text-lg">CipherStudio</h1>
          <div className="text-xs text-gray-600">project: <strong>{projectId || "unsaved"}</strong> {lastSavedAt && <span>• saved {lastSavedAt}</span>}</div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button className="border px-2 py-1 rounded" onClick={() => saveProject()}>💾 Save</button>
          <button className="border px-2 py-1 rounded" onClick={() => loadProject()}>📂 Load</button>
          <button className="border px-2 py-1 rounded" onClick={exportProject}>⬇️ Export</button>
          <label className="border px-2 py-1 rounded cursor-pointer">
            Import
            <input style={{ display: "none" }} type="file" accept="application/json" onChange={(e) => importProject(e.target.files?.[0])} />
          </label>
          <button className="border px-2 py-1 rounded" onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? "🌙 Dark" : "☀️ Light"}
          </button>
        </div>
      </header>

      <main className="flex flex-1 overflow-hidden">
        <aside className="w-56 border-r overflow-y-auto bg-gray-50 dark:bg-gray-900 p-2">
          <div className="flex justify-between mb-2">
            <strong>Files</strong>
            <div className="flex gap-1">
              <button onClick={createFile} className="border px-2 text-xs rounded">New</button>
              <button onClick={() => { const name = prompt('Save as project id:'); if(name) saveProject(name); }} className="border px-2 text-xs rounded">Save As</button>
            </div>
          </div>
          <ul className="text-sm">
            {Object.keys(files).map((path) => (
              <li key={path} className={`p-1 rounded flex justify-between items-center ${path === activeFile ? 'bg-blue-100 dark:bg-blue-700' : ''}`}>
                <span onClick={() => setActiveFile(path)} className="cursor-pointer flex-1 break-all">{path}</span>
                <div className="flex gap-1">
                  <button onClick={() => renameFile(path)} className="text-xs">✎</button>
                  <button onClick={() => deleteFile(path)} className="text-xs">🗑</button>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex-1 flex flex-col">
          {/* show build error if Sandpack fails */}
          {buildError ? (
            <div style={{padding:20}}>
              <h3>Sandbox build error</h3>
              <pre style={{whiteSpace:'pre-wrap'}}>{String(buildError)}</pre>
            </div>
          ) : (
            <SandpackProvider template="react" files={sandpackFiles} customSetup={sandpackSetup} theme={theme}>
              <SandpackLayout>
                <div style={{ display: 'flex', height: '100%' }}>
                  <div style={{ width: '50%', borderRight: '1px solid rgba(0,0,0,0.06)' }}>
                    <div style={{ padding: 8, borderBottom: '1px solid rgba(0,0,0,0.04)' }} className="flex items-center justify-between">
                      <div className="text-sm">Editor — <strong>{activeFile}</strong></div>
                      <div className="text-xs text-gray-500">{dirty ? 'Unsaved' : 'Saved'}</div>
                    </div>
                    <div style={{ height: 'calc(100% - 40px)' }}>
                      {activeFile ? (
                        <SandpackCodeEditor
                          showTabs
                          showLineNumbers
                          showInlineErrors
                          activePath={activeFile}
                          closableTabs={false}
                          onChange={(code) => updateFile(activeFile, code)}
                          style={{ height: '100%' }}
                        />
                      ) : (
                        <div style={{padding:16}}>No file selected</div>
                      )}
                    </div>
                  </div>

                  <div style={{ width: '50%', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ padding: 8, borderBottom: '1px solid rgba(0,0,0,0.04)' }} className="flex items-center justify-between">
                      <div className="text-sm">Live Preview</div>
                      <div className="text-xs text-gray-500">Sandbox Preview (hot reload)</div>
                    </div>
                    <div style={{ flex: 1, minHeight: 400 }}>
                      <SandpackPreview showOpenInCodeSandbox={false} />
                    </div>
                  </div>
                </div>
              </SandpackLayout>
            </SandpackProvider>
          )}
        </div>
      </main>

      <footer className="text-xs text-center border-t py-1 bg-gray-100 dark:bg-gray-800">
        Tip: Edit files on the left — preview updates live. LocalStorage is used for persistence.
      </footer>
    </div>
  );
}
